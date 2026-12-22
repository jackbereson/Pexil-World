use crate::{
    traffic::{Traffic, Trip, HALF_DAY},
    world::Random,
};
const DAY: usize = HALF_DAY * 2;
const TRAVELLING: u16 = u16::MAX;

fn household_payment(balances: &mut [i64], members: &[usize], due: u64) -> u64 {
    let mut remaining = due;
    for &member in members {
        let paid = remaining.min(balances[member].max(0) as u64);
        balances[member] -= paid as i64;
        remaining -= paid;
        if remaining == 0 { break; }
    }
    due - remaining
}

fn record_journey(completed: &mut u32, total: &mut u64, recent: &mut u32, ticks: u32) {
    // The lifetime counters remain available for diagnostics. Wellbeing uses
    // a smoothed average of actual recent journeys so improvements take effect.
    let observation = u64::from(ticks).saturating_mul(16).max(1).min(u64::from(u32::MAX));
    *recent = if *recent == 0 { observation as u32 } else {
        ((u64::from(*recent) * 7 + observation + 4) / 8) as u32
    };
    *completed += 1;
    *total += u64::from(ticks);
}

pub(crate) type RecentTravelSnapshot = std::collections::BTreeMap<String, Vec<u32>>;

pub(crate) fn capture_recent_travel(active: &Population, campaign: Option<&crate::campaign::Campaign>) -> RecentTravelSnapshot {
    std::iter::once(active).chain(campaign.into_iter().flat_map(|region| region.offscreen.values()))
        .filter_map(|population| {
            let city = population.management.as_ref()?;
            population.recent_travel.iter().any(|&ticks| ticks > 0)
                .then(|| (city.id.clone(), population.recent_travel.clone()))
        }).collect()
}

pub(crate) fn restore_recent_travel(active: &mut Population, campaign: Option<&mut crate::campaign::Campaign>, mut snapshot: RecentTravelSnapshot) -> bool {
    for population in std::iter::once(active).chain(campaign.into_iter().flat_map(|region| region.offscreen.values_mut())) {
        if let Some(saved) = population.management.as_ref().and_then(|city| snapshot.remove(&city.id)) {
            if saved.len() != population.plots.len() { return false; }
            population.recent_travel = saved;
        }
        population.initialize_recent_travel();
    }
    snapshot.is_empty()
}
#[derive(serde::Serialize, serde::Deserialize)]
pub struct Population {
    tick: u32,
    seed: u32,
    size: usize,
    kinds: Vec<i8>,
    road_modes: Vec<u8>,
    pub management: Option<crate::management::City>,
    pub rail: crate::rail::Railway,
    plots: Vec<[u16; 2]>,
    home: Vec<u16>,
    work: Vec<u16>,
    at: Vec<u16>,
    phase: Vec<u16>,
    balance: Vec<i64>,
    employed: Vec<bool>,
    active: Vec<bool>,
    // Retired residents retain their persistent IDs. Iterate a derived,
    // ascending index during ticks without scanning their historical records.
    #[serde(skip)]
    active_ids: Option<Vec<usize>>,
    active_count: usize,
    attendance: Vec<u16>,
    completed: Vec<u32>,
    travel_ticks: Vec<u64>,
    #[serde(skip)]
    recent_travel: Vec<u32>,
    people: Vec<crate::services::Person>,
    bus_walks: std::collections::BTreeMap<usize, crate::bus::PassengerWalk>,
    pub visible_walkers: Vec<[f32; 5]>,
    trips: Vec<Trip>,
    arrivals: Vec<usize>,
    pub traffic: Traffic,
    report: Vec<f64>,
}
impl Population {
    pub(crate) fn initialize_recent_travel(&mut self) {
        if self.recent_travel.len() != self.plots.len() {
            self.recent_travel = self.travel_ticks.iter().zip(&self.completed).map(|(&ticks, &count)|
                ticks.checked_div(u64::from(count)).unwrap_or(0).saturating_mul(16).min(u64::from(u32::MAX)) as u32).collect();
        }
    }
    pub(crate) fn reserve_territory(&mut self, revision: u64, target: usize) -> Result<serde_json::Value, String> {
        let city = self.management.as_mut().ok_or("City not initialized")?;
        if let Some(pending) = &city.territory_progress.pending {
            if pending.target == target { return Ok(city.ui_state()); }
            return Err("An expansion is already reserved".into());
        }
        let quote = crate::territory::assessment(city, self.size).ok_or("No further territory is available")?;
        if revision != quote.revision || target != quote.target { return Err("Territorial assessment changed; reassess the next ring".into()); }
        if !quote.blockers.is_empty() { return Err(quote.blockers.join(". ")); }
        let progress = &mut city.territory_progress;
        progress.sequence = progress.sequence.checked_add(1).ok_or("Territory transaction IDs exhausted")?;
        let reservation = crate::territory::Reservation { id: progress.sequence, target, fee: quote.fee, starter_budget: quote.starter_budget };
        city.committed += reservation.cost();
        progress.pending = Some(reservation);
        city.revision += 1;
        Ok(city.ui_state())
    }

    fn release_territory(&mut self, id: u64) -> Result<crate::territory::Reservation, String> {
        let city = self.management.as_mut().ok_or("City not initialized")?;
        let reservation = city.territory_progress.pending.as_ref().filter(|p| p.id == id).ok_or("Unknown reserved expansion")?.clone();
        city.committed = city.committed.checked_sub(reservation.cost()).ok_or("Invalid expansion commitment")?;
        city.territory_progress.pending = None;
        city.territory_progress.last_cancelled = Some(id);
        city.revision += 1;
        Ok(reservation)
    }

    pub(crate) fn cancel_territory(&mut self, id: u64) -> Result<serde_json::Value, String> {
        if self.management.as_ref().is_some_and(|c| c.territory_progress.last_cancelled == Some(id)) { return Ok(self.management.as_ref().unwrap().ui_state()); }
        self.release_territory(id)?;
        Ok(self.management.as_ref().unwrap().ui_state())
    }

    pub(crate) fn commission_territory(&mut self, id: u64) -> Result<serde_json::Value, String> {
        if self.management.as_ref().is_some_and(|c| c.territory_progress.last_commissioned == Some(id)) { return Ok(self.management.as_ref().unwrap().ui_state()); }
        if self.traffic.draining() { return Err("Wait for the road network to finish its active transition".into()); }
        let reservation = self.release_territory(id)?;
        let city = self.management.as_ref().unwrap();
        let quote = crate::territory::assessment(city, self.size).ok_or("No further territory is available")?;
        if !quote.blockers.is_empty() { return Err(quote.blockers.join(". ")); }
        if quote.target != reservation.target || quote.fee != reservation.fee || quote.starter_budget != reservation.starter_budget {
            return Err("Ring proposal changed; reservation released. Reassess expansion".into());
        }
        self.apply_territory(quote.revision, quote.target)?;
        let city = self.management.as_mut().unwrap();
        city.territory_progress.last_commissioned = Some(id);
        city.territory_progress.last_cancelled = None;
        Ok(city.ui_state())
    }

    pub(crate) fn expand_territory(&mut self, revision: u64, target: usize) -> Result<serde_json::Value, String> {
        if target == self.size && self.management.as_ref().is_some_and(|c| c.territory.as_ref().is_some_and(|t| t.revision > 0)) { return Ok(self.management.as_ref().unwrap().ui_state()); }
        self.reserve_territory(revision, target)?;
        let id = self.management.as_ref().unwrap().territory_progress.pending.as_ref().unwrap().id;
        self.commission_territory(id)
    }

    fn apply_territory(&mut self,revision:u64,target:usize)->Result<serde_json::Value,String>{
        let city=self.management.as_ref().ok_or("City not initialized")?;
        if target==self.size && city.territory.as_ref().is_some_and(|t|t.revision>0) {return Ok(city.ui_state());}
        let quote=crate::territory::assessment(city,self.size).ok_or("No further territory is available")?;
        if revision!=quote.revision || target!=quote.target{return Err("Territorial assessment changed; reassess the next ring".into());}
        if !quote.blockers.is_empty(){return Err(quote.blockers.join(". "));}
        if self.traffic.draining(){return Err("Wait for the road network to finish its active transition".into());}
        let map=crate::territory::ResizeMap::new(self.size,target)?;
        // Create a detached candidate so invalid graph or journey mappings never mutate the current city.
        let bytes=bincode::serialize(self).map_err(|error|error.to_string())?;
        let mut candidate:Population=bincode::deserialize(&bytes).map_err(|error|error.to_string())?;
        candidate.recent_travel.clone_from(&self.recent_travel);
        let next=candidate.management.as_mut().unwrap();
        next.urban=city.urban.clone();next.events=city.events.clone();next.specializations=city.specializations.clone();next.event_world=city.event_world;
        next.territory=city.territory.clone();
        next.territory_progress=city.territory_progress.clone();
        if next.territory.is_none(){next.territory=Some(crate::territory::Territory{body:"terra".into(),position:[0.26,0.42],owner:city.id.clone(),auto:false,revision:0,surface_seed:None});}
        next.resize_territory(&map);
        candidate.kinds=map.remap_sites(&candidate.kinds,-1);
        candidate.road_modes=next.road_modes.clone();
        for plot in &mut candidate.plots{*plot=plot.map(|id|map.site(id as usize) as u16);}
        for id in candidate.home.iter_mut().chain(candidate.work.iter_mut()).chain(candidate.at.iter_mut()){
            if *id!=TRAVELLING{*id=map.node_option(*id as usize).ok_or("An active residence or trip cannot be mapped to the new city")? as u16;}
        }
        for person in &mut candidate.people{if let Some(a)=&mut person.appointment{a.site=map.site(a.site);}}
        for walk in candidate.bus_walks.values_mut(){walk.origin=map.node(walk.origin);walk.destination=map.node(walk.destination);walk.board=map.node(walk.board);walk.alight=map.node(walk.alight);for node in &mut walk.next_stops{*node=map.node(*node);}}
        candidate.rail.resize_territory(&map);
        let net=next.surface_network(target);
        candidate.traffic.resize_territory(&map,net,&mut candidate.trips)?;
        next.treasury-=quote.fee;next.spent=next.spent.saturating_add(quote.fee);next.economy.contractors+=quote.fee;
        next.economy.post(candidate.tick,"treasury","territory survey and development",quote.fee);
        next.territory.as_mut().unwrap().revision+=1;
        candidate.size=target;
        candidate.report[8]=candidate.traffic.net.nodes.len() as f64;
        candidate.report[9]=(candidate.traffic.net.links.len()-candidate.traffic.net.closed) as f64;
        if let Some(proposal)=quote.starter_plan {
            candidate.management_command(crate::management::Command::Approve{proposal})?;
        }
        if !candidate.matches(target,self.active_count){return Err("Expanded city failed settlement validation".into());}
        if candidate.total_funds()!=self.total_funds(){return Err("Expansion would violate cash conservation".into());}
        *self=candidate;
        Ok(self.management.as_ref().unwrap().ui_state())
    }
    pub fn new(count: usize, seed: u32, size: usize, kinds: &[i8]) -> Self {
        assert!(
            count <= 100_000
                && (2..=128).contains(&size)
                && size.is_multiple_of(2)
                && kinds.len() == size * size
        );
        let side = size / 2;
        let (mut housing, mut jobs, mut occupied) = (Vec::new(), Vec::new(), Vec::new());
        for (i, &k) in kinds.iter().enumerate() {
            if k < 0 || k == 11 || k == 18 {
                continue;
            }
            let node = i as u16;
            occupied.push(node);
            match k {
                0 | 5 | 19 | 25 => housing.push(node),
                9 => (),
                _ => jobs.push(node),
            }
        }
        if occupied.is_empty() {
            occupied.push(0)
        }
        let starts = if housing.is_empty() {
            &occupied
        } else {
            &housing
        };
        let ends = if jobs.is_empty() { &occupied } else { &jobs };
        let mut rng = Random(seed);
        let mut job_rng = Random(seed ^ 0xc9e8_4521);
        let mut s = Self {
            tick: 0,
            seed,
            size,
            kinds: kinds.to_vec(),
            road_modes: vec![0; crate::plan::segments(size)],
            management: None,
            rail: crate::rail::Railway::new(size),
            plots: vec![[0; 2]; count],
            home: vec![0; count],
            work: vec![0; count],
            at: vec![0; count],
            phase: vec![0; count],
            balance: vec![0; count],
            employed: vec![true; count],
            active: vec![true; count],
            active_ids: None,
            active_count: count,
            attendance: vec![0; count],
            completed: vec![0; count],
            travel_ticks: vec![0; count],
            recent_travel: vec![0; count],
            people: (0..count)
                .map(|id| {
                    crate::services::Person::adult(seed ^ (id as u32).wrapping_mul(2654435761))
                })
                .collect(),
            bus_walks: std::collections::BTreeMap::new(),
            visible_walkers: Vec::new(),
            trips: (0..count).map(|_| Trip::default()).collect(),
            arrivals: vec![],
            traffic: Traffic::new(size),
            report: vec![0.0; 52],
        };
        let node_for = |p: u16| ((p as usize / size / 2) * side + (p as usize % size) / 2) as u16;
        for i in 0..count {
            s.home[i] = starts[rng.pick(starts.len())];
            s.work[i] = ends[rng.pick(ends.len())];
            // Most workers choose among nearby employers. Keep one in five
            // unrestricted, and preserve the original home/shift RNG stream.
            if !cfg!(feature = "random-jobs") && i % 5 != 0 {
                let a = node_for(s.home[i]) as usize;
                let distance = |b: u16| {
                    let b = node_for(b) as usize;
                    (a % side).abs_diff(b % side) + (a / side).abs_diff(b / side)
                };
                for _ in 1..6 {
                    let candidate = ends[job_rng.pick(ends.len())];
                    if distance(candidate) < distance(s.work[i]) {
                        s.work[i] = candidate;
                    }
                }
            }
            s.plots[i] = [s.home[i], s.work[i]];
            s.home[i] = node_for(s.home[i]);
            s.work[i] = node_for(s.work[i]);
            s.phase[i] = rng.pick(DAY) as u16;
            // Distribute shift changes through the day instead of releasing everyone at startup.
            s.at[i] = if (s.phase[i] as usize) < HALF_DAY {
                s.work[i]
            } else {
                s.home[i]
            };
        }
        s.report[1] = count as f64;
        s.report[4] = count as f64;
        s.report[8] = s.traffic.net.nodes.len() as f64;
        s.report[9] = s.traffic.net.links.len() as f64;
        s.report[18] = DAY as f64;
        s.report[30] = -1.;
        s
    }
    pub fn install_roads(&mut self, mut net: crate::roads::Network, modes: &[u8]) {
        self.road_modes.copy_from_slice(modes);
        if let Some(city) = self.management.as_mut() {
            city.road_modes.copy_from_slice(modes);
            city.revision += 1;
            net = city.surface_network(self.size);
        }
        self.report[9] = (net.links.len() - net.closed) as f64;
        self.traffic.install(net);
    }
    pub fn apply_lots(&mut self, kinds: &[i8]) -> bool {
        if kinds.len() != self.size * self.size || kinds.iter().any(|k| !(-1..=29).contains(k)) {
            return false;
        }
        let is_home = |k: i8| matches!(k, 0 | 5 | 19 | 25);
        let is_job = |k: i8| k >= 0 && !matches!(k, 0 | 5 | 9 | 11 | 18 | 19 | 25);
        let size = self.size;
        let sandbox = self.management.as_ref().filter(|c| c.urban.sandbox);
        if let Some(city) = sandbox {
            if kinds.iter().enumerate().any(|(site, &kind)| {
                kind >= 0
                    && kind != self.kinds[site]
                    && !city.urban.parcels.contains_key(&site)
                    && !city.sites[site].locked
            }) {
                return false;
            }
        }
        let node = |p: usize| {
            sandbox.map_or((p / size / 2) * (size / 2) + (p % size) / 2, |c| {
                c.site_node(p, size)
            })
        };
        let replacement = |predicate: fn(i8) -> bool| {
            let candidates: Vec<_> = kinds
                .iter()
                .enumerate()
                .filter_map(|(id, &kind)| predicate(kind).then_some(id))
                .collect();
            let mut result = vec![None; kinds.len()];
            if !candidates.is_empty() {
                for (id, &kind) in kinds.iter().enumerate() {
                    if kind == self.kinds[id] || predicate(kind) {
                        continue;
                    }
                    result[id] = candidates
                        .iter()
                        .min_by_key(|&&candidate| {
                            (id / size).abs_diff(candidate / size)
                                + (id % size).abs_diff(candidate % size)
                        })
                        .copied();
                }
            }
            result
        };
        let homes = replacement(is_home);
        let jobs = replacement(is_job);
        for (id, plots) in self.plots.iter_mut().enumerate() {
            if let Some(home) = homes[plots[0] as usize] {
                plots[0] = home as u16;
                self.home[id] = node(home) as u16;
            }
            if let Some(job) = jobs[plots[1] as usize] {
                plots[1] = job as u16;
                self.work[id] = node(job) as u16;
            }
        }
        self.kinds.copy_from_slice(kinds);
        if let Some(city) = self.management.as_mut().filter(|c| c.urban.sandbox) {
            for (site, &kind) in kinds.iter().enumerate() {
                if city.sites[site].kind != kind {
                    city.sites[site].kind = kind;
                    city.sites[site].building =
                        (kind >= 0).then(|| format!("sandbox/building/{site}"));
                }
            }
        }
        true
    }
    fn node_for(&self, plot: usize) -> u16 {
        self.management.as_ref().map_or_else(
            || crate::utilities::node_for(plot, self.size),
            |c| c.site_node(plot, self.size),
        ) as u16
    }

    fn sync_management_roads(&mut self) {
        let city = self.management.as_ref().unwrap();
        let net = city.surface_network(self.size);
        self.road_modes.clone_from(&city.road_modes);
        self.report[9] = (net.links.len() - net.closed) as f64;
        self.traffic.install(net);
    }
    pub(crate) fn install_planet_survey(&mut self,terrain:crate::terrain::Terrain){
        if let Some(city)=self.management.as_mut(){city.terrain=Some(terrain);city.revision+=1;}
        self.sync_management_roads();
    }

