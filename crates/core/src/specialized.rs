use crate::{
    management::{City, Status},
    roads::Network,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, BTreeSet},
    sync::OnceLock,
};

/// Requirements are the catalog's intended operating prerequisites, separate from
/// construction and the underlying generic land-use role.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
pub struct Requirements {
    pub id: usize,
    pub operation: Option<String>,
    pub power: bool,
    pub water: bool,
    pub road: bool,
    pub staff: bool,
    pub extra: String,
    pub mechanic: String,
}
pub fn requirements(id: usize) -> Option<&'static Requirements> {
    static CATALOG: OnceLock<Vec<Requirements>> = OnceLock::new();
    CATALOG
        .get_or_init(|| {
            serde_json::from_str(include_str!("../../../src/architecture-requirements.json"))
                .expect("architecture requirements")
        })
        .get(id)
        .filter(|entry| entry.id == id)
}

#[derive(Clone, Copy, Debug)]
pub struct VisitSpec {
    pub duration: u32,
    pub fee: u64,
    pub slots: u32,
    pub skill: u16,
    pub health: u8,
    pub satisfaction: u8,
    pub schedule: u32,
}
pub(crate) fn visit_spec(operation: &str) -> Option<VisitSpec> {
    let (duration, fee, slots, skill, health, satisfaction, schedule) = match operation {
        "arena" => (240, 9, 24, 0, 0, 10, 2),
        "library" => (120, 0, 12, 2, 0, 3, 1),
        "theatre" => (180, 7, 20, 1, 0, 8, 2),
        "planetarium" => (150, 5, 16, 3, 0, 5, 1),
        "chapel" => (90, 0, 12, 0, 0, 7, 1),
        "festival" => (270, 6, 32, 0, 0, 13, 3),
        "snow_resort" => (300, 10, 14, 0, 4, 10, 1),
        "hotel" => (1800, 20, 10, 0, 3, 8, 1),
        "monastery" => (240, 0, 10, 1, 1, 9, 2),
        "concert_hall" => (210, 11, 20, 1, 0, 12, 2),
        "inn" => (1200, 8, 6, 0, 2, 5, 1),
        "hologram_theater" => (120, 8, 18, 1, 0, 9, 1),
        "museum" => (150, 5, 18, 3, 0, 5, 1),
        "thermal_baths" => (180, 7, 12, 0, 8, 7, 1),
        "cinema" => (180, 7, 24, 0, 0, 8, 1),
        "racetrack" => (240, 12, 24, 0, 0, 12, 3),
        "aquarium" => (150, 6, 16, 2, 0, 6, 1),
        "temple" => (120, 0, 16, 0, 0, 8, 1),
        "diner" => (90, 8, 12, 0, 3, 6, 1),
        "bank" => (60, 0, 10, 0, 0, 2, 1),
        "financial_center" => (90, 0, 20, 0, 0, 3, 1),
        "council" => (120, 0, 12, 0, 0, 4, 1),
        "civic_hall" => (90, 0, 24, 0, 0, 4, 1),
        "court" => (180, 0, 12, 0, 0, 3, 1),
        "market_bridge" => (90, 3, 16, 0, 0, 6, 1),
        _ => return None,
    };
    Some(VisitSpec {
        duration,
        fee,
        slots,
        skill,
        health,
        satisfaction,
        schedule,
    })
}
pub fn production_spec(operation: &str) -> Option<(Resource, Option<Resource>, u64)> {
    use Resource::*;
    match operation {
        "refinery" => Some((Fuel, None, 2)),
        "algae" => Some((Algae, None, 1)),
        "robot_factory" => Some((Robots, Some(Electronics), 2)),
        "mine" => Some((Raw, None, 0)),
        "floating_farm" | "farm" => Some((Food, None, 1)),
        "electronics_factory" => Some((Electronics, None, 2)),
        "industrial_research" => Some((Research, None, 1)),
        "data_center" => Some((Research, Some(Electronics), 0)),
        "technology_plant" => Some((Technology, Some(Electronics), 2)),
        "biotech" => Some((Biotech, Some(Algae), 1)),
        _ => None,
    }
}
fn accepts_input(operation: &str, resource: Resource) -> bool {
    production_spec(operation).is_some_and(|(_, input, _)| input == Some(resource))
        || (operation == "technology_plant" && resource == Resource::Robots)
        || (resource == Resource::Fuel
            && matches!(
                operation,
                "fuel_depot" | "skyport" | "shuttle_dock" | "airship_dock" | "ferry"
            ))
        || (resource == Resource::Food
            && matches!(operation, "diner" | "hotel" | "inn" | "snow_resort"))
}
pub fn consumer_market(operation: &str) -> bool {
    matches!(
        operation,
        "diner" | "mixed_use" | "market_bridge" | "hotel" | "inn" | "snow_resort"
    )
}
fn implemented(operation: &str) -> bool {
    visit_spec(operation).is_some()
        || production_spec(operation).is_some()
        || matches!(
            operation,
            "mixed_use"
                | "trading_warehouse"
                | "distribution_warehouse"
                | "fuel_depot"
                | "telecom_relay"
                | "broadcast"
                | "data_center"
                | "civil_defense"
                | "rain_harvesting"
                | "tidal_gate"
                | "dam"
                | "bus_terminal"
                | "interchange"
                | "battery"
                | "weather_observatory"
                | "wayfinding"
                | "bridge"
                | "skyport"
                | "lighthouse"
                | "elevated_crossing"
                | "rail_station"
                | "shuttle_dock"
                | "y_bridge"
                | "cable_car"
                | "vertical_lift"
                | "airship_dock"
                | "charging_station"
                | "tunnel"
                | "ferry"
                | "walkway"
        )
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Resource {
    Food,
    Fuel,
    Algae,
    Robots,
    Raw,
    Electronics,
    Technology,
    Biotech,
    Research,
    Charge,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Delivery {
    pub from: usize,
    pub to: usize,
    pub origin_building: String,
    pub destination_building: String,
    pub resource: Resource,
    pub quantity: u64,
    pub arrives: u32,
    pub route: Option<crate::specialized_mobility::RouteKey>,
}
#[derive(Serialize, Deserialize)]
struct LegacyDelivery {
    from: usize,
    to: usize,
    origin_building: String,
    destination_building: String,
    resource: Resource,
    quantity: u64,
    arrives: u32,
}
impl From<LegacyDelivery> for Delivery {
    fn from(old: LegacyDelivery) -> Self {
        Self {
            from: old.from,
            to: old.to,
            origin_building: old.origin_building,
            destination_building: old.destination_building,
            resource: old.resource,
            quantity: old.quantity,
            arrives: old.arrives,
            route: None,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Facility {
    pub design: usize,
    pub building: String,
    pub operation: String,
    pub active: bool,
    pub blocked: String,
    pub staff: u32,
    pub slots: u32,
    pub bookings: u32,
    pub visits: u64,
    pub fees: u64,
    pub borrowed: u64,
    pub returned: u64,
    pub books: BTreeMap<usize, u32>,
    pub deposits: BTreeMap<usize, u64>,
    pub deposited: u64,
    pub withdrawn: u64,
    pub sessions: u64,
    pub session_day: Option<u32>,
    pub stock: BTreeMap<Resource, u64>,
    pub produced: u64,
    pub consumed: u64,
    pub received: u64,
    pub delivered: u64,
    pub remaining_deposit: u64,
    pub deposit_initialized: bool,
    pub covered: Vec<usize>,
    pub source_id: Option<u64>,
}
impl Facility {
    fn new(design: usize, building: String, operation: String) -> Self {
        Self {
            design,
            building,
            operation,
            active: false,
            blocked: "Awaiting operational assessment".into(),
            staff: 0,
            slots: 0,
            bookings: 0,
            visits: 0,
            fees: 0,
            borrowed: 0,
            returned: 0,
            books: BTreeMap::new(),
            deposits: BTreeMap::new(),
            deposited: 0,
            withdrawn: 0,
            sessions: 0,
            session_day: None,
            stock: BTreeMap::new(),
            produced: 0,
            consumed: 0,
            received: 0,
            delivered: 0,
            remaining_deposit: 0,
            deposit_initialized: false,
            covered: vec![],
            source_id: None,
        }
    }
    pub fn duration(&self) -> u32 {
        visit_spec(&self.operation).map_or(60, |v| v.duration)
    }
    pub fn visit(&self) -> Option<VisitSpec> {
        if self.active {
            visit_spec(&self.operation)
        } else {
            None
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Specializations {
    pub facilities: BTreeMap<usize, Facility>,
    pub deliveries: Vec<Delivery>,
    pub transit_losses: u64,
    pub mobility: crate::specialized_mobility::Mobility,
    pub civic: crate::specialized_civic::Civic,
}
impl Specializations {
    pub(crate) fn resize_territory(&mut self,map:&crate::territory::ResizeMap) {
        self.facilities=std::mem::take(&mut self.facilities).into_iter().map(|(id,mut facility)| {
            for site in &mut facility.covered{*site=map.site(*site);}
            (map.site(id),facility)
        }).collect();
        for delivery in &mut self.deliveries {
            delivery.from=map.site(delivery.from);delivery.to=map.site(delivery.to);
            if let Some(key)=&mut delivery.route{key.resize_territory(map);}
        }
        self.mobility.resize_territory(map);
        for case in &mut self.civic.cases{case.home=map.site(case.home);}
        for (_,site) in &mut self.civic.policy_reviews{*site=map.site(*site);}
        self.civic.business_loans=std::mem::take(&mut self.civic.business_loans).into_iter().map(|(id,mut loan)|{loan.creditor=map.site(loan.creditor);(map.site(id),loan)}).collect();
    }
}
#[derive(Serialize, Deserialize)]
pub struct LegacySpecializations {
    facilities: BTreeMap<usize, Facility>,
    deliveries: Vec<LegacyDelivery>,
    transit_losses: u64,
}
pub type LegacySnapshot = BTreeMap<String, LegacySpecializations>;
impl From<LegacySpecializations> for Specializations {
    fn from(old: LegacySpecializations) -> Self {
        Self {
            facilities: old.facilities,
            deliveries: old.deliveries.into_iter().map(Into::into).collect(),
            transit_losses: old.transit_losses,
            ..Self::default()
        }
    }
}
impl Specializations {
    pub fn is_empty(&self) -> bool {
        self.facilities.is_empty()
            && self.deliveries.is_empty()
            && self.transit_losses == 0
            && self.mobility == crate::specialized_mobility::Mobility::default()
            && self.civic == crate::specialized_civic::Civic::default()
    }
}
#[derive(Clone, Copy, Debug, Default)]
pub struct VisitEffect {
    pub skill: u16,
    pub health: u8,
    pub satisfaction: u8,
}

impl City {
    /// Only a complete project whose building identity still owns the site
    /// can activate a specialization. Older save files reconstruct these
    /// records after loading their original construction plans.
    pub fn sync_specializations(&mut self) {
        let mut complete = BTreeMap::new();
        for plan in &self.plans {
            let Some(id) = plan
                .directive
                .area
                .id
                .strip_prefix("free-placement/design/")
                .and_then(|id| id.parse::<usize>().ok())
            else {
                continue;
            };
            let Some(spec) = requirements(id) else {
                continue;
            };
            let Some(operation) = &spec.operation else {
                continue;
            };
            for project in &plan.projects {
                if project.status != Status::Complete {
                    continue;
                }
                let Some(site) = project.site else { continue };
                let Some(building) = self.sites.get(site).and_then(|site| site.building.as_ref())
                else {
                    continue;
                };
                if *building == format!("{}/project/{}", self.id, project.id) {
                    complete.insert(site, (id, building.clone(), operation.clone()));
                }
            }
        }
        self.specializations.facilities.retain(|site, old| {
            complete
                .get(site)
                .is_some_and(|(id, building, _)| *id == old.design && *building == old.building)
        });
        self.specializations.mobility.routes.retain(|route| {
            self.specializations
                .facilities
                .contains_key(&route.key.site)
                && route
                    .key
                    .peer
                    .is_none_or(|site| self.specializations.facilities.contains_key(&site))
        });
        for (site, (id, building, operation)) in complete {
            // Saves made before the warehouse role correction still contain
            // the old Workshop kind. Keep stock, cash and every job identity.
            if matches!(
                operation.as_str(),
                "trading_warehouse" | "distribution_warehouse"
            ) && self.sites[site].kind == 3
            {
                self.sites[site].kind = 10;
                if let Some(business) = self.logistics.businesses.get_mut(&site) {
                    business.kind = crate::logistics::BusinessKind::Warehouse;
                }
            }
            if operation == "mixed_use" && self.sites[site].kind == 0 {
                self.sites[site].service_jobs = 8 * u32::from(self.sites[site].levels);
            }
            if implemented(&operation)
                && self.sites[site].jobs() == 0
                && requirements(id).is_some_and(|r| r.staff)
            {
                self.sites[site].service_jobs = 2;
            }
            if operation == "battery" && !self.specializations.facilities.contains_key(&site) {
                for source in self
                    .utilities
                    .power
                    .sources
                    .iter_mut()
                    .filter(|source| source.site == Some(site))
                {
                    source.capacity = 0;
                    source.storage = 0;
                    source.storage_limit = 120;
                }
            }
            if operation == "charging_station" {
                // This design consumes grid power instead of producing it.
                for source in self
                    .utilities
                    .power
                    .sources
                    .iter_mut()
                    .filter(|source| source.site == Some(site))
                {
                    source.capacity = 0;
                    source.storage = 0;
                    source.storage_limit = 0;
                    source.open = false;
                }
            }
            if operation == "dam" && !self.specializations.facilities.contains_key(&site) {
                for source in self
                    .utilities
                    .water
                    .sources
                    .iter_mut()
                    .filter(|source| source.site == Some(site))
                {
                    source.capacity = 0;
                    source.open = false;
                }
            }
            self.specializations
                .facilities
                .entry(site)
                .or_insert_with(|| Facility::new(id, building, operation));
        }
    }
    pub fn specialty_job_capacity(&self, site: usize, ordinary: u32) -> u32 {
        self.specializations
            .facilities
            .get(&site)
            .map_or(ordinary, |facility| {
                if ordinary == 0
                    && implemented(&facility.operation)
                    && requirements(facility.design).is_some_and(|r| r.staff)
                {
                    2
                } else {
                    ordinary
                }
            })
    }
    pub fn update_specialty_availability(
        &mut self,
        size: usize,
        net: &Network,
        assigned: &[u32],
        tick: u32,
    ) {
        let sites: Vec<_> = self.specializations.facilities.keys().copied().collect();
        for site in sites {
            let node = self.site_node(site, size);
            let access = net
                .nodes
                .get(node)
                .is_some_and(|n| !n.outgoing.is_empty() && !n.incoming.is_empty());
            let (x, y) = (site % size, site / size);
            let waterfront = self.terrain.as_ref().is_some_and(|terrain| {
                (y.saturating_sub(2)..=(y + 2).min(size - 1)).any(|py| {
                    (x.saturating_sub(2)..=(x + 2).min(size - 1)).any(|px| {
                        px.abs_diff(x) + py.abs_diff(y) <= 2 && terrain.cells[py * size + px].water
                    })
                })
            });
            let bus_routes = self
                .buses
                .routes
                .iter()
                .filter(|route| route.stops.contains(&node) && !route.blocked);
            let route_count = bus_routes.clone().count();
            let specialist_routes = self
                .specializations
                .mobility
                .routes
                .iter()
                .filter(|r| r.key.nodes.contains(&node))
                .count();
            let specialist_capacity = self
                .specializations
                .mobility
                .routes
                .iter()
                .filter(|r| r.key.nodes.contains(&node))
                .map(|r| r.capacity)
                .sum::<u32>();
            let bus_capacity = bus_routes
                .clone()
                .map(|route| route.capacity as u32)
                .sum::<u32>();
            let bus_trips = bus_routes.map(|route| route.completed).sum::<u64>();
            let facility = self.specializations.facilities.get_mut(&site).unwrap();
            let spec = requirements(facility.design).expect("validated design");
            debug_assert_eq!(spec.mechanic != "planned", implemented(&facility.operation));
            facility.staff = assigned.get(site).copied().unwrap_or(0);
            let coverage = &self.utilities.coverage[site];
            let unmet = if !implemented(&facility.operation) {
                "Specialized operation planned"
            } else if self.sites[site].condition < 50 {
                "Building condition below 50%"
            } else if spec.power
                && facility.operation != "battery"
                && (coverage.power_demand == 0 || coverage.power < coverage.power_demand)
            {
                "Electricity unavailable"
            } else if spec.water
                && (coverage.water_demand == 0 || coverage.water < coverage.water_demand)
            {
                "Water unavailable"
            } else if spec.road && !access {
                "No two-way street access"
            } else if spec.staff && facility.staff == 0 {
                "No assigned workers"
            } else if matches!(facility.operation.as_str(), "dam" | "tidal_gate") && !waterfront {
                "Requires an adjacent surveyed waterway"
            } else if facility.operation == "floating_farm" && !waterfront {
                "Requires a surveyed waterfront"
            } else if facility.operation == "farm"
                && self.terrain.as_ref().is_some_and(|t| {
                    let cell = &t.cells[site];
                    cell.water || cell.protected || cell.elevation > 7
                })
            {
                "Requires cultivable terrain"
            } else if facility.operation == "bus_terminal" && route_count == 0 {
                "Requires a commissioned bus route at this terminal"
            } else if facility.operation == "interchange" && route_count + specialist_routes < 2 {
                "Requires two connected public transport routes at this interchange"
            } else if facility.operation == "diner"
                && facility.stock.get(&Resource::Food).copied().unwrap_or(0) == 0
                && self
                    .logistics
                    .businesses
                    .get(&site)
                    .is_none_or(|b| b.goods == 0)
            {
                "No food goods in stock"
            } else {
                ""
            };
            facility.active = unmet.is_empty();
            facility.blocked = unmet.into();
            if matches!(facility.operation.as_str(), "bus_terminal" | "interchange") {
                facility.slots = if facility.active {
                    bus_capacity
                        + if facility.operation == "interchange" {
                            specialist_capacity
                        } else {
                            0
                        }
                } else {
                    0
                };
                if facility.operation == "bus_terminal" {
                    facility.visits = bus_trips;
                }
            }
            if let Some(visit) = visit_spec(&facility.operation) {
                facility.slots = if facility.active && (tick / 3600).is_multiple_of(visit.schedule)
                {
                    visit.slots
                } else {
                    0
                };
                if facility.slots > 0 && facility.session_day != Some(tick / 3600) {
                    facility.sessions += 1;
                    facility.session_day = Some(tick / 3600);
                }
            }
        }
        if self.specializations.facilities.values().any(|f| {
            crate::specialized_mobility::Mode::is_transport(&f.operation)
                || f.operation == "lighthouse"
        }) || !self.specializations.mobility.routes.is_empty()
        {
            self.refresh_specialty_mobility(size, net);
        }
    }
    /// Rain collection and dams use the same authoritative distribution network
    /// as commissioned pumping stations. A dry collection source retains its
    /// existing stored water; its capacity is never treated as infinite.
    pub fn operate_specialty_water(&mut self, size: usize, tick: u32) {
        let topology = self.utility_topology(size);
        let seed = self.terrain.as_ref().map_or(1842, |terrain| terrain.seed);
        let day = tick / 3600;
        let raining = self.events.weather().map_or(
            (day.wrapping_mul(2654435761) ^ seed).rotate_left(9) % 5 < 2,
            |weather| {
                matches!(
                    weather,
                    crate::events::Kind::LightRain
                        | crate::events::Kind::HeavyRain
                        | crate::events::Kind::Thunderstorm
                )
            },
        );
        for (&site, facility) in &mut self.specializations.facilities {
            if !matches!(facility.operation.as_str(), "rain_harvesting" | "dam") {
                continue;
            }
            if facility.source_id.is_none() {
                facility.source_id = self
                    .utilities
                    .water
                    .sources
                    .iter()
                    .find(|source| source.site == Some(site))
                    .map(|source| source.id);
                if facility.source_id.is_none() {
                    self.utilities.commission_one_topology(
                        crate::utilities::Utility::Water,
                        &topology,
                        Some(site),
                        &[],
                        1,
                    );
                    let source = self.utilities.water.sources.last().unwrap();
                    facility.source_id = Some(source.id);
                }
            }
            if let Some(source) = self
                .utilities
                .water
                .sources
                .iter_mut()
                .find(|source| Some(source.id) == facility.source_id)
            {
                source.storage_limit = if facility.operation == "dam" { 180 } else { 40 };
                source.capacity = if !facility.active {
                    0
                } else if facility.operation == "dam" {
                    85
                } else if raining {
                    18
                } else {
                    0
                };
                source.open = facility.active;
            }
        }
    }

    pub fn flood_protection(&self, size: usize) -> std::collections::BTreeSet<usize> {
        let mut protected = std::collections::BTreeSet::new();
        for (&site, facility) in &self.specializations.facilities {
            if !facility.active || !matches!(facility.operation.as_str(), "dam" | "tidal_gate") {
                continue;
            }
            let radius = if facility.operation == "dam" { 3 } else { 2 };
            let (x, y) = (site % size, site / size);
            for py in y.saturating_sub(radius)..=(y + radius).min(size - 1) {
                for px in x.saturating_sub(radius)..=(x + radius).min(size - 1) {
                    if px.abs_diff(x) + py.abs_diff(y) <= radius {
                        protected.insert(py * size + px);
                    }
                }
            }
        }
        protected
    }
    pub fn wayfinding_at(&self, node: usize, size: usize) -> Option<usize> {
        self.specializations
            .facilities
            .iter()
            .find_map(|(&site, facility)| {
                (facility.operation == "wayfinding"
                    && facility.active
                    && self.site_node(site, size) == node)
                    .then_some(site)
            })
    }
    pub fn specialty_visit_duration(&self, site: usize) -> Option<u32> {
        self.specializations
            .facilities
            .get(&site)
            .filter(|f| visit_spec(&f.operation).is_some())
            .map(Facility::duration)
    }
    /// Completion is invoked only after the existing real resident trip reaches
    /// the commissioned facility and completes its scheduled stay.
    #[cfg(test)]
    pub fn finish_specialty_visit(
        &mut self,
        site: usize,
        visitor: usize,
        balance: &mut i64,
        tick: u32,
    ) -> Option<VisitEffect> {
        self.finish_specialty_visit_from(site, visitor, None, balance, tick)
    }
    pub fn finish_specialty_visit_from(
        &mut self,
        site: usize,
        visitor: usize,
        home: Option<usize>,
        balance: &mut i64,
        tick: u32,
    ) -> Option<VisitEffect> {
        let f = self.specializations.facilities.get_mut(&site)?;
        let spec = f.visit()?;
        let operation = f.operation.clone();
        if f.operation == "bank" || f.operation == "financial_center" {
            // Deposits are held in a finite business account and recorded as a
            // household liability. Withdrawals cannot spend unavailable cash.
            if let Some(business) = self.logistics.businesses.get_mut(&site) {
                let existing = f.deposits.get(&visitor).copied().unwrap_or(0);
                if existing > 0 && *balance < 50 {
                    let amount = existing.min(business.balance);
                    business.balance -= amount;
                    *balance += amount as i64;
                    if amount == existing {
                        f.deposits.remove(&visitor);
                    } else {
                        f.deposits.insert(visitor, existing - amount);
                    }
                    f.withdrawn += amount;
                    self.economy
                        .post(tick, &format!("business/{site}"), "households", amount);
                } else if *balance >= 75 {
                    let amount = (*balance as u64 / 10).min(30);
                    *balance -= amount as i64;
                    business.balance += amount;
                    *f.deposits.entry(visitor).or_default() += amount;
                    f.deposited += amount;
                    self.economy
                        .post(tick, "households", &format!("business/{site}"), amount);
                }
            }
        } else {
            if *balance < spec.fee as i64 {
                return None;
            }
            if matches!(
                f.operation.as_str(),
                "diner" | "market_bridge" | "hotel" | "inn" | "snow_resort"
            ) {
                let food = f.stock.entry(Resource::Food).or_default();
                if f.operation != "market_bridge" && *food > 0 {
                    *food -= 1;
                    f.consumed += 1;
                } else if let Some(business) = self.logistics.businesses.get_mut(&site) {
                    if business.goods == 0 {
                        return None;
                    }
                    business.goods -= 1;
                    business.sold += 1;
                    self.logistics.goods_sold += 1;
                } else if matches!(f.operation.as_str(), "diner" | "market_bridge") {
                    return None;
                }
            }
            *balance -= spec.fee as i64;
            if let Some(business) = self.logistics.businesses.get_mut(&site) {
                business.balance += spec.fee;
                self.economy
                    .post(tick, "households", &format!("business/{site}"), spec.fee);
            } else {
                self.treasury += spec.fee;
                self.economy.post(tick, "households/public service fees", "treasury", spec.fee);
            }
            self.economy.cash_feedback.record(tick, site, crate::cash_feedback::CashKind::Received, spec.fee);
            f.fees += spec.fee;
        }
        if f.operation == "library" {
            if f.books.remove(&visitor).is_some() {
                f.returned += 1;
            } else if f.books.len() < 30 {
                f.books.insert(visitor, tick.saturating_add(7200));
                f.borrowed += 1;
            }
        }
        f.visits += 1;
        f.bookings = f.bookings.saturating_sub(1);
        if matches!(operation.as_str(), "bank" | "financial_center") {
            self.operate_household_credit(site, visitor, balance, tick);
        }
        if matches!(operation.as_str(), "council" | "court" | "civic_hall") {
            if let Some(home) = home {
                self.process_civic_visit(site, visitor, home, balance, tick, &operation);
            }
        }
        Some(VisitEffect {
            skill: spec.skill,
            health: spec.health,
            satisfaction: spec.satisfaction,
        })
    }
    /// Real daily specialist production consumes existing raw inputs, and
    /// explicit stock is retained until a reachable buyer or consumer needs it.
    pub fn operate_specialty_production(
        &mut self,
        size: usize,
        net: &Network,
        attendance: &BTreeMap<usize, u64>,
        tick: u32,
    ) {
        if self.specializations.is_empty() {
            return;
        }
        let previous = std::mem::take(&mut self.specializations.deliveries);
        for mut shipment in previous {
            if shipment.arrives > tick {
                self.specializations.deliveries.push(shipment);
                continue;
            }
            let valid_destination = self
                .sites
                .get(shipment.to)
                .and_then(|s| s.building.as_ref())
                .is_some_and(|id| *id == shipment.destination_building);
            if !valid_destination {
                if let Some(origin) = self
                    .specializations
                    .facilities
                    .get_mut(&shipment.from)
                    .filter(|f| f.building == shipment.origin_building)
                {
                    *origin.stock.entry(shipment.resource).or_default() += shipment.quantity;
                } else {
                    self.specializations.transit_losses += shipment.quantity;
                }
                continue;
            }
            let from = self.site_node(shipment.from, size);
            let to = self.site_node(shipment.to, size);
            if shipment.route.is_none()
                && !net
                    .round_trip_reachable(from)
                    .get(to)
                    .copied()
                    .unwrap_or(false)
            {
                shipment.arrives = tick.saturating_add(3600);
                self.specializations.deliveries.push(shipment);
                continue;
            }
            if let Some(origin) = self
                .specializations
                .facilities
                .get_mut(&shipment.from)
                .filter(|f| f.building == shipment.origin_building)
            {
                origin.delivered += shipment.quantity;
            }
            if let Some(route) = &shipment.route {
                if let Some(r) = self
                    .specializations
                    .mobility
                    .routes
                    .iter_mut()
                    .find(|r| &r.key == route)
                {
                    r.cargo += shipment.quantity;
                }
                for site in [Some(route.site), route.peer].into_iter().flatten() {
                    if let Some(f) = self.specializations.facilities.get_mut(&site) {
                        f.delivered += shipment.quantity;
                    }
                }
            }
            if let Some(destination) = self.specializations.facilities.get_mut(&shipment.to) {
                *destination.stock.entry(shipment.resource).or_default() += shipment.quantity;
                destination.received += shipment.quantity;
            } else if let Some(business) = self.logistics.businesses.get_mut(&shipment.to) {
                match shipment.resource {
                    Resource::Raw => business.raw += shipment.quantity,
                    _ => {
                        business.goods += shipment.quantity;
                        self.logistics.goods_produced += shipment.quantity;
                    }
                }
            } else {
                self.specializations.transit_losses += shipment.quantity;
            }
        }
        let connected: BTreeSet<usize> = self
            .specializations
            .facilities
            .values()
            .filter(|f| f.active && f.operation == "telecom_relay")
            .flat_map(|f| f.covered.iter().copied())
            .collect();
        for (&site, f) in &mut self.specializations.facilities {
            let Some((output, ingredient, raw_cost)) = production_spec(&f.operation) else {
                continue;
            };
            let workers = attendance.get(&site).copied().unwrap_or(0) / 900;
            if !f.active || workers == 0 {
                continue;
            }
            if matches!(
                f.operation.as_str(),
                "farm" | "floating_farm" | "algae" | "biotech"
            ) {
                let day = tick / 3600;
                let first = *f.session_day.get_or_insert(day);
                if day.saturating_sub(first) < 2 {
                    continue;
                }
                f.session_day = Some(day);
                f.sessions += 1;
            }
            let current = f.stock.get(&output).copied().unwrap_or(0);
            let effective = workers
                + (if connected.contains(&site) {
                    workers / 4
                } else {
                    0
                });
            let mut quantity = effective.min(24).min(256u64.saturating_sub(current));
            if let Some(ingredient) = ingredient {
                quantity = quantity.min(f.stock.get(&ingredient).copied().unwrap_or(0));
            }
            if f.operation == "technology_plant" {
                quantity = quantity.min(f.stock.get(&Resource::Robots).copied().unwrap_or(0));
            }
            if f.operation == "mine" {
                if !f.deposit_initialized {
                    let deposit = self.terrain.as_ref().map_or(300, |terrain| {
                        let cell = &terrain.cells[site];
                        if cell.water || cell.floodplain {
                            0
                        } else {
                            u64::from(cell.elevation) * 150
                        }
                    });
                    f.remaining_deposit = deposit;
                    f.deposit_initialized = true;
                }
                quantity = quantity.min(f.remaining_deposit);
                f.remaining_deposit -= quantity;
            } else {
                let Some(business) = self.logistics.businesses.get_mut(&site) else {
                    continue;
                };
                if let Some(limited) = business.raw.checked_div(raw_cost) {
                    quantity = quantity.min(limited);
                    business.raw -= quantity * raw_cost;
                    self.logistics.raw_consumed += quantity * raw_cost;
                }
                business.workers = workers.min(u32::MAX as u64) as u32;
                business.produced += quantity;
                if let Some(ingredient) = ingredient {
                    *f.stock.entry(ingredient).or_default() -= quantity;
                    f.consumed += quantity;
                }
                if f.operation == "technology_plant" {
                    *f.stock.entry(Resource::Robots).or_default() -= quantity;
                    f.consumed += quantity;
                }
            }
            f.produced += quantity;
            *f.stock.entry(output).or_default() += quantity;
        }
        // Bounded point-to-point cargo orders use the same commissioned surface
        // network. Stock stays reserved in transit and retries closed routes.
        let mut orders = vec![];
        for (&site, f) in &self.specializations.facilities {
            let resource = if f.operation == "fuel_depot" {
                Resource::Fuel
            } else {
                let Some((resource, _, _)) = production_spec(&f.operation) else {
                    continue;
                };
                resource
            };
            let quantity = f.stock.get(&resource).copied().unwrap_or(0).min(12);
            if quantity == 0 {
                continue;
            }
            let from = self.site_node(site, size);
            let accessible = net.round_trip_reachable(from);
            let specialist = self
                .specializations
                .facilities
                .iter()
                .filter(|(&target, other)| {
                    target != site
                        && accepts_input(&other.operation, resource)
                        && !(f.operation == "fuel_depot" && other.operation == "fuel_depot")
                        && (f.operation == "fuel_depot"
                            || other.operation == "fuel_depot"
                            || resource != Resource::Fuel)
                        && other.stock.get(&resource).copied().unwrap_or(0) < 100
                        && (accessible
                            .get(self.site_node(target, size))
                            .copied()
                            .unwrap_or(false)
                            || self
                                .specialty_freight_route(
                                    from,
                                    self.site_node(target, size),
                                    quantity,
                                    net,
                                )
                                .is_some())
                })
                .min_by_key(|(&target, _)| target.abs_diff(site))
                .map(|(&target, _)| target);
            let destination = specialist.or_else(|| {
                if matches!(
                    resource,
                    Resource::Fuel | Resource::Research | Resource::Algae | Resource::Electronics
                ) {
                    return None;
                }
                let kind = if resource == Resource::Raw {
                    crate::logistics::BusinessKind::Workshop
                } else {
                    crate::logistics::BusinessKind::Market
                };
                self.logistics
                    .businesses
                    .iter()
                    .filter(|(&target, b)| {
                        target != site
                            && b.kind == kind
                            && (if resource == Resource::Raw {
                                b.raw < 100
                            } else {
                                b.goods < 80
                            })
                            && !self.specializations.facilities.contains_key(&target)
                            && (accessible
                                .get(self.site_node(target, size))
                                .copied()
                                .unwrap_or(false)
                                || self
                                    .specialty_freight_route(
                                        from,
                                        self.site_node(target, size),
                                        quantity,
                                        net,
                                    )
                                    .is_some())
                    })
                    .min_by_key(|(&target, _)| target.abs_diff(site))
                    .map(|(&target, _)| target)
            });
            if let Some(to) = destination {
                if self.specializations.deliveries.len() + orders.len() >= 512 {
                    break;
                }
                let target = self.site_node(to, size);
                let transport = self.specialty_freight_route(from, target, quantity, net);
                let mut path = vec![];
                let costs: Vec<_> = net.links.iter().map(|link| link.cost).collect();
                let road = crate::roads::Router::new(net.nodes.len())
                    .route(net, from, target, &costs, &mut path)
                    .then(|| {
                        path.iter()
                            .map(|&edge| net.links[edge].cost)
                            .sum::<u32>()
                            .saturating_mul(4)
                            .max(60)
                    });
                let (travel, route) = match (transport, road) {
                    (Some((travel, key)), road) if road.is_none_or(|r| travel < r) => {
                        (travel, Some(key))
                    }
                    (_, Some(road)) => (road, None),
                    _ => continue,
                };
                orders.push(Delivery {
                    from: site,
                    to,
                    origin_building: f.building.clone(),
                    destination_building: self.sites[to]
                        .building
                        .clone()
                        .expect("commissioned destination"),
                    resource,
                    quantity,
                    arrives: tick.saturating_add(travel),
                    route,
                });
            }
        }
        for order in orders {
            if let Some(key) = &order.route {
                let reserved = self
                    .specializations
                    .deliveries
                    .iter()
                    .filter(|d| d.route.as_ref() == Some(key))
                    .map(|d| d.quantity)
                    .sum::<u64>();
                let cap = self
                    .specializations
                    .mobility
                    .routes
                    .iter()
                    .find(|route| &route.key == key)
                    .map_or(0, |r| u64::from(r.cargo_capacity));
                if reserved + order.quantity > cap || !self.reserve_specialty_freight_fuel(key) {
                    continue;
                }
            }
            if let Some(f) = self.specializations.facilities.get_mut(&order.from) {
                *f.stock.entry(order.resource).or_default() -= order.quantity;
                self.specializations.deliveries.push(order);
            }
        }
    }

    pub fn update_specialty_coverage(&mut self, size: usize, net: &Network) {
        for facility in self.specializations.facilities.values_mut() {
            if !facility.active {
                facility.covered.clear();
            }
        }
        let sites: Vec<_> = self
            .specializations
            .facilities
            .iter()
            .filter_map(|(&site, f)| {
                (f.active
                    && matches!(
                        f.operation.as_str(),
                        "telecom_relay" | "broadcast" | "data_center" | "civil_defense"
                    ))
                .then_some(site)
            })
            .collect();
        for site in sites {
            let access = net.round_trip_reachable(self.site_node(site, size));
            let kind = self.specializations.facilities[&site].operation.as_str();
            let radius = match kind {
                "telecom_relay" => 12,
                "broadcast" => 10,
                "data_center" => 6,
                _ => 8,
            };
            let capacity = match kind {
                "telecom_relay" => 128,
                "broadcast" => 96,
                "data_center" => 64,
                _ => 60,
            };
            let covered: Vec<_> = (0..self.sites.len())
                .filter(|&id| {
                    self.sites[id].kind >= 0
                        && (id / size).abs_diff(site / size) + (id % size).abs_diff(site % size)
                            <= radius
                        && access
                            .get(self.site_node(id, size))
                            .copied()
                            .unwrap_or(false)
                })
                .take(capacity)
                .collect();
            let f = self.specializations.facilities.get_mut(&site).unwrap();
            f.covered = covered;
            f.slots = capacity as u32;
            for &id in &f.covered {
                if f.operation == "civil_defense" {
                    self.services.fields[id].safety =
                        self.services.fields[id].safety.saturating_add(5).min(100);
                } else {
                    let benefit = match f.operation.as_str() {
                        "broadcast" => 6,
                        "telecom_relay" => 3,
                        "data_center" => 4,
                        _ => 2,
                    };
                    self.services.fields[id].amenity = self.services.fields[id]
                        .amenity
                        .saturating_add(benefit)
                        .min(100);
                }
            }
        }
    }

    /// Model-design requirements and capability status for every catalog entry.
    pub fn specialty_report(&self) -> serde_json::Value {
        serde_json::json!(&self.specializations)
    }
}

pub type Snapshot = BTreeMap<String, Specializations>;
pub fn capture(
    active: &crate::population::Population,
    campaign: Option<&crate::campaign::Campaign>,
) -> Snapshot {
    std::iter::once(active)
        .chain(campaign.into_iter().flat_map(|c| c.offscreen.values()))
        .filter_map(|pop| pop.management.as_ref())
        .filter(|c| !c.specializations.is_empty())
        .map(|city| (city.id.clone(), city.specializations.clone()))
        .collect()
}
#[cfg(test)]
pub fn capture_legacy(active: &crate::population::Population) -> LegacySnapshot {
    capture(active, None)
        .into_iter()
        .map(|(id, state)| {
            (
                id,
                LegacySpecializations {
                    facilities: state.facilities,
                    deliveries: state
                        .deliveries
                        .into_iter()
                        .map(|d| LegacyDelivery {
                            from: d.from,
                            to: d.to,
                            origin_building: d.origin_building,
                            destination_building: d.destination_building,
                            resource: d.resource,
                            quantity: d.quantity,
                            arrives: d.arrives,
                        })
                        .collect(),
                    transit_losses: state.transit_losses,
                },
            )
        })
        .collect()
}
pub fn restore(
    active: &mut crate::population::Population,
    campaign: Option<&mut crate::campaign::Campaign>,
    mut saved: Snapshot,
) -> bool {
    for pop in
        std::iter::once(active).chain(campaign.into_iter().flat_map(|c| c.offscreen.values_mut()))
    {
        if let Some(city) = &mut pop.management {
            if let Some(state) = saved.remove(&city.id) {
                if !state
                    .mobility
                    .valid(city.sites.len(), pop.traffic.net.nodes.len())
                    || state.civic.cases.len() > 1024
                    || state.civic.permits.len() > 10_000
                    || state.civic.policy_reviews.len() > 128
                    || state.civic.policy_reviews.iter().any(|&(revision, site)| {
                        revision > city.revision || site >= city.sites.len()
                    })
                    || state.civic.business_loans.len() > 1024
                    || state.civic.cases.iter().any(|case| {
                        case.home >= city.sites.len() || case.resident >= 100_000 || case.award > 15
                    })
                    || state.civic.household_loans.len() > 100_000
                    || state.civic.household_loans.iter().any(|(key, amount)| {
                        *amount > 40
                            || key.split_once('/').is_none_or(|(site, resident)| {
                                site.parse::<usize>()
                                    .ok()
                                    .is_none_or(|s| s >= city.sites.len())
                                    || resident
                                        .parse::<usize>()
                                        .ok()
                                        .is_none_or(|id| id >= 100_000)
                            })
                    })
                    || state.civic.business_loans.iter().any(|(&borrower, loan)| {
                        borrower >= city.sites.len()
                            || loan.creditor >= city.sites.len()
                            || loan.remaining > 50
                    })
                    || state.facilities.len() > city.sites.len()
                    || state.deliveries.len() > 512
                    || state.deliveries.iter().any(|d| {
                        d.from >= city.sites.len()
                            || d.to >= city.sites.len()
                            || d.quantity > 256
                            || d.quantity == 0
                            || d.origin_building.len() > 200
                            || d.destination_building.len() > 200
                    })
                {
                    return false;
                }
                for (&site, f) in &state.facilities {
                    let valid = city
                        .sites
                        .get(site)
                        .and_then(|s| s.building.as_ref())
                        .is_some_and(|b| *b == f.building)
                        && requirements(f.design)
                            .and_then(|r| r.operation.as_ref())
                            .is_some_and(|op| *op == f.operation)
                        && f.books.len() <= 30
                        && f.deposits.len() <= 100_000
                        && f.covered.len() <= city.sites.len()
                        && f.covered.iter().all(|&id| id < city.sites.len())
                        && f.stock.values().all(|&quantity| quantity <= 1_000_000);
                    if !valid {
                        return false;
                    }
                }
                city.specializations = state;
            }
            city.sync_specializations();
        }
        pop.sync_specialty_kinds();
    }
    saved.is_empty()
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    const SIZE: usize = 12;

    pub(crate) fn city_with_designs(designs: &[(usize, usize, i8)]) -> City {
        let mut kinds = vec![-1; SIZE * SIZE];
        for &(site, _, kind) in designs {
            kinds[site] = kind;
        }
        let mut city = City::new(
            "test".into(),
            true,
            &kinds,
            vec![1; kinds.len()],
            vec![false; kinds.len()],
            vec![0; crate::plan::segments(SIZE)],
        )
        .unwrap();
        for &(site, design, _) in designs {
            let operation = requirements(design).unwrap().operation.clone().unwrap();
            city.specializations.facilities.insert(
                site,
                Facility::new(
                    design,
                    city.sites[site].building.clone().unwrap(),
                    operation,
                ),
            );
            if city.sites[site].jobs() == 0 && requirements(design).unwrap().staff {
                city.sites[site].service_jobs = 2;
            }
        }
        city.open_businesses(0);
        city.solve_utilities(SIZE, false);
        city
    }

    #[test]
    fn festival_alert_uses_the_real_session_schedule_and_stable_venue_id() {
        let mut city = city_with_designs(&[(30, 58, 7)]);
        let rules = crate::management::profile_rules();
        let mut enabled = rules;
        enabled.event_groups |= 2;
        crate::management::set_profile_rules(enabled);
        let facility = city.specializations.facilities.get_mut(&30).unwrap();
        assert_eq!(facility.operation, "festival");
        facility.active = true;
        city.observe_events(7200, 1842, SIZE, false);
        let forecast = city.event_report()["events"]
            .as_array()
            .unwrap()
            .iter()
            .find(|event| event["kind"] == "city_festival" && event["phase"] == "forecast")
            .unwrap()
            .clone();
        assert_eq!(forecast["amount"], 32);
        let facility = city.specializations.facilities.get_mut(&30).unwrap();
        facility.session_day = Some(3);
        facility.slots = 32;
        facility.bookings = 6;
        city.observe_events(10800, 1842, SIZE, false);
        let report = city.event_report();
        let active = report["events"]
            .as_array()
            .unwrap()
            .iter()
            .find(|event| event["id"] == forecast["id"])
            .unwrap();
        assert_eq!(active["phase"], "active");
        assert_eq!(active["amount"], 6);
        crate::management::set_profile_rules(rules);
    }

    #[test]
    fn refinery_consumes_raw_and_delivers_fuel_to_depot() {
        let mut city = city_with_designs(&[(30, 3, 3), (32, 107, 10)]);
        let network = Network::new(SIZE);
        let mut assigned = vec![0; SIZE * SIZE];
        assigned[30] = 5;
        assigned[32] = 2;
        city.logistics.businesses.get_mut(&30).unwrap().raw = 10;
        city.update_specialty_availability(SIZE, &network, &assigned, 3600);
        assert!(city.specializations.facilities[&30].active);
        city.operate_specialty_production(SIZE, &network, &BTreeMap::from([(30, 4500)]), 3600);
        assert_eq!(city.logistics.businesses[&30].raw, 0);
        assert_eq!(city.specializations.facilities[&30].produced, 5);
        assert_eq!(city.specializations.deliveries.len(), 1);
        assert_eq!(city.specializations.deliveries[0].quantity, 5);
        city.operate_specialty_production(SIZE, &network, &BTreeMap::new(), 7200);
        assert_eq!(
            city.specializations.facilities[&32].stock[&Resource::Fuel],
            5
        );
        assert_eq!(city.specializations.facilities[&30].delivered, 5);
        assert!(city.specializations.deliveries.is_empty());
    }

    #[test]
    fn library_visit_and_utility_shutdown_have_observable_results() {
        let mut city = city_with_designs(&[(30, 42, 4)]);
        let network = Network::new(SIZE);
        let mut assigned = vec![0; SIZE * SIZE];
        assigned[30] = 2;
        city.update_specialty_availability(SIZE, &network, &assigned, 0);
        assert!(city.specializations.facilities[&30].active);
        let mut cash = 100;
        let effect = city.finish_specialty_visit(30, 1, &mut cash, 180).unwrap();
        assert_eq!(effect.skill, 2);
        assert_eq!(cash, 100);
        assert_eq!(city.specializations.facilities[&30].borrowed, 1);
        city.finish_specialty_visit(30, 1, &mut cash, 7600).unwrap();
        assert_eq!(city.specializations.facilities[&30].returned, 1);
        for source in &mut city.utilities.power.sources {
            source.open = false;
        }
        city.solve_utilities(SIZE, false);
        city.update_specialty_availability(SIZE, &network, &assigned, 10800);
        assert_eq!(
            city.specializations.facilities[&30].blocked,
            "Electricity unavailable"
        );
        assert!(
            city.finish_specialty_visit(30, 1, &mut cash, 11000)
                .is_none()
        );
    }

    #[test]
    fn bus_terminal_requires_a_real_commissioned_route() {
        let mut city = city_with_designs(&[(30, 72, 1)]);
        let network = Network::new(SIZE);
        let mut assigned = vec![0; SIZE * SIZE];
        assigned[30] = 3;
        city.update_specialty_availability(SIZE, &network, &assigned, 0);
        assert!(!city.specializations.facilities[&30].active);
        let node = city.site_node(30, SIZE);
        city.buses.open([node, node + 1], 60, 24, 0);
        city.update_specialty_availability(SIZE, &network, &assigned, 0);
        assert!(city.specializations.facilities[&30].active);
        assert_eq!(city.specializations.facilities[&30].slots, 24);
    }

    // Deterministic surveyed rights-of-way: construction and terrain
    // commissioning are separately covered by the full catalog sweep.
    pub(crate) fn survey_fixture(city: &mut City, water: bool) {
        let size = SIZE;
        let mut terrain = crate::terrain::Terrain::generate(size, 1842);
        for (i, cell) in terrain.cells.iter_mut().enumerate() {
            cell.water = water && (8..=10).contains(&(i % size));
            cell.protected = false;
            cell.floodplain = cell.water;
            cell.elevation = if i % size > 9 { 6 } else { 2 };
        }
        for road in &mut terrain.roads {
            road.allowed = true;
            road.bridge = false;
            road.clearance = 0.;
        }
        let net = Network::new(size);
        let node = crate::utilities::node_for(30, size);
        let road = (0..terrain.roads.len())
            .find(|&i| {
                let edge = &net.links[4 + 2 * i];
                edge.from == node || edge.to == node
            })
            .unwrap();
        terrain.roads[road].bridge = true;
        terrain.roads[road].clearance = 12.;
        city.serviced = (0..terrain.roads.len()).collect();
        city.terrain = Some(terrain);
    }

    #[test]
    fn every_specialty_transport_design_has_legal_timed_journeys() {
        use crate::specialized_mobility::Mode;
        let pairs = [
            (28, 28, Mode::Skyport),
            (57, 71, Mode::Rail),
            (63, 63, Mode::Shuttle),
            (75, 75, Mode::Cable),
            (77, 77, Mode::Airship),
            (111, 111, Mode::Ferry),
        ];
        for (id, peer, mode) in pairs {
            let kinds = |id| if matches!(id, 28 | 63 | 77) { 10 } else { 1 };
            let mut city =
                city_with_designs(&[(30, id, kinds(id)), (34, peer, kinds(peer)), (31, 32, 1)]);
            if matches!(mode, Mode::Ferry | Mode::Cable) {
                survey_fixture(&mut city, mode == Mode::Ferry);
            }
            let net = city.surface_network(SIZE);
            let staff = vec![4; SIZE * SIZE];
            city.update_specialty_availability(SIZE, &net, &staff, 0);
            let route = city
                .specializations
                .mobility
                .routes
                .iter()
                .find(|r| r.mode == mode)
                .unwrap_or_else(|| {
                    panic!("design {id}: {:?}", city.specializations.facilities[&30])
                })
                .clone();
            let [from, to] = route.key.nodes;
            let fuel = matches!(
                mode,
                Mode::Skyport | Mode::Shuttle | Mode::Airship | Mode::Ferry
            );
            if fuel {
                assert!(!city.start_specialty_ride(1, from, to, 1, &net));
                city.specializations
                    .facilities
                    .get_mut(&30)
                    .unwrap()
                    .stock
                    .insert(Resource::Fuel, 5);
                city.specializations
                    .facilities
                    .get_mut(&34)
                    .unwrap()
                    .stock
                    .insert(Resource::Fuel, 5);
                assert!(city.specializations.facilities[&31].active);
            }
            assert!(
                city.start_specialty_ride(1, from, to, 1, &net),
                "design {id}"
            );
            let ride = city.specializations.mobility.rides[&1].clone();
            assert!(ride.arrives > ride.board);
            assert_ne!(
                ride.position(ride.board + (ride.arrives - ride.board) / 2),
                ride.origin_pos
            );
            assert!(city.finish_specialty_rides(ride.arrives - 1).is_empty());
            assert_eq!(
                city.finish_specialty_rides(ride.arrives),
                vec![(1, to, true, true)]
            );
            assert_eq!(city.specializations.facilities[&30].visits, 1);
            assert_eq!(city.specializations.facilities[&34].visits, 1);
            if fuel {
                assert_eq!(
                    city.specializations.facilities[&30].stock[&Resource::Fuel],
                    4
                );
                assert_eq!(city.specializations.facilities[&31].visits, 1);
            }
        }
        for (id, mode) in [
            (27, Mode::Bridge),
            (45, Mode::Walkway),
            (73, Mode::Bridge),
            (74, Mode::Bridge),
            (76, Mode::Lift),
            (79, Mode::Tunnel),
            (128, Mode::Walkway),
        ] {
            let mut city =
                city_with_designs(&[(30, id, if matches!(id, 73 | 79 | 128) { 9 } else { 1 })]);
            survey_fixture(&mut city, id == 79);
            let net = city.surface_network(SIZE);
            city.update_specialty_availability(SIZE, &net, &vec![4; SIZE * SIZE], 0);
            let routes: Vec<_> = city
                .specializations
                .mobility
                .routes
                .iter()
                .filter(|r| r.mode == mode)
                .cloned()
                .collect();
            assert!(
                !routes.is_empty(),
                "design {id}: {:?}",
                city.specializations.facilities[&30]
            );
            if id == 73 {
                assert_eq!(routes.len(), 3);
            }
            for (i, route) in routes.iter().enumerate() {
                let [from, to] = route.key.nodes;
                assert!(
                    city.start_specialty_ride(i, from, to, 10, &net),
                    "design {id}"
                );
                let arrived = city.specializations.mobility.rides[&i].arrives;
                assert!(
                    city.finish_specialty_rides(arrived)
                        .iter()
                        .any(|&(r, n, complete, _)| r == i && n == to && complete)
                );
            }
            assert_eq!(
                city.specializations.facilities[&30].visits,
                routes.len() as u64
            );
            if id == 74 {
                let mut wallet = 100;
                let goods = city.logistics.businesses[&30].goods;
                assert!(
                    city.finish_specialty_visit(30, 0, &mut wallet, 7200)
                        .is_some()
                );
                assert_eq!(city.logistics.businesses[&30].goods, goods - 1);
            }
        }
    }

    #[test]
    fn air_cargo_reserves_stock_fuel_and_arrives_at_the_real_depot() {
        let mut city = city_with_designs(&[(30, 28, 10), (34, 28, 10), (31, 3, 3), (35, 107, 10)]);
        let net = city.surface_network(SIZE);
        city.update_specialty_availability(SIZE, &net, &vec![4; SIZE * SIZE], 0);
        city.specializations
            .facilities
            .get_mut(&30)
            .unwrap()
            .stock
            .insert(Resource::Fuel, 10);
        city.specializations
            .facilities
            .get_mut(&31)
            .unwrap()
            .stock
            .insert(Resource::Fuel, 12);
        city.operate_specialty_production(SIZE, &net, &BTreeMap::new(), 0);
        let shipment = city
            .specializations
            .deliveries
            .iter()
            .find(|d| d.from == 31)
            .expect("scheduled specialty freight")
            .clone();
        assert_eq!(shipment.to, 35);
        assert!(shipment.route.is_some());
        assert_eq!(
            city.specializations.facilities[&30].stock[&Resource::Fuel],
            9
        );
        city.operate_specialty_production(SIZE, &net, &BTreeMap::new(), shipment.arrives);
        assert_eq!(city.specializations.facilities[&35].received, 12);
        assert_eq!(
            city.specializations
                .mobility
                .routes
                .iter()
                .map(|r| r.cargo)
                .sum::<u64>(),
            12
        );
    }

    #[test]
    fn charging_station_uses_grid_energy_to_supply_a_real_trip() {
        let mut city = city_with_designs(&[(30, 78, 6)]);
        let net = city.surface_network(SIZE);
        let staff = vec![4; SIZE * SIZE];
        city.update_specialty_availability(SIZE, &net, &staff, 0);
        city.operate_utilities(150, SIZE);
        assert!(city.specializations.facilities[&30].stock[&Resource::Charge] > 0);
        let stored = city.specializations.facilities[&30].stock[&Resource::Charge];
        let from = city.site_node(30, SIZE);
        assert!(city.start_specialty_charge(1, from, from + 1, 151, &net));
        let session = city.specializations.mobility.charging[&1].clone();
        assert_eq!(
            city.specializations.facilities[&30].stock[&Resource::Charge],
            stored - session.energy
        );
        assert!(city.finish_specialty_charges(session.until - 1).is_empty());
        assert_eq!(city.finish_specialty_charges(session.until).len(), 1);
        assert_eq!(city.specializations.facilities[&30].visits, 1);
    }

    #[test]
    fn real_civic_complaints_and_finite_bank_credit() {
        let mut city = city_with_designs(&[
            (30, 182, 1),
            (32, 95, 1),
            (34, 44, 1),
            (42, 155, 1),
            (44, 177, 1),
        ]);
        // The ordinary home is intentionally a real damaged building.
        city.sites[25].kind = 0;
        city.sites[25].levels = 1;
        city.sites[25].condition = 60;
        let net = city.surface_network(SIZE);
        city.update_specialty_availability(SIZE, &net, &vec![4; SIZE * SIZE], 0);
        let mut cash = 100;
        assert!(city.civic_visit_eligible("civic_hall", 7, 25));
        assert!(
            city.finish_specialty_visit_from(30, 7, Some(25), &mut cash, 180)
                .is_some()
        );
        assert_eq!(city.specializations.civic.cases.len(), 1);
        assert!(city.civic_visit_eligible("court", 7, 25));
        let balance_before = city.treasury;
        assert!(
            city.finish_specialty_visit_from(32, 7, Some(25), &mut cash, 400)
                .is_some()
        );
        assert!(city.specializations.civic.cases[0].resolved.is_some());
        assert_eq!(cash, 115);
        assert_eq!(city.treasury, balance_before - 15);
        assert!(!city.civic_visit_eligible("court", 7, 25));
        for site in [42, 44] {
            city.logistics.businesses.get_mut(&site).unwrap().balance = 500;
            let mut cash = 0;
            assert!(
                city.finish_specialty_visit(site, 8, &mut cash, 600)
                    .is_some()
            );
            assert_eq!(cash, 40);
            assert_eq!(city.logistics.businesses[&site].balance, 460);
            assert_eq!(city.specializations.facilities[&site].delivered, 40);
            cash = 100;
            city.finish_specialty_visit(site, 8, &mut cash, 700)
                .unwrap();
            assert!(city.specializations.facilities[&site].received > 0);
        }
        city.sites[36].kind = 3;
        city.sites[36].building = Some("test/workshop".into());
        city.open_businesses(0);
        city.logistics.businesses.get_mut(&36).unwrap().balance = 0;
        let before = city.logistics.businesses[&44].balance;
        city.operate_civic_day(3600);
        assert_eq!(city.logistics.businesses[&36].balance, 50);
        assert_eq!(city.logistics.businesses[&44].balance, before - 50);
        assert_eq!(city.specializations.civic.business_loans[&36].remaining, 50);
        city.logistics.businesses.get_mut(&36).unwrap().balance = 150;
        city.operate_civic_day(7200);
        assert_eq!(city.specializations.civic.business_loans[&36].remaining, 25);
    }

    #[test]
    fn every_specialized_factory_or_farm_consumes_real_inputs_and_harvests() {
        let designs = [
            (3, 3, Resource::Fuel),
            (100, 3, Resource::Algae),
            (102, 3, Resource::Robots),
            (105, 3, Resource::Raw),
            (115, 3, Resource::Food),
            (144, 3, Resource::Food),
            (168, 3, Resource::Electronics),
            (169, 3, Resource::Research),
            (180, 3, Resource::Technology),
            (181, 3, Resource::Biotech),
            (103, 1, Resource::Research),
        ];
        for (id, kind, output) in designs {
            let mut city = city_with_designs(&[(30, id, kind)]);
            if id == 115 {
                survey_fixture(&mut city, true);
            }
            let net = city.surface_network(SIZE);
            let operation = city.specializations.facilities[&30].operation.clone();
            let (_, ingredient, raw) = production_spec(&operation).unwrap();
            city.logistics.businesses.get_mut(&30).unwrap().raw = 20;
            if let Some(ingredient) = ingredient {
                city.specializations
                    .facilities
                    .get_mut(&30)
                    .unwrap()
                    .stock
                    .insert(ingredient, 20);
            }
            if id == 180 {
                city.specializations
                    .facilities
                    .get_mut(&30)
                    .unwrap()
                    .stock
                    .insert(Resource::Robots, 20);
            }
            if id == 105 {
                let f = city.specializations.facilities.get_mut(&30).unwrap();
                f.deposit_initialized = true;
                f.remaining_deposit = 2;
            }
            city.update_specialty_availability(SIZE, &net, &vec![4; SIZE * SIZE], 0);
            assert!(
                city.specializations.facilities[&30].active,
                "design {id}: {:?}",
                city.specializations.facilities[&30]
            );
            city.operate_specialty_production(SIZE, &net, &BTreeMap::from([(30, 3600)]), 0);
            if matches!(id, 100 | 115 | 144 | 181) {
                assert_eq!(
                    city.specializations.facilities[&30].produced, 0,
                    "growing cycle {id}"
                );
                city.operate_specialty_production(SIZE, &net, &BTreeMap::from([(30, 3600)]), 7200);
            }
            let f = &city.specializations.facilities[&30];
            let expected = if id == 105 { 2 } else { 4 };
            assert_eq!(f.stock[&output], expected, "design {id}");
            assert_eq!(f.produced, expected);
            if id == 105 {
                assert_eq!(f.remaining_deposit, 0);
                city.operate_specialty_production(SIZE, &net, &BTreeMap::from([(30, 3600)]), 10800);
                assert_eq!(city.specializations.facilities[&30].produced, 2);
            } else {
                assert_eq!(city.logistics.businesses[&30].raw, 20 - raw * expected);
                if let Some(ingredient) = ingredient {
                    assert_eq!(f.stock[&ingredient], 20 - expected);
                }
                if id == 180 {
                    assert_eq!(f.stock[&Resource::Robots], 20 - expected);
                }
            }
        }
    }

    #[test]
    fn actual_network_and_defense_coverage_requires_reachable_operating_facilities() {
        for (id, base) in [(7, 1), (39, 1), (99, 1), (103, 1), (26, 3), (43, 10)] {
            let mut city = city_with_designs(&[(30, id, base)]);
            city.sites[31].kind = 0;
            city.sites[31].levels = 1;
            city.solve_utilities(SIZE, false);
            let net = city.surface_network(SIZE);
            city.update_specialty_availability(SIZE, &net, &vec![4; SIZE * SIZE], 0);
            let before = city.services.fields[31].clone();
            city.update_specialty_coverage(SIZE, &net);
            assert!(
                city.specializations.facilities[&30].covered.contains(&31),
                "design {id}"
            );
            if matches!(id, 26 | 43) {
                assert!(city.services.fields[31].safety > before.safety);
            } else {
                assert!(city.services.fields[31].amenity > before.amenity);
            }
            for source in &mut city.utilities.power.sources {
                source.open = false;
            }
            city.solve_utilities(SIZE, false);
            city.update_specialty_availability(SIZE, &net, &vec![4; SIZE * SIZE], 150);
            city.update_specialty_coverage(SIZE, &net);
            assert!(city.specializations.facilities[&30].covered.is_empty());
        }
    }

    #[test]
    fn water_harvesting_and_dam_and_tidal_gate_have_real_distribution_or_protection() {
        let mut city = city_with_designs(&[(30, 31, 1)]);
        let net = city.surface_network(SIZE);
        city.update_specialty_availability(SIZE, &net, &vec![4; SIZE * SIZE], 0);
        let wet = (0u32..30)
            .find(|day| ((*day).wrapping_mul(2654435761) ^ 1842).rotate_left(9) % 5 < 2)
            .unwrap();
        city.operate_specialty_water(SIZE, wet * 3600);
        let source = city
            .utilities
            .water
            .sources
            .iter()
            .find(|s| s.site == Some(30))
            .unwrap();
        assert_eq!(source.capacity, 18);
        for (id, kind) in [(55, 9), (113, 6)] {
            let mut city = city_with_designs(&[(30, id, kind)]);
            survey_fixture(&mut city, true);
            city.terrain.as_mut().unwrap().cells[31].floodplain = true;
            city.terrain.as_mut().unwrap().cells[130].floodplain = true;
            let net = city.surface_network(SIZE);
            city.update_specialty_availability(SIZE, &net, &vec![4; SIZE * SIZE], 0);
            assert!(city.specializations.facilities[&30].active, "design {id}");
            city.operate_specialty_water(SIZE, 0);
            if id == 113 {
                assert_eq!(
                    city.utilities
                        .water
                        .sources
                        .iter()
                        .find(|s| s.site == Some(30))
                        .unwrap()
                        .capacity,
                    85
                );
            }
            assert!(city.flood_protection(SIZE).contains(&31));
            let area = crate::management::Area {
                id: "survey".into(),
                name: "Survey".into(),
                polygon: vec![[-250., -250.], [350., -250.], [350., 350.], [-250., 350.]],
            };
            city.flood(&area, SIZE).unwrap();
            let flood = &city.terrain.as_ref().unwrap().flooded;
            assert!(!flood.contains(&31));
            assert!(flood.contains(&130));
        }
    }

    #[test]
    fn interchange_requires_multiple_services_and_council_reviews_funded_permits() {
        let mut city = city_with_designs(&[(30, 70, 1), (34, 44, 1), (32, 125, 1)]);
        let net = city.surface_network(SIZE);
        let node = city.site_node(30, SIZE);
        city.buses.open([node, node + 1], 60, 24, 0);
        city.update_specialty_availability(SIZE, &net, &vec![4; SIZE * SIZE], 0);
        assert!(!city.specializations.facilities[&30].active);
        city.buses.open([node, node - 1], 60, 24, 0);
        city.update_specialty_availability(SIZE, &net, &vec![4; SIZE * SIZE], 0);
        assert!(city.specializations.facilities[&30].active);
        assert_eq!(city.specializations.facilities[&30].slots, 48);
        assert_eq!(city.wayfinding_at(city.site_node(32, SIZE), SIZE), Some(32));
        let directive:crate::management::Directive=serde_json::from_value(serde_json::json!({
            "area":{"id":"free-placement/design/0","name":"Habitat","polygon":[[-250,-250],[350,-250],[350,350],[-250,350]]},
            "family":"residential","target":6,"levels":1,"budget":100000,"priority":3,"reserve_service":false,"zone":[40],"roads":[],"road_mode":0
        })).unwrap();
        let proposal = city.assess(directive, SIZE, 0).unwrap();
        assert!(proposal.blockers.is_empty());
        city.approve(proposal, SIZE, 0, crate::management::Metrics::default())
            .unwrap();
        let before = city.plans[0].projects[0].duration;
        let committed = city.committed;
        city.operate_civic_day(3600);
        assert!(city.specializations.facilities[&34].produced > 0);
        assert!(city.plans[0].projects[0].duration < before);
        assert_eq!(city.committed, committed);
        let mut policy = city.strategy.policy.clone();
        policy.tax_rate = 12;
        city.set_policy(city.revision, policy).unwrap();
        assert_eq!(city.strategy.policy.tax_rate, 12);
        assert_eq!(
            city.specializations.civic.policy_reviews.last().unwrap().1,
            34
        );
    }

    #[test]
    fn weather_observatory_detects_the_same_seeded_flood_earlier() {
        let mut normal = city_with_designs(&[(30, 67, 1)]);
        let mut observed = city_with_designs(&[(30, 67, 1)]);
        for city in [&mut normal, &mut observed] {
            survey_fixture(city, true);
            city.terrain.as_mut().unwrap().cells[30].floodplain = true;
            city.areas = vec![crate::management::Area {
                id: "river".into(),
                name: "River".into(),
                polygon: vec![[-250., -250.], [350., -250.], [350., 350.], [-250., 350.]],
            }];
            city.events.automatic_floods = true;
        }
        let net = observed.surface_network(SIZE);
        observed.update_specialty_availability(SIZE, &net, &vec![4; SIZE * SIZE], 0);
        assert!(observed.specializations.facilities[&30].active);
        let first = |city: &mut City| -> (u64, u64) {
            for day in 1..=200 {
                city.observe_events(day * 3600, 1842, SIZE, true);
                let report = city.event_report();
                if let Some(event) = report["events"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .find(|e| e["kind"] == "flood" && e["phase"] == "forecast")
                {
                    return (
                        event["created"].as_u64().unwrap(),
                        event["starts"].as_u64().unwrap(),
                    );
                }
            }
            panic!("no forecast")
        };
        let a = first(&mut normal);
        let b = first(&mut observed);
        assert_eq!(a.1, b.1);
        assert_eq!(a.0 - b.0, 7200);
    }

    #[test]
    fn battery_and_mixed_use_have_distinct_operating_baselines() {
        use crate::management::{Directive, Metrics, Status};
        // A battery is a commissioned storage site with real source identity.
        let kinds = vec![-1; SIZE * SIZE];
        let mut city = City::new(
            "battery".into(),
            true,
            &kinds,
            vec![1; SIZE * SIZE],
            vec![false; SIZE * SIZE],
            vec![0; crate::plan::segments(SIZE)],
        )
        .unwrap();
        city.strategy.stage = crate::strategy::Stage::Metropolis;
        for (design, site, kind, target) in
            [(104, 30, "utility", 100), (164, 34, "residential", 30)]
        {
            let mut d = serde_json::json!({"area":{"id":format!("free-placement/design/{design}"),"name":"Fixture","polygon":[[-250,-250],[350,-250],[350,350],[-250,350]]},
               "family":kind,"target":target,"levels":if design==164{5}else{1},"budget":200000,"priority":3,"reserve_service":false,"zone":[site],"roads":[],"road_mode":0});
            if design == 104 {
                d["utility"] = serde_json::json!("power");
            }
            let directive: Directive = serde_json::from_value(d).unwrap();
            let proposal = city.assess(directive, SIZE, 0).unwrap();
            assert!(proposal.blockers.is_empty());
            city.approve(proposal, SIZE, 0, Metrics::default()).unwrap();
        }
        let mut population = crate::population::Population::new(0, 1842, SIZE, &kinds);
        population.management = Some(city);
        for _ in 0..80_000 {
            if population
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
            population.step_with_habitat([44., 44., 700., 700.], 0, true);
        }
        let city = population.management.as_mut().unwrap();
        let net = city.surface_network(SIZE);
        city.update_specialty_availability(SIZE, &net, &vec![4; SIZE * SIZE], 0);
        city.operate_utilities(150, SIZE);
        let storage = city
            .utilities
            .power
            .sources
            .iter()
            .find(|source| source.site == Some(30))
            .unwrap();
        assert_eq!(storage.capacity, 0);
        assert!(storage.storage > 0);
        assert!(city.sites[34].housing() > 0 && city.job_capacity(34) > 0);
        assert!(city.logistics.businesses.contains_key(&34));
    }
}
