//! Persistent event lifecycle for the existing city hazards and service shortages.
use crate::management::{profile_rules, Area, City};
use crate::services::{IncidentKind, IncidentStatus};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

const DAY: u32 = 3600;
const HISTORY: usize = 64;
const SAMPLE: usize = 16;

// A deterministic, seasonal local forecast. Conditions form three-day fronts
// except at a season boundary. Each event stores the observation's own unit.
fn weather_for_day(seed: u32, day: u32) -> (Kind, u64, u8) {
    let season = day % 365;
    let warmth = 180u32.saturating_sub(season.abs_diff(182));
    let mut hash = seed ^ (day / 3).wrapping_mul(0x9e3779b9);
    hash ^= hash >> 16;
    hash = hash.wrapping_mul(0x85ebca6b);
    hash ^= hash >> 13;
    let front = hash % 100;
    let temperature = -8 + (warmth / 4) as i32 + ((hash >> 8) % 7) as i32 - 3;
    match front {
        0..=13 if temperature <= 1 => (Kind::SnowIce, u64::from(5 + hash % 20), 2),
        0..=13 => (Kind::HeavyRain, u64::from(25 + hash % 35), 2),
        14..=22 if temperature > 12 => (Kind::Thunderstorm, u64::from(35 + hash % 45), 2),
        14..=22 => (Kind::HighWinds, u64::from(35 + hash % 35), 2),
        23..=37 => (Kind::LightRain, u64::from(2 + hash % 8), 1),
        38..=45 => (Kind::Fog, u64::from(100 + hash % 400), 1),
        46..=55 => (Kind::HighWinds, u64::from(30 + hash % 30), 2),
        _ if temperature >= 34 && front >= 88 => (Kind::Drought, 25, 2),
        _ if temperature >= 30 => (Kind::HeatWave, temperature as u64, 2),
        _ if temperature < 0 => (Kind::ColdSpell, temperature.unsigned_abs() as u64, 2),
        _ => (Kind::ClearWeather, temperature.max(0) as u64, 1),
    }
}

