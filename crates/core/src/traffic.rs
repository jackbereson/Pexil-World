use crate::roads::{Id, Kind, Network, Router, CENTER, NONE, RADIUS};
use std::collections::VecDeque;

const EMPTY: u32 = u32::MAX;
const VISIBLE_LIMIT: usize = 128;
const DEPARTURE_QUEUE_LIMIT: usize = 64;
const SERVICE_QUEUE_RESERVE: usize = 8;
const CONGESTED_TRIP_AGE: u32 = 600;
pub const HALF_DAY: usize = 1800;

#[derive(Default, serde::Serialize, serde::Deserialize)]
pub struct Trip {
    #[serde(with = "crate::roads::portable_ids")]
    pub route: Vec<Id>,
    pub goal: Id,
    pub started: u32,
    pub wait: u32,
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct Lane {
    slots: Vec<u32>,
    incoming: u32,
    load: u32,
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct Traffic {
    pub net: Network,
    target: Option<Network>,
    loads: Vec<u8>,
    router: Router,
    lanes: Vec<Lane>,
    costs: Vec<u32>,
    // The commissioned graph can leave most of a large territory's lane slots
    // unused. The derived index is rebuilt after road changes or snapshot load.
    #[serde(skip)]
    lanes_to_step: Option<Vec<Id>>,
    pending: Vec<VecDeque<u32>>,
    pub waiting: usize,
    pub stopped: usize,
    pub searches: u32,
    pub reroutes: u32,
    pub finished: u32,
    pub travel_ticks: u64,
    pub peak: usize,
    pub blocked: u32,
    candidates: Vec<(u32, Id, usize)>,
    pub visible: Vec<[f32; 5]>,
    pub heights: Vec<f32>,
    pub elevated: usize,
    pub protected: Vec<bool>,
    pub yields: u64,
    pub ramps: u64,
    pub grades: Vec<f32>,
}
impl Traffic {
    /// Locate an old shipment's actual vehicle without changing its journey.
    pub(crate) fn departure_queue_len(&self, node: Id) -> usize {
        self.pending.get(node).map_or(0, VecDeque::len)
    }

    pub(crate) fn freight_source_available(&self, node: Id) -> bool {
        self.pending.get(node).is_some_and(|queue| queue.len() < DEPARTURE_QUEUE_LIMIT)
    }

    pub(crate) fn cargo_locations(&self, vehicles: &std::collections::BTreeSet<u32>, trips: &[Trip]) -> std::collections::BTreeMap<u32, serde_json::Value> {
        let mut result = std::collections::BTreeMap::new();
        if vehicles.is_empty() { return result; }
        for (id, lane) in self.lanes.iter().enumerate() {
            let link = &self.net.links[id];
            for (slot, &vehicle) in lane.slots.iter().enumerate() {
                if vehicles.contains(&vehicle) {
                    result.insert(vehicle, serde_json::json!({
                        "lane": id, "from": link.from, "to": link.to,
                        "slot": slot, "capacity": lane.slots.len(), "load": lane.load
                    }));
                }
            }
            if vehicles.contains(&lane.incoming) {
                result.insert(lane.incoming, serde_json::json!({"incoming_lane": id}));
            }
        }
        for (node, queue) in self.pending.iter().enumerate() {
            for (position, &vehicle) in queue.iter().enumerate() {
                if vehicles.contains(&vehicle) {
                    let head = queue.front().and_then(|id| trips.get(*id as usize));
                    let head_lane = head.and_then(|trip| trip.route.last().copied()).filter(|&id| id < self.lanes.len());
                    result.insert(vehicle, serde_json::json!({
                        "junction": node, "queue_position": position, "queue_length": queue.len(),
                        "queue_head": queue.front(), "head_goal": head.map(|trip| trip.goal),
                        "head_next_lane": head.and_then(|trip| trip.route.last()),
                        "head_lane_open": head_lane.map(|id| self.net.nodes[node].outgoing.contains(&id)),
                        "head_lane_load": head_lane.map(|id| self.lanes[id].load),
                        "head_lane_capacity": head_lane.map(|id| self.lanes[id].slots.len()),
                        "head_lane_entry_occupied": head_lane.map(|id| self.lanes[id].slots[0] != EMPTY)
                    }));
                }
            }
        }
        result
    }

    pub(crate) fn remap_freight_vehicles(&mut self, mapping: &std::collections::BTreeMap<u32, u32>) -> bool {
        let mut valid = true;
        let mut remap = |vehicle: &mut u32| {
            if let Some(&next) = mapping.get(vehicle) { *vehicle = next; }
            else if *vehicle != EMPTY && (*vehicle as usize) >= crate::logistics::FREIGHT_BASE
                && (*vehicle as usize - crate::logistics::FREIGHT_BASE).is_multiple_of(3) { valid = false; }
        };
        for lane in &mut self.lanes {
            for vehicle in &mut lane.slots { remap(vehicle); }
            remap(&mut lane.incoming);
        }
        for queue in &mut self.pending { for vehicle in queue { remap(vehicle); } }
        self.candidates.clear();
        valid
    }
    pub(crate) fn resize_territory(&mut self, map:&crate::territory::ResizeMap, net:Network, trips:&mut [Trip]) -> Result<(),String> {
        if self.draining(){return Err("Wait for the current road changes to finish draining".into());}
        let mut links=vec![None;self.net.links.len()];
        let old_street_end=4+2*crate::plan::segments(map.old);
        for (id,edge) in self.net.links.iter().enumerate(){
            links[id]=if id<4 {Some(id)} else if id<old_street_end {Some(4+2*map.road((id-4)/2)+(id-4)%2)} else if id>=map.old_base_links {Some(map.new_base_links+id-map.old_base_links)} else {
                map.node_option(edge.from).zip(map.node_option(edge.to)).and_then(|(from,to)|net.links.iter().position(|e|e.from==from&&e.to==to&&e.kind==edge.kind))
            };
            if self.lanes[id].load>0 && links[id].is_none(){return Err("An operational peripheral road requires its vehicles to finish the journey before expansion".into());}
        }
        let mut new_lanes:Vec<Lane>=net.links.iter().map(|e|Lane{slots:vec![EMPTY;e.capacity],incoming:EMPTY,load:0}).collect();
        for (id,lane) in self.lanes.iter_mut().enumerate(){
            if let Some(next)=links[id] {
                if lane.load>0 && lane.slots.len()!=new_lanes[next].slots.len(){return Err("A moving lane cannot change length during expansion".into());}
                if lane.slots.len()==new_lanes[next].slots.len(){std::mem::swap(lane,&mut new_lanes[next]);}
            }
        }
        let mut pending=vec![VecDeque::new();net.nodes.len()];
        for (id,queue) in self.pending.iter_mut().enumerate(){if !queue.is_empty(){let next=map.node_option(id).ok_or("A peripheral junction still has queued vehicles")?;pending[next]=std::mem::take(queue);}}
        for trip in trips {
            if let Some(goal)=map.node_option(trip.goal){trip.goal=goal;}else if !trip.route.is_empty(){return Err("A journey's destination is outside the expanded street graph".into());}
            let mut valid=true;
            for edge in &mut trip.route{if *edge!=NONE {if let Some(next)=links.get(*edge).copied().flatten(){*edge=next;}else{valid=false;break;}}}
            if !valid{trip.route.clear();trip.route.push(NONE);}
        }
        self.net=net;self.target=None;self.lanes=new_lanes;self.pending=pending;self.lanes_to_step=None;
        self.router=Router::new(self.net.nodes.len());self.costs=self.net.links.iter().map(|e|e.cost).collect();
        self.loads=vec![0;crate::plan::segments(map.new)*2];self.protected=vec![false;self.net.nodes.len()];self.candidates.clear();
        Ok(())
    }
    pub fn new(size: usize) -> Self {
        let net = Network::new(size);
        let router = Router::new(net.nodes.len());
        let mut lanes = Vec::new();
        let mut costs = Vec::new();
        for edge in &net.links {
            lanes.push(Lane {
                slots: vec![EMPTY; edge.capacity],
                incoming: EMPTY,
                load: 0,
            });
            costs.push(edge.cost);
        }
        let pending = vec![VecDeque::new(); net.nodes.len()];
        Self {
            net,
            target: None,
            loads: vec![0; 2 * crate::plan::segments(size)],
            router,
            lanes,
            costs,
            lanes_to_step: None,
            pending,
            waiting: 0,
            stopped: 0,
            searches: 0,
            reroutes: 0,
            finished: 0,
            travel_ticks: 0,
            peak: 0,
            blocked: 0,
            candidates: vec![],
            visible: Vec::with_capacity(VISIBLE_LIMIT),
            heights: Vec::with_capacity(VISIBLE_LIMIT),
            elevated: 0,
            protected: vec![false; size * size / 4],
            yields: 0,
            ramps: 0,
            grades: Vec::with_capacity(VISIBLE_LIMIT),
        }
    }
    // Keep the old incoming lane until its last vehicle exits. Only lanes
    // whose current direction differs from the requested one stop admitting cars.
    pub fn install(&mut self, target: Network) {
        // A commissioned district may introduce both junctions and lanes. Grow
        // the runtime storage before installing incident streets; old trips and
        // queues continue to use their existing IDs.
        if target.nodes.len() > self.net.nodes.len() {
            for node in &target.nodes[self.net.nodes.len()..] {
                self.net.nodes.push(crate::roads::Junction {
                    pos: node.pos,
                    outgoing: vec![],
                    incoming: vec![],
                    circle: node.circle,
                });
            }
            self.pending.resize_with(target.nodes.len(), VecDeque::new);
            self.protected.resize(target.nodes.len(), false);
            self.router = Router::new(target.nodes.len());
        }
        // New commissioned corridors append stable link IDs, preserving every
        // existing lane and in-flight vehicle.
        for edge in &target.links[self.net.links.len()..] {
            let id = self.net.links.len();
            self.net.links.push(edge.clone());
            self.lanes.push(Lane {
                slots: vec![EMPTY; edge.capacity],
                incoming: EMPTY,
                load: 0,
            });
            self.costs.push(edge.cost);
            if target.nodes[edge.to].incoming.contains(&id) {
                self.net.nodes[edge.to].incoming.push(id);
            }
        }

        for (j, node) in self.net.nodes.iter_mut().enumerate() {
            node.outgoing = target.nodes[j]
                .outgoing
                .iter()
                .copied()
                .filter(|&id| {
                    let old = &self.net.links[id];
                    let new = &target.links[id];
                    old.from == new.from && old.to == new.to && old.capacity == new.capacity
                })
                .collect();
        }
        self.target = Some(target);
        self.finish_draining();
    }

    fn finish_draining(&mut self) {
        let Some(target) = self.target.as_ref() else {
            return;
        };
        self.lanes_to_step = None;
        let mut draining = false;
        for id in 0..self.net.links.len() {
            let old = &self.net.links[id];
            let new = &target.links[id];
            let open = target.nodes[new.from].outgoing.contains(&id);
            if old.from != new.from || old.to != new.to || old.capacity != new.capacity || !open {
                if self.lanes[id].load > 0 {
                    draining = true;
                    continue;
                }
                let from = old.from;
                let to = old.to;
                self.net.nodes[from].outgoing.retain(|&e| e != id);
                self.net.nodes[to].incoming.retain(|&e| e != id);
                self.lanes[id].slots.resize(new.capacity, EMPTY);
                self.net.links[id] = new.clone();
                if open {
                    self.net.nodes[new.from].outgoing.push(id);
                    self.net.nodes[new.to].incoming.push(id);
                }
            } else if open {
                if !self.net.nodes[new.from].outgoing.contains(&id) {
                    self.net.nodes[new.from].outgoing.push(id);
                }
                if !self.net.nodes[new.to].incoming.contains(&id) {
                    self.net.nodes[new.to].incoming.push(id);
                }
            }
        }
        if !draining {
            self.net = self.target.take().unwrap();
        }
    }

    pub fn draining(&self) -> bool {
        self.target.is_some()
    }

    // A route is checked at the next junction, where a vehicle can safely
    // wait if the changed network has not yet finished draining.
    fn refresh_route(
        net: &Network,
        router: &mut Router,
        costs: &[u32],
        counters: (&mut u32, &mut u32),
        from: Id,
        trip: &mut Trip,
        budget: &mut usize,
    ) -> bool {
        if trip
            .route
            .last()
            .is_some_and(|id| net.nodes[from].outgoing.contains(id))
        {
            return true;
        }
        if *budget == 0 {
            return false;
        }
        *budget -= 1;
        *counters.0 += 1;
        if router.route(net, from, trip.goal, costs, &mut trip.route) {
            *counters.1 += 1;
            return !trip.route.is_empty();
        }
        // Distinguish a waiting vehicle from an arrived vehicle.
        trip.route.push(NONE);
        false
    }

    pub fn lane_snapshot(&mut self) -> Vec<u8> {
        self.sample_loads();
        self.loads.clone()
    }
    pub fn sample_loads(&mut self) -> *const u8 {
        for (value, lane) in self.loads.iter_mut().zip(&self.lanes[4..]) {
            *value = lane.load as u8;
        }
        self.loads.as_ptr()
    }
    // A* chooses a corridor. At its entrance prefer a clear lane, then the
    // side of the next turn and finally the shorter queue.
    fn entry(&self, trip: &Trip) -> Id {
        let id = *trip.route.last().unwrap();
        let Some(other) = self.net.partner(id) else {
            return id;
        };
        let e = &self.net.links[id];
        let a = self.net.nodes[e.from].pos;
        let b = self.net.nodes[e.to].pos;
        let c = trip
            .route
            .iter()
            .rev()
            .nth(1)
            .map(|&k| self.net.nodes[self.net.links[k].to].pos)
            .unwrap_or(b);
        let turn = (b.0 - a.0) * (c.1 - b.1) - (b.1 - a.1) * (c.0 - b.0);
        let score = |k: usize| {
            let l = &self.lanes[k];
            (
                l.slots[0] != EMPTY || l.incoming != EMPTY,
                turn != 0 && self.net.links[k].reversed != (turn < 0),
                l.load,
            )
        };
        if score(other) < score(id) {
            other
        } else {
            id
        }
    }
    pub fn depart(&mut self, id: usize, from: Id, trip: &mut Trip) -> bool {
        // New requests wait at their source while the local curb is congested.
        // Keep room to release vehicles that are already occupying road lanes.
        // Scheduled service vehicles approach less frequently than commuters.
        // Reserve admission space so continuous resident retries cannot undo
        // every opening before the next actual delivery dispatch.
        let available = if id >= crate::logistics::FREIGHT_BASE {
            self.freight_source_available(from)
        } else {
            self.pending.get(from).is_some_and(|queue| queue.len() < DEPARTURE_QUEUE_LIMIT - SERVICE_QUEUE_RESERVE)
        };
        if !available { return false; }
        self.searches += 1;
        if !self
            .router
            .route(&self.net, from, trip.goal, &self.costs, &mut trip.route)
        {
            self.blocked += 1;
            return false;
        }
        self.pending[from].push_back(id as u32);
        self.waiting += 1;
        true
    }
    fn merge_curb(&mut self, node: Id, tick: u32, trips: &mut [Trip], arrivals: &mut Vec<usize>, replan_budget: &mut usize) {
        let length = self.pending[node].len();
        let Some(&head) = self.pending[node].front() else { return; };
        let aged = tick.saturating_sub(trips[head as usize].started) >= CONGESTED_TRIP_AGE;
        // Ordinary departures remain FIFO. At a congested curb, a waiting
        // vehicle for an independently available exit can pass a blocked head.
        // The cyclic scan gives long queues a bounded opportunity to progress.
        let alternatives = if aged { (length - 1).min(16) } else { 0 };
        for attempt in 0..=alternatives {
            let index = if attempt == 0 { 0 } else { 1 + (tick as usize + node + attempt - 1) % (length - 1) };
            let vehicle = self.pending[node][index];
            let trip = &mut trips[vehicle as usize];
            if trip.goal == node {
                self.pending[node].remove(index);
                self.waiting -= 1;
                arrivals.push(vehicle as usize);
                self.finished += 1;
                self.travel_ticks += u64::from(tick - trip.started);
                return;
            }
            if !Self::refresh_route(
                &self.net, &mut self.router, &self.costs, (&mut self.searches, &mut self.reroutes),
                node, trip, replan_budget,
            ) { continue; }
            let mut out = self.entry(trip);
            if attempt == 0 && aged && (tick as usize + node).is_multiple_of(16)
                && *replan_budget > 0 && self.lanes[out].slots[0] != EMPTY {
                // A parked vehicle's original route can remain topologically
                // valid while its first corridor is gridlocked. Reassess the
                // actual available route without admitting it into a full lane.
                *replan_budget -= 1;
                self.searches += 1;
                let partner = self.net.partner(out);
                let previous = self.costs[out];
                self.costs[out] = u32::MAX;
                if let Some(id) = partner { self.costs[id] = u32::MAX; }
                let mut alternate = Vec::new();
                let found = self.router.route(&self.net, node, trip.goal, &self.costs, &mut alternate);
                self.costs[out] = previous;
                if let Some(id) = partner { self.costs[id] = self.link_cost(id); }
                if found && !alternate.is_empty() {
                    trip.route = alternate;
                    out = self.entry(trip);
                    self.reroutes += 1;
                }
            }
            if self.lanes[out].incoming != EMPTY || self.lanes[out].slots[0] != EMPTY { continue; }
            if self.net.links[out].kind == Kind::Ramp { self.ramps += 1; }
            self.lanes[out].incoming = vehicle;
            trip.route.pop();
            self.pending[node].remove(index);
            self.waiting -= 1;
            return;
        }
    }

    // Resolve each junction using occupancy at the start of the tick. Only
    // reserve an exit if its first cell is free. Advance all lanes afterwards.
    pub fn step(&mut self, tick: u32, trips: &mut [Trip], arrivals: &mut Vec<usize>) {
        self.step_with_road_conditions(tick, trips, arrivals, 0);
    }
    /// Weather increases travel time by holding lane movement at a deterministic
    /// cadence. Junction reservations, route drains and vehicle IDs stay intact.
    pub fn step_with_road_conditions(&mut self, tick: u32, trips: &mut [Trip], arrivals: &mut Vec<usize>, delay: u32) {
        let mut replan_budget = 16;
        let mut alternate = Vec::new();
        let n = self.net.nodes.len();
        for j in 0..n {
            let node = &self.net.nodes[j];
            let degree = node.incoming.len();
            // A junction without a waiting departure or a vehicle at an
            // incoming lane exit has nothing to reserve during this tick.
            if self.pending[j].is_empty() && node.incoming.iter()
                .all(|&edge| *self.lanes[edge].slots.last().unwrap() == EMPTY) {
                continue;
            }
            let crossing = if node.circle {
                self.protected
                    .iter()
                    .enumerate()
                    .any(|(idx, &v)| v && self.net.nodes[idx].circle)
            } else {
                self.protected.get(j).copied().unwrap_or(false)
            };
            if crossing {
                self.yields += node
                    .incoming
                    .iter()
                    .filter(|&&e| *self.lanes[e].slots.last().unwrap() != EMPTY)
                    .count() as u64;
                continue;
            }
            // Periodically reserve a free entry for an aged curb departure.
            // Through traffic otherwise receives priority at the junction.
            let curb_priority = (tick as usize + j).is_multiple_of(4)
                && self.pending[j].front().is_some_and(|&vehicle|
                    tick.saturating_sub(trips[vehicle as usize].started) >= CONGESTED_TRIP_AGE);
            if curb_priority { self.merge_curb(j, tick, trips, arrivals, &mut replan_budget); }
            let node = &self.net.nodes[j];
            let raised = node
                .incoming
                .iter()
                .all(|&e| matches!(self.net.links[e].kind, Kind::Express | Kind::Ramp));
            let vertical_green = ((tick as usize / 4 + j) & 1) != 0;
            // Opposing straight movements may share a green phase. A turn
            // reserves the whole junction for this tick.
            let mut crossed = false;
            let mut straight_only = false;
            let mut released_to_curb = false;
            for k in 0..degree {
                let link = if node.circle {
                    // Vehicles already on the one-way ring have priority over entering traffic.
                    node.incoming[if self.net.links[node.incoming[0]].kind == Kind::Circle {
                        k
                    } else {
                        degree - 1 - k
                    }]
                } else {
                    node.incoming[(k + tick as usize / 4) % degree]
                };
                let vehicle = *self.lanes[link].slots.last().unwrap();
                if vehicle == EMPTY {
                    continue;
                }
                let id = vehicle as usize;
                let trip = &mut trips[id];
                if trip.route.is_empty() {
                    debug_assert_eq!(j, trip.goal);
                    arrivals.push(id);
                    self.finished += 1;
                    self.travel_ticks += u64::from(tick - trip.started);
                } else {
                    trip.wait += 1;
                    if (crossed && !straight_only)
                        || (!node.circle
                            && !raised
                            && degree >= 3
                            && self.net.links[link].vertical != vertical_green)
                    {
                        continue;
                    }
                    // A closing lane must be able to empty even if its new
                    // direction is needed for the remaining route. Pull off
                    // into the junction's departure queue at the old endpoint.
                    if self.target.is_some()
                        && !self.net.nodes[self.net.links[link].from]
                            .outgoing
                            .contains(&link)
                        && trip.wait >= 24
                    {
                        self.pending[j].push_back(vehicle);
                        self.waiting += 1;
                        *self.lanes[link].slots.last_mut().unwrap() = EMPTY;
                        self.lanes[link].load -= 1;
                        continue;
                    }
                    if !Self::refresh_route(
                        &self.net,
                        &mut self.router,
                        &self.costs,
                        (&mut self.searches, &mut self.reroutes),
                        j,
                        trip,
                        &mut replan_budget,
                    ) {
                        if !released_to_curb && trip.wait >= 24 &&
                            tick.saturating_sub(trip.started) >= CONGESTED_TRIP_AGE {
                            released_to_curb = true;
                            self.pending[j].push_back(vehicle);
                            self.waiting += 1;
                            *self.lanes[link].slots.last_mut().unwrap() = EMPTY;
                            self.lanes[link].load -= 1;
                        }
                        continue;
                    }
                    let mut out = self.entry(trip);
                    // A fully occupied cycle can otherwise lock every lane at
                    // its exit indefinitely. A delayed vehicle may pull into
                    // the real junction's curb queue, freeing its lane without
                    // advancing its trip or delivering its cargo.
                    if !released_to_curb && trip.wait >= 24
                        && tick.saturating_sub(trip.started) >= CONGESTED_TRIP_AGE
                        && self.lanes[out].slots[0] != EMPTY
                    {
                        // A filled curb cannot prevent a vehicle from freeing
                        // the road cycle. New requests are held at their source.
                        released_to_curb = true;
                        self.pending[j].push_back(vehicle);
                        self.waiting += 1;
                        *self.lanes[link].slots.last_mut().unwrap() = EMPTY;
                        self.lanes[link].load -= 1;
                        continue;
                    }
                    if trip.wait >= 24 && replan_budget > 0 && self.lanes[out].slots[0] != EMPTY {
                        replan_budget -= 1;
                        self.searches += 1;
                        let partner = self.net.partner(out);
                        if let Some(p) = partner {
                            self.costs[p] = u32::MAX;
                        }
                        let previous = self.costs[out];
                        self.costs[out] = u32::MAX;
                        let reverse = node.outgoing.iter().copied().find(|&e| {
                            self.net.links[e].to == self.net.links[link].from && e != out
                        });
                        if let Some(r) = reverse {
                            self.costs[r] = u32::MAX
                        }
                        let found =
                            self.router
                                .route(&self.net, j, trip.goal, &self.costs, &mut alternate);
                        self.costs[out] = previous;
                        if let Some(p) = partner {
                            self.costs[p] = self.link_cost(p);
                        }
                        if let Some(r) = reverse {
                            self.costs[r] = self.link_cost(r)
                        }
                        if found {
                            std::mem::swap(&mut alternate, &mut trip.route);
                            out = self.entry(trip);
                            self.reroutes += 1;
                        }
                        trip.wait = 0;
                    }
                    debug_assert_eq!(self.net.links[out].from, j);
                    let straight = degree >= 3
                        && !node.circle
                        && self.net.links[link].vertical == self.net.links[out].vertical
                        && self.net.links[link].from != self.net.links[out].to;
                    if crossed && !straight {
                        continue;
                    }
                    if self.lanes[out].slots[0] != EMPTY || self.lanes[out].incoming != EMPTY {
                        continue;
                    }
                    if self.net.links[out].kind == Kind::Ramp {
                        self.ramps += 1;
                    }
                    self.lanes[out].incoming = vehicle;
                    trip.route.pop();
                    trip.wait = 0;
                    crossed = true;
                    straight_only = straight;
                }
                *self.lanes[link].slots.last_mut().unwrap() = EMPTY;
                self.lanes[link].load -= 1;
            }
            if !curb_priority { self.merge_curb(j, tick, trips, arrivals, &mut replan_budget); }
        }
        self.peak = 0;
        self.stopped = 0;
        if self.lanes_to_step.is_none() {
            let mut enabled = vec![false; self.lanes.len()];
            for &id in self.net.nodes.iter().flat_map(|node| &node.outgoing) {
                enabled[id] = true;
            }
            // Retain occupied, draining, and changed-cost lanes until the next
            // topology change. Their exact state and cost remain authoritative.
            self.lanes_to_step = Some(self.lanes.iter().enumerate().filter_map(|(id, lane)| {
                (enabled[id] || lane.load > 0 || lane.incoming != EMPTY ||
                    self.costs[id] != self.link_cost(id)).then_some(id)
            }).collect());
        }
        for &edge in self.lanes_to_step.as_ref().unwrap() {
            let lane = &mut self.lanes[edge];
            if lane.load > 0 {
                let last = lane.slots.len() - 1;
                if lane.slots[last] != EMPTY {
                    self.stopped += 1
                }
                if delay == 0 || !tick.wrapping_add(edge as u32).is_multiple_of(delay) {
                    for i in (0..last).rev() {
                        if lane.slots[i] == EMPTY {
                            continue;
                        }
                        if lane.slots[i + 1] == EMPTY {
                            lane.slots.swap(i, i + 1)
                        } else {
                            self.stopped += 1
                        }
                    }
                } else {
                    self.stopped += lane.load as usize - usize::from(lane.slots[last] != EMPTY);
                }
            }
            if lane.incoming != EMPTY {
                debug_assert_eq!(lane.slots[0], EMPTY);
                lane.slots[0] = lane.incoming;
                lane.incoming = EMPTY;
                lane.load += 1;
            }
            self.peak = self.peak.max(lane.load as usize);
            self.costs[edge] = self.link_cost(edge);
        }
        if self.target.is_some() {
            self.finish_draining();
        }
    }
    fn link_cost(&self, id: Id) -> u32 {
        let lane = &self.lanes[id];
        let base = self.net.links[id].cost;
        // Diversify paths before saturated links spill back into a crossing.
        let penalty = (2 * lane.load).saturating_sub(lane.slots.len() as u32 / 2);
        // A queued departure consumes approximately one lane-cell movement
        // of entry capacity. Include the observed downstream queue in the
        // route cost so through trips can use available parallel streets.
        let queue = self.pending[self.net.links[id].to].len() as u32;
        let queue_delay = if queue == 0 { 0 } else {
            queue.saturating_mul((base / lane.slots.len() as u32).max(1))
        };
        base.saturating_add(penalty * penalty * 4).saturating_add(queue_delay).min(u32::MAX - 1)
    }
    pub fn sample(&mut self, view: [f32; 4]) {
        let [cx, cy, w, h] = view;
        self.candidates.clear();
        self.visible.clear();
        self.heights.clear();
        self.grades.clear();
        self.elevated = 0;
        for (id, lane) in self.lanes.iter().enumerate() {
            if lane.load == 0 {
                continue;
            }
            let link = &self.net.links[id];
            if matches!(link.kind, Kind::Express | Kind::Ramp) {
                self.elevated += lane.load as usize;
            }
            let p = self.net.nodes[link.from].pos;
            let x = p.0 as f32 - cx;
            let y = p.1 as f32 - cy;
            if !matches!(link.kind, Kind::Express | Kind::Ramp)
                && ((x - y).abs() > w * std::f32::consts::SQRT_2 + 130.0
                    || (x + y).abs() > h * 2.0 * std::f32::consts::SQRT_2 + 130.0)
            {
                continue;
            }
            for (i, &car) in lane.slots.iter().enumerate() {
                if car != EMPTY {
                    if matches!(link.kind, Kind::Express | Kind::Ramp) {
                        let q = self.net.nodes[link.to].pos;
                        let fraction = (i as f32 + 0.5) / link.capacity as f32;
                        let dx = x + (q.0 - p.0) as f32 * fraction;
                        let dy = y + (q.1 - p.1) as f32 * fraction;
                        if (dx - dy).abs() > w * 1.42 + 80.0 || (dx + dy).abs() > h * 2.84 + 200.0 {
                            continue;
                        }
                    }
                    self.candidates.push((car, id, i))
                }
            }
        }
        // Stable IDs keep the sample consistent between snapshots.
        if self.candidates.len() > VISIBLE_LIMIT {
            self.candidates
                .select_nth_unstable_by_key(VISIBLE_LIMIT, |(id, _, _)| {
                    id.wrapping_mul(2654435761)
                });
            self.candidates.truncate(VISIBLE_LIMIT);
        }
        for &(car, id, i) in &self.candidates {
            let link = &self.net.links[id];
            let a = self.net.nodes[link.from].pos;
            let b = self.net.nodes[link.to].pos;
            let t = (i as f32 + 0.5) / link.capacity as f32;
            if let Some(profile) = link.profile {
                let [a, c, b] = profile.points;
                let u = 0.1 + t * 0.8;
                let v = 1. - u;
                let [dx, dz] = [
                    2. * (v * (c[0] - a[0]) + u * (b[0] - c[0])),
                    2. * (v * (c[1] - a[1]) + u * (b[1] - c[1])),
                ];
                let length = dx.hypot(dz);
                let (ux, uz) = (dx / length, dz / length);
                let offset = if link.reversed { -2.5 } else { 2.5 };
                let x = v * v * a[0] + 2. * u * v * c[0] + u * u * b[0] - uz * offset;
                let z = v * v * a[1] + 2. * u * v * c[1] + u * u * b[1] + ux * offset;
                let height = profile.clearance * (u * 4.).min((1. - u) * 4.).min(1.);
                self.heights.push(height);
                self.grades.push(if u < 0.25 {
                    4. * profile.clearance / length
                } else if u > 0.75 {
                    -4. * profile.clearance / length
                } else {
                    0.
                });
                self.visible.push([car as f32, x, z, ux, uz]);
                continue;
            }
            // A quarter-turn quadratic ramp, sampled from the same control point as the deck.
            if link.kind == Kind::Ramp {
                let (w, v, u, sign) = if a.1 == 244 {
                    (a.0 as f32, b.1 as f32, t, 1.)
                } else {
                    (b.0 as f32, a.1 as f32, 1. - t, -1.)
                };
                let dx = 2. * (-56. - w) * (1. - u);
                let dz = 2. * (v - 244.) * u;
                let len = dx.hypot(dz);
                let (ux, uz) = (sign * dx / len, sign * dz / len);
                let x = -56. + (w + 56.) * (1. - u).powi(2) - uz * 2.45;
                let z = 244. + (v - 244.) * u * u + ux * 2.45;
                let low = (w + 156.).min(90.) * 0.2;
                let high = (344. - v).min(140.) * 0.35;
                self.heights.push(low + (high - low) * u);
                self.grades.push(sign * (high - low) / len);
                self.visible.push([car as f32, x, z, ux, uz]);
                continue;
            }
            let (x, y, ux, uy) = if link.kind == Kind::Circle {
                let angle = ((a.1 - CENTER) as f32).atan2((a.0 - CENTER) as f32)
                    - t * std::f32::consts::FRAC_PI_2;
                let (s, c) = angle.sin_cos();
                (
                    CENTER as f32 + c * RADIUS as f32,
                    CENTER as f32 + s * RADIUS as f32,
                    s,
                    -c,
                )
            } else {
                let dx = (b.0 - a.0) as f32;
                let dy = (b.1 - a.1) as f32;
                let length = dx.hypot(dy);
                let (ux, uy) = (dx / length, dy / length);
                let offset = if link.kind == Kind::Bypass {
                    3.5
                } else if link.reversed {
                    -2.5
                } else {
                    2.5
                };
                let margin = match link.kind {
                    Kind::Express => 0.,
                    Kind::Street if length >= 65. => 10.,
                    _ => 5.,
                };
                let distance = margin + t * (length - 2. * margin);
                (
                    a.0 as f32 + ux * distance - uy * offset,
                    a.1 as f32 + uy * distance + ux * offset,
                    ux,
                    uy,
                )
            };
            let (height, grade) = if link.kind != Kind::Express {
                (0., 0.)
            } else if link.vertical {
                (
                    (y + 56.).min(344. - y).min(140.) * 0.35,
                    if y < 84. {
                        uy * 0.35
                    } else if y > 204. {
                        -uy * 0.35
                    } else {
                        0.
                    },
                )
            } else {
                let along = (x + 156.).rem_euclid(400.);
                (
                    along.min(400. - along).min(90.) * 0.2,
                    if along < 90. {
                        ux * 0.2
                    } else if along > 310. {
                        -ux * 0.2
                    } else {
                        0.
                    },
                )
            };
            self.heights.push(height);
            self.grades.push(grade);
            self.visible.push([car as f32, x, y, ux, uy]);
        }
    }
    pub fn storage(&self) -> usize {
        self.lanes.iter().map(|l| l.slots.len() * 4).sum::<usize>() + self.costs.len() * 4
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn one_way_uses_both_strips_and_routes_reverse_traffic_around() {
        let mut t = Traffic::new(12);
        let mut modes = vec![0; 60];
        modes[0] = 1;
        assert!(t.net.apply_plan(&modes));
        let mut trips = [
            Trip {
                goal: 1,
                ..Default::default()
            },
            Trip {
                goal: 1,
                ..Default::default()
            },
            Trip {
                goal: 0,
                ..Default::default()
            },
        ];
        assert!(t.depart(0, 0, &mut trips[0]));
        assert!(t.depart(1, 0, &mut trips[1]));
        assert!(t.depart(2, 1, &mut trips[2]));
        assert!(trips[2].route.len() > 1);
        let mut arrived = vec![];
        for i in 0..2 {
            t.step(i, &mut trips, &mut arrived);
        }
        t.sample_loads();
        assert_eq!(&t.loads[..2], &[1, 1]);
        t.sample([0., 0., 500., 500.]);
        let cars: Vec<_> = t.visible.iter().filter(|v| v[0] < 2.).collect();
        assert_eq!(cars.len(), 2);
        assert_eq!((cars[0][2] - cars[1][2]).abs(), 5.);
        assert!(cars.iter().all(|v| v[3] == 1.));
        for i in 2..120 {
            t.step(i, &mut trips, &mut arrived);
        }
        assert_eq!(arrived.len(), 3);
    }
    #[test]
    fn diagonal_commission_keeps_existing_journeys_and_routes_new_cars() {
        let mut traffic = Traffic::new(12);
        let mut trips = [
            Trip {
                goal: 2,
                ..Default::default()
            },
            Trip {
                goal: 7,
                ..Default::default()
            },
        ];
        assert!(traffic.depart(0, 0, &mut trips[0]));
        let mut arrivals = vec![];
        traffic.step(0, &mut trips, &mut arrivals);
        let mut network = Network::new(12);
        let a = network.nodes[0].pos;
        let b = network.nodes[7].pos;
        let id = network.links.len();
        network.add_corridor(
            [0, 7],
            [
                [a.0 as f32, a.1 as f32],
                [(a.0 + b.0) as f32 / 2., (a.1 + b.1) as f32 / 2. - 4.],
                [b.0 as f32, b.1 as f32],
            ],
        );
        traffic.install(network);
        assert!(traffic.depart(1, 0, &mut trips[1]));
        assert_eq!(trips[1].route, vec![id]);
        let mut observed = false;
        for tick in 1..120 {
            traffic.step(tick, &mut trips, &mut arrivals);
            traffic.sample([0., 0., 1000., 1000.]);
            if traffic
                .visible
                .iter()
                .any(|p| p[0] == 1. && p[3].abs() > 0.5 && p[4].abs() > 0.5)
            {
                observed = true;
            }
        }
        assert!(observed);
        arrivals.sort_unstable();
        assert_eq!(arrivals, vec![0, 1]);
    }
    #[test]
    fn queue_conserves_every_vehicle() {
        let mut t = Traffic::new(12);
        let mut trips: Vec<_> = (0..40)
            .map(|_| Trip {
                goal: 2,
                ..Default::default()
            })
            .collect();
        for (i, trip) in trips.iter_mut().enumerate() {
            assert!(t.depart(i, 0, trip));
        }
        let mut arrived = vec![];
        let mut stopped = false;
        for tick in 1..300 {
            t.step(tick, &mut trips, &mut arrived);
            stopped |= t.stopped > 0;
            assert_eq!(
                t.waiting,
                t.pending.iter().map(VecDeque::len).sum::<usize>()
            );
            let mut ids = arrived.clone();
            ids.extend(t.pending.iter().flatten().map(|&v| v as usize));
            for lane in &t.lanes {
                let cars = lane.slots.iter().filter(|&&v| v != EMPTY);
                assert_eq!(cars.clone().count(), lane.load as usize);
                ids.extend(cars.map(|&v| v as usize));
            }
            ids.sort_unstable();
            assert_eq!(ids, (0..40).collect::<Vec<_>>());
            if arrived.len() == 40 {
                break;
            }
        }
        assert!(stopped);
        assert_eq!(arrived, (0..40).collect::<Vec<_>>());
    }
    #[test]
    fn congested_departures_do_not_grow_the_source_queue() {
        let mut traffic = Traffic::new(12);
        let limit = DEPARTURE_QUEUE_LIMIT - SERVICE_QUEUE_RESERVE;
        let mut trips: Vec<_> = (0..=limit)
            .map(|_| Trip { goal: 2, ..Default::default() }).collect();
        for (id, trip) in trips.iter_mut().take(limit).enumerate() {
            assert!(traffic.depart(id, 0, trip));
        }
        assert!(!traffic.depart(limit, 0, &mut trips[limit]));
        let mut arrivals = Vec::new();
        for tick in 0..200 {
            traffic.step(tick, &mut trips, &mut arrivals);
        }
        assert!(traffic.depart(limit, 0, &mut trips[limit]));
        for tick in 200..400 {
            traffic.step(tick, &mut trips, &mut arrivals);
        }
        arrivals.sort_unstable();
        assert_eq!(arrivals, (0..=limit).collect::<Vec<_>>());
    }
    #[test]
    fn aged_curb_head_can_replan_around_a_full_first_corridor() {
        let mut traffic = Traffic::new(12);
        let mut trips = [Trip { goal: 1, ..Default::default() }];
        assert!(traffic.depart(0, 0, &mut trips[0]));
        let direct = traffic.entry(&trips[0]);
        let partner = traffic.net.partner(direct);
        traffic.lanes[direct].slots[0] = 1;
        traffic.lanes[direct].load = 1;
        if let Some(id) = partner {
            traffic.lanes[id].slots[0] = 2;
            traffic.lanes[id].load = 1;
        }
        let mut arrivals = Vec::new();
        let mut budget = 16;
        traffic.merge_curb(0, 608, &mut trips, &mut arrivals, &mut budget);
        assert!(traffic.pending[0].is_empty());
        assert!(traffic.lanes.iter().enumerate().any(|(id, lane)|
            id != direct && Some(id) != partner && lane.incoming == 0));
        assert!(traffic.reroutes > 0);
        assert!(arrivals.is_empty());
    }
    #[test]
    fn cargo_has_admission_space_in_a_congested_source_queue() {
        let mut traffic = Traffic::new(12);
        let limit = DEPARTURE_QUEUE_LIMIT - SERVICE_QUEUE_RESERVE;
        for id in 0..limit {
            assert!(traffic.depart(id, 0, &mut Trip { goal: 2, ..Default::default() }));
        }
        assert!(!traffic.depart(limit, 0, &mut Trip { goal: 2, ..Default::default() }));
        for index in 0..SERVICE_QUEUE_RESERVE {
            assert!(traffic.depart(crate::logistics::freight_vehicle(index), 0, &mut Trip { goal: 2, ..Default::default() }));
        }
        assert!(!traffic.depart(crate::logistics::freight_vehicle(SERVICE_QUEUE_RESERVE), 0, &mut Trip { goal: 2, ..Default::default() }));
        assert_eq!(traffic.departure_queue_len(0), DEPARTURE_QUEUE_LIMIT);
    }
    #[test]
    fn aged_curb_queue_allows_an_independent_destination_to_depart() {
        let mut traffic = Traffic::new(12);
        let mut network = Network::new(12);
        // Close every incoming route to the first car's destination.
        for node in &mut network.nodes {
            node.outgoing.retain(|&id| network.links[id].to != 1);
        }
        network.nodes[1].incoming.clear();
        traffic.install(network);
        let mut trips = [Trip { goal: 1, route: vec![NONE], ..Default::default() },
            Trip { goal: 6, ..Default::default() }];
        traffic.pending[0].push_back(0);
        traffic.waiting = 1;
        assert!(traffic.depart(1, 0, &mut trips[1]));
        let mut arrivals = Vec::new();
        for tick in CONGESTED_TRIP_AGE..CONGESTED_TRIP_AGE + 60 {
            traffic.step(tick, &mut trips, &mut arrivals);
        }
        assert_eq!(arrivals, vec![1]);
        assert_eq!(traffic.pending[0].front(), Some(&0));
        traffic.install(Network::new(12));
        for tick in CONGESTED_TRIP_AGE + 60..CONGESTED_TRIP_AGE + 120 {
            traffic.step(tick, &mut trips, &mut arrivals);
        }
        assert_eq!(arrivals, vec![1, 0]);
        assert_eq!(traffic.waiting, 0);
    }
    #[test]
    fn protected_crossing_holds_arriving_and_departing_cars() {
        let mut t = Traffic::new(12);
        let mut trips = [Trip::default(), Trip::default()];
        let mut arrivals = vec![];
        trips[0].goal = 2;
        trips[1].goal = 2;
        assert!(t.depart(0, 0, &mut trips[0]));
        for tick in 1..=8 {
            t.step(tick, &mut trips, &mut arrivals);
        }
        assert!(t.depart(1, 1, &mut trips[1]));
        t.protected[1] = true;
        for tick in 9..=24 {
            t.step(tick, &mut trips, &mut arrivals);
            assert_eq!(t.pending[1].front(), Some(&1));
            assert!(t.net.nodes[1]
                .incoming
                .iter()
                .any(|&e| t.lanes[e].slots.last() == Some(&0)));
        }
        assert_eq!(t.yields, 16);
        t.protected[1] = false;
        for tick in 25..60 {
            t.step(tick, &mut trips, &mut arrivals);
        }
        arrivals.sort_unstable();
        assert_eq!(arrivals, [0, 1]);
    }
    #[test]
    fn widening_a_live_lane_preserves_its_in_flight_trip() {
        let mut traffic = Traffic::new(12);
        let mut trips = [Trip {
            goal: 1,
            ..Default::default()
        }];
        assert!(traffic.depart(0, 0, &mut trips[0]));
        let mut arrivals = vec![];
        let mut tick = 1;
        let edge = loop {
            traffic.step(tick, &mut trips, &mut arrivals);
            if let Some(edge) = traffic.lanes.iter().position(|lane| lane.load > 0) {
                break edge;
            }
            tick += 1;
            assert!(tick < 60);
        };
        let old_capacity = traffic.net.links[edge].capacity;
        let mut target = Network::new(12);
        target.links[edge].capacity *= 2;
        traffic.install(target);
        assert!(traffic.draining());
        assert_eq!(traffic.net.links[edge].capacity, old_capacity);
        while traffic.draining() || arrivals.is_empty() {
            tick += 1;
            traffic.step(tick, &mut trips, &mut arrivals);
            assert!(tick < 200);
        }
        assert_eq!(arrivals, [0]);
        assert_eq!(traffic.lanes[edge].slots.len(), old_capacity * 2);
        assert_eq!(traffic.net.links[edge].capacity, old_capacity * 2);
    }

    #[test]
    fn all_four_ramps_route_in_both_directions() {
        let mut t = Traffic::new(12);
        let locate = |x, z| {
            t.net
                .nodes
                .iter()
                .position(|j| j.pos == super::super::roads::Point(x, z))
                .unwrap()
        };
        let horizontal = [locate(-156, 244), locate(244, 244)];
        let vertical = [locate(-56, -56), locate(-56, 344)];
        let mut ramps = std::collections::HashSet::new();
        for h in horizontal {
            for v in vertical {
                for (from, goal) in [(h, v), (v, h)] {
                    let mut trip = Trip {
                        goal,
                        ..Default::default()
                    };
                    assert!(t.depart(0, from, &mut trip));
                    for e in trip.route {
                        if t.net.links[e].kind == Kind::Ramp {
                            ramps.insert(e);
                        }
                    }
                }
            }
        }
        assert_eq!(ramps.len(), 8);
    }
    #[test]
    fn blocked_green_exit_triggers_detour() {
        let mut t = Traffic::new(12);
        let mut trips = [
            Trip {
                goal: 2,
                ..Default::default()
            },
            Trip {
                goal: 2,
                ..Default::default()
            },
        ];
        assert!(t.depart(0, 0, &mut trips[0]));
        let mut arrivals = vec![];
        for tick in 1..=8 {
            t.step(tick, &mut trips, &mut arrivals);
        }
        let exit = *trips[0].route.last().unwrap();
        t.lanes[exit].slots[0] = 1;
        t.lanes[exit].load = 1;
        trips[0].wait = 23;
        // At junction 1 horizontal traffic has red at 9, green at 12.
        t.step(9, &mut trips, &mut arrivals);
        assert_eq!(t.reroutes, 0);
        t.lanes[exit].slots.swap(0, 1);
        t.step(12, &mut trips, &mut arrivals);
        assert_eq!(t.reroutes, 1);
        assert!(!trips[0].route.contains(&exit));
    }
}
