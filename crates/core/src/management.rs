//! Geographic development commands and deterministic parcel assessment.
use crate::roads::Network;
use serde::{Deserialize, Serialize};
use std::cell::Cell;
use std::collections::BTreeSet;

// The gameplay preference applies to the entire running simulation instance.
// It is supplied by the client when a world is opened or restored.
thread_local! {
    static BUILDING_DAMAGE_ENABLED: Cell<bool> = const { Cell::new(true) };
    static PROFILE_RULES: Cell<ProfileRules> = const { Cell::new(ProfileRules {
        frequency: 1,
        severity: 1,
        support: 1,
        wear: 1,
        disasters: true,
        incidents: true,
        weather: false,
        event_groups: 0,
    }) };
}

#[derive(Clone, Copy)]
pub struct ProfileRules {
    pub frequency: u8,
    pub severity: u8,
    pub support: u8,
    pub wear: u8,
    pub disasters: bool,
    pub incidents: bool,
    pub weather: bool,
    // Remaining event family switches from the saved profile, in catalog order.
    pub event_groups: u8,
}
pub fn profile_rules() -> ProfileRules {
    PROFILE_RULES.get()
}
pub fn set_profile_rules(rules: ProfileRules) {
    PROFILE_RULES.set(rules);
}
impl ProfileRules {
    pub fn health_events(self) -> bool { self.event_groups & 1 != 0 }
    pub fn culture_events(self) -> bool { self.event_groups & 2 != 0 }
    pub fn governance_events(self) -> bool { self.event_groups & 4 != 0 }
    pub fn economy_events(self) -> bool { self.event_groups & 8 != 0 }
    pub fn planetary_events(self) -> bool { self.event_groups & 16 != 0 }
    pub fn damage(self, base: u8) -> u8 {
        match self.severity {
            0 => base / 2,
            2 => base.saturating_add(base / 2),
            _ => base,
        }
    }
    pub fn grant(self, base: u64) -> u64 {
        match self.support {
            0 => base / 2,
            2 => base + base / 2,
            _ => base,
        }
    }
}

pub fn building_damage_enabled() -> bool {
    BUILDING_DAMAGE_ENABLED.get()
}

