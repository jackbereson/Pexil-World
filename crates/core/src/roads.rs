//! Directed streets derived from the same 50-unit plots as the voxel renderer.
use std::cmp::Reverse;
use std::collections::BinaryHeap;

pub type Id = usize;
// Every supported graph is smaller than u32::MAX. A fixed-width sentinel
// keeps native and Wasm snapshots interchangeable.
pub const NONE: Id = u32::MAX as Id;

pub(crate) mod portable_ids {
    use super::{Id, NONE};
    use serde::{Deserialize, Serialize};

    pub fn serialize<S: serde::Serializer>(ids: &[Id], serializer: S) -> Result<S::Ok, S::Error> {
        ids.serialize(serializer)
    }

    pub fn deserialize<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<Vec<Id>, D::Error> {
        Vec::<u64>::deserialize(deserializer)?.into_iter().map(|value| {
            // Older native snapshots encoded usize::MAX as 64 bits while
            // the same Wasm sentinel used 32 bits. Both remain valid.
            if value == u64::MAX || value == u64::from(u32::MAX) { return Ok(NONE); }
            u32::try_from(value).map(|id| id as Id).map_err(serde::de::Error::custom)
        }).collect()
    }
}
pub const CENTER: i32 = 44;
pub const PITCH: i32 = 50;
pub const STEP: i32 = PITCH * 2;
pub const RADIUS: i32 = 15;
pub const fn street(plot: i32) -> bool {
    plot % 2 == 0
}

#[derive(Clone, Copy, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct Point(pub i32, pub i32);
impl Point {
    fn distance(self, other: Self) -> u32 {
        self.0.abs_diff(other.0) + self.1.abs_diff(other.1)
    }
}

