//! A configurable two-stop surface shuttle with real passengers and road trips.
use crate::management::City;
use crate::roads::Network;
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BusRoute {
    pub id: usize,
    pub stops: [usize; 2],
    pub headway: u32,
    pub capacity: usize,
    pub at: usize,
    pub next_departure: u32,
    pub moving: bool,
    pub blocked: bool,
    pub queues: [VecDeque<usize>; 2],
    pub onboard: Vec<usize>,
    pub boarded: u64,
    pub completed: u64,
}
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct BusSystem {
    pub routes: Vec<BusRoute>,
    pub transfers: u64,
}
pub fn endpoints(roads: &[usize], size: usize) -> Option<[usize; 2]> {
    let segments = crate::utilities::endpoints(size);
    let mut nodes: Vec<_> = roads.iter().flat_map(|&road| segments[road]).collect();
    nodes.sort_unstable();
    nodes.dedup();
    let side = size / 2;
    let mut best: Option<(usize, [usize; 2])> = None;
    for (i, &a) in nodes.iter().enumerate() {
        for &b in &nodes[i + 1..] {
            let distance = (a / side).abs_diff(b / side) + (a % side).abs_diff(b % side);
            if best.is_none_or(|(old, _)| distance > old) {
                best = Some((distance, [a, b]));
            }
        }
    }
    best.map(|(_, nodes)| nodes)
}
impl BusSystem {
    pub fn open(&mut self, stops: [usize; 2], headway: u32, capacity: usize, tick: u32) {
        if self
            .routes
            .iter()
            .any(|route| route.stops == stops || route.stops == [stops[1], stops[0]])
        {
            return;
        }
        self.routes.push(BusRoute {
            id: crate::logistics::FREIGHT_BASE + self.routes.len() * 3 + 1,
            stops,
            headway: headway.clamp(40, 600),
            capacity: capacity.clamp(8, 60),
            at: 0,
            next_departure: tick,
            moving: false,
            blocked: false,
            queues: [VecDeque::new(), VecDeque::new()],
            onboard: vec![],
            boarded: 0,
            completed: 0,
        });
    }
    pub fn queue(&mut self, person: usize, from: usize, to: usize) -> bool {
        for route in &mut self.routes {
            for direction in 0..2 {
                if route.stops[direction] == from
                    && route.stops[1 - direction] == to
                    && route.queues[direction].len() < route.capacity * 4
                {
                    route.queues[direction].push_back(person);
                    return true;
                }
            }
        }
        false
    }
    pub fn arrive(&mut self, bus: usize, tick: u32, passengers: &mut Vec<usize>) {
        let Some(route) = self
            .routes
            .get_mut((bus - crate::logistics::FREIGHT_BASE) / 3)
        else {
            return;
        };
        route.at = 1 - route.at;
        route.moving = false;
        route.next_departure = tick + route.headway / 2;
        route.completed += route.onboard.len() as u64;
        passengers.append(&mut route.onboard);
    }
}
impl City {
    pub fn bus_candidate(
        &self,
        area: &crate::management::Area,
        draft: &[usize],
        size: usize,
    ) -> Option<([usize; 2], Vec<usize>)> {
        let net=self.surface_network(size);
        let base_links=Network::new(size).links.len();
        let limit = 4 + 2 * crate::plan::segments(size);
        let costs: Vec<_> = net
            .links
            .iter()
            .enumerate()
            .map(|(id, l)| if id < limit || self.urban.street_for_link(id,base_links).is_some() { l.cost } else { u32::MAX })
            .collect();
        let mut router = crate::roads::Router::new(net.nodes.len());
        let mut route = Vec::new();
        let mut reverse = Vec::new();
        let mut find_route = |stops: [usize; 2]| {
            if !router.route(&net, stops[0], stops[1], &costs, &mut route)
                || !router.route(&net, stops[1], stops[0], &costs, &mut reverse)
            {
                return None;
            }
            let mut segments: Vec<_> = route
                .iter()
                .chain(&reverse)
                .copied()
                .filter_map(|id| if id>=4&&id<limit{Some((id-4)/2)}else{self.urban.street_for_link(id,base_links)})
                .collect();
            segments.sort_unstable();
            segments.dedup();
            (!segments.is_empty()).then_some((stops, segments))
        };
        if !draft.is_empty() {
            return find_route(endpoints(draft, size)?);
        }
        let mut homes = vec![0u32; net.nodes.len()];
        let mut jobs = vec![0u32; net.nodes.len()];
        for site in area.lots(size).ok()? {
            let node = self.site_node(site, size);
            homes[node] += self.sites[site].housing();
            jobs[node] += self.sites[site].jobs();
        }
        let mut homes: Vec<_> = homes.iter().enumerate().filter(|(_, n)| **n > 0).collect();
        let mut jobs: Vec<_> = jobs.iter().enumerate().filter(|(_, n)| **n > 0).collect();
        homes.sort_by_key(|(id, n)| (std::cmp::Reverse(**n), *id));
        jobs.sort_by_key(|(id, n)| (std::cmp::Reverse(**n), *id));
        for &(home, _) in homes.iter().take(16) {
            for &(job, _) in jobs.iter().take(16) {
                if home != job {
                    if let Some(candidate) = find_route([home, job]) {
                        return Some(candidate);
                    }
                }
            }
        }
        None
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum WalkingStage {
    ToStop,
    Queued,
    FromStop,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PassengerWalk {
    pub origin: usize,
    pub destination: usize,
    pub board: usize,
    pub alight: usize,
    pub before: u32,
    pub after: u32,
    pub remaining: u32,
    pub stage: WalkingStage,
    pub next_stops: Vec<usize>,
}
impl BusSystem {
    pub fn itinerary(
        &self,
        from: usize,
        to: usize,
        size: usize,
        net: &Network,
    ) -> Option<PassengerWalk> {
        use std::collections::{BTreeMap, VecDeque};
        if self.routes.is_empty() {
            return None;
        }
        let side = size / 2;
        let distance =
            |a: usize, b: usize| (a / side).abs_diff(b / side) + (a % side).abs_diff(b % side);
        let accessible = |a: usize, b: usize| {
            a == b
                || net.nodes[a]
                    .outgoing
                    .iter()
                    .any(|&edge| net.links[edge].to == b)
        };
        let direct = self
            .routes
            .iter()
            .flat_map(|route| {
                [0, 1].map(|dir| {
                    (
                        route.stops[dir],
                        route.stops[1 - dir],
                        route.queues[dir].len(),
                        route.capacity,
                    )
                })
            })
            .filter(|&(board, alight, waiting, capacity)| {
                distance(from, board) <= 1
                    && distance(alight, to) <= 1
                    && accessible(from, board)
                    && accessible(alight, to)
                    && waiting < capacity * 4
            })
            .min_by_key(|&(board, alight, waiting, _)| {
                (distance(from, board) + distance(alight, to), waiting)
            });
        if let Some((board, alight, _, _)) = direct {
            let before = distance(from, board) as u32 * 74;
            let after = distance(alight, to) as u32 * 74;
            return Some(PassengerWalk {
                origin: from,
                destination: to,
                board,
                alight,
                before,
                after,
                remaining: before,
                next_stops: vec![],
                stage: if before == 0 {
                    WalkingStage::Queued
                } else {
                    WalkingStage::ToStop
                },
            });
        }
        let mut parents = BTreeMap::<usize, Option<usize>>::new();
        let mut queue = VecDeque::new();
        for route in &self.routes {
            for (dir, &stop) in route.stops.iter().enumerate() {
                if distance(from, stop) <= 1
                    && accessible(from, stop)
                    && route.queues[dir].len() < route.capacity * 4
                    && parents.insert(stop, None).is_none()
                {
                    queue.push_back(stop);
                }
            }
        }
        let mut found = None;
        while let Some(stop) = queue.pop_front() {
            if parents[&stop].is_some() && distance(stop, to) <= 1 && accessible(stop, to) {
                found = Some(stop);
                break;
            }
            for route in &self.routes {
                for dir in 0..2 {
                    let next = route.stops[1 - dir];
                    if route.stops[dir] == stop
                        && !parents.contains_key(&next)
                        && route.queues[dir].len() < route.capacity * 4
                    {
                        parents.insert(next, Some(stop));
                        queue.push_back(next);
                    }
                }
            }
        }
        let mut current = found?;
        let mut path = vec![current];
        while let Some(previous) = parents[&current] {
            current = previous;
            path.push(current);
        }
        path.reverse();
        let board = path[0];
        let alight = path[1];
        let before = distance(from, board) as u32 * 74;
        let after = distance(*path.last().unwrap(), to) as u32 * 74;
        Some(PassengerWalk {
            origin: from,
            destination: to,
            board,
            alight,
            before,
            after,
            remaining: before,
            next_stops: path[2..].to_vec(),
            stage: if before == 0 {
                WalkingStage::Queued
            } else {
                WalkingStage::ToStop
            },
        })
    }
}
