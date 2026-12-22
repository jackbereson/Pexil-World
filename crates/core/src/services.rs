//! Capacity-constrained civic facilities and geographic quality-of-life fields.
use crate::management::City;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[cfg(test)]
mod staffing_tests {
    use super::*;

    #[test]
    fn ordinary_job_capacity_is_limited_by_funded_payroll() {
        let mut kinds = [-1; 144];
        kinds[0] = 1;
        let mut city = City::new("funded-jobs".into(), true, &kinds, vec![2; 144], vec![false; 144], vec![0; crate::plan::segments(12)]).unwrap();
        city.open_businesses(0);
        city.logistics.businesses.get_mut(&0).unwrap().balance = 360;
        assert_eq!(city.job_capacity(0), 16);
        assert_eq!(city.operating_job_capacity(0, &city.operating_staff_targets()), 3);
    }

    #[test]
    fn clinic_staffing_preserves_headroom_without_funding_unused_capacity() {
        let mut city = City::new("clinic-staffing".into(), true, &[-1; 144], vec![1; 144], vec![false; 144], vec![0; crate::plan::segments(12)]).unwrap();
        city.services.commission(0, ServiceKind::Clinic, 60);
        city.services.commission(1, ServiceKind::Clinic, 60);
        assert_eq!(city.operating_staff_targets()[&0], 15);
        city.record_day(3600, 96, 48, 70);
        city.services.patients = 40;
        let staffed = city.operating_staff_targets();
        assert_eq!(staffed[&0], 6);
        assert_eq!(staffed[&1], 6);
        city.services.patients = 120;
        assert_eq!(city.operating_staff_targets()[&0], 15);
    }
}