#[derive(Clone, Copy, PartialEq, Debug, serde::Serialize, serde::Deserialize)]
pub enum Kind {
    Street,
    Bypass,
    Express,
    Ramp,
    Circle,
}
#[derive(serde::Serialize, serde::Deserialize)]
pub struct Junction {
    pub pos: Point,
    pub outgoing: Vec<Id>,
    pub incoming: Vec<Id>,
    pub circle: bool,
}
#[derive(Clone, Copy, serde::Serialize, serde::Deserialize)]
pub struct Profile {
    pub points: [[f32; 2]; 3],
    pub clearance: f32,
}
#[derive(serde::Serialize, serde::Deserialize, Clone)]
pub struct Link {
    pub from: Id,
    pub to: Id,
    pub cost: u32,
    pub capacity: usize,
    pub vertical: bool,
    pub kind: Kind,
    pub reversed: bool,
    pub profile: Option<Profile>,
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct Network {
    pub nodes: Vec<Junction>,
    pub links: Vec<Link>,
    pub closed: usize,
}
impl Network {
    pub(crate) fn node(&mut self, pos: Point, circle: bool) -> Id {
        let id = self.nodes.len();
        self.nodes.push(Junction {
            pos,
            circle,
            outgoing: vec![],
            incoming: vec![],
        });
        id
    }
    fn directed(&mut self, from: Id, to: Id, kind: Kind) {
        let a = self.nodes[from].pos;
        let b = self.nodes[to].pos;
        let cost = if matches!(kind, Kind::Express | Kind::Ramp) {
            (a.distance(b) * 3).div_ceil(5)
        } else {
            a.distance(b)
        };
        let length = f64::from(a.0 - b.0).hypot(f64::from(a.1 - b.1));
        let id = self.links.len();
        self.nodes[from].outgoing.push(id);
        self.nodes[to].incoming.push(id);
        self.links.push(Link {
            from,
            to,
            cost,
            capacity: if matches!(kind, Kind::Express | Kind::Ramp) {
                (length / 19.).round().max(2.) as usize
            } else if kind == Kind::Circle {
                2
            } else {
                ((length as usize).saturating_sub(10) / 11).max(1)
            },
            vertical: a.1.abs_diff(b.1) > a.0.abs_diff(b.0),
            kind,
            reversed: false,
            profile: None,
        });
    }
    fn pair(&mut self, a: Id, b: Id, kind: Kind) {
        self.directed(a, b, kind);
        self.directed(b, a, kind);
    }
    pub fn new(size: usize) -> Self {
        let n = size / 2;
        let mut net = Self {
            nodes: vec![],
            links: vec![],
            closed: 0,
        };
        let start = (1 - n as i32) * PITCH;
        let first = start + if street(1 - n as i32) { 0 } else { PITCH } + CENTER;
        let coord = |i: usize| first + i as i32 * STEP;
        let mut center = NONE;
        for y in 0..n {
            for x in 0..n {
                let p = Point(coord(x), coord(y));
                if p == Point(CENTER, CENTER) {
                    center = net.node(Point(CENTER, CENTER - RADIUS), true)
                } else {
                    net.node(p, false);
                }
            }
        }
        // The central grid ID is the north entrance. No straight link cuts the fountain.
        let west = net.node(Point(CENTER - RADIUS, CENTER), true);
        let south = net.node(Point(CENTER, CENTER + RADIUS), true);
        let east = net.node(Point(CENTER + RADIUS, CENTER), true);
        for (a, b) in [(center, west), (west, south), (south, east), (east, center)] {
            net.directed(a, b, Kind::Circle);
        }
        for i in 0..n * n {
            if i % n + 1 < n {
                net.pair(
                    if i == center { east } else { i },
                    if i + 1 == center { west } else { i + 1 },
                    Kind::Street,
                )
            }
            if i + n < n * n {
                net.pair(if i == center { south } else { i }, i + n, Kind::Street)
            }
        }
        if n >= 3 {
            net.bypass(n, coord)
        }
        // Independent elevated nodes never merge into the surface junction below.
        let mut ports = None;
        if let Some(row) = (0..n).find(|&y| coord(y) == 244) {
            for x in 0..n.saturating_sub(4) {
                if (coord(x) + 156).rem_euclid(400) == 0 {
                    let west = row * n + x;
                    if coord(x) == -156 {
                        let w = net.node(Point(-106, 244), false);
                        let e = net.node(Point(24, 244), false);
                        for [a, b] in [[west, w], [w, e], [e, west + 4]] {
                            net.pair(a, b, Kind::Express);
                        }
                        ports = Some([w, e]);
                    } else {
                        net.pair(west, west + 4, Kind::Express);
                    }
                }
            }
        }
        // The north-south flyover passes above both the railway and east-west deck.
        if let Some(i) = (0..n).find(|&i| coord(i) == -56 && i + 4 < n) {
            let north = i * n + i;
            if let Some(ports) = ports {
                let a = net.node(Point(-56, 174), false);
                let b = net.node(Point(-56, 294), false);
                for [u, v] in [[north, a], [a, b], [b, north + 4 * n]] {
                    net.pair(u, v, Kind::Express);
                }
                for u in ports {
                    for v in [a, b] {
                        net.pair(u, v, Kind::Ramp);
                    }
                }
            } else {
                net.pair(north, north + 4 * n, Kind::Express);
            }
        }
        net
    }
    // A greenfield settlement commissions specific surface segments. Keep all
    // reserved IDs, while routing only on completed road links.
    pub fn restrict(&mut self, segments: &std::collections::BTreeSet<usize>, size: usize) {
        let count = crate::plan::segments(size);
        let mut active = vec![false; self.links.len()];
        for node in &self.nodes {
            for &id in &node.outgoing {
                active[id] = id < 4 || (id < 4 + count * 2 && segments.contains(&((id - 4) / 2)));
            }
        }
        for node in &mut self.nodes {
            node.outgoing.retain(|&id| active[id]);
            node.incoming.retain(|&id| active[id]);
        }
        self.closed = active.iter().filter(|&&open| !open).count();
    }