pub fn set_building_damage_enabled(enabled: bool) {
    BUILDING_DAMAGE_ENABLED.set(enabled);
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Area {
    pub id: String,
    pub name: String,
    pub polygon: Vec<[f64; 2]>,
}
impl Area {
    pub fn lots(&self, size: usize) -> Result<Vec<usize>, String> {
        let bound = size as f64 * 50.;
        if self.id.is_empty()
            || self.id.len() > 128
            || self.name.is_empty()
            || self.name.len() > 400
            || !(3..=128).contains(&self.polygon.len())
            || self
                .polygon
                .iter()
                .flatten()
                .any(|&p| !p.is_finite() || p.abs() > bound)
        {
            return Err("Invalid planning boundary".into());
        }
        let cross = |a: [f64; 2], b: [f64; 2], c: [f64; 2]| {
            (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        };
        let mut signed_area = 0.;
        for (i, &a) in self.polygon.iter().enumerate() {
            let b = self.polygon[(i + 1) % self.polygon.len()];
            if self.polygon[i + 1..].contains(&a) {
                return Err("Boundary contains duplicate vertices".into());
            }
            signed_area += a[0] * b[1] - a[1] * b[0];
            for j in i + 2..self.polygon.len() {
                if i == 0 && j == self.polygon.len() - 1 {
                    continue;
                }
                let c = self.polygon[j];
                let d = self.polygon[(j + 1) % self.polygon.len()];
                if cross(a, b, c) * cross(a, b, d) < 0. && cross(c, d, a) * cross(c, d, b) < 0. {
                    return Err("Planning boundary crosses itself".into());
                }
            }
        }
        if signed_area.abs() < 1. {
            return Err("Empty planning boundary".into());
        }
        let mut lots = vec![];
        for id in 0..size * size {
            let x = (id % size) as f64 - size as f64 / 2. + 1.5;
            let z = (id / size) as f64 - size as f64 / 2. + 1.5;
            if self.contains(x * 50., z * 50.) {
                lots.push(id);
            }
        }
        if lots.is_empty() {
            return Err("Boundary contains no buildable grid cells".into());
        }
        Ok(lots)
    }
    pub(crate) fn contains(&self, x: f64, z: f64) -> bool {
        let mut inside = false;
        let mut previous = *self.polygon.last().unwrap();
        for &[a, b] in &self.polygon {
            let [c, d] = previous;
            if (b > z) != (d > z) && x < (c - a) * (z - b) / (d - b) + a {
                inside = !inside;
            }
            previous = [a, b];
        }
        inside
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Site {
    pub kind: i8,
    pub levels: u8,
    pub locked: bool,
    pub building: Option<String>,
    pub owner: Option<usize>,
    pub condition: u8,
    pub service_jobs: u32,
}
impl Site {
    pub fn housing(&self) -> u32 {
        match self.kind {
            0 => 6 * self.levels as u32,
            5 => 8 * self.levels as u32,
            19 | 25 => 60,
            _ => 0,
        }
    }
    pub fn jobs(&self) -> u32 {
        if self.service_jobs > 0 {
            return self.service_jobs;
        }
        match self.kind {
            1 => 8 * self.levels as u32,
            3 | 10 => 24,
            13 | 17 | 20..=24 => 40,
            2 | 4 | 7 | 8 => 12,
            _ => 0,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Family {
    Residential,
    Employment,
    Transport,
    Industry,
    Logistics,
    Utility,
    Repair,
    Waste,
    Transit,
    Service,
    Grade,
    Recovery,
    Corridor,
    Research,
    Spaceport,
    Launch,
    LifeSupport,
    Streetscape,
}

fn default_bus_capacity() -> usize {
    24
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Directive {
    pub area: Area,
    pub family: Family,
    pub target: u32,
    #[serde(default)]
    pub starter_jobs: u32,
    #[serde(default)]
    pub private_growth: bool,
    #[serde(default)]
    pub utility: Option<crate::utilities::Utility>,
    #[serde(default)]
    pub service: Option<crate::services::ServiceKind>,
    #[serde(default = "default_bus_capacity")]
    pub bus_capacity: usize,
    pub levels: u8,
    pub budget: u64,
    pub priority: u8,
    pub reserve_service: bool,
    pub zone: Vec<usize>,
    pub roads: Vec<usize>,
    pub road_mode: u8,
}

impl Directive {
    /// Free placement uses one built-in citywide area and explicit plots.
    /// Encoding it in the existing area keeps versioned binary saves compatible.
    pub fn direct_placement(&self) -> bool {
        (self.area.id == "free-placement" || self.area.id.starts_with("free-placement/design/"))
            && !self.zone.is_empty()
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Work {
    Access,
    Utilities,
    Housing,
    Employment,
    Transport,
    Workshop,
    Warehouse,
    Power,
    Water,
    Repair,
    Waste,
    Bus,
    School,
    Clinic,
    Fire,
    Police,
    Park,
    Grade,
    Recovery,
    Corridor,
    Research,
    Spaceport,
    Launch,
    LifeSupport,
    UrbanAccess,
    UrbanUpgrade,
    Demolition,
    Maintenance,
    Streetscape,
}
impl Work {
    pub fn service(self) -> Option<crate::services::ServiceKind> {
        use crate::services::ServiceKind;
        match self {
            Self::School => Some(ServiceKind::School),
            Self::Clinic => Some(ServiceKind::Clinic),
            Self::Fire => Some(ServiceKind::Fire),
            Self::Police => Some(ServiceKind::Police),
            Self::Park => Some(ServiceKind::Park),
            Self::Maintenance => Some(ServiceKind::Maintenance),
            _ => None,
        }
    }
    pub fn building(self) -> bool {
        matches!(
            self,
            Self::Housing
                | Self::Employment
                | Self::Workshop
                | Self::Warehouse
                | Self::Waste
                | Self::Research
                | Self::Spaceport
                | Self::LifeSupport
        ) || self.service().is_some()
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Queued,
    Building,
    Complete,
    Blocked,
    Cancelled,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Project {
    pub id: u64,
    pub work: Work,
    pub site: Option<usize>,
    pub roads: Vec<usize>,
    pub road_mode: u8,
    pub kind: Option<i8>,
    pub levels: u8,
    pub capacity: u32,
    pub cost: u64,
    pub duration: u32,
    pub dependencies: Vec<u64>,
    pub status: Status,
    pub start: Option<u32>,
    pub finish: Option<u32>,
    pub reason: Option<String>,
    pub material_delivered: u64,
    pub material_paid: u64,
    pub private_payer: Option<usize>,
    pub power_capacity: u32,
    pub water_capacity: u32,
    pub bus_stops: Option<[usize; 2]>,
    pub bus_capacity: usize,
    pub corridor: Option<crate::terrain::Corridor>,
}
impl Project {
    pub(crate) fn material_needed(&self) -> u64 {
        self.cost.div_ceil(100).saturating_sub(self.material_delivered)
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Proposal {
    pub revision: u64,
    pub tick: u32,
    pub directive: Directive,
    pub projects: Vec<Project>,
    pub cost: u64,
    pub capacity: u32,
    pub reserve: Option<usize>,
    pub blockers: Vec<String>,
    pub notes: Vec<String>,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ApprovedPlan {
    pub id: u64,
    pub directive: Directive,
    pub projects: Vec<Project>,
    pub cost: u64,
    pub capacity: u32,
    pub approved_tick: u32,
    pub baseline: Metrics,
    pub reserve: Option<usize>,
}
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Metrics {
    pub housing: u32,
    pub occupied: u32,
    pub residents: u32,
    pub jobs: u32,
    pub filled_jobs: u32,
    pub trips: u64,
    pub travel_ticks: u64,
    pub accessible_jobs: u32,
    pub students: u32,
    pub school_capacity: u32,
    pub school_visits: u64,
    pub clinic_visits: u64,
    pub average_skill: u32,
    pub student_skill_tenths: u32,
    pub average_health: u32,
    pub satisfaction: u32,
    pub pollution: u32,
    pub noise: u32,
    pub land_value: u32,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Household {
    pub id: usize,
    pub home: usize,
    pub members: Vec<usize>,
    pub active: bool,
    pub unpaid_days: u32,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Transaction {
    pub id: u64,
    pub tick: u32,
    pub from: String,
    pub to: String,
    pub amount: u64,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Economy {
    pub employers: u64,
    pub landlords: u64,
    pub shops: u64,
    pub contractors: u64,
    pub departed: u64,
    pub materials: u64,
    pub construction_slots: usize,
    pub ledger: Vec<Transaction>,
    pub initial_total: i64,
    pub next_transaction: u64,
    #[serde(skip)]
    pub(crate) cash_feedback: crate::cash_feedback::CashFeedback,
}
impl Economy {
    fn pay_builder(&mut self, tick: u32, payer: &str, contractor: &str, cost: u64) {
        self.contractors += cost;
        self.post(tick, payer, contractor, cost);
    }
}

impl Economy {
    fn new(treasury: u64) -> Self {
        let employers = 2_000_000;
        Self {
            employers,
            landlords: 0,
            shops: 0,
            contractors: 0,
            departed: 0,
            materials: 4_000,
            construction_slots: 4,
            ledger: vec![],
            initial_total: (treasury + employers) as i64,
            next_transaction: 1,
            cash_feedback: Default::default(),
        }
    }
    pub fn post(&mut self, tick: u32, from: &str, to: &str, amount: u64) {
        if amount == 0 {
            return;
        }
        self.ledger.push(Transaction {
            id: self.next_transaction,
            tick,
            from: from.into(),
            to: to.into(),
            amount,
        });
        self.next_transaction += 1;
    }
}
#[derive(Debug, Serialize, Deserialize)]
pub struct City {
    pub id: String,
    pub name: String,
    pub founded: bool,
    pub greenfield: bool,
    pub treasury: u64,
    pub committed: u64,
    pub spent: u64,
    pub revision: u64,
    pub sites: Vec<Site>,
    pub areas: Vec<Area>,
    pub plans: Vec<ApprovedPlan>,
    pub serviced: BTreeSet<usize>,
    pub utility_available: bool,
    pub road_modes: Vec<u8>,
    pub households: Vec<Household>,
    pub economy: Economy,
    pub logistics: crate::logistics::Logistics,
    pub utilities: crate::utilities::Utilities,
    pub buses: crate::bus::BusSystem,
    pub services: crate::services::Services,
    pub strategy: crate::strategy::Strategy,
    pub terrain: Option<crate::terrain::Terrain>,
    #[serde(skip)]
    pub urban: crate::urban_geometry::UrbanState,
    #[serde(skip)]
    pub events: crate::events::Events,
    // Reattached from the authoritative campaign colony on snapshot load.
    #[serde(skip)]
    pub event_world: Option<crate::campaign::World>,
    #[serde(skip)]
    pub specializations: crate::specialized::Specializations,
    #[serde(skip)]
    pub territory: Option<crate::territory::Territory>,
    #[serde(skip)]
    pub territory_progress: crate::territory::Progress,
    pub(crate) next: u64,
}
// Connect a new local road sketch to the existing or approved surface
// network using reserved grid rights-of-way. Express and rail links are excluded.
fn connector(
    network: &Network,
    size: usize,
    origins: &[usize],
    destinations: &BTreeSet<usize>,
) -> Vec<usize> {
    use std::collections::VecDeque;
    if origins.is_empty() || destinations.is_empty() {
        return vec![];
    }
    let endpoints = |id: usize| {
        let link = &network.links[4 + 2 * id];
        [link.from, link.to]
    };
    let mut goals = vec![false; network.nodes.len()];
    for &id in destinations {
        for node in endpoints(id) {
            goals[node] = true;
        }
    }
    let mut previous = vec![None; network.nodes.len()];
    let mut queue = VecDeque::new();
    for &id in origins {
        for node in endpoints(id) {
            previous[node] = Some((node, usize::MAX));
            queue.push_back(node);
        }
    }
    let limit = 4 + 2 * crate::plan::segments(size);
    while let Some(node) = queue.pop_front() {
        if goals[node] {
            let mut current = node;
            let mut result = vec![];
            while let Some((from, edge)) = previous[current] {
                if edge == usize::MAX {
                    break;
                }
                if edge >= 4 {
                    result.push((edge - 4) / 2);
                }
                current = from;
            }
            return result;
        }
        for &edge in &network.nodes[node].outgoing {
            if edge >= limit {
                continue;
            }
            let to = network.links[edge].to;
            if previous[to].is_none() {
                previous[to] = Some((node, edge));
                queue.push_back(to);
            }
        }
    }
    vec![]
}

impl City {
    // Regional infrastructure uses stock on hand and uncommitted city funds.
    pub(crate) fn fund_infrastructure(&mut self, tick: u32, cost: u64, material: u64, contractor: &str) -> bool {
        if self.treasury.saturating_sub(self.committed) < cost || self.economy.materials < material {
            return false;
        }
        self.treasury -= cost;
        self.economy.materials -= material;
        self.logistics.material_consumed += material;
        if cost > 0 {
            self.economy.pay_builder(tick, "treasury", contractor, cost);
        }
        self.revision += 1;
        true
    }
}

impl City {
    pub fn restore_building_condition(&mut self) {
        let mut changed = false;
        for site in &mut self.sites {
            if site.kind >= 0 && site.condition < 100 {
                site.condition = 100;
                changed = true;
            }
        }
        if changed {
            self.revision += 1;
        }
        // Release repair orders that can still be cancelled normally. Work with
        // committed deliveries or construction continues through the scheduler.
        let repair_plans: Vec<_> = self
            .plans
            .iter()
            .filter(|plan| {
                plan.directive.family == Family::Repair
                    && plan.projects.iter().all(|project| {
                        matches!(project.status, Status::Queued | Status::Blocked)
                            && project.material_delivered == 0
                    })
            })
            .map(|plan| plan.id)
            .collect();
        for id in repair_plans {
            let _ = self.cancel(id);
        }
    }

    pub fn new(
        id: String,
        founded: bool,
        kinds: &[i8],
        levels: Vec<u8>,
        locks: Vec<bool>,
        roads: Vec<u8>,
    ) -> Result<Self, String> {
        if id.is_empty()
            || id.len() > 128
            || levels.len() != kinds.len()
            || locks.len() != kinds.len()
            || levels.iter().any(|&n| !(1..=7).contains(&n))
        {
            return Err("Invalid city layout".into());
        }
        let sites: Vec<_> = kinds
            .iter()
            .enumerate()
            .map(|(i, &kind)| Site {
                kind,
                levels: levels[i],
                locked: locks[i],
                building: (kind >= 0).then(|| format!("{id}/building/{i}")),
                owner: None,
                condition: 100,
                service_jobs: 0,
            })
            .collect();
        let utilities = crate::utilities::Utilities::new(kinds.len().isqrt(), &sites, founded);
        let strategy = crate::strategy::Strategy::new();
        let treasury = if founded { 2_000_000_000 } else { 0 };
        let mut economy = Economy::new(treasury);
        economy.initial_total += (strategy.bank + strategy.grant_fund) as i64;
        Ok(Self {
            name: if founded {
                "Neon Bay".into()
            } else {
                String::new()
            },
            sites,
            utilities,
            buses: crate::bus::BusSystem::default(),
            services: crate::services::Services::new(kinds.len().isqrt()),
            id,
            founded,
            greenfield: !founded,
            treasury,
            committed: 0,
            spent: 0,
            revision: 0,
            areas: vec![],
            plans: vec![],
            serviced: BTreeSet::new(),
            utility_available: founded,
            road_modes: roads,
            households: vec![],
            economy,
            strategy,
            terrain: None,
            urban: crate::urban_geometry::UrbanState::default(),
            events: crate::events::Events::default(),
            event_world: None,
            specializations: crate::specialized::Specializations::default(),
            territory: None,
            territory_progress: Default::default(),
            logistics: crate::logistics::Logistics::new(),
            next: 1,
        })
    }

    pub fn found(
        &mut self,
        name: String,
        budget: u64,
        area: Area,
        size: usize,
    ) -> Result<(), String> {
        if self.founded {
            return Err("Settlement already established".into());
        }
        if name.trim().is_empty() || name.len() > 100 || !(100_000..=10_000_000_000).contains(&budget) {
            return Err("Choose a settlement name and founding budget".into());
        }
        area.lots(size)?;
        self.name = name.trim().into();
        self.founded = true;
        self.treasury = budget;
        self.economy.initial_total += budget as i64;
        self.areas.push(area);
        self.revision += 1;
        Ok(())
    }

    pub fn survey_terrain(
        &mut self,
        size: usize,
        seed: u32,
        kind: crate::terrain::SurveyKind,
    ) -> Result<(), String> {
        if self.founded || self.sites.iter().any(|s| s.kind >= 0) || self.terrain.is_some() {
            return Err("Organic land survey is available on an undeveloped world".into());
        }
        self.terrain = Some(crate::terrain::Terrain::survey(size, seed, kind));
        self.urban.survey = kind;
        self.areas = crate::terrain::Terrain::districts(size);
        self.revision += 1;
        Ok(())
    }
    pub fn flood(&mut self, area: &Area, size: usize) -> Result<(), String> {
        if !profile_rules().disasters {
            return Err("Natural disasters are disabled for this profile".into());
        }
        if !self.founded {
            return Err("Establish a settlement first".into());
        }
        let sites = area.lots(size)?;
        let protected = self.flood_protection(size);
        let terrain = self
            .terrain
            .as_mut()
            .ok_or("Flood survey requires organic terrain")?;
        if !terrain.flooded.is_empty()
            || !terrain.closed.is_empty()
            || !self.urban.closed.is_empty()
        {
            return Err("Complete outstanding flood recovery before another event".into());
        }
        for id in sites {
            if terrain.cells[id].floodplain && !protected.contains(&id) {
                terrain.flooded.insert(id);
                if self.sites[id].kind >= 0 && building_damage_enabled() {
                    self.sites[id].condition = self.sites[id]
                        .condition
                        .saturating_sub(profile_rules().damage(40));
                }
            }
        }
        for (id, road) in terrain.roads.iter().enumerate() {
            let mid = road.points[1];
            if self.serviced.contains(&id)
                && road.floodplain
                && !road.bridge
                && area.contains(mid[0] as f64, mid[1] as f64)
            {
                terrain.closed.insert(id);
                for (damage, grid) in [
                    (&mut terrain.damaged_power, &mut self.utilities.power),
                    (&mut terrain.damaged_water, &mut self.utilities.water),
                ] {
                    if let Some(branch) = grid.conduits.get_mut(&id) {
                        if branch.open {
                            damage.insert(id);
                            branch.open = false;
                            branch.condition = 0;
                        }
                    }
                }
            }
        }
        for street in &self.urban.streets {
            if street.commissioned
                && crate::urban_design::street_flooded(street, terrain, size)
                && self.urban.closed.insert(street.id)
            {
                self.urban.revision += 1;
                for (damage, grid) in [
                    (&mut terrain.damaged_power, &mut self.utilities.power),
                    (&mut terrain.damaged_water, &mut self.utilities.water),
                ] {
                    if let Some(branch) = grid.conduits.get_mut(&street.id) {
                        if branch.open {
                            damage.insert(street.id);
                            branch.open = false;
                            branch.condition = 0;
                        }
                    }
                }
            }
        }
        if terrain.closed.is_empty() && terrain.flooded.is_empty() && self.urban.closed.is_empty() {
            return Err("Select a low-lying waterfront area".into());
        }
        terrain.event += 1;
        terrain.water_level = 8;
        self.solve_utilities(size, false);
        self.revision += 1;
        Ok(())
    }
    pub(crate) fn reserved(&self, id: usize) -> bool {
        self.reserved_for(id, None)
    }
    pub(crate) fn reserved_for(&self, id: usize, except: Option<u64>) -> bool {
        if self.urban.reserved_excluding(id, except) {
            return true;
        }
        if self.plans.iter().flat_map(|p| &p.projects).any(|p| {
            p.status != Status::Cancelled
                && p.corridor
                    .as_ref()
                    .is_some_and(|c| c.reserved.contains(&id))
        }) {
            return true;
        }
        self.plans.iter().any(|plan| {
            plan.projects.iter().any(|p| {
                p.site == Some(id) && !matches!(p.status, Status::Cancelled | Status::Complete)
            })
        })
    }

    pub fn assess(&self, directive: Directive, size: usize, tick: u32) -> Result<Proposal, String> {
        self.assess_for(directive, size, tick, None)
    }
    pub(crate) fn assess_for(
        &self,
        directive: Directive,
        size: usize,
        tick: u32,
        master: Option<u64>,
    ) -> Result<Proposal, String> {
        if !self.founded {
            return Err("Establish a settlement first".into());
        }
        if directive.family == Family::Streetscape {
            return self.assess_streetscape(directive, size, tick);
        }
        if !(1..=100_000).contains(&directive.target)
            || directive.starter_jobs > 100_000
            || !(1..=self.strategy.max_levels()).contains(&directive.levels)
            || !(1..=5).contains(&directive.priority)
            || directive.budget == 0
            || directive.road_mode > 5
        {
            return Err("Invalid directive targets".into());
        }
        if matches!(directive.family, Family::Research | Family::Spaceport)
            && self.strategy.stage == crate::strategy::Stage::Settlement
        {
            return Err(
                "Reach Town progression before planning advanced research or a launch pad".into(),
            );
        }
        let architecture = crate::architecture::design_id(&directive, self.strategy.stage, size)?;
        if directive.direct_placement()
            && ((!matches!(
                directive.family,
                Family::Residential
                    | Family::Employment
                    | Family::Industry
                    | Family::Logistics
                    | Family::Service
                    | Family::Waste
                    | Family::Research
                    | Family::Spaceport
                    | Family::LifeSupport
            ) && !(architecture.is_some() && directive.family == Family::Utility))
                || directive.zone.is_empty()
                || !directive.roads.is_empty()
                || directive.starter_jobs != 0
                || directive.reserve_service
                || directive.private_growth)
        {
            return Err("Direct placement requires the exact vacant building plots".into());
        }
        let area = directive.area.lots(size)?;
        if !directive.direct_placement() {
            // The shared Auto survey explicitly identifies a deficient local
            // junction. Manual corridor plans retain their selected extent.
            if directive.family == Family::Utility && directive.priority == 5 && directive.roads.is_empty()
                && directive.area.id.starts_with("auto-utility-") {
                if let Some(proposal) = self.assess_utility_reinforcement(&directive, &area, size, tick) {
                    return Ok(proposal);
                }
            }
            if let Some(proposal) = crate::urban_design::utility_proposal(self, &directive, tick) {
                return Ok(proposal);
            }
        }
        let valid_zone = directive.zone.iter().all(|id| area.contains(id));
        if !valid_zone {
            return Err("A drafted zone extends outside the area".into());
        }
        let vacant: Vec<_> = area
            .iter()
            .copied()
            .filter(|&id| {
                let site = &self.sites[id];
                !site.locked
                    && site.kind < 0
                    && !self.reserved_for(id, master)
                    && self.terrain.as_ref().is_none_or(|t| t.buildable(id))
            })
            .collect();
        let mut candidates: Vec<_> = vacant
            .iter()
            .copied()
            .filter(|id| directive.zone.is_empty() || directive.zone.contains(id))
            .collect();
        let reserve = if directive.reserve_service
            && !matches!(
                directive.family,
                Family::Grade | Family::Recovery | Family::Corridor
            ) {
            candidates.pop()
        } else {
            None
        };
        let mut proposal = Proposal {
            revision: self.revision,
            tick,
            directive: directive.clone(),
            projects: vec![],
            cost: 0,
            capacity: 0,
            reserve,
            blockers: vec![],
            notes: vec![],
        };
        let excluded = if directive.zone.is_empty() {
            area.len() - vacant.len()
        } else {
            directive
                .zone
                .iter()
                .filter(|id| !vacant.contains(id))
                .count()
        };
        if excluded > 0 {
            if directive.direct_placement() {
                proposal
                    .blockers
                    .push("Placement includes occupied, reserved or protected parcels".into());
            }
            proposal.notes.push(format!(
                "{excluded} occupied, reserved or protected parcels excluded"
            ));
        }
        let mut bus_spec = None;
        let mut corridor_spec = None;
        let mut next = self.next;
        let mut add =
            |work, site, roads, road_mode, kind, levels, capacity, cost, duration, dependencies| {
                let id = next;
                next += 1;
                proposal.projects.push(Project {
                    id,
                    work,
                    site,
                    roads,
                    road_mode,
                    kind,
                    levels,
                    capacity,
                    cost,
                    duration,
                    dependencies,
                    status: Status::Queued,
                    start: None,
                    finish: None,
                    reason: None,
                    material_delivered: 0,
                    material_paid: 0,
                    private_payer: None,
                    bus_stops: None,
                    corridor: None,
                    bus_capacity: directive.bus_capacity.clamp(8, 60),
                    power_capacity: if matches!(work, Work::Utilities | Work::Power) {
                        capacity
                    } else {
                        0
                    },
                    water_capacity: if work == Work::Utilities {
                        capacity.div_ceil(2)
                    } else if work == Work::Water {
                        capacity
                    } else {
                        0
                    },
                });
                id
            };
        let mut base_network = Network::new(size);
        if let Some(terrain) = &self.terrain {
            terrain.filter(&mut base_network, size, None);
        }
        let segment_count = crate::plan::segments(size);
        let mut roads = directive.roads.clone();
        if roads.iter().any(|&id| id >= segment_count) {
            return Err("A road draft references an unknown grid segment".into());
        }
        roads.sort_unstable();
        roads.dedup();
        if roads.is_empty() && !directive.direct_placement() {
            // Pick actual alignments whose midpoints intersect the area.
            for id in 0..segment_count {
                let link = &base_network.links[4 + 2 * id];
                let a = base_network.nodes[link.from].pos;
                let b = base_network.nodes[link.to].pos;
                if directive
                    .area
                    .contains((a.0 + b.0) as f64 / 2., (a.1 + b.1) as f64 / 2.)
                {
                    roads.push(id);
                }
            }
        } else if roads.iter().any(|&id| {
            let link = &base_network.links[4 + 2 * id];
            let a = base_network.nodes[link.from].pos;
            let b = base_network.nodes[link.to].pos;
            !directive
                .area
                .contains((a.0 + b.0) as f64 / 2., (a.1 + b.1) as f64 / 2.)
        }) {
            return Err("Road draft extends outside the selected area".into());
        }

        if let Some(terrain) = &self.terrain {
            let rejected = roads
                .iter()
                .filter(|&&id| !terrain.roads[id].allowed)
                .count();
            if rejected > 0 && !directive.roads.is_empty() {
                proposal
                    .blockers
                    .push("Water crossing requires a surveyed bridge alignment".into());
            }
            roads.retain(|&id| terrain.roads[id].allowed && !terrain.closed.contains(&id));
            if roads.iter().any(|&id| terrain.roads[id].bridge) {
                proposal
                    .notes
                    .push("Surveyed bridge deck provides 12 m clearance".into());
            }
        }
        if !self.urban.streets.is_empty() || !self.urban.future.is_empty() {
            let before = roads.len();
            roads.retain(|&id| {
                self.serviced.contains(&id)
                    || crate::urban_design::legacy_alignment_clear(
                        self,
                        size,
                        id,
                        &base_network,
                        master,
                    )
            });
            if before != roads.len() {
                if !directive.roads.is_empty() {
                    proposal.blockers.push(
                        "A grid alignment intersects a generated street or reserved development"
                            .into(),
                    );
                } else {
                    proposal.notes.push(format!(
                        "{} conflicting grid alignments excluded",
                        before - roads.len()
                    ));
                }
            }
        }
        let mut existing_roads = self.serviced.clone();
        for plan in &self.plans {
            for project in &plan.projects {
                if matches!(project.work, Work::Access | Work::Transport)
                    && project.status != Status::Cancelled
                {
                    existing_roads.extend(&project.roads);
                }
            }
        }
        if self.greenfield && !directive.direct_placement() {
            let connection = connector(&base_network, size, &roads, &existing_roads);
            if connection.iter().any(|&id| {
                !crate::urban_design::legacy_alignment_clear(self, size, id, &base_network, master)
            }) {
                proposal
                    .blockers
                    .push("A new connecting street conflicts with existing urban geometry".into());
            }
            if !connection.is_empty() {
                proposal.notes.push(format!(
                    "{} connecting road segment(s) join the existing district network",
                    connection.len()
                ));
                roads.extend(connection);
                roads.sort_unstable();
                roads.dedup();
            }
        }

        let mut deps = vec![];
        let mut modes = self.road_modes.clone();
        for &road in &roads {
            modes[road] = directive.road_mode;
        }
        let mut proposed_network = Network::new(size);
        let network_valid = proposed_network.apply_plan(&modes);
        if self.greenfield && network_valid && !directive.direct_placement() {
            existing_roads.extend(&roads);
            if let Some(terrain) = &self.terrain {
                terrain.filter_grid(&mut proposed_network, size, Some(&existing_roads));
            } else {
                proposed_network.restrict(&existing_roads, size);
            }
            self.urban
                .append_to_network(&mut proposed_network, self.terrain.as_ref());
            let count = candidates.len();
            candidates.retain(|&id| {
                let node = self.site_node(id, size);
                !proposed_network.nodes[node].outgoing.is_empty()
                    && !proposed_network.nodes[node].incoming.is_empty()
            });
            if count > candidates.len() {
                proposal.notes.push(format!(
                    "{} parcels lack a commissioned or planned road entrance",
                    count - candidates.len()
                ));
            }
        }
        if !network_valid && !directive.direct_placement() {
            proposal
                .blockers
                .push("Proposed lane directions disconnect the network".into());
        }
        let mut pending_road: Vec<usize> = vec![];
        for plan in &self.plans {
            for project in &plan.projects {
                if matches!(project.work, Work::Access | Work::Transport)
                    && !matches!(project.status, Status::Complete | Status::Cancelled)
                    && project.roads.iter().any(|road| roads.contains(road))
                {
                    if project.road_mode != directive.road_mode {
                        proposal
                            .blockers
                            .push("An approved corridor has incompatible lane directions".into());
                    } else {
                        deps.push(project.id);
                        pending_road.extend(&project.roads);
                    }
                }
                if !directive.direct_placement()
                    && project.work == Work::Utilities
                    && !matches!(project.status, Status::Complete | Status::Cancelled)
                {
                    deps.push(project.id);
                }
            }
        }
        if directive.family == Family::Launch {
            if directive.target > 100 {
                return Err("Orbital payload capacity is 100 material units".into());
            }
            let pad = area.iter().copied().find(|&id| {
                self.sites[id].kind == 8
                    && self.sites[id].condition >= 50
                    && self.utilities.coverage[id].supplied()
                    && !self.plans.iter().flat_map(|p| &p.projects).any(|p| {
                        p.work == Work::Launch
                            && p.site == Some(id)
                            && !matches!(p.status, Status::Complete | Status::Cancelled)
                    })
            });
            if let Some(site) = pad {
                if self.logistics.material_produced == 0 {
                    proposal.blockers.push(
                        "Produce construction material locally before assembling a spacecraft"
                            .into(),
                    );
                }
                add(
                    Work::Launch,
                    Some(site),
                    vec![],
                    0,
                    None,
                    1,
                    directive.target,
                    100 * (100 + u64::from(directive.target)),
                    1800,
                    vec![],
                );
                proposal.notes.push("Assembly receives actual freight at the launch pad; crew, power, water and research readiness constrain departure".into());
            } else {
                proposal
                    .blockers
                    .push("Select an operational and unreserved launch pad".into());
            }
        } else if directive.family == Family::Corridor {
            let terrain = self
                .terrain
                .as_ref()
                .ok_or("Diagonal corridors require an organic survey")?;
            let mut network = Network::new(size);
            network.apply_plan(&self.road_modes);
            terrain.filter(&mut network, size, Some(&self.serviced));
            let candidate = terrain
                .diagonal_candidates(&network, size, &directive.area)
                .into_iter()
                .find(|c| {
                    c.reserved.iter().all(|&id| {
                        self.sites[id].kind < 0
                            && !self.sites[id].locked
                            && !self.reserved_for(id, master)
                    })
                });
            if let Some(corridor) = candidate {
                let id = add(
                    Work::Corridor,
                    None,
                    vec![],
                    0,
                    None,
                    1,
                    1,
                    12000,
                    7200,
                    vec![],
                );
                corridor_spec = Some((id, corridor));
                proposal.notes.push("Diagonal alignment connects two commissioned junctions and reserves its full right-of-way".into());
            } else {
                proposal.blockers.push(
                    "No clear diagonal alignment between commissioned junctions in the area".into(),
                );
            }
        } else if directive.family == Family::Grade {
            let terrain = self
                .terrain
                .as_ref()
                .ok_or("Terrain grading requires an organic survey")?;
            if directive.target > 9 {
                return Err("Choose a target elevation between 1 and 9 m".into());
            }
            let mut volume = 0;
            for site in candidates.iter().copied() {
                if terrain.cells[site].floodplain {
                    continue;
                }
                let delta = terrain.cells[site]
                    .elevation
                    .abs_diff(directive.target as u8);
                // Keep the final elevation within an 8% grade of adjacent
                // dry parcel centers as well as the maximum cut/fill depth.
                let x = site % size;
                let z = site / size;
                let target = directive.target as u8;
                let neighboring = [
                    x.checked_sub(1).map(|c| z * size + c),
                    (x + 1 < size).then_some(site + 1),
                    z.checked_sub(1).map(|r| r * size + x),
                    (z + 1 < size).then_some(site + size),
                ];
                if delta == 0
                    || delta > 4
                    || neighboring.into_iter().flatten().any(|id| {
                        !terrain.cells[id].water && terrain.cells[id].elevation.abs_diff(target) > 4
                    })
                {
                    continue;
                }
                volume += u32::from(delta) * 2500;
                add(
                    Work::Grade,
                    Some(site),
                    vec![],
                    0,
                    None,
                    1,
                    directive.target,
                    u64::from(delta) * 2500,
                    1800,
                    vec![],
                );
            }
            if volume == 0 {
                proposal.blockers.push("No safe vacant grading parcels. Preserve the drainage corridor and protected land".into());
            } else {
                proposal.notes.push(format!(
                    "Earthworks: {volume} m³, maximum 4 m per parcel; drainage corridor preserved"
                ));
            }
        } else if directive.family == Family::Recovery {
            let terrain = self
                .terrain
                .as_ref()
                .ok_or("Recovery requires an organic survey")?;
            proposal.notes.push(
                "Emergency crews receive finite external materials at a safe staging point".into(),
            );
            let mut affected: Vec<_> = terrain
                .closed
                .iter()
                .copied()
                .filter(|&id| {
                    let mid = terrain.roads[id].points[1];
                    directive.area.contains(mid[0] as f64, mid[1] as f64)
                        && !self.plans.iter().flat_map(|p| &p.projects).any(|p| {
                            p.work == Work::Recovery
                                && !matches!(p.status, Status::Complete | Status::Cancelled)
                                && p.roads.contains(&id)
                        })
                })
                .collect();
            affected.extend(self.urban.closed.iter().copied().filter(|&id| {
                let Some(street) = self.urban.road(id, size) else {
                    return false;
                };
                let mid = street.points[1];
                directive.area.contains(mid[0] as f64, mid[1] as f64)
                    && !self.plans.iter().flat_map(|p| &p.projects).any(|p| {
                        p.work == Work::Recovery
                            && !matches!(p.status, Status::Complete | Status::Cancelled)
                            && p.roads.contains(&id)
                    })
            }));
            let had_roads = !affected.is_empty();
            if !affected.is_empty() {
                let count = affected.len() as u32;
                add(
                    Work::Recovery,
                    None,
                    affected,
                    0,
                    None,
                    1,
                    count,
                    u64::from(count) * 1800,
                    3600,
                    vec![],
                );
            }
            let mut count = 0;
            for site in area
                .iter()
                .copied()
                .filter(|id| terrain.flooded.contains(id))
            {
                if self.plans.iter().flat_map(|p| &p.projects).any(|p| {
                    p.work == Work::Recovery
                        && p.site == Some(site)
                        && !matches!(p.status, Status::Complete | Status::Cancelled)
                }) {
                    continue;
                }
                add(
                    Work::Recovery,
                    Some(site),
                    vec![],
                    0,
                    None,
                    1,
                    1,
                    900,
                    1800,
                    vec![],
                );
                count += 1;
            }
            if count == 0 && !had_roads {
                proposal
                    .blockers
                    .push("No flood damage in this area".into());
            }
        } else if directive.family == Family::Utility {
            let work = match directive.utility {
                Some(crate::utilities::Utility::Power) => Work::Power,
                Some(crate::utilities::Utility::Water) => Work::Water,
                None => Work::Utilities,
            };
            let source = if architecture.is_some() {
                candidates.first().copied()
            } else {
                None
            };
            if architecture.is_some() && source.is_none() {
                proposal
                    .blockers
                    .push("Select a vacant utility source parcel".into());
            } else if architecture.is_none() && roads.is_empty() {
                proposal.blockers.push("Select a utility corridor".into());
            }
            let cost = 4000 + roads.len() as u64 * 500 + u64::from(directive.target) * 40;
            add(
                work,
                source,
                roads.clone(),
                0,
                source.map(|_| 6),
                1,
                directive.target,
                cost,
                3600,
                deps.clone(),
            );
        } else if directive.family == Family::Transit {
            if let Some((stops, alignment)) =
                self.bus_candidate(&directive.area, &directive.roads, size)
            {
                if self
                    .buses
                    .routes
                    .iter()
                    .any(|r| r.stops == stops || r.stops == [stops[1], stops[0]])
                {
                    proposal
                        .blockers
                        .push("A shuttle already serves these stops".into());
                }
                let cost = 6000
                    + alignment.len() as u64 * 200
                    + directive.bus_capacity.clamp(8, 60) as u64 * 250;
                let id = add(
                    Work::Bus,
                    None,
                    alignment,
                    0,
                    None,
                    1,
                    directive.target.clamp(40, 600),
                    cost,
                    3600,
                    vec![],
                );
                bus_spec = Some((id, stops));
            } else {
                proposal.blockers.push("No useful connected pair of stops. Select road alignments connecting a residential and job site".into());
            }
        } else if directive.family == Family::Repair {
            let mut damaged: Vec<_> = area
                .iter()
                .copied()
                .filter(|&site| {
                    self.sites[site].kind >= 0
                        && self.sites[site].condition < 100
                        && !self.plans.iter().flat_map(|p| &p.projects).any(|p| {
                            p.work == Work::Repair
                                && p.site == Some(site)
                                && !matches!(p.status, Status::Complete | Status::Cancelled)
                        })
                })
                .collect();
            // Repair the worst condition first. A recently serviced building
            // can wear again before other repairs finish.
            damaged.sort_unstable_by_key(|&site| (self.sites[site].condition, site));
            damaged.truncate(directive.target as usize);
            if damaged.is_empty() {
                proposal
                    .blockers
                    .push("No buildings need repair in this area".into());
            }
            for site in damaged {
                add(
                    Work::Repair,
                    Some(site),
                    vec![],
                    0,
                    Some(self.sites[site].kind),
                    self.sites[site].levels,
                    1,
                    u64::from(100 - self.sites[site].condition) * 50,
                    3600,
                    vec![],
                );
            }
        } else if directive.family == Family::Transport {
            let changes: Vec<_> = roads
                .iter()
                .copied()
                .filter(|&id| {
                    self.road_modes[id] != directive.road_mode
                        || self.greenfield && !self.serviced.contains(&id)
                })
                .filter(|id| !pending_road.contains(id))
                .take(directive.target as usize)
                .collect();
            if changes.is_empty() {
                proposal
                    .blockers
                    .push("Choose a corridor with an access or lane-direction change".into());
            } else {
                let count = changes.len() as u32;
                if count < directive.target {
                    proposal.notes.push(format!(
                        "Only {count} of {} requested segments need this change",
                        directive.target
                    ));
                }
                add(
                    Work::Transport,
                    None,
                    changes,
                    directive.road_mode,
                    None,
                    1,
                    count,
                    u64::from(count) * 3200,
                    count * 600,
                    deps.clone(),
                );
            }
        } else {
            let access: Vec<_> = roads
                .iter()
                .copied()
                .filter(|id| !self.serviced.contains(id) && !pending_road.contains(id))
                .collect();
            if self.greenfield && !access.is_empty() {
                let cost = access.len() as u64 * 2200;
                deps.push(add(
                    Work::Access,
                    None,
                    access,
                    directive.road_mode,
                    None,
                    1,
                    0,
                    cost,
                    7200,
                    vec![],
                ));
            }
            // Prefer compact blocks at the selected area's center with
            // deterministic tie-breaking by stable plot index.
            let center = directive
                .area
                .polygon
                .iter()
                .fold([0., 0.], |sum, p| [sum[0] + p[0], sum[1] + p[1]]);
            let center = center.map(|v| v / directive.area.polygon.len() as f64);
            candidates.sort_by(|&a, &b| {
                let score = |id: usize| {
                    let x = ((id % size) as f64 - size as f64 / 2. + 1.5) * 50.;
                    let z = ((id / size) as f64 - size as f64 / 2. + 1.5) * 50.;
                    (x - center[0]).powi(2) + (z - center[1]).powi(2)
                };
                score(a).total_cmp(&score(b)).then(a.cmp(&b))
            });
            if directive.direct_placement() {
                proposal.notes.push("This building can be constructed before streets or utilities are connected. Operation requires the appropriate city services.".into());
            } else {
                // Reserve enough independent utility capacity and corridors for all
                // accepted development. Approved pending extensions are shared.
                let mut covered = self.utilities.connected_roads();
                let mut prospective_power = self.utilities.power.capacity;
                let mut prospective_water = self.utilities.water.capacity;
                let mut demand_power = self.utilities.power.demand;
                let mut demand_water = self.utilities.water.demand;
                for project in self
                    .plans
                    .iter()
                    .flat_map(|p| &p.projects)
                    .filter(|p| !matches!(p.status, Status::Complete | Status::Cancelled))
                {
                    prospective_power += project.power_capacity;
                    prospective_water += project.water_capacity;
                    if matches!(project.work, Work::Utilities | Work::Power | Work::Water) {
                        covered.extend(&project.roads);
                    }
                    if let Some(kind) = project.kind {
                        let site = Site {
                            kind,
                            levels: project.levels,
                            locked: false,
                            building: None,
                            owner: None,
                            condition: 100,
                            service_jobs: 0,
                        };
                        let (power, water) = crate::utilities::load(&site);
                        demand_power += power;
                        demand_water += water;
                    }
                }
                let target_units = if directive.family == Family::Service {
                    directive.target.div_ceil(
                        directive
                            .service
                            .unwrap_or(crate::services::ServiceKind::School)
                            .ratio(),
                    )
                } else if directive.family == Family::Waste {
                    24
                } else if directive.family == Family::Residential {
                    directive.target.div_ceil(6 * u32::from(directive.levels))
                        * 6
                        * u32::from(directive.levels)
                } else {
                    directive.target.next_multiple_of(
                        if matches!(directive.family, Family::Industry | Family::Logistics) {
                            24
                        } else {
                            8 * u32::from(directive.levels)
                        },
                    )
                };
                let starter = directive
                    .starter_jobs
                    .next_multiple_of(8 * u32::from(directive.levels));
                demand_power += target_units
                    * if directive.family == Family::Industry {
                        3
                    } else {
                        2
                    }
                    + starter * 2;
                demand_water += target_units
                    * if directive.family == Family::Industry {
                        2
                    } else {
                        1
                    }
                    + starter;
                let shortage = (demand_power + demand_power.div_ceil(5))
                    .saturating_sub(prospective_power)
                    .max(
                        (demand_water + demand_water.div_ceil(5)).saturating_sub(prospective_water)
                            * 2,
                    );
                let extension: Vec<_> = roads
                    .iter()
                    .copied()
                    .filter(|id| !covered.contains(id))
                    .collect();
                if shortage > 0 || !extension.is_empty() {
                    let first = prospective_power == 0 || prospective_water == 0;
                    let capacity = if shortage == 0 {
                        0
                    } else if first {
                        (shortage + 40).max(400)
                    } else {
                        shortage + 40
                    };
                    let utility_site = if capacity > 0 {
                        // A painted zone specifies the parcels to develop. Place a
                        // shared utility connection on another available parcel
                        // whenever the district has one with street access.
                        let outside_zone = if directive.zone.is_empty() {
                            None
                        } else {
                            vacant.iter().copied().find(|id| {
                                let node = self.site_node(*id, size);
                                !directive.zone.contains(id)
                                    && (!self.greenfield
                                        || (!proposed_network.nodes[node].outgoing.is_empty()
                                            && !proposed_network.nodes[node].incoming.is_empty()))
                            })
                        };
                        outside_zone.or_else(|| candidates.pop())
                    } else {
                        None
                    };
                    if first && utility_site.is_none() {
                        proposal
                            .blockers
                            .push("No vacant site for the external utility connection".into());
                    }
                    let cost = if first {
                        12_000 + u64::from(capacity.saturating_sub(400)) * 20
                    } else {
                        2000 + extension.len() as u64 * 300 + u64::from(capacity) * 30
                    };
                    deps.push(add(
                        Work::Utilities,
                        utility_site,
                        if capacity > 0 {
                            roads.clone()
                        } else {
                            extension
                        },
                        0,
                        utility_site.map(|_| 6),
                        1,
                        capacity,
                        cost,
                        3600,
                        deps.clone(),
                    ));
                }
            }
            let (work, kind) = match directive.family {
                Family::Residential => (Work::Housing, 0),
                Family::Industry => (Work::Workshop, 3),
                Family::Logistics => (Work::Warehouse, 10),
                Family::Waste => (Work::Waste, 10),
                Family::Research => (Work::Research, 23),
                Family::Spaceport => (Work::Spaceport, 8),
                Family::LifeSupport => (Work::LifeSupport, 2),
                Family::Service => match directive
                    .service
                    .unwrap_or(crate::services::ServiceKind::School)
                {
                    crate::services::ServiceKind::School => (Work::School, 4),
                    crate::services::ServiceKind::Clinic => (Work::Clinic, 2),
                    crate::services::ServiceKind::Fire => (Work::Fire, 7),
                    crate::services::ServiceKind::Police => (Work::Police, 12),
                    crate::services::ServiceKind::Park => (Work::Park, 9),
                    crate::services::ServiceKind::Maintenance => (Work::Maintenance, 10),
                },
                _ => (Work::Employment, 1),
            };
            let site = Site {
                kind,
                levels: directive.levels,
                locked: false,
                building: None,
                owner: None,
                condition: 100,
                service_jobs: 0,
            };
            let capacity = if directive.family == Family::Service {
                let count = architecture.map_or(1, crate::architecture::parcel_count) as u32;
                (directive.target / count).min(work.service().unwrap().max_capacity())
            } else if directive.family == Family::Waste {
                directive.target
            } else {
                site.housing() + site.jobs()
            };
            let mut delivered = 0;
            let mut candidates = candidates.into_iter();
            while delivered < directive.target {
                let Some(site) = candidates.next() else { break };
                add(
                    work,
                    Some(site),
                    vec![],
                    0,
                    Some(kind),
                    directive.levels,
                    capacity,
                    if work.service().is_some() {
                        6000 + u64::from(capacity) * 60
                    } else {
                        u64::from(directive.levels)
                            * match kind {
                                0 => 2200,
                                1 => 2500,
                                3 => 4200,
                                10 => 3600,
                                23 => 30000,
                                8 => 40000,
                                2 => 12000,
                                _ => 2500,
                            }
                    },
                    3600 * u32::from(directive.levels),
                    deps.clone(),
                );
                delivered += capacity;
            }
            if directive.family == Family::Residential && directive.starter_jobs > 0 {
                let capacity = 8 * u32::from(directive.levels);
                let mut jobs = 0;
                while jobs < directive.starter_jobs {
                    let Some(site) = candidates.next() else { break };
                    add(
                        Work::Employment,
                        Some(site),
                        vec![],
                        0,
                        Some(1),
                        directive.levels,
                        capacity,
                        u64::from(directive.levels) * 2500,
                        3600 * u32::from(directive.levels),
                        deps.clone(),
                    );
                    jobs += capacity;
                }
                if jobs < directive.starter_jobs {
                    proposal.blockers.push(format!(
                        "Only {jobs} of {} starter jobs fit",
                        directive.starter_jobs
                    ));
                }
            }
            if delivered < directive.target {
                proposal.blockers.push(format!(
                    "Only {delivered} of {} capacity fits vacant, unprotected parcels",
                    directive.target
                ));
            }
            if roads.is_empty() && !directive.direct_placement() {
                proposal
                    .blockers
                    .push("No surface access corridor intersects the planning area".into());
            }
        }
        if let Some((id, corridor)) = corridor_spec {
            proposal
                .projects
                .iter_mut()
                .find(|p| p.id == id)
                .unwrap()
                .corridor = Some(corridor);
        }
        if let Some((id, stops)) = bus_spec {
            proposal
                .projects
                .iter_mut()
                .find(|p| p.id == id)
                .unwrap()
                .bus_stops = Some(stops);
        }
        if let Some(terrain) = &self.terrain {
            for p in &mut proposal.projects {
                if matches!(p.work, Work::Access | Work::Transport) {
                    let bridges = p
                        .roads
                        .iter()
                        .filter(|&&id| terrain.roads[id].bridge && !self.serviced.contains(&id))
                        .count();
                    p.cost += bridges as u64 * 6000;
                    p.duration += bridges as u32 * 1800;
                }
            }
        }
        proposal.cost = proposal.projects.iter().map(|p| p.cost).sum();
        proposal.capacity = proposal
            .projects
            .iter()
            .filter(|p| {
                directive.family == Family::Utility
                    || !matches!(p.work, Work::Utilities | Work::Power | Work::Water)
            })
            .map(|p| if p.work == Work::Grade { 1 } else { p.capacity })
            .sum();
        self.check_project_funding(&directive, proposal.cost, &mut proposal.blockers);
        Ok(proposal)
    }

    pub(crate) fn check_project_funding(
        &self,
        directive: &Directive,
        cost: u64,
        blockers: &mut Vec<String>,
    ) {
        let available = self.treasury.saturating_sub(self.committed);
        let allocation = self.strategy.allocation_remaining(directive.family);
        if cost > directive.budget {
            blockers.push(format!(
                "Estimated cost exceeds directive budget ceiling ({} required, {} limit)",
                cost, directive.budget
            ));
        }
        if cost > available {
            blockers.push(format!(
                "Insufficient uncommitted treasury ({} required, {} available, {} committed)",
                cost, available, self.committed
            ));
        }
        if cost > allocation {
            blockers.push(format!(
                "Citywide allocation for this investment category is exhausted ({} required, {} available)",
                cost, allocation
            ));
        }
    }

    pub fn approve(
        &mut self,
        proposal: Proposal,
        size: usize,
        tick: u32,
        baseline: Metrics,
    ) -> Result<(), String> {
        if proposal.revision != self.revision {
            return Err("City changed since assessment. Generate an updated proposal".into());
        }
        let mut updated = self.assess(proposal.directive.clone(), size, proposal.tick)?;
        updated.tick = proposal.tick;
        if !updated.blockers.is_empty() {
            return Err(updated.blockers.join(" • "));
        }
        if updated.projects.is_empty() {
            return Err("No eligible construction projects remain".into());
        }
        if updated != proposal {
            return Err("Proposal changed since assessment. Generate an updated proposal".into());
        }
        self.commit_verified(updated, tick, baseline);
        Ok(())
    }

    pub(crate) fn commit_verified(
        &mut self,
        updated: Proposal,
        tick: u32,
        baseline: Metrics,
    ) -> u64 {
        self.committed += updated.cost;
        for project in &updated.projects {
            if let Some(site) = project.site {
                self.economy.cash_feedback.record(tick, site, crate::cash_feedback::CashKind::Reserved, project.cost);
            }
        }
        self.next += updated.projects.len() as u64;
        let mut area = updated.directive.area.clone();
        if area.id.starts_with("free-placement/design/") {
            area.id = "free-placement".into();
            area.name = "Entire city".into();
        }
        if let Some(existing) = self.areas.iter_mut().find(|a| a.id == area.id) {
            *existing = area;
        } else {
            self.areas.push(area);
        }
        if let Some(id) = updated.reserve {
            self.sites[id].locked = true;
        }
        self.strategy
            .reserve(self.next, updated.directive.family, updated.cost);
        self.plans.push(ApprovedPlan {
            id: self.next,
            directive: updated.directive,
            projects: updated.projects,
            cost: updated.cost,
            capacity: updated.capacity,
            approved_tick: tick,
            baseline,
            reserve: updated.reserve,
        });
        let id = self.next;
        self.next += 1;
        self.revision += 1;
        id
    }
}

pub struct PeopleView<'a> {
    pub plots: &'a [[u16; 2]],
    pub employed: &'a [bool],
    pub active: &'a [bool],
    pub trips: &'a [u32],
    pub travel_ticks: &'a [u64],
    pub people: &'a [crate::services::Person],
}

impl City {
    pub fn measure(
        &self,
        area: &Area,
        size: usize,
        people: PeopleView<'_>,
        net: &Network,
    ) -> Result<Metrics, String> {
        let lots: BTreeSet<_> = area.lots(size)?.into_iter().collect();
        let mut result = Metrics::default();
        let mut skill_sum = 0u64;
        let mut student_skill_sum = 0u64;
        let mut reachable = vec![false; net.nodes.len()];
        let node = |id: usize| self.site_node(id, size);
        for &id in &lots {
            result.housing += self.sites[id].housing();
            result.jobs += self.job_capacity(id);
            result.pollution += u32::from(self.services.fields[id].pollution);
            result.noise += u32::from(self.services.fields[id].noise);
            result.land_value += self.services.fields[id].land_value;
            if let Some(f) = self.services.facilities.get(&id) {
                if f.kind == crate::services::ServiceKind::School {
                    result.school_capacity += f.staffed_capacity;
                }
            }
            let junction = node(id);
            if !reachable[junction] && !net.nodes[junction].outgoing.is_empty() {
                for (available, found) in
                    reachable.iter_mut().zip(net.round_trip_reachable(junction))
                {
                    *available |= found;
                }
            }
        }
        for id in 0..self.sites.len() {
            if reachable[node(id)] {
                result.accessible_jobs += self.job_capacity(id);
            }
        }
        result.occupied = self
            .households
            .iter()
            .filter(|h| h.active && lots.contains(&h.home))
            .count() as u32;
        for (id, &[home, work]) in people.plots.iter().enumerate() {
            if !people.active[id] {
                continue;
            }
            if lots.contains(&(home as usize)) {
                result.residents += 1;
                result.trips += u64::from(people.trips[id]);
                result.travel_ticks += people.travel_ticks[id];
                let person = &people.people[id];
                result.students += u32::from(person.age >= 6 && person.age < 18);
                if (6..18).contains(&person.age) {
                    student_skill_sum += u64::from(person.skill);
                }
                result.school_visits += u64::from(person.school_visits);
                result.clinic_visits += u64::from(person.clinic_visits);
                skill_sum += u64::from(person.skill);
                result.average_health += u32::from(person.health);
                result.satisfaction += u32::from(person.satisfaction);
            }
            if people.employed[id] && lots.contains(&(work as usize)) {
                result.filled_jobs += 1;
            }
        }
        result.student_skill_tenths = (student_skill_sum * 10)
            .checked_div(u64::from(result.students))
            .unwrap_or(0) as u32;
        result.average_skill = skill_sum
            .checked_div(u64::from(result.residents))
            .unwrap_or(0) as u32;
        result.average_health = result
            .average_health
            .checked_div(result.residents)
            .unwrap_or(0);
        result.satisfaction = result
            .satisfaction
            .checked_div(result.residents)
            .unwrap_or(0);
        if !lots.is_empty() {
            result.pollution /= lots.len() as u32;
            result.noise /= lots.len() as u32;
            result.land_value /= lots.len() as u32;
        }
        Ok(result)
    }

    fn prospective_utility_sites(&self) -> (Vec<Site>, Vec<(u64, usize)>) {
        let completed: BTreeSet<_> = self
            .plans
            .iter()
            .flat_map(|p| &p.projects)
            .filter(|p| p.status == Status::Complete)
            .map(|p| p.id)
            .collect();
        let mut sites = self.sites.clone();
        let mut projects = vec![];
        for project in self.plans.iter().flat_map(|p| &p.projects) {
            if !project.work.building()
                || matches!(project.status, Status::Complete | Status::Cancelled)
            {
                continue;
            }
            if project.status != Status::Building
                && !project.dependencies.iter().all(|id| completed.contains(id))
            {
                continue;
            }
            if let (Some(site), Some(kind)) = (project.site, project.kind) {
                sites[site].kind = kind;
                sites[site].levels = project.levels;
                sites[site].service_jobs = project.work.service().map_or(0, |service| {
                    if service == crate::services::ServiceKind::Park {
                        0
                    } else {
                        project.capacity.div_ceil(service.ratio())
                    }
                });
                projects.push((project.id, site));
            }
        }
        (sites, projects)
    }

    fn serviceable_projects(&self, size: usize) -> BTreeSet<u64> {
        let (sites, projects) = self.prospective_utility_sites();
        if projects.is_empty() {
            return BTreeSet::new();
        }
        let mut utilities = self.utilities.clone();
        utilities.solve_topology(&self.utility_topology(size), &sites, false);
        projects
            .into_iter()
            .filter_map(|(id, site)| utilities.coverage[site].supplied().then_some(id))
            .collect()
    }

    // A priority reinforcement must feed the actual deficient junction, including
    // approved buildings that do not yet appear in the live utility demand.
    fn assess_utility_reinforcement(&self, directive: &Directive, area: &[usize], size: usize, tick: u32) -> Option<Proposal> {
        use crate::utilities::Utility;
        let (sites, _) = self.prospective_utility_sites();
        let topology = self.utility_topology(size);
        let mut forecast = self.utilities.clone();
        forecast.solve_topology(&topology, &sites, false);
        let shortage = |service: &crate::utilities::Service| {
            let power = if directive.utility == Some(Utility::Water) { 0 } else { service.power_demand.saturating_sub(service.power) };
            let water = if directive.utility == Some(Utility::Power) { 0 } else { service.water_demand.saturating_sub(service.water) };
            power + water
        };
        let site = area.iter().copied().filter(|&id| {
            self.terrain.as_ref().is_none_or(|terrain| !terrain.flooded.contains(&id))
        }).max_by_key(|&id| shortage(&forecast.coverage[id]))?;
        if shortage(&forecast.coverage[site]) == 0 { return None; }
        let node = self.site_node(site, size);
        let roads = topology.commissioned_incident_roads(self, node);
        let (node_power, node_water) = sites.iter().enumerate().filter(|(id, _)| self.site_node(*id, size) == node)
            .map(|(_, site)| crate::utilities::load(site)).fold((0u32, 0u32), |(p, w), (a, b)| (p + a, w + b));
        let mut blockers = vec![];
        if roads.is_empty() { blockers.push("The undersupplied parcel has no commissioned utility corridor".into()); }
        let previous = forecast.coverage.iter().map(shortage).sum::<u32>();
        let work = match directive.utility {
            Some(Utility::Power) => Work::Power,
            Some(Utility::Water) => Work::Water,
            None => Work::Utilities,
        };
        const MAX_CAPACITY: u32 = 100_000;
        let assess_supply = |power, water| {
            let mut candidate = forecast.clone();
            match directive.utility {
                Some(Utility::Power) => candidate.commission_one_topology(Utility::Power, &topology, Some(site), &roads, power),
                Some(Utility::Water) => candidate.commission_one_topology(Utility::Water, &topology, Some(site), &roads, water),
                None => candidate.commission_topology(&topology, Some(site), &roads, power, water),
            };
            candidate.solve_topology(&topology, &sites, false);
            candidate.coverage.iter().map(shortage).sum::<u32>() < previous
                && shortage(&candidate.coverage[site]) == 0
        };
        let assess_capacity = |target: u32| {
            let power = if directive.utility == Some(Utility::Water) { 0 } else { node_power.max(target).min(MAX_CAPACITY) };
            let water = if directive.utility == Some(Utility::Power) { 0 } else { node_water.max(if directive.utility.is_some() { target } else { target.div_ceil(2) }).min(MAX_CAPACITY) };
            (power, water, assess_supply(power, water))
        };
        let mut target = directive.target.min(MAX_CAPACITY);
        // Repair existing corridors first when the current generating sources
        // can already cover the load after restoring their service condition.
        let repair_only = !roads.is_empty() && assess_supply(0, 0);
        let (mut power, mut water, mut restored) = if repair_only {
            (0, 0, true)
        } else { assess_capacity(target) };
        if !restored && !roads.is_empty() {
            // The local load is a minimum. A new source can redistribute
            // upstream service areas, so retry sizing on the real network and
            // narrow the feasible range before quoting the funded project.
            let mut rejected = target;
            let mut next = target.max(power).max(water).max(100).saturating_mul(2).min(MAX_CAPACITY);
            while next > rejected {
                let (candidate_power, candidate_water, valid) = assess_capacity(next);
                if valid {
                    target = next;
                    (power, water, restored) = (candidate_power, candidate_water, true);
                    break;
                }
                rejected = next;
                next = next.saturating_mul(2).min(MAX_CAPACITY);
            }
            if restored {
                while target - rejected > 1 {
                    let mid = rejected + (target - rejected) / 2;
                    let (candidate_power, candidate_water, valid) = assess_capacity(mid);
                    if valid {
                        target = mid;
                        (power, water) = (candidate_power, candidate_water);
                    } else {
                        rejected = mid;
                    }
                }
            }
        }
        let cost = 4000 + roads.len() as u64 * 500 + u64::from(power + water) * 40;
        if !restored {
            blockers.push("Reinforcement would not restore the assessed utility shortage".into());
        }
        self.check_project_funding(directive, cost, &mut blockers);
        let project = Project {
            id: self.next, work, site: Some(site), roads, road_mode: 0, kind: None,
            levels: 1, capacity: power + water, cost, duration: 3600, dependencies: vec![],
            status: Status::Queued, start: None, finish: None, reason: None, material_delivered: 0,
            material_paid: 0, private_payer: None, power_capacity: power, water_capacity: water,
            bus_stops: None, bus_capacity: 24, corridor: None,
        };
        Some(Proposal { revision: self.revision, tick, directive: directive.clone(), projects: vec![project],
            cost, capacity: power + water, reserve: None, blockers,
            notes: vec![if repair_only { "Restore commissioned utility corridors using existing generation" }
                else { "Reinforce the affected parcel junction using prospective construction demand" }.into()] })
    }

    // Every project receives its own committed money and finite external
    // materials. Dependencies must commission before work can begin.
    pub fn advance(&mut self, tick: u32, size: usize, launch_ready: &BTreeSet<usize>) -> bool {
        if !self.founded || self.plans.iter().flat_map(|plan| &plan.projects).all(|project| matches!(project.status, Status::Complete | Status::Cancelled)) {
            return false;
        }
        let mut changed = false;
        let topology = self.utility_topology(size);
        let mut complete: BTreeSet<_> = self
            .plans
            .iter()
            .flat_map(|p| &p.projects)
            .filter(|p| p.status == Status::Complete)
            .map(|p| p.id)
            .collect();
        let mut serviceable = self.serviceable_projects(size);
        for plan in &mut self.plans {
            let directly_placed = plan.directive.direct_placement();
            for project in &mut plan.projects {
                if project.status != Status::Building {
                    continue;
                }
                if self.terrain.as_ref().is_some_and(|terrain| {
                    project.work != Work::Recovery
                        && (project
                            .site
                            .is_some_and(|site| terrain.flooded.contains(&site))
                            || project.roads.iter().any(|road| {
                                terrain.closed.contains(road) || self.urban.closed.contains(road)
                            }))
                }) {
                    if project.reason.as_deref() != Some("Flood recovery required") {
                        changed = true;
                    }
                    project.reason = Some("Flood recovery required".into());
                    project.finish = project.finish.map(|finish| finish.saturating_add(60));
                    continue;
                }
                if project.work == Work::Launch
                    && project.site.is_none_or(|site| {
                        !launch_ready.contains(&site)
                            || !self.utilities.coverage[site].supplied()
                            || self.sites[site].condition < 50
                    })
                {
                    if project.reason.as_deref() != Some("Awaiting staffed operational launch pad")
                    {
                        changed = true;
                    }
                    project.reason = Some("Awaiting staffed operational launch pad".into());
                    project.finish = project.finish.map(|finish| finish.saturating_add(60));
                    continue;
                }
                if matches!(
                    project.work,
                    Work::Housing
                        | Work::Employment
                        | Work::Workshop
                        | Work::Warehouse
                        | Work::Waste
                        | Work::Research
                        | Work::Spaceport
                        | Work::LifeSupport
                ) && !directly_placed
                    && !serviceable.contains(&project.id)
                {
                    if project.reason.as_deref() != Some("Power or water service interrupted") {
                        changed = true;
                    }
                    project.reason = Some("Power or water service interrupted".into());
                    project.finish = project.finish.map(|finish| finish.saturating_add(60));
                    continue;
                }
                if matches!(
                    project.reason.as_deref(),
                    Some(
                        "Flood recovery required"
                            | "Awaiting staffed operational launch pad"
                            | "Power or water service interrupted"
                    )
                ) {
                    project.reason = None;
                    changed = true;
                }
                if project.finish.is_none_or(|finish| finish > tick) {
                    continue;
                }
                if matches!(project.work, Work::Access | Work::Transport) {
                    let mut modes = self.road_modes.clone();
                    for &road in &project.roads {
                        modes[road] = project.road_mode;
                    }
                    if !Network::new(size).apply_plan(&modes) {
                        if project.reason.as_deref()
                            != Some("Road directions conflict with the current network")
                        {
                            changed = true;
                        }
                        project.reason =
                            Some("Road directions conflict with the current network".into());
                        continue;
                    }
                    self.road_modes = modes;
                    self.serviced.extend(&project.roads);
                }
                if project.work == Work::UrbanAccess {
                    self.urban.commission_access(
                        project.id,
                        size,
                        self.terrain
                            .as_ref()
                            .map_or(0, |terrain| terrain.corridors.len()),
                    );
                }
                if project.work == Work::UrbanUpgrade {
                    for &id in &project.roads {
                        let street = &mut self.urban.streets[id - crate::plan::segments(size)];
                        street.class = crate::urban_geometry::RoadClass::Arterial;
                    }
                    self.urban.revision += 1;
                }
                if matches!(project.work, Work::Utilities | Work::Power | Work::Water) {
                    self.utility_available = true;
                    let roads = self
                        .urban
                        .utility_work
                        .get(&project.id)
                        .map_or(project.roads.as_slice(), Vec::as_slice);
                    match project.work {
                        Work::Power => self.utilities.commission_one_topology(
                            crate::utilities::Utility::Power,
                            &topology,
                            project.site,
                            roads,
                            project.power_capacity,
                        ),
                        Work::Water => self.utilities.commission_one_topology(
                            crate::utilities::Utility::Water,
                            &topology,
                            project.site,
                            roads,
                            project.water_capacity,
                        ),
                        _ => self.utilities.commission_topology(
                            &topology,
                            project.site,
                            roads,
                            project.power_capacity,
                            project.water_capacity,
                        ),
                    }
                }
                if let Some(terrain) = &mut self.terrain {
                    if let Some(corridor) = project.corridor.as_ref().filter(|_| project.work != Work::Streetscape) {
                        for &id in &corridor.reserved {
                            self.sites[id].locked = true;
                        }
                        terrain.corridors.push(corridor.clone());
                        if !self.urban.streets.is_empty() {
                            self.urban.register_legacy(terrain.corridors.len());
                        }
                    }
                    if project.work == Work::Grade {
                        if let Some(site) = project.site {
                            terrain.cells[site].elevation = project.capacity as u8;
                        }
                    }
                    if project.work == Work::Recovery {
                        if let Some(site) = project.site {
                            terrain.flooded.remove(&site);
                            self.sites[site].condition = 100;
                        }
                        for &road in &project.roads {
                            terrain.closed.remove(&road);
                            if self.urban.closed.remove(&road) {
                                self.urban.revision += 1;
                            }
                            for (damage, grid, utility) in [
                                (&mut terrain.damaged_power, &mut self.utilities.power, crate::utilities::Utility::Power),
                                (&mut terrain.damaged_water, &mut self.utilities.water, crate::utilities::Utility::Water),
                            ] {
                                if damage.remove(&road) {
                                    if let Some(branch) = grid.conduits.get_mut(&road) {
                                        branch.condition = 100;
                                        branch.open = !self.events.manual_branch_closed(utility, road);
                                    }
                                }
                            }
                        }
                        if terrain.flooded.is_empty()
                            && terrain.closed.is_empty()
                            && self.urban.closed.is_empty()
                        {
                            terrain.water_level = 0;
                        }
                    }
                }
                if project.work == Work::Demolition {
                    let site = project.site.unwrap();
                    if self.households.iter().any(|h| h.active && h.home == site) {
                        project.reason = Some("Vacant housing required for demolition".into());
                        continue;
                    }
                    self.sites[site].kind = -1;
                    self.sites[site].building = None;
                    self.sites[site].owner = None;
                    self.sites[site].levels = 1;
                }
                if project.work == Work::Repair {
                    if let Some(site) = project.site {
                        self.sites[site].condition = 100;
                    }
                }
                if let (Some(site), Some(kind), true) =
                    (project.site, project.kind, project.work != Work::Repair)
                {
                    let renovation =
                        self.sites[site].kind == kind && self.sites[site].building.is_some();
                    self.sites[site].kind = kind;
                    self.sites[site].levels = project.levels;
                    if !renovation {
                        self.sites[site].building =
                            Some(format!("{}/project/{}", self.id, project.id));
                        self.sites[site].owner = project.private_payer;
                    }
                    self.sites[site].condition = 100;
                    if let Some(service) = project.work.service() {
                        self.services.commission(site, service, project.capacity);
                        self.sites[site].service_jobs =
                            self.services.facilities[&site].staff_needed();
                    }
                    if project.work == Work::Waste {
                        self.utilities.waste.facilities.insert(
                            site,
                            crate::utilities::WasteFacility {
                                site,
                                capacity: project.capacity,
                                stock: 0,
                                processed: 0,
                            },
                        );
                    }
                }
                if project.work == Work::Bus {
                    if let Some(stops) = project.bus_stops {
                        self.buses
                            .open(stops, project.capacity, project.bus_capacity, tick);
                    }
                }
                project.status = Status::Complete;
                project.reason = None;
                complete.insert(project.id);
                changed = true;
            }
        }
        if changed {
            self.sync_specializations();
            self.solve_utilities(size, false);
            serviceable = self.serviceable_projects(size);
        }
        let mut running = 0;
        let mut interrupted = false;
        for p in self.plans.iter().flat_map(|p| &p.projects) {
            if p.status != Status::Building || p.reason.as_deref() == Some("Flood recovery required")
            {
                continue;
            }
            running += 1;
            interrupted |= p.reason.as_deref() == Some("Power or water service interrupted");
        }
        let mut free = self.economy.construction_slots.saturating_sub(running);
        // A utility outage can suspend every crew. Lend one idle crew to
        // restoration only, leaving the paid projects and their timers intact.
        let mut can_restore = interrupted && running <= self.economy.construction_slots;
        let mut candidates = vec![];
        for (plan_idx, plan) in self.plans.iter().enumerate() {
            for (project_idx, project) in plan.projects.iter().enumerate() {
                if matches!(project.status, Status::Queued | Status::Blocked)
                    && project.dependencies.iter().all(|id| complete.contains(id))
                {
                    candidates.push((
                        std::cmp::Reverse(
                            u16::from(plan.directive.priority)
                                * u16::from(
                                    self.strategy.policy.priorities
                                        [crate::strategy::category(plan.directive.family)],
                                ),
                        ),
                        project.id,
                        plan_idx,
                        project_idx,
                    ));
                }
            }
        }
        candidates.sort_unstable();
        for (_, _, plan, project) in candidates {
            if free == 0 {
                if !can_restore {
                    break;
                }
                if !matches!(
                    self.plans[plan].projects[project].work,
                    Work::Power | Work::Water | Work::Utilities | Work::Recovery
                ) {
                    continue;
                }
            }
            let directly_placed = self.plans[plan].directive.direct_placement();
            let project = &mut self.plans[plan].projects[project];
            if self.terrain.as_ref().is_some_and(|terrain| {
                project.work != Work::Recovery
                    && (project
                        .site
                        .is_some_and(|site| terrain.flooded.contains(&site))
                        || project.roads.iter().any(|road| {
                            terrain.closed.contains(road) || self.urban.closed.contains(road)
                        }))
            }) {
                if project.reason.as_deref() != Some("Flood recovery required") {
                    changed = true;
                }
                project.status = Status::Blocked;
                project.reason = Some("Flood recovery required".into());
                continue;
            }
            if project.work == Work::Launch
                && project.site.is_none_or(|site| {
                    !launch_ready.contains(&site)
                        || !self.utilities.coverage[site].supplied()
                        || self.sites[site].condition < 50
                })
            {
                if project.reason.as_deref() != Some("Awaiting staffed operational launch pad") {
                    changed = true;
                }
                project.status = Status::Blocked;
                project.reason = Some("Awaiting staffed operational launch pad".into());
                continue;
            }
            if project.work.building() && !directly_placed && !serviceable.contains(&project.id) {
                if project.status != Status::Blocked
                    || project.reason.as_deref() != Some("Power or water service unavailable")
                {
                    changed = true;
                }
                project.status = Status::Blocked;
                project.reason = Some("Power or water service unavailable".into());
                continue;
            }
            let material = project.cost.div_ceil(100);
            let remaining_cost = project.cost - project.material_paid;
            let available_cash = if project.private_payer.is_some() {
                self.logistics.private_escrow
            } else {
                self.treasury
            };
            if project.material_delivered < material || available_cash < remaining_cost {
                let reason = if available_cash < remaining_cost {
                    "Committed construction cash unavailable".to_string()
                } else {
                    format!(
                        "Awaiting material delivery · {}/{} units",
                        project.material_delivered, material
                    )
                };
                if project.status != Status::Blocked || project.reason.as_deref() != Some(&reason) {
                    changed = true;
                }
                project.status = Status::Blocked;
                project.reason = Some(reason);
                continue;
            }
            self.logistics.material_consumed += material;
            let payer = if project.private_payer.is_some() {
                self.logistics.private_escrow -= remaining_cost;
                self.logistics.private_spent += remaining_cost;
                "private construction escrow"
            } else {
                self.treasury -= remaining_cost;
                self.committed -= remaining_cost;
                self.spent += remaining_cost;
                "treasury"
            };
            let contractor = if matches!(project.work, Work::Repair | Work::Recovery) {
                "repair contractors"
            } else {
                "construction contractors"
            };
            self.economy.pay_builder(tick, payer, contractor, remaining_cost);
            if let Some(site) = project.site {
                self.economy.cash_feedback.record(tick, site, crate::cash_feedback::CashKind::Spent, remaining_cost);
            }
            project.status = Status::Building;
            project.reason = None;
            project.start = Some(tick);
            project.finish = Some(tick.saturating_add(project.duration));
            if free == 0 {
                can_restore = false;
            } else {
                free -= 1;
            }
            changed = true;
        }
        if changed {
            self.revision += 1;
        }
        changed
    }
}

impl City {
    pub fn ui_state(&self) -> serde_json::Value {
        let pending: Vec<_> = self
            .logistics
            .active_shipments
            .iter()
            .rev()
            .take(60)
            .map(|&id| &self.logistics.shipments[id])
            .collect();
        let recent: Vec<_> = self
            .logistics
            .shipments
            .iter()
            .rev()
            .filter(|s| s.state == crate::logistics::CargoState::Delivered)
            .take(20)
            .collect();
        let shipments: Vec<_> = pending.into_iter().chain(recent).collect();
        let mut residents_by_site = vec![0usize; self.sites.len()];
        for household in self.households.iter().filter(|household| household.active) {
            residents_by_site[household.home] += household.members.len();
        }
        let staff_targets = self.operating_staff_targets();
        let operating_jobs_by_site: Vec<_> = (0..self.sites.len()).map(|id| self.operating_job_capacity(id, &staff_targets)).collect();
        let operating_jobs: u32 = operating_jobs_by_site.iter().sum();
        let unfunded_private_jobs: u32 = self.logistics.businesses.keys().copied()
            .filter(|&site| self.utilities.coverage[site].supplied())
            .map(|site| self.job_capacity(site).saturating_sub(operating_jobs_by_site[site]))
            .sum();
        let size = self.sites.len().isqrt();
        let mut value = serde_json::json!({
            "id": self.id, "name": self.name, "founded": self.founded, "greenfield": self.greenfield,
            "size": size, "territory": self.territory, "expansion": crate::territory::assessment(self,size),
            "treasury": self.treasury, "committed": self.committed, "spent": self.spent, "revision": self.revision,
            "sites": self.sites, "areas": self.areas, "plans": self.plans, "serviced": self.serviced,
            "construction_shortfall": self.construction_shortfall(),
            "job_capacity": operating_jobs,
            "clearance": self.natural_clearance(),
            "streetscape": self.streetscape_report(),
            "maintenance_radius": crate::services::MAINTENANCE_RADIUS,
            "utility_available": self.utility_available, "road_modes": self.road_modes,
            "utilities": self.utilities, "buses": self.buses, "services":self.services, "strategy":self.strategy, "terrain":self.terrain, "urban":self.urban, "world_events":self.event_report(), "specializations": self.specialty_report(),
            "economy": {"materials":self.economy.materials,"construction_slots":self.economy.construction_slots,"contractors":self.economy.contractors},
            "logistics":{"businesses":self.logistics.businesses,"shipments":shipments,
                "raw":self.logistics.raw,"external_goods":self.logistics.external_goods,
                "material_produced":self.logistics.material_produced,"goods_produced":self.logistics.goods_produced,
                "goods_sold":self.logistics.goods_sold,"private_escrow":self.logistics.private_escrow,"private_spent":self.logistics.private_spent}
        });
        value["territory_progress"] = serde_json::json!(self.territory_progress);
        value["residents_by_site"] = serde_json::json!(residents_by_site);
        value["operating_jobs_by_site"] = serde_json::json!(operating_jobs_by_site);
        value["unfunded_private_jobs"] = serde_json::json!(unfunded_private_jobs);
        // At mature territory, Auto locates optional neighborhood services
        // on the existing street network. A vacant surveyed parcel alone
        // does not establish an entrance on the commissioned topology.
        if self.founded && self.greenfield && size >= 96 {
            let net = self.surface_network(size);
            let road_access: Vec<_> = (0..self.sites.len()).map(|site| {
                net.nodes.get(self.site_node(site, size)).is_some_and(|node|
                    !node.incoming.is_empty() && !node.outgoing.is_empty())
            }).collect();
            value["road_access"] = serde_json::json!(road_access);
        }
        value
    }
    pub(crate) fn demolition_sites(&self) -> BTreeSet<usize> {
        self.plans
            .iter()
            .flat_map(|p| &p.projects)
            .filter(|p| {
                p.work == Work::Demolition
                    && !matches!(p.status, Status::Complete | Status::Cancelled)
            })
            .filter_map(|p| p.site)
            .collect()
    }
    pub fn cancel(&mut self, plan_id: u64) -> Result<(), String> {
        use crate::logistics::{CargoState, Commodity};
        let ids: BTreeSet<_> = self
            .plans
            .iter()
            .find(|p| p.id == plan_id)
            .ok_or("Unknown plan")?
            .projects
            .iter()
            .map(|p| p.id)
            .collect();
        if self
            .plans
            .iter()
            .filter(|p| p.id != plan_id)
            .flat_map(|p| &p.projects)
            .any(|p| {
                p.status != Status::Cancelled && p.dependencies.iter().any(|id| ids.contains(id))
            })
        {
            return Err("Cancel dependent plans before cancelling shared infrastructure".into());
        }
        let plan = self
            .plans
            .iter_mut()
            .find(|p| p.id == plan_id)
            .ok_or("Unknown plan")?;
        if !plan.projects.iter().all(|p| {
            matches!(p.status, Status::Queued | Status::Blocked) && p.material_delivered == 0
        }) {
            return Err(
                "Only work without delivered materials or started construction can be cancelled"
                    .into(),
            );
        }
        if self.logistics.shipments.iter().any(|s| {
            s.project.is_some_and(|id| ids.contains(&id)) && s.state == CargoState::InTransit
        }) {
            return Err(
                "A truck is already delivering materials. Wait for it to reach its project".into(),
            );
        }
        for (shipment_index, shipment) in self.logistics.shipments.iter_mut().enumerate() {
            if !shipment.project.is_some_and(|id| ids.contains(&id))
                || !matches!(shipment.state, CargoState::Reserved | CargoState::Blocked)
            {
                continue;
            }
            assert_eq!(shipment.commodity, Commodity::Material);
            if let Some(seller) = shipment.seller {
                self.logistics.businesses.get_mut(&seller).unwrap().material += shipment.quantity;
            } else {
                self.economy.materials += shipment.quantity;
            }
            shipment.state = CargoState::Cancelled;
            self.logistics
                .active_shipments
                .remove(&shipment_index);
        }
        for project in &mut plan.projects {
            self.committed -= project.cost;
            project.status = Status::Cancelled;
            project.reason = None;
        }
        self.strategy.release(plan_id);
        if let Some(id) = plan.reserve.take() {
            self.sites[id].locked = false;
        }
        self.urban.cancel_district(plan_id);
        self.urban.blocks.retain(|b| !ids.contains(&b.project));
        self.revision += 1;
        Ok(())
    }

    // The player can authorize private infill inside a directive's zoned
    // boundary. Firms finance it from their own cash when there is demand.
    pub fn private_invest(&mut self, tick: u32, size: usize, employed: u32, net: &Network) {
        if !self.utility_available {
            return;
        }
        let homes: u32 = self.sites.iter().map(Site::housing).sum();
        let occupied = self.households.iter().filter(|h| h.active).count() as u32;
        let jobs: u32 = self.sites.iter().map(Site::jobs).sum();
        let vacant_homes = homes.saturating_sub(occupied);
        let vacant_jobs = jobs.saturating_sub(employed);
        let housing_demand = vacant_jobs > vacant_homes;
        let employment_demand = vacant_homes > vacant_jobs;
        let candidate = self.plans.iter().enumerate().find_map(|(index, plan)| {
            if !plan.directive.private_growth
                || !plan
                    .projects
                    .iter()
                    .all(|p| matches!(p.status, Status::Complete | Status::Cancelled))
                || plan.projects.iter().all(|p| p.status == Status::Cancelled)
            {
                return None;
            }
            let (work, kind) = match plan.directive.family {
                Family::Residential if housing_demand => (Work::Housing, 0),
                Family::Employment if employment_demand => (Work::Employment, 1),
                _ => return None,
            };
            let sites = if plan.directive.zone.is_empty() {
                plan.directive.area.lots(size).ok()?
            } else {
                plan.directive.zone.clone()
            };
            let site = sites.into_iter().find(|&site| {
                let node = self.site_node(site, size);
                self.sites[site].kind < 0
                    && !self.sites[site].locked
                    && !self.reserved(site)
                    && self
                        .terrain
                        .as_ref()
                        .is_none_or(|terrain| terrain.buildable(site))
                    && !net.nodes[node].outgoing.is_empty()
            })?;
            Some((index, site, work, kind, plan.directive.levels))
        });
        let Some((plan, site, work, kind, levels)) = candidate else {
            return;
        };
        let cost = u64::from(levels) * if kind == 0 { 2200 } else { 2500 };
        let investor = self
            .logistics
            .businesses
            .values_mut()
            .filter(|b| b.sold > 0 && b.balance >= cost + 25_000)
            .max_by_key(|b| (b.balance, std::cmp::Reverse(b.site)));
        let Some(investor) = investor else { return };
        investor.balance -= cost;
        self.logistics.private_escrow += cost;
        self.economy.post(
            tick,
            &format!("business/{}", investor.site),
            "private construction escrow",
            cost,
        );
        let template = Site {
            kind,
            levels,
            locked: false,
            building: None,
            owner: Some(investor.site),
            condition: 100,
            service_jobs: 0,
        };
        let project = Project {
            id: self.next,
            work,
            site: Some(site),
            roads: vec![],
            road_mode: 0,
            kind: Some(kind),
            levels,
            capacity: template.housing() + template.jobs(),
            cost,
            duration: 3600 * u32::from(levels),
            dependencies: vec![],
            status: Status::Queued,
            start: None,
            finish: None,
            reason: None,
            material_delivered: 0,
            material_paid: 0,
            private_payer: Some(investor.site),
            bus_stops: None,
            corridor: None,
            bus_capacity: 24,
            power_capacity: 0,
            water_capacity: 0,
        };
        self.next += 1;
        self.plans[plan].projects.push(project);
        self.revision += 1;
    }
}

#[derive(Deserialize)]
#[serde(tag = "command", rename_all = "snake_case")]
pub enum Command {
    Initialize {
        id: String,
        founded: bool,
        levels: Vec<u8>,
        locks: Vec<bool>,
        #[serde(default)]
        view_only: bool,
    },
    Found {
        name: String,
        budget: u64,
        area: Area,
    },
    Assess {
        directive: Directive,
    },
    SandboxLayout {
        settings: crate::urban_layout::Settings,
        kinds: Vec<i8>,
        levels: Vec<u8>,
        locks: Vec<bool>,
        candidate: Option<Box<crate::urban_layout::Candidate>>,
    },
    GenerateLayout {
        directive: Directive,
        settings: crate::urban_layout::Settings,
    },
    ApproveLayout {
        directive: Directive,
        settings: crate::urban_layout::Settings,
        candidate: Box<crate::urban_layout::Candidate>,
    },
    SurveyExpansion {
        source: Area,
        mode: crate::urban_expansion::Mode,
        direction: crate::urban_expansion::Direction,
        extent: usize,
    },
    SaveMasterPlan {
        directive: Directive,
        settings: crate::urban_layout::Settings,
        candidate: Box<crate::urban_layout::Candidate>,
        reserve: bool,
    },
    RemoveMasterPlan {
        id: u64,
        revision: u64,
    },
    Approve {
        proposal: Proposal,
    },
    AssessTerritory,
    ApproveTerritory { revision: u64, target: usize },
    ReserveTerritory { revision: u64, target: usize },
    CommissionTerritory { id: u64 },
    CancelTerritory { id: u64 },
    TerritoryAuto { enabled: bool },
    Query {
        area: Area,
    },
    UtilityBranch {
        utility: crate::utilities::Utility,
        segment: usize,
        open: bool,
    },
    Cancel {
        plan_id: u64,
    },
    Policy {
        revision: u64,
        policy: crate::strategy::Policy,
    },
    Borrow {
        amount: u64,
    },
    Repay {
        amount: u64,
    },
    Prioritize {
        plan_id: u64,
        priority: u8,
        revision: u64,
    },
    SurveyTerrain {
        seed: u32,
        #[serde(default)]
        kind: crate::terrain::SurveyKind,
    },
    Flood {
        area: Area,
    },
    EventState,
    EventScheduleFlood {
        area: Area,
        delay: u32,
    },
    EventCancelForecast,
    EventAutomaticFloods {
        enabled: bool,
    },
    State,
    UiState,
    AuditState,
    TreasuryReport {
        days: u32,
        before: Option<u64>,
    },
    BuildingCashflows {
        sites: Vec<usize>,
    },
    MaintenanceCoverage {
        site: usize,
    },
    Summary,
}

#[cfg(test)]
mod utility_reinforcement_tests {
    use super::*;
    use crate::utilities::{self, Utility};

    #[test]
    fn auto_reinforcement_repairs_worn_corridors_before_buying_generation() {
        let mut kinds = [-1; 144];
        let site = 143;
        kinds[site] = 1;
        let mut levels = vec![1; 144];
        levels[site] = 4;
        let mut city = City::new("utility-repair".into(), true, &kinds, levels, vec![false; 144], vec![0; crate::plan::segments(12)]).unwrap();
        city.treasury = 500_000;
        let topology = city.utility_topology(12);
        let roads = topology.commissioned_incident_roads(&city, city.site_node(site, 12));
        assert!(!roads.is_empty());
        for road in &roads { city.utilities.power.conduits.get_mut(road).unwrap().condition = 1; }
        city.solve_utilities(12, false);
        assert!(city.utilities.coverage[site].power < city.utilities.coverage[site].power_demand);
        let directive: Directive = serde_json::from_value(serde_json::json!({
            "area":{"id":"auto-utility-test","name":"Utility repair","polygon":[[-250,-250],[350,-250],[350,350],[-250,350]]},
            "family":"utility","utility":"power","target":100,"levels":1,"budget":500000,"priority":5,
            "reserve_service":false,"zone":[],"roads":[],"road_mode":0
        })).unwrap();
        let saved = serde_json::to_vec(&city).unwrap();
        let proposal = city.assess_utility_reinforcement(&directive, &[site], 12, 0).unwrap();
        assert!(proposal.blockers.is_empty(), "{:?}", proposal.blockers);
        assert_eq!(proposal.projects[0].power_capacity, 0);
        assert_eq!(proposal.cost, 4000 + roads.len() as u64 * 500);
        assert_eq!(serde_json::to_vec(&city).unwrap(), saved);
    }

    #[test]
    fn auto_reinforcement_sizes_for_network_redistribution() {
        let size = 24;
        let mut random = 52u32;
        let mut pick = |limit: u32| {
            random = random.wrapping_mul(1664525).wrapping_add(1013904223);
            (random >> 16) % limit
        };
        let kinds: Vec<_> = (0..size*size).map(|_| [-1, -1, -1, 0, 1, 3][pick(6) as usize]).collect();
        let levels: Vec<_> = (0..size*size).map(|_| 1 + pick(4) as u8).collect();
        let mut city = City::new("reinforcement".into(), true, &kinds, levels, vec![false; size*size], vec![0; crate::plan::segments(size)]).unwrap();
        city.treasury = 1_000_000;
        for conduit in city.utilities.power.conduits.values_mut() { conduit.capacity = 40 + pick(600); }
        let demand: u32 = city.sites.iter().map(|site| utilities::load(site).0).sum();
        city.utilities.power.sources[0].capacity = demand / 4;
        let topology = city.utility_topology(size);
        for _ in 0..8 {
            city.utilities.commission_one_topology(Utility::Power, &topology, Some(pick((size*size) as u32) as usize), &[], demand / 8 + pick(400));
        }
        city.solve_utilities(size, false);
        let site = 288;
        let node = city.site_node(site, size);
        let roads = topology.commissioned_incident_roads(&city, node);
        let shortage = |grid: &utilities::Utilities| grid.power.demand - grid.power.delivered;
        let before = shortage(&city.utilities);
        assert!(city.utilities.coverage[site].power < city.utilities.coverage[site].power_demand);
        let minimum = city.sites.iter().enumerate().filter(|(id, _)| city.site_node(*id, size) == node)
            .map(|(_, site)| utilities::load(site).0).sum::<u32>().max(100);
        assert_eq!(minimum, 144);
        let mut insufficient = city.utilities.clone();
        insufficient.commission_one_topology(Utility::Power, &topology, Some(site), &roads, minimum);
        insufficient.solve_topology(&topology, &city.sites, false);
        assert!(shortage(&insufficient) >= before || insufficient.coverage[site].power < insufficient.coverage[site].power_demand);
        let directive: Directive = serde_json::from_value(serde_json::json!({
            "area":{"id":"auto-utility-test","name":"Utility test","polygon":[[-250,-250],[350,-250],[350,350],[-250,350]]},
            "family":"utility","utility":"power","target":100,"levels":1,"budget":1000000,"priority":5,
            "reserve_service":false,"zone":[],"roads":[],"road_mode":0
        })).unwrap();
        let saved = serde_json::to_vec(&city).unwrap();
        let proposal = city.assess_utility_reinforcement(&directive, &[site], size, 0).unwrap();
        assert!(proposal.blockers.is_empty(), "{:?}", proposal.blockers);
        assert!(proposal.projects[0].power_capacity > minimum);
        assert_eq!(serde_json::to_vec(&city).unwrap(), saved);
    }
}