pub const MAINTENANCE_RADIUS: usize = 6;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ServiceKind {
    School,
    Clinic,
    Fire,
    Police,
    Park,
    Maintenance,
}
impl ServiceKind {
    pub fn max_capacity(self) -> u32 {
        match self {
            Self::School => 120,
            Self::Clinic => 60,
            Self::Fire | Self::Police => 24,
            Self::Park => 200,
            Self::Maintenance => 24,
        }
    }
    pub fn ratio(self) -> u32 {
        match self {
            Self::School => 8,
            Self::Clinic => 4,
            Self::Fire | Self::Police => 2,
            Self::Park => u32::MAX,
            Self::Maintenance => 2,
        }
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Facility {
    pub site: usize,
    pub kind: ServiceKind,
    pub capacity: u32,
    pub staff: u32,
    pub staffed_capacity: u32,
    pub bookings: u32,
    pub visits: u64,
    pub daily_visits: u32,
    pub operating: u64,
}
impl Facility {
    pub fn staff_needed(&self) -> u32 {
        if self.kind == ServiceKind::Park {
            0
        } else {
            self.capacity.div_ceil(self.kind.ratio())
        }
    }
    pub fn available(&self) -> u32 {
        self.staffed_capacity.saturating_sub(self.bookings)
    }
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Environment {
    pub pollution: u8,
    pub noise: u8,
    pub amenity: u8,
    pub land_value: u32,
    pub rent: u32,
    pub safety: u8,
    pub school_access: bool,
    pub clinic_access: bool,
    pub health: u8,
    pub satisfaction: u8,
    pub students: u32,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Appointment {
    pub site: usize,
    pub kind: ServiceKind,
    pub booked: u32,
    pub arrived: Option<u32>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Person {
    pub age: u8,
    pub skill: u16,
    pub health: u8,
    pub satisfaction: u8,
    pub school_visits: u32,
    pub clinic_visits: u32,
    pub appointment: Option<Appointment>,
}
impl Person {
    pub fn adult(seed: u32) -> Self {
        Self {
            age: 20 + (seed % 35) as u8,
            skill: 100,
            health: 90,
            satisfaction: 70,
            school_visits: 0,
            clinic_visits: 0,
            appointment: None,
        }
    }
    pub fn child(seed: u32) -> Self {
        Self {
            age: 6 + (seed % 10) as u8,
            skill: 10,
            health: 90,
            satisfaction: 70,
            school_visits: 0,
            clinic_visits: 0,
            appointment: None,
        }
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum IncidentKind {
    Fire,
    Safety,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum IncidentStatus {
    Waiting,
    Responding,
    Resolved,
    Damage,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Incident {
    pub id: usize,
    pub site: usize,
    pub kind: IncidentKind,
    pub status: IncidentStatus,
    pub created: u32,
    pub station: Option<usize>,
    pub response_ticks: Option<u32>,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Services {
    pub facilities: BTreeMap<usize, Facility>,
    pub fields: Vec<Environment>,
    pub students: u32,
    pub school_bookings: u32,
    pub patients: u32,
    pub clinic_bookings: u32,
    pub school_visits: u64,
    pub clinic_visits: u64,
    pub incidents: Vec<Incident>,
    pub response_ticks: u64,
    pub safety_resolved: u32,
}
impl Services {
    pub fn new(size: usize) -> Self {
        Self {
            facilities: BTreeMap::new(),
            fields: vec![
                Environment {
                    rent: 25,
                    land_value: 100,
                    ..Environment::default()
                };
                size * size
            ],
            students: 0,
            school_bookings: 0,
            patients: 0,
            clinic_bookings: 0,
            school_visits: 0,
            clinic_visits: 0,
            incidents: vec![],
            response_ticks: 0,
            safety_resolved: 0,
        }
    }
    pub fn commission(&mut self, site: usize, kind: ServiceKind, capacity: u32) {
        self.facilities.insert(
            site,
            Facility {
                site,
                kind,
                capacity,
                staff: 0,
                staffed_capacity: if kind == ServiceKind::Park {
                    capacity
                } else {
                    0
                },
                bookings: 0,
                visits: 0,
                daily_visits: 0,
                operating: 0,
            },
        );
    }
    pub fn finish_visit(&mut self, site: usize, kind: ServiceKind) {
        if let Some(f) = self.facilities.get_mut(&site) {
            f.visits += 1;
            f.daily_visits += 1;
            if kind == ServiceKind::School {
                self.school_visits += 1;
            }
            if kind == ServiceKind::Clinic {
                self.clinic_visits += 1;
            }
        }
    }
    pub fn begin_day(
        &mut self,
        assigned: &[u32],
        coverage: &[crate::utilities::Service],
        outstanding: &BTreeMap<usize, u32>,
    ) {
        self.students = 0;
        self.school_bookings = 0;
        self.patients = 0;
        self.clinic_bookings = 0;
        for f in self.facilities.values_mut() {
            f.staff = assigned[f.site].min(f.staff_needed());
            f.daily_visits = 0;
            f.bookings = outstanding.get(&f.site).copied().unwrap_or(0);
            f.staffed_capacity = if !coverage[f.site].supplied() {
                0
            } else if f.kind == ServiceKind::Park {
                f.capacity
            } else {
                f.capacity.min(f.staff * f.kind.ratio())
            };
        }
    }
}
impl City {
    pub fn age_buildings(&mut self, tick: u32, seed: u32) {
        const MILLENNIUM: u32 = 2 * crate::traffic::HALF_DAY as u32 * 365 * 1000;
        if tick == 0 || !tick.is_multiple_of(MILLENNIUM) {
            return;
        }
        // Normal aging is a rare, localized maintenance event. Do not age
        // buildings already in need of repair, and use the city seed and
        // calendar so a save restored before the milestone selects the same sites.
        let mut candidates: Vec<_> = self.sites.iter().enumerate()
            .filter(|(_, site)| site.kind >= 0 && site.condition >= 80)
            .map(|(id, _)| id)
            .collect();
        candidates.sort_unstable_by_key(|&id| crate::world::seed_for(id as u32, seed ^ tick));
        let count = usize::from(crate::management::profile_rules().wear.min(2)) + 1;
        if !candidates.is_empty() {
            for id in candidates.into_iter().take(count) {
                self.sites[id].condition -= 25;
            }
            self.revision += 1;
        }
    }

    pub fn maintenance_coverage(
        &self,
        center: usize,
        size: usize,
        net: &crate::roads::Network,
    ) -> Vec<usize> {
        let reachable = net.round_trip_reachable(self.site_node(center, size));
        let (x, z) = (center % size, center / size);
        let mut plots = Vec::new();
        for row in z.saturating_sub(MAINTENANCE_RADIUS)..=(z + MAINTENANCE_RADIUS).min(size - 1) {
            for col in x.saturating_sub(MAINTENANCE_RADIUS)..=(x + MAINTENANCE_RADIUS).min(size - 1) {
                let id = row * size + col;
                if x.abs_diff(col) + z.abs_diff(row) <= MAINTENANCE_RADIUS
                    && reachable[self.site_node(id, size)]
                    && !self.terrain.as_ref().is_some_and(|terrain| terrain.flooded.contains(&id))
                {
                    plots.push(id);
                }
            }
        }
        plots
    }

    pub fn maintain_buildings(
        &mut self,
        size: usize,
        net: &crate::roads::Network,
        attendance: &BTreeMap<usize, u64>,
    ) {
        // Each attended crew shift provides two repair visits. A visit restores
        // condition gradually and only serves sites with a round-trip road route.
        let centers: Vec<_> = self
            .services
            .facilities
            .values()
            .filter(|facility| {
                facility.kind == ServiceKind::Maintenance
                    && self.utilities.coverage[facility.site].supplied()
            })
            .map(|facility| {
                let attended = attendance.get(&facility.site).copied().unwrap_or(0);
                let capacity = (attended * u64::from(facility.kind.ratio()) / crate::traffic::HALF_DAY as u64)
                    .min(u64::from(facility.staffed_capacity)) as usize;
                (facility.site, capacity)
            })
            .filter(|&(_, capacity)| capacity > 0)
            .collect();
        if centers.is_empty() {
            return;
        }
        let committed: std::collections::BTreeSet<_> = self
            .plans
            .iter()
            .flat_map(|plan| &plan.projects)
            .filter(|project| {
                project.work == crate::management::Work::Repair
                    && !matches!(
                        project.status,
                        crate::management::Status::Complete | crate::management::Status::Cancelled
                    )
            })
            .filter_map(|project| project.site)
            .collect();
        for (center, capacity) in centers {
            let mut damaged: Vec<_> = self
                .maintenance_coverage(center, size, net)
                .into_iter()
                .filter(|&id| self.sites[id].kind >= 0
                    && self.sites[id].condition < 100
                    && !committed.contains(&id))
                .collect();
            damaged.sort_unstable_by_key(|&id| (self.sites[id].condition, self.sites[id].housing() == 0, id));
            for id in damaged.into_iter().take(capacity) {
                self.sites[id].condition =
                    self.sites[id].condition.saturating_add(20).min(100);
                let facility = self.services.facilities.get_mut(&center).unwrap();
                facility.visits += 1;
                facility.daily_visits += 1;
            }
        }
    }

    pub fn job_capacity(&self, site: usize) -> u32 {
        let ordinary = self.services.facilities.get(&site)
            .map_or_else(|| self.sites[site].jobs(), Facility::staff_needed);
        self.specialty_job_capacity(site, ordinary)
    }

    /// Keep a staffed local network with headroom for actual daily demand.
    /// Physical capacity remains available for periods of higher demand.
    pub(crate) fn operating_staff_targets(&self) -> BTreeMap<usize, u32> {
        let capacity = |kind| self.services.facilities.values()
            .filter(|facility| facility.kind == kind && self.utilities.coverage[facility.site].supplied())
            .map(|facility| u64::from(facility.capacity)).sum::<u64>();
        let school = capacity(ServiceKind::School);
        let clinic = capacity(ServiceKind::Clinic);
        self.services.facilities.values().map(|facility| {
            let demand_and_capacity = match facility.kind {
                ServiceKind::School => Some((self.services.students, school)),
                ServiceKind::Clinic => Some((self.services.patients, clinic)),
                _ => None,
            };
            let mut target = facility.staff_needed();
            if let Some((demand, capacity)) = demand_and_capacity.filter(|_| !self.strategy.history.is_empty()) {
                if capacity > 0 && self.utilities.coverage[facility.site].supplied() {
                    let required = (u64::from(demand) * 115).div_ceil(100);
                    let seats = (u64::from(facility.capacity) * required).div_ceil(capacity).min(u64::from(facility.capacity));
                    target = (seats as u32).div_ceil(facility.kind.ratio()).max(1).min(target);
                }
            }
            (facility.site, target)
        }).collect()
    }
    /// Capacity that can currently accept workers, using the same staffing
    /// and payroll rules for migration, job matching and the advisor.
    pub(crate) fn operating_job_capacity(&self, site: usize, staff_targets: &BTreeMap<usize, u32>) -> u32 {
        if !self.utilities.coverage[site].supplied() { return 0; }
        let capacity = staff_targets.get(&site).map_or_else(|| self.job_capacity(site), |&staff| self.specialty_job_capacity(site, staff));
        let payroll = if self.services.facilities.contains_key(&site) {
            self.treasury.saturating_sub(self.committed)
        } else if let Some(firm) = self.logistics.businesses.get(&site) {
            let reserves = self.specializations.facilities.get(&site).map_or(0, |facility|
                facility.deposits.values().copied().fold(0u64, u64::saturating_add));
            firm.balance.saturating_sub(reserves)
        } else {
            self.economy.employers
        };
        // One day's ordinary wages must be fundable before admitting workers.
        // Commissioned but unfunded posts remain present in physical capacity.
        u64::from(capacity).min(payroll / 120) as u32
    }

    pub fn update_environment(
        &mut self,
        size: usize,
        road_loads: &[u8],
        net: &crate::roads::Network,
        uncollected_waste: &[u64],
    ) {
        let mut emissions = vec![0u16; size * size];
        let mut noise = vec![0u16; net.nodes.len()];
        let segments = crate::utilities::endpoints(size);
        for (id, &[a, b]) in segments.iter().enumerate() {
            let n = u16::from(road_loads.get(id * 2).copied().unwrap_or(0))
                + u16::from(road_loads.get(id * 2 + 1).copied().unwrap_or(0));
            noise[a] = noise[a].saturating_add(n * 2);
            noise[b] = noise[b].saturating_add(n * 2);
        }
        for (id, site) in self.sites.iter().enumerate() {
            let industry = self.logistics.businesses.get(&id).map_or(0, |b| {
                if b.kind == crate::logistics::BusinessKind::Workshop {
                    (b.workers * 3).min(80) as u16
                } else {
                    0
                }
            });
            let waste = (uncollected_waste[id] / 4).min(80) as u16;
            emissions[id] = if site.kind == 3 { industry } else { 0 } + waste;
        }
        let reachable: BTreeMap<_, _> = self
            .services
            .facilities
            .values()
            .filter(|f| f.staffed_capacity > 0)
            .map(|f| {
                (
                    f.site,
                    net.round_trip_reachable(self.site_node(f.site, size)),
                )
            })
            .collect();
        for id in 0..size * size {
            let x = id % size;
            let z = id / size;
            let mut pollution = 0u16;
            for row in z.saturating_sub(2)..=(z + 2).min(size - 1) {
                for col in x.saturating_sub(2)..=(x + 2).min(size - 1) {
                    let d = x.abs_diff(col) + z.abs_diff(row);
                    pollution =
                        pollution.saturating_add(emissions[row * size + col] / (1 + d as u16));
                }
            }
            let mut amenity = 0u32;
            let mut safety = 0u32;
            let mut school = false;
            let mut clinic = false;
            for facility in self.services.facilities.values() {
                let distance = x.abs_diff(facility.site % size) + z.abs_diff(facility.site / size);
                if distance > 6
                    || facility.staffed_capacity == 0
                    || !reachable
                        .get(&facility.site)
                        .is_some_and(|r| r[self.site_node(id, size)])
                {
                    continue;
                }
                match facility.kind {
                    ServiceKind::Park => {
                        amenity += facility.staffed_capacity.min(100) / (distance as u32 + 1)
                    }
                    ServiceKind::School => {
                        school = true;
                        amenity += 8 / (distance as u32 + 1);
                    }
                    ServiceKind::Clinic => {
                        clinic = true;
                        amenity += 8 / (distance as u32 + 1);
                    }
                    ServiceKind::Fire | ServiceKind::Police => {
                        safety += facility.staffed_capacity.min(80) / (distance as u32 + 1)
                    }
                    ServiceKind::Maintenance => (),
                }
            }
            let n = noise[self.site_node(id, size)].min(100) as u8;
            let p = pollution
                .saturating_sub((amenity / 4).min(20) as u16)
                .min(100) as u8;
            let utility = self.utilities.coverage[id].supplied();
            let value = (100i32 + amenity.min(100) as i32 + safety.min(100) as i32 / 4
                - i32::from(n) / 2
                - i32::from(p)
                - if utility { 0 } else { 40 })
            .max(10) as u32;
            self.services.fields[id] = Environment {
                pollution: p,
                noise: n,
                amenity: amenity.min(100) as u8,
                land_value: value,
                rent: if self.strategy.policy.rent_cap > 0 {
                    (15 + value / 10).min(self.strategy.policy.rent_cap)
                } else {
                    15 + value / 10
                },
                safety: safety.min(100) as u8,
                school_access: school,
                clinic_access: clinic,
                health: 0,
                satisfaction: 0,
                students: 0,
            };
        }
    }
    pub fn generate_incidents(&mut self, tick: u32) {
        let rules = crate::management::profile_rules();
        for incident in &mut self.services.incidents {
            if incident.status == IncidentStatus::Waiting
                && tick.saturating_sub(incident.created) > 3600
            {
                incident.status = IncidentStatus::Damage;
                self.events.critical_revision = self.events.critical_revision.saturating_add(1);
                self.revision += 1;
                if crate::management::building_damage_enabled() {
                    self.sites[incident.site].condition =
                        self.sites[incident.site].condition.saturating_sub(rules.damage(10));
                }
            }
        }
        // High wear and accumulated exposure raise an actual daily fire risk.
        // Use one deterministic event candidate per period, with stable IDs.
        if !rules.incidents || (rules.frequency == 0 && !(tick / 3600).is_multiple_of(3)) {
            return;
        }
        let risk_condition = if rules.frequency == 2 { 90 } else { 80 };
        let candidate = self
            .sites
            .iter()
            .enumerate()
            .filter(|(id, site)| {
                site.kind >= 0
                    && site.condition < risk_condition
                    && (self.services.fields[*id].pollution > 15
                        || self.services.fields[*id].noise > 25)
            })
            .filter(|(id, _)| {
                !self.services.incidents.iter().any(|i| {
                    i.site == *id
                        && matches!(
                            i.status,
                            IncidentStatus::Waiting | IncidentStatus::Responding
                        )
                })
            })
            .min_by_key(|(_, site)| site.condition)
            .map(|(id, _)| id);
        if let Some(site) = candidate {
            let kind = if self.services.fields[site].pollution >= self.services.fields[site].noise {
                IncidentKind::Fire
            } else {
                IncidentKind::Safety
            };
            self.start_incident(site, kind, tick);
        }
    }
    pub(crate) fn start_incident(&mut self, site: usize, kind: IncidentKind, tick: u32) {
        let id = crate::logistics::FREIGHT_BASE + self.services.incidents.len() * 3 + 2;
        if kind == IncidentKind::Fire {
            self.events.critical_revision = self.events.critical_revision.saturating_add(1);
        }
        self.services.incidents.push(Incident {
            id, site, kind, status: IncidentStatus::Waiting, created: tick, station: None, response_ticks: None,
        });
        self.revision += 1;
    }
    pub fn resolve_incident(&mut self, id: usize, tick: u32) {
        let Some(i) = self
            .services
            .incidents
            .get_mut((id - crate::logistics::FREIGHT_BASE) / 3)
        else {
            return;
        };
        i.status = IncidentStatus::Resolved;
        i.response_ticks = Some(tick - i.created);
        self.services.response_ticks += u64::from(tick - i.created);
        self.services.safety_resolved += 1;
        if let Some(station) = i.station {
            if let Some(f) = self.services.facilities.get_mut(&station) {
                f.visits += 1;
            }
            if let Some(f)=self.specializations.facilities.get_mut(&station).filter(|f|f.operation=="civil_defense"){
                f.visits+=1;
                f.consumed+=1;
            }
        }
        if crate::management::building_damage_enabled() {
            self.sites[i.site].condition = self.sites[i.site].condition.saturating_sub(1);
        }
        self.revision += 1;
    }
}