    pub fn add_corridor(&mut self, [a, b]: [usize; 2], points: [[f32; 2]; 3]) {
        let mut length = 0.;
        let mut previous = points[0];
        for i in 1..=16 {
            let t = i as f32 / 16.;
            let u = 1. - t;
            let next = [
                u * u * points[0][0] + 2. * u * t * points[1][0] + t * t * points[2][0],
                u * u * points[0][1] + 2. * u * t * points[1][1] + t * t * points[2][1],
            ];
            length += (next[0] - previous[0]).hypot(next[1] - previous[1]);
            previous = next;
        }
        self.pair(a, b, Kind::Street);
        let start = self.links.len() - 2;
        for side in 0..2 {
            let link = &mut self.links[start + side];
            let mut path = points;
            if side == 1 {
                path.reverse();
            }
            link.profile = Some(Profile {
                points: path,
                clearance: 0.,
            });
            link.cost = length.ceil() as u32;
            link.capacity = ((length as usize).saturating_sub(10) / 11).max(1);
        }
    }
    pub(crate) fn reachable(&self, start: Id, reverse: bool) -> Vec<bool> {
        let mut seen = vec![false; self.nodes.len()];
        if start >= self.nodes.len() { return seen; }
        let mut pending = vec![start];
        while let Some(node) = pending.pop() {
            if std::mem::replace(&mut seen[node], true) { continue; }
            for &id in if reverse { &self.nodes[node].incoming } else { &self.nodes[node].outgoing } {
                let link = &self.links[id];
                if reverse && !self.nodes[link.from].outgoing.contains(&id) { continue; }
                pending.push(if reverse { link.from } else { link.to });
            }
        }
        seen
    }

