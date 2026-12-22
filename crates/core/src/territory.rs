//! Centered territorial expansion and authoritative funding assessment.
use crate::{
    management::{Area, City, Directive, Family, Proposal, Site},
    roads::Network,
    strategy::Stage,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

pub const MAX_SIZE: usize = 128;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Territory {
    pub body: String,
    pub position: [f32; 2],
    pub owner: String,
    pub auto: bool,
    pub revision: u64,
    pub surface_seed: Option<u32>,
}

pub type Snapshot = BTreeMap<String, Territory>;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct WasteDay {
    pub tick: u32,
    pub backlog: u64,
    pub generated: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Reservation {
    pub id: u64,
    pub target: usize,
    pub fee: u64,
    pub starter_budget: u64,
}

impl Reservation {
    pub fn cost(&self) -> u64 { self.fee.saturating_add(self.starter_budget) }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Progress {
    pub waste: Vec<WasteDay>,
    pub pending: Option<Reservation>,
    pub sequence: u64,
    pub last_commissioned: Option<u64>,
    pub last_cancelled: Option<u64>,
}

pub type ProgressSnapshot = BTreeMap<String, Progress>;

pub fn capture_progress(active: &crate::population::Population, campaign: Option<&crate::campaign::Campaign>) -> ProgressSnapshot {
    std::iter::once(active).chain(campaign.into_iter().flat_map(|c| c.offscreen.values()))
        .filter_map(|p| p.management.as_ref()).filter(|c| c.founded && ((c.territory.is_some() && !c.territory_progress.waste.is_empty()) || c.territory_progress.sequence != 0))
        .map(|c| (c.id.clone(), c.territory_progress.clone())).collect()
}

pub fn restore_progress(active: &mut crate::population::Population, campaign: Option<&mut crate::campaign::Campaign>, mut snapshot: ProgressSnapshot) -> bool {
    for p in std::iter::once(active).chain(campaign.into_iter().flat_map(|c| c.offscreen.values_mut())) {
        let size = p.world_size();
        let tick = p.clock();
        let Some(city) = p.management.as_mut() else { continue };
        if let Some(progress) = snapshot.remove(&city.id) {
            if !city.founded || progress.waste.len() > 7 || progress.waste.iter().any(|d| d.tick > tick || !d.tick.is_multiple_of(3600) || d.backlog > d.generated)
                || progress.waste.windows(2).any(|w| w[1].tick.checked_sub(w[0].tick) != Some(3600) || w[1].generated < w[0].generated)
                || [progress.last_commissioned, progress.last_cancelled].into_iter().flatten().any(|id| id == 0 || id > progress.sequence)
                || progress.pending.as_ref().is_some_and(|r| r.id == 0 || r.id != progress.sequence || TIERS.iter().find(|t| t.size > size).is_none_or(|t| t.size != r.target) || r.fee != ((r.target*r.target-size*size) as u64)*250 || r.cost() > city.committed || city.committed > city.treasury) {
                return false;
            }
            city.territory_progress = progress;
        }
    }
    snapshot.is_empty()
}

impl City {
    pub(crate) fn record_waste_day(&mut self, tick: u32) {
        let waste = &self.utilities.waste;
        let backlog = waste.generated.saturating_sub(waste.disposed);
        let history = &mut self.territory_progress.waste;
        // Store the cumulative count so the window can recover actual daily throughput.
        if history.last().is_some_and(|last| last.tick == tick) { return; }
        if history.last().is_some_and(|last| tick.checked_sub(last.tick) != Some(3600)) { history.clear(); }
        history.push(WasteDay { tick, backlog, generated: waste.generated });
        if history.len() > 7 { history.remove(0); }
    }
}

fn waste_stable(history: &[WasteDay]) -> bool {
    if history.len() != 7 { return false; }
    // A collection cycle can leave a day's newly generated refuse in transit.
    // Compare actual backlog with a single day's average throughput tolerance.
    let oldest = &history[0];
    let newest = &history[6];
    let daily = newest.generated.saturating_sub(oldest.generated).div_ceil(6);
    newest.backlog <= oldest.backlog.saturating_add(daily)
}
pub fn capture(
    active: &crate::population::Population,
    campaign: Option<&crate::campaign::Campaign>,
) -> Snapshot {
    std::iter::once(active)
        .chain(campaign.into_iter().flat_map(|c| c.offscreen.values()))
        .filter_map(|p| p.management.as_ref())
        .filter_map(|c| c.territory.clone().map(|t| (c.id.clone(), t)))
        .collect()
}
pub fn restore(
    active: &mut crate::population::Population,
    campaign: Option<&mut crate::campaign::Campaign>,
    mut snapshot: Snapshot,
) -> bool {
    for p in
        std::iter::once(active).chain(campaign.into_iter().flat_map(|c| c.offscreen.values_mut()))
    {
        if let Some(city) = p.management.as_mut() {
            if let Some(t) = snapshot.remove(&city.id) {
                if t.owner != city.id || !valid_position(t.position) {
                    return false;
                }
                city.territory = Some(t);
            }
        }
    }
    snapshot.is_empty()
}

pub fn valid_position(position: [f32; 2]) -> bool {
    position.iter().all(|v| v.is_finite())
        && ((position[0] - 0.5) * 0.65).abs() <= std::f32::consts::PI + 0.00001
        && ((position[1] - 0.5) * 0.65).abs() <= std::f32::consts::FRAC_PI_2 + 0.00001
}
type V = [f64; 3];
fn dot(a: V, b: V) -> f64 {
    a.into_iter().zip(b).map(|(x, y)| x * y).sum()
}
fn cross(a: V, b: V) -> V {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
fn unit(a: V) -> V {
    let length = dot(a, a).sqrt();
    a.map(|v| v / length)
}
fn frame(position: [f32; 2]) -> (V, V, V) {
    let lon = (f64::from(position[0]) - 0.5) * 0.65;
    let lat = (0.5 - f64::from(position[1])) * 0.65;
    let normal = [lon.sin() * lat.cos(), lat.sin(), lon.cos() * lat.cos()];
    let right = unit(cross(
        if normal[1].abs() > 0.998 {
            [0., 0., 1.]
        } else {
            [0., 1., 0.]
        },
        normal,
    ));
    let up = unit(cross(normal, right));
    (normal, right, up)
}
fn footprint(position: [f32; 2]) -> [V; 4] {
    let (normal, right, up) = frame(position);
    // One 32-plot Neon Bay covers 0.65 surface units at globe radius 10.052.
    let half = 0.65 * MAX_SIZE as f64 / 32. / 2.;
    [(-1., -1.), (1., -1.), (1., 1.), (-1., 1.)].map(|(x, y)| {
        unit(std::array::from_fn(|i| {
            normal[i] * 10.052 + right[i] * half * x + up[i] * half * y
        }))
    })
}
pub fn survey_surface(
    size: usize,
    territory: &Territory,
) -> Result<crate::terrain::Terrain, String> {
    use crate::terrain::{Cell, RoadProfile, Terrain};
    let seed = territory.surface_seed.ok_or("No planetary survey seed")?;
    let (normal, right, up) = frame(territory.position);
    let sample = |x: f32, z: f32| -> Result<Cell, String> {
        let dx = (f64::from(x) - 50.) * 0.65 / (32. * 50.);
        let dz = (50. - f64::from(z)) * 0.65 / (32. * 50.);
        let direction = unit(std::array::from_fn(|i| {
            normal[i] * 10.052 + right[i] * dx + up[i] * dz
        }));
        let packed =
            crate::universe::surface_sample(seed, &territory.body, direction.map(|v| v as f32))?;
        let biome = (packed >> 8) & 255;
        let elevation = (packed & 255) as u8;
        let water = biome < 2;
        Ok(Cell {
            elevation: if water { 0 } else { elevation.max(1) },
            water,
            protected: water || elevation >= 10,
            floodplain: !water && elevation <= 2,
        })
    };
    let low = (1. - size as f32 / 2.) * 50.;
    let cells = (0..size * size)
        .map(|i| {
            sample(
                low + (i % size) as f32 * 50. + 25.,
                low + (i / size) as f32 * 50. + 25.,
            )
        })
        .collect::<Result<Vec<_>, _>>()?;
    let net = Network::new(size);
    let roads = (0..crate::plan::segments(size))
        .map(|id| {
            let link = &net.links[4 + id * 2];
            let a = net.nodes[link.from].pos;
            let b = net.nodes[link.to].pos;
            let a = [a.0 as f32, a.1 as f32];
            let b = [b.0 as f32, b.1 as f32];
            let samples = (0..=4)
                .map(|step| {
                    let t = step as f32 / 4.;
                    sample(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
                })
                .collect::<Result<Vec<_>, _>>()?;
            let bridge =
                !samples[0].protected && !samples[4].protected && samples.iter().any(|c| c.water);
            let allowed = bridge || samples.iter().all(|c| !c.protected);
            Ok(RoadProfile {
                points: [a, [(a[0] + b[0]) / 2., (a[1] + b[1]) / 2.], b],
                bridge,
                clearance: if bridge { 12. } else { 0. },
                floodplain: samples.iter().any(|c| c.floodplain),
                allowed,
            })
        })
        .collect::<Result<Vec<_>, String>>()?;
    Ok(Terrain {
        seed,
        cells,
        roads,
        waterway: vec![],
        corridors: vec![],
        flooded: BTreeSet::new(),
        closed: BTreeSet::new(),
        damaged_power: BTreeSet::new(),
        damaged_water: BTreeSet::new(),
        event: 0,
        water_level: 0,
    })
}
pub fn overlaps(a: [f32; 2], b: [f32; 2]) -> bool {
    let a = footprint(a);
    let b = footprint(b);
    // Convex spherical polygons: a separating great-circle edge permits shared boundaries.
    let separated = |left: [V; 4], right: [V; 4]| {
        (0..4).any(|i| {
            let mut n = cross(left[i], left[(i + 1) % 4]);
            if dot(n, left[(i + 2) % 4]) < 0. {
                n = n.map(|v| -v);
            }
            right.iter().all(|&p| dot(n, p) <= 1e-9)
        })
    };
    !separated(a, b) && !separated(b, a)
}

#[derive(Clone, Copy)]
struct Tier {
    size: usize,
    stage: Stage,
    residents: u32,
    occupied: u32,
    employed: u32,
    service: u32,
    satisfaction: u32,
    days: usize,
    reserve: u64,
}
const TIERS: [Tier; 5] = [
    Tier {
        size: 24,
        stage: Stage::Town,
        residents: 64,
        occupied: 32,
        employed: 16,
        service: 90,
        satisfaction: 35,
        days: 7,
        reserve: 50_000,
    },
    Tier {
        size: 48,
        stage: Stage::City,
        residents: 200,
        occupied: 100,
        employed: 100,
        service: 90,
        satisfaction: 45,
        days: 14,
        reserve: 100_000,
    },
    Tier {
        size: 64,
        stage: Stage::Metropolis,
        residents: 750,
        occupied: 375,
        employed: 375,
        service: 95,
        satisfaction: 55,
        days: 30,
        reserve: 150_000,
    },
    Tier {
        size: 96,
        stage: Stage::Megacity,
        residents: 2500,
        occupied: 1250,
        employed: 1125,
        service: 95,
        satisfaction: 60,
        days: 60,
        reserve: 300_000,
    },
    Tier {
        size: 128,
        stage: Stage::Capital,
        residents: 6000,
        occupied: 3000,
        employed: 2700,
        service: 97,
        satisfaction: 65,
        days: 90,
        reserve: 500_000,
    },
];

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Expansion {
    pub revision: u64,
    pub current: usize,
    pub target: usize,
    pub fee: u64,
    pub reserve: u64,
    pub starter_budget: u64,
    pub starter_assessed: bool,
    pub available: u64,
    pub stable_days: usize,
    pub required_days: usize,
    pub required_stage: Stage,
    pub required_residents: u32,
    pub required_occupied: u32,
    pub required_employed: u32,
    pub required_service: u32,
    pub required_satisfaction: u32,
    pub land_pressure: bool,
    pub blockers: Vec<String>,
    #[serde(skip)]
    pub starter_plan: Option<Proposal>,
}

/// Assess a small residential extension with its normal road and utility
/// prerequisites. Only parcels in the newly purchased ring may be built on.
fn starter_plan(city: &City, size: usize, target: usize, budget: u64) -> Result<Proposal, String> {
    let map = ResizeMap::new(size, target)?;
    let bytes = bincode::serialize(city).map_err(|e| e.to_string())?;
    let mut preview: City = bincode::deserialize(&bytes).map_err(|e| e.to_string())?;
    preview.urban = city.urban.clone();
    preview.events = city.events.clone();
    preview.specializations = city.specializations.clone();
    preview.territory = city.territory.clone();
    preview.event_world = city.event_world;
    preview.resize_territory(&map);
    let grid = Network::new(target);
    let old_low = (1. - size as f64 / 2.) * 50.;
    let old_high = old_low + size as f64 * 50.;
    let ring = ((target - size) / 2).min(4) as f64 * 50.;
    let existing: BTreeSet<_> = map.sites.iter().copied().collect();
    let origin: Vec<_> = preview
        .serviced
        .iter()
        .filter_map(|&road| {
            if road >= crate::plan::segments(target) {
                return None;
            }
            let link = &grid.links[4 + road * 2];
            let a = grid.nodes[link.from].pos;
            let b = grid.nodes[link.to].pos;
            Some([(a.0 + b.0) as f64 / 2., (a.1 + b.1) as f64 / 2.])
        })
        .collect();
    let mut best: Option<Proposal> = None;
    let mut reason = "No connected approach into the next ring".to_string();
    for (axis, boundary, outward) in [
        (0, old_low, -1.),
        (0, old_high, 1.),
        (1, old_low, -1.),
        (1, old_high, 1.),
    ] {
        let Some(start) = origin.iter().min_by(|a, b| {
            (a[axis] - boundary)
                .abs()
                .total_cmp(&(b[axis] - boundary).abs())
        }) else {
            continue;
        };
        let other = 1 - axis;
        let mut low = [0.; 2];
        let mut high = [0.; 2];
        low[axis] = (start[axis] - 50.).min(boundary + outward * ring);
        high[axis] = (start[axis] + 50.).max(boundary + outward * ring);
        low[other] = (start[other] - 150.).max(old_low);
        high[other] = (start[other] + 150.).min(old_high);
        let area = Area {
            id: format!("territory-starter-{target}-{axis}-{outward}"),
            name: format!("{target} × {target} ring approach"),
            polygon: vec![low, [high[0], low[1]], high, [low[0], high[1]]],
        };
        let Ok(plots) = area.lots(target) else {
            continue;
        };
        let zone: Vec<_> = plots
            .into_iter()
            .filter(|site| !existing.contains(site))
            .collect();
        if zone.is_empty() {
            continue;
        }
        let directive = Directive {
            area,
            family: Family::Residential,
            target: 12,
            starter_jobs: 0,
            private_growth: false,
            utility: None,
            service: None,
            bus_capacity: 24,
            levels: 2,
            budget: budget.max(1),
            priority: 4,
            reserve_service: false,
            zone,
            roads: vec![],
            road_mode: 0,
        };
        let tick = city.strategy.history.last().map_or(0, |day| day.tick);
        match preview.assess(directive, target, tick) {
            Ok(proposal) => {
                if proposal.blockers.is_empty() && !proposal.projects.is_empty() {
                    if best
                        .as_ref()
                        .is_none_or(|current| proposal.cost < current.cost)
                    {
                        best = Some(proposal);
                    }
                } else {
                    reason = proposal.blockers.join(" · ");
                }
            }
            Err(error) => reason = error,
        }
    }
    best.ok_or(reason)
}

pub fn assessment(city: &City, size: usize) -> Option<Expansion> {
    if !city.founded || city.urban.sandbox {
        return None;
    }
    let tier = TIERS.iter().find(|tier| tier.size > size)?;
    let fee = ((tier.size * tier.size - size * size) as u64) * 250;
    let available = city.treasury.saturating_sub(city.committed);
    let tick = city.strategy.history.last().map_or(0, |day| day.tick);
    let operating = city.recent_operating_expenses(tick);
    let reserve = tier
        .reserve
        .max(operating.saturating_add(city.strategy.interest_due));
    let mut starter_budget = 100_000;
    let mut starter = None;
    let stable_days = city
        .strategy
        .history
        .iter()
        .rev()
        .take(tier.days)
        .take_while(|day| {
            day.residents >= tier.residents
                && day.occupied >= tier.occupied
                && day.employed >= tier.employed
                && day.service_percent >= tier.service
                && day.satisfaction >= tier.satisfaction
        })
        .count();
    let mut blockers = Vec::new();
    if city.territory_progress.pending.is_some() {
        blockers.push("Commission or cancel the reserved expansion first".into());
    }
    if !waste_stable(&city.territory_progress.waste) {
        blockers.push(format!("Confirm a stable seven-day waste backlog ({}/7 daily samples)", city.territory_progress.waste.len()));
    }
    if city.strategy.stage < tier.stage {
        blockers.push(format!("Reach {:?} rank", tier.stage));
    }
    if stable_days < tier.days {
        blockers.push(format!(
            "Meet the population, jobs, utility and satisfaction requirements for {} more days",
            tier.days - stable_days
        ));
    }
    if city
        .terrain
        .as_ref()
        .is_some_and(|terrain| !terrain.flooded.is_empty() || !terrain.closed.is_empty())
    {
        blockers.push("Recover flooded roads and buildings before expanding".into());
    }
    let treatment: u32 = city
        .utilities
        .waste
        .facilities
        .values()
        .filter(|plant| city.utilities.coverage[plant.site].supplied())
        .map(|plant| plant.capacity)
        .sum();
    let demand = city
        .strategy
        .history
        .last()
        .map_or(0, |day| day.residents.max(day.housing.saturating_mul(2)))
        .saturating_add(
            city.logistics
                .businesses
                .values()
                .map(|business| business.workers / 4)
                .sum::<u32>(),
        );
    let required_waste = u64::from(demand).saturating_mul(115).div_ceil(100);
    if u64::from(treatment) < required_waste {
        blockers.push(
            "Increase operating waste treatment and its 15% growth reserve before expanding".into(),
        );
    }
    if tier.stage >= Stage::Megacity && city.strategy.stage >= tier.stage {
        for kind in [
            crate::services::ServiceKind::School,
            crate::services::ServiceKind::Clinic,
        ] {
            if !city
                .services
                .facilities
                .values()
                .any(|facility| facility.kind == kind && facility.staffed_capacity > 0)
            {
                blockers.push(format!("Restore an operating {kind:?} before expanding"));
            }
        }
    }
    // The preliminary allowance is replaced by the actual infrastructure
    // assessment as soon as the population and service gates qualify.
    if city.strategy.stage >= tier.stage && stable_days >= tier.days && blockers.is_empty() {
        match starter_plan(city, size, tier.size, available) {
            Ok(plan) => {
                starter_budget = plan.cost;
                starter = Some(plan);
            }
            Err(error) => blockers.push(format!("Prepare a funded ring approach: {error}")),
        }
    }
    if available < fee.saturating_add(reserve).saturating_add(starter_budget) {
        blockers.push(format!("Expansion requires {} available credits including infrastructure and operating reserve", fee+reserve+starter_budget));
    }
    let mut developed = 0;
    let mut buildable = 0;
    for (id, site) in city.sites.iter().enumerate() {
        if city
            .terrain
            .as_ref()
            .is_none_or(|terrain| !terrain.cells[id].protected)
        {
            buildable += 1;
            if site.kind >= 0 || site.locked {
                developed += 1;
            }
        }
    }
    let growth = city.strategy.history.last().is_some_and(|d| {
        d.occupied * 100 >= d.housing.max(1) * 80 || d.employed * 100 < d.residents * 45
    });
    // High occupancy is also a useful forward signal: open a connected ring before housing is exhausted.
    let land_pressure = developed * 100 >= buildable.max(1) * 65 || growth;
    Some(Expansion {
        revision: city.revision,
        current: size,
        target: tier.size,
        fee,
        reserve,
        starter_budget,
        starter_assessed: starter.is_some(),
        available,
        stable_days,
        required_days: tier.days,
        required_stage: tier.stage,
        required_residents: tier.residents,
        required_occupied: tier.occupied,
        required_employed: tier.employed,
        required_service: tier.service,
        required_satisfaction: tier.satisfaction,
        land_pressure,
        blockers,
        starter_plan: starter,
    })
}

/// A single remapping of all dense indices. Geographic center and existing building IDs remain unchanged.
pub struct ResizeMap {
    pub old: usize,
    pub new: usize,
    pub sites: Vec<usize>,
    pub roads: Vec<usize>,
    nodes: Vec<Option<usize>>,
    pub old_base_nodes: usize,
    pub new_base_nodes: usize,
    pub old_base_links: usize,
    pub new_base_links: usize,
}
impl ResizeMap {
    pub fn new(old: usize, new: usize) -> Result<Self, String> {
        if old >= new || new > MAX_SIZE || !(new - old).is_multiple_of(4) {
            return Err("Expansion requires a centered, aligned street grid".into());
        }
        let offset = (new - old) / 2;
        let sites = (0..old * old)
            .map(|i| (i / old + offset) * new + i % old + offset)
            .collect();
        let a = Network::new(old);
        let b = Network::new(new);
        let mut by_point = BTreeMap::new();
        for (id, n) in b.nodes.iter().enumerate() {
            by_point.entry((n.pos.0, n.pos.1, n.circle)).or_insert(id);
        }
        let nodes: Vec<_> = a
            .nodes
            .iter()
            .map(|n| by_point.get(&(n.pos.0, n.pos.1, n.circle)).copied())
            .collect();
        let mut segments = BTreeMap::new();
        for (id, [x, y]) in crate::utilities::endpoints(new).into_iter().enumerate() {
            segments.insert((x, y), id);
        }
        let roads = crate::utilities::endpoints(old)
            .into_iter()
            .map(|[x, y]| {
                let node = |n: usize| {
                    (n / (old / 2) + offset / 2) * (new / 2) + n % (old / 2) + offset / 2
                };
                segments[&(node(x), node(y))]
            })
            .collect();
        Ok(Self {
            old,
            new,
            sites,
            roads,
            nodes,
            old_base_nodes: a.nodes.len(),
            new_base_nodes: b.nodes.len(),
            old_base_links: a.links.len(),
            new_base_links: b.links.len(),
        })
    }
    pub fn site(&self, id: usize) -> usize {
        self.sites[id]
    }
    pub fn road(&self, id: usize) -> usize {
        if id < self.roads.len() {
            self.roads[id]
        } else {
            crate::plan::segments(self.new) + id - self.roads.len()
        }
    }
    pub fn node_option(&self, id: usize) -> Option<usize> {
        if id >= self.old_base_nodes {
            Some(self.new_base_nodes + id - self.old_base_nodes)
        } else {
            self.nodes[id]
        }
    }
    pub fn node(&self, id: usize) -> usize {
        self.node_option(id).expect("unmapped operational junction")
    }
    pub fn remap_sites<T: Clone>(&self, source: &[T], default: T) -> Vec<T> {
        let mut result = vec![default; self.new * self.new];
        for (i, v) in source.iter().enumerate() {
            result[self.site(i)] = v.clone();
        }
        result
    }
    pub fn remap_roads<T: Clone>(&self, source: &[T], default: T) -> Vec<T> {
        let mut result = vec![default; crate::plan::segments(self.new)];
        for (i, v) in source.iter().enumerate() {
            result[self.road(i)] = v.clone();
        }
        result
    }
    pub fn sites_set(&self, source: &BTreeSet<usize>) -> BTreeSet<usize> {
        source.iter().map(|&i| self.site(i)).collect()
    }
    pub fn roads_set(&self, source: &BTreeSet<usize>) -> BTreeSet<usize> {
        source.iter().map(|&i| self.road(i)).collect()
    }
    pub fn corridor(&self, c: &mut crate::terrain::Corridor) {
        c.endpoints = c.endpoints.map(|i| self.node(i));
        for i in &mut c.reserved {
            *i = self.site(*i);
        }
    }
    pub fn site_opt(&self, value: &mut Option<usize>) {
        *value = value.map(|i| self.site(i));
    }
}

impl City {
    pub(crate) fn resize_territory(&mut self, map: &ResizeMap) {
        let blank = Site {
            kind: -1,
            levels: 1,
            locked: false,
            building: None,
            owner: None,
            condition: 100,
            service_jobs: 0,
        };
        self.sites = map.remap_sites(&self.sites, blank);
        for site in &mut self.sites {
            map.site_opt(&mut site.owner);
        }
        self.serviced = map.roads_set(&self.serviced);
        self.road_modes = map.remap_roads(&self.road_modes, 0);
        for h in &mut self.households {
            h.home = map.site(h.home);
        }
        for plan in &mut self.plans {
            for id in &mut plan.directive.zone {
                *id = map.site(*id);
            }
            for id in &mut plan.directive.roads {
                *id = map.road(*id);
            }
            map.site_opt(&mut plan.reserve);
            for project in &mut plan.projects {
                map.site_opt(&mut project.site);
                map.site_opt(&mut project.private_payer);
                for id in &mut project.roads {
                    *id = map.road(*id);
                }
                if let Some(stops) = &mut project.bus_stops {
                    *stops = stops.map(|id| map.node(id));
                }
                if let Some(c) = &mut project.corridor {
                    map.corridor(c);
                }
            }
        }
        self.logistics.businesses = std::mem::take(&mut self.logistics.businesses)
            .into_iter()
            .map(|(id, mut b)| {
                b.site = map.site(b.site);
                (map.site(id), b)
            })
            .collect();
        for s in &mut self.logistics.shipments {
            map.site_opt(&mut s.seller);
            map.site_opt(&mut s.buyer);
            map.site_opt(&mut s.waste_site);
            s.origin = map.node(s.origin);
            s.destination = map.node(s.destination);
        }
        for grid in [&mut self.utilities.power, &mut self.utilities.water] {
            grid.conduits = std::mem::take(&mut grid.conduits)
                .into_iter()
                .map(|(id, mut c)| {
                    c.segment = map.road(c.segment);
                    (map.road(id), c)
                })
                .collect();
            for source in &mut grid.sources {
                map.site_opt(&mut source.site);
                source.node = map.node(source.node);
            }
        }
        self.utilities.coverage = map.remap_sites(
            &self.utilities.coverage,
            crate::utilities::Service::default(),
        );
        self.utilities.waste.stored = map.remap_sites(&self.utilities.waste.stored, 0);
        self.utilities.waste.facilities = std::mem::take(&mut self.utilities.waste.facilities)
            .into_iter()
            .map(|(id, mut b)| {
                b.site = map.site(b.site);
                (map.site(id), b)
            })
            .collect();
        self.services.fields = map.remap_sites(
            &self.services.fields,
            crate::services::Environment {
                rent: 25,
                land_value: 100,
                ..Default::default()
            },
        );
        self.services.facilities = std::mem::take(&mut self.services.facilities)
            .into_iter()
            .map(|(id, mut b)| {
                b.site = map.site(b.site);
                (map.site(id), b)
            })
            .collect();
        for i in &mut self.services.incidents {
            i.site = map.site(i.site);
            map.site_opt(&mut i.station);
        }
        for route in &mut self.buses.routes {
            route.stops = route.stops.map(|i| map.node(i));
        }
        if let Some(terrain) = &mut self.terrain {
            let mut fresh = self
                .territory
                .as_ref()
                .filter(|t| t.surface_seed.is_some())
                .and_then(|t| survey_surface(map.new, t).ok())
                .unwrap_or_else(|| {
                    crate::terrain::Terrain::survey(map.new, terrain.seed, self.urban.survey)
                });
            for (id, cell) in terrain.cells.iter().enumerate() {
                fresh.cells[map.site(id)] = cell.clone();
            }
            for (id, road) in terrain.roads.iter().enumerate() {
                fresh.roads[map.road(id)] = road.clone();
            }
            fresh.corridors = std::mem::take(&mut terrain.corridors);
            for c in &mut fresh.corridors {
                map.corridor(c);
            }
            fresh.flooded = map.sites_set(&terrain.flooded);
            fresh.closed = map.roads_set(&terrain.closed);
            fresh.damaged_power = map.roads_set(&terrain.damaged_power);
            fresh.damaged_water = map.roads_set(&terrain.damaged_water);
            fresh.event = terrain.event;
            fresh.water_level = terrain.water_level;
            *terrain = fresh;
        }
        self.urban.resize_territory(map);
        self.events.resize_territory(map);
        self.specializations.resize_territory(map);
        self.revision += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn waste_gate_requires_a_complete_window_and_rejects_growing_backlog() {
        let mut days: Vec<_> = (1..=7).map(|day| WasteDay {
            tick: day * 3600,
            backlog: 100,
            generated: u64::from(day) * 120,
        }).collect();
        assert!(!waste_stable(&days[..6]));
        assert!(waste_stable(&days));
        days[6].backlog = 220;
        assert!(waste_stable(&days));
        days[6].backlog = 221;
        assert!(!waste_stable(&days));
    }

    #[test]
    fn reservation_intersection_handles_surface_seams_and_poles() {
        let east = 0.5 + std::f32::consts::PI / 0.65 - 0.01;
        let west = 0.5 - std::f32::consts::PI / 0.65 + 0.01;
        assert!(overlaps([east, 0.5], [west, 0.5]));
        let north = 0.5 - std::f32::consts::FRAC_PI_2 / 0.65 + 0.01;
        assert!(overlaps([0.5, north], [2.5, north]));
        assert!(!overlaps([0.5, 0.5], [2.5, 0.5]));
    }

    #[test]
    fn centered_tiers_preserve_coordinates_and_surveyed_surface() {
        let territory = Territory {
            body: "terra".into(),
            position: [0.24, 0.42],
            owner: "survey".into(),
            auto: false,
            revision: 0,
            surface_seed: Some(1842),
        };
        for (old, new) in [(12, 24), (24, 48), (48, 64), (64, 96), (96, 128)] {
            let map = ResizeMap::new(old, new).unwrap();
            let original = survey_surface(old, &territory).unwrap();
            let expanded = survey_surface(new, &territory).unwrap();
            assert_eq!(
                map.sites.iter().copied().collect::<BTreeSet<_>>().len(),
                old * old
            );
            for (site, cell) in original.cells.iter().enumerate() {
                let fresh = &expanded.cells[map.site(site)];
                assert_eq!(
                    (cell.elevation, cell.water, cell.protected, cell.floodplain),
                    (
                        fresh.elevation,
                        fresh.water,
                        fresh.protected,
                        fresh.floodplain
                    )
                );
            }
            for (road, profile) in original.roads.iter().enumerate() {
                assert_eq!(&expanded.roads[map.road(road)], profile);
            }
        }
    }
}
