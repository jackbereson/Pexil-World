use crate::roads::{Id, Kind, Network, Router, CENTER, RADIUS};
use std::collections::VecDeque;

const EMPTY: u32 = u32::MAX;
const VISIBLE_LIMIT: usize = 128;
pub const HALF_DAY: usize = 1800;

#[derive(Default)]
pub struct Trip {
    pub route: Vec<Id>,
    pub goal: Id,
    pub started: u32,
    pub wait: u32,
}

pub struct Lane {
    slots: Vec<u32>,
    incoming: u32,
    load: u32,
}

pub struct Traffic {
    pub net: Network,
    loads: Vec<u8>,
    router: Router,
    lanes: Vec<Lane>,
    costs: Vec<u32>,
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
            loads: vec![0; 2 * crate::plan::segments(size)],
            router,
            lanes,
            costs,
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
    // Resolve each junction using occupancy at the start of the tick. Only
    // reserve an exit if its first cell is free. Advance all lanes afterwards.
    pub fn step(&mut self, tick: u32, trips: &mut [Trip], arrivals: &mut Vec<usize>) {
        let mut replan_budget = 16;
        let mut alternate = Vec::new();
        let n = self.net.nodes.len();
        for j in 0..n {
            let node = &self.net.nodes[j];
            let degree = node.incoming.len();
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
            let raised = node
                .incoming
                .iter()
                .all(|&e| matches!(self.net.links[e].kind, Kind::Express | Kind::Ramp));
            let vertical_green = ((tick as usize / 4 + j) & 1) != 0;
            // Opposing straight movements may share a green phase. A turn
            // reserves the whole junction for this tick.
            let mut crossed = false;
            let mut straight_only = false;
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
                    let mut out = self.entry(trip);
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
            // Curb departures merge behind through traffic.
            if let Some(&vehicle) = self.pending[j].front() {
                let trip = &mut trips[vehicle as usize];
                let out = self.entry(trip);
                if self.lanes[out].incoming == EMPTY && self.lanes[out].slots[0] == EMPTY {
                    if self.net.links[out].kind == Kind::Ramp {
                        self.ramps += 1;
                    }
                    self.lanes[out].incoming = vehicle;
                    trip.route.pop();
                    self.pending[j].pop_front();
                    self.waiting -= 1;
                }
            }
        }
        self.peak = 0;
        self.stopped = 0;
        for edge in 0..self.lanes.len() {
            let lane = &mut self.lanes[edge];
            if lane.load > 0 {
                let last = lane.slots.len() - 1;
                if lane.slots[last] != EMPTY {
                    self.stopped += 1
                }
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
    }
    fn link_cost(&self, id: Id) -> u32 {
        let lane = &self.lanes[id];
        let base = self.net.links[id].cost;
        // Diversify paths before saturated links spill back into a crossing.
        let penalty = (2 * lane.load).saturating_sub(lane.slots.len() as u32 / 2);
        base + penalty * penalty * 4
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
