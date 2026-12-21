// Deck coordinates are independent of the camera. A segment joins aisle
// centers. Both rendering and walking use the same ten-cell-wide passages.
use super::{Station, HULLS, ROOMS};
use std::collections::{BTreeMap, VecDeque};
pub(super) const AISLE_WIDTH: i32 = 10;
type Point = [i32; 2];
struct Node {
    point: Point,
    adjacent: Vec<usize>,
}
pub(super) struct Floor {
    pub positions: Vec<[i32; 3]>,
    pub ports: [Point; 4],
    pub passages: Vec<[Point; 2]>,
    indices: BTreeMap<Point, usize>,
    nodes: Vec<Node>,
    routing: bool,
}
impl Floor {
    fn node(&mut self, point: Point) -> usize {
        if let Some(&id) = self.indices.get(&point) {
            return id;
        }
        let id = self.nodes.len();
        self.indices.insert(point, id);
        self.nodes.push(Node {
            point,
            adjacent: Vec::new(),
        });
        id
    }
    fn link(&mut self, mut a: Point, b: Point, visible: bool) {
        if visible {
            self.passages.push([a, b]);
        }
        if !self.routing {
            return;
        }
        let step = [(b[0] - a[0]).signum(), (b[1] - a[1]).signum()];
        debug_assert!(step.contains(&0));
        while a != b {
            let next = [a[0] + step[0], a[1] + step[1]];
            let from = self.node(a);
            let to = self.node(next);
            if !self.nodes[from].adjacent.contains(&to) {
                self.nodes[from].adjacent.push(to);
            }
            if !self.nodes[to].adjacent.contains(&from) {
                self.nodes[to].adjacent.push(from);
            }
            a = next;
        }
    }
    pub fn new(station: &Station) -> Self {
        Self::build(station, true)
    }
    pub fn outline(station: &Station) -> Self {
        Self::build(station, false)
    }
    fn build(station: &Station, routing: bool) -> Self {
        let full = station.expanded();
        let mut floor = Self {
            positions: vec![],
            ports: [[0, 0]; 4],
            passages: vec![],
            indices: BTreeMap::new(),
            nodes: Vec::new(),
            routing,
        };
        let mut ends = [8; 4];
        let mut modules = vec![];
        // Leave a ten-cell opening between the banks at each spoke.
        for sign in [-1, 1] {
            for x in [-68, -47, -26, 5, 26, 47] {
                modules.push([x, -140 + sign * 76, 0]);
            }
            for y in [-47, -26, 5, 26] {
                modules.push([sign * 76, -140 + y, 1]);
            }
        }
        for x in [-20, 20] {
            modules.push([x, -38, 1]);
        }
        for y in [30, 50] {
            for x in [-47, -26, 5, 26] {
                modules.push([x, y, 0]);
            }
        }
        let plaza = [[-2, -2], [2, -2], [2, 2], [-2, 2], [-2, -2]];
        for pair in plaza.windows(2) {
            floor.link(pair[0], pair[1], false);
        }
        floor.link([2, 2], [3, 2], false);
        if full {
            // The ports sit beyond both the aisle and its two-cell service strip.
            let edge = AISLE_WIDTH / 2 + 2;
            floor.link([0, -216], [0, -216 - edge], false);
            floor.link([0, 50], [0, 50 + edge], false);
            floor.link([0, -216], [0, -18], true);
            floor.link([-76, -140], [76, -140], true);
            floor.link([-20, -43], [20, -43], true);
            floor.link([0, 20], [0, 50], true);
            for s in [-1, 1] {
                floor.link([20 * s, -43], [20 * s, -38], true);
                let y = -140 + 76 * s;
                floor.link([-76, y], [76, y], true);
                floor.link([76 * s, -216], [76 * s, -64], true);
            }
            for y in [30, 50] {
                floor.link([-47, y], [47, y], true);
            }
        }
        for (index, hull) in station.hulls.iter().enumerate() {
            let arm = hull.arm as usize;
            let len = i32::from(HULLS[hull.kind as usize].1);
            let [x, y, dir] = if arm >= 4 {
                modules[arm - 4]
            } else {
                let offset = ends[arm] * if arm < 2 { 1 } else { -1 };
                ends[arm] += len;
                if full && index == 1 {
                    ends[1] = 50 + AISLE_WIDTH / 2 + 2;
                }
                if full && index == 3 {
                    ends[3] = 216 + AISLE_WIDTH / 2 + 2;
                }
                if arm.is_multiple_of(2) {
                    [offset, 0, arm as i32]
                } else {
                    [0, offset, arm as i32]
                }
            };
            floor.positions.push([x, y, dir]);
            let [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][dir as usize];
            floor.link([x, y], [x + dx * len, y + dy * len], false);
            if index < 4 {
                floor.link([2 * dx, 2 * dy], [x, y], false);
            }
        }
        for i in 0..station.rooms.len() {
            floor.link(floor.center(station, i), floor.door(station, i), false);
        }
        floor.ports = [
            [ends[0] + 1, 0],
            [0, ends[1] + 1],
            [-ends[2] - 1, 0],
            [0, -ends[3] - 1],
        ];
        floor
    }
    pub fn door(&self, station: &Station, i: usize) -> Point {
        let mut pos = self.center(station, i);
        let room = station.rooms[i];
        let axis = 1 - (self.positions[room.hull][2] % 2) as usize;
        pos[axis] += (2 * i32::from(room.side) - 1) * (AISLE_WIDTH / 2 - 1);
        pos
    }
    fn center(&self, station: &Station, i: usize) -> Point {
        let r = station.rooms[i];
        let [x, y, dir] = self.positions[r.hull];
        let offset = i32::from(r.row) + i32::from(ROOMS[r.kind].2) / 2;
        match dir {
            0 => [x + offset, y],
            1 => [x, y + offset],
            2 => [x - offset, y],
            _ => [x, y - offset],
        }
    }
    pub fn path(&self, from: Point, to: Point) -> Vec<Point> {
        if from == to {
            return vec![from.map(|v| v * 2)];
        }
        let start = self.indices[&from];
        let end = self.indices[&to];
        // Integer adjacency and contiguous predecessor storage keep the
        // ordered BFS deterministic without allocating a tree for each room trip.
        let mut previous = vec![usize::MAX; self.nodes.len()];
        previous[start] = start;
        let mut queue = VecDeque::from([start]);
        while let Some(node) = queue.pop_front() {
            if node == end {
                break;
            }
            for &next in &self.nodes[node].adjacent {
                if previous[next] == usize::MAX {
                    previous[next] = node;
                    queue.push_back(next);
                }
            }
        }
        let mut route = vec![to];
        let mut node = end;
        while node != start {
            let parent = previous[node];
            let point = self.nodes[parent].point;
            let n = route.len();
            if n > 1 && (route[n - 2][0] == point[0] || route[n - 2][1] == point[1]) {
                route.pop();
            }
            route.push(point);
            node = parent;
        }
        route.reverse();
        route.into_iter().map(|[x, y]| [x * 2, y * 2]).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn extensions_connect_to_the_core_on_all_four_arms() {
        let mut station = Station::starter(40);
        for arm in 0..4 {
            station.hulls.push(super::super::Hull {
                arm,
                kind: 0,
                ready: 70,
            });
        }
        let floor = Floor::new(&station);
        for [x, y, dir] in &floor.positions[34..] {
            let [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][*dir as usize];
            assert!(!floor.path([2, 0], [x + dx * 12, y + dy * 12]).is_empty());
        }
    }
    #[test]
    fn legacy_and_complete_station_have_connected_room_doors() {
        let mut s = Station::starter(40);
        s.revision = 1;
        for n in [34, 4] {
            s.hulls.truncate(n);
            s.rooms.retain(|r| r.hull < n);
            assert!(s.valid(40));
            let floor = Floor::new(&s);
            let mut taken = std::collections::BTreeSet::new();
            for (h, [x, y, dir]) in floor.positions.iter().copied().enumerate() {
                for row in 0..i32::from(HULLS[s.hulls[h].kind as usize].1) {
                    for side in -7..7 {
                        let at = match dir {
                            0 => (x + row, y + side),
                            1 => (x + side, y + row),
                            2 => (x - row - 1, y + side),
                            _ => (x + side, y - row - 1),
                        };
                        assert!(taken.insert(at), "overlap at {at:?}");
                    }
                }
            }
            for i in 0..s.rooms.len() {
                assert!(!floor.path([2, 0], floor.door(&s, i)).is_empty());
            }
        }
        s.connect(80);
        assert!(s.valid(40));
        assert_eq!(s.hulls.len(), 34);
    }
}