fn weather_for_world(
    seed: u32,
    day: u32,
    world: Option<crate::campaign::World>,
) -> (Kind, u64, u8) {
    use crate::campaign::World;
    let cycle = seed.wrapping_add((day / 3).wrapping_mul(104729)) % 20;
    match world {
        None => weather_for_day(seed, day),
        Some(World::Mars) if cycle < 8 => (Kind::MartianDustStorm, u64::from(30 + cycle * 5), 2),
        Some(World::Mars | World::Moon | World::EarthOrbit) => {
            (Kind::ThermalExtremes, u64::from(15 + cycle * 2), 2)
        }
        Some(World::TideGarden) if cycle < 7 => (Kind::MarineStorm, u64::from(25 + cycle * 5), 2),
        Some(World::TideGarden) => (Kind::LightRain, u64::from(3 + cycle), 1),
        Some(World::StoneRing) if cycle < 9 => (Kind::HighWinds, u64::from(35 + cycle * 3), 2),
        Some(World::StoneRing) => (Kind::ClearWeather, u64::from(10 + cycle), 1),
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    Flood,
    Fire,
    Safety,
    PowerShortage,
    WaterShortage,
    WasteOverload,
    ClearWeather,
    LightRain,
    HeavyRain,
    Thunderstorm,
    Fog,
    HighWinds,
    HeatWave,
    ColdSpell,
    SnowIce,
    Drought,
    UrbanHeatIsland,
    Smog,
    StructuralRisk,
    TransitDisruption,
    HealthPressure,
    HousingPressure,
    CityFestival,
    Concert,
    SportsTournament,
    ServiceAccessConcern,
    FiscalPressure,
    SupplyDisruption,
    LifeSupportShortage,
    PersistentPollution,
    MartianDustStorm,
    ThermalExtremes,
    MarineStorm,
    Earthquake,
    Landslide,
    // Append persisted event kinds to keep existing snapshot discriminants stable.
    IndustrialExplosion,
}
impl Kind {
    pub fn weather(self) -> bool {
        matches!(
            self,
            Self::ClearWeather
                | Self::LightRain
                | Self::HeavyRain
                | Self::Thunderstorm
                | Self::Fog
                | Self::HighWinds
                | Self::HeatWave
                | Self::ColdSpell
                | Self::SnowIce
                | Self::Drought
                | Self::MartianDustStorm
                | Self::ThermalExtremes
                | Self::MarineStorm
        )
    }
    pub fn utility_load(self) -> (u32, u32) {
        match self {
            Self::HeatWave => (125, 120),
            Self::ColdSpell | Self::SnowIce => (120, 100),
            Self::Drought => (110, 125),
            Self::MartianDustStorm => (120, 105),
            Self::ThermalExtremes => (125, 100),
            _ => (100, 100),
        }
    }
    pub fn exposure(self) -> u32 {
        match self {
            Self::HeatWave
            | Self::ColdSpell
            | Self::SnowIce
            | Self::Drought
            | Self::MartianDustStorm
            | Self::ThermalExtremes => 2,
            _ => 0,
        }
    }
    pub fn road_delay(self) -> u32 {
        match self {
            Self::LightRain => 6,
            Self::HeavyRain
            | Self::Thunderstorm
            | Self::Fog
            | Self::HighWinds
            | Self::MartianDustStorm
            | Self::MarineStorm => 4,
            Self::SnowIce => 3,
            _ => 0,
        }
    }
    fn venue(self) -> bool {
        matches!(
            self,
            Self::CityFestival | Self::Concert | Self::SportsTournament
        )
    }
    fn damage_event(self) -> bool {
        matches!(
            self,
            Self::Earthquake | Self::Landslide | Self::IndustrialExplosion
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Phase {
    Forecast,
    Active,
    Recovering,
    Resolved,
    Cancelled,
}
impl Phase {
    fn terminal(self) -> bool {
        matches!(self, Self::Resolved | Self::Cancelled)
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Event {
    pub id: String,
    pub kind: Kind,
    pub phase: Phase,
    pub created: u32,
    pub starts: u32,
    pub ends: Option<u32>,
    pub severity: u8,
    pub area: Option<Area>,
    pub sites: Vec<usize>,
    pub affected: usize,
    pub roads: usize,
    pub amount: u64,
    pub condition_loss: u64,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Events {
    next: u64,
    pub critical_revision: u32,
    tick: u32,
    pub automatic_floods: bool,
    records: Vec<Event>,
    // Independent manual branch closures survive flood recovery.
    manual_power: BTreeSet<usize>,
    manual_water: BTreeSet<usize>,
    repaired_incidents: BTreeSet<usize>,
}

impl Events {
    pub(crate) fn resize_territory(&mut self,map:&crate::territory::ResizeMap){
        for event in &mut self.records { for id in &mut event.sites {*id=map.site(*id);} }
        self.manual_power=map.roads_set(&self.manual_power);
        self.manual_water=map.roads_set(&self.manual_water);
    }
    /// Current observed condition is also the weather input to the utility and
    /// wellbeing systems. Forecast records never affect simulation.
    pub fn weather(&self) -> Option<Kind> {
        self.records
            .iter()
            .find(|e| e.kind.weather() && e.phase == Phase::Active)
            .map(|e| e.kind)
    }

    fn daily_weather(
        &mut self,
        tick: u32,
        seed: u32,
        enabled: bool,
        world: Option<crate::campaign::World>,
    ) -> bool {
        let day = tick / DAY;
        let starts = day * DAY;
        let next = starts.saturating_add(DAY);
        let (kind, amount, severity) = weather_for_world(seed, day, world);
        let (forecast, predicted, forecast_severity) =
            weather_for_world(seed, day.saturating_add(1), world);
        let mut changed = false;
        for event in self
            .records
            .iter_mut()
            .filter(|e| e.kind.weather() && !e.phase.terminal())
        {
            if event.phase == Phase::Active
                && event.starts < starts
                && (!enabled || event.kind != kind)
            {
                event.phase = Phase::Resolved;
                event.ends = Some(tick);
                changed = true;
            } else if event.phase == Phase::Forecast {
                if enabled && event.starts <= tick && event.kind == kind {
                    event.phase = Phase::Active;
                    event.amount = amount;
                    event.severity = severity;
                    changed = true;
                } else if !enabled || event.starts < next {
                    event.phase = Phase::Cancelled;
                    event.ends = Some(tick);
                    changed = true;
                }
            }
        }
        if enabled {
            if let Some(event) = self
                .records
                .iter_mut()
                .find(|e| e.kind.weather() && e.phase == Phase::Active)
            {
                if event.amount != amount || event.severity != severity {
                    event.amount = amount;
                    event.severity = severity;
                    changed = true;
                }
            } else {
                self.push_weather(kind, Phase::Active, tick, tick, amount, severity);
                changed = true;
            }
            if next > tick
                && kind != forecast
                && !self
                    .records
                    .iter()
                    .any(|e| e.kind.weather() && e.phase == Phase::Forecast)
            {
                self.push_weather(
                    forecast,
                    Phase::Forecast,
                    tick,
                    next,
                    predicted,
                    forecast_severity,
                );
                changed = true;
            }
        }
        self.prune();
        changed
    }

    fn push_weather(
        &mut self,
        kind: Kind,
        phase: Phase,
        created: u32,
        starts: u32,
        amount: u64,
        severity: u8,
    ) {
        let id = self.id();
        self.records.push(Event {
            id,
            kind,
            phase,
            created,
            starts,
            ends: None,
            severity,
            area: None,
            sites: vec![],
            affected: 0,
            roads: 0,
            amount,
            condition_loss: 0,
        });
    }
    fn id(&mut self) -> String {
        self.next += 1;
        format!("event-{}", self.next)
    }

    fn prune(&mut self) {
        let mut completed = self.records.iter().filter(|e| e.phase.terminal()).count();
        self.records.retain(|e| {
            if e.phase.terminal() && completed > HISTORY {
                completed -= 1;
                false
            } else {
                true
            }
        });
    }

    fn open(&self, kind: Kind) -> Option<usize> {
        self.records
            .iter()
            .position(|e| e.kind == kind && !e.phase.terminal())
    }

    pub fn can_schedule(city: &City, area: &Area, size: usize) -> Result<Vec<usize>, String> {
        if !city.founded || !profile_rules().disasters {
            return Err("Natural disasters require a founded city and enabled disasters".into());
        }
        let terrain = city
            .terrain
            .as_ref()
            .ok_or("Floods require an organic terrain survey")?;
        if !terrain.flooded.is_empty()
            || !terrain.closed.is_empty()
            || !city.urban.closed.is_empty()
        {
            return Err("Complete outstanding flood recovery first".into());
        }
        let sites: Vec<_> = area
            .lots(size)?
            .into_iter()
            .filter(|&id| terrain.cells[id].floodplain)
            .collect();
        if sites.is_empty() {
            return Err("Select an area containing floodplain".into());
        }
        Ok(sites)
    }

    pub fn schedule(
        &mut self,
        area: Area,
        mut sites: Vec<usize>,
        tick: u32,
        delay: u32,
    ) -> Result<(), String> {
        if self.open(Kind::Flood).is_some() {
            return Err("A flood is already forecast or underway".into());
        }
        if !(60..=DAY * 30).contains(&delay) {
            return Err("Flood forecast delay must be 60 to 108000 ticks".into());
        }
        let starts = tick
            .checked_add(delay)
            .ok_or("Event exceeds the simulation clock")?;
        let id = self.id();
        let affected = sites.len();
        sites.truncate(SAMPLE);
        self.records.push(Event {
            id,
            kind: Kind::Flood,
            phase: Phase::Forecast,
            created: tick,
            starts,
            ends: None,
            severity: 3,
            area: Some(area),
            sites,
            affected,
            roads: 0,
            amount: 0,
            condition_loss: 0,
        });
        self.prune();
        Ok(())
    }

    pub fn cancel_forecast(&mut self, tick: u32) -> bool {
        let Some(index) = self.open(Kind::Flood) else {
            return false;
        };
        let event = &mut self.records[index];
        if event.phase != Phase::Forecast {
            return false;
        }
        event.phase = Phase::Cancelled;
        event.ends = Some(tick);
        self.prune();
        true
    }

    pub fn due(&self, tick: u32) -> Option<Area> {
        self.records
            .iter()
            .find(|e| e.kind == Kind::Flood && e.phase == Phase::Forecast && e.starts <= tick)
            .and_then(|e| e.area.clone())
    }

    pub fn flood_started(&mut self, area: Option<Area>, tick: u32, condition_loss: u64) {
        self.critical_revision = self.critical_revision.saturating_add(1);
        if let Some(index) = self.open(Kind::Flood) {
            if self.records[index].phase == Phase::Forecast && self.records[index].area != area {
                self.cancel_forecast(tick);
            }
        }
        let index = if let Some(index) = self.open(Kind::Flood) {
            index
        } else {
            let id = self.id();
            self.records.push(Event {
                id,
                kind: Kind::Flood,
                phase: Phase::Active,
                created: tick,
                starts: tick,
                ends: None,
                severity: 3,
                area: None,
                sites: vec![],
                affected: 0,
                roads: 0,
                amount: 0,
                condition_loss: 0,
            });
            self.records.len() - 1
        };
        let event = &mut self.records[index];
        event.phase = Phase::Active;
        event.starts = tick;
        event.area = area;
        event.condition_loss = condition_loss;
        self.prune();
    }

    pub fn set_manual_branch(
        &mut self,
        utility: crate::utilities::Utility,
        segment: usize,
        open: bool,
    ) {
        let branches = match utility {
            crate::utilities::Utility::Power => &mut self.manual_power,
            crate::utilities::Utility::Water => &mut self.manual_water,
        };
        if open {
            branches.remove(&segment);
        } else {
            branches.insert(segment);
        }
    }

    pub fn manual_branch_closed(&self, utility: crate::utilities::Utility, segment: usize) -> bool {
        match utility {
            crate::utilities::Utility::Power => self.manual_power.contains(&segment),
            crate::utilities::Utility::Water => self.manual_water.contains(&segment),
        }
    }

    fn shortage(
        &mut self,
        kind: Kind,
        tick: u32,
        mut sites: Vec<usize>,
        amount: u64,
        severity: Option<u8>,
    ) -> bool {
        let affected = sites.len();
        sites.truncate(SAMPLE);
        let severity = severity.unwrap_or(if affected >= 12 {
            3
        } else if affected >= 4 {
            2
        } else {
            1
        });
        if let Some(index) = self.open(kind) {
            let event = &mut self.records[index];
            if amount == 0 {
                event.phase = Phase::Resolved;
                event.ends = Some(tick);
                return true;
            }
            let changed = event.affected != affected
                || event.sites != sites
                || event.amount != amount
                || event.severity != severity;
            event.amount = amount;
            event.affected = affected;
            event.sites = sites;
            event.severity = severity;
            return changed;
        }
        if amount == 0 {
            return false;
        }
        let id = self.id();
        self.records.push(Event {
            id,
            kind,
            phase: Phase::Active,
            created: tick,
            starts: tick,
            ends: None,
            severity,
            area: None,
            sites,
            affected,
            roads: 0,
            amount,
            condition_loss: 0,
        });
        true
    }

    fn signal(
        &mut self,
        enabled: bool,
        kind: Kind,
        tick: u32,
        sites: Vec<usize>,
        amount: u64,
        severity: u8,
    ) -> bool {
        let existing = self.open(kind).is_some();
        let changed =
            (enabled || existing) && self.shortage(kind, tick, sites, amount, Some(severity));
        if changed && !existing && amount > 0 && severity >= 3 {
            self.critical_revision = self.critical_revision.saturating_add(1);
        }
        changed
    }

    fn venue_sessions(&mut self, city: &City, tick: u32, enabled: bool) -> bool {
        let day = tick / DAY;
        let mut changed = false;
        for event in self
            .records
            .iter_mut()
            .filter(|event| event.kind.venue() && !event.phase.terminal())
        {
            let facility = event
                .sites
                .first()
                .and_then(|site| city.specializations.facilities.get(site));
            let live = event.starts / DAY == day
                && facility.is_some_and(|facility| {
                    facility.active && facility.session_day == Some(day) && facility.slots > 0
                });
            if event.phase == Phase::Forecast {
                if live {
                    event.phase = Phase::Active;
                    event.amount = u64::from(facility.unwrap().bookings);
                    changed = true;
                } else if !enabled || facility.is_none() || tick >= event.starts.saturating_add(150)
                {
                    event.phase = Phase::Cancelled;
                    event.ends = Some(tick);
                    changed = true;
                }
            } else if !live {
                event.phase = if event.starts / DAY == day {
                    Phase::Cancelled
                } else {
                    Phase::Resolved
                };
                event.ends = Some(tick);
                changed = true;
            }
        }
        if enabled {
            let mut active = self
                .records
                .iter()
                .filter(|event| event.kind.venue() && !event.phase.terminal())
                .count();
            for (&site, facility) in &city.specializations.facilities {
                let kind = match facility.operation.as_str() {
                    "festival" => Kind::CityFestival,
                    "concert_hall" | "theatre" | "hologram_theater" => Kind::Concert,
                    "arena" | "racetrack" => Kind::SportsTournament,
                    _ => continue,
                };
                if !facility.active {
                    continue;
                }
                if facility.session_day == Some(day) && facility.slots > 0 {
                    if let Some(event) = self.records.iter_mut().find(|event| {
                        event.kind == kind
                            && event.sites.first() == Some(&site)
                            && event.starts / DAY == day
                            && !event.phase.terminal()
                    }) {
                        if event.phase == Phase::Active
                            && event.amount != u64::from(facility.bookings)
                        {
                            event.amount = u64::from(facility.bookings);
                            changed = true;
                        }
                    } else if active < 16 {
                        let id = self.id();
                        self.records.push(Event {
                            id,
                            kind,
                            phase: Phase::Active,
                            created: tick,
                            starts: tick,
                            ends: None,
                            severity: 1,
                            area: None,
                            sites: vec![site],
                            affected: 1,
                            roads: 0,
                            amount: u64::from(facility.bookings),
                            condition_loss: 0,
                        });
                        active += 1;
                        changed = true;
                    }
                }
                let Some(spec) = crate::specialized::visit_spec(&facility.operation) else {
                    continue;
                };
                let next_day = day.saturating_add(1);
                let starts = next_day.saturating_mul(DAY);
                if active < 16
                    && starts > tick
                    && next_day.is_multiple_of(spec.schedule)
                    && !self.records.iter().any(|event| {
                        event.kind == kind
                            && event.sites.first() == Some(&site)
                            && event.starts / DAY == next_day
                    })
                {
                    let id = self.id();
                    self.records.push(Event {
                        id,
                        kind,
                        phase: Phase::Forecast,
                        created: tick,
                        starts,
                        ends: None,
                        severity: 1,
                        area: None,
                        sites: vec![site],
                        affected: 1,
                        roads: 0,
                        amount: u64::from(spec.slots),
                        condition_loss: 0,
                    });
                    active += 1;
                    changed = true;
                }
            }
        }
        changed
    }

    fn observe_existing_systems(&mut self, city: &City, tick: u32) -> bool {
        let rules = profile_rules();
        let mut changed = false;
        let blocked_routes = city
            .buses
            .routes
            .iter()
            .filter(|route| route.blocked)
            .count() as u64;
        changed |= self.signal(
            rules.incidents,
            Kind::TransitDisruption,
            tick,
            vec![],
            blocked_routes,
            2,
        );
        let blocked_cargo = city
            .logistics
            .active_shipments
            .iter()
            .filter_map(|&index| city.logistics.shipments.get(index))
            .filter(|shipment| shipment.state == crate::logistics::CargoState::Blocked)
            .count() as u64;
        changed |= self.signal(
            rules.economy_events() || rules.planetary_events(),
            Kind::SupplyDisruption,
            tick,
            vec![],
            blocked_cargo,
            2,
        );
        changed |= self.venue_sessions(city, tick, rules.culture_events());

        // Daily environmental and financial reports already summarize the
        // underlying service, household, network and treasury simulation.
        if tick.is_multiple_of(DAY) || self.open(Kind::StructuralRisk).is_some() {
            let structural: Vec<_> = city
                .sites
                .iter()
                .enumerate()
                .filter_map(|(site, building)| {
                    (building.kind >= 0
                        && building.condition <= 20
                        && crate::management::building_damage_enabled())
                    .then_some(site)
                })
                .collect();
            let amount = structural.len() as u64;
            changed |= self.signal(
                rules.disasters,
                Kind::StructuralRisk,
                tick,
                structural,
                amount,
                3,
            );
        }
        if tick.is_multiple_of(DAY) {
            let smog: Vec<_> = city
                .sites
                .iter()
                .zip(&city.services.fields)
                .enumerate()
                .filter_map(|(site, (building, field))| {
                    (building.kind >= 0 && field.pollution >= 50).then_some(site)
                })
                .collect();
            let amount = smog.len() as u64;
            changed |= self.signal(rules.weather, Kind::Smog, tick, smog, amount, 2);
            let hot = matches!(self.weather(), Some(Kind::HeatWave | Kind::Drought));
            let hot_sites: Vec<_> = city
                .sites
                .iter()
                .zip(&city.services.fields)
                .enumerate()
                .filter_map(|(site, (building, field))| {
                    (hot && building.kind >= 0 && building.levels >= 3 && field.amenity < 15)
                        .then_some(site)
                })
                .collect();
            let amount = hot_sites.len() as u64;
            changed |= self.signal(
                rules.weather,
                Kind::UrbanHeatIsland,
                tick,
                hot_sites,
                amount,
                2,
            );
            let care = city
                .services
                .facilities
                .values()
                .filter(|facility| facility.kind == crate::services::ServiceKind::Clinic)
                .fold(0u64, |sum, facility| {
                    sum + u64::from(facility.staffed_capacity)
                });
            changed |= self.signal(
                rules.health_events(),
                Kind::HealthPressure,
                tick,
                vec![],
                u64::from(city.services.patients).saturating_sub(care),
                2,
            );
            if let Some(day) = city.strategy.history.last() {
                let occupancy = if day.housing == 0 {
                    0
                } else {
                    u64::from(day.occupied) * 100 / u64::from(day.housing)
                };
                changed |= self.signal(
                    rules.health_events(),
                    Kind::HousingPressure,
                    tick,
                    vec![],
                    if day.residents > 0 && occupancy >= 95 {
                        occupancy
                    } else {
                        0
                    },
                    2,
                );
                let access =
                    if day.residents > 0 && day.service_percent < 60 && day.satisfaction < 45 {
                        u64::from(100 - day.service_percent)
                    } else {
                        0
                    };
                changed |= self.signal(
                    rules.governance_events(),
                    Kind::ServiceAccessConcern,
                    tick,
                    vec![],
                    access,
                    2,
                );
                let fiscal = if city.strategy.history.len() >= 3 {
                    city.strategy.forecast_30_days.min(0).unsigned_abs()
                } else {
                    0
                };
                changed |= self.signal(
                    rules.economy_events(),
                    Kind::FiscalPressure,
                    tick,
                    vec![],
                    fiscal,
                    2,
                );
                let persistent = city.strategy.history.len() >= 7
                    && city
                        .strategy
                        .history
                        .iter()
                        .rev()
                        .take(7)
                        .all(|day| day.pollution >= 20);
                changed |= self.signal(
                    rules.weather,
                    Kind::PersistentPollution,
                    tick,
                    vec![],
                    if persistent {
                        u64::from(day.pollution)
                    } else {
                        0
                    },
                    2,
                );
            }
        }
        changed
    }

    fn observe_damage_recovery(&mut self, city: &City, tick: u32) -> bool {
        let mut changed = false;
        for event in self
            .records
            .iter_mut()
            .filter(|event| event.kind.damage_event() && !event.phase.terminal())
        {
            if tick < event.starts.saturating_add(150) {
                continue;
            }
            if event.kind == Kind::IndustrialExplosion
                && city.services.incidents.iter().any(|incident| {
                    Some(&incident.site) == event.sites.first()
                        && incident.kind == IncidentKind::Fire
                        && incident.created == event.starts
                        && matches!(
                            incident.status,
                            IncidentStatus::Waiting | IncidentStatus::Responding
                        )
                })
            {
                continue;
            }
            let pending = event.condition_loss > 0
                && event
                    .sites
                    .iter()
                    .any(|&site| city.sites[site].kind >= 0 && city.sites[site].condition < 100);
            let phase = if pending {
                Phase::Recovering
            } else {
                Phase::Resolved
            };
            if event.phase != phase {
                event.phase = phase;
                changed = true;
            }
            if phase == Phase::Resolved {
                event.ends = Some(tick);
            }
        }
        changed
    }

    pub fn life_support(&mut self, tick: u32, deficit: u64) -> bool {
        let changed = self.signal(
            profile_rules().planetary_events(),
            Kind::LifeSupportShortage,
            tick,
            vec![],
            deficit,
            4,
        );
        self.prune();
        changed
    }

    // Observe owning domain state, never apply damage again during reporting or loading.
    fn observe(&mut self, city: &City, tick: u32, seed: u32, size: usize, automatic: bool) -> bool {
        self.tick = tick;
        if !city.founded {
            return false;
        }
        let weather_enabled = if city.event_world.is_some() {
            profile_rules().planetary_events()
        } else {
            profile_rules().weather
        };
        let mut changed = self.daily_weather(tick, seed, weather_enabled, city.event_world);
        self.manual_power.retain(|id| {
            city.utilities
                .power
                .conduits
                .get(id)
                .is_some_and(|branch| !branch.open)
        });
        self.manual_water.retain(|id| {
            city.utilities
                .water
                .conduits
                .get(id)
                .is_some_and(|branch| !branch.open)
        });
        let recent: BTreeSet<_> = city
            .services
            .incidents
            .iter()
            .rev()
            .take(HISTORY)
            .map(|i| i.id)
            .collect();
        self.repaired_incidents.retain(|id| recent.contains(id));
        for incident in city.services.incidents.iter().rev().take(HISTORY) {
            if incident.status == IncidentStatus::Damage
                && city.sites[incident.site].condition == 100
            {
                changed |= self.repaired_incidents.insert(incident.id);
            }
        }
        if let Some(terrain) = &city.terrain {
            let affected = terrain.flooded.len();
            let roads = terrain.closed.len() + city.urban.closed.len();
            if affected + roads > 0 && self.open(Kind::Flood).is_none() {
                // A version-20 save may already contain flood effects.
                self.flood_started(None, tick, 0);
                changed = true;
            }
            if let Some(i) = self.open(Kind::Flood) {
                let event = &mut self.records[i];
                if event.phase != Phase::Forecast {
                    let sites: Vec<_> = terrain.flooded.iter().take(SAMPLE).copied().collect();
                    let phase = if affected + roads == 0 {
                        Phase::Resolved
                    } else if city.plans.iter().any(|p| {
                        p.directive.family == crate::management::Family::Recovery
                            && p.projects.iter().any(|p| {
                                !matches!(
                                    p.status,
                                    crate::management::Status::Cancelled
                                        | crate::management::Status::Complete
                                )
                            })
                    }) {
                        Phase::Recovering
                    } else {
                        event.phase
                    };
                    changed |= event.affected != affected
                        || event.roads != roads
                        || event.sites != sites
                        || event.phase != phase;
                    if phase != Phase::Resolved {
                        event.affected = affected;
                        event.roads = roads;
                    }
                    if phase == Phase::Resolved {
                        event.ends = Some(tick);
                    } else if !sites.is_empty() {
                        event.sites = sites;
                    }
                    event.phase = phase;
                }
            }
        }
        let power = city
            .utilities
            .power
            .demand
            .saturating_sub(city.utilities.power.delivered);
        let water = city
            .utilities
            .water
            .demand
            .saturating_sub(city.utilities.water.delivered);
        for (kind, amount) in [(Kind::PowerShortage, power), (Kind::WaterShortage, water)] {
            let sites = if amount == 0 {
                vec![]
            } else {
                city.utilities
                    .coverage
                    .iter()
                    .enumerate()
                    .filter_map(|(id, c)| {
                        let lacking = if kind == Kind::PowerShortage {
                            c.power < c.power_demand
                        } else {
                            c.water < c.water_demand
                        };
                        (city.sites[id].kind >= 0 && lacking).then_some(id)
                    })
                    .collect()
            };
            changed |= self.shortage(kind, tick, sites, u64::from(amount), None);
        }
        let mut sites = vec![];
        let mut waste = 0u64;
        for (id, &stored) in city.utilities.waste.stored.iter().enumerate() {
            if stored >= 80 {
                sites.push(id);
                waste = waste.saturating_add(stored);
            }
        }
        changed |= self.shortage(Kind::WasteOverload, tick, sites, waste, None);
        changed |= self.observe_existing_systems(city, tick);
        changed |= self.observe_damage_recovery(city, tick);

        if automatic
            && self.automatic_floods
            && profile_rules().disasters
            && tick.is_multiple_of(DAY)
            && self.open(Kind::Flood).is_none()
        {
            // A stable daily seeded opportunity, evaluated only in a developed floodplain.
            let day = tick / DAY;
            let interval = match profile_rules().frequency {
                0 => 30,
                2 => 10,
                _ => 20,
            };
            let forecast_days = if city
                .specializations
                .facilities
                .values()
                .any(|facility| facility.active && facility.operation == "weather_observatory")
            {
                3
            } else {
                1
            };
            let opportunity = (0..forecast_days).find(|offset| {
                let forecast_day = day + offset;
                let mut hash = seed ^ forecast_day.wrapping_mul(0x9e3779b9);
                hash ^= hash >> 16;
                hash = hash.wrapping_mul(0x85ebca6b);
                hash ^= hash >> 13;
                forecast_day > 0 && hash.is_multiple_of(interval)
            });
            if let Some(offset) = opportunity {
                if let Some(area) = city
                    .areas
                    .iter()
                    .filter(|a| Self::can_schedule(city, a, size).is_ok())
                    .find(|a| {
                        a.lots(size).is_ok_and(|lots| {
                            lots.iter().any(|&id| {
                                city.sites[id].kind >= 0
                                    && city.terrain.as_ref().unwrap().cells[id].floodplain
                            })
                        })
                    })
                {
                    if let Ok(sites) = Self::can_schedule(city, area, size) {
                        changed |= self
                            .schedule(area.clone(), sites, tick, (offset + 1) * DAY)
                            .is_ok();
                    }
                }
            }
        }
        self.prune();
        changed
    }

    pub fn report(&self, city: &City, tick: u32) -> serde_json::Value {
        let mut events = self.records.clone();
        // Existing incident IDs and status are the authoritative fire/safety lifecycle.
        for incident in city.services.incidents.iter().rev().take(HISTORY) {
            let phase = match incident.status {
                IncidentStatus::Waiting | IncidentStatus::Responding => Phase::Active,
                IncidentStatus::Resolved => Phase::Resolved,
                IncidentStatus::Damage
                    if self.repaired_incidents.contains(&incident.id)
                        || city.sites[incident.site].condition >= 100 =>
                {
                    Phase::Resolved
                }
                IncidentStatus::Damage => Phase::Recovering,
            };
            events.push(Event {
                id: format!("incident-{}", incident.id),
                kind: if incident.kind == IncidentKind::Fire {
                    Kind::Fire
                } else {
                    Kind::Safety
                },
                phase,
                created: incident.created,
                starts: incident.created,
                ends: incident
                    .response_ticks
                    .map(|duration| incident.created.saturating_add(duration)),
                severity: if incident.kind == IncidentKind::Fire {
                    3
                } else {
                    2
                },
                area: None,
                sites: vec![incident.site],
                affected: 1,
                roads: 0,
                amount: u64::from(100u8.saturating_sub(city.sites[incident.site].condition)),
                condition_loss: 0,
            });
        }
        events.sort_by_key(|e| {
            (
                e.phase.terminal(),
                std::cmp::Reverse(e.created),
                e.id.clone(),
            )
        });
        serde_json::json!({"tick":tick,"day":tick / DAY + 1,"year":tick / DAY / 365 + 1,"day_of_year":tick / DAY % 365 + 1,"automatic_floods":self.automatic_floods,"events":events})
    }

    fn valid(&self, city: &City, size: usize, tick: u32) -> bool {
        let mut ids = BTreeSet::new();
        self.next < u64::MAX - 1
            && self.records.len() <= HISTORY + 35
            && self.tick <= tick
            && self.records.iter().all(|e| {
                e.id.strip_prefix("event-")
                    .and_then(|n| n.parse::<u64>().ok())
                    .is_some_and(|id| id > 0 && id <= self.next && ids.insert(id))
                    && e.created <= tick
                    && e.starts >= e.created
                    && e.ends.is_none_or(|end| end >= e.created && end <= tick)
                    && (1..=5).contains(&e.severity)
                    && e.sites.len() <= SAMPLE
                    && e.sites.iter().all(|&s| s < city.sites.len())
                    && (e.kind != Kind::IndustrialExplosion
                        || (!e.sites.is_empty()
                            && e.sites.len() <= 9
                            && e.affected == e.sites.len()
                            && e.sites.iter().copied().collect::<BTreeSet<_>>().len()
                                == e.sites.len()
                            && e.condition_loss <= e.sites.len() as u64 * 100))
                    && e.affected <= city.sites.len()
                    && e.area.as_ref().is_none_or(|a| a.lots(size).is_ok())
            })
            && self.repaired_incidents.len() <= HISTORY
            && self.repaired_incidents.iter().all(|id| {
                city.services
                    .incidents
                    .iter()
                    .any(|incident| incident.id == *id)
            })
            && self
                .manual_power
                .iter()
                .all(|id| city.utilities.power.conduits.contains_key(id))
            && self
                .manual_water
                .iter()
                .all(|id| city.utilities.water.conduits.contains_key(id))
    }
}

impl City {
    /// A rare seeded industrial accident. The origin is a commissioned workshop;
    /// only occupied neighboring parcels receive the one-time blast damage.
    pub(crate) fn advance_industrial_explosions(&mut self, tick: u32, seed: u32, size: usize) {
        let rules = profile_rules();
        if !self.founded || !rules.incidents || tick == 0 || !tick.is_multiple_of(DAY) {
            return;
        }
        let kind = Kind::IndustrialExplosion;
        if self.events.open(kind).is_some()
            || self
                .events
                .records
                .iter()
                .any(|e| e.kind == kind && e.created == tick)
        {
            return;
        }
        let mut hash = seed ^ (tick / DAY).wrapping_mul(0x9e3779b9) ^ 0x49f3a5c8;
        hash ^= hash >> 16;
        hash = hash.wrapping_mul(0x85ebca6b);
        hash ^= hash >> 13;
        let period = match rules.frequency {
            0 => 180,
            2 => 45,
            _ => 90,
        };
        if !hash.is_multiple_of(period) {
            return;
        }
        let origin = self
            .sites
            .iter()
            .enumerate()
            .filter(|(id, site)| {
                site.kind == 3
                    && site.levels > 0
                    && site.condition > 0
                    && !self.services.incidents.iter().any(|incident| {
                        incident.site == *id
                            && incident.kind == IncidentKind::Fire
                            && matches!(
                                incident.status,
                                IncidentStatus::Waiting | IncidentStatus::Responding
                            )
                    })
            })
            .min_by_key(|(id, site)| (site.condition, hash ^ (*id as u32).wrapping_mul(0x27d4eb2d)))
            .map(|(id, _)| id);
        let Some(origin) = origin else {
            return;
        };
        let (x, z) = (origin % size, origin / size);
        let mut sites = vec![origin];
        for row in z.saturating_sub(1)..=(z + 1).min(size - 1) {
            for col in x.saturating_sub(1)..=(x + 1).min(size - 1) {
                let site = row * size + col;
                if site != origin && self.sites[site].kind >= 0 {
                    sites.push(site);
                }
            }
        }
        let area = self
            .areas
            .iter()
            .find(|area| {
                area.contains(
                    (x as f64 - size as f64 / 2. + 1.5) * 50.,
                    (z as f64 - size as f64 / 2. + 1.5) * 50.,
                )
            })
            .cloned();
        let mut condition_loss = 0;
        if crate::management::building_damage_enabled() {
            for &site in &sites {
                let distance = (site % size).abs_diff(x) + (site / size).abs_diff(z);
                let base = match distance {
                    0 => 55,
                    1 => 24,
                    _ => 12,
                };
                let building = &mut self.sites[site];
                let previous = building.condition;
                building.condition = previous.saturating_sub(rules.damage(base));
                condition_loss += u64::from(previous - building.condition);
            }
        }
        let id = self.events.id();
        self.events.records.push(Event {
            id,
            kind,
            phase: Phase::Active,
            created: tick,
            starts: tick,
            ends: None,
            severity: 3 + rules.severity.min(2),
            area,
            affected: sites.len(),
            sites,
            roads: 0,
            amount: 0,
            condition_loss,
        });
        // Reuse the emergency dispatch lifecycle for the actual secondary fire.
        self.start_incident(origin, IncidentKind::Fire, tick);
        self.events.critical_revision = self.events.critical_revision.saturating_add(1);
        self.events.prune();
        self.revision += 1;
    }

    pub(crate) fn advance_geological_hazards(&mut self, tick: u32, seed: u32, size: usize) {
        if !self.founded || !profile_rules().disasters || !tick.is_multiple_of(DAY) || tick == 0 {
            return;
        }
        let Some(terrain) = self.terrain.as_ref() else {
            return;
        };
        if self.event_world.is_some() && self.event_world != Some(crate::campaign::World::StoneRing)
        {
            return;
        }
        let day = tick / DAY;
        let mut hash = seed ^ day.wrapping_mul(0x27d4eb2d);
        hash ^= hash >> 16;
        let period = match profile_rules().frequency {
            0 => 180,
            2 => 45,
            _ => 90,
        };
        let rainfall = matches!(
            self.events.weather(),
            Some(Kind::HeavyRain | Kind::Thunderstorm)
        );
        let kind = if rainfall && hash.is_multiple_of(period / 3) {
            Kind::Landslide
        } else if terrain.seed.is_multiple_of(3) && hash.is_multiple_of(period) {
            Kind::Earthquake
        } else {
            return;
        };
        if self.events.open(kind).is_some()
            || self
                .events
                .records
                .iter()
                .any(|e| e.kind == kind && e.created == tick)
        {
            return;
        }
        let steep = |site: usize| {
            let cell = &terrain.cells[site];
            let x = site % size;
            let z = site / size;
            let neighbors = [
                x.checked_sub(1).map(|x| z * size + x),
                (x + 1 < size).then_some(site + 1),
                z.checked_sub(1).map(|z| z * size + x),
                (z + 1 < size).then_some(site + size),
            ];
            neighbors.into_iter().flatten().any(|id| {
                !terrain.cells[id].water
                    && cell.elevation.abs_diff(terrain.cells[id].elevation) >= 2
            })
        };
        let selected = self.areas.iter().find_map(|area| {
            let sites: Vec<_> = area
                .lots(size)
                .ok()?
                .into_iter()
                .filter(|&site| {
                    self.sites[site].kind >= 0
                        && !terrain.cells[site].water
                        && (kind == Kind::Earthquake || steep(site))
                })
                .take(SAMPLE)
                .collect();
            (!sites.is_empty()).then(|| (area.clone(), sites))
        });
        let Some((area, sites)) = selected else {
            return;
        };
        let base = if kind == Kind::Earthquake { 35 } else { 25 };
        let mut condition_loss = 0u64;
        if crate::management::building_damage_enabled() {
            for &site in &sites {
                let building = &mut self.sites[site];
                let prior = building.condition;
                building.condition = prior.saturating_sub(profile_rules().damage(base));
                condition_loss += u64::from(prior - building.condition);
            }
        }
        let id = self.events.id();
        self.events.records.push(Event {
            id,
            kind,
            phase: Phase::Active,
            created: tick,
            starts: tick,
            ends: None,
            severity: 3,
            area: Some(area),
            affected: sites.len(),
            sites,
            roads: 0,
            amount: 0,
            condition_loss,
        });
        self.events.critical_revision = self.events.critical_revision.saturating_add(1);
        self.events.prune();
        self.revision += 1;
    }
    pub(crate) fn update_weather(&mut self, tick: u32, seed: u32) {
        let enabled = if self.event_world.is_some() {
            profile_rules().planetary_events()
        } else {
            profile_rules().weather
        };
        if self.founded
            && self
                .events
                .daily_weather(tick, seed, enabled, self.event_world)
        {
            self.revision += 1;
        }
    }
    pub fn observe_events(&mut self, tick: u32, seed: u32, size: usize, automatic: bool) {
        let mut events = std::mem::take(&mut self.events);
        if events.observe(self, tick, seed, size, automatic) {
            self.revision += 1;
        }
        self.events = events;
    }
    pub fn event_report(&self) -> serde_json::Value {
        self.events.report(self, self.events.tick)
    }
}

pub type Snapshot = BTreeMap<String, Events>;
pub fn capture(
    active: &crate::population::Population,
    campaign: Option<&crate::campaign::Campaign>,
) -> Snapshot {
    std::iter::once(active)
        .chain(campaign.into_iter().flat_map(|c| c.offscreen.values()))
        .filter_map(|p| p.management.as_ref())
        .map(|c| (c.id.clone(), c.events.clone()))
        .collect()
}
pub fn restore(
    active: &mut crate::population::Population,
    campaign: Option<&mut crate::campaign::Campaign>,
    mut data: Snapshot,
    legacy: bool,
) -> bool {
    let worlds: BTreeMap<_, _> = campaign.as_ref().map_or_else(BTreeMap::new, |campaign| {
        campaign
            .colonies
            .iter()
            .map(|(id, colony)| (id.clone(), colony.world))
            .collect()
    });
    for population in
        std::iter::once(active).chain(campaign.into_iter().flat_map(|c| c.offscreen.values_mut()))
    {
        let tick = population.event_tick();
        let seed = population.world_seed();
        if let Some(city) = &mut population.management {
            city.event_world = worlds.get(&city.id).copied();
            let size = city.sites.len().isqrt();
            if legacy {
                city.observe_events(tick, seed, size, false);
            } else if let Some(state) = data.remove(&city.id) {
                if !state.valid(city, size, tick) {
                    return false;
                }
                city.events = state;
            } else {
                return false;
            }
        }
    }
    data.is_empty()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn industrial_blast_has_bounded_damage_secondary_fire_and_one_time_recovery() {
        let size = 12;
        let origin = 65;
        let adjacent = origin + 1;
        let diagonal = origin + size + 1;
        let distant = 130;
        let mut kinds = vec![-1; size * size];
        kinds[origin] = 3;
        kinds[adjacent] = 0;
        kinds[diagonal] = 1;
        kinds[distant] = 0;
        let make_city = || {
            City::new(
                "blast-test".into(),
                true,
                &kinds,
                vec![1; size * size],
                vec![false; size * size],
                vec![0; crate::plan::segments(size)],
            )
            .unwrap()
        };
        let seed = 19;
        let tick = DAY;
        let mut city = make_city();
        city.advance_industrial_explosions(tick, seed, size);
        let event = city
            .events
            .records
            .iter()
            .find(|e| e.kind == Kind::IndustrialExplosion)
            .unwrap()
            .clone();
        assert_eq!(event.sites, vec![origin, adjacent, diagonal]);
        assert_eq!(event.condition_loss, 55 + 24 + 12);
        assert_eq!(city.sites[origin].condition, 45);
        assert_eq!(city.sites[adjacent].condition, 76);
        assert_eq!(city.sites[diagonal].condition, 88);
        assert_eq!(city.sites[distant].condition, 100);
        assert_eq!(city.services.incidents.len(), 1);
        assert_eq!(city.services.incidents[0].kind, IncidentKind::Fire);
        assert_eq!(city.services.incidents[0].site, origin);
        city.advance_industrial_explosions(tick, seed, size);
        assert_eq!(city.sites[origin].condition, 45);
        assert_eq!(city.services.incidents.len(), 1);
        assert_eq!(
            city.events
                .records
                .iter()
                .filter(|e| e.kind == Kind::IndustrialExplosion)
                .count(),
            1
        );
        city.observe_events(tick + 150, seed, size, false);
        let phase = |city: &City| {
            city.events
                .records
                .iter()
                .find(|e| e.id == event.id)
                .unwrap()
                .phase
        };
        assert_eq!(phase(&city), Phase::Active);
        let incident_id = city.services.incidents[0].id;
        city.resolve_incident(incident_id, tick + 151);
        city.observe_events(tick + 300, seed, size, false);
        assert_eq!(phase(&city), Phase::Recovering);
        city.restore_building_condition();
        city.observe_events(tick + 450, seed, size, false);
        assert_eq!(phase(&city), Phase::Resolved);

        let mut disabled = make_city();
        let original = profile_rules();
        crate::management::set_profile_rules(crate::management::ProfileRules {
            incidents: false,
            ..original
        });
        disabled.advance_industrial_explosions(tick, seed, size);
        crate::management::set_profile_rules(original);
        assert!(disabled.events.records.is_empty());
        assert!(disabled.services.incidents.is_empty());
        let mut protected = make_city();
        crate::management::set_building_damage_enabled(false);
        protected.advance_industrial_explosions(tick, seed, size);
        crate::management::set_building_damage_enabled(true);
        assert!(protected.sites.iter().all(|s| s.condition == 100));
        assert_eq!(protected.events.records[0].condition_loss, 0);
        let mut nonindustrial = make_city();
        nonindustrial.sites[origin].kind = 0;
        nonindustrial.advance_industrial_explosions(tick, seed, size);
        assert!(nonindustrial.events.records.is_empty());
    }

    #[test]
    fn weather_forecast_promotes_the_same_id_and_only_observations_affect_load() {
        let seed = 1842;
        let day = (0..365)
            .find(|&day| weather_for_day(seed, day).0 != weather_for_day(seed, day + 1).0)
            .unwrap();
        let mut events = Events::default();
        assert!(events.daily_weather(day * DAY, seed, true, None));
        let forecast = events
            .records
            .iter()
            .find(|event| event.phase == Phase::Forecast)
            .unwrap()
            .clone();
        assert_eq!(events.weather(), Some(weather_for_day(seed, day).0));
        assert!(!events.daily_weather(day * DAY + 1, seed, true, None));
        let mut restored = events.clone();
        assert!(events.daily_weather((day + 1) * DAY, seed, true, None));
        restored.daily_weather((day + 1) * DAY, seed, true, None);
        assert_eq!(events, restored);
        let active = events
            .records
            .iter()
            .find(|event| event.id == forecast.id)
            .unwrap();
        assert_eq!(active.phase, Phase::Active);
        assert_eq!(active.amount, forecast.amount);
        assert_eq!(events.weather(), Some(forecast.kind));
        events.daily_weather((day + 2) * DAY, seed, false, None);
        assert!(events.weather().is_none());
        assert!(events.records.iter().all(|event| event.phase.terminal()));
    }

    #[test]
    fn weather_seasons_produce_every_condition_and_history_is_bounded() {
        let mut conditions = vec![];
        let mut events = Events::default();
        for day in 0..365 {
            let (kind, _, _) = weather_for_day(1842, day);
            if !conditions.contains(&kind) {
                conditions.push(kind);
            }
            events.daily_weather(day * DAY, 1842, true, None);
        }
        assert_eq!(conditions.len(), 10);
        assert!(events.records.len() <= HISTORY + 2);
        assert_eq!(
            events
                .records
                .iter()
                .filter(|event| event.phase == Phase::Active)
                .count(),
            1
        );
    }

    #[test]
    fn observed_signals_preserve_identity_and_pause_once_for_critical_onset() {
        let mut events = Events::default();
        assert!(events.signal(true, Kind::StructuralRisk, 100, vec![1], 1, 3));
        let id = events.records[0].id.clone();
        let revision = events.critical_revision;
        assert!(revision > 0);
        assert!(!events.signal(true, Kind::StructuralRisk, 101, vec![1], 1, 3));
        assert!(events.signal(false, Kind::StructuralRisk, 102, vec![1, 2], 2, 3));
        assert_eq!(events.critical_revision, revision);
        assert_eq!(events.records[0].id, id);
        assert!(events.signal(false, Kind::StructuralRisk, 103, vec![], 0, 3));
        assert_eq!(events.records[0].phase, Phase::Resolved);
        assert!(!events.signal(false, Kind::StructuralRisk, 104, vec![2], 1, 3));
    }

    #[test]
    fn planetary_forecast_never_creates_terrestrial_rain_on_mars_or_moon() {
        use crate::campaign::World;
        for day in 0..365 {
            let (mars, _, _) = weather_for_world(1842, day, Some(World::Mars));
            assert!(matches!(
                mars,
                Kind::MartianDustStorm | Kind::ThermalExtremes
            ));
            assert_eq!(
                weather_for_world(1842, day, Some(World::Moon)).0,
                Kind::ThermalExtremes
            );
        }
    }

    #[test]
    fn seeded_earthquake_records_actual_condition_loss_once_and_resolves_after_repair() {
        let size = 32;
        let seed = 1842;
        let make_city = || {
            let mut city = City::new(
                "quake".into(),
                true,
                &vec![0; size * size],
                vec![1; size * size],
                vec![false; size * size],
                vec![0; crate::plan::segments(size)],
            )
            .unwrap();
            city.terrain = Some(crate::terrain::Terrain::generate(size, seed));
            city.areas = crate::terrain::Terrain::districts(size);
            city
        };
        let day = (1u32..1000)
            .find(|day| {
                let mut hash = seed ^ day.wrapping_mul(0x27d4eb2d);
                hash ^= hash >> 16;
                hash.is_multiple_of(90)
            })
            .unwrap();
        let tick = day * DAY;
        let mut city = make_city();
        city.advance_geological_hazards(tick, seed, size);
        let event = city
            .events
            .records
            .iter()
            .find(|event| event.kind == Kind::Earthquake)
            .unwrap()
            .clone();
        let lost = city
            .sites
            .iter()
            .map(|site| u64::from(100 - site.condition))
            .sum::<u64>();
        assert!(lost > 0);
        assert_eq!(lost, event.condition_loss);
        city.advance_geological_hazards(tick, seed, size);
        assert_eq!(
            city.events
                .records
                .iter()
                .filter(|event| event.kind == Kind::Earthquake)
                .count(),
            1
        );
        assert_eq!(
            city.sites
                .iter()
                .map(|site| u64::from(100 - site.condition))
                .sum::<u64>(),
            lost
        );
        city.observe_events(tick + 150, seed, size, false);
        assert_eq!(
            city.events
                .records
                .iter()
                .find(|e| e.id == event.id)
                .unwrap()
                .phase,
            Phase::Recovering
        );
        city.restore_building_condition();
        city.observe_events(tick + 300, seed, size, false);
        assert_eq!(
            city.events
                .records
                .iter()
                .find(|e| e.id == event.id)
                .unwrap()
                .phase,
            Phase::Resolved
        );
        let mut protected = make_city();
        crate::management::set_building_damage_enabled(false);
        protected.advance_geological_hazards(tick, seed, size);
        crate::management::set_building_damage_enabled(true);
        assert!(protected.sites.iter().all(|site| site.condition == 100));
        assert_eq!(
            protected
                .events
                .records
                .iter()
                .find(|e| e.kind == Kind::Earthquake)
                .unwrap()
                .condition_loss,
            0
        );
    }

    #[test]
    fn automatic_flood_forecast_is_seeded_and_uses_developed_floodplain() {
        let size = 32;
        let mut city = City::new(
            "events".into(),
            true,
            &vec![0; size * size],
            vec![1; size * size],
            vec![false; size * size],
            vec![0; crate::plan::segments(size)],
        )
        .unwrap();
        city.terrain = Some(crate::terrain::Terrain::generate(size, 1842));
        city.areas = crate::terrain::Terrain::districts(size);
        let mut a = Events {
            automatic_floods: true,
            ..Events::default()
        };
        let mut b = a.clone();
        for day in 1..=200 {
            a.observe(&city, day * DAY, 1842, size, true);
            b.observe(&city, day * DAY, 1842, size, true);
            assert_eq!(a, b);
            if let Some(index) = a.open(Kind::Flood) {
                let flood = &a.records[index];
                assert_eq!(flood.phase, Phase::Forecast);
                assert!(flood.affected > 0);
                assert_eq!(flood.starts, (day + 1) * DAY);
                assert!(a.due(flood.starts - 1).is_none());
                assert!(a.due(flood.starts).is_some());
                return;
            }
        }
        panic!("No forecast in the seeded 200-day sweep");
    }
}