    fn sandbox_layout(
        &mut self,
        settings: crate::urban_layout::Settings,
        kinds: Vec<i8>,
        levels: Vec<u8>,
        locks: Vec<bool>,
        candidate: Option<crate::urban_layout::Candidate>,
    ) -> Result<serde_json::Value, String> {
        use crate::management::{Area, City, Directive, Metrics, Status};
        use crate::terrain::SurveyKind;
        use crate::urban_layout::Style;
        let size = self.size;
        if kinds.len() != size * size
            || levels.len() != kinds.len()
            || locks.len() != kinds.len()
            || kinds.iter().any(|&k| !(-1..=29).contains(&k))
            || levels.iter().any(|&l| !(1..=7).contains(&l))
        {
            return Err("Invalid sandbox plot settings".into());
        }
        if self.management.as_ref().is_some_and(|c| !c.urban.sandbox) {
            return Err("Sandbox layouts require the sandbox editor".into());
        }
        let mut city = City::new(
            "sandbox".into(),
            false,
            &vec![-1; kinds.len()],
            levels.clone(),
            vec![false; kinds.len()],
            vec![0; crate::plan::segments(size)],
        )?;
        let (survey, bounds) = match settings.style {
            Style::Waterfront | Style::Organic => {
                (Some(SurveyKind::River), [-650., -500., 550., 500.])
            }
            Style::CanalCity => (Some(SurveyKind::Canals), [-350., -350., 500., 500.]),
            Style::Archipelago => (Some(SurveyKind::Archipelago), [-350., -350., 500., 500.]),
            Style::HillsideTerraces => (Some(SurveyKind::Hillside), [-400., -400., 400., 400.]),
            Style::Canyon => (Some(SurveyKind::Canyon), [-350., -350., 500., 500.]),
            Style::CraterHabitat => (Some(SurveyKind::Crater), [-400., -400., 500., 500.]),
            _ => (None, [-400., -400., 400., 400.]),
        };
        if let Some(kind) = survey {
            city.survey_terrain(size, settings.seed, kind)?;
        }
        for (site, locked) in locks.iter().copied().enumerate() {
            if locked {
                if kinds[site] >= 0
                    && city
                        .terrain
                        .as_ref()
                        .is_some_and(|terrain| !terrain.buildable(site))
                {
                    return Err(
                        "A locked building conflicts with the selected terrain survey".into(),
                    );
                }
                city.sites[site].locked = true;
                city.sites[site].kind = kinds[site];
                if kinds[site] >= 0 {
                    city.sites[site].building = Some(format!("sandbox/building/{site}"));
                }
            }
        }
        let low = (1. - size as f64 / 2.) * 50.;
        let high = low + size as f64 * 50.;
        let [x, z, xx, zz] = bounds.map(|v: f64| v.clamp(low + 10., high - 10.));
        let area = Area {
            id: "sandbox-layout".into(),
            name: "Sandbox layout".into(),
            polygon: vec![[x, z], [xx, z], [xx, zz], [x, zz]],
        };
        city.found("Sandbox".into(), 2_000_000, area.clone(), size)?;
        let directive: Directive = serde_json::from_value(serde_json::json!({"area":area,"family":"transport","target":1,"levels":1,"budget":2000000,"priority":3,"reserve_service":false,"zone":[],"roads":[],"road_mode":0})).unwrap();
        let Some(candidate) = candidate else {
            return Ok(serde_json::to_value(crate::urban_design::generate(
                &city, directive, settings, size, 0,
            )?)
            .unwrap());
        };
        let access = candidate
            .proposal
            .projects
            .first()
            .ok_or("Sandbox layout has no access project")?
            .id;
        crate::urban_design::approve(
            &mut city,
            directive,
            settings,
            candidate,
            size,
            0,
            Metrics::default(),
        )?;
        city.urban.commission_access(access, size, 0);
        for p in city.plans.iter_mut().flat_map(|p| &mut p.projects) {
            p.status = Status::Complete;
        }
        city.committed = 0;
        city.urban.sandbox = true;
        for &site in city.urban.parcels.keys() {
            if locks[site] {
                continue;
            }
            // A sandbox parcel accepts the original single-tile voxel styles.
            let kind = kinds[site];
            if (0..26).contains(&kind) {
                city.sites[site].kind = kind;
                city.sites[site].building = Some(format!("sandbox/building/{site}"));
            }
        }
        let actual: Vec<_> = city.sites.iter().map(|s| s.kind).collect();
        let mut next = Population::new(self.active_count, settings.seed, size, &actual);
        next.management = Some(city);
        for id in 0..next.plots.len() {
            let [home, work] = next.plots[id];
            next.home[id] = next.node_for(home as usize);
            next.work[id] = next.node_for(work as usize);
            next.at[id] = if (next.phase[id] as usize) < HALF_DAY {
                next.work[id]
            } else {
                next.home[id]
            };
        }
        next.sync_management_roads();
        let result = next.management.as_ref().unwrap().ui_state();
        *self = next;
        Ok(result)
    }

    pub fn management_command(
        &mut self,
        command: crate::management::Command,
    ) -> Result<serde_json::Value, String> {
        self.management_command_with_view(command, false)
    }

    pub fn management_command_with_view(
        &mut self,
        command: crate::management::Command,
        view_only: bool,
    ) -> Result<serde_json::Value, String> {
        use crate::management::{City, Command, Household};
        if matches!(&command, Command::AssessTerritory) {
            let city=self.management.as_ref().ok_or("City not initialized")?;
            return Ok(serde_json::to_value(crate::territory::assessment(city,self.size)).unwrap());
        }
        if let Command::ApproveTerritory { revision, target } = &command {
            return self.expand_territory(*revision,*target);
        }
        if let Command::ReserveTerritory { revision, target } = &command { return self.reserve_territory(*revision,*target); }
        if let Command::CommissionTerritory { id } = &command { return self.commission_territory(*id); }
        if let Command::CancelTerritory { id } = &command { return self.cancel_territory(*id); }
        if matches!(&command, Command::AuditState) {
            let city = self.management.as_ref().ok_or("City not initialized")?;
            let mut unpaid_households = 0;
            let mut unpaid_with_employment = 0;
            let mut households_without_employment = 0;
            let mut households_below_rent_reserve = 0;
            let mut retired_residents = 0;
            for household in city.households.iter().filter(|household| household.active) {
                let employed = household.members.iter().any(|&id| self.employed[id]);
                let savings = household.members.iter().map(|&id| self.balance[id].max(0) as u64).sum::<u64>();
                let rent = u64::from(city.services.fields[household.home].rent.max(10));
                unpaid_households += usize::from(household.unpaid_days > 0);
                unpaid_with_employment += usize::from(household.unpaid_days > 0 && employed);
                households_without_employment += usize::from(!employed);
                households_below_rent_reserve += usize::from(savings < rent * 3);
                retired_residents += household.members.iter().filter(|&&id| self.people[id].age >= 65).count();
            }
            let mut commute_count = 0u64;
            let mut commute_ticks = 0u64;
            let mut long_commutes = std::collections::BTreeMap::<(u16, u16), (u32, u64)>::new();
            for id in 0..self.plots.len() {
                if !self.active[id] || !self.employed[id] || self.recent_travel[id] == 0 || self.home[id] == self.work[id] {
                    continue;
                }
                let duration = u64::from(self.recent_travel[id]) / 16;
                commute_count += 1;
                commute_ticks += duration;
                if duration >= 90 {
                    let group = long_commutes.entry((self.home[id], self.work[id])).or_default();
                    group.0 += 1;
                    group.1 += duration;
                }
            }
            let mut commute_groups: Vec<_> = long_commutes.into_iter().collect();
            commute_groups.sort_unstable_by_key(|&(stops, (count, _))| (std::cmp::Reverse(count), stops));
            commute_groups.truncate(8);
            let mut cargo = std::collections::BTreeMap::<String, (usize, u64, u32)>::new();
            for &index in &city.logistics.active_shipments {
                let shipment = &city.logistics.shipments[index];
                let key = format!("{:?}/{:?}", shipment.commodity, shipment.state);
                let totals = cargo.entry(key).or_default();
                totals.0 += 1;
                totals.1 += shipment.quantity;
                totals.2 = totals.2.max(self.tick.saturating_sub(shipment.departed.unwrap_or(shipment.created)));
            }
            let delayed: Vec<_> = city.logistics.active_shipments.iter().copied()
                .filter(|&index| {
                    let shipment = &city.logistics.shipments[index];
                    matches!(shipment.state, crate::logistics::CargoState::InTransit | crate::logistics::CargoState::Blocked) &&
                        self.tick.saturating_sub(shipment.departed.unwrap_or(shipment.created)) > DAY as u32
                }).take(64).collect();
            let vehicles = delayed.iter().map(|&index| crate::logistics::freight_vehicle(index) as u32).collect();
            let locations = self.traffic.cargo_locations(&vehicles, &self.trips);
            let delayed_cargo: Vec<_> = delayed.iter().map(|&index| {
                let shipment = &city.logistics.shipments[index];
                let vehicle = crate::logistics::freight_vehicle(index);
                let trip = self.trips.get(vehicle);
                let blocked = shipment.state == crate::logistics::CargoState::Blocked;
                let reachable = blocked.then(|| self.traffic.net.reachable(shipment.origin, false)
                    .get(shipment.destination).copied().unwrap_or(false));
                serde_json::json!({
                    "shipment": shipment, "vehicle": vehicle, "location": locations.get(&(vehicle as u32)),
                    "origin_queue": self.traffic.departure_queue_len(shipment.origin), "route_reachable": reachable,
                    "next_lane": trip.and_then(|trip| trip.route.last()),
                    "remaining_lanes": trip.map(|trip| trip.route.len()),
                    "wait": trip.map(|trip| trip.wait)
                })
            }).collect();
            return Ok(serde_json::json!({
                "delayed_cargo": delayed_cargo,
                "total_funds": self.total_funds(), "initial_total": city.economy.initial_total,
                "employers": city.economy.employers, "landlords": city.economy.landlords,
                "shops": city.economy.shops, "contractors": city.economy.contractors,
                "departed": city.economy.departed, "ledger_records": city.economy.ledger.len(),
                "external_suppliers": city.logistics.external_cash, "cargo_escrow": city.logistics.escrow,
                "private_escrow": city.logistics.private_escrow, "bank": city.strategy.bank,
                "grant_fund": city.strategy.grant_fund,
                "shipment_records": city.logistics.shipments.len(), "household_records": city.households.len(),
                "household_budget": { "unpaid_households": unpaid_households,
                    "unpaid_with_employment": unpaid_with_employment,
                    "households_without_employment": households_without_employment,
                    "households_below_rent_reserve": households_below_rent_reserve,
                    "retired_residents": retired_residents },
                "commute": { "observed_workers": commute_count,
                    "average_ticks": commute_ticks.checked_div(commute_count).unwrap_or(0),
                    "long_commute_groups": commute_groups },
                "active_cargo": cargo, "trip_slots": self.trips.len()
            }));
        }
        if let Command::SandboxLayout {
            settings,
            kinds,
            levels,
            locks,
            candidate,
        } = command
        {
            return self.sandbox_layout(settings, kinds, levels, locks, candidate.map(|c| *c));
        }
        if let Command::Initialize {
            id,
            founded,
            levels,
            locks,
            view_only,
        } = command
        {
            if self.management.is_some() {
                return Err("City already initialized".into());
            }
            let mut city = City::new(
                id,
                founded,
                &self.kinds,
                levels,
                locks,
                self.road_modes.clone(),
            )?;
            let mut homes = std::collections::BTreeMap::<usize, Vec<usize>>::new();
            for (id, &[home, _]) in self.plots.iter().enumerate() {
                homes.entry(home as usize).or_default().push(id);
            }
            for (home, members) in homes {
                for pair in members.chunks(2) {
                    city.households.push(Household {
                        id: city.households.len(),
                        home,
                        members: pair.to_vec(),
                        active: true,
                        unpaid_days: 0,
                    });
                }
            }
            city.economy.initial_total += self.balance.iter().sum::<i64>();
            city.open_businesses(self.tick);
            city.observe_events(self.tick, self.seed, self.size, false);
            self.management = Some(city);
            self.sync_management_roads();
            return Ok(if view_only {
                self.management.as_ref().unwrap().ui_state()
            } else {
                self.management.as_ref().unwrap().state_json()
            });
        }
        let city = self.management.as_mut().ok_or("City not initialized")?;
        let sync = matches!(
            &command,
            Command::SurveyTerrain { .. } | Command::Flood { .. } | Command::ApproveLayout { .. }
        );
        let refresh_events = !matches!(&command, Command::State | Command::UiState | Command::EventState | Command::Summary);
        match command {
            Command::SurveyTerrain { seed, kind } => city.survey_terrain(self.size, seed, kind)?,
            Command::Flood { area } => {
                let before: u64 = city.sites.iter().map(|site| u64::from(site.condition)).sum();
                city.flood(&area, self.size)?;
                let after: u64 = city.sites.iter().map(|site| u64::from(site.condition)).sum();
                city.events.flood_started(Some(area), self.tick, before.saturating_sub(after));
                let flooded = &city.terrain.as_ref().unwrap().flooded;
                for (person, (&active, plots)) in self
                    .people
                    .iter_mut()
                    .zip(self.active.iter().zip(&self.plots))
                {
                    if active && flooded.contains(&(plots[0] as usize)) {
                        person.health = person.health.saturating_sub(10);
                        person.satisfaction = person.satisfaction.saturating_sub(15);
                    }
                }
            }
            Command::EventState => return Ok(city.events.report(city, self.tick)),
            Command::EventScheduleFlood { area, delay } => {
                let sites = crate::events::Events::can_schedule(city, &area, self.size)?;
                city.events.schedule(area, sites, self.tick, delay)?;
                city.revision += 1;
            }
            Command::EventCancelForecast => {
                if !city.events.cancel_forecast(self.tick) { return Err("No flood forecast to cancel".into()); }
                city.revision += 1;
            }
            Command::EventAutomaticFloods { enabled } => {
                if enabled && (!city.founded || city.terrain.is_none() || !crate::management::profile_rules().disasters) {
                    return Err("Automatic floods require a founded city with a terrain survey and enabled disasters".into());
                }
                city.events.automatic_floods = enabled;
                city.revision += 1;
            }
            Command::Found { name, budget, area } => city.found(name, budget, area, self.size)?,
            Command::Assess { directive } => {
                if directive.family == crate::management::Family::Launch {
                    return Err(
                        "Authorize spacecraft assembly through the campaign launch program".into(),
                    );
                }
                return Ok(
                    serde_json::to_value(city.assess(directive, self.size, self.tick)?).unwrap(),
                );
            }
            Command::GenerateLayout {
                directive,
                settings,
            } => {
                return Ok(serde_json::to_value(crate::urban_layout::generate(
                    city, directive, settings, self.size, self.tick,
                )?)
                .unwrap());
            }
            Command::ApproveLayout {
                directive,
                settings,
                candidate,
            } => {
                let baseline = city.measure(
                    &directive.area,
                    self.size,
                    crate::management::PeopleView {
                        plots: &self.plots,
                        employed: &self.employed,
                        active: &self.active,
                        trips: &self.completed,
                        travel_ticks: &self.travel_ticks,
                        people: &self.people,
                    },
                    &self.traffic.net,
                )?;
                if candidate.geometry.is_some() {
                    crate::urban_design::approve(
                        city, directive, settings, *candidate, self.size, self.tick, baseline,
                    )?;
                } else {
                    if candidate.proposal.revision != city.revision
                        || !crate::urban_layout::generate(
                            city,
                            directive,
                            settings,
                            self.size,
                            candidate.proposal.tick,
                        )?
                        .iter()
                        .any(|c| c == candidate.as_ref())
                    {
                        return Err("Layout changed since assessment".into());
                    }
                    if !candidate.proposal.blockers.is_empty()
                        || candidate.proposal.projects.is_empty()
                    {
                        return Err("Proposal has unresolved blockers".into());
                    }
                    city.commit_verified(candidate.proposal.clone(), self.tick, baseline);
                    crate::urban_expansion::record_grid(
                        city,
                        city.plans.last().unwrap().id,
                        &candidate,
                        settings,
                    );
                }
            }
            Command::SurveyExpansion {
                source,
                mode,
                direction,
                extent,
            } => {
                return Ok(serde_json::to_value(crate::urban_expansion::suggest(
                    city, source, mode, direction, extent, self.size,
                )?)
                .unwrap());
            }
            Command::SaveMasterPlan {
                directive,
                settings,
                candidate,
                reserve,
            } => crate::urban_expansion::save(
                city, directive, settings, *candidate, reserve, self.size,
            )?,
            Command::RemoveMasterPlan { id, revision } => {
                crate::urban_expansion::remove(city, id, revision)?
            }
            Command::Approve { proposal } => {
                if proposal.directive.family == crate::management::Family::Launch {
                    return Err(
                        "Authorize spacecraft assembly through the campaign launch program".into(),
                    );
                }
                let baseline = city.measure(
                    &proposal.directive.area,
                    self.size,
                    crate::management::PeopleView {
                        plots: &self.plots,
                        employed: &self.employed,
                        active: &self.active,
                        trips: &self.completed,
                        travel_ticks: &self.travel_ticks,
                        people: &self.people,
                    },
                    &self.traffic.net,
                )?;
                city.approve(proposal, self.size, self.tick, baseline)?;
            }
            Command::Query { area } => {
                return Ok(serde_json::to_value(city.measure(
                    &area,
                    self.size,
                    crate::management::PeopleView {
                        plots: &self.plots,
                        employed: &self.employed,
                        active: &self.active,
                        trips: &self.completed,
                        travel_ticks: &self.travel_ticks,
                        people: &self.people,
                    },
                    &self.traffic.net,
                )?)
                .unwrap())
            }
            Command::UtilityBranch {
                utility,
                segment,
                open,
            } => {
                city.utilities.set_branch(utility, segment, open)?;
                city.events.set_manual_branch(utility, segment, open);
                city.solve_utilities(self.size, false);
                city.revision += 1;
            }
            Command::Cancel { plan_id } => city.cancel(plan_id)?,
            Command::Policy { revision, policy } => city.set_policy(revision, policy)?,
            Command::Borrow { amount } => city.borrow(amount, self.tick)?,
            Command::Repay { amount } => city.repay(amount, self.tick)?,
            Command::Prioritize {
                plan_id,
                priority,
                revision,
            } => city.prioritize(plan_id, priority, revision)?,
            Command::State => (),
            Command::AuditState => unreachable!("Handled before borrowing the city"),
            Command::UiState => return Ok(city.ui_state()),
            Command::TerritoryAuto { enabled } => {
                if let Some(territory)=city.territory.as_mut(){territory.auto=enabled;city.revision+=1;}
            }
            Command::AssessTerritory | Command::ApproveTerritory { .. } | Command::ReserveTerritory { .. } | Command::CommissionTerritory { .. } | Command::CancelTerritory { .. } => unreachable!("Handled before borrowing the city"),
            Command::TreasuryReport { days, before } => return city.treasury_report(self.tick, days, before, &[]),
            Command::BuildingCashflows { sites } => {
                if sites.len() > 1024 || sites.iter().any(|&site| site >= city.sites.len()) {
                    return Err("Invalid cashflow viewport".into());
                }
                return Ok(serde_json::json!({"city_id":city.id,"effects":city.economy.cash_feedback.take_visible(self.tick, &sites)}));
            }
            Command::MaintenanceCoverage { site } => {
                if !city.services.facilities.get(&site).is_some_and(|facility| {
                    facility.kind == crate::services::ServiceKind::Maintenance
                }) {
                    return Err("Select a commissioned maintenance center".into());
                }
                return Ok(serde_json::json!(city.maintenance_coverage(
                    site,
                    self.size,
                    &self.traffic.net
                )));
            }
            Command::Summary => {
                return Ok(serde_json::json!({"revision":city.revision,"treasury":city.treasury}))
            }
            Command::Initialize { .. } | Command::SandboxLayout { .. } => unreachable!(),
        }
        if refresh_events { city.observe_events(self.tick, self.seed, self.size, false); }
        let result = if view_only { city.ui_state() } else { city.state_json() };
        if sync {
            self.sync_management_roads();
        }
        Ok(result)
    }

    /// The physical resident namespace must remain below the freight namespace.
    /// A departed person with an outstanding financial, civic or transport
    /// reference keeps their slot until that reference is resolved.
    fn reusable_resident_slots(&self, city: &crate::management::City, limit: usize) -> Vec<usize> {
        use std::collections::BTreeSet;
        if limit == 0 { return Vec::new(); }
        let mut referenced: BTreeSet<usize> = city.households.iter().filter(|household| household.active)
            .flat_map(|household| household.members.iter().copied()).collect();
        referenced.extend(self.rail.active_rider_ids());
        referenced.extend(self.bus_walks.keys().copied());
        for route in &city.buses.routes {
            referenced.extend(route.queues.iter().flatten().copied());
            referenced.extend(route.onboard.iter().copied());
        }
        for facility in city.specializations.facilities.values() {
            referenced.extend(facility.books.keys().copied());
            referenced.extend(facility.deposits.keys().copied());
        }
        referenced.extend(city.specializations.civic.cases.iter().map(|case| case.resident));
        referenced.extend(city.specializations.civic.household_loans.keys()
            .filter_map(|key| key.split_once('/').and_then(|(_, resident)| resident.parse::<usize>().ok())));
        let mobility = &city.specializations.mobility;
        referenced.extend(mobility.rides.keys().copied());
        referenced.extend(mobility.charging.keys().copied());
        referenced.extend(mobility.transfer_starts.keys().copied());
        let candidates: Vec<_> = self.active.iter().enumerate().filter_map(|(id, &active)| {
            (!active && self.balance[id] == 0 && self.at[id] == self.home[id] && !referenced.contains(&id))
                .then_some(id)
        }).take(limit * 2).collect();
        let vehicles = candidates.iter().map(|&id| id as u32).collect();
        let locations = self.traffic.cargo_locations(&vehicles, &self.trips);
        candidates.into_iter().filter(|id| !locations.contains_key(&(*id as u32))).take(limit).collect()
    }

