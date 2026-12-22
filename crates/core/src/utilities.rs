//! Independent power and water networks along reserved grid corridors.
use crate::management::{City, Site};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, VecDeque};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Utility {
    Power,
    Water,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Conduit {
    pub segment: usize,
    pub capacity: u32,
    pub load: u32,
    pub open: bool,
    pub condition: u8,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Source {
    pub id: u64,
    pub site: Option<usize>,
    pub node: usize,
    pub capacity: u32,
    pub used: u32,
    pub storage: u32,
    pub storage_limit: u32,
    pub open: bool,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Service {
    pub power_demand: u32,
    pub power: u32,
    pub water_demand: u32,
    pub water: u32,
}
impl Service {
    pub fn supplied(&self) -> bool {
        self.power == self.power_demand && self.water == self.water_demand
    }
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Grid {
    pub conduits: BTreeMap<usize, Conduit>,
    pub sources: Vec<Source>,
    pub demand: u32,
    pub delivered: u32,
    pub capacity: u32,
    pub consumed: u64,
    pub interruptions: u32,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct WasteFacility {
    pub site: usize,
    pub capacity: u32,
    pub stock: u64,
    pub processed: u64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Waste {
    pub stored: Vec<u64>,
    pub facilities: BTreeMap<usize, WasteFacility>,
    pub generated: u64,
    pub collected: u64,
    pub disposed: u64,
    pub recycled: u64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Utilities {
    pub power: Grid,
    pub water: Grid,
    pub coverage: Vec<Service>,
    pub operating_cost: u64,
    pub next_source: u64,
    pub waste: Waste,
}

pub fn node_for(id: usize, size: usize) -> usize {
    (id / size / 2) * (size / 2) + id % size / 2
}
pub fn endpoints(size: usize) -> Vec<[usize; 2]> {
    let side = size / 2;
    let mut result = Vec::with_capacity(crate::plan::segments(size));
    for id in 0..side * side {
        if id % side + 1 < side {
            result.push([id, id + 1]);
        }
        if id + side < side * side {
            result.push([id, id + side]);
        }
    }
    result
}
/// A city utility network shares physical street endpoints and parcel entrances.
/// The legacy topology is retained for old layouts and editor-only scenarios.
pub struct Topology {
    edges: Vec<[usize; 2]>,
    sites: Vec<usize>,
    count: usize,
}
impl Topology {
    fn legacy(size: usize) -> Self {
        Self { edges: endpoints(size), sites: (0..size * size).map(|id| node_for(id,size)).collect(), count: size * size / 4 }
    }
    fn source_node(&self, site: Option<usize>, roads: &[usize]) -> usize {
        site.map_or_else(|| roads.first().map_or(self.count / 2, |&id| self.edges[id][0]), |id| self.sites[id])
    }
    pub(crate) fn commissioned_incident_roads(&self, city: &City, node: usize) -> Vec<usize> {
        let legacy = crate::plan::segments(city.sites.len().isqrt());
        self.edges.iter().enumerate().filter_map(|(id, edge)| {
            let commissioned = if id < legacy { !city.greenfield || city.serviced.contains(&id) } else {
                city.urban.streets.get(id - legacy).is_some_and(|street| street.commissioned)
            };
            (edge.contains(&node) && commissioned && !city.urban.closed.contains(&id)
                && city.terrain.as_ref().is_none_or(|terrain| !terrain.closed.contains(&id))).then_some(id)
        }).collect()
    }
}
impl City {
    pub(crate) fn utility_topology(&self, size: usize) -> Topology {
        if self.urban.streets.is_empty() { return Topology::legacy(size); }
        let mut edges = endpoints(size);
        edges.extend(self.urban.streets.iter().map(|street| street.endpoints));
        Topology { edges, sites: (0..size*size).map(|id|self.site_node(id,size)).collect(), count: crate::roads::Network::new(size).nodes.len()+self.urban.nodes.len() }
    }
    pub(crate) fn solve_utilities(&mut self, size: usize, accrue: bool) {
        let topology = self.utility_topology(size);
        let (mut power, mut water): (Vec<_>, Vec<_>) = self.sites.iter().map(load).unzip();
        if let Some(weather) = self.events.weather() {
            let (power_factor, water_factor) = weather.utility_load();
            for (power, water) in power.iter_mut().zip(water.iter_mut()) {
                *power = power.saturating_mul(power_factor).div_ceil(100);
                *water = water.saturating_mul(water_factor).div_ceil(100);
            }
        }
        for (&site, facility) in &self.specializations.facilities {
            if let Some(spec) = crate::specialized::requirements(facility.design) {
                power[site] = if spec.power { power[site].max(1) } else { 0 };
                water[site] = if spec.water { water[site].max(1) } else { 0 };
                let (additional_power,additional_water)=match facility.operation.as_str(){
                    "snow_resort"=>(8,12),"thermal_baths"=>(4,10),"aquarium"=>(4,8),
                    "farm"|"floating_farm"|"algae"|"biotech"=>(3,6),
                    "data_center"|"robot_factory"|"technology_plant"=>(10,2),
                    "arena"|"concert_hall"|"hologram_theater"|"racetrack"=>(5,2),
                    _=>(0,0),
                };
                power[site]=power[site].saturating_add(additional_power);
                water[site]=water[site].saturating_add(additional_water);
            }
        }
        let mut charging = vec![];
        for (&site,facility) in &self.specializations.facilities {
            if facility.operation=="charging_station" && facility.active && self.sites[site].condition>=50 {
                let stored=facility.stock.get(&crate::specialized::Resource::Charge).copied().unwrap_or(0);
                let requested=120u64.saturating_sub(stored).min(16) as u32;
                if requested>0 {
                    let baseline=power[site];
                    power[site]=baseline.saturating_add(requested);
                    charging.push((site,baseline,requested));
                }
            }
        }
        let batteries: Vec<_> = self.specializations.facilities.iter()
            .filter(|(_, f)| f.operation == "battery")
            .map(|(&site, facility)| (site, facility.active && self.sites[site].condition >= 50))
            .collect();
        self.utilities.solve_demands_with_batteries(&topology, &power, &water, accrue, &batteries);
        if accrue {
            for (site,baseline,requested) in charging {
                let received=self.utilities.coverage[site].power.saturating_sub(baseline).min(requested);
                let f=self.specializations.facilities.get_mut(&site).unwrap();
                *f.stock.entry(crate::specialized::Resource::Charge).or_default()+=u64::from(received);
                f.produced+=u64::from(received);
            }
        }

    }
}
pub fn load(site: &Site) -> (u32, u32) {
    let homes = site.housing();
    let jobs = site.jobs();
    // kW and cubic metres per simulation hour. A utility hookup itself has
    // no building demand; each other commissioned use has a small base load.
    let factor = if site.kind == 3 { 3 } else { 2 };
    (
        homes * 2 + jobs * factor,
        homes + jobs * if site.kind == 3 { 2 } else { 1 },
    )
}

impl Grid {
    fn install_links(&mut self, roads: &[usize], capacity: u32) {
        for &segment in roads {
            let link = self.conduits.entry(segment).or_insert(Conduit {
                segment,
                capacity,
                load: 0,
                open: true,
                condition: 100,
            });
            link.capacity = link.capacity.max(capacity);
            link.open = true;
            link.condition = 100;
        }
    }

    /// Charge a battery only with generation and conduit capacity that remain
    /// after ordinary consumers have been supplied. Stored energy can later
    /// supply the same physical network during a shortage.
    fn allocate_batteries(&mut self, topology: &Topology, demand: &[u32], accrue: bool, batteries: &[(usize, bool)]) -> Vec<u32> {
        if batteries.is_empty() {
            return self.allocate_topology(topology, demand, accrue);
        }
        let mut storage_sources = vec![];
        for (site, eligible) in batteries {
            if let Some(index) = self.sources.iter().position(|source| source.site == Some(*site)) {
                let source = &mut self.sources[index];
                source.capacity = 0;
                source.storage_limit = 120;
                source.open = false;
                storage_sources.push((index, *site, *eligible));
            }
        }
        let ordinary = self.allocate_topology(topology, demand, false);
        let all_supplied = ordinary.iter().zip(demand).all(|(a, d)| a == d);
        if !all_supplied {
            for &(index, _, eligible) in &storage_sources {
                self.sources[index].open = eligible;
            }
            return self.allocate_topology(topology, demand, accrue);
        }

        let mut requested = demand.to_vec();
        if accrue {
            for &(index, site, eligible) in &storage_sources {
                let source = &self.sources[index];
                if eligible {
                    requested[site] += source.storage_limit.saturating_sub(source.storage).min(20);
                }
            }
        }
        let mut supplied = self.allocate_topology(topology, &requested, false);
        // An upstream charging request may compete with a downstream home.
        // Reject the charge for this interval if any normal load is short.
        let can_charge = supplied.iter().zip(demand).all(|(a, d)| a >= d);
        if !can_charge { requested.clone_from_slice(demand); }
        supplied = self.allocate_topology(topology, &requested, accrue);
        for &(index, site, eligible) in &storage_sources {
            let source = &mut self.sources[index];
            if accrue && eligible {
                let charge = supplied[site].saturating_sub(demand[site]);
                source.storage = (source.storage + charge).min(source.storage_limit);
            }
            supplied[site] = supplied[site].min(demand[site]);
            source.open = eligible;
        }
        supplied
    }

    // Multi-source breadth-first forest. Each served junction has a path to
    // a source and shares the residual capacity of every edge on that path.
    #[cfg(test)]
    fn allocate(&mut self, size: usize, demand: &[u32], accrue: bool) -> Vec<u32> {
        self.allocate_topology(&Topology::legacy(size), demand, accrue)
    }
    fn allocate_topology(&mut self, topology: &Topology, demand: &[u32], accrue: bool) -> Vec<u32> {
        let edges = &topology.edges;
        let count = topology.count;
        let mut adjacency = vec![vec![]; count];
        // Topology segment IDs are dense even though commissioned conduits
        // are sparse. Keep this pass's capacities and flows indexed by those
        // IDs, then publish the actual loads to the authoritative grid.
        let mut capacities = vec![0u32; edges.len()];
        let mut loads = vec![0u32; edges.len()];
        for link in self.conduits.values() {
            if !link.open || link.condition == 0 {
                continue;
            }
            let [a, b] = edges[link.segment];
            capacities[link.segment] = link.capacity * u32::from(link.condition) / 100;
            adjacency[a].push((b, link.segment));
            adjacency[b].push((a, link.segment));
        }
        let mut source_nodes = BTreeMap::<usize, Vec<usize>>::new();
        for (index, source) in self.sources.iter_mut().enumerate() {
            source.used = 0;
            if source.open && (source.capacity > 0 || source.storage > 0) {
                source_nodes.entry(source.node).or_default().push(index);
            }
        }
        let mut parent = vec![None; count];
        let mut root = vec![None; count];
        let mut queue = VecDeque::new();
        for &node in source_nodes.keys() {
            root[node] = Some(node);
            queue.push_back(node);
        }
        let mut order = Vec::with_capacity(count);
        while let Some(node) = queue.pop_front() {
            order.push(node);
            for &(next, segment) in &adjacency[node] {
                if root[next].is_some() {
                    continue;
                }
                root[next] = root[node];
                parent[next] = Some((node, segment));
                queue.push_back(next);
            }
        }
        let mut total = vec![0u32; count];
        for (id, &value) in demand.iter().enumerate() {
            total[topology.sites[id]] += value;
        }
        for &node in order.iter().rev() {
            if let Some((p, segment)) = parent[node] {
                total[p] += total[node].min(capacities[segment]);
            }
        }
        let mut available = vec![0u32; count];
        for (&node, sources) in &source_nodes {
            available[node] = sources
                .iter()
                .map(|&i| {
                    self.sources[i]
                        .capacity
                        .saturating_add(self.sources[i].storage)
                })
                .sum();
        }
        let mut site_ids = vec![vec![]; count];
        for (id, &value) in demand.iter().enumerate() {
            if value > 0 {
                site_ids[topology.sites[id]].push(id);
            }
        }
        let mut supplied = vec![0; demand.len()];
        let mut root_used = vec![0u32; count];
        for &node in &order {
            let mut remaining = available[node];
            for &id in &site_ids[node] {
                let allocation = remaining.min(demand[id]);
                supplied[id] = allocation;
                remaining -= allocation;
                root_used[root[node].unwrap()] += allocation;
            }
            for &(child, segment) in &adjacency[node] {
                if parent[child] != Some((node, segment)) {
                    continue;
                }
                let flow = remaining.min(total[child]).min(capacities[segment]);
                available[child] = flow;
                remaining -= flow;
            }
        }
        for (&node, sources) in &source_nodes {
            let mut used = root_used[node];
            for &id in sources {
                let source = &mut self.sources[id];
                source.used = used.min(source.capacity + source.storage);
                used -= source.used;
            }
        }
        // Reserve only the flows actually delivered by the initial forest,
        // then find additional residual paths across source service areas.
        let mut actual = vec![0u32; count];
        for (id, &value) in supplied.iter().enumerate() {
            actual[topology.sites[id]] += value;
        }
        for &node in order.iter().rev() {
            if let Some((p, segment)) = parent[node] {
                loads[segment] = actual[node];
                actual[p] += actual[node];
            }
        }
        let mut no_reserve = vec![false; count];
        // Residual searches visit dense topology nodes repeatedly. Retain the
        // initial source ordering and reuse their temporary search storage.
        let mut sources_at_node = vec![None; count];
        for (&node, sources) in &source_nodes {
            sources_at_node[node] = Some(sources.as_slice());
        }
        let mut remaining_reserve: u64 = self.sources.iter().filter(|source| source.open)
            .map(|source| u64::from(source.capacity + source.storage - source.used)).sum();
        let mut parents = vec![None; count];
        let mut path = Vec::new();
        for (id, &wanted) in demand.iter().enumerate() {
            let start = topology.sites[id];
            while supplied[id] < wanted
                && root[start].is_some()
                && !no_reserve[start]
                && remaining_reserve > 0
            {
                parents.fill(None);
                queue.clear();
                queue.push_back(start);
                parents[start] = Some((start, usize::MAX));
                let mut found = None;
                while let Some(node) = queue.pop_front() {
                    if let Some(sources) = sources_at_node[node] {
                        if let Some(&source) = sources.iter().find(|&&i| {
                            let s = &self.sources[i];
                            s.used < s.capacity + s.storage
                        }) {
                            found = Some((node, source));
                            break;
                        }
                    }
                    for &(next, segment) in &adjacency[node] {
                        if parents[next].is_none() && loads[segment] < capacities[segment] {
                            parents[next] = Some((node, segment));
                            queue.push_back(next);
                        }
                    }
                }
                let Some((mut node, source)) = found else {
                    for (node, seen) in parents.iter().enumerate() {
                        if seen.is_some() {
                            no_reserve[node] = true;
                        }
                    }
                    break;
                };
                let s = &self.sources[source];
                let mut flow = (wanted - supplied[id]).min(s.capacity + s.storage - s.used);
                path.clear();
                while node != start {
                    let (next, segment) = parents[node].unwrap();
                    flow = flow.min(capacities[segment] - loads[segment]);
                    path.push(segment);
                    node = next;
                }
                if flow == 0 {
                    break;
                }
                for &segment in &path {
                    loads[segment] += flow;
                }
                self.sources[source].used += flow;
                remaining_reserve -= u64::from(flow);
                supplied[id] += flow;
            }
        }
        for link in self.conduits.values_mut() {
            link.load = loads.get(link.segment).copied().unwrap_or(0);
        }
        if accrue {
            for source in &mut self.sources {
                if !source.open {
                    continue;
                }
                if source.used > source.capacity {
                    source.storage -= source.used - source.capacity;
                } else {
                    source.storage =
                        (source.storage + source.capacity - source.used).min(source.storage_limit);
                }
            }
        }
        self.demand = demand.iter().sum();
        self.delivered = supplied.iter().sum();
        self.capacity = self
            .sources
            .iter()
            .filter(|s| s.open)
            .map(|s| s.capacity)
            .sum();
        self.interruptions = demand.iter().zip(&supplied).filter(|(d, s)| d > s).count() as u32;
        if accrue {
            self.consumed += u64::from(self.delivered);
        }
        supplied
    }
}

impl Utilities {
    pub fn new(size: usize, sites: &[Site], founded: bool) -> Self {
        let mut utilities = Self {
            power: Grid::default(),
            water: Grid::default(),
            coverage: vec![Service::default(); size * size],
            operating_cost: 0,
            next_source: 1,
            waste: Waste {
                stored: vec![0; size * size],
                facilities: BTreeMap::new(),
                generated: 0,
                collected: 0,
                disposed: 0,
                recycled: 0,
            },
        };
        if founded {
            let roads: Vec<_> = (0..crate::plan::segments(size)).collect();
            let demand = sites
                .iter()
                .map(load)
                .fold((0u32, 0u32), |(p, w), (a, b)| (p + a, w + b));
            utilities.commission(size, None, &roads, demand.0 + 400, demand.1 + 200);
        }
        utilities.solve(size, sites, false);
        utilities
    }
    pub fn commission(
        &mut self,
        size: usize,
        site: Option<usize>,
        roads: &[usize],
        power: u32,
        water: u32,
    ) {
        self.commission_topology(&Topology::legacy(size), site, roads, power, water);
    }
    pub fn commission_topology(&mut self, topology: &Topology, site: Option<usize>, roads: &[usize], power: u32, water: u32) {
        let node = topology.source_node(site, roads);
        let capacity = 400.max(power).max(water);
        self.power.install_links(roads, capacity);
        self.water.install_links(roads, capacity);
        for (grid, value) in [(&mut self.power, power), (&mut self.water, water)] {
            if value > 0 {
                grid.sources.push(Source {
                    id: self.next_source,
                    site,
                    node,
                    capacity: value,
                    used: 0,
                    storage: 0,
                    storage_limit: value / 2,
                    open: true,
                });
                self.next_source += 1;
            }
        }
    }
    pub fn commission_one_topology(&mut self, utility: Utility, topology: &Topology, site: Option<usize>, roads: &[usize], capacity: u32) {
        let node = topology.source_node(site, roads);
        let grid = match utility {
            Utility::Power => &mut self.power,
            Utility::Water => &mut self.water,
        };
        grid.install_links(roads, 400.max(capacity));
        if capacity > 0 {
            grid.sources.push(Source {
                id: self.next_source,
                site,
                node,
                capacity,
                used: 0,
                storage: 0,
                storage_limit: capacity / 2,
                open: true,
            });
            self.next_source += 1;
        }
    }
    pub fn solve(&mut self, size: usize, sites: &[Site], accrue: bool) {
        self.solve_topology(&Topology::legacy(size), sites, accrue);
    }
    pub fn solve_topology(&mut self, topology: &Topology, sites: &[Site], accrue: bool) {
        let (power, water): (Vec<_>, Vec<_>) = sites.iter().map(load).unzip();
        self.solve_demands(topology, &power, &water, accrue);
    }
    fn solve_demands(&mut self, topology: &Topology, power: &[u32], water: &[u32], accrue: bool) {
        self.solve_demands_with_batteries(topology, power, water, accrue, &[]);
    }
    fn solve_demands_with_batteries(&mut self, topology: &Topology, power: &[u32], water: &[u32], accrue: bool, batteries: &[(usize, bool)]) {
        let p = self.power.allocate_batteries(topology, power, accrue, batteries);
        let w = self.water.allocate_topology(topology, water, accrue);
        for (id, service) in self.coverage.iter_mut().enumerate() {
            *service = Service {
                power_demand: power[id],
                power: p[id],
                water_demand: water[id],
                water: w[id],
            };
        }
    }
    pub fn set_branch(
        &mut self,
        network: Utility,
        segment: usize,
        open: bool,
    ) -> Result<(), String> {
        let grid = match network {
            Utility::Power => &mut self.power,
            Utility::Water => &mut self.water,
        };
        let conduit = grid
            .conduits
            .get_mut(&segment)
            .ok_or("That utility branch is not commissioned")?;
        if open && conduit.condition == 0 {
            return Err("Repair the failed branch before restoring service".into());
        }
        conduit.open = open;
        Ok(())
    }
    pub fn connected_roads(&self) -> std::collections::BTreeSet<usize> {
        self.power
            .conduits
            .iter()
            .filter_map(|(&id, p)| {
                (p.open && self.water.conduits.get(&id).is_some_and(|w| w.open)).then_some(id)
            })
            .collect()
    }
    pub fn wear(&mut self) {
        for grid in [&mut self.power, &mut self.water] {
            for link in grid.conduits.values_mut() {
                if link.load > link.capacity / 2 {
                    link.condition = link.condition.saturating_sub(1);
                }
            }
        }
    }
}
impl City {
    pub fn generate_and_process_waste(&mut self, tick: u32) {
        for household in &self.households {
            if household.active {
                let amount = household.members.len() as u64;
                self.utilities.waste.stored[household.home] += amount;
                self.utilities.waste.generated += amount;
            }
        }
        for business in self.logistics.businesses.values() {
            let amount = u64::from(business.workers) / 4;
            self.utilities.waste.stored[business.site] += amount;
            self.utilities.waste.generated += amount;
        }
        for facility in self.utilities.waste.facilities.values_mut() {
            if !self.utilities.coverage[facility.site].supplied() {
                continue;
            }
            let amount = facility
                .stock
                .min(u64::from(facility.capacity))
                .min(self.treasury.saturating_sub(self.committed) / 2);
            facility.stock -= amount;
            facility.processed += amount;
            self.utilities.waste.disposed += amount;
            let recycled = amount / 4;
            self.utilities.waste.recycled += recycled;
            self.economy.materials += recycled;
            self.logistics.material_recycled += recycled;
            let cost = amount * 2;
            self.treasury -= cost;
            self.economy.contractors += cost;
            self.economy.post(tick, "treasury", "waste operators", cost);
            self.economy.cash_feedback.record(tick, facility.site, crate::cash_feedback::CashKind::Spent, cost);
        }
    }
    pub fn operate_utilities(&mut self, tick: u32, size: usize) {
        let before = (
            self.utilities.power.delivered,
            self.utilities.water.delivered,
        );
        self.solve_utilities(size, true);
        if before
            != (
                self.utilities.power.delivered,
                self.utilities.water.delivered,
            )
        {
            self.revision += 1;
        }
        if tick > 0 && tick.is_multiple_of(3600) {
            let cost = u64::from(self.utilities.power.delivered + self.utilities.water.delivered)
                .div_ceil(20);
            let actual = cost.min(self.treasury.saturating_sub(self.committed));
            self.treasury -= actual;
            self.economy.contractors += actual;
            self.utilities.operating_cost += actual;
            self.economy
                .post(tick, "treasury", "utility operators", actual);
            self.utilities.wear();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn battery_charges_only_from_grid_surplus_and_discharges_stored_energy() {
        let size = 12;
        let topology = Topology::legacy(size);
        let mut grid = Grid::default();
        grid.sources.push(Source { id: 1, site: None, node: 0, capacity: 30, used: 0, storage: 0, storage_limit: 0, open: true });
        grid.sources.push(Source { id: 2, site: Some(1), node: 0, capacity: 0, used: 0, storage: 0, storage_limit: 120, open: true });
        let mut demand = vec![0; size * size];
        demand[0] = 15;
        let supplied = grid.allocate_batteries(&topology, &demand, true, &[(1, true)]);
        assert_eq!(supplied[0], 15);
        assert_eq!(grid.sources[1].storage, 15);
        grid.sources[0].open = false;
        let supplied = grid.allocate_batteries(&topology, &demand, true, &[(1, true)]);
        assert_eq!(supplied[0], 15);
        assert_eq!(grid.sources[1].storage, 0);
        let supplied = grid.allocate_batteries(&topology, &demand, true, &[(1, true)]);
        assert_eq!(supplied[0], 0);
    }

    #[test]
    fn separate_capacity_and_radial_interruptions() {
        let size = 12;
        let mut grid = Grid::default();
        grid.install_links(&[0, 2], 20);
        grid.sources.push(Source {
            id: 1,
            site: None,
            node: 0,
            capacity: 100,
            used: 0,
            storage: 0,
            storage_limit: 0,
            open: true,
        });
        let mut demand = vec![0; 144];
        demand[2] = 10;
        demand[4] = 30;
        let initial = grid.allocate(size, &demand, false);
        assert_eq!(initial[2], 10);
        assert_eq!(initial[4], 10);
        grid.conduits.get_mut(&2).unwrap().open = false;
        let interrupted = grid.allocate(size, &demand, false);
        assert_eq!(interrupted[2], 10);
        assert_eq!(interrupted[4], 0);
        grid.conduits.get_mut(&2).unwrap().open = true;
        assert_eq!(grid.allocate(size, &demand, false), initial);
    }
}
