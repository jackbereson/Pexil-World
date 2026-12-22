//! Local scheduled services attached to commissioned architectural facilities.
//! Roads remain authoritative for surface access; water, cable and airborne
//! services own their geometry and use the same resident trip lifecycle.
use crate::{
    management::City,
    roads::{Network, Point, Router},
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use std::hash::{Hash, Hasher};

const MAX_ROUTES: usize = 192;
const MAX_RIDERS: usize = 4096;
type Position = [i32; 3]; // world x, z, height

#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    Rail,
    Ferry,
    Cable,
    Skyport,
    Shuttle,
    Airship,
    Bridge,
    Walkway,
    Lift,
    Tunnel,
}

impl Mode {
    pub fn is_transport(operation: &str) -> bool {
        Self::from_operation(operation).is_some()
    }
    fn from_operation(operation: &str) -> Option<Self> {
        Some(match operation {
            "rail_station" => Self::Rail,
            "ferry" => Self::Ferry,
            "cable_car" => Self::Cable,
            "skyport" => Self::Skyport,
            "shuttle_dock" => Self::Shuttle,
            "airship_dock" => Self::Airship,
            "bridge" | "y_bridge" | "market_bridge" => Self::Bridge,
            "elevated_crossing" | "walkway" => Self::Walkway,
            "vertical_lift" => Self::Lift,
            "tunnel" => Self::Tunnel,
            _ => return None,
        })
    }
    fn paired(self) -> bool {
        matches!(
            self,
            Self::Rail | Self::Ferry | Self::Cable | Self::Skyport | Self::Shuttle | Self::Airship
        )
    }
    fn config(self) -> (u32, u32, u32, u32, u32) {
        // Headway, passenger seats, freight capacity, world units/tick,
        // and nominal height. The last value describes the travel deck.
        match self {
            Self::Rail => (90, 36, 12, 5, 5),
            Self::Ferry => (130, 24, 16, 2, 2),
            Self::Cable => (65, 8, 0, 3, 28),
            Self::Skyport => (180, 24, 24, 12, 100),
            Self::Shuttle => (105, 16, 12, 10, 65),
            Self::Airship => (160, 20, 20, 5, 85),
            Self::Bridge => (12, 16, 12, 3, 12),
            Self::Walkway => (8, 16, 0, 2, 16),
            Self::Lift => (35, 8, 0, 2, 18),
            Self::Tunnel => (45, 16, 16, 5, -12i32 as u32),
        }
    }
    pub fn vehicle_code(self) -> Option<u8> {
        match self {
            Self::Rail => Some(10),
            Self::Ferry => Some(11),
            Self::Cable => Some(12),
            Self::Skyport => Some(13),
            Self::Shuttle => Some(14),
            Self::Airship => Some(15),
            Self::Lift => Some(16),
            Self::Tunnel => Some(17),
            _ => None,
        }
    }
    fn navigated(self) -> bool {
        matches!(
            self,
            Self::Ferry | Self::Skyport | Self::Shuttle | Self::Airship
        )
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Ord, PartialOrd, Serialize, Deserialize)]
pub struct RouteKey {
    pub site: usize,
    pub peer: Option<usize>,
    pub nodes: [usize; 2],
}
impl RouteKey {
    pub(crate) fn resize_territory(&mut self,map:&crate::territory::ResizeMap){self.site=map.site(self.site);map.site_opt(&mut self.peer);self.nodes=self.nodes.map(|id|map.node(id));}
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct Route {
    pub key: RouteKey,
    pub mode: Mode,
    pub path: Vec<Position>,
    pub headway: u32,
    pub capacity: u32,
    pub cargo_capacity: u32,
    pub duration: u32,
    pub lighthouse: Option<usize>,
    pub boarded: u64,
    pub completed: u64,
    pub cargo: u64,
    pub fueled_departures: BTreeSet<(u32, bool)>,
    pub departure_bookings: BTreeMap<u32, u32>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct Ride {
    pub key: RouteKey,
    pub mode: Mode,
    pub operator: String,
    pub peer_building: Option<String>,
    pub origin: usize,
    pub destination: usize,
    pub board: u32,
    pub arrives: u32,
    pub started: u32,
    pub path: Vec<Position>,
    pub paid: bool,
    pub cancelled: bool,
    pub walk_in: u32,
    pub walk_out: u32,
    pub origin_pos: Position,
    pub destination_pos: Position,
    pub transfer: Option<(usize, usize)>,
}

#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct Mobility {
    pub routes: Vec<Route>,
    pub rides: BTreeMap<usize, Ride>,
    pub charging: BTreeMap<usize, ChargeSession>,
    pub transfer_starts: BTreeMap<usize, (usize, u32)>,
    pub route_signature: u64,
}
impl Mobility {
    pub(crate) fn resize_territory(&mut self,map:&crate::territory::ResizeMap){
        for route in &mut self.routes{route.key.resize_territory(map);map.site_opt(&mut route.lighthouse);}
        for ride in self.rides.values_mut(){ride.key.resize_territory(map);ride.origin=map.node(ride.origin);ride.destination=map.node(ride.destination);if let Some((a,b))=&mut ride.transfer{*a=map.node(*a);*b=map.node(*b);}}
        for charge in self.charging.values_mut(){charge.station=map.site(charge.station);charge.node=map.node(charge.node);charge.goal=map.node(charge.goal);}
        for (node,_) in self.transfer_starts.values_mut(){*node=map.node(*node);}
        self.route_signature=0;
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct ChargeSession {
    pub station: usize,
    pub building: String,
    pub node: usize,
    pub goal: usize,
    pub until: u32,
    pub energy: u64,
}

fn distance(a: Point, b: Point) -> u32 {
    a.0.abs_diff(b.0) + a.1.abs_diff(b.1)
}
fn at(net: &Network, node: usize, height: i32) -> Position {
    let p = net.nodes[node].pos;
    [p.0, p.1, height]
}
fn site_at(p: Point, size: usize) -> Option<usize> {
    let low = (1 - size as i32 / 2) * 50;
    let x = (p.0 - low).div_euclid(50);
    let z = (p.1 - low).div_euclid(50);
    (x >= 0 && z >= 0 && x < size as i32 && z < size as i32)
        .then_some(z as usize * size + x as usize)
}
fn center(site: usize, size: usize) -> Point {
    let low = (1 - size as i32 / 2) * 50;
    Point(
        low + site as i32 % size as i32 * 50 + 25,
        low + site as i32 / size as i32 * 50 + 25,
    )
}
fn adjacent(site: usize, size: usize) -> impl Iterator<Item = usize> {
    let x = site % size;
    let y = site / size;
    [
        x.checked_sub(1).map(|v| y * size + v),
        (x + 1 < size).then_some(site + 1),
        y.checked_sub(1).map(|v| v * size + x),
        (y + 1 < size).then_some(site + size),
    ]
    .into_iter()
    .flatten()
}
fn road_access(net: &Network, node: usize) -> bool {
    net.nodes
        .get(node)
        .is_some_and(|n| !n.incoming.is_empty() && !n.outgoing.is_empty())
}
fn local_walk(net: &Network, from: usize, to: usize) -> bool {
    from == to
        || net
            .nodes
            .get(from)
            .is_some_and(|n| n.outgoing.iter().any(|&link| net.links[link].to == to))
}
fn land_node(city: &City, net: &Network, node: usize, size: usize) -> bool {
    road_access(net, node)
        && city.terrain.as_ref().is_none_or(|t| {
            site_at(net.nodes[node].pos, size)
                .is_some_and(|site| !t.cells[site].water && !t.flooded.contains(&site))
        })
}

fn road_path(net: &Network, a: usize, b: usize) -> Option<Vec<usize>> {
    let mut path = vec![];
    let costs: Vec<_> = net.links.iter().map(|l| l.cost).collect();
    Router::new(net.nodes.len())
        .route(net, a, b, &costs, &mut path)
        .then_some(path)
}

/// A ferry path traverses adjacent surveyed water cells. Its terminal access
/// walks are explicit and bounded; disconnected lakes never create a route.
fn water_path(
    city: &City,
    size: usize,
    a: usize,
    b: usize,
    net: &Network,
) -> Option<Vec<Position>> {
    let terrain = city.terrain.as_ref()?;
    let mut entry = Vec::new();
    let mut goals = BTreeSet::new();
    for (site, cell) in terrain.cells.iter().enumerate() {
        if !cell.water {
            continue;
        }
        let pos = center(site, size);
        if distance(pos, net.nodes[a].pos) <= 140 {
            entry.push(site);
        }
        if distance(pos, net.nodes[b].pos) <= 140 {
            goals.insert(site);
        }
    }
    let mut visited = vec![usize::MAX; terrain.cells.len()];
    let mut queue = VecDeque::new();
    for site in entry {
        visited[site] = site;
        queue.push_back(site);
    }
    let end = loop {
        let id = queue.pop_front()?;
        if goals.contains(&id) {
            break id;
        }
        for next in adjacent(id, size) {
            if visited[next] == usize::MAX && terrain.cells[next].water {
                visited[next] = id;
                queue.push_back(next);
            }
        }
    };
    let mut cells = vec![end];
    while visited[*cells.last()?] != *cells.last()? {
        cells.push(visited[*cells.last()?]);
    }
    cells.reverse();
    let mut points = vec![at(net, a, 1)];
    points.extend(cells.into_iter().map(|i| {
        let p = center(i, size);
        [p.0, p.1, 2]
    }));
    points.push(at(net, b, 1));
    Some(points)
}

/// Find an existing commissioned bridge, or an appropriate opposite dry bank.
/// Direct tunnels only use a surveyed corridor crossing water between dry ends.
fn crossing_nodes(
    city: &City,
    net: &Network,
    site: usize,
    size: usize,
    mode: Mode,
    operation: &str,
) -> Option<Vec<[usize; 2]>> {
    let node = city.site_node(site, size);
    let origin = net.nodes.get(node)?.pos;
    let junction = &net.nodes[node];
    let mut approaches: Vec<_> = junction
        .outgoing
        .iter()
        .map(|&id| net.links[id].to)
        .filter(|&other| other != node && local_walk(net, other, node))
        .collect();
    approaches.sort_unstable();
    approaches.dedup();
    match mode {
        Mode::Bridge => {
            let mut bridges: Vec<_> = junction
                .outgoing
                .iter()
                .filter_map(|&id| {
                    let edge = &net.links[id];
                    (edge.profile.is_some_and(|p| p.clearance >= 8.)
                        && local_walk(net, edge.to, node))
                    .then_some([node, edge.to])
                })
                .collect();
            bridges.sort_unstable();
            bridges.dedup();
            if operation == "y_bridge" {
                if approaches.len() < 3 || bridges.is_empty() {
                    return None;
                }
                Some(
                    approaches
                        .into_iter()
                        .take(3)
                        .map(|other| [node, other])
                        .collect(),
                )
            } else {
                (!bridges.is_empty()).then_some(bridges)
            }
        }
        Mode::Walkway => {
            if approaches.len() < 2 {
                return None;
            }
            if operation == "elevated_crossing" {
                // Opposite approaches share the existing junction right-of-way.
                let pair = approaches
                    .iter()
                    .flat_map(|&a| approaches.iter().map(move |&b| [a, b]))
                    .filter(|[a, b]| *a != *b)
                    .max_by_key(|[a, b]| distance(net.nodes[*a].pos, net.nodes[*b].pos))?;
                Some(vec![pair])
            } else {
                Some(vec![[node, approaches[0]]])
            }
        }
        Mode::Lift => {
            let terrain = city.terrain.as_ref();
            let height = |n: usize| {
                terrain
                    .and_then(|t| site_at(net.nodes[n].pos, size).map(|s| t.cells[s].elevation))
                    .unwrap_or(0)
            };
            let other = approaches.into_iter().find(|&n| {
                let different = height(n) != height(node);
                different
                    || junction.outgoing.iter().any(|&id| {
                        let edge = &net.links[id];
                        edge.to == n && edge.profile.is_some_and(|p| p.clearance >= 8.)
                    })
            })?;
            Some(vec![[node, other]])
        }
        Mode::Tunnel => {
            let terrain = city.terrain.as_ref()?;
            if !land_node(city, net, node, size) {
                return None;
            }
            let side = net
                .nodes
                .iter()
                .enumerate()
                .filter(|(id, j)| {
                    if *id == node
                        || !land_node(city, net, *id, size)
                        || distance(origin, j.pos) > 400
                    {
                        return false;
                    }
                    let dx = j.pos.0 - origin.0;
                    let dz = j.pos.1 - origin.1;
                    if dx != 0 && dz != 0 {
                        return false;
                    }
                    (1..8).any(|i| {
                        let p = Point(origin.0 + dx * i / 8, origin.1 + dz * i / 8);
                        site_at(p, size).is_some_and(|s| terrain.cells[s].water)
                    })
                })
                .min_by_key(|(_, j)| distance(origin, j.pos))?
                .0;
            Some(vec![[node, side]])
        }
        _ => None,
    }
}

fn make_path(
    city: &City,
    net: &Network,
    size: usize,
    nodes: [usize; 2],
    mode: Mode,
) -> Option<Vec<Position>> {
    let [a, b] = nodes;
    if a == b || !road_access(net, a) || !road_access(net, b) {
        return None;
    }
    let (_, _, _, _, height) = mode.config();
    let h = height as i32;
    if mode == Mode::Ferry {
        if !land_node(city, net, a, size) || !land_node(city, net, b, size) {
            return None;
        }
        return water_path(city, size, a, b, net);
    }
    if mode == Mode::Bridge {
        let edge = net.nodes[a].outgoing.iter().find_map(|&id| {
            let edge = &net.links[id];
            (edge.to == b).then_some(edge)
        })?;
        if let Some(profile) = edge.profile {
            let deck = profile.clearance.max(4.) as i32;
            let mut path = vec![at(net, a, 1)];
            path.extend(
                profile
                    .points
                    .into_iter()
                    .map(|p| [p[0] as i32, p[1] as i32, deck]),
            );
            path.push(at(net, b, 1));
            return Some(path);
        }
    }
    if mode == Mode::Rail {
        let costs: Vec<_> = net
            .links
            .iter()
            .map(|link| {
                if matches!(
                    link.kind,
                    crate::roads::Kind::Street
                        | crate::roads::Kind::Bypass
                        | crate::roads::Kind::Circle
                ) {
                    link.cost
                } else {
                    u32::MAX
                }
            })
            .collect();
        let mut route = vec![];
        let mut reverse = vec![];
        let mut router = Router::new(net.nodes.len());
        if !router.route(net, a, b, &costs, &mut route)
            || !router.route(net, b, a, &costs, &mut reverse)
            || route.len() < 2
        {
            return None;
        }
        let mut result = vec![at(net, a, 1)];
        // Router returns a reverse stack, used by Traffic::depart.
        for id in route.into_iter().rev() {
            result.push(at(net, net.links[id].to, h));
        }
        result.push(at(net, b, 1));
        return Some(result);
    }
    if mode == Mode::Cable {
        let terrain = city.terrain.as_ref()?;
        let a_site = site_at(net.nodes[a].pos, size)?;
        let b_site = site_at(net.nodes[b].pos, size)?;
        if terrain.cells[a_site]
            .elevation
            .abs_diff(terrain.cells[b_site].elevation)
            < 2
        {
            return None;
        }
    }
    if mode.paired() && distance(net.nodes[a].pos, net.nodes[b].pos) < 100 {
        return None;
    }
    if matches!(mode, Mode::Skyport | Mode::Shuttle | Mode::Airship)
        && (!land_node(city, net, a, size) || !land_node(city, net, b, size))
    {
        return None;
    }
    let p = at(net, a, 1);
    let q = at(net, b, 1);
    Some(vec![p, [p[0], p[1], h], [q[0], q[1], h], q])
}

fn duration(path: &[Position], speed: u32) -> u32 {
    path.windows(2)
        .map(|p| p[0][0].abs_diff(p[1][0]) + p[0][1].abs_diff(p[1][1]) + p[0][2].abs_diff(p[1][2]))
        .sum::<u32>()
        .div_ceil(speed)
        .max(4)
}

impl City {
    /// Construct routes from the commissioned building identities and the
    /// current authoritative access network. Existing rides keep their path.
    pub fn refresh_specialty_mobility(&mut self, size: usize, net: &Network) {
        let sites: Vec<_> = self
            .specializations
            .facilities
            .iter()
            .filter_map(|(&site, f)| {
                (f.active)
                    .then(|| Mode::from_operation(&f.operation).map(|mode| (site, mode)))
                    .flatten()
            })
            .collect();
        let light_sites: Vec<_> = self
            .specializations
            .facilities
            .iter()
            .filter_map(|(&s, f)| (f.active && f.operation == "lighthouse").then_some(s))
            .collect();
        let mut signature = std::collections::hash_map::DefaultHasher::new();
        for &(site, mode) in &sites {
            site.hash(&mut signature);
            (mode as u8).hash(&mut signature);
            let f = &self.specializations.facilities[&site];
            f.building.hash(&mut signature);
            f.operation.hash(&mut signature);
            self.site_node(site, size).hash(&mut signature);
        }
        for &site in &light_sites {
            site.hash(&mut signature);
            self.site_node(site, size).hash(&mut signature);
        }
        if !sites.is_empty() {
            for junction in &net.nodes {
                junction.pos.0.hash(&mut signature);
                junction.pos.1.hash(&mut signature);
                junction.outgoing.hash(&mut signature);
            }
            for edge in &net.links {
                edge.from.hash(&mut signature);
                edge.to.hash(&mut signature);
                edge.cost.hash(&mut signature);
                if let Some(profile) = edge.profile {
                    profile.clearance.to_bits().hash(&mut signature);
                    for point in profile.points {
                        for coord in point {
                            coord.to_bits().hash(&mut signature);
                        }
                    }
                }
            }
            if let Some(terrain) = &self.terrain {
                for cell in &terrain.cells {
                    cell.water.hash(&mut signature);
                    cell.protected.hash(&mut signature);
                    cell.elevation.hash(&mut signature);
                }
                terrain.flooded.hash(&mut signature);
            }
        }
        let signature = signature.finish();
        let reuse = self.specializations.mobility.route_signature == signature;
        let old: BTreeMap<_, _> = if reuse {
            BTreeMap::new()
        } else {
            self.specializations
                .mobility
                .routes
                .iter()
                .map(|r| (r.key.clone(), r.clone()))
                .collect()
        };
        let mut routes = if reuse {
            std::mem::take(&mut self.specializations.mobility.routes)
        } else {
            Vec::new()
        };
        let mut attached: BTreeSet<_> = routes
            .iter()
            .flat_map(|route| [Some(route.key.site), route.key.peer].into_iter().flatten())
            .collect();
        let mut light_used: BTreeSet<_> =
            routes.iter().filter_map(|route| route.lighthouse).collect();
        if !reuse {
            for &(site, mode) in &sites {
                if routes.len() >= MAX_ROUTES {
                    break;
                }
                let node = self.site_node(site, size);
                if !road_access(net, node) {
                    continue;
                }
                let candidates: Vec<_> = if mode.paired() {
                    let mut peers: Vec<_> = sites
                        .iter()
                        .filter(|&&(peer, m)| peer != site && m == mode)
                        .map(|&(peer, _)| (peer, self.site_node(peer, size)))
                        .filter(|&(_, n)| n != node && road_access(net, n))
                        .collect();
                    peers.sort_by_key(|&(peer, n)| {
                        (distance(net.nodes[node].pos, net.nodes[n].pos), peer)
                    });
                    peers
                        .into_iter()
                        .take(6)
                        .map(|(peer, other)| (Some(peer), [node, other]))
                        .collect()
                } else {
                    crossing_nodes(
                        self,
                        net,
                        site,
                        size,
                        mode,
                        &self.specializations.facilities[&site].operation,
                    )
                    .unwrap_or_default()
                    .into_iter()
                    .map(|nodes| (None, nodes))
                    .collect()
                };
                for (peer, nodes) in candidates {
                    let key = RouteKey { site, peer, nodes };
                    if peer.is_some_and(|p| {
                        routes
                            .iter()
                            .any(|r: &Route| r.key.site == p && r.key.peer == Some(site))
                    }) {
                        attached.insert(site);
                        break;
                    }
                    let Some(path) = make_path(self, net, size, nodes, mode) else {
                        continue;
                    };
                    if path.len() > 512 {
                        continue;
                    }
                    let (headway, capacity, cargo_capacity, speed, _) = mode.config();
                    let lighthouse = mode
                        .navigated()
                        .then(|| {
                            light_sites
                                .iter()
                                .find(|&&s| {
                                    distance(
                                        net.nodes[self.site_node(s, size)].pos,
                                        net.nodes[nodes[0]].pos,
                                    ) <= 500
                                        || distance(
                                            net.nodes[self.site_node(s, size)].pos,
                                            net.nodes[nodes[1]].pos,
                                        ) <= 500
                                })
                                .copied()
                        })
                        .flatten();
                    if let Some(light) = lighthouse {
                        light_used.insert(light);
                    }
                    let existing = old.get(&key);
                    routes.push(Route {
                        key,
                        mode,
                        duration: duration(&path, speed),
                        path,
                        headway,
                        capacity,
                        cargo_capacity,
                        lighthouse,
                        boarded: existing.map_or(0, |r| r.boarded),
                        completed: existing.map_or(0, |r| r.completed),
                        cargo: existing.map_or(0, |r| r.cargo),
                        fueled_departures: existing
                            .map_or_else(BTreeSet::new, |r| r.fueled_departures.clone()),
                        departure_bookings: existing
                            .map_or_else(BTreeMap::new, |r| r.departure_bookings.clone()),
                    });
                    attached.insert(site);
                    if let Some(peer) = peer {
                        attached.insert(peer);
                        break;
                    }
                    if routes.len() >= MAX_ROUTES {
                        break;
                    }
                }
            }
        }
        for (site, mode) in sites {
            let f = self.specializations.facilities.get_mut(&site).unwrap();
            if !attached.contains(&site) {
                f.active = false;
                f.blocked = "Requires a compatible terminal or commissioned legal crossing".into();
            } else if mode.navigated()
                && f.stock
                    .get(&crate::specialized::Resource::Fuel)
                    .copied()
                    .unwrap_or(0)
                    == 0
            {
                f.blocked = "Awaiting fuel delivery".into();
                f.active = false;
            }
            f.slots = routes
                .iter()
                .filter(|r| r.key.site == site || r.key.peer == Some(site))
                .map(|r| r.capacity)
                .sum();
        }
        for site in light_sites {
            let f = self.specializations.facilities.get_mut(&site).unwrap();
            if !light_used.contains(&site) {
                f.active = false;
                f.blocked = "Requires nearby active maritime or air service".into();
            }
        }
        self.specializations.mobility.routes = routes;
        self.specializations.mobility.route_signature = signature;
    }

    pub fn extend_specialty_reachability(
        &self,
        from: usize,
        net: &Network,
        reachable: &mut [bool],
    ) {
        for route in &self.specializations.mobility.routes {
            for [a, b] in [route.key.nodes, [route.key.nodes[1], route.key.nodes[0]]] {
                if !local_walk(net, from, a) || !local_walk(net, a, from) {
                    continue;
                }
                reachable[b] = true;
                for &edge in &net.nodes[b].outgoing {
                    let to = net.links[edge].to;
                    if local_walk(net, to, b) {
                        reachable[to] = true;
                    }
                }
            }
        }
    }

    pub fn start_specialty_charge(
        &mut self,
        id: usize,
        from: usize,
        to: usize,
        tick: u32,
        net: &Network,
    ) -> bool {
        if self.specializations.mobility.charging.len() >= MAX_RIDERS {
            return false;
        }
        let station = self
            .specializations
            .facilities
            .iter()
            .find_map(|(&site, f)| {
                (f.operation == "charging_station"
                    && f.active
                    && self.site_node(site, self.sites.len().isqrt()) == from)
                    .then_some(site)
            });
        let Some(station) = station else {
            return false;
        };
        // Only reserve charge for a real reachable electric-car trip.
        let Some(path) = road_path(net, from, to) else {
            return false;
        };
        let energy = path
            .iter()
            .map(|&id| u64::from(net.links[id].cost))
            .sum::<u64>()
            .div_ceil(100)
            .max(1);
        let facility = self.specializations.facilities.get_mut(&station).unwrap();
        let charge = facility
            .stock
            .entry(crate::specialized::Resource::Charge)
            .or_default();
        if energy > *charge || energy > 120 {
            return false;
        }
        *charge -= energy;
        facility.consumed += energy;
        let building = facility.building.clone();
        self.specializations.mobility.charging.insert(
            id,
            ChargeSession {
                station,
                building,
                node: from,
                goal: to,
                until: tick.saturating_add(20 + energy as u32 * 2),
                energy,
            },
        );
        true
    }
    pub fn finish_specialty_charges(&mut self, tick: u32) -> Vec<(usize, ChargeSession)> {
        let ids: Vec<_> = self
            .specializations
            .mobility
            .charging
            .iter()
            .filter_map(|(&id, s)| (s.until <= tick).then_some(id))
            .collect();
        ids.into_iter()
            .filter_map(|id| {
                let charge = self.specializations.mobility.charging.remove(&id)?;
                if let Some(f) = self
                    .specializations
                    .facilities
                    .get_mut(&charge.station)
                    .filter(|f| f.building == charge.building)
                {
                    f.visits += 1;
                }
                Some((id, charge))
            })
            .collect()
    }

    pub fn start_specialty_ride(
        &mut self,
        id: usize,
        from: usize,
        to: usize,
        tick: u32,
        net: &Network,
    ) -> bool {
        if self.specializations.mobility.rides.len() >= MAX_RIDERS {
            return false;
        }
        let weather = self
            .events
            .weather()
            .map_or(0, crate::events::Kind::road_delay);
        let direct = |from: usize, to: usize| {
            self.specializations.mobility.routes.iter().any(|r| {
                for [a, b] in [r.key.nodes, [r.key.nodes[1], r.key.nodes[0]]] {
                    if local_walk(net, from, a)
                        && local_walk(net, b, to)
                        && from != b
                        && to != a
                        && from != to
                    {
                        return true;
                    }
                }
                false
            })
        };
        let final_destination = to;
        let transfer = if direct(from, to) {
            None
        } else {
            self.specializations
                .facilities
                .iter()
                .find_map(|(&site, f)| {
                    if f.operation != "interchange" || !f.active {
                        return None;
                    }
                    let node = self.site_node(site, self.sites.len().isqrt());
                    if node == from || node == to || !direct(from, node) {
                        return None;
                    }
                    (direct(node, to)
                        || self
                            .buses
                            .itinerary(node, to, self.sites.len().isqrt(), net)
                            .is_some())
                    .then_some((site, node))
                })
        };
        let to = transfer.map_or(to, |(_, node)| node);
        let route = self
            .specializations
            .mobility
            .routes
            .iter()
            .filter_map(|r| {
                for reverse in [false, true] {
                    let [a, b] = if reverse {
                        [r.key.nodes[1], r.key.nodes[0]]
                    } else {
                        r.key.nodes
                    };
                    if local_walk(net, from, a)
                        && local_walk(net, b, to)
                        && from != to
                        && from != b
                        && to != a
                    {
                        let access = (distance(net.nodes[from].pos, net.nodes[a].pos)
                            + distance(net.nodes[b].pos, net.nodes[to].pos))
                        .div_ceil(2);
                        let walk_in = distance(net.nodes[from].pos, net.nodes[a].pos).div_ceil(2);
                        let board = (tick.saturating_add(walk_in))
                            .div_ceil(r.headway)
                            .saturating_mul(r.headway);
                        let fuel_site = if reverse {
                            r.key.peer.unwrap_or(r.key.site)
                        } else {
                            r.key.site
                        };
                        let fueled = r.fueled_departures.contains(&(board, reverse));
                        if r.mode.navigated()
                            && !fueled
                            && self
                                .specializations
                                .facilities
                                .get(&fuel_site)
                                .is_none_or(|f| {
                                    f.stock
                                        .get(&crate::specialized::Resource::Fuel)
                                        .copied()
                                        .unwrap_or(0)
                                        == 0
                                })
                        {
                            continue;
                        }
                        let occupied = r.departure_bookings.get(&board).copied().unwrap_or(0);
                        if occupied >= r.capacity {
                            continue;
                        }
                        let delay = if r.mode.navigated() {
                            weather.saturating_mul(if r.lighthouse.is_some() { 5 } else { 15 })
                        } else {
                            0
                        };
                        return Some((r, reverse, board, access - walk_in + r.duration + delay));
                    }
                }
                None
            })
            .min_by_key(|(r, _, board, remaining)| {
                board.saturating_add(*remaining).saturating_add(r.duration)
            });
        let Some((route, reverse, board, travel)) = route else {
            return false;
        };
        let mut path = route.path.clone();
        if reverse {
            path.reverse();
        }
        let [a, b] = if reverse {
            [route.key.nodes[1], route.key.nodes[0]]
        } else {
            route.key.nodes
        };
        let walk_in = distance(net.nodes[from].pos, net.nodes[a].pos).div_ceil(2);
        let walk_out = distance(net.nodes[b].pos, net.nodes[to].pos).div_ceil(2);
        let origin_pos = at(net, from, 1);
        let destination_pos = at(net, to, 1);
        let key = route.key.clone();
        let operator = self.specializations.facilities[&key.site].building.clone();
        let peer_building = key
            .peer
            .map(|site| self.specializations.facilities[&site].building.clone());
        let paid = !matches!(route.mode, Mode::Bridge | Mode::Walkway | Mode::Lift);
        let fuel_site = if reverse {
            key.peer.unwrap_or(key.site)
        } else {
            key.site
        };
        let needs_fuel =
            route.mode.navigated() && !route.fueled_departures.contains(&(board, reverse));
        if needs_fuel {
            let station = self.specializations.facilities.get_mut(&fuel_site).unwrap();
            *station
                .stock
                .entry(crate::specialized::Resource::Fuel)
                .or_default() -= 1;
            station.consumed += 1;
        }
        self.specializations.mobility.rides.insert(
            id,
            Ride {
                key: key.clone(),
                mode: route.mode,
                operator,
                peer_building,
                origin: from,
                destination: to,
                started: tick,
                board,
                arrives: board.saturating_add(travel),
                path,
                paid,
                cancelled: false,
                walk_in,
                walk_out,
                origin_pos,
                destination_pos,
                transfer: transfer.map(|(site, _)| (site, final_destination)),
            },
        );
        if let Some(r) = self
            .specializations
            .mobility
            .routes
            .iter_mut()
            .find(|r| r.key == key)
        {
            r.boarded += 1;
            r.departure_bookings
                .retain(|&departure, _| departure >= tick.saturating_sub(3600));
            *r.departure_bookings.entry(board).or_default() += 1;
            r.fueled_departures
                .retain(|(departure, _)| *departure >= tick.saturating_sub(3600));
            if needs_fuel {
                r.fueled_departures.insert((board, reverse));
            }
        }
        true
    }

    pub fn finish_specialty_rides(&mut self, tick: u32) -> Vec<(usize, usize, bool, bool)> {
        for ride in self.specializations.mobility.rides.values_mut() {
            if ride.cancelled || tick >= ride.board {
                continue;
            }
            let valid = self
                .specializations
                .mobility
                .routes
                .iter()
                .any(|r| r.key == ride.key)
                && self
                    .specializations
                    .facilities
                    .get(&ride.key.site)
                    .is_some_and(|f| f.building == ride.operator)
                && ride.key.peer.is_none_or(|s| {
                    self.specializations
                        .facilities
                        .get(&s)
                        .is_some_and(|f| Some(&f.building) == ride.peer_building.as_ref())
                });
            if !valid {
                let position = ride.position(tick);
                ride.cancelled = true;
                ride.path = vec![position, ride.origin_pos];
                ride.destination = ride.origin;
                ride.destination_pos = ride.origin_pos;
                ride.started = tick;
                ride.board = tick;
                ride.walk_in = 0;
                ride.walk_out = 0;
                ride.arrives = tick.saturating_add(duration(&ride.path, 2));
            }
        }
        let pending: Vec<_> = self
            .specializations
            .mobility
            .rides
            .iter()
            .filter_map(|(&id, ride)| {
                (tick >= ride.arrives).then_some((
                    id,
                    ride.destination,
                    !ride.cancelled && ride.transfer.is_none(),
                    ride.paid && !ride.cancelled && ride.transfer.is_none(),
                ))
            })
            .collect();
        for &(id, _, _, _) in &pending {
            if let Some(ride) = self.specializations.mobility.rides.remove(&id) {
                if !ride.cancelled {
                    if let Some((site, goal)) = ride.transfer {
                        if let Some(f) = self.specializations.facilities.get_mut(&site) {
                            f.visits += 1;
                        }
                        self.buses.transfers += 1;
                        self.specializations
                            .mobility
                            .transfer_starts
                            .insert(id, (goal, ride.started));
                    }
                    let light = self
                        .specializations
                        .mobility
                        .routes
                        .iter_mut()
                        .find(|r| r.key == ride.key)
                        .and_then(|r| {
                            r.completed += 1;
                            r.lighthouse
                        });
                    for site in [Some(ride.key.site), ride.key.peer, light]
                        .into_iter()
                        .flatten()
                    {
                        if let Some(f) = self.specializations.facilities.get_mut(&site) {
                            let same = if site == ride.key.site {
                                f.building == ride.operator
                            } else if ride.key.peer == Some(site) {
                                Some(&f.building) == ride.peer_building.as_ref()
                            } else {
                                true
                            };
                            if same {
                                f.visits += 1;
                            }
                        }
                    }
                }
            }
        }
        pending
    }

    /// The same routes provide a capacity-constrained alternative for real
    /// reserved specialist stock. Return travel time only for reachable access.
    pub fn reserve_specialty_freight_fuel(&mut self, key: &RouteKey) -> bool {
        let Some(route) = self
            .specializations
            .mobility
            .routes
            .iter()
            .find(|r| &r.key == key)
        else {
            return false;
        };
        if !route.mode.navigated() {
            return true;
        }
        let f = self.specializations.facilities.get_mut(&key.site).unwrap();
        let fuel = f
            .stock
            .entry(crate::specialized::Resource::Fuel)
            .or_default();
        if *fuel == 0 {
            return false;
        }
        *fuel -= 1;
        f.consumed += 1;
        true
    }
    pub fn specialty_freight_route(
        &self,
        from: usize,
        to: usize,
        quantity: u64,
        net: &Network,
    ) -> Option<(u32, RouteKey)> {
        let route = self
            .specializations
            .mobility
            .routes
            .iter()
            .filter(|r| {
                r.cargo_capacity >= quantity as u32
                    && (!r.mode.navigated()
                        || self.specializations.facilities[&r.key.site]
                            .stock
                            .get(&crate::specialized::Resource::Fuel)
                            .copied()
                            .unwrap_or(0)
                            > 0)
            })
            .find(|r| {
                let [a, b] = r.key.nodes;
                (local_walk(net, from, a) && local_walk(net, b, to))
                    || (local_walk(net, from, b) && local_walk(net, a, to))
            })?;
        Some((route.duration + route.headway, route.key.clone()))
    }
}

impl Mobility {
    pub fn valid(&self, sites: usize, nodes: usize) -> bool {
        let valid_point = |point: &Position| point.iter().all(|&v| v.unsigned_abs() <= 20_000);
        let valid_key = |key: &RouteKey| {
            key.site < sites
                && key.peer.is_none_or(|s| s < sites)
                && key.nodes.iter().all(|&n| n < nodes)
        };
        self.routes.len() <= MAX_ROUTES
            && self.rides.len() <= MAX_RIDERS
            && self.charging.len() <= MAX_RIDERS
            && self.transfer_starts.len() <= MAX_RIDERS
            && self
                .transfer_starts
                .iter()
                .all(|(&id, &(goal, _))| id < 100_000 && goal < nodes)
            && self.routes.iter().all(|r| {
                valid_key(&r.key)
                    && r.path.len() >= 2
                    && r.path.len() <= 16_386
                    && r.path.iter().all(valid_point)
                    && r.fueled_departures.len() <= 1024
                    && r.headway > 0
                    && r.capacity <= 100
            })
            && self.rides.iter().all(|(&id, r)| {
                id < 100_000
                    && valid_key(&r.key)
                    && r.origin < nodes
                    && r.destination < nodes
                    && r.path.len() >= 2
                    && r.path.len() <= 16_388
                    && r.path.iter().all(valid_point)
                    && valid_point(&r.origin_pos)
                    && valid_point(&r.destination_pos)
                    && r.arrives >= r.board
                    && r.board >= r.started
            })
            && self.charging.iter().all(|(&id, s)| {
                id < 100_000
                    && s.station < sites
                    && s.node < nodes
                    && s.goal < nodes
                    && s.energy <= 120
            })
    }
}
impl Ride {
    pub fn position(&self, tick: u32) -> Position {
        let interpolate = |a: Position, b: Position, t: u32, total: u32| {
            std::array::from_fn(|axis| {
                a[axis]
                    + ((b[axis] - a[axis]) as i64 * i64::from(t) / i64::from(total.max(1))) as i32
            })
        };
        if tick < self.board {
            return interpolate(
                self.origin_pos,
                self.path[0],
                tick.saturating_sub(self.started).min(self.walk_in),
                self.walk_in,
            );
        }
        let travel_end = self.arrives.saturating_sub(self.walk_out);
        if tick >= travel_end {
            return interpolate(
                *self.path.last().unwrap(),
                self.destination_pos,
                tick.saturating_sub(travel_end).min(self.walk_out),
                self.walk_out,
            );
        }
        let lengths = |p: &[Position]| {
            p[0][0].abs_diff(p[1][0]) + p[0][1].abs_diff(p[1][1]) + p[0][2].abs_diff(p[1][2])
        };
        let total = self.path.windows(2).map(lengths).sum::<u32>();
        let mut offset = (u64::from(total) * u64::from(tick.saturating_sub(self.board))
            / u64::from(travel_end.saturating_sub(self.board).max(1)))
            as u32;
        for segment in self.path.windows(2) {
            let length = lengths(segment);
            if offset <= length {
                return interpolate(segment[0], segment[1], offset, length);
            }
            offset -= length;
        }
        *self.path.last().unwrap()
    }
}