    fn add_migrant(&mut self, home: usize, job: usize, employed: bool, recycled_slot: Option<usize>) -> usize {
        let id = recycled_slot.unwrap_or(self.plots.len());
        let home_node = self.node_for(home);
        let work_node = self.node_for(job);
        let seed = self.seed ^ (id as u32).wrapping_mul(2654435761)
            ^ recycled_slot.map_or(0, |_| self.tick.rotate_left(13));
        let phase = Random(seed).pick(DAY) as u16;
        let person = if employed { crate::services::Person::adult(seed) }
            else { crate::services::Person::child(seed) };
        if recycled_slot.is_some() {
            self.plots[id] = [home as u16, job as u16];
            self.home[id] = home_node;
            self.work[id] = work_node;
            self.at[id] = home_node;
            self.phase[id] = phase;
            self.balance[id] = 0;
            self.employed[id] = employed;
            self.active[id] = true;
            self.attendance[id] = 0;
            self.completed[id] = 0;
            self.travel_ticks[id] = 0;
            self.recent_travel[id] = 0;
            self.people[id] = person;
        } else {
            self.plots.push([home as u16, job as u16]);
            self.home.push(home_node);
            self.work.push(work_node);
            self.at.push(home_node);
            self.phase.push(phase);
            self.balance.push(0);
            self.employed.push(employed);
            self.active.push(true);
            self.attendance.push(0);
            self.completed.push(0);
            self.travel_ticks.push(0);
            self.recent_travel.push(0);
            self.people.push(person);
        }
        if id >= self.trips.len() { self.trips.resize_with(id + 1, Trip::default); }
        self.trips[id] = Trip::default();
        self.active_ids = None;
        self.active_count += 1;
        id
    }

    fn migrate(&mut self, migration_cap: usize) {
        use crate::management::Household;
        let Some(city) = self.management.as_ref() else {
            return;
        };
        if !city.founded || !city.utility_available {
            return;
        }
        let mut used_homes = vec![0; self.kinds.len()];
        let mut used_jobs = vec![0; self.kinds.len()];
        let staff_targets = city.operating_staff_targets();
        let jobs = |site| city.operating_job_capacity(site, &staff_targets);
        for household in &city.households {
            if household.active {
                used_homes[household.home] += 1;
            }
        }
        for (id, &[_, work]) in self.plots.iter().enumerate() {
            if self.active[id] && self.employed[id] {
                used_jobs[work as usize] += 1;
            }
        }
        let mut available: Vec<_> = city
            .sites
            .iter()
            .enumerate()
            .filter_map(|(id, _)| {
                let vacancy = jobs(id).saturating_sub(used_jobs[id]);
                (vacancy > 0).then_some((id, vacancy))
            })
            .collect();
        let mut arrivals = Vec::new();
        let demolition = city.demolition_sites();
        // The migration cap applies to living residents, and retired slots
        // permit long-running cities to admit new cohorts within the ID range.
        let appendable = crate::logistics::FREIGHT_BASE.saturating_sub(self.plots.len());
        let migration_limit = 12.min(migration_cap.saturating_sub(self.active_count) / 2);
        let recycled = self.reusable_resident_slots(city, (migration_limit * 2).saturating_sub(appendable));
        let mut limit = migration_limit.min((appendable + recycled.len()) / 2);
        for (home, site) in city.sites.iter().enumerate() {
            if limit == 0 { break; }
            if demolition.contains(&home)
                || site.housing() <= used_homes[home]
                || available.is_empty()
                || !city.utilities.coverage[home].supplied()
            {
                continue;
            }
            let home_node = self.node_for(home) as usize;
            if self.traffic.net.nodes[home_node].outgoing.is_empty() {
                continue;
            }
            let mut reachable = self.traffic.net.round_trip_reachable(home_node);
            city.extend_specialty_reachability(home_node, &self.traffic.net, &mut reachable);
            for _ in used_homes[home]..site.housing() {
                if limit == 0 { break; }
                let nearest = available
                    .iter()
                    .enumerate()
                    .filter(|(_, (work, capacity))| {
                        *capacity > 0 && reachable[self.node_for(*work) as usize]
                    })
                    .min_by_key(|(_, (work, _))| {
                        (home / self.size).abs_diff(*work / self.size)
                            + (home % self.size).abs_diff(*work % self.size)
                    })
                    .map(|(index, _)| index);
                let Some(index) = nearest else { break };
                let work = available[index].0;
                available[index].1 -= 1;
                arrivals.push((home, work));
                limit -= 1;
            }
        }
        let mut recycled = recycled.into_iter();
        let mut reused = std::collections::BTreeSet::new();
        for (home, work) in arrivals {
            let mut members = Vec::with_capacity(2);
            for (job, employed) in [(work, true), (home, false)] {
                let slot = if self.plots.len() == crate::logistics::FREIGHT_BASE {
                    let id = recycled.next().expect("migration reserved a reusable resident slot");
                    reused.insert(id);
                    Some(id)
                } else { None };
                members.push(self.add_migrant(home, job, employed, slot));
            }
            let city = self.management.as_mut().unwrap();
            city.households.push(Household {
                id: city.households.last().map_or(0, |household| household.id + 1),
                home,
                members,
                active: true,
                unpaid_days: 0,
            });
        }
        if !reused.is_empty() {
            for household in self.management.as_mut().unwrap().households.iter_mut().filter(|household| !household.active) {
                // Historical household records remain, but their released slots
                // must never be interpreted as members of the new household.
                household.members.retain(|id| !reused.contains(id));
            }
        }
    }

    fn dispatch_cargo(&mut self) {
        use crate::logistics::{CargoState, Commodity};
        let Some(city) = self.management.as_mut() else {
            return;
        };
        let old_count = city.logistics.shipments.len();
        city.prepare_cargo(self.tick, self.size, &self.traffic.net, |origin| self.traffic.freight_source_available(origin));
        city.prepare_waste(self.tick, self.size, &self.traffic.net);
        let mut changed = old_count != city.logistics.shipments.len();
        let (active, active_waste) = city
            .logistics
            .active_shipments
            .iter()
            .filter(|&&id| city.logistics.shipments[id].state == CargoState::InTransit)
            .fold((0usize, 0usize), |(general, waste), &id| {
                if city.logistics.shipments[id].commodity == Commodity::Waste { (general, waste + 1) }
                else { (general + 1, waste) }
            });
        let mut slots = 64usize.saturating_sub(active);
        // Commissioned treatment facilities provide dedicated collection trucks.
        // Each remains a real routed road vehicle with a finite cargo load.
        let waste_capacity = city.utilities.waste.facilities.values()
            .filter(|facility| city.utilities.coverage[facility.site].supplied())
            .map(|facility| facility.capacity as usize).sum::<usize>();
        let mut waste_slots = (waste_capacity.div_ceil(64).min(256)).saturating_sub(active_waste);
        let mut local = vec![];
        let pending: Vec<_> = city.logistics.active_shipments.iter().copied().collect();
        for id in pending {
            let ship = &mut city.logistics.shipments[id];
            if !matches!(ship.state, CargoState::Reserved | CargoState::Blocked) {
                continue;
            }
            let slots = if ship.commodity == Commodity::Waste { &mut waste_slots } else { &mut slots };
            if *slots == 0 { continue; }
            if ship.origin == ship.destination {
                ship.state = CargoState::Reserved;
                local.push(ship.id);
                continue;
            }
            let vehicle = crate::logistics::freight_vehicle(id);
            if vehicle >= self.trips.len() {
                self.trips.resize_with(vehicle + 1, Trip::default);
            }
            let trip = &mut self.trips[vehicle];
            trip.goal = ship.destination;
            trip.started = self.tick;
            if self.traffic.depart(vehicle, ship.origin, trip) {
                changed = true;
                ship.state = CargoState::InTransit;
                ship.departed = Some(self.tick);
                *slots -= 1;
            } else {
                if ship.state != CargoState::Blocked {
                    changed = true;
                }
                ship.state = CargoState::Blocked;
            }
        }
        for id in local {
            city.receive_cargo(id, self.tick);
        }
        if changed {
            city.revision += 1;
        }
    }

    fn staff_services(&mut self) {
        let Some(city) = self.management.as_ref() else {
            return;
        };
        if city.services.facilities.is_empty() && city.specializations.facilities.is_empty() {
            return;
        }
        let mut counts = vec![0u32; self.kinds.len()];
        let targets = city.operating_staff_targets();
        for (id, &[_, work]) in self.plots.iter().enumerate() {
            if self.active[id] && self.employed[id] {
                counts[work as usize] += 1;
            }
        }
        // Release surplus public-service posts when the employee is home, so
        // freed workers can take reachable vacancies in the private economy.
        if targets.iter().any(|(&site, &target)| counts[site] > target) {
            for id in 0..self.plots.len() {
                let site = self.plots[id][1] as usize;
                if self.active[id] && self.employed[id] && self.at[id] == self.home[id] && self.people[id].appointment.is_none()
                    && targets.get(&site).is_some_and(|&target| counts[site] > target) {
                    self.employed[id] = false;
                    self.work[id] = self.home[id];
                    self.plots[id][1] = self.plots[id][0];
                    counts[site] -= 1;
                }
            }
        }
        for facility in city.services.facilities.values() {
            let site = facility.site;
            let target = targets[&site];
            if !city.utilities.coverage[site].supplied() || counts[site] >= target {
                continue;
            }
            let node = self.node_for(site);
            let reachable = self.traffic.net.round_trip_reachable(node as usize);
            while counts[site] < target {
                let candidate = (0..self.plots.len())
                    .filter(|&id| {
                        self.active[id]
                            && self.people[id].age >= 18
                            && self.people[id].age < 65
                            && self.at[id] == self.home[id]
                            && reachable[self.home[id] as usize]
                            && !(self.employed[id]
                                && city
                                    .services
                                    .facilities
                                    .contains_key(&(self.plots[id][1] as usize)))
                    })
                    .min_by_key(|&id| {
                        let home = self.plots[id][0] as usize;
                        (
                            self.employed[id],
                            (home / self.size).abs_diff(site / self.size)
                                + (home % self.size).abs_diff(site % self.size),
                        )
                    });
                let Some(id) = candidate else { break };
                if self.employed[id] {
                    counts[self.plots[id][1] as usize] =
                        counts[self.plots[id][1] as usize].saturating_sub(1);
                }
                self.work[id] = node;
                self.plots[id][1] = site as u16;
                self.employed[id] = true;
                counts[site] += 1;
            }
        }
        if let Some(city) = self.management.as_mut() {
            for facility in city.services.facilities.values_mut() {
                facility.staff = counts[facility.site].min(facility.staff_needed());
                facility.staffed_capacity = if !city.utilities.coverage[facility.site].supplied() {
                    0
                } else if facility.kind == crate::services::ServiceKind::Park {
                    facility.capacity
                } else {
                    facility
                        .capacity
                        .min(facility.staff * facility.kind.ratio())
                };
            }
            city.update_specialty_availability(self.size, &self.traffic.net, &counts, self.tick);
        }
    }

    fn match_jobs(&mut self) {
        let Some(city) = self.management.as_ref() else {
            return;
        };
        let mut used = vec![0u32; self.kinds.len()];
        for (id, &[_, work]) in self.plots.iter().enumerate() {
            if self.active[id] && self.employed[id] {
                used[work as usize] += 1;
            }
        }
        // A mature city may have thousands of empty plots and very few
        // available positions. Eliminate unavailable plots once per matching
        // pass, retaining the original ascending site order for tie-breaking.
        let staff_targets = city.operating_staff_targets();
        let vacancies: Vec<_> = city.sites.iter().enumerate().filter_map(|(site, _)| {
            let capacity = city.operating_job_capacity(site, &staff_targets);
            (capacity > used[site]).then_some((site, capacity))
        }).collect();
        let mut remaining_slots: u64 = vacancies.iter()
            .map(|&(site, capacity)| u64::from(capacity - used[site])).sum();
        if remaining_slots == 0 {
            return;
        }
        let mut reachability = std::collections::BTreeMap::new();
        let rebalance = self.tick > 0 && (self.tick as usize).is_multiple_of(DAY);
        for id in 0..self.plots.len() {
            if !self.active[id]
                || !(18..65).contains(&self.people[id].age)
                || self.at[id] != self.home[id]
                || self.people[id].appointment.is_some()
            {
                continue;
            }
            let home = self.plots[id][0] as usize;
            let old_work = self.plots[id][1] as usize;
            let distance = |site: usize| {
                (home / self.size).abs_diff(site / self.size)
                    + (home % self.size).abs_diff(site % self.size)
            };
            // Revisit long private-sector commutes and posts that cannot fund
            // their assigned payroll once per day. Preserve employment until
            // there is a real reachable alternative, leaving civic staff and
            // residents in transit or appointments undisturbed.
            let employed = self.employed[id];
            let unfunded = employed && rebalance && city.logistics.businesses.contains_key(&old_work)
                && used[old_work] > city.operating_job_capacity(old_work, &staff_targets);
            if employed && (!rebalance || (!unfunded && distance(old_work) < 8) || city.services.facilities.contains_key(&old_work)) {
                continue;
            }
            let origin = self.home[id] as usize;
            let reachable = reachability.entry(origin).or_insert_with(|| {
                let mut reachable = self.traffic.net.round_trip_reachable(origin);
                city.extend_specialty_reachability(origin, &self.traffic.net, &mut reachable);
                reachable
            });
            let site = vacancies.iter().copied()
                .filter(|&(site, capacity)| capacity > used[site] && reachable[self.node_for(site) as usize] &&
                    (!employed || unfunded || distance(site) + 3 <= distance(old_work)))
                .min_by_key(|(site, _)| distance(*site))
                .map(|(site, _)| site);
            let Some(site) = site else { continue };
            if employed { used[old_work] -= 1; }
            self.work[id] = self.node_for(site);
            self.plots[id][1] = site as u16;
            self.employed[id] = true;
            used[site] += 1;
            remaining_slots -= 1;
            if remaining_slots == 0 {
                break;
            }
        }
    }
    fn assign_service_visits(&mut self) {
        use crate::services::{Appointment, ServiceKind};
        let Some(city) = self.management.as_mut() else {
            return;
        };
        let mut workers = vec![0; self.kinds.len()];
        let mut outstanding = std::collections::BTreeMap::new();
        for (id, &[_, work]) in self.plots.iter().enumerate() {
            if !self.active[id] {
                continue;
            }
            if self.employed[id] {
                workers[work as usize] += 1;
            }
            if let Some(a) = &self.people[id].appointment {
                *outstanding.entry(a.site).or_default() += 1;
            }
        }
        city.services
            .begin_day(&workers, &city.utilities.coverage, &outstanding);
        let mut reachable = std::collections::BTreeMap::<usize, Vec<bool>>::new();
        for (id, person) in self.people.iter_mut().enumerate() {
            if !self.active[id] {
                continue;
            }
            let student = (6..18).contains(&person.age);
            let patient = person.health < 85;
            city.services.students += u32::from(student);
            city.services.patients += u32::from(patient);
            if person.appointment.is_some() {
                if let Some(a) = &person.appointment {
                    city.services.school_bookings += u32::from(a.kind == ServiceKind::School);
                    city.services.clinic_bookings += u32::from(a.kind == ServiceKind::Clinic);
                }
                continue;
            }
            if !student && !patient {
                continue;
            }
            let clinic_available = city
                .services
                .facilities
                .values()
                .any(|f| f.kind == ServiceKind::Clinic && f.available() > 0);
            let kind = if patient && (!student || person.health < 75) && clinic_available {
                ServiceKind::Clinic
            } else if student && person.health >= 30 {
                ServiceKind::School
            } else {
                ServiceKind::Clinic
            };
            let home = self.plots[id][0] as usize;
            if !city
                .services
                .facilities
                .values()
                .any(|f| f.kind == kind && f.available() > 0)
            {
                continue;
            }
            let accessible = reachable.entry(self.home[id] as usize).or_insert_with(|| {
                self.traffic
                    .net
                    .round_trip_reachable(self.home[id] as usize)
            });
            let facility = city
                .services
                .facilities
                .values_mut()
                .filter(|f| {
                    f.kind == kind
                        && f.available() > 0
                        && (home / self.size).abs_diff(f.site / self.size)
                            + (home % self.size).abs_diff(f.site % self.size)
                            <= 10
                        && accessible[city.urban.site_node(f.site, self.size)]
                })
                .min_by_key(|f| {
                    (home / self.size).abs_diff(f.site / self.size)
                        + (home % self.size).abs_diff(f.site % self.size)
                });
            if let Some(f) = facility {
                f.bookings += 1;
                if kind == ServiceKind::School {
                    city.services.school_bookings += 1
                } else {
                    city.services.clinic_bookings += 1
                }
                person.appointment = Some(Appointment {
                    site: f.site,
                    kind,
                    booked: self.tick,
                    arrived: None,
                });
            }
        }
        if city.specializations.facilities.is_empty() { return; }
        city.update_specialty_availability(self.size, &self.traffic.net, &workers, self.tick);
        let venues: Vec<_> = city.specializations.facilities.iter().filter_map(|(&site, facility)| {
            facility.visit().map(|v| (site, v.fee, facility.slots, facility.books.clone(),facility.operation.clone()))
        }).collect();
        let civic_context=if venues.iter().any(|v|matches!(v.4.as_str(),"council"|"court"|"civic_hall")){city.civic_visit_context()}else{crate::specialized_civic::CivicVisitContext::default()};
        let mut remaining = 128usize;
        for (site, fee, capacity, books, operation) in venues {
            let previous = outstanding.get(&site).copied().unwrap_or(0);
            let mut available = capacity.saturating_sub(previous).min(8);
            if let Some(f) = city.specializations.facilities.get_mut(&site) { f.bookings = previous; }
            if remaining == 0 || available == 0 { continue; }
            let node = city.urban.site_node(site, self.size);
            let site_reachable = self.traffic.net.round_trip_reachable(node);
            for id in 0..self.people.len() {
                if available == 0 || remaining == 0 { break; }
                let person = &self.people[id];
                let home = self.plots[id][0] as usize;
                if !self.active[id] || person.appointment.is_some()
                    || self.at[id] != self.home[id] || person.age < 12
                    || self.balance[id] < fee as i64
                    || !site_reachable.get(self.home[id] as usize).copied().unwrap_or(false)
                    || (home / self.size).abs_diff(site / self.size) + (home % self.size).abs_diff(site % self.size) > 12
                    || books.get(&id).is_some_and(|due| *due > self.tick)
                    || !civic_context.eligible(&operation,id,home)
                { continue; }
                self.people[id].appointment = Some(Appointment { site, kind: ServiceKind::Park, booked: self.tick, arrived: None });
                city.specializations.facilities.get_mut(&site).unwrap().bookings += 1;
                remaining -= 1;
                available -= 1;
            }
        }
    }