    pub fn round_trip_reachable(&self, start: Id) -> Vec<bool> {
        self.reachable(start, false).into_iter().zip(self.reachable(start, true))
            .map(|(a, b)| a && b).collect()
    }
    // Match the rounded highway and its access strips in lighting.ts.
    fn bypass(&mut self, n: usize, coord: impl Fn(usize) -> i32) {
        let half = n as i32 * PITCH;
        let bend = half - 62;
        let mut ring = Vec::new();
        for side in 0..4 {
            let mut entries = Vec::new();
            for i in 0..n {
                let along = coord(i);
                if along <= 130 - half || along >= half + 40 {
                    continue;
                }
                let (p, mut inner) = match side {
                    0 => (Point(along, 50 - half - 41), i),
                    1 => (Point(50 + half + 41, along), (i + 1) * n - 1),
                    2 => (Point(along, 50 + half + 41), (n - 1) * n + i),
                    _ => (Point(50 - half - 41, along), i * n),
                };
                if self.nodes[inner].circle && side == 3 {
                    inner = n * n
                }
                let outer = self.node(p, false);
                self.pair(inner, outer, Kind::Street);
                entries.push(outer)
            }
            if side >= 2 {
                entries.reverse()
            }
            ring.extend(entries);
            for j in 0..=4 {
                let theta = j as f64 * std::f64::consts::FRAC_PI_8;
                let mut x = bend + (103.0 * theta.sin()).round() as i32;
                let mut y = -bend - (103.0 * theta.cos()).round() as i32;
                for _ in 0..side {
                    (x, y) = (-y, x)
                }
                ring.push(self.node(Point(50 + x, 50 + y), false));
            }
        }
        for i in 0..ring.len() {
            self.pair(ring[i], ring[(i + 1) % ring.len()], Kind::Bypass)
        }
    }
}

// Reuse scratch storage; generation tags avoid clearing all nodes per trip.
// Lower bound via either surface roads or the discounted express corridor.
#[derive(serde::Serialize, serde::Deserialize)]
pub struct Router {
    heap: BinaryHeap<Reverse<(u32, u32, Id)>>,
    tags: Vec<u32>,
    epoch: u32,
    best: Vec<u32>,
    #[serde(with = "portable_ids")]
    via: Vec<Id>,
}
impl Router {
    pub fn new(n: usize) -> Self {
        Self {
            heap: BinaryHeap::new(),
            tags: vec![0; n],
            epoch: 0,
            best: vec![0; n],
            via: vec![NONE; n],
        }
    }
    pub fn route(
        &mut self,
        net: &Network,
        start: Id,
        goal: Id,
        costs: &[u32],
        path: &mut Vec<Id>,
    ) -> bool {
        path.clear();
        if start == goal {
            return true;
        }
        self.heap.clear();
        self.epoch = self.epoch.wrapping_add(1);
        if self.epoch == 0 {
            self.tags.fill(0);
            self.epoch = 1
        }
        let target = net.nodes[goal].pos;
        self.tags[start] = self.epoch;
        self.best[start] = 0;
        self.heap.push(Reverse((0, 0, start)));
        while let Some(Reverse((score, remaining, id))) = self.heap.pop() {
            let cost = score - remaining;
            if cost != self.best[id] {
                continue;
            }
            if id == goal {
                let mut node = goal;
                while node != start {
                    let edge = self.via[node];
                    path.push(edge);
                    node = net.links[edge].from;
                }
                // Keep the next hop at the back for constant-time removal.
                return true;
            }
            for &edge in &net.nodes[id].outgoing {
                if costs[edge] == u32::MAX {
                    continue;
                }
                let next = net.links[edge].to;
                let candidate = cost + costs[edge];
                if self.tags[next] != self.epoch || candidate < self.best[next] {
                    self.tags[next] = self.epoch;
                    self.best[next] = candidate;
                    self.via[next] = edge;
                    let p = net.nodes[next].pos;
                    // All roads including the curved ramps cost at least 60% of L1.
                    let h = p.distance(target) * 3 / 5;
                    self.heap.push(Reverse((candidate + h, h, next)));
                }
            }
        }
        false
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn native_and_wasm_path_sentinels_use_the_same_snapshot_representation() {
        #[derive(serde::Serialize, serde::Deserialize)]
        struct SnapshotIds(#[serde(with = "portable_ids")] Vec<Id>);
        let legacy = bincode::serialize(&vec![1u64, u64::MAX, u64::from(u32::MAX)]).unwrap();
        let restored: SnapshotIds = bincode::deserialize(&legacy).unwrap();
        assert_eq!(restored.0, vec![1, NONE, NONE]);
        assert_eq!(bincode::serialize(&restored).unwrap(),
            bincode::serialize(&vec![1u64, u64::from(u32::MAX), u64::from(u32::MAX)]).unwrap());
    }

    #[test]
    fn directed_connectivity() {
        for size in [12, 24, 32, 64, 128] {
            let net = Network::new(size);
            assert_eq!(
                net.links.iter().filter(|e| e.kind == Kind::Circle).count(),
                4
            );
            for reverse in [true, false] {
                let mut seen = vec![false; net.nodes.len()];
                let mut stack = vec![0];
                while let Some(j) = stack.pop() {
                    if std::mem::replace(&mut seen[j], true) {
                        continue;
                    }
                    let n = &net.nodes[j];
                    if n.circle {
                        assert_eq!(
                            n.outgoing
                                .iter()
                                .filter(|&&e| net.links[e].kind == Kind::Circle)
                                .count(),
                            1
                        )
                    }
                    for &e in if reverse { &n.incoming } else { &n.outgoing } {
                        let edge = &net.links[e];
                        assert!(edge.cost > 0);
                        stack.push(if reverse { edge.from } else { edge.to });
                    }
                }
                assert!(seen.iter().all(|v| *v))
            }
        }
    }
    #[test]
    fn detours_and_disconnection() {
        let net = Network::new(12);
        let mut router = Router::new(net.nodes.len());
        let mut costs: Vec<_> = net.links.iter().map(|e| e.cost).collect();
        let mut path = vec![];
        assert!(router.route(&net, 0, 1, &costs, &mut path));
        assert_eq!(path.len(), 1);
        let direct = path[0];
        costs[direct] += 1000;
        assert!(router.route(&net, 0, 1, &costs, &mut path));
        assert_eq!(path.iter().map(|&e| costs[e]).sum::<u32>(), 300);
        for &e in &net.nodes[0].outgoing {
            costs[e] = u32::MAX;
        }
        assert!(!router.route(&net, 0, 1, &costs, &mut path));
        assert!(path.is_empty());
        assert!(router.route(&net, 0, 0, &costs, &mut path));
        assert!(path.is_empty())
    }
}
