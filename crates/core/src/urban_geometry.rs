//! Persisted streets and parcel entrances for districts beyond the legacy grid.
//! Legacy simulation structs retain their binary layouts; urban state is stored
//! as a separate versioned snapshot section for every campaign city.
use crate::management::{Area, City};
use crate::roads::{Network, Point};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RoadClass {
    Arterial,
    Collector,
    Local,
    Bridge,
}
impl RoadClass {
    pub fn width(self) -> i32 {
        match self {
            Self::Arterial => 22,
            Self::Collector => 17,
            Self::Local => 13,
            Self::Bridge => 17,
        }
    }
    pub fn cost(self) -> u64 {
        match self {
            Self::Arterial => 32,
            Self::Collector => 25,
            Self::Local => 19,
            Self::Bridge => 75,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Street {
    pub id: usize,
    pub endpoints: [usize; 2],
    pub points: [[i32; 2]; 3],
    pub class: RoadClass,
    pub clearance: u8,
    pub project: u64,
    pub commissioned: bool,
}
impl Street {
    pub fn length(&self) -> u64 {
        let a = self.points[0];
        let b = self.points[2];
        f64::from(a[0] - b[0]).hypot(f64::from(a[1] - b[1])).ceil() as u64
    }
    fn install(&self, net: &mut Network) {
        net.add_corridor(
            self.endpoints,
            self.points.map(|[x, z]| [x as f32, z as f32]),
        );
        let start = net.links.len() - 2;
        for link in &mut net.links[start..] {
            if let Some(profile) = &mut link.profile {
                profile.clearance = f32::from(self.clearance);
            }
            let multiplier = match self.class {
                RoadClass::Arterial => 2,
                RoadClass::Collector | RoadClass::Local | RoadClass::Bridge => 1,
            };
            link.capacity *= multiplier;
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Parcel {
    pub site: usize,
    pub frontage: usize,
    pub entrance: usize,
    pub polygon: Vec<[i32; 2]>,
    pub yaw: u16,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Block {
    pub polygon: Vec<[i32; 2]>,
    pub streets: Vec<usize>,
    pub project: u64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Blueprint {
    pub nodes: Vec<[i32; 2]>,
    pub streets: Vec<Street>,
    pub parcels: Vec<Parcel>,
    pub reserved: Vec<usize>,
    pub dependencies: Vec<u64>,
    pub blocks: Vec<Block>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct District {
    pub plan: u64,
    pub area: Area,
    pub style: crate::urban_layout::Style,
    pub seed: u32,
    pub block_size: usize,
    pub rotation: u16,
    pub reserved: Vec<usize>,
    pub parcels: Vec<usize>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
enum Addition {
    Legacy(usize),
    Urban(usize),
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct UrbanState {
    pub sandbox: bool,
    pub survey: crate::terrain::SurveyKind,
    pub nodes: Vec<[i32; 2]>,
    pub streets: Vec<Street>,
    pub closed: BTreeSet<usize>,
    pub parcels: BTreeMap<usize, Parcel>,
    pub blocks: Vec<Block>,
    pub districts: Vec<District>,
    pub future: Vec<crate::urban_expansion::MasterEntry>,
    pub next_master: u64,
    pub access_work: BTreeMap<u64, Vec<usize>>,
    pub utility_work: BTreeMap<u64, Vec<usize>>,
    order: Vec<Addition>,
    pub revision: u64,
}

impl UrbanState {
    pub(crate) fn resize_territory(&mut self, map: &crate::territory::ResizeMap) {
        let remap_street=|street:&mut Street| { street.id=map.road(street.id); street.endpoints=street.endpoints.map(|node|map.node(node)); };
        for street in &mut self.streets {remap_street(street);}
        self.closed=map.roads_set(&self.closed);
        self.parcels=std::mem::take(&mut self.parcels).into_iter().map(|(id,mut parcel)|{
            parcel.site=map.site(parcel.site); parcel.frontage=map.road(parcel.frontage); parcel.entrance=map.node(parcel.entrance); (map.site(id),parcel)
        }).collect();
        for block in &mut self.blocks {for id in &mut block.streets{*id=map.road(*id);}}
        for district in &mut self.districts {for id in &mut district.reserved{*id=map.site(*id);}for id in &mut district.parcels{*id=map.site(*id);}}
        for future in &mut self.future {for id in &mut future.roads{*id=map.road(*id);}for street in &mut future.streets{remap_street(street);}for id in &mut future.reserved{*id=map.site(*id);}}
        for work in self.access_work.values_mut().chain(self.utility_work.values_mut()){for id in work{*id=map.road(*id);}}
        self.revision+=1;
    }
    pub fn site_node(&self, site: usize, size: usize) -> usize {
        self.parcels
            .get(&site)
            .map_or_else(|| crate::utilities::node_for(site, size), |p| p.entrance)
    }
    pub fn reserved_excluding(&self, site: usize, except: Option<u64>) -> bool {
        self.districts.iter().any(|d| d.reserved.contains(&site))
            || self
                .future
                .iter()
                .any(|p| Some(p.id) != except && p.reserved.contains(&site))
    }
    pub fn cancel_district(&mut self, plan: u64) {
        if let Some(index) = self.districts.iter().position(|d| d.plan == plan) {
            let district = self.districts.remove(index);
            for site in district.parcels {
                self.parcels.remove(&site);
            }
            self.revision += 1;
        }
    }
    pub fn register_legacy(&mut self, count: usize) {
        for id in 0..count {
            let entry = Addition::Legacy(id);
            if !self.order.contains(&entry) {
                self.order.push(entry);
            }
        }
    }
    pub fn commission_access(&mut self, project: u64, size: usize, legacy_count: usize) {
        self.register_legacy(legacy_count);
        if let Some(ids) = self.access_work.get(&project) {
            for &id in ids {
                let index = id - crate::plan::segments(size);
                let street = &mut self.streets[index];
                if !street.commissioned {
                    street.commissioned = true;
                    self.order.push(Addition::Urban(index));
                    self.revision += 1;
                }
            }
        }
    }
    pub fn append_to_network(&self, net: &mut Network, terrain: Option<&crate::terrain::Terrain>) {
        for &[x, z] in &self.nodes {
            net.node(Point(x, z), false);
        }
        let legacy = terrain.map_or(&[][..], |t| t.corridors.as_slice());
        for addition in &self.order {
            match *addition {
                Addition::Legacy(id) => {
                    let c = &legacy[id];
                    net.add_corridor(c.endpoints, c.profile.points);
                }
                Addition::Urban(index) => {
                    let street = &self.streets[index];
                    street.install(net);
                    if self.closed.contains(&street.id) {
                        for id in net.links.len() - 2..net.links.len() {
                            let e = &net.links[id];
                            net.nodes[e.from].outgoing.retain(|&edge| edge != id);
                            net.nodes[e.to].incoming.retain(|&edge| edge != id);
                            net.closed += 1;
                        }
                    }
                }
            }
        }
        // Existing organic cities predate the urban registry. Their corridor
        // IDs retain their original order until the first generalized street.
        if self.order.is_empty() {
            for c in legacy {
                net.add_corridor(c.endpoints, c.profile.points);
            }
        }
    }
    pub fn road(&self, id: usize, size: usize) -> Option<&Street> {
        id.checked_sub(crate::plan::segments(size))
            .and_then(|index| self.streets.get(index))
    }
    pub fn street_for_link(&self, link: usize, base_links: usize) -> Option<usize> {
        let index = link.checked_sub(base_links)? / 2;
        match *self.order.get(index)? {
            Addition::Urban(index) => Some(self.streets[index].id),
            Addition::Legacy(_) => None,
        }
    }
    pub fn valid(&self, size: usize, city: &City) -> bool {
        let base = Network::new(size).nodes.len();
        let node_count = base + self.nodes.len();
        let grid = crate::plan::segments(size);
        let plans: BTreeSet<_> = city.plans.iter().map(|p| p.id).collect();
        let projects: BTreeSet<_> = city
            .plans
            .iter()
            .flat_map(|p| p.projects.iter().map(|p| p.id))
            .collect();
        node_count < u16::MAX as usize
            && self.streets.iter().enumerate().all(|(i, s)| {
                s.id == grid + i
                    && s.endpoints.iter().all(|&n| n < node_count)
                    && s.endpoints[0] != s.endpoints[1]
                    && s.length() > 0
                    && projects.contains(&s.project)
            })
            && self.parcels.iter().all(|(&id, p)| {
                id < size * size
                    && p.site == id
                    && p.entrance < node_count
                    && self.road(p.frontage, size).is_some()
                    && p.polygon.len() >= 3
                    && p.yaw < 360
            })
            && self
                .closed
                .iter()
                .all(|&id| self.road(id, size).is_some_and(|s| s.commissioned))
            && self.blocks.iter().all(|b| {
                b.polygon.len() >= 3
                    && projects.contains(&b.project)
                    && b.streets.iter().all(|&id| self.road(id, size).is_some())
            })
            && self
                .future
                .iter()
                .all(|p| p.reserved.iter().all(|&id| id < size * size) && p.area.lots(size).is_ok())
            && self
                .districts
                .iter()
                .all(|d| plans.contains(&d.plan) && d.reserved.iter().all(|&id| id < size * size))
            && self
                .access_work
                .iter()
                .chain(&self.utility_work)
                .all(|(project, ids)| {
                    projects.contains(project)
                        && ids.iter().all(|&id| self.road(id, size).is_some())
                })
            && self.order.iter().all(|a| match *a {
                Addition::Legacy(i) => city.terrain.as_ref().is_some_and(|t| i < t.corridors.len()),
                Addition::Urban(i) => self.streets.get(i).is_some_and(|s| s.commissioned),
            })
    }
}

impl City {
    pub(crate) fn surface_network(&self, size: usize) -> Network {
        let mut net = Network::new(size);
        net.apply_plan(&self.road_modes);
        if let Some(terrain) = &self.terrain {
            terrain.filter_grid(&mut net, size, Some(&self.serviced));
        } else if self.greenfield {
            net.restrict(&self.serviced, size);
        }
        self.urban
            .append_to_network(&mut net, self.terrain.as_ref());
        net
    }
    pub(crate) fn site_node(&self, site: usize, size: usize) -> usize {
        self.urban.site_node(site, size)
    }
    pub(crate) fn state_json(&self) -> serde_json::Value {
        let mut value = serde_json::to_value(self).unwrap();
        value["urban"] = serde_json::to_value(&self.urban).unwrap();
        // The legacy diagnostic state has a stable shape for pre-progression
        // saves. UI reports always carry the finish map, and established cities
        // carry it in command responses as well.
        let streetscape = self.streetscape_report();
        if self.strategy.stage != crate::strategy::Stage::Settlement
            || streetscape.parcels.iter().any(|&finish| finish > 0)
            || streetscape.roads.values().any(|&finish| finish > 0)
            || streetscape.corridors.iter().any(|&finish| finish > 0)
        {
            value["streetscape"] = serde_json::to_value(streetscape).unwrap();
        }
        value["maintenance_radius"] = serde_json::json!(crate::services::MAINTENANCE_RADIUS);
        let shortfall = self.construction_shortfall();
        if shortfall > 0 {
            value["construction_shortfall"] = serde_json::json!(shortfall);
        }
        value["world_events"] = self.event_report();
        if !self.specializations.is_empty() {
            value["specializations"] = self.specialty_report();
        }
        value
    }
}

pub type Snapshot = BTreeMap<String, UrbanState>;
pub fn capture(
    active: &crate::population::Population,
    campaign: Option<&crate::campaign::Campaign>,
) -> Snapshot {
    std::iter::once(active)
        .chain(campaign.into_iter().flat_map(|c| c.offscreen.values()))
        .filter_map(|p| p.management.as_ref())
        .filter(|c| c.urban != UrbanState::default())
        .map(|c| (c.id.clone(), c.urban.clone()))
        .collect()
}
pub fn restore(
    active: &mut crate::population::Population,
    campaign: Option<&mut crate::campaign::Campaign>,
    mut urban: Snapshot,
) -> bool {
    for population in
        std::iter::once(active).chain(campaign.into_iter().flat_map(|c| c.offscreen.values_mut()))
    {
        if let Some(city) = &mut population.management {
            if let Some(state) = urban.remove(&city.id) {
                if !state.valid(city.sites.len().isqrt(), city) {
                    return false;
                }
                city.urban = state;
            }
        }
    }
    urban.is_empty()
}