    fn update_wellbeing(&mut self, uncollected_waste: &[u64]) {
        let Some(city) = self.management.as_mut() else {
            return;
        };
        let loads = self.traffic.lane_snapshot();
        city.update_environment(self.size, &loads, &self.traffic.net, uncollected_waste);
        city.update_specialty_coverage(self.size, &self.traffic.net);
        let weather_exposure = city.events.weather().map_or(0, crate::events::Kind::exposure);
        for (id, person) in self.people.iter_mut().enumerate() {
            if !self.active[id] {
                continue;
            }
            let home = self.plots[id][0] as usize;
            let env = &city.services.fields[home];
            let served = city.utilities.coverage[home].supplied();
            let exposure = u32::from(env.pollution) / 20
                + u32::from(env.noise) / 40
                + weather_exposure
                + if served { 0 } else { 5 };
            let illness = if (id as u32 + self.tick / 3600).is_multiple_of(17) {
                18
            } else {
                0
            };
            person.health = person
                .health
                .saturating_add(1)
                .min(100)
                .saturating_sub((exposure + illness).min(100) as u8);
            let commute = (self.recent_travel[id] / 16).min(180) as i32 / 3;
            let satisfaction = 85 + i32::from(env.amenity) / 3 + i32::from(env.safety) / 5
                - i32::from(env.noise) / 2
                - i32::from(env.pollution) / 2
                - commute
                - (env.rent as i32 - 25).max(0) / 2
                - if served { 0 } else { 20 };
            person.satisfaction = satisfaction.clamp(0, 100) as u8;
            if self.tick.is_multiple_of(3600 * 365) {
                person.age = person.age.saturating_add(1);
            }
            if person.age >= 65 && self.at[id] == self.home[id] && self.employed[id] {
                self.employed[id] = false;
                self.work[id] = self.home[id];
                self.plots[id][1] = self.plots[id][0];
            }
        }
        let mut totals = vec![[0u32; 3]; self.kinds.len()];
        for (id, person) in self.people.iter().enumerate() {
            if !self.active[id] {
                continue;
            }
            let home = self.plots[id][0] as usize;
            totals[home][0] += u32::from(person.health);
            totals[home][1] += u32::from(person.satisfaction);
            totals[home][2] += 1;
            if (6..18).contains(&person.age) {
                city.services.fields[home].students += 1;
            }
        }
        for (field, [health, satisfaction, count]) in city.services.fields.iter_mut().zip(totals) {
            field.health = health.checked_div(count).unwrap_or(0) as u8;
            field.satisfaction = satisfaction.checked_div(count).unwrap_or(0) as u8;
        }
        city.generate_incidents(self.tick);
    }

    fn dispatch_emergency(&mut self) {
        use crate::services::{IncidentKind, IncidentStatus, ServiceKind};
        let Some(city) = self.management.as_mut() else {
            return;
        };
        let mut local = vec![];
        let mut responders: std::collections::BTreeSet<_> = city
            .services
            .incidents
            .iter()
            .filter(|i| i.status == IncidentStatus::Responding)
            .filter_map(|i| i.station)
            .collect();
        for incident in city
            .services
            .incidents
            .iter_mut()
            .filter(|i| i.status == IncidentStatus::Waiting)
        {
            let kind = if incident.kind == IncidentKind::Fire {
                ServiceKind::Fire
            } else {
                ServiceKind::Police
            };
            let incident_node=city.urban.site_node(incident.site,self.size);
            let accessible=self.traffic.net.round_trip_reachable(incident_node);
            let responder = city.services.facilities.values().filter(|f| {
                f.kind==kind && f.staffed_capacity>0 && city.utilities.coverage[f.site].supplied() && !responders.contains(&f.site)
            }).map(|f|f.site).chain(city.specializations.facilities.iter().filter_map(|(&site,f)| {
                (f.operation=="civil_defense"&&f.active&&!responders.contains(&site)).then_some(site)
            })).filter(|&site|{
                let from=city.urban.site_node(site,self.size);
                accessible.get(from).copied().unwrap_or(false)
            }).min_by_key(|&site| (incident.site/self.size).abs_diff(site/self.size)+(incident.site%self.size).abs_diff(site%self.size));
            let Some(station) = responder else { continue };
            let from = city.urban.site_node(station, self.size);
            let goal = city.urban.site_node(incident.site, self.size);
            if from == goal {
                local.push(incident.id);
                incident.station = Some(station);
                continue;
            }
            if incident.id >= self.trips.len() {
                self.trips.resize_with(incident.id + 1, Trip::default);
            }
            let trip = &mut self.trips[incident.id];
            trip.goal = goal;
            trip.started = self.tick;
            if self.traffic.depart(incident.id, from, trip) {
                incident.status = IncidentStatus::Responding;
                incident.station = Some(station);
                responders.insert(station);
            }
        }
        for id in local {
            city.resolve_incident(id, self.tick);
        }
    }
    fn pay_transit_fare(&mut self, id: usize) {
        let Some(city) = self.management.as_mut() else {
            return;
        };
        let fare = u64::from(city.strategy.policy.transit_fare).min(self.balance[id].max(0) as u64);
        self.balance[id] -= fare as i64;
        city.treasury += fare;
        city.economy
            .post(self.tick, "households/transit fares", "treasury", fare);
    }
    fn start_specialty_transport(&mut self, id: usize, from: usize, to: usize) -> bool {
        self.management.as_mut().is_some_and(|city| {
            city.start_specialty_ride(id, from, to, self.tick, &self.traffic.net)
        })
    }
    fn start_electric_charge(&mut self, id: usize, from: usize, to: usize) -> bool {
        if !id.is_multiple_of(4) {
            return false;
        }
        self.management.as_mut().is_some_and(|city| {
            city.start_specialty_charge(id, from, to, self.tick, &self.traffic.net)
        })
    }
    fn advance_specialty_transport(&mut self) {
        let Some(city) = self.management.as_mut() else {
            return;
        };
        let arrivals = city.finish_specialty_rides(self.tick);
        let charges = city.finish_specialty_charges(self.tick);
        for (id, destination, arrived, paid) in arrivals {
            if id >= self.at.len() || !self.active[id] {
                continue;
            }
            self.at[id] = destination as u16;
            if arrived {
                record_journey(&mut self.completed[id], &mut self.travel_ticks[id], &mut self.recent_travel[id], self.tick - self.trips[id].started);
                if paid {
                    self.pay_transit_fare(id);
                }
            }
        }
        for (id, charge) in charges {
            if id >= self.at.len() || !self.active[id] {
                continue;
            }
            self.trips[id].goal = charge.goal;
            if !self.traffic.depart(id, charge.node, &mut self.trips[id]) {
                self.at[id] = charge.node as u16;
            }
        }
    }
    fn start_bus_walk(&mut self, id: usize, from: usize, to: usize) -> bool {
        use crate::bus::WalkingStage;
        let Some(city) = self.management.as_mut() else {
            return false;
        };
        let Some(mut walk) = city.buses.itinerary(from, to, self.size, &self.traffic.net) else {
            return false;
        };
        if walk.stage == WalkingStage::Queued && !city.buses.queue(id, walk.board, walk.alight) {
            return false;
        }
        // Signage at the actual boarding or alighting junction reduces the
        // time needed to find the correct municipal bus platform.
        let board_sign = city.wayfinding_at(walk.board, self.size);
        let alight_sign = city.wayfinding_at(walk.alight, self.size);
        if let Some(site) = board_sign {
            walk.before = walk.before * 4 / 5;
            if walk.stage == WalkingStage::ToStop { walk.remaining = walk.before; }
            city.specializations.facilities.get_mut(&site).unwrap().visits += 1;
        }
        if let Some(site) = alight_sign {
            walk.after = walk.after * 4 / 5;
            city.specializations.facilities.get_mut(&site).unwrap().visits += 1;
        }
        self.bus_walks.insert(id, walk);
        true
    }

    fn advance_bus_walks(&mut self) {
        use crate::bus::WalkingStage;
        let Some(city) = self.management.as_mut() else {
            return;
        };
        let mut finished = vec![];
        for (&id, walk) in &mut self.bus_walks {
            match walk.stage {
                WalkingStage::ToStop => {
                    walk.remaining = walk.remaining.saturating_sub(1);
                    if walk.remaining == 0 && city.buses.queue(id, walk.board, walk.alight) {
                        walk.stage = WalkingStage::Queued;
                    }
                }
                WalkingStage::FromStop => {
                    walk.remaining = walk.remaining.saturating_sub(1);
                    if walk.remaining == 0 {
                        finished.push(id);
                    }
                }
                WalkingStage::Queued => (),
            }
        }
        for id in finished {
            self.bus_walks.remove(&id);
            self.at[id] = self.trips[id].goal as u16;
            record_journey(&mut self.completed[id], &mut self.travel_ticks[id], &mut self.recent_travel[id], self.tick - self.trips[id].started);
            self.pay_transit_fare(id);
        }
    }

    fn sample_walks(&mut self, view: [f32; 4]) {
        use crate::bus::WalkingStage;
        self.visible_walkers.clone_from(&self.rail.people);
        let Some(city) = self.management.as_ref() else {
            return;
        };
        let mut service_vehicles=std::collections::BTreeSet::new();
        for (&id,ride) in &city.specializations.mobility.rides {
            if self.visible_walkers.len()>=512{break;}
            let [x,z,y]=ride.position(self.tick);
            let (x,z)=(x as f32,z as f32);
            if ((x-view[0])-(z-view[1])).abs()<view[2]*1.42+60. && ((x-view[0])+(z-view[1])).abs()<view[3]*1.42+200. {
                let mut stage=if self.tick<ride.board{1.}else{0.};
                if !ride.cancelled&&self.tick>=ride.board&&self.tick<ride.arrives.saturating_sub(ride.walk_out){
                    if let Some(code)=ride.mode.vehicle_code(){
                        if !service_vehicles.insert((&ride.key,ride.board,ride.path[0])){continue;}
                        stage=f32::from(code);
                    }
                }
                self.visible_walkers.push([id as f32,x,z,y as f32,stage]);
            }
        }
        for (&id, walk) in &self.bus_walks {
            if self.visible_walkers.len() >= 512 {
                break;
            }
            let (from, to, t) = match walk.stage {
                WalkingStage::ToStop => (
                    walk.origin,
                    walk.board,
                    1. - walk.remaining as f32 / walk.before.max(1) as f32,
                ),
                WalkingStage::FromStop => (
                    walk.alight,
                    walk.destination,
                    1. - walk.remaining as f32 / walk.after.max(1) as f32,
                ),
                WalkingStage::Queued => {
                    if city
                        .buses
                        .routes
                        .iter()
                        .any(|route| route.onboard.contains(&id))
                    {
                        continue;
                    }
                    (walk.board, walk.board, 0.)
                }
            };
            let a = self.traffic.net.nodes[from].pos;
            let b = self.traffic.net.nodes[to].pos;
            let x = a.0 as f32 + (b.0 - a.0) as f32 * t + 7.;
            let z = a.1 as f32 + (b.1 - a.1) as f32 * t + 4.;
            let dx = x - view[0];
            let dz = z - view[1];
            if (dx - dz).abs() < view[2] * 1.42 + 60. && (dx + dz).abs() < view[3] * 2.84 + 200. {
                self.visible_walkers.push([
                    id as f32,
                    x,
                    z,
                    1.2,
                    if walk.stage == WalkingStage::Queued {
                        1.
                    } else {
                        0.
                    },
                ]);
            }
        }
    }

    fn dispatch_buses(&mut self) {
        let Some(city) = self.management.as_mut() else {
            return;
        };
        for route in &mut city.buses.routes {
            if route.moving
                || self.tick < route.next_departure
                || route.queues.iter().all(|q| q.is_empty())
            {
                continue;
            }
            let from = route.stops[route.at];
            let goal = route.stops[1 - route.at];
            if route.id >= self.trips.len() {
                self.trips.resize_with(route.id + 1, Trip::default);
            }
            let trip = &mut self.trips[route.id];
            trip.goal = goal;
            trip.started = self.tick;
            if self.traffic.depart(route.id, from, trip) {
                let count = route.capacity.min(route.queues[route.at].len());
                route.onboard.extend(route.queues[route.at].drain(..count));
                route.boarded += count as u64;
                route.moving = true;
                route.blocked = false;
            } else {
                route.blocked = true;
                route.next_departure = self.tick + 20;
            }
        }
    }
    fn settle_day(&mut self) -> Vec<u64> {
        use crate::cash_feedback::CashKind;
        let Some(city) = self.management.as_mut() else {
            return Vec::new();
        };
        let mut wages = 0;
        let mut attendance = std::collections::BTreeMap::<usize, u64>::new();
        let mut firm_wages = std::collections::BTreeMap::<usize, u64>::new();
        let mut public_wages = 0;
        let mut market_sales = std::collections::BTreeMap::<usize, u64>::new();
        let mut service_sales = std::collections::BTreeMap::<usize, u64>::new();
        let mut rents = 0;
        let mut sales = 0;
        let mut taxes = 0;
        for (id, ticks) in self.attendance.iter_mut().enumerate() {
            if !self.active[id] {
                continue;
            }
            let site = self.plots[id][1] as usize;
            *attendance.entry(site).or_default() += u64::from(*ticks);
            let owed = u64::from(*ticks) * 120 / HALF_DAY as u64;
            let wage = if city.services.facilities.contains_key(&site) {
                let paid = owed.min(city.treasury.saturating_sub(city.committed));
                city.treasury -= paid;
                if let Some(f) = city.services.facilities.get_mut(&site) {
                    f.operating += paid;
                }
                public_wages += paid;
                city.economy.cash_feedback.record(self.tick, site, CashKind::Spent, paid);
                paid
            } else if let Some(firm) = city.logistics.businesses.get_mut(&site) {
                let reserve=city.specializations.facilities.get(&site).filter(|f|matches!(f.operation.as_str(),"bank"|"financial_center"))
                    .map_or(0,|f|f.deposits.values().copied().fold(0u64,u64::saturating_add));
                let paid = owed.min(firm.balance.saturating_sub(reserve));
                firm.balance -= paid;
                *firm_wages.entry(site).or_default() += paid;
                paid
            } else {
                let paid = owed.min(city.economy.employers);
                city.economy.employers -= paid;
                wages += paid;
                paid
            };
            self.balance[id] += wage as i64;
            *ticks = 0;
            let tax = wage * u64::from(city.strategy.policy.tax_rate) / 100;
            self.balance[id] -= tax as i64;
            city.treasury += tax;
            taxes += tax;
            city.economy.cash_feedback.record(self.tick, site, CashKind::Received, tax);
        }
        // Ordinary commercial sites can supply labor-based services as well
        // as finite material goods. Each service uses actual staff attendance;
        // the same unit of attended time cannot sell the service twice.
        let mut commercial_capacity: std::collections::BTreeMap<usize, u64> = city.logistics.businesses.values()
            .filter(|business| business.kind == crate::logistics::BusinessKind::Market &&
                !city.specializations.facilities.contains_key(&business.site) &&
                city.utilities.coverage[business.site].supplied())
            .filter_map(|business| {
                let capacity = attendance.get(&business.site).copied().unwrap_or(0) / 120;
                (capacity > 0).then_some((business.site, capacity))
            }).collect();
        for household in &mut city.households {
            if !household.active {
                continue;
            }
            let due = u64::from(city.services.fields[household.home].rent.max(10));
            // Households can weather the same three-day period used by rent
            // arrears enforcement before making non-housing purchases.
            let rent_reserve = due * 3;
            let rent = household_payment(&mut self.balance, &household.members, due);
            city.economy.cash_feedback.record(self.tick, household.home, CashKind::Received, rent);
            if let Some(owner) = city.sites[household.home]
                .owner
                .and_then(|id| city.logistics.businesses.get_mut(&id))
            {
                owner.balance += rent;
                city.economy.post(
                    self.tick,
                    "households",
                    &format!("business/{}", owner.site),
                    rent,
                );
            } else {
                city.economy.landlords += rent;
                rents += rent;
            }
            household.unpaid_days = if rent == due {
                0
            } else {
                household.unpaid_days + 1
            };
            let home = household.home;
            let market = city
                .logistics
                .businesses
                .values_mut()
                .filter(|firm| {
                    firm.kind == crate::logistics::BusinessKind::Market && firm.goods > 0
                })
                .min_by_key(|firm| {
                    (firm.site / self.size).abs_diff(home / self.size)
                        + (firm.site % self.size).abs_diff(home % self.size)
                });
            if let Some(market) = market {
                let price = crate::logistics::GOODS_RETAIL_PRICE;
                let savings = household.members.iter().map(|&id| self.balance[id].max(0) as u64).sum::<u64>();
                // Each household member has ordinary consumer demand.
                // Purchases remain limited by actual inventory and savings.
                let quantity = (household.members.len() as u64).min(market.goods)
                    .min(savings.saturating_sub(rent_reserve) / price);
                if quantity > 0 {
                    let payment = household_payment(&mut self.balance, &household.members, quantity * price);
                    debug_assert_eq!(payment, quantity * price);
                    market.goods -= quantity;
                    market.balance += payment;
                    market.sold += quantity;
                    city.logistics.goods_sold += quantity;
                    *market_sales.entry(market.site).or_default() += payment;
                }
            } else if city
                .logistics
                .businesses
                .values()
                .all(|b| b.kind != crate::logistics::BusinessKind::Market || city.specializations.facilities.get(&b.site).is_some_and(|f|!crate::specialized::consumer_market(&f.operation)))
            {
                let savings = household.members.iter().map(|&id| self.balance[id].max(0) as u64).sum::<u64>();
                let purchase = household_payment(&mut self.balance, &household.members,
                    15.min(savings.saturating_sub(rent_reserve)));
                city.economy.shops += purchase;
                sales += purchase;
            }
        }
        // Every household gets an opportunity to buy ordinary services before
        // discretionary demand competes for the remaining attended capacity.
        // Additional purchases use at most one percent of savings above a
        // month's rent, with capacity and actual household cash as the limits.
        let price = crate::logistics::COMMERCIAL_SERVICE_PRICE;
        for discretionary in [false, true] {
            for household in city.households.iter().filter(|household| household.active) {
                let home = household.home;
                let due = u64::from(city.services.fields[home].rent.max(10));
                let savings = household.members.iter().map(|&id| self.balance[id].max(0) as u64).sum::<u64>();
                let demand = if discretionary {
                    savings.saturating_sub(due * 30) / 100 / price
                } else { household.members.len() as u64 * 2 };
                let affordable = demand.min(savings.saturating_sub(due * 3) / price);
                if affordable == 0 { continue; }
                let service = commercial_capacity.iter_mut()
                    .filter(|(_, capacity)| **capacity > 0)
                    .min_by_key(|(site, _)| {
                        (**site / self.size).abs_diff(home / self.size)
                            + (**site % self.size).abs_diff(home % self.size)
                    });
                let Some((&site, capacity)) = service else { break; };
                let quantity = affordable.min(*capacity);
                let payment = household_payment(&mut self.balance, &household.members, quantity * price);
                debug_assert_eq!(payment, quantity * price);
                *capacity -= quantity;
                city.logistics.businesses.get_mut(&site).unwrap().balance += payment;
                *service_sales.entry(site).or_default() += payment;
            }
        }
        for (site, amount) in firm_wages {
            city.economy
                .post(self.tick, &format!("business/{site}"), "households", amount);
            city.economy.cash_feedback.record(self.tick, site, CashKind::Spent, amount);
        }
        city.economy.post(self.tick, "treasury", "public service staff", public_wages);
        for (site, amount) in market_sales {
            city.economy.post(self.tick, "households", &format!("business/{site}"), amount);
            city.economy.cash_feedback.record(self.tick, site, CashKind::Received, amount);
        }
        for (site, amount) in service_sales {
            city.economy.post(self.tick, "households/commercial services", &format!("business/{site}"), amount);
            city.economy.cash_feedback.record(self.tick, site, CashKind::Received, amount);
        }
        if !city.specializations.is_empty() {
            city.sync_specializations();
            let assigned: Vec<u32> = (0..city.sites.len()).map(|site| (attendance.get(&site).copied().unwrap_or(0) / 900) as u32).collect();
            city.update_specialty_availability(self.size, &self.traffic.net, &assigned, self.tick);
            city.operate_specialty_water(self.size, self.tick);
            city.operate_specialty_production(self.size, &self.traffic.net, &attendance, self.tick);
            city.operate_civic_day(self.tick);
        }
        city.reinvest_private_income(self.tick, &attendance);
        city.produce(&attendance);
        // Today's refuse has not yet had a collection window. Retain the
        // actual outstanding stock from the preceding day for pollution.
        let uncollected_waste = city.utilities.waste.stored.clone();
        city.generate_and_process_waste(self.tick);
        let remapped = city.logistics.prune_retired_shipments();
        if crate::management::building_damage_enabled() {
            city.age_buildings(self.tick, self.seed);
            city.maintain_buildings(self.size, &self.traffic.net, &attendance);
        }
        let employed = self
            .employed
            .iter()
            .zip(&self.active)
            .filter(|&(&a, &b)| a && b)
            .count() as u32;
        city.private_invest(self.tick, self.size, employed, &self.traffic.net);
        for (from, to, amount) in [
            ("employers", "households", wages),
            ("households", "landlords", rents),
            ("households", "retail", sales),
            ("households/income tax", "treasury", taxes),
        ] {
            city.economy.post(self.tick, from, to, amount);
        }
        if let Some(remapped) = remapped {
            assert!(self.compact_freight_trips(&remapped));
        }
        uncollected_waste
    }

    fn compact_freight_trips(&mut self, mapping: &[(usize, usize)]) -> bool {
        use crate::logistics::FREIGHT_BASE;
        if mapping.iter().any(|&(from, to)| from >= self.trips.len() || to > u32::MAX as usize) {
            return false;
        }
        let vehicles = mapping.iter().map(|&(from, to)| (from as u32, to as u32)).collect();
        if !self.traffic.remap_freight_vehicles(&vehicles) { return false; }
        let moving: Vec<_> = mapping.iter().map(|&(from, to)| (to, std::mem::take(&mut self.trips[from]))).collect();
        for index in (FREIGHT_BASE..self.trips.len()).step_by(3) { self.trips[index] = Trip::default(); }
        // Territory resizing remaps even the default trip goals. Only actual
        // bus and emergency vehicle IDs can justify retaining nonfreight slots.
        let mut length = self.plots.len();
        if let Some(city) = &self.management {
            length = length.max(city.buses.routes.iter().filter(|route| route.moving)
                .map(|route| route.id + 1).max().unwrap_or(0));
            length = length.max(city.services.incidents.iter().filter(|incident|
                incident.status == crate::services::IncidentStatus::Responding)
                .map(|incident| incident.id + 1).max().unwrap_or(0));
        }
        for (id, trip) in moving {
            length = length.max(id + 1);
            if id >= self.trips.len() { self.trips.resize_with(id + 1, Trip::default); }
            self.trips[id] = trip;
        }
        self.trips.truncate(length);
        self.trips.shrink_to_fit();
        true
    }

    pub(crate) fn migrate_freight_slots(&mut self, legacy: bool) -> bool {
        let Some(city) = self.management.as_ref() else { return true; };
        if city.logistics.shipments.is_empty() { return true; }
        if !legacy && self.trips.len() <= crate::logistics::freight_vehicle(city.logistics.shipments.len()) + 8192 {
            return true;
        }
        let mapping: Vec<_> = city.logistics.shipments.iter().enumerate()
            .filter(|(_, shipment)| shipment.state == crate::logistics::CargoState::InTransit)
            .map(|(index, shipment)| {
                let vehicle = crate::logistics::freight_vehicle(index);
                (if legacy { shipment.id } else { vehicle }, vehicle)
            }).collect();
        self.compact_freight_trips(&mapping)
    }
    fn depart_households(&mut self) {
        let Some(city) = self.management.as_mut() else {
            return;
        };
        if !city.households.iter().any(|household| household.active && household.unpaid_days >= 3) { return; }
        let mut savings = 0;
        let demolition = city.demolition_sites();
        // Rent ordering and road reachability remain fixed for this pass.
        // Find the cheapest legal vacancy first instead of routing from every
        // vacant home for every household that cannot pay its rent.
        let mut affordable: Vec<_> = city.sites.iter().enumerate().filter_map(|(site, lot)|
            (lot.housing() > 0 && !demolition.contains(&site) && city.utilities.coverage[site].supplied())
                .then_some(site)).collect();
        affordable.sort_unstable_by_key(|&site| (city.services.fields[site].rent, site));
        let mut routes = std::collections::BTreeMap::new();
        let mut occupancy = vec![0u32; self.kinds.len()];
        for household in &city.households {
            if household.active {
                occupancy[household.home] += 1;
            }
        }
        for household in &mut city.households {
            if !household.active
                || household.unpaid_days < 3
                || !household
                    .members
                    .iter()
                    .all(|&id| self.at[id] == self.home[id] && self.balance[id] >= 0)
            {
                continue;
            }
            let current_rent = city.services.fields[household.home].rent;
            let alternative = affordable.iter().copied()
                .take_while(|&site| city.services.fields[site].rent < current_rent)
                .find(|&site| {
                    if city.sites[site].housing() <= occupancy[site] { return false; }
                    let node = city.urban.site_node(site, self.size);
                    let reachable = routes.entry(node).or_insert_with(|| self.traffic.net.round_trip_reachable(node));
                    household.members.iter().all(|&id| !self.employed[id] || reachable[self.work[id] as usize])
                });
            if let Some(site) = alternative {
                occupancy[household.home] -= 1;
                occupancy[site] += 1;
                household.home = site;
                household.unpaid_days = 0;
                let node = city.urban.site_node(site, self.size) as u16;
                for &id in &household.members {
                    self.home[id] = node;
                    self.plots[id][0] = site as u16;
                    if !self.employed[id] {
                        self.work[id] = node;
                        self.plots[id][1] = site as u16;
                    }
                }
                city.revision += 1;
                continue;
            }
            for &id in &household.members {
                self.active[id] = false;
                self.active_ids = None;
                self.active_count -= 1;
                savings += self.balance[id].max(0) as u64;
                self.balance[id] = 0;
            }
            household.active = false;
            city.revision += 1;
        }
        city.economy.departed += savings;
        city.economy
            .post(self.tick, "households", "departed households", savings);
    }

    /// Residents retain their IDs and savings through retirement. Natural
    /// cohort turnover releases homes only after the last member has died.
    fn retire_old_cohorts(&mut self) {
        let Some(city) = self.management.as_mut() else { return; };
        let mut departed = 0;
        for household in &mut city.households {
            if !household.active { continue; }
            let mut estate = 0;
            household.members.retain(|&id| {
                let lifespan = 80 + ((self.seed ^ (id as u32).wrapping_mul(2654435761)) % 16) as u8;
                if self.people[id].age < lifespan || self.at[id] != self.home[id] || self.balance[id] < 0 { return true; }
                self.active[id] = false;
                self.active_ids = None;
                self.employed[id] = false;
                self.active_count -= 1;
                self.people[id].appointment = None;
                estate += self.balance[id].max(0) as u64;
                self.balance[id] = 0;
                city.revision += 1;
                false
            });
            if let Some(&heir) = household.members.first() {
                self.balance[heir] += estate as i64;
            } else {
                household.active = false;
                departed += estate;
            }
        }
        city.economy.departed += departed;
        city.economy.post(self.tick, "households/estates", "departed households", departed);
    }
    pub fn recycler_staff(&self) -> u32 {
        let Some(city) = self.management.as_ref() else {
            return 0;
        };
        if !city.sites.iter().any(|s| s.kind == 2) {
            return 0;
        }
        (0..self.plots.len())
            .filter(|&id| {
                let site = self.plots[id][1] as usize;
                self.active[id]
                    && self.employed[id]
                    && self.at[id] == self.work[id]
                    && city.sites[site].kind == 2
                    && city.utilities.coverage[site].supplied()
                    && city.sites[site].condition >= 50
            })
            .count() as u32
    }
    pub fn space_staff(&self) -> std::collections::BTreeMap<usize, u32> {
        let mut staff = std::collections::BTreeMap::new();
        let Some(city) = self.management.as_ref() else {
            return staff;
        };
        if !city.sites.iter().any(|s| matches!(s.kind, 8 | 23)) {
            return staff;
        }
        for id in 0..self.plots.len() {
            let site = self.plots[id][1] as usize;
            if self.active[id]
                && self.employed[id]
                && self.at[id] == self.work[id]
                && self.people[id].skill >= 100
                && matches!(city.sites[site].kind, 8 | 23)
                && city.utilities.coverage[site].supplied()
                && city.sites[site].condition >= 50
            {
                *staff.entry(site).or_default() += 1;
            }
        }
        staff
    }
    pub fn approve_launch(&mut self, proposal: crate::management::Proposal) -> Result<(), String> {
        let city = self.management.as_mut().ok_or("City not initialized")?;
        let baseline = city.measure(
            &proposal.directive.area,
            self.size,
            crate::management::PeopleView {
                plots: &self.plots,
                employed: &self.employed,
                active: &self.active,
                trips: &self.completed,
                travel_ticks: &self.travel_ticks,
                people: &self.people,
            },
            &self.traffic.net,
        )?;
        city.approve(proposal, self.size, self.tick, baseline)
    }
    pub fn clock(&self) -> u32 {
        self.tick
    }
    pub fn motion_layout(&self) -> u64 {
        use std::hash::{Hash, Hasher};
        let mut hash = std::collections::hash_map::DefaultHasher::new();
        self.seed.hash(&mut hash);
        self.kinds.hash(&mut hash);
        self.road_modes.hash(&mut hash);
        self.active_count.hash(&mut hash);
        self.plots.len().hash(&mut hash);
        if let Some(city) = &self.management {
            city.id.hash(&mut hash);
            city.greenfield.hash(&mut hash);
            city.serviced.hash(&mut hash);
            if let Some(terrain) = &city.terrain {
                terrain.seed.hash(&mut hash);
                terrain.closed.hash(&mut hash);
                terrain.corridors.len().hash(&mut hash);
            }
            for route in &city.buses.routes {
                (route.id, route.stops, route.headway, route.capacity).hash(&mut hash);
            }
        }
        hash.finish()
    }
    pub fn world_seed(&self) -> u32 {
        self.seed
    }
    pub fn world_size(&self) -> usize {
        self.size
    }
    pub fn resident_count(&self) -> usize {
        self.active_count
    }
    pub fn align_clock(&mut self, tick: u32) {
        self.tick = tick;
        self.report[0] = tick as f64;
    }
    pub(crate) fn event_tick(&self) -> u32 { self.tick }
    pub fn total_funds(&self) -> i64 {
        let Some(c) = self.management.as_ref() else {
            return self.balance.iter().sum();
        };
        let e = &c.economy;
        let l = &c.logistics;
        (c.treasury
            + e.employers
            + e.landlords
            + e.shops
            + e.contractors
            + e.departed
            + l.external_cash
            + l.escrow
            + l.private_escrow
            + l.businesses.values().map(|b| b.balance).sum::<u64>()
            + c.strategy.bank
            + c.strategy.grant_fund) as i64
            + self.balance.iter().sum::<i64>()
    }
    pub fn report(&self) -> &[f64] {
        &self.report
    }
    pub(crate) fn sync_specialty_kinds(&mut self) {
        if let Some(city) = &self.management {
            for &site in city.specializations.facilities.keys() {
                if let Some(kind) = self.kinds.get_mut(site) {
                    *kind = city.sites[site].kind;
                }
            }
        }
    }
    pub fn matches(&self, size: usize, count: usize) -> bool {
        let length = self.plots.len();
        self.size == size
            && self.active_count == count
            && count == self.active.iter().filter(|&&active| active).count()
            && self.home.len() == length
            && self.work.len() == length
            && self.at.len() == length
            && self.trips.len() >= length
            && self.balance.len() == length
            && self.phase.len() == length
            && self.report.len() == 52
            && self.kinds.len() == size * size
            && self.employed.len() == length
            && self.active.len() == length
            && self.attendance.len() == length
            && self.completed.len() == length
            && self.travel_ticks.len() == length
            && self.people.len() == length
    }
    pub fn lot_counts(&self, output: &mut Vec<[u32; 2]>) {
        output.clear();
        output.resize(self.size * self.size, [0; 2]);
        for (id, &[home, work]) in self.plots.iter().enumerate() {
            if !self.active[id] {
                continue;
            }
            output[home as usize][0] += 1;
            if self.employed[id] {
                output[work as usize][1] += 1;
            }
        }
    }

    pub fn step(&mut self, view: [f32; 4]) -> &[f64] {
        self.step_with_habitat(view, 100_000, true)
    }
    pub fn step_with_habitat(
        &mut self,
        view: [f32; 4],
        migration_cap: usize,
        habitat_operational: bool,
    ) -> &[f64] {
        self.step_with_habitat_sampled(view, migration_cap, habitat_operational, true)
    }

    pub(crate) fn step_with_habitat_sampled(&mut self, view: [f32; 4], migration_cap: usize, habitat_operational: bool, sample: bool) -> &[f64] {
        let management = !self
            .management
            .as_ref()
            .is_some_and(|city| city.urban.sandbox);
        self.step_with_management(view, migration_cap, habitat_operational, management, sample)
    }
    // A detached presentation copy keeps its streets and commissioned sites
    // fixed while their occupants, vehicles and signals move at viewing speed.
    pub fn step_motion(&mut self, view: [f32; 4]) -> &[f64] {
        self.step_with_management(view, 0, true, false, true)
    }
    fn step_with_management(
        &mut self,
        view: [f32; 4],
        migration_cap: usize,
        habitat_operational: bool,
        advance_management: bool,
        sample: bool,
    ) -> &[f64] {
        self.initialize_recent_travel();
        if advance_management && self.tick.is_multiple_of(150) {
            if let Some(city) = self.management.as_mut() {
                city.update_weather(self.tick, self.seed);
                city.advance_geological_hazards(self.tick, self.seed, self.size);
                city.advance_industrial_explosions(self.tick, self.seed, self.size);
                city.operate_utilities(self.tick, self.size);
                city.observe_events(self.tick, self.seed, self.size, true);
            }
        }
        if advance_management && self.tick.is_multiple_of(60) {
            if self.tick > 0 && (self.tick as usize).is_multiple_of(DAY) {
                self.retire_old_cohorts();
            }
            self.depart_households();
            self.staff_services();
            self.match_jobs();
            self.dispatch_emergency();
            self.dispatch_cargo();
            let launch_ready = if habitat_operational
                && self.management.as_ref().is_some_and(|city| {
                    city.plans.iter().flat_map(|p| &p.projects).any(|p| {
                        p.work == crate::management::Work::Launch
                            && !matches!(
                                p.status,
                                crate::management::Status::Complete
                                    | crate::management::Status::Cancelled
                            )
                    })
                }) {
                self.space_staff()
                    .into_iter()
                    .filter_map(|(site, count)| (count >= 2).then_some(site))
                    .collect()
            } else {
                std::collections::BTreeSet::new()
            };
            if let Some(city) = self.management.as_mut() {
                let roads = city.serviced.clone();
                let modes = city.road_modes.clone();
                let flooded_roads = city.terrain.as_ref().map(|t| t.closed.clone());
                let corridors = city.terrain.as_ref().map(|t| t.corridors.len());
                let urban_revision = city.urban.revision;
                let changed = city.advance(self.tick, self.size, &launch_ready);
                let network_changed = roads != city.serviced
                    || modes != city.road_modes
                    || flooded_roads != city.terrain.as_ref().map(|t| t.closed.clone())
                    || corridors != city.terrain.as_ref().map(|t| t.corridors.len())
                    || urban_revision != city.urban.revision;
                if changed {
                    city.open_businesses(self.tick);
                    city.observe_events(self.tick, self.seed, self.size, false);
                    for (kind, site) in self.kinds.iter_mut().zip(&city.sites) {
                        *kind = site.kind;
                    }
                }
                if network_changed {
                    self.sync_management_roads();
                }
                if habitat_operational && (changed || (self.tick as usize).is_multiple_of(DAY)) {
                    self.migrate(migration_cap);
                }
            }
        } else if self.tick.is_multiple_of(60) {
            self.dispatch_emergency();
            self.dispatch_cargo();
        }
        self.advance_bus_walks();
        self.advance_specialty_transport();
        if self.tick.is_multiple_of(10) {
            self.dispatch_buses();
        }
        let now = self.tick as usize % DAY;
        let count = self.active_count;
        self.arrivals.clear();
        self.rail.step(self.tick, view, &mut self.arrivals);
        let rail_arrivals = self.arrivals.len();
        for (hold, &phase) in self.traffic.protected.iter_mut().zip(&self.rail.crossings) {
            *hold = phase > 0;
        }
        let road_delay = self.management.as_ref().and_then(|city| city.events.weather()).map_or(0, crate::events::Kind::road_delay);
        if road_delay == 0 {
            self.traffic.step(self.tick, &mut self.trips, &mut self.arrivals);
        } else {
            self.traffic.step_with_road_conditions(self.tick, &mut self.trips, &mut self.arrivals, road_delay);
        }

        let mut bus_arrivals = vec![];
        let mut fare_payers = vec![];
        for (arrival_index, &id) in self.arrivals.iter().enumerate() {
            if id >= crate::logistics::FREIGHT_BASE {
                if let Some(city) = self.management.as_mut() {
                    match (id - crate::logistics::FREIGHT_BASE) % 3 {
                        0 => {
                            let index = (id - crate::logistics::FREIGHT_BASE) / 3;
                            if let Some(ship) = city.logistics.shipments.get(index) {
                                city.receive_cargo(ship.id, self.tick);
                            }
                            self.trips[id] = Trip::default();
                        },
                        1 => city.buses.arrive(id, self.tick, &mut bus_arrivals),
                        _ => city.resolve_incident(id, self.tick),
                    }
                }
                continue;
            }
            self.at[id] = self.trips[id].goal as u16;
            record_journey(&mut self.completed[id], &mut self.travel_ticks[id], &mut self.recent_travel[id], self.tick - self.trips[id].started);
            if arrival_index < rail_arrivals {
                fare_payers.push(id);
            }
        }
        for id in bus_arrivals {
            if let Some(walk) = self.bus_walks.get_mut(&id) {
                if !walk.next_stops.is_empty() {
                    walk.board = walk.alight;
                    walk.alight = walk.next_stops.remove(0);
                    walk.stage = crate::bus::WalkingStage::ToStop;
                    walk.remaining = 0;
                    if let Some(city) = self.management.as_mut() {
                        city.buses.transfers += 1;
                        let sites:Vec<_>=city.specializations.facilities.iter().filter_map(|(&site,f)|
                            (f.active&&f.operation=="interchange"&&city.site_node(site,self.size)==walk.board).then_some(site)).collect();
                        for site in sites{city.specializations.facilities.get_mut(&site).unwrap().visits+=1;}

                    }
                    continue;
                }
                if walk.after > 0 {
                    walk.stage = crate::bus::WalkingStage::FromStop;
                    walk.remaining = walk.after;
                    continue;
                }
            }
            self.bus_walks.remove(&id);
            self.at[id] = self.trips[id].goal as u16;
            record_journey(&mut self.completed[id], &mut self.travel_ticks[id], &mut self.recent_travel[id], self.tick - self.trips[id].started);
            fare_payers.push(id);
        }
        for id in fare_payers {
            self.pay_transit_fare(id);
        }
        let (mut moving, mut working, mut net) = (0usize, 0usize, 0i64);
        if self.active_ids.is_none() {
            self.active_ids = Some(self.active.iter().enumerate()
                .filter_map(|(id, &active)| active.then_some(id)).collect());
        }
        for index in 0..self.active_ids.as_ref().unwrap().len() {
            let i = self.active_ids.as_ref().unwrap()[index];
            let mut appointment_dest = None;
            if self.people[i].appointment.as_ref().is_some_and(|appointment| {
                appointment.kind == crate::services::ServiceKind::Park
                    && self.management.as_ref().is_none_or(|city| {
                        city.specializations.facilities.get(&appointment.site).is_none_or(|facility| !facility.active)
                    })
            }) {
                self.people[i].appointment = None;
            }
            if let Some(appointment) = self
                .management
                .as_ref()
                .and(self.people[i].appointment.as_mut())
            {
                let dest = self.management.as_ref().map_or_else(
                    || crate::utilities::node_for(appointment.site, self.size),
                    |city| city.site_node(appointment.site, self.size),
                ) as u16;
                appointment_dest = Some(dest);
                if self.at[i] == dest
                    && self
                        .management
                        .as_ref()
                        .is_some_and(|city| city.utilities.coverage[appointment.site].supplied())
                {
                    let arrived = *appointment.arrived.get_or_insert(self.tick);
                    let duration = if appointment.kind == crate::services::ServiceKind::School {
                        180
                    } else if appointment.kind == crate::services::ServiceKind::Park {
                        self.management.as_ref().and_then(|c| c.specialty_visit_duration(appointment.site)).unwrap_or(60)
                    } else {
                        60
                    };
                    if self.tick - arrived >= duration {
                        let site = appointment.site;
                        let kind = appointment.kind;
                        let special = if let Some(city) = self.management.as_mut() {
                            if kind == crate::services::ServiceKind::Park {
                                city.finish_specialty_visit_from(site, i, Some(self.plots[i][0] as usize), &mut self.balance[i], self.tick)
                            } else {
                                city.services.finish_visit(site, kind);
                                None
                            }
                        } else { None };
                        let person = &mut self.people[i];
                        if let Some(effect) = special {
                            person.skill = person.skill.saturating_add(effect.skill);
                            person.health = person.health.saturating_add(effect.health).min(100);
                            person.satisfaction = person.satisfaction.saturating_add(effect.satisfaction).min(100);
                        }
                        if kind == crate::services::ServiceKind::School {
                            person.skill = person.skill.saturating_add(1);
                            person.school_visits += 1;
                        }
                        if kind == crate::services::ServiceKind::Clinic {
                            person.health = person.health.saturating_add(18).min(100);
                            person.clinic_visits += 1;
                        }
                        person.appointment = None;
                        appointment_dest = None;
                    }
                }
            }
            let shift = appointment_dest.is_none()
                && self.employed[i]
                && (now + self.phase[i] as usize) % DAY < HALF_DAY;
            let dest = appointment_dest.unwrap_or(if shift { self.work[i] } else { self.home[i] });
            let node = self.at[i];
            if node != TRAVELLING && node != dest {
                // Repeated attempts to enter a congested departure queue still
                // belong to the same journey and count toward its travel time.
                if self.trips[i].goal != dest as usize || self.trips[i].wait == 0 {
                    self.trips[i].goal = dest as usize;
                    self.trips[i].started = self.management.as_mut().and_then(|city|city.specializations.mobility.transfer_starts.remove(&i)).filter(|(goal,_)|*goal==dest as usize).map_or(self.tick,|(_,start)|start);
                }
                self.trips[i].wait = 0;
                let [home, work] = self.plots[i];
                let (start, end) = if shift { (home, work) } else { (work, home) };
                if self.start_specialty_transport(i,node as usize,dest as usize)
                    || self.start_bus_walk(i, node as usize, dest as usize)
                    || (appointment_dest.is_none()
                        && !i.is_multiple_of(4)
                        && self.management.as_ref().is_none_or(|city| !city.greenfield)
                        && node == if shift { self.home[i] } else { self.work[i] }
                        && self.rail.depart(i, start, end, self.tick, shift))
                    || self.start_electric_charge(i,node as usize,dest as usize)
                    || self.traffic.depart(i, node as usize, &mut self.trips[i])
                {
                    self.at[i] = TRAVELLING
                } else {
                    self.trips[i].wait = 1;
                }
            } else if node != TRAVELLING {
                // A shift or appointment can end before the person departs.
                self.trips[i].wait = 0;
            }
            let wage = if self.at[i] == TRAVELLING {
                moving += 1;
                -1
            } else if shift
                && habitat_operational
                && self.at[i] == dest
                && self.management.as_ref().is_none_or(|city| {
                    city.utilities.coverage[self.plots[i][1] as usize].supplied()
                })
            {
                working += 1;
                if advance_management && self.management.is_some() {
                    self.attendance[i] += 1;
                }
                4
            } else {
                -1
            };
            if self.management.is_none() {
                self.balance[i] = self.balance[i].wrapping_add(wage);
            }
            net += self.balance[i];
        }
        self.tick += 1;
        if advance_management {
            let due = self.management.as_ref().and_then(|city| city.events.due(self.tick));
            if let Some(area) = due {
                if self.management_command(crate::management::Command::Flood { area }).is_err() {
                    if let Some(city) = self.management.as_mut() {
                        city.events.cancel_forecast(self.tick);
                        city.revision += 1;
                    }
                }
            }
        }
        if advance_management
            && self.management.is_some()
            && (self.tick as usize).is_multiple_of(DAY)
        {
            let uncollected_waste = self.settle_day();
            self.update_wellbeing(&uncollected_waste);
            if !habitat_operational {
                for (person, active) in self.people.iter_mut().zip(&self.active) {
                    if *active {
                        person.health = person.health.saturating_sub(10);
                        person.satisfaction = person.satisfaction.saturating_sub(12);
                    }
                }
            }
            self.assign_service_visits();
            if let Some(city) = self.management.as_mut() {
                let employed = self
                    .active
                    .iter()
                    .zip(&self.employed)
                    .filter(|&(&a, &b)| a && b)
                    .count() as u32;
                let satisfaction = self
                    .people
                    .iter()
                    .zip(&self.active)
                    .filter(|(_, active)| **active)
                    .map(|(p, _)| u32::from(p.satisfaction))
                    .sum::<u32>()
                    .checked_div(self.active_count as u32)
                    .unwrap_or(0);
                city.record_day(self.tick, self.active_count as u32, employed, satisfaction);
            }
            net = self.balance.iter().sum();
        }
        // A native playtest can omit intermediate presentation samples. All
        // daily simulation, mobility and accounting still advance every tick.
        if !sample { return &self.report; }
        self.sample_walks(view);
        let t = &mut self.traffic;
        t.sample(view);
        if let Some(city) = &self.management {
            for car in &mut t.visible {
                let vehicle = car[0] as usize;
                if vehicle >= crate::logistics::FREIGHT_BASE && (vehicle - crate::logistics::FREIGHT_BASE).is_multiple_of(3) {
                    if let Some(shipment) = city.logistics.shipments.get((vehicle - crate::logistics::FREIGHT_BASE) / 3) {
                        car[0] = shipment.id as f32;
                    }
                }
            }
        }
        let lanes = t.net.links.len() - t.net.closed;
        let nodes = t.net.nodes.len();
        let bytes = count * (27 + std::mem::size_of::<Trip>()) + t.storage();
        self.report[..30].copy_from_slice(&[
            self.tick as f64,
            count as f64,
            working as f64,
            moving as f64,
            (count - working - moving) as f64,
            t.peak as f64,
            net as f64,
            bytes as f64,
            nodes as f64,
            lanes as f64,
            t.searches as f64,
            t.finished as f64,
            t.waiting as f64,
            t.stopped as f64,
            t.reroutes as f64,
            t.blocked as f64,
            t.travel_ticks as f64,
            t.visible.len() as f64,
            DAY as f64,
            self.visible_walkers.len() as f64,
            self.rail.fleet.len() as f64,
            self.rail.active() as f64,
            self.rail.queued as f64,
            self.rail.onboard as f64,
            self.rail.boarded as f64,
            self.rail.alighted as f64,
            self.rail.jobs as f64,
            self.rail.completed as f64,
            self.rail.elapsed as f64,
            t.elevated as f64,
        ]);
        self.report[30..37].copy_from_slice(&self.rail.focus);
        self.report[37..44].copy_from_slice(&[
            self.rail.line as f64,
            self.rail.transfers as f64,
            self.rail.through_jobs as f64,
            self.rail.waiting_red as f64,
            self.rail.crossed as f64,
            t.yields as f64,
            t.ramps as f64,
        ]);
        if let Some(city) = &self.management {
            use crate::logistics::CargoState;
            let ships = city
                .logistics
                .active_shipments
                .iter()
                .map(|&id| &city.logistics.shipments[id]);
            let (mut active, mut blocked, mut units) = (0, 0, 0);
            for ship in ships {
                if ship.state == CargoState::InTransit {
                    active += 1;
                    units += ship.quantity;
                }
                if ship.state == CargoState::Blocked {
                    blocked += 1;
                }
            }
            self.report[44] = active as f64;
            self.report[45] = city.logistics.delivered_shipments as f64;
            self.report[46] = blocked as f64;
            self.report[47] = units as f64;
            self.report[48] = city
                .buses
                .routes
                .iter()
                .map(|r| r.queues[0].len() + r.queues[1].len())
                .sum::<usize>() as f64;
            self.report[49] = city
                .buses
                .routes
                .iter()
                .map(|r| r.onboard.len())
                .sum::<usize>() as f64;
            self.report[50] = city.buses.routes.iter().map(|r| r.completed).sum::<u64>() as f64;
            self.report[51] = city.buses.routes.len() as f64;
        }
        &self.report
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::management::Command;

    #[test]
    fn all_constructible_architectures_complete_funded_projects() {
        use crate::management::{Area, City, Directive, Metrics, Status};
        use crate::strategy::Stage;
        let designs: Vec<serde_json::Value> = serde_json::from_str(include_str!("../../../src/architecture-catalog.json")).unwrap();
        let size = 12;
        let kinds = vec![-1; size * size];
        let mut tested = 0;
        let mut terrain = 0;
        for design in &designs {
            let id = design["id"].as_u64().unwrap() as usize;
            let role = design["role"].as_str().unwrap();
            let name = design["name"].as_str().unwrap();
            let spec = crate::specialized::requirements(id).unwrap();
            assert_eq!(spec.id, id);
            if role == "terrain" {
                terrain += 1;
                continue;
            }
            let mut population = Population::new(0, 1842, size, &kinds);
            let mut city = City::new("catalog-test".into(), false, &kinds, vec![1; kinds.len()], vec![false; kinds.len()], population.road_modes.clone()).unwrap();
            let area: Area = serde_json::from_value(serde_json::json!({"id":"survey","name":"Survey","polygon":[[-250,-250],[350,-250],[350,350],[-250,350]]})).unwrap();
            city.found("Catalog fixture".into(), 2_000_000, area, size).unwrap();
            // The fixture grants progression only. Assessment, procurement,
            // payment, construction, commissioning and identity are real.
            city.strategy.stage = Stage::Metropolis;
            let levels = if matches!(role, "residential" | "employment") {
                match design["era"].as_str() { Some("Town") => 3, Some("City") => 5, Some("Metropolis") => 7, _ => 1 }
            } else { 1 };
            let width = design["parcels"][0].as_u64().unwrap_or(1) as usize;
            let depth = design["parcels"][1].as_u64().unwrap_or(1) as usize;
            let zone: Vec<_> = (0..depth).flat_map(|y| (0..width).map(move |x| 30 + y * size + x)).collect();
            let (family, target, service, utility) = match role {
                "residential" => (role, 6 * levels, None, None),
                "employment" => (role, 8 * levels, None, None),
                "power" | "water" => ("utility", 100, None, Some(role)),
                "school" | "clinic" | "fire" | "police" | "park" => ("service", 24, Some(role), None),
                "research" => (role, 40, None, None),
                "spaceport" | "life_support" => (role, 12, None, None),
                _ => (role, 24, None, None),
            };
            let directive: Directive = serde_json::from_value(serde_json::json!({
                "area": {"id": format!("free-placement/design/{id}"), "name": name, "polygon":[[-250,-250],[350,-250],[350,350],[-250,350]]},
                "family": family, "levels": levels, "target": target * zone.len() as u32, "service": service, "utility": utility,
                "budget": 1_000_000, "priority": 3, "reserve_service": false, "zone": zone, "roads": [], "road_mode": 0
            })).unwrap();
            let proposal = city.assess(directive, size, 0).unwrap_or_else(|error| panic!("{id} {name}: {error}"));
            assert!(proposal.blockers.is_empty(), "{id} {name}: {:?}", proposal.blockers);
            assert_eq!(proposal.projects.len(), zone.len(), "{id} {name}");
            city.approve(proposal, size, 0, Metrics::default()).unwrap();
            population.management = Some(city);
            population.sync_management_roads();
            for _ in 0..80_000 {
                if population.management.as_ref().unwrap().plans[0].projects.iter().all(|p| p.status == Status::Complete) { break; }
                population.step_with_habitat([44., 44., 700., 700.], 0, true);
            }
            let city = population.management.as_ref().unwrap();
            assert!(city.plans[0].projects.iter().all(|p| p.status == Status::Complete), "{id} {name}: {:?}", city.plans[0].projects);
            assert_eq!(city.committed, 0, "{id} {name}");
            assert!(city.spent > 0);
            for site in zone {
                assert_eq!(city.sites[site].kind as i64, design["base"].as_i64().unwrap(), "{id} {name}");
                if let Some(operation) = &spec.operation {
                    let facility = &city.specializations.facilities[&site];
                    assert_eq!(facility.design, id);
                    assert_eq!(&facility.operation, operation);
                    assert_eq!(Some(&facility.building), city.sites[site].building.as_ref());
                }
            }
            if matches!(id, 146 | 157) {
                let city = population.management.as_mut().unwrap();
                let site = 30;
                let before = city.logistics.businesses[&site].balance;
                city.sites[site].kind = 3;
                city.logistics.businesses.get_mut(&site).unwrap().kind = crate::logistics::BusinessKind::Workshop;
                city.specializations.facilities.clear();
                city.sync_specializations();
                assert_eq!(city.sites[site].kind, 10);
                assert_eq!(city.logistics.businesses[&site].kind, crate::logistics::BusinessKind::Warehouse);
                assert_eq!(city.logistics.businesses[&site].balance, before);
            }
            tested += 1;
        }
        assert_eq!((tested, terrain), (185, 2));
    }

    #[test]
    fn specialist_visitor_designs_receive_real_resident_visits() {
        use crate::management::{City, Directive, Metrics};
        use crate::strategy::Stage;
        let size = 12;
        let ids = [29, 42, 51, 52, 54, 58, 59, 62, 64, 65, 84, 90, 91, 94, 96, 97, 114, 119, 143, 154, 155, 177];
        let entries: Vec<serde_json::Value> = serde_json::from_str(include_str!("../../../src/architecture-catalog.json")).unwrap();
        for id in ids {
            let entry = &entries[id];
            let role = entry["role"].as_str().unwrap();
            let name = entry["name"].as_str().unwrap();
            let mut kinds = vec![-1; size * size];
            kinds[25] = 0;
            kinds[26] = 0;
            kinds[37] = 0;
            let mut population = Population::new(18, 1842, size, &kinds);
            // A settled fixture supplies authentic residents, roads and
            // utilities. Each venue is still built through actual funding.
            let mut city = City::new("visitor-test".into(), true, &kinds, vec![1; kinds.len()], vec![false; kinds.len()], population.road_modes.clone()).unwrap();
            city.strategy.stage = Stage::Metropolis;
            population.employed.fill(false);
            population.at.clone_from(&population.home);
            population.balance.fill(500);
            let levels = if role == "employment" && entry["era"].as_str() == Some("Metropolis") { 7 } else if role == "employment" && entry["era"].as_str() == Some("Town") { 3 } else { 1 };
            let (family, target, service) = match role {
                "park" | "school" => ("service", 24, Some(role)),
                "residential" => (role, 6 * levels, None),
                "employment" => (role, 8 * levels, None),
                _ => panic!("unexpected role {role}"),
            };
            let directive: Directive = serde_json::from_value(serde_json::json!({
                "area":{"id":format!("free-placement/design/{id}"),"name":name,"polygon":[[-250,-250],[350,-250],[350,350],[-250,350]]},
                "family":family,"service":service,"target":target,"levels":levels,"budget":100000,"priority":3,
                "zone":[30],"roads":[],"road_mode":0,"reserve_service":false
            })).unwrap();
            let proposal = city.assess(directive,size,0).unwrap();
            assert!(proposal.blockers.is_empty(), "{id} {name}: {:?}", proposal.blockers);
            city.approve(proposal,size,0,Metrics::default()).unwrap();
            population.management = Some(city);
            population.sync_management_roads();
            for _ in 0..90_000 {
                population.step_with_habitat([44.,44.,700.,700.],0,true);
                if population.management.as_ref().unwrap().specializations.facilities.get(&30).is_some_and(|f| f.visits > 0) { break; }
            }
            let facility = &population.management.as_ref().unwrap().specializations.facilities[&30];
            assert!(facility.visits > 0, "{id} {name}: {:?}", facility);
            assert!(population.completed.iter().any(|&trips| trips > 0), "no completed transport for {name}");
        }
    }


    #[test]
    fn every_new_mobility_mode_moves_a_real_resident_through_the_population_engine() {
        use crate::management::{City, Directive, Metrics, Status};
        use crate::specialized::Resource;
        use crate::specialized::tests::survey_fixture;
        use crate::specialized_mobility::Mode;
        use crate::strategy::Stage;
        let size = 12;
        let fixtures = [
            (27, None, Mode::Bridge),
            (28, Some(28), Mode::Skyport),
            (45, None, Mode::Walkway),
            (57, Some(71), Mode::Rail),
            (63, Some(63), Mode::Shuttle),
            (73, None, Mode::Bridge),
            (74, None, Mode::Bridge),
            (75, Some(75), Mode::Cable),
            (76, None, Mode::Lift),
            (77, Some(77), Mode::Airship),
            (79, None, Mode::Tunnel),
            (111, Some(111), Mode::Ferry),
            (128, None, Mode::Walkway),
        ];
        let base = |id| match id {
            28 | 63 | 77 => 10,
            73 | 79 | 128 => 9,
            _ => 1,
        };
        for (design, peer, mode) in fixtures {
            let mut lots = vec![(30, design, base(design))];
            if let Some(peer) = peer {
                lots.push((34, peer, base(peer)));
            }
            let kinds = vec![-1; size * size];
            let mut commissioning = Population::new(0, 1842, size, &kinds);
            let mut city = City::new(
                "mobility-fixture".into(),
                true,
                &kinds,
                vec![1; size * size],
                vec![false; size * size],
                vec![0; crate::plan::segments(size)],
            )
            .unwrap();
            city.strategy.stage = Stage::Metropolis;
            for &(site, design, kind) in &lots {
                let (family, target, service) = match kind {
                    9 => ("service", 24, Some("park")),
                    10 => ("logistics", 24, None),
                    _ => ("employment", 8, None),
                };
                let directive:Directive=serde_json::from_value(serde_json::json!({
                    "area":{"id":format!("free-placement/design/{design}"),"name":"Route facility","polygon":[[-250,-250],[350,-250],[350,350],[-250,350]]},
                    "family":family,"service":service,"target":target,"levels":1,"budget":100000,"priority":3,
                    "reserve_service":false,"zone":[site],"roads":[],"road_mode":0
                })).unwrap();
                let proposal = city.assess(directive, size, 0).unwrap();
                assert!(proposal.blockers.is_empty());
                city.approve(proposal, size, 0, Metrics::default()).unwrap();
            }
            commissioning.management = Some(city);
            commissioning.sync_management_roads();
            for _ in 0..80_000 {
                if commissioning
                    .management
                    .as_ref()
                    .unwrap()
                    .plans
                    .iter()
                    .flat_map(|p| &p.projects)
                    .all(|p| p.status == Status::Complete)
                {
                    break;
                }
                commissioning.step_with_habitat([44., 44., 700., 700.], 0, true);
            }
            let current_tick = commissioning.tick;
            let mut city = commissioning.management.take().unwrap();
            assert!(
                city.plans
                    .iter()
                    .flat_map(|p| &p.projects)
                    .all(|p| p.status == Status::Complete)
            );
            if matches!(
                mode,
                Mode::Bridge | Mode::Cable | Mode::Lift | Mode::Tunnel | Mode::Ferry
            ) {
                survey_fixture(&mut city, matches!(mode, Mode::Tunnel | Mode::Ferry));
            }
            let net = city.surface_network(size);
            city.update_specialty_availability(size, &net, &vec![4; size * size], current_tick);
            let route = city
                .specializations
                .mobility
                .routes
                .iter()
                .find(|r| r.mode == mode)
                .unwrap()
                .clone();
            let [from, to] = route.key.nodes;
            let home = (0..size * size)
                .find(|&s| city.sites[s].kind < 0 && city.site_node(s, size) == from)
                .unwrap();
            let work = (0..size * size)
                .find(|&s| city.sites[s].kind < 0 && s != home && city.site_node(s, size) == to)
                .unwrap();
            city.sites[home].kind = 0;
            city.sites[home].levels = 3;
            city.sites[work].kind = 1;
            city.sites[work].levels = 3;
            city.sites[home].building = Some(format!("test/home/{home}"));
            city.sites[work].building = Some(format!("test/work/{work}"));
            for f in city.specializations.facilities.values_mut() {
                f.stock.insert(Resource::Fuel, 100);
            }
            let kinds: Vec<_> = city.sites.iter().map(|s| s.kind).collect();
            let mut population = Population::new(12, 1842, size, &kinds);
            population.tick = current_tick;
            for i in 0..12 {
                population.employed[i] = true;
                population.home[i] = from as u16;
                population.at[i] = from as u16;
                population.work[i] = to as u16;
                population.plots[i] = [home as u16, work as u16];
                population.phase[i] = ((DAY - current_tick as usize % DAY) % DAY) as u16;
                population.balance[i] = 100;
            }
            population.management = Some(city);
            population.sync_management_roads();
            if design == 57 {
                use bincode::Options;
                let legacy = crate::snapshot_options()
                    .serialize(&(
                        22u32,
                        &population,
                        None::<crate::campaign::Campaign>,
                        crate::urban_geometry::capture(&population, None),
                        crate::events::capture(&population, None),
                        crate::specialized::capture_legacy(&population),
                    ))
                    .unwrap();
                crate::SNAPSHOT.with_borrow_mut(|bytes| *bytes = legacy);
                assert!(crate::snapshot_load(size, 12));
                let restored = crate::PEOPLE.with_borrow_mut(|slot| slot.take().unwrap());
                assert_eq!(
                    restored
                        .management
                        .as_ref()
                        .unwrap()
                        .specializations
                        .facilities
                        .len(),
                    2
                );
                assert!(
                    restored
                        .management
                        .as_ref()
                        .unwrap()
                        .specializations
                        .facilities
                        .contains_key(&30)
                );
            }
            // The same game-loop trip entry point used by daily commutes.
            population.step_motion([44., 44., 700., 700.]);
            let state = population.management.as_ref().unwrap();
            assert!(
                state.specializations.mobility.rides.contains_key(&0),
                "design {design}"
            );
            assert_eq!(population.at[0], TRAVELLING);
            let arrival = state.specializations.mobility.rides[&0].arrives;
            // Replay the current full-state format in the middle of the journey.
            // The explicit legacy fixture above separately covers version 22.
            crate::PEOPLE.with_borrow_mut(|p| *p = Some(population));
            crate::CAMPAIGN.with_borrow_mut(|c| *c = None);
            assert!(crate::snapshot_save() > 0);
            assert!(crate::snapshot_load(size, 12), "snapshot {design}");
            let mut population = crate::PEOPLE.with_borrow_mut(|p| p.take().unwrap());
            assert_eq!(
                population
                    .management
                    .as_ref()
                    .unwrap()
                    .specializations
                    .mobility
                    .rides[&0]
                    .arrives,
                arrival
            );
            for _ in 0..arrival.saturating_sub(population.tick) + 5 {
                population.step_motion([44., 44., 700., 700.]);
            }
            assert_eq!(population.at[0], to as u16, "design {design}");
            assert!(population.completed[0] > 0);
        }
    }

    #[test]
    fn defensive_facilities_dispatch_actual_incident_responders() {
        use crate::services::{Incident, IncidentKind, IncidentStatus};
        use crate::specialized::tests::city_with_designs;
        let size = 12;
        for (design, base) in [(26, 3), (43, 10)] {
            let mut city = city_with_designs(&[(30, design, base)]);
            city.sites[34].kind = 0;
            city.sites[34].building = Some("test/home".into());
            let net = city.surface_network(size);
            city.update_specialty_availability(size, &net, &vec![4; size * size], 0);
            let incident = Incident {
                id: crate::logistics::FREIGHT_BASE + 2,
                site: 34,
                kind: IncidentKind::Safety,
                status: IncidentStatus::Waiting,
                created: 0,
                station: None,
                response_ticks: None,
            };
            city.services.incidents.push(incident);
            let kinds: Vec<_> = city.sites.iter().map(|s| s.kind).collect();
            let mut population = Population::new(0, 1842, size, &kinds);
            population.management = Some(city);
            population.sync_management_roads();
            for _ in 0..1000 {
                population.step_motion([44., 44., 700., 700.]);
            }
            let city = population.management.as_ref().unwrap();
            assert_eq!(city.services.incidents[0].status, IncidentStatus::Resolved);
            assert_eq!(city.services.incidents[0].station, Some(30));
            assert_eq!(city.specializations.facilities[&30].visits, 1);
        }
    }

    #[test]
    fn wayfinding_and_interchange_are_used_by_actual_shuttle_riders() {
        use crate::specialized::tests::city_with_designs;
        let size = 12;
        let mut city = city_with_designs(&[(30, 70, 1), (31, 125, 1), (34, 72, 1)]);
        let from = city.site_node(30, size);
        let to = city.site_node(34, size);
        city.buses.open([from, to], 40, 24, 0);
        city.buses.open([from, from + 1], 50, 24, 0);
        let net = city.surface_network(size);
        city.update_specialty_availability(size, &net, &vec![4; size * size], 0);
        let kinds: Vec<_> = city.sites.iter().map(|s| s.kind).collect();
        let mut population = Population::new(1, 1842, size, &kinds);
        population.employed[0] = true;
        population.home[0] = from as u16;
        population.at[0] = from as u16;
        population.work[0] = to as u16;
        population.phase[0] = 0;
        population.management = Some(city);
        population.sync_management_roads();
        for _ in 0..1400 {
            population.step_motion([44., 44., 700., 700.]);
        }
        let city = population.management.as_ref().unwrap();
        assert!(population.completed[0] > 0);
        assert!(city.buses.routes[0].completed > 0);
        assert!(city.specializations.facilities[&31].visits > 0);
        assert_eq!(population.at[0], to as u16);
    }

    #[test]
    fn baseline_catalog_designs_execute_their_actual_shared_gameplay_role() {
        use crate::management::{City, Directive, Metrics, Status};
        use crate::services::{Incident, IncidentKind, IncidentStatus};
        use crate::strategy::Stage;
        let size = 12;
        let catalog: Vec<serde_json::Value> =
            serde_json::from_str(include_str!("../../../src/architecture-catalog.json")).unwrap();
        let mut tested = 0;
        for design in &catalog {
            let id = design["id"].as_u64().unwrap() as usize;
            let role = design["role"].as_str().unwrap();
            if role == "terrain"
                || crate::specialized::requirements(id)
                    .unwrap()
                    .operation
                    .is_some()
            {
                continue;
            }
            let name = design["name"].as_str().unwrap();
            let mut kinds = vec![-1; size * size];
            if role == "residential" {
                kinds[38] = 1;
                kinds[39] = 1;
            } else {
                kinds[28] = 0;
                kinds[29] = 0;
                kinds[31] = 0;
            }
            let mut pop = Population::new(0, 1842, size, &kinds);
            let mut city = City::new(
                "role-test".into(),
                true,
                &kinds,
                vec![1; size * size],
                vec![false; size * size],
                pop.road_modes.clone(),
            )
            .unwrap();
            city.strategy.stage = Stage::Metropolis;
            let levels = if matches!(role, "residential" | "employment") {
                match design["era"].as_str() {
                    Some("Town") => 3,
                    Some("City") => 5,
                    Some("Metropolis") => 7,
                    _ => 1,
                }
            } else {
                1
            };
            let width = design["parcels"][0].as_u64().unwrap_or(1) as usize;
            let depth = design["parcels"][1].as_u64().unwrap_or(1) as usize;
            let zone: Vec<_> = (0..depth)
                .flat_map(|y| (0..width).map(move |x| 30 + y * size + x))
                .collect();
            // Large campuses can occupy the adjacent parcel; leave that parcel
            // vacant before commissioning while retaining nearby housing.
            for &site in &zone {
                if city.sites[site].kind >= 0 {
                    city.sites[site].kind = -1;
                    city.sites[site].building = None;
                    pop.kinds[site] = -1;
                }
            }
            let (family, target, service, utility) = match role {
                "residential" => (role, 6 * levels, None, None),
                "employment" => (role, 8 * levels, None, None),
                "power" | "water" => ("utility", 100, None, Some(role)),
                "park" | "school" | "clinic" | "fire" | "police" => {
                    ("service", 24, Some(role), None)
                }
                "research" => (role, 40, None, None),
                "spaceport" | "life_support" => (role, 12, None, None),
                _ => (role, 24, None, None),
            };
            let directive:Directive=serde_json::from_value(serde_json::json!({
                "area":{"id":format!("free-placement/design/{id}"),"name":name,"polygon":[[-250,-250],[350,-250],[350,350],[-250,350]]},
                "family":family,"service":service,"utility":utility,"target":target*zone.len() as u32,"levels":levels,
                "budget":500000,"priority":3,"reserve_service":false,"zone":zone,"roads":[],"road_mode":0
            })).unwrap();
            let proposal = city
                .assess(directive, size, 0)
                .unwrap_or_else(|error| panic!("{id} {name}: {error}"));
            assert!(
                proposal.blockers.is_empty(),
                "{id} {name}: {:?}",
                proposal.blockers
            );
            city.approve(proposal, size, 0, Metrics::default()).unwrap();
            pop.management = Some(city);
            pop.sync_management_roads();
            for _ in 0..80_000 {
                if pop.management.as_ref().unwrap().plans[0]
                    .projects
                    .iter()
                    .all(|p| p.status == Status::Complete)
                {
                    break;
                }
                pop.step_with_habitat([44., 44., 700., 700.], 0, true);
            }
            let city = pop.management.as_ref().unwrap();
            assert!(
                city.plans[0]
                    .projects
                    .iter()
                    .all(|p| p.status == Status::Complete),
                "{id} {name}"
            );
            if matches!(role, "power" | "water") {
                let city = pop.management.as_mut().unwrap();
                let grid = if role == "power" {
                    &mut city.utilities.power
                } else {
                    &mut city.utilities.water
                };
                let expected_source = grid
                    .sources
                    .iter()
                    .any(|source| source.site == Some(30) && source.capacity > 0);
                assert!(expected_source, "{id} {name}");
                for source in &mut grid.sources {
                    if source.site != Some(30) {
                        source.open = false;
                    }
                }
                city.solve_utilities(size, true);
                let grid = if role == "power" {
                    &city.utilities.power
                } else {
                    &city.utilities.water
                };
                assert!(
                    grid.sources
                        .iter()
                        .find(|s| s.site == Some(30))
                        .unwrap()
                        .used
                        > 0,
                    "{id} {name} source supplies real demand"
                );
                tested += 1;
                continue;
            }
            // Homes and workplaces use the real population migration and trip
            // routines. Give the test cities a small finite resident cap.
            pop.migrate(12);
            if role == "residential" {
                assert!(
                    pop.management
                        .as_ref()
                        .unwrap()
                        .households
                        .iter()
                        .any(|h| zone.contains(&h.home) && h.active),
                    "{id} {name} actual occupied household"
                );
                tested += 1;
                continue;
            }
            // Every nonutility base role receives an operational scenario.
            if role == "school" {
                for (i, p) in pop.people.iter_mut().enumerate() {
                    if !pop.employed[i] {
                        p.age = 10;
                    }
                }
            } else if role == "clinic" {
                for (i, p) in pop.people.iter_mut().enumerate() {
                    if !pop.employed[i] {
                        p.health = 20;
                    }
                }
            } else if matches!(role, "fire" | "police") {
                let city = pop.management.as_mut().unwrap();
                city.services.incidents.push(Incident {
                    id: crate::logistics::FREIGHT_BASE + city.services.incidents.len() * 3 + 2,
                    site: 28,
                    kind: if role == "fire" {
                        IncidentKind::Fire
                    } else {
                        IncidentKind::Safety
                    },
                    status: IncidentStatus::Waiting,
                    created: pop.tick,
                    station: None,
                    response_ticks: None,
                });
            } else if role == "waste" {
                pop.management.as_mut().unwrap().utilities.waste.stored[28] = 60;
            }
            let mut skilled_staff = false;
            for _ in 0..(3 * DAY) {
                pop.step_with_habitat([44., 44., 700., 700.], 12, true);
                if matches!(role, "research" | "spaceport") {
                    skilled_staff |= pop.space_staff().values().any(|&n| n > 0);
                }
                if role == "life_support" {
                    skilled_staff |= pop.recycler_staff() > 0;
                }
            }
            let city = pop.management.as_ref().unwrap();
            match role {
                "employment" => assert!(
                    city.logistics.businesses[&30].workers > 0 && city.logistics.goods_sold > 0,
                    "{id} {name} employment/retail"
                ),
                "industry" => assert!(
                    city.logistics.businesses[&30].produced > 0,
                    "{id} {name} actual output"
                ),
                "logistics" => assert!(
                    city.logistics.businesses[&30].material > 0
                        && city.logistics.businesses[&30].workers > 0,
                    "{id} {name} warehouse"
                ),
                "school" => assert!(
                    city.services.facilities[&30].visits > 0
                        || zone
                            .iter()
                            .any(|site| city.services.facilities[site].visits > 0),
                    "{id} {name} real school trip"
                ),
                "clinic" => assert!(
                    zone.iter()
                        .any(|site| city.services.facilities[site].visits > 0),
                    "{id} {name} real clinical visit"
                ),
                "fire" | "police" => assert!(
                    city.services
                        .incidents
                        .iter()
                        .any(|incident| incident.status == IncidentStatus::Resolved
                            && incident.station == Some(30)),
                    "{id} {name} actual response"
                ),
                "park" => assert!(
                    city.services.fields[28].amenity > 0
                        && city.services.facilities[&30].staffed_capacity > 0,
                    "{id} {name} real park coverage"
                ),
                "waste" => assert!(
                    city.utilities.waste.disposed > 0,
                    "{id} {name} actual waste treatment"
                ),
                "research" | "spaceport" | "life_support" => {
                    assert!(skilled_staff, "{id} {name} supplied qualified attendance")
                }
                _ => panic!("unsupported role {role}"),
            }
            tested += 1;
        }
        assert_eq!(tested, 116);
    }

    #[test]
    fn both_warehouse_designs_send_real_goods_trucks_to_local_markets() {
        use crate::logistics::CargoState;
        use crate::specialized::tests::city_with_designs;
        let size = 12;
        for design in [146, 157] {
            let mut city = city_with_designs(&[(30, design, 10)]);
            city.sites[34].kind = 1;
            city.sites[34].building = Some("test/market".into());
            city.open_businesses(0);
            city.logistics.businesses.get_mut(&30).unwrap().goods = 80;
            city.logistics.businesses.get_mut(&34).unwrap().goods = 0;
            city.solve_utilities(size, false);
            let net = city.surface_network(size);
            city.update_specialty_availability(size, &net, &vec![4; size * size], 0);
            let kinds: Vec<_> = city.sites.iter().map(|s| s.kind).collect();
            let mut pop = Population::new(0, 1842, size, &kinds);
            pop.management = Some(city);
            pop.sync_management_roads();
            for _ in 0..1400 {
                pop.step_motion([44., 44., 700., 700.]);
            }
            let city = pop.management.as_ref().unwrap();
            assert!(
                city.logistics.shipments.iter().any(|s| s.seller == Some(30)
                    && s.buyer == Some(34)
                    && s.state == CargoState::Delivered),
                "design {design}"
            );
            assert!(city.logistics.businesses[&34].goods > 0);
        }
    }

    #[test]
    fn interchange_links_a_real_rail_journey_to_a_bus_journey() {
        use crate::specialized::tests::city_with_designs;
        let size = 12;
        let mut city = city_with_designs(&[(30, 57, 1), (34, 71, 1), (35, 70, 1)]);
        let net = city.surface_network(size);
        let from = city.site_node(30, size);
        let interchange = city.site_node(34, size);
        let destination = 35usize;
        city.buses.open([interchange, destination], 40, 24, 0);
        let workers = vec![4; size * size];
        city.update_specialty_availability(size, &net, &workers, 0);
        city.update_specialty_availability(size, &net, &workers, 0);
        assert!(city.specializations.facilities[&35].active);
        let kinds: Vec<_> = city.sites.iter().map(|s| s.kind).collect();
        let mut pop = Population::new(1, 1842, size, &kinds);
        pop.employed[0] = true;
        pop.home[0] = from as u16;
        pop.work[0] = destination as u16;
        pop.at[0] = from as u16;
        pop.phase[0] = 0;
        pop.management = Some(city);
        pop.sync_management_roads();
        for _ in 0..1700 {
            pop.step_motion([44., 44., 700., 700.]);
        }
        let city = pop.management.as_ref().unwrap();
        assert!(city.specializations.facilities[&35].visits > 0);
        assert!(city.buses.transfers > 0 && city.buses.routes[0].completed > 0);
        assert_eq!(pop.at[0], destination as u16);
        assert_eq!(pop.completed[0], 1);
    }

    #[test]
    fn charging_station_sends_a_real_charged_car_onto_the_street_network() {
        use crate::specialized::Resource;
        use crate::specialized::tests::city_with_designs;
        let size = 12;
        let mut city = city_with_designs(&[(30, 78, 6)]);
        let net = city.surface_network(size);
        city.update_specialty_availability(size, &net, &vec![4; size * size], 0);
        city.operate_utilities(150, size);
        let from = city.site_node(30, size);
        let to = from + 1;
        let stock = city.specializations.facilities[&30].stock[&Resource::Charge];
        let kinds: Vec<_> = city.sites.iter().map(|s| s.kind).collect();
        let mut pop = Population::new(1, 1842, size, &kinds);
        pop.employed[0] = true;
        pop.home[0] = from as u16;
        pop.work[0] = to as u16;
        pop.at[0] = from as u16;
        pop.phase[0] = 0;
        pop.management = Some(city);
        pop.sync_management_roads();
        pop.step_motion([44., 44., 700., 700.]);
        assert!(
            pop.management
                .as_ref()
                .unwrap()
                .specializations
                .mobility
                .charging
                .contains_key(&0)
        );
        for _ in 0..500 {
            pop.step_motion([44., 44., 700., 700.]);
        }
        let city = pop.management.as_ref().unwrap();
        assert!(city.specializations.facilities[&30].stock[&Resource::Charge] < stock);
        assert_eq!(city.specializations.facilities[&30].visits, 1);
        assert_eq!(pop.at[0], to as u16);
        assert_eq!(pop.completed[0], 1);
    }
    // Synthetic stress fixture: identical 100k commuters, followed by a live
    // geometric extension and a portion of workplaces reassigned to its pads.
    #[test]
    #[ignore = "release-mode 100k motion benchmark"]
    fn hybrid_100k_motion_benchmark() {
        use crate::management::{City, Directive, Metrics};
        let size = 128;
        let mut kinds = vec![-1; size * size];
        for (site, kind) in kinds.iter_mut().enumerate() {
            if site % size < 56 {
                *kind = (site % 3 != 0) as i8;
            }
        }
        let mut population = Population::new(100_000, 1842, size, &kinds);
        let mut city = City::new(
            "stress".into(),
            true,
            &kinds,
            vec![1; kinds.len()],
            vec![false; kinds.len()],
            population.road_modes.clone(),
        )
        .unwrap();
        city.greenfield = true;
        city.treasury = 2_000_000;
        let grid = crate::roads::Network::new(size);
        city.serviced = (0..crate::plan::segments(size))
            .filter(|&id| {
                let link = &grid.links[4 + 2 * id];
                grid.nodes[link.from].pos.0 <= -100 && grid.nodes[link.to].pos.0 <= -100
            })
            .collect();
        population.management = Some(city);
        population.sync_management_roads();
        let measure = |population: &mut Population, ticks| {
            let mut samples = Vec::with_capacity(ticks);
            for _ in 0..ticks {
                let start = std::time::Instant::now();
                let report = population.step_motion([44., 44., 1200., 800.]);
                samples.push(start.elapsed().as_secs_f64() * 1000.);
                assert_eq!(report[1], 100_000.);
                assert_eq!(report[2] + report[3] + report[4], report[1]);
            }
            samples.sort_by(f64::total_cmp);
            println!(
                "p95_ms={:.3} nodes={} lanes={} estimated_bytes={} moving={} completed={}",
                samples[ticks * 95 / 100 - 1],
                population.report[8],
                population.report[9],
                population.report[7],
                population.report[3],
                population.report[11]
            );
            samples[ticks * 95 / 100 - 1]
        };
        println!("legacy core");
        let baseline = measure(&mut population, 3600);
        let city = population.management.as_mut().unwrap();
        let directive: Directive = serde_json::from_value(serde_json::json!({
            "area":{"id":"new-sector","name":"New sector","polygon":[[0,-450],[800,-450],[800,350],[0,350]]},
            "family":"transport","target":1,"levels":1,"budget":1500000,"priority":3,"reserve_service":false,"zone":[],"roads":[],"road_mode":0
        })).unwrap();
        let settings = serde_json::from_value(serde_json::json!({"style":"hybrid","seed":1842,"block_size":2,"rotation":0,"variants":3})).unwrap();
        let candidate =
            crate::urban_layout::generate(city, directive.clone(), settings, size, population.tick)
                .unwrap()
                .into_iter()
                .find(|c| c.proposal.blockers.is_empty())
                .unwrap();
        let access = candidate.proposal.projects[0].id;
        crate::urban_design::approve(
            city,
            directive,
            settings,
            candidate,
            size,
            population.tick,
            Metrics::default(),
        )
        .unwrap();
        city.urban.commission_access(access, size, 0);
        // Fixture commissioning bypasses economic time, and retains all live traffic IDs.
        let parcels: Vec<_> = city
            .urban
            .parcels
            .values()
            .map(|p| (p.site, p.entrance))
            .collect();
        assert!(!parcels.is_empty());
        assert!(city.urban.streets.iter().all(|s| s.commissioned));
        let street_count = city.urban.streets.len();
        population.sync_management_roads();
        for id in (0..100_000).step_by(100) {
            let (site, entrance) = parcels[id % parcels.len()];
            population.work[id] = entrance as u16;
            population.plots[id][1] = site as u16;
        }
        println!(
            "hybrid expansion streets={street_count} parcels={}",
            parcels.len()
        );
        let hybrid = measure(&mut population, 3600);
        println!("p95_change_percent={:.2}", (hybrid / baseline - 1.) * 100.);
        assert!(population.completed.iter().sum::<u32>() > 0);
    }

    #[test]
    fn only_refuse_that_missed_a_collection_window_contributes_to_pollution() {
        let mut kinds = [-1; 144];
        kinds[0] = 0;
        let mut population = Population::new(2, 1842, 12, &kinds);
        population.management_command(Command::Initialize {
            id: "waste-collection-window".into(), founded: true, levels: vec![1; 144],
            locks: vec![false; 144], view_only: true,
        }).unwrap();
        population.management.as_mut().unwrap().utilities.waste.stored[0] = 30;
        let uncollected = population.settle_day();
        assert_eq!(uncollected[0], 30);
        assert_eq!(population.management.as_ref().unwrap().utilities.waste.stored[0], 32);
        population.update_wellbeing(&uncollected);
        assert_eq!(population.management.as_ref().unwrap().services.fields[0].pollution, 7);
    }

    #[test]
    fn households_keep_their_rent_reserve_before_consumer_purchases() {
        let mut kinds = [-1; 144];
        kinds[0] = 0;
        kinds[8] = 1;
        let mut population = Population::new(2, 1842, 12, &kinds);
        population.management_command(Command::Initialize {
            id: "household-rent-reserve".into(), founded: true, levels: vec![1; 144],
            locks: vec![false; 144], view_only: true,
        }).unwrap();
        let city = population.management.as_mut().unwrap();
        city.services.fields[0].rent = 20;
        city.treasury -= 80;
        population.balance.fill(40);
        city.logistics.businesses.get_mut(&8).unwrap().goods = 10;
        let total = population.total_funds();
        population.settle_day();
        let city = population.management.as_ref().unwrap();
        assert_eq!(city.logistics.goods_sold, 0);
        assert_eq!(population.balance.iter().sum::<i64>(), 60);
        assert_eq!(population.total_funds(), total);
    }

    #[test]
    fn staffed_commercial_services_use_actual_household_payments_without_goods() {
        let mut kinds = [-1; 144];
        kinds[0] = 0;
        kinds[8] = 1;
        let mut population = Population::new(2, 1842, 12, &kinds);
        population.management_command(Command::Initialize {
            id: "commercial-services".into(), founded: true, levels: vec![1; 144],
            locks: vec![false; 144], view_only: true,
        }).unwrap();
        let city = population.management.as_mut().unwrap();
        city.treasury -= 200;
        population.balance.fill(100);
        population.attendance[0] = 1800;
        city.logistics.businesses.get_mut(&8).unwrap().goods = 0;
        city.logistics.external_goods = 0;
        let total = population.total_funds();
        population.settle_day();
        let city = population.management.as_ref().unwrap();
        assert_eq!(city.logistics.goods_sold, 0);
        assert_eq!(population.total_funds(), total);
        assert!(city.economy.ledger.iter().any(|entry| entry.from == "households/commercial services"
            && entry.to == "business/8" && entry.amount == 60));
    }

    #[test]
    fn discretionary_commercial_services_use_savings_above_housing_reserve() {
        let mut kinds = [-1; 144];
        kinds[0] = 0;
        kinds[8] = 1;
        let mut population = Population::new(2, 1842, 12, &kinds);
        population.management_command(Command::Initialize {
            id: "commercial-discretionary".into(), founded: true, levels: vec![1; 144],
            locks: vec![false; 144], view_only: true,
        }).unwrap();
        let city = population.management.as_mut().unwrap();
        city.treasury -= 20_000;
        population.balance.fill(10_000);
        population.attendance[0] = 1800;
        city.logistics.businesses.get_mut(&8).unwrap().goods = 0;
        city.logistics.external_goods = 0;
        let total = population.total_funds();
        population.settle_day();
        let city = population.management.as_ref().unwrap();
        assert_eq!(city.logistics.goods_sold, 0);
        assert_eq!(population.total_funds(), total);
        assert!(city.economy.ledger.iter().any(|entry| entry.from == "households/commercial services"
            && entry.to == "business/8" && entry.amount == 225));
    }

    #[test]
    fn ordinary_commercial_demand_precedes_discretionary_purchases() {
        let mut kinds = [-1; 144];
        kinds[0] = 0;
        kinds[8] = 1;
        let mut population = Population::new(4, 1842, 12, &kinds);
        population.management_command(Command::Initialize {
            id: "commercial-priority".into(), founded: true, levels: vec![1; 144],
            locks: vec![false; 144], view_only: true,
        }).unwrap();
        let city = population.management.as_mut().unwrap();
        assert_eq!(city.households.len(), 2);
        let wealthy = city.households[0].members.clone();
        let ordinary = city.households[1].members.clone();
        city.services.fields[0].rent = 20;
        for &id in &wealthy { population.balance[id] = 10_000; }
        for &id in &ordinary { population.balance[id] = 100; }
        city.treasury -= 20_200;
        population.attendance[wealthy[0]] = 960;
        city.logistics.businesses.get_mut(&8).unwrap().goods = 0;
        city.logistics.external_goods = 0;
        let total = population.total_funds();
        population.settle_day();
        let city = population.management.as_ref().unwrap();
        assert_eq!(ordinary.iter().map(|&id| population.balance[id]).sum::<i64>(), 120);
        assert!(city.economy.ledger.iter().any(|entry| entry.from == "households/commercial services"
            && entry.to == "business/8" && entry.amount == 120));
        assert_eq!(population.total_funds(), total);
    }

    #[test]
    fn household_members_purchase_only_real_stock_and_conserve_cash() {
        let mut kinds = [-1; 144];
        kinds[0] = 0;
        kinds[8] = 1;
        let mut population = Population::new(2, 1842, 12, &kinds);
        population.management_command(Command::Initialize {
            id: "consumer-demand".into(), founded: true, levels: vec![1; 144],
            locks: vec![false; 144], view_only: true,
        }).unwrap();
        let city = population.management.as_mut().unwrap();
        city.treasury -= 200;
        population.balance.fill(100);
        city.logistics.businesses.get_mut(&8).unwrap().goods = 10;
        let total = population.total_funds();
        population.settle_day();
        let city = population.management.as_ref().unwrap();
        assert_eq!(city.logistics.goods_sold, 2);
        assert_eq!(city.logistics.businesses[&8].goods, 8);
        assert_eq!(population.total_funds(), total);
    }

    #[test]
    fn an_unaffordable_household_can_depart_without_reusing_person_ids() {
        let mut kinds = vec![-1; 144];
        kinds[0] = 0;
        kinds[1] = 1;
        let mut population = Population::new(2, 1842, 12, &kinds);
        population
            .management_command(Command::Initialize {
                id: "departures".into(),
                founded: true,
                levels: vec![1; 144],
                locks: vec![false; 144],
                view_only: false,
            })
            .unwrap();
        let city = population.management.as_mut().unwrap();
        city.economy.employers = 0;
        for firm in city.logistics.businesses.values_mut() {
            firm.balance = 0;
        }
        city.economy.initial_total -= 2_000_000;
        for household in &mut city.households {
            household.unpaid_days = 3;
        }
        population.at.clone_from(&population.home);
        population.depart_households();
        assert_eq!(population.active_count, 0);
        assert_eq!(population.plots.len(), 2);
        assert!(population
            .management
            .as_ref()
            .unwrap()
            .households
            .iter()
            .all(|h| !h.active));
        assert!(population.matches(12, 0));
        let report = population.step([44., 44., 300., 300.]);
        assert_eq!(report[1], 0.);
        assert_eq!(report[6], 0.);
    }
    #[test]
    fn household_expenses_and_estates_use_actual_member_balances() {
        let mut kinds = vec![-1; 144];
        kinds[0] = 0;
        kinds[1] = 1;
        let mut population = Population::new(2, 1842, 12, &kinds);
        population.management_command(Command::Initialize {
            id: "cohort".into(), founded: true, levels: vec![1; 144], locks: vec![false; 144], view_only: false,
        }).unwrap();
        population.balance = vec![20, 100];
        assert_eq!(household_payment(&mut population.balance, &[0, 1], 35), 35);
        assert_eq!(population.balance, vec![0, 85]);
        let conserved = population.total_funds();
        population.at.clone_from(&population.home);
        population.people[0].age = 96;
        population.retire_old_cohorts();
        assert_eq!(population.active_count, 1);
        assert_eq!(population.balance, vec![0, 85]);
        assert_eq!(population.total_funds(), conserved);
        population.people[1].age = 96;
        population.retire_old_cohorts();
        assert_eq!(population.active_count, 0);
        assert_eq!(population.total_funds(), conserved);
        assert_eq!(population.plots.len(), 2);
        assert!(population.matches(12, 0));
    }
    #[test]
    fn residents_can_accept_funded_vacancies_when_existing_payroll_is_short() {
        let mut kinds = [-1; 144];
        kinds[0] = 0;
        kinds[8] = 1;
        kinds[120] = 1;
        let mut population = Population::new(2, 1842, 12, &kinds);
        population.management_command(Command::Initialize {
            id: "payroll-reassignment".into(), founded: true, levels: vec![1; 144],
            locks: vec![false; 144], view_only: true,
        }).unwrap();
        population.tick = 3600;
        population.people[0].age = 30;
        population.people[1].age = 10;
        population.at[0] = population.home[0];
        population.work[0] = population.node_for(8);
        population.plots[0][1] = 8;
        population.employed[0] = true;
        population.employed[1] = false;
        let city = population.management.as_mut().unwrap();
        city.logistics.businesses.get_mut(&8).unwrap().balance = 120;
        city.logistics.businesses.get_mut(&120).unwrap().balance = 1200;
        population.match_jobs();
        assert_eq!(population.plots[0][1], 8);
        population.management.as_mut().unwrap().logistics.businesses.get_mut(&8).unwrap().balance = 0;
        let total = population.total_funds();
        population.match_jobs();
        assert_eq!(population.plots[0][1], 120);
        assert!(population.employed[0]);
        assert_eq!(population.total_funds(), total);
    }

    #[test]
    fn retired_household_history_is_bounded_and_active_ids_survive() {
        use crate::management::Household;
        let mut kinds = [-1; 144];
        kinds[0] = 0;
        kinds[8] = 1;
        let mut population = Population::new(2, 1842, 12, &kinds);
        population.management_command(Command::Initialize {
            id: "retired-household-history".into(), founded: true, levels: vec![1; 144],
            locks: vec![false; 144], view_only: true,
        }).unwrap();
        let city = population.management.as_mut().unwrap();
        let original = city.households[0].members.clone();
        for id in 1..=9000 {
            city.households.push(Household {
                id, home: 0, members: vec![], active: false, unpaid_days: 3,
            });
        }
        city.record_day(3600 * 30, 2, 1, 70);
        assert_eq!(city.households.len(), 4097);
        assert_eq!(city.households[0].id, 0);
        assert_eq!(city.households[0].members, original);
        assert_eq!(city.households.last().unwrap().id, 9000);
        let total = population.total_funds();
        population.migrate(100000);
        let city = population.management.as_ref().unwrap();
        assert!(city.households.last().unwrap().id > 9000);
        assert_eq!(population.total_funds(), total);
        assert_eq!(city.households[0].members, original);
    }

    #[test]
    fn long_running_city_can_replace_retired_residents_at_the_slot_limit() {
        use crate::logistics::FREIGHT_BASE;
        let mut kinds = [-1; 144];
        kinds[0] = 0;
        kinds[1] = 0;
        kinds[8] = 1;
        kinds[9] = 1;
        let mut population = Population::new(FREIGHT_BASE, 1842, 12, &kinds);
        population.management_command(Command::Initialize {
            id: "retired-slots".into(), founded: true, levels: vec![1; 144],
            locks: vec![false; 144], view_only: true,
        }).unwrap();
        let city = population.management.as_mut().unwrap();
        let original = city.households[0].members.clone();
        let protected = city.households[1].members[0];
        city.specializations.civic.household_loans.insert(format!("8/{protected}"), 10);
        for household in city.households.iter_mut().skip(1) { household.active = false; }
        for id in 0..population.plots.len() {
            population.active[id] = original.contains(&id);
            if !population.active[id] {
                population.employed[id] = false;
                population.at[id] = population.home[id];
                population.balance[id] = 0;
            }
        }
        population.active_count = original.len();
        population.migrate(FREIGHT_BASE);
        assert!(population.active_count > original.len());
        assert_eq!(population.plots.len(), FREIGHT_BASE);
        assert!(!population.active[protected], "A departed debtor's slot remains reserved");
        assert!(original.iter().all(|&id| population.active[id]));
        let city = population.management.as_ref().unwrap();
        let live: std::collections::BTreeSet<_> = city.households.iter().filter(|household| household.active)
            .flat_map(|household| household.members.iter().copied()).collect();
        assert_eq!(live.len(), population.active_count);
        assert!(city.households.iter().filter(|household| !household.active)
            .all(|household| household.members.iter().all(|id| !live.contains(id))));
    }

    #[test]
    fn retired_freight_slots_compact_without_losing_a_live_delivery() {
        use crate::logistics::{CargoState, Commodity, Shipment, FREIGHT_BASE};
        let mut population = Population::new(0, 1842, 12, &[-1; 144]);
        population.management_command(Command::Initialize {
            id: "freight-slots".into(), founded: true, levels: vec![1; 144], locks: vec![false; 144], view_only: false,
        }).unwrap();
        let previous_vehicle = FREIGHT_BASE + 3 * 100_000;
        let destination = population.node_for(4) as usize;
        let city = population.management.as_mut().unwrap();
        city.utilities.waste.facilities.insert(4, crate::utilities::WasteFacility {
            site: 4, capacity: 80, stock: 0, processed: 0,
        });
        city.utilities.waste.generated = 64;
        city.logistics.shipments.push(Shipment {
            id: previous_vehicle, commodity: Commodity::Waste, quantity: 64, seller: None, buyer: None,
            project: None, waste_site: Some(4), origin: 0, destination,
            state: CargoState::InTransit, payment: 0, created: 0, departed: Some(0), delivered: None,
        });
        city.logistics.active_shipments.insert(0);
        population.trips.resize_with(previous_vehicle + 1, Trip::default);
        population.trips[previous_vehicle].goal = destination;
        assert!(population.traffic.depart(previous_vehicle, 0, &mut population.trips[previous_vehicle]));
        assert!(population.migrate_freight_slots(true));
        assert_eq!(population.trips.len(), FREIGHT_BASE + 1);
        for _ in 0..180 { population.step([44., 44., 300., 300.]); }
        let city = population.management.as_ref().unwrap();
        assert_eq!(city.logistics.shipments[0].id, previous_vehicle);
        assert_eq!(city.logistics.shipments[0].state, CargoState::Delivered);
        assert_eq!(city.utilities.waste.collected, 64);
    }
    #[test]
    fn two_shuttles_transfer_real_passengers_without_losing_ids() {
        let mut kinds = vec![-1; 144];
        kinds[0] = 0;
        kinds[8] = 1;
        let mut population = Population::new(2, 1842, 12, &kinds);
        population
            .management_command(Command::Initialize {
                id: "transfers".into(),
                founded: true,
                levels: vec![1; 144],
                locks: vec![false; 144],
                view_only: false,
            })
            .unwrap();
        let city = population.management.as_mut().unwrap();
        city.buses.open([0, 2], 80, 24, 0);
        city.buses.open([2, 4], 80, 24, 0);
        for _ in 0..7200 {
            population.step([44., 44., 500., 500.]);
        }
        let city = population.management.as_ref().unwrap();
        assert!(city.buses.transfers > 0);
        assert!(city.buses.routes.iter().all(|r| r.completed > 0));
        assert!(population.active_count >= 2);
        assert!(population.active[0] && population.active[1]);
        assert!(city
            .buses
            .routes
            .iter()
            .all(|r| r.boarded - r.completed == r.onboard.len() as u64));
    }

    #[test]
    fn shorter_actual_commutes_improve_resident_satisfaction() {
        let scenario = |work: usize| {
            let mut kinds = vec![-1; 144];
            kinds[0] = 0;
            kinds[work] = 1;
            let mut population = Population::new(12, 1842, 12, &kinds);
            population
                .management_command(Command::Initialize {
                    id: "commutes".into(),
                    founded: true,
                    levels: vec![1; 144],
                    locks: vec![false; 144],
                    view_only: false,
                })
                .unwrap();
            for _ in 0..7200 {
                population.step([44., 44., 500., 500.]);
            }
            let satisfaction: u32 = population
                .people
                .iter()
                .map(|p| u32::from(p.satisfaction))
                .sum();
            (satisfaction, population.travel_ticks.iter().sum::<u64>())
        };
        let short = scenario(1);
        let long = scenario(143);
        assert!(short.1 < long.1);
        assert!(short.0 > long.0);
    }

    #[test]
    fn recent_journeys_respond_to_real_improvements_without_losing_lifetime_totals() {
        let (mut completed, mut total, mut recent) = (0, 0, 0);
        for _ in 0..1000 { record_journey(&mut completed, &mut total, &mut recent, 180); }
        assert_eq!(recent / 16, 180);
        for _ in 0..40 { record_journey(&mut completed, &mut total, &mut recent, 30); }
        assert!(recent / 16 < 32);
        assert_eq!(completed, 1040);
        assert_eq!(total, 181200);
    }

    #[test]
    fn headless_ticks_preserve_the_complete_simulation_and_final_render_sample() {
        let create = || {
            let mut kinds = vec![-1; 144];
            kinds[0] = 0;
            kinds[16] = 1;
            let mut population = Population::new(12, 1842, 12, &kinds);
            population.management_command(Command::Initialize {
                id: "headless-parity".into(), founded: true, levels: vec![1; 144], locks: vec![false; 144], view_only: false,
            }).unwrap();
            population
        };
        let mut rendered = create();
        let mut headless = create();
        let view = [44.,44.,200.,150.];
        for tick in 0..7200 {
            rendered.step(view);
            headless.step_with_habitat_sampled(view,100_000,true,tick==7199);
        }
        assert_eq!(headless.recent_travel, rendered.recent_travel);
        assert_eq!(bincode::serialize(&headless).unwrap(), bincode::serialize(&rendered).unwrap());
    }
}
