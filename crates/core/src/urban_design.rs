//! Free-geometry planning, intersection assembly and executable district review.
use crate::management::{
    Area, City, Directive, Family, Metrics, Project, Proposal, Site, Status, Work,
};
use crate::roads::{Kind, Network, Point};
use crate::urban_geometry::{Block, Blueprint, District, Parcel, RoadClass, Street};
use crate::urban_layout::{variant_seed, Candidate, Settings};
use std::collections::{BTreeMap, BTreeSet, VecDeque};

type P = [i32; 2];
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Road {
    pub a: P,
    pub b: P,
    pub class: RoadClass,
}
impl Road {
    fn normalized(mut self) -> Self {
        if self.a > self.b {
            std::mem::swap(&mut self.a, &mut self.b);
        }
        self
    }
    fn length(self) -> f64 {
        distance(self.a, self.b)
    }
}
fn distance(a: P, b: P) -> f64 {
    f64::from(a[0] - b[0]).hypot(f64::from(a[1] - b[1]))
}
fn cross(a: [f64; 2], b: [f64; 2]) -> f64 {
    a[0] * b[1] - a[1] * b[0]
}
fn delta(a: P, b: P) -> [f64; 2] {
    [f64::from(b[0] - a[0]), f64::from(b[1] - a[1])]
}
fn point(road: Road, t: f64) -> P {
    let v = delta(road.a, road.b);
    [
        (f64::from(road.a[0]) + v[0] * t).round() as i32,
        (f64::from(road.a[1]) + v[1] * t).round() as i32,
    ]
}
fn parameter(road: Road, p: P) -> f64 {
    let v = delta(road.a, road.b);
    let w = delta(road.a, p);
    (v[0] * w[0] + v[1] * w[1]) / (v[0] * v[0] + v[1] * v[1]).max(1.)
}
fn projection(road: Road, p: P) -> P {
    point(road, parameter(road, p).clamp(0., 1.))
}
fn intersection(a: Road, b: Road) -> Option<(f64, f64)> {
    let av = delta(a.a, a.b);
    let bv = delta(b.a, b.b);
    let d = delta(a.a, b.a);
    let k = cross(av, bv);
    if k.abs() < 1e-8 {
        return None;
    }
    let t = cross(d, bv) / k;
    let u = cross(d, av) / k;
    ((-1e-8..=1. + 1e-8).contains(&t) && (-1e-8..=1. + 1e-8).contains(&u))
        .then_some((t.clamp(0., 1.), u.clamp(0., 1.)))
}
fn on_segment(road: Road, p: P) -> bool {
    let t = parameter(road, p);
    (-1e-8..=1. + 1e-8).contains(&t) && distance(projection(road, p), p) < 0.6
}
fn split_roads(roads: Vec<Road>) -> Vec<Road> {
    let mut splits: Vec<Vec<P>> = roads.iter().map(|r| vec![r.a, r.b]).collect();
    for i in 0..roads.len() {
        for j in i + 1..roads.len() {
            if let Some((t, _)) = intersection(roads[i], roads[j]) {
                let p = point(roads[i], t);
                splits[i].push(p);
                splits[j].push(p);
            } else if cross(delta(roads[i].a, roads[i].b), delta(roads[j].a, roads[j].b)).abs()
                < 1e-8
            {
                for p in [roads[j].a, roads[j].b] {
                    if on_segment(roads[i], p) {
                        splits[i].push(p);
                    }
                }
                for p in [roads[i].a, roads[i].b] {
                    if on_segment(roads[j], p) {
                        splits[j].push(p);
                    }
                }
            }
        }
    }
    let mut result = BTreeMap::<(P, P), RoadClass>::new();
    for (road, mut points) in roads.into_iter().zip(splits) {
        points.sort_by(|&a, &b| parameter(road, a).total_cmp(&parameter(road, b)));
        points.dedup();
        for pair in points.windows(2) {
            if pair[0] == pair[1] {
                continue;
            }
            let r = Road {
                a: pair[0],
                b: pair[1],
                class: road.class,
            }
            .normalized();
            result
                .entry((r.a, r.b))
                .and_modify(|c| {
                    if road.class.cost() > c.cost() {
                        *c = road.class;
                    }
                })
                .or_insert(road.class);
        }
    }
    result
        .into_iter()
        .map(|((a, b), class)| Road { a, b, class })
        .collect()
}
fn clip(road: Road, area: &Area) -> Vec<Road> {
    let mut cuts = vec![0., 1.];
    for i in 0..area.polygon.len() {
        let a = area.polygon[i];
        let b = area.polygon[(i + 1) % area.polygon.len()];
        let edge = Road {
            a: [a[0].round() as i32, a[1].round() as i32],
            b: [b[0].round() as i32, b[1].round() as i32],
            class: road.class,
        };
        if let Some((t, _)) = intersection(road, edge) {
            cuts.push(t);
        }
    }
    cuts.sort_by(f64::total_cmp);
    cuts.dedup_by(|a, b| (*a - *b).abs() < 1e-8);
    cuts.windows(2)
        .filter_map(|w| {
            let mid = point(road, (w[0] + w[1]) * 0.5);
            let a = point(road, w[0]);
            let b = point(road, w[1]);
            (a != b && area.contains(mid[0] as f64, mid[1] as f64)).then_some(Road {
                a,
                b,
                class: road.class,
            })
        })
        .collect()
}

/// Sketch coordinates are local fractions of the chosen area. Straight or
/// sampled-curve fragments then enter the very same topology pipeline.
pub(crate) struct Sketch {
    pub roads: Vec<Road>,
    pub(crate) reserved: Vec<Vec<P>>,
    center: [f64; 2],
    half: [f64; 2],
    angle: f64,
}
impl Sketch {
    pub fn new(area: &Area, rotation: u16) -> Self {
        let mut min = [f64::INFINITY; 2];
        let mut max = [f64::NEG_INFINITY; 2];
        for p in &area.polygon {
            for i in 0..2 {
                min[i] = min[i].min(p[i]);
                max[i] = max[i].max(p[i]);
            }
        }
        Self {
            roads: vec![],
            reserved: vec![],
            center: [(min[0] + max[0]) / 2., (min[1] + max[1]) / 2.],
            half: [
                ((max[0] - min[0]) / 2. - 18.).max(1.),
                ((max[1] - min[1]) / 2. - 18.).max(1.),
            ],
            angle: f64::from(rotation).to_radians(),
        }
    }
    pub fn size(&self) -> [f64; 2] {
        [self.half[0] * 2., self.half[1] * 2.]
    }
    pub fn rotate(&mut self, angle: f64) {
        self.angle += angle;
    }
    pub fn reserve(&mut self, points: &[[f64; 2]]) {
        self.reserved
            .push(points.iter().map(|&p| self.world(p)).collect());
    }
    pub fn anchor(&mut self, point: P) {
        self.center = point.map(f64::from);
    }
    pub fn world(&self, p: [f64; 2]) -> P {
        let (s, c) = self.angle.sin_cos();
        let x = p[0] * self.half[0];
        let z = p[1] * self.half[1];
        [
            (self.center[0] + x * c - z * s).round() as i32,
            (self.center[1] + x * s + z * c).round() as i32,
        ]
    }
    pub fn line(&mut self, a: [f64; 2], b: [f64; 2], class: RoadClass) {
        let a = self.world(a);
        let b = self.world(b);
        if a != b {
            self.roads.push(Road { a, b, class });
        }
    }
    pub fn world_line(&mut self, a: P, b: P, class: RoadClass) {
        if a != b {
            self.roads.push(Road { a, b, class });
        }
    }
    pub fn path(&mut self, points: &[[f64; 2]], class: RoadClass) {
        for pair in points.windows(2) {
            self.line(pair[0], pair[1], class);
        }
    }
    pub fn grid(&mut self, range: [f64; 4], cols: usize, rows: usize, class: RoadClass) {
        let [x0, z0, x1, z1] = range;
        for col in 0..=cols {
            let x = x0 + (x1 - x0) * col as f64 / cols.max(1) as f64;
            self.line([x, z0], [x, z1], class);
        }
        for row in 0..=rows {
            let z = z0 + (z1 - z0) * row as f64 / rows.max(1) as f64;
            self.line([x0, z], [x1, z], class);
        }
    }
}

pub(crate) fn site_center(site: usize, size: usize) -> P {
    let low = (1 - size as i32 / 2) * 50;
    [
        low + site as i32 % size as i32 * 50 + 25,
        low + site as i32 / size as i32 * 50 + 25,
    ]
}
fn touches_box(road: Road, center: P, half: i32) -> bool {
    let mut lo: f64 = 0.;
    let mut hi: f64 = 1.;
    for axis in 0..2 {
        let d = f64::from(road.b[axis] - road.a[axis]);
        let from = f64::from(road.a[axis]);
        let min = f64::from(center[axis] - half);
        let max = f64::from(center[axis] + half);
        if d.abs() < 1e-8 {
            if from < min || from > max {
                return false;
            }
        } else {
            let a = (min - from) / d;
            let b = (max - from) / d;
            lo = lo.max(a.min(b));
            hi = hi.min(a.max(b));
            if lo > hi {
                return false;
            }
        }
    }
    true
}
fn road_cells(road: Road, size: usize, half: i32) -> impl Iterator<Item = usize> {
    let low = (1 - size as i32 / 2) * 50;
    let bound = |p: i32| ((p - low).div_euclid(50)).clamp(0, size as i32 - 1) as usize;
    let margin = half + 25;
    let x0 = bound(road.a[0].min(road.b[0]) - margin);
    let x1 = bound(road.a[0].max(road.b[0]) + margin);
    let z0 = bound(road.a[1].min(road.b[1]) - margin);
    let z1 = bound(road.a[1].max(road.b[1]) + margin);
    (z0..=z1)
        .flat_map(move |z| (x0..=x1).map(move |x| z * size + x))
        .filter(move |&site| touches_box(road, site_center(site, size), half))
}
pub(crate) fn street_flooded(
    street: &Street,
    terrain: &crate::terrain::Terrain,
    size: usize,
) -> bool {
    if street.clearance > 0 {
        return false;
    }
    let road = Road {
        a: street.points[0],
        b: street.points[2],
        class: street.class,
    };
    road_cells(road, size, 25 + road.class.width() / 2).any(|id| terrain.flooded.contains(&id))
}

pub(crate) fn legacy_alignment_clear(
    city: &City,
    size: usize,
    id: usize,
    net: &Network,
    master: Option<u64>,
) -> bool {
    let link = &net.links[4 + 2 * id];
    let a = net.nodes[link.from].pos;
    let b = net.nodes[link.to].pos;
    let road = Road {
        a: [a.0, a.1],
        b: [b.0, b.1],
        class: RoadClass::Local,
    };
    if road_cells(road, size, 25).any(|site| {
        city.urban
            .parcels
            .get(&site)
            .is_some_and(|_| city.sites[site].kind >= 0)
            || city
                .urban
                .future
                .iter()
                .any(|p| Some(p.id) != master && p.reserved.contains(&site))
    }) {
        return false;
    }
    !city
        .urban
        .streets
        .iter()
        .filter(|s| {
            city.plans
                .iter()
                .flat_map(|p| &p.projects)
                .any(|p| p.id == s.project && p.status != Status::Cancelled)
        })
        .any(|s| {
            let other = Road {
                a: s.points[0],
                b: s.points[2],
                class: s.class,
            };
            intersection(road, other)
                .is_some_and(|(t, u)| (t > 1e-5 && t < 1. - 1e-5) || (u > 1e-5 && u < 1. - 1e-5))
                || on_segment(other, road.a) && on_segment(other, road.b)
        })
}
type PendingAnchors = BTreeMap<P, BTreeSet<u64>>;
fn old_roads(city: &City, size: usize) -> (Vec<Road>, BTreeSet<P>, PendingAnchors) {
    let net = city.surface_network(size);
    let mut roads = vec![];
    let mut nodes = BTreeSet::new();
    for (id, link) in net.links.iter().enumerate() {
        if id < 4 || link.kind != Kind::Street || !net.nodes[link.from].outgoing.contains(&id) {
            continue;
        }
        let Point(ax, az) = net.nodes[link.from].pos;
        let Point(bx, bz) = net.nodes[link.to].pos;
        let a = [ax, az];
        let b = [bx, bz];
        nodes.insert(a);
        nodes.insert(b);
        if a < b {
            roads.push(Road {
                a,
                b,
                class: RoadClass::Local,
            });
        }
    }
    let mut pending = PendingAnchors::new();
    let grid = Network::new(size);
    for p in city
        .plans
        .iter()
        .flat_map(|p| &p.projects)
        .filter(|p| !matches!(p.status, Status::Complete | Status::Cancelled))
    {
        let mut segments = Vec::new();
        if matches!(p.work, Work::Access | Work::Transport) {
            for &id in &p.roads {
                let edge = &grid.links[4 + 2 * id];
                let a = grid.nodes[edge.from].pos;
                let b = grid.nodes[edge.to].pos;
                segments.push(Road {
                    a: [a.0, a.1],
                    b: [b.0, b.1],
                    class: RoadClass::Local,
                });
            }
        }
        if p.work == Work::UrbanAccess {
            for street in city.urban.streets.iter().filter(|s| s.project == p.id) {
                segments.push(Road {
                    a: street.points[0],
                    b: street.points[2],
                    class: street.class,
                });
            }
        }
        for segment in segments {
            for point in [segment.a, segment.b] {
                nodes.insert(point);
                pending.entry(point).or_default().insert(p.id);
            }
            roads.push(segment);
        }
    }
    (roads, nodes, pending)
}
fn safe(road: Road, city: &City, size: usize, old: &[Road], master: Option<u64>) -> bool {
    if road.length() < 3. {
        return false;
    }
    let half = 19 + road.class.width() / 2;
    // Existing occupied or reserved pads are never cleared by routine growth.
    if road_cells(road, size, half).any(|site| {
        let shared_entrance = city
            .urban
            .districts
            .iter()
            .any(|d| d.reserved.contains(&site))
            && old.iter().any(|r| {
                [road.a, road.b]
                    .into_iter()
                    .any(|p| (p == r.a || p == r.b) && distance(site_center(site, size), p) <= 55.)
            });
        city.sites[site].kind >= 0
            || city.sites[site].locked
            || city.reserved_for(site, master) && !shared_entrance
    }) {
        return false;
    }
    if let Some(terrain) = &city.terrain {
        let bridge = road.class == RoadClass::Bridge
            && terrain.roads.iter().any(|profile| {
                let [a, _, b] = profile.points.map(|p| p.map(|v| v.round() as i32));
                profile.bridge
                    && profile.allowed
                    && (a == road.a && b == road.b || a == road.b && b == road.a)
            });
        if road.class == RoadClass::Bridge && !bridge {
            return false;
        }
        if !bridge {
            let approach: Vec<_> = terrain
                .roads
                .iter()
                .filter(|p| p.bridge && p.allowed)
                .flat_map(|p| [p.points[0], p.points[2]])
                .map(|p| p.map(|v| v.round() as i32))
                .filter(|p| *p == road.a || *p == road.b)
                .collect();
            if road_cells(road, size, 25 + road.class.width() / 2).any(|site| {
                let cell = &terrain.cells[site];
                let bridge_approach = cell.water
                    && approach
                        .iter()
                        .any(|&p| distance(site_center(site, size), p) <= 55.);
                terrain.flooded.contains(&site)
                    || ((cell.water || cell.protected) && !bridge_approach)
            }) {
                return false;
            }
        }
    }
    for r in old {
        if let Some((t, u)) = intersection(road, *r) {
            if t > 1e-5 && t < 1. - 1e-5 || u > 1e-5 && u < 1. - 1e-5 {
                return false;
            }
        } else if on_segment(*r, road.a) && on_segment(*r, road.b) {
            return false;
        }
    }
    true
}
fn components(roads: &[Road]) -> Vec<BTreeSet<P>> {
    let mut adjacency = BTreeMap::<P, Vec<P>>::new();
    for r in roads {
        adjacency.entry(r.a).or_default().push(r.b);
        adjacency.entry(r.b).or_default().push(r.a);
    }
    let mut unseen: BTreeSet<_> = adjacency.keys().copied().collect();
    let mut result = vec![];
    while let Some(start) = unseen.pop_first() {
        let mut component = BTreeSet::from([start]);
        let mut queue = VecDeque::from([start]);
        while let Some(n) = queue.pop_front() {
            for &other in &adjacency[&n] {
                if unseen.remove(&other) {
                    component.insert(other);
                    queue.push_back(other);
                }
            }
        }
        result.push(component);
    }
    result.sort_by_key(|c| std::cmp::Reverse(c.len()));
    result
}
fn connect(
    roads: &mut Vec<Road>,
    city: &City,
    size: usize,
    old: &[Road],
    anchors: &BTreeSet<P>,
    area: &Area,
    master: Option<u64>,
) -> Result<(), String> {
    for _ in 0..24 {
        let groups = components(roads);
        if groups.is_empty() {
            return Err("The selection has no legal street geometry".into());
        }
        if groups.len() == 1 {
            break;
        }
        let mut possible = Vec::new();
        for &a in &groups[0] {
            for &b in groups.iter().skip(1).flatten() {
                possible.push((distance(a, b), a, b));
            }
        }
        possible.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)).then(a.2.cmp(&b.2)));
        let connection = possible
            .into_iter()
            .find_map(|(_, a, b)| {
                let r = Road {
                    a,
                    b,
                    class: RoadClass::Collector,
                };
                (clip(r, area).iter().map(|r| r.length()).sum::<f64>() + 2. >= r.length()
                    && safe(r, city, size, old, master))
                .then_some(r)
            })
            .ok_or("The terrain or existing development separates proposed districts")?;
        roads.push(connection);
        *roads = split_roads(std::mem::take(roads));
    }
    let groups = components(roads);
    if groups.len() != 1 {
        return Err("The road proposal has disconnected districts".into());
    }
    if !anchors.is_empty() {
        let mut connections: BTreeSet<_> = groups[0].intersection(anchors).copied().collect();
        if connections.is_empty() {
            let mut possible = Vec::new();
            for &a in &groups[0] {
                for &b in anchors {
                    possible.push((distance(a, b), a, b));
                }
            }
            possible.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)).then(a.2.cmp(&b.2)));
            let connector = possible.into_iter().find_map(|(_,a,b)| {
                let road = Road { a,b,class:RoadClass::Arterial };
                safe(road,city,size,old,master).then_some(road)
            }).ok_or("No legal road connection to the existing city. Reposition the district boundary or choose another entrance.")?;
            connections.insert(connector.b);
            roads.push(connector);
            *roads = split_roads(std::mem::take(roads));
        }
        // Large districts benefit from a second independent entrance when
        // an adjacent street can be reached without cutting through protected land.
        if roads.len() >= 20 && connections.len() == 1 {
            let first = *connections.first().unwrap();
            let mut possible = Vec::new();
            for &a in &groups[0] {
                if distance(a, first) < 100. {
                    continue;
                }
                for &b in anchors {
                    let length = distance(a, b);
                    if (3. ..=150.).contains(&length) && distance(b, first) >= 100. {
                        possible.push((length, a, b));
                    }
                }
            }
            possible.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)).then(a.2.cmp(&b.2)));
            if let Some(connector) = possible.into_iter().find_map(|(_, a, b)| {
                let road = Road {
                    a,
                    b,
                    class: RoadClass::Collector,
                };
                safe(road, city, size, old, master).then_some(road)
            }) {
                roads.push(connector);
                *roads = split_roads(std::mem::take(roads));
            }
        }
    }
    Ok(())
}
fn geometry(
    city: &City,
    directive: &Directive,
    settings: Settings,
    seed: u32,
    size: usize,
) -> Result<Blueprint, String> {
    let (old, anchors, pending) = old_roads(city, size);
    let mut sketch = Sketch::new(&directive.area, settings.rotation);
    if settings.expansion == crate::urban_expansion::Mode::Ring
        || (settings.expansion == crate::urban_expansion::Mode::Continuation
            && settings.inner.is_some())
    {
        if let Some(anchor) = settings.anchor {
            sketch.anchor(anchor);
        }
        crate::urban_patterns::outer_ring(&mut sketch, settings);
    } else if crate::urban_terrain::is_terrain_style(settings.style) {
        crate::urban_terrain::sketch(&mut sketch, city, &directive.area, settings, seed, size)?;
    } else {
        crate::urban_patterns::sketch(&mut sketch, settings, seed)?;
    }
    let spaces = sketch.reserved;
    let raw = sketch
        .roads
        .into_iter()
        .flat_map(|r| clip(r, &directive.area))
        .filter(|&r| safe(r, city, size, &old, settings.master))
        .collect();
    let mut roads = split_roads(raw);
    if roads.len() > 1600 {
        return Err("Select a smaller district or increase its block spacing".into());
    }
    connect(
        &mut roads,
        city,
        size,
        &old,
        &anchors,
        &directive.area,
        settings.master,
    )?;
    let mut reserved: BTreeSet<_> = roads
        .iter()
        .flat_map(|&r| road_cells(r, size, 19 + r.class.width() / 2))
        .collect();
    for site in directive.area.lots(size)? {
        let p = site_center(site, size);
        if city.sites[site].kind < 0
            && !city.sites[site].locked
            && spaces.iter().any(|polygon| inside_polygon(p, polygon))
        {
            reserved.insert(site);
        }
    }
    let mut access = Vec::<(usize, P)>::new();
    let mut points = vec![vec![]; roads.len()];
    for site in directive.area.lots(size)? {
        if reserved.contains(&site)
            || city.sites[site].kind >= 0
            || city.sites[site].locked
            || city.reserved_for(site, settings.master)
            || city.urban.parcels.contains_key(&site)
            || city.terrain.as_ref().is_some_and(|t| !t.buildable(site))
            || !directive.zone.is_empty() && !directive.zone.contains(&site)
        {
            continue;
        }
        let center = site_center(site, size);
        if let Some((index, p, distance)) = roads
            .iter()
            .enumerate()
            .filter(|(_, r)| r.class != RoadClass::Bridge)
            .map(|(i, &r)| {
                let p = projection(r, center);
                (i, p, distance(center, p))
            })
            .min_by(|a, b| a.2.total_cmp(&b.2).then(a.0.cmp(&b.0)))
        {
            if distance <= 85. {
                let r = roads[index];
                let p = if distance_to_endpoint(p, r.a) < 10. {
                    r.a
                } else if distance_to_endpoint(p, r.b) < 10. {
                    r.b
                } else {
                    p
                };
                points[index].push(p);
                access.push((site, p));
            }
        }
    }
    // Split frontage at actual parcel entrance points before allocating stable
    // junction IDs. Adjacent parcels can share the same street entrance.
    let mut final_roads = vec![];
    for (r, mut p) in roads.into_iter().zip(points) {
        p.push(r.a);
        p.push(r.b);
        p.sort_by(|&a, &b| parameter(r, a).total_cmp(&parameter(r, b)));
        p.dedup();
        for pair in p.windows(2) {
            if pair[0] != pair[1] {
                final_roads.push(Road {
                    a: pair[0],
                    b: pair[1],
                    class: r.class,
                });
            }
        }
    }
    let final_roads = split_roads(final_roads);
    reserved.extend(
        final_roads
            .iter()
            .flat_map(|&r| road_cells(r, size, 19 + r.class.width() / 2)),
    );
    let base = Network::new(size);
    let mut node_ids: BTreeMap<P, usize> = base
        .nodes
        .iter()
        .enumerate()
        .map(|(id, n)| ([n.pos.0, n.pos.1], id))
        .collect();
    node_ids.extend(
        city.urban
            .nodes
            .iter()
            .enumerate()
            .map(|(i, &p)| (p, base.nodes.len() + i)),
    );
    let mut nodes = vec![];
    let mut streets = vec![];
    let mut street_by_node = BTreeMap::new();
    for &r in &final_roads {
        let endpoints = [r.a, r.b].map(|p| {
            *node_ids.entry(p).or_insert_with(|| {
                let id = base.nodes.len() + city.urban.nodes.len() + nodes.len();
                nodes.push(p);
                id
            })
        });
        let id = crate::plan::segments(size) + city.urban.streets.len() + streets.len();
        streets.push(Street {
            id,
            endpoints,
            points: [r.a, point(r, 0.5), r.b],
            class: r.class,
            clearance: if r.class == RoadClass::Bridge { 12 } else { 0 },
            project: city.next,
            commissioned: false,
        });
        for end in endpoints {
            street_by_node.entry(end).or_insert(id);
        }
    }
    if base.nodes.len() + city.urban.nodes.len() + nodes.len() >= u16::MAX as usize {
        return Err("The district exceeds the maximum junction count".into());
    }
    let parcels = access
        .into_iter()
        .filter_map(|(site, p)| {
            let entrance = *node_ids.get(&p)?;
            let frontage = *street_by_node.get(&entrance)?;
            if reserved.contains(&site) {
                return None;
            }
            let center = site_center(site, size);
            let street = streets.iter().find(|s| s.id == frontage)?;
            let [a, _, b] = street.points;
            let yaw = (f64::from(b[1] - a[1])
                .atan2(f64::from(b[0] - a[0]))
                .to_degrees()
                .round() as i32)
                .rem_euclid(360) as u16;
            let polygon = parcel_polygon(center, &final_roads);
            if polygon.len() < 3 {
                return None;
            }
            Some(Parcel {
                site,
                frontage,
                entrance,
                polygon,
                yaw,
            })
        })
        .collect();
    let dependencies = streets
        .iter()
        .flat_map(|s| [s.points[0], s.points[2]])
        .filter_map(|p| pending.get(&p))
        .flatten()
        .copied()
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    let blocks = blocks(&streets, city.next);
    Ok(Blueprint {
        nodes,
        streets,
        parcels,
        reserved: reserved.into_iter().collect(),
        dependencies,
        blocks,
    })
}
fn inside_polygon(point: P, polygon: &[P]) -> bool {
    let mut inside = false;
    let mut previous = polygon[polygon.len() - 1];
    for &p in polygon {
        if (p[1] > point[1]) != (previous[1] > point[1])
            && f64::from(point[0])
                < f64::from(previous[0] - p[0]) * f64::from(point[1] - p[1])
                    / f64::from(previous[1] - p[1])
                    + f64::from(p[0])
        {
            inside = !inside;
        }
        previous = p;
    }
    inside
}
fn distance_to_endpoint(a: P, b: P) -> f64 {
    distance(a, b)
}

#[expect(
    clippy::too_many_arguments,
    reason = "construct the existing explicit project record"
)]
fn project(
    id: u64,
    work: Work,
    site: Option<usize>,
    kind: Option<i8>,
    levels: u8,
    capacity: u32,
    cost: u64,
    duration: u32,
    dependencies: Vec<u64>,
) -> Project {
    Project {
        id,
        work,
        site,
        roads: vec![],
        road_mode: 0,
        kind,
        levels,
        capacity,
        cost,
        duration,
        dependencies,
        status: Status::Queued,
        start: None,
        finish: None,
        reason: None,
        material_delivered: 0,
        material_paid: 0,
        private_payer: None,
        power_capacity: if work == Work::Utilities { capacity } else { 0 },
        water_capacity: if work == Work::Utilities {
            capacity.div_ceil(2)
        } else {
            0
        },
        bus_stops: None,
        bus_capacity: 24,
        corridor: None,
    }
}
fn assess(
    city: &City,
    mut directive: Directive,
    blueprint: &Blueprint,
    tick: u32,
    style: crate::urban_layout::Style,
) -> Proposal {
    let mut blockers = vec![];
    let mut projects = vec![];
    let mut next = city.next;
    let road_length: u64 = blueprint.streets.iter().map(Street::length).sum();
    let road_cost = blueprint
        .streets
        .iter()
        .map(|s| s.length() * s.class.cost())
        .sum::<u64>();
    let access = next;
    next += 1;
    let transport = directive.family == Family::Transport;
    projects.push(project(
        access,
        Work::UrbanAccess,
        None,
        None,
        1,
        if transport {
            blueprint.streets.len() as u32
        } else {
            0
        },
        road_cost,
        (road_length as u32 * 6).max(7200),
        blueprint.dependencies.clone(),
    ));
    let mut parcels: Vec<_> = blueprint.parcels.iter().map(|p| p.site).collect();
    directive.zone = parcels.clone();
    directive.roads.clear();
    let reserve = if directive.reserve_service && !transport {
        parcels.pop()
    } else {
        None
    };
    let mut capacity = 0;
    if !transport {
        let source = parcels.pop();
        let utility = next;
        next += 1;
        let demand = (directive.target.saturating_add(directive.starter_jobs) * 4 + 100).max(400);
        if source.is_none() {
            blockers.push("No accessible parcel for the district utility connection".into());
        }
        projects.push(project(
            utility,
            Work::Utilities,
            source,
            source.map(|_| 6),
            1,
            demand,
            12_000 + road_length * 3 + u64::from(demand.saturating_sub(400)) * 20,
            3600,
            vec![access],
        ));
        let (work, kind, price) = match directive.family {
            Family::Residential => (Work::Housing, 0, 2200),
            Family::Employment => (Work::Employment, 1, 2500),
            Family::Industry => (Work::Workshop, 3, 4200),
            Family::Spaceport => (Work::Spaceport, 8, 40000),
            Family::Research => (Work::Research, 23, 30000),
            Family::LifeSupport => (Work::LifeSupport, 2, 12000),
            _ => (Work::Housing, 0, 2200),
        };
        let site = Site {
            kind,
            levels: directive.levels,
            locked: false,
            building: None,
            owner: None,
            condition: 100,
            service_jobs: 0,
        };
        let per = site.housing() + site.jobs();
        let mut available = parcels.into_iter();
        while capacity < directive.target {
            let Some(site) = available.next() else {
                break;
            };
            projects.push(project(
                next,
                work,
                Some(site),
                Some(kind),
                directive.levels,
                per,
                u64::from(directive.levels) * price,
                3600 * u32::from(directive.levels),
                vec![access, utility],
            ));
            next += 1;
            capacity += per;
        }
        if capacity < directive.target {
            blockers.push(format!(
                "Only {capacity} of {} development capacity fits the connected parcels",
                directive.target
            ));
        }
        if directive.family == Family::Residential && directive.starter_jobs > 0 {
            let mut jobs = 0;
            let per = 8 * u32::from(directive.levels);
            while jobs < directive.starter_jobs {
                let Some(site) = available.next() else {
                    break;
                };
                projects.push(project(
                    next,
                    Work::Employment,
                    Some(site),
                    Some(1),
                    directive.levels,
                    per,
                    u64::from(directive.levels) * 2500,
                    3600 * u32::from(directive.levels),
                    vec![access, utility],
                ));
                next += 1;
                jobs += per;
            }
            if jobs < directive.starter_jobs {
                blockers.push(format!(
                    "Only {jobs} of {} starter jobs fit",
                    directive.starter_jobs
                ));
            }
            capacity += jobs;
        }
    } else {
        capacity = blueprint.streets.len() as u32;
    }
    if style == crate::urban_layout::Style::HillsideTerraces {
        if let Some(terrain) = &city.terrain {
            let mut grades = vec![];
            for p in &mut projects {
                if let Some(site) = p.site {
                    let elevation = terrain.cells[site].elevation;
                    let level = (elevation.div_ceil(2) * 2).clamp(1, 9);
                    let delta = elevation.abs_diff(level);
                    if delta > 0 {
                        let id = next;
                        next += 1;
                        p.dependencies.push(id);
                        grades.push(project(
                            id,
                            Work::Grade,
                            Some(site),
                            None,
                            1,
                            u32::from(level),
                            u64::from(delta) * 2500,
                            1800,
                            vec![access],
                        ));
                    }
                }
            }
            projects.extend(grades);
        }
    }
    let cost = projects.iter().map(|p| p.cost).sum();
    if cost > directive.budget {
        blockers.push("Estimated cost exceeds directive budget ceiling".into());
    }
    if cost > city.treasury.saturating_sub(city.committed) {
        blockers.push("Insufficient uncommitted treasury".into());
    }
    if cost > city.strategy.allocation_remaining(directive.family) {
        blockers.push("Citywide allocation for this investment category is exhausted".into());
    }
    Proposal {
        revision: city.revision,
        tick,
        directive,
        projects,
        cost,
        capacity,
        reserve,
        blockers,
        notes: vec![format!(
            "{} new street alignments · {road_length} world units · {} accessible building parcels",
            blueprint.streets.len(),
            blueprint.parcels.len()
        )],
    }
}
pub fn generate(
    city: &City,
    directive: Directive,
    settings: Settings,
    size: usize,
    tick: u32,
) -> Result<Vec<Candidate>, String> {
    if !city.founded
        || !city.greenfield
        || directive.direct_placement()
        || !directive.roads.is_empty()
        || !matches!(
            directive.family,
            Family::Residential
                | Family::Employment
                | Family::Industry
                | Family::Transport
                | Family::Research
                | Family::Spaceport
                | Family::LifeSupport
        )
        || directive.road_mode != 0
    {
        return Err("Select a founded expansion area and a two-way development plan".into());
    }
    if !(1..=4).contains(&settings.block_size)
        || settings.rotation >= 360
        || !(1..=3).contains(&settings.variants)
        || !(1..=100000).contains(&directive.target)
        || directive.starter_jobs > 100000
        || !(1..=city.strategy.max_levels()).contains(&directive.levels)
        || !(1..=5).contains(&directive.priority)
        || directive.budget == 0
    {
        return Err("Invalid urban layout request".into());
    }
    if matches!(directive.family, Family::Research | Family::Spaceport)
        && city.strategy.stage == crate::strategy::Stage::Settlement
    {
        return Err(
            "Reach Town progression before planning advanced research or a launch pad".into(),
        );
    }
    directive.area.lots(size)?;
    if settings.master.is_some_and(|id| {
        !city
            .urban
            .future
            .iter()
            .any(|p| p.id == id && p.area.id == directive.area.id)
    }) {
        return Err("Select the saved future planning area".into());
    }
    if matches!(
        settings.expansion,
        crate::urban_expansion::Mode::Infill
            | crate::urban_expansion::Mode::Redevelopment
            | crate::urban_expansion::Mode::Demolition
    ) {
        return Ok(vec![existing_candidate(
            city, directive, settings, size, tick,
        )?]);
    }
    let mut candidates = vec![];
    let mut found = BTreeSet::new();
    let mut failure = None;
    for i in 0..settings.variants * 3 {
        let seed = if i == 0 {
            settings
                .selected_seed
                .unwrap_or_else(|| variant_seed(settings.seed, i))
        } else {
            variant_seed(settings.seed, i)
        };
        match geometry(city, &directive, settings, seed, size) {
            Ok(blueprint) => {
                let signature = blueprint
                    .streets
                    .iter()
                    .map(|s| s.points)
                    .collect::<Vec<_>>();
                if !found.insert(signature) {
                    continue;
                }
                let proposal = assess(city, directive.clone(), &blueprint, tick, settings.style);
                candidates.push(Candidate {
                    seed,
                    style: settings.style,
                    roads: vec![],
                    new_roads: blueprint.streets.len(),
                    proposal,
                    geometry: Some(blueprint),
                });
                if candidates.len() == settings.variants {
                    break;
                }
            }
            Err(e) => failure = Some(e),
        }
    }
    if candidates.is_empty() {
        return Err(failure.unwrap_or_else(|| "No viable urban geometry".into()));
    }
    candidates.sort_by_key(|c| (!c.proposal.blockers.is_empty(), c.proposal.cost, c.seed));
    Ok(candidates)
}
pub fn approve(
    city: &mut City,
    request: Directive,
    settings: Settings,
    candidate: Candidate,
    size: usize,
    tick: u32,
    baseline: Metrics,
) -> Result<(), String> {
    if candidate.proposal.revision != city.revision {
        return Err("City changed since assessment. Generate an updated proposal".into());
    }
    let updated = generate(city, request, settings, size, candidate.proposal.tick)?
        .into_iter()
        .find(|c| c == &candidate)
        .ok_or("Layout changed since assessment")?;
    if !updated.proposal.blockers.is_empty() {
        return Err("Resolve layout blockers before approval".into());
    }
    if matches!(
        settings.expansion,
        crate::urban_expansion::Mode::Infill
            | crate::urban_expansion::Mode::Redevelopment
            | crate::urban_expansion::Mode::Demolition
    ) {
        city.commit_verified(updated.proposal, tick, baseline);
        if let Some(id) = settings.master {
            city.urban.future.retain(|p| p.id != id);
            city.urban.revision += 1;
        }
        return Ok(());
    }
    let blueprint = updated
        .geometry
        .ok_or("No geometry in the selected layout")?;
    let area = updated.proposal.directive.area.clone();
    let access = updated.proposal.projects[0].id;
    let utility = updated
        .proposal
        .projects
        .iter()
        .find(|p| p.work == Work::Utilities)
        .map(|p| p.id);
    let ids: Vec<_> = blueprint.streets.iter().map(|s| s.id).collect();
    let plan = city.commit_verified(updated.proposal, tick, baseline);
    city.urban
        .register_legacy(city.terrain.as_ref().map_or(0, |t| t.corridors.len()));
    city.urban.blocks.extend(blueprint.blocks);
    city.urban.nodes.extend(blueprint.nodes);
    city.urban.streets.extend(blueprint.streets);
    let parcel_ids = blueprint.parcels.iter().map(|p| p.site).collect();
    for parcel in blueprint.parcels {
        city.urban.parcels.insert(parcel.site, parcel);
    }
    city.urban.districts.push(District {
        plan,
        area,
        style: settings.style,
        seed: updated.seed,
        block_size: settings.block_size,
        rotation: settings.rotation,
        reserved: blueprint.reserved,
        parcels: parcel_ids,
    });
    city.urban.access_work.insert(access, ids.clone());
    if let Some(utility) = utility {
        city.urban.utility_work.insert(utility, ids);
    }
    if let Some(id) = settings.master {
        city.urban.future.retain(|p| p.id != id);
    }
    city.urban.revision += 1;
    Ok(())
}

/// Develop already accessible pads, or renovate occupied same-use buildings
/// in place. The existing footprint, residents and building IDs are retained.
fn existing_candidate(
    city: &City,
    mut directive: Directive,
    settings: Settings,
    size: usize,
    tick: u32,
) -> Result<Candidate, String> {
    use crate::urban_expansion::Mode;
    if settings.expansion == Mode::Demolition {
        return demolition_candidate(city, directive, settings, size, tick);
    }
    let redevelopment = settings.expansion == Mode::Redevelopment;
    if redevelopment && directive.family == Family::Transport {
        return road_upgrade_candidate(city, directive, settings, size, tick);
    }
    if !matches!(
        directive.family,
        Family::Residential | Family::Employment | Family::Industry
    ) {
        return Err("Choose the residential, commercial or industrial capacity to develop".into());
    }
    let (work, kind, price) = match directive.family {
        Family::Residential => (Work::Housing, 0, 2200),
        Family::Employment => (Work::Employment, 1, 2500),
        _ => (Work::Workshop, 3, 4200),
    };
    let network = city.surface_network(size);
    let mut sites = city.sites.clone();
    let mut projects = vec![];
    let mut capacity = 0;
    let mut blockers = vec![];
    let mut allocated = vec![];
    for site in directive.area.lots(size)? {
        let old = &city.sites[site];
        if old.locked
            || city.terrain.as_ref().is_some_and(|t| !t.buildable(site))
            || !directive.zone.is_empty() && !directive.zone.contains(&site)
        {
            continue;
        }
        let pending = city.plans.iter().flat_map(|p| &p.projects).any(|p| {
            p.site == Some(site) && !matches!(p.status, Status::Complete | Status::Cancelled)
        });
        if pending {
            continue;
        }
        if redevelopment {
            if old.kind != kind || old.levels >= directive.levels {
                continue;
            }
        } else if old.kind >= 0 || city.reserved_for(site, settings.master) {
            continue;
        }
        let node = city.site_node(site, size);
        if network
            .nodes
            .get(node)
            .is_none_or(|n| n.outgoing.is_empty() || n.incoming.is_empty())
        {
            continue;
        }
        if let Some(parcel) = city.urban.parcels.get(&site) {
            if city
                .urban
                .road(parcel.frontage, size)
                .is_none_or(|s| !s.commissioned)
            {
                continue;
            }
        }
        let before = old.housing() + old.jobs();
        sites[site].kind = kind;
        sites[site].levels = directive.levels;
        let added = (sites[site].housing() + sites[site].jobs()).saturating_sub(before);
        if added == 0 {
            continue;
        }
        let levels = if redevelopment {
            directive.levels - old.levels
        } else {
            directive.levels
        };
        projects.push(project(
            city.next + projects.len() as u64,
            work,
            Some(site),
            Some(kind),
            directive.levels,
            added,
            u64::from(levels) * price,
            3600 * u32::from(levels),
            vec![],
        ));
        allocated.push(site);
        capacity += added;
        if capacity >= directive.target {
            break;
        }
    }
    if capacity < directive.target {
        blockers.push(format!(
            "Only {capacity} of {} requested capacity fits existing accessible sites",
            directive.target
        ));
    }
    let mut utilities = city.utilities.clone();
    utilities.solve_topology(&city.utility_topology(size), &sites, false);
    if allocated
        .iter()
        .any(|&site| !utilities.coverage[site].supplied())
    {
        blockers.push("Reinforce power and water before approving this development".into());
    }
    let cost = projects.iter().map(|p| p.cost).sum();
    if cost > directive.budget || cost > city.treasury.saturating_sub(city.committed) {
        blockers.push("Estimated cost exceeds available project funds".into());
    }
    if cost > city.strategy.allocation_remaining(directive.family) {
        blockers.push("Citywide allocation for this investment category is exhausted".into());
    }
    directive.zone = allocated.clone();
    directive.roads.clear();
    directive.reserve_service = false;
    let proposal = Proposal {
        revision: city.revision,
        tick,
        directive,
        projects,
        cost,
        capacity,
        reserve: None,
        blockers,
        notes: vec![if redevelopment {
            "Renovate matching occupied buildings in their existing footprint".into()
        } else {
            "Infill uses the existing commissioned streets and utility connections".into()
        }],
    };
    Ok(Candidate {
        seed: settings.seed,
        style: settings.style,
        roads: vec![],
        new_roads: 0,
        proposal,
        geometry: Some(Blueprint {
            nodes: vec![],
            streets: vec![],
            parcels: allocated
                .into_iter()
                .filter_map(|id| city.urban.parcels.get(&id).cloned())
                .collect(),
            reserved: vec![],
            dependencies: vec![],
            blocks: vec![],
        }),
    })
}

/// Clear only vacant residential buildings. Residents cannot be displaced by
/// ordinary planning; the approved project reserves the house against migration.
fn demolition_candidate(
    city: &City,
    mut directive: Directive,
    settings: Settings,
    size: usize,
    tick: u32,
) -> Result<Candidate, String> {
    if directive.family != Family::Residential {
        return Err("Choose vacant housing for demolition".into());
    }
    let mut projects = vec![];
    let mut parcels = vec![];
    let occupied: BTreeSet<_> = city
        .households
        .iter()
        .filter(|h| h.active)
        .map(|h| h.home)
        .collect();
    for site in directive.area.lots(size)? {
        let old = &city.sites[site];
        if old.kind != 0
            || old.locked
            || old.building.is_none()
            || occupied.contains(&site)
            || (!directive.zone.is_empty() && !directive.zone.contains(&site))
            || city.plans.iter().flat_map(|p| &p.projects).any(|p| {
                p.site == Some(site) && !matches!(p.status, Status::Complete | Status::Cancelled)
            })
        {
            continue;
        }
        projects.push(project(
            city.next + projects.len() as u64,
            Work::Demolition,
            Some(site),
            None,
            1,
            1,
            u64::from(old.levels) * 700,
            1800,
            vec![],
        ));
        if let Some(parcel) = city.urban.parcels.get(&site) {
            parcels.push(parcel.clone());
        }
        if projects.len() >= directive.target as usize {
            break;
        }
    }
    let mut blockers = vec![];
    if projects.len() < directive.target as usize {
        blockers.push(format!(
            "Only {} unoccupied housing plots can be cleared",
            projects.len()
        ));
    }
    let cost = projects.iter().map(|p| p.cost).sum();
    if cost > directive.budget
        || cost > city.treasury.saturating_sub(city.committed)
        || cost > city.strategy.allocation_remaining(directive.family)
    {
        blockers.push("Estimated cost exceeds available project funds".into());
    }
    directive.zone = projects.iter().filter_map(|p| p.site).collect();
    directive.private_growth = false;
    directive.roads.clear();
    let capacity = projects.len() as u32;
    Ok(Candidate {seed:settings.seed,style:settings.style,roads:vec![],new_roads:0,proposal:Proposal{revision:city.revision,tick,directive,projects,cost,capacity,reserve:None,blockers,notes:vec!["Clear vacant housing for later infill. Occupied households and existing streets are protected.".into()]},geometry:Some(Blueprint{nodes:vec![],streets:vec![],parcels,reserved:vec![],dependencies:vec![],blocks:vec![]})})
}

/// Deliberately widen commissioned streets where the additional right-of-way
/// does not intersect protected land, parcel boundaries or pending projects.
fn road_upgrade_candidate(
    city: &City,
    mut directive: Directive,
    settings: Settings,
    size: usize,
    tick: u32,
) -> Result<Candidate, String> {
    let mut streets = vec![];
    let mut projects = vec![];
    for street in &city.urban.streets {
        let [x, z] = street.points[1];
        if !street.commissioned
            || street.clearance > 0
            || street.class == RoadClass::Arterial
            || city.urban.closed.contains(&street.id)
            || !directive.area.contains(x as f64, z as f64)
        {
            continue;
        }
        if city.plans.iter().flat_map(|p| &p.projects).any(|p| {
            p.work == Work::UrbanUpgrade
                && !matches!(p.status, Status::Complete | Status::Cancelled)
                && p.roads.contains(&street.id)
        }) {
            continue;
        }
        let widened = Road {
            a: street.points[0],
            b: street.points[2],
            class: RoadClass::Arterial,
        };
        if road_cells(widened, size, 19 + RoadClass::Arterial.width() / 2).any(|site| {
            city.sites[site].kind >= 0
                || city.sites[site].locked
                || city.urban.parcels.contains_key(&site)
                || city.urban.future.iter().any(|p| p.reserved.contains(&site))
                || city.terrain.as_ref().is_some_and(|t| !t.buildable(site))
        }) {
            continue;
        }
        let mut p = project(
            city.next + projects.len() as u64,
            Work::UrbanUpgrade,
            None,
            None,
            1,
            1,
            street.length() * 12,
            3600,
            vec![],
        );
        p.roads.push(street.id);
        projects.push(p);
        let mut preview = street.clone();
        preview.class = RoadClass::Arterial;
        preview.commissioned = false;
        streets.push(preview);
        if projects.len() >= directive.target as usize {
            break;
        }
    }
    let mut blockers = Vec::new();
    if projects.len() < directive.target as usize {
        blockers.push(format!(
            "Only {} commissioned streets can be widened within the selected right-of-way",
            projects.len()
        ));
    }
    let cost = projects.iter().map(|p| p.cost).sum();
    if cost > directive.budget || cost > city.treasury.saturating_sub(city.committed) {
        blockers.push("Estimated cost exceeds available project funds".into());
    }
    if cost > city.strategy.allocation_remaining(directive.family) {
        blockers.push("Citywide allocation for this investment category is exhausted".into());
    }
    directive.roads.clear();
    directive.zone.clear();
    let capacity = projects.len() as u32;
    Ok(Candidate {
        seed: settings.seed,
        style: settings.style,
        roads: vec![],
        new_roads: 0,
        proposal: Proposal {
            revision: city.revision,
            tick,
            directive,
            projects,
            cost,
            capacity,
            reserve: None,
            blockers,
            notes: vec![
                "Broaden existing streets and increase lane capacity while traffic drains safely"
                    .into(),
            ],
        },
        geometry: Some(Blueprint {
            nodes: vec![],
            streets,
            parcels: vec![],
            reserved: vec![],
            dependencies: vec![],
            blocks: vec![],
        }),
    })
}

/// Clip a parcel's cell to its neighboring street rights-of-way. The site
/// stays in its reserved footprint while the land polygon follows diagonal
/// and curved street boundaries.
fn parcel_polygon(center: P, roads: &[Road]) -> Vec<P> {
    let [x, z] = center;
    let mut polygon = vec![
        [f64::from(x - 25), f64::from(z - 25)],
        [f64::from(x + 25), f64::from(z - 25)],
        [f64::from(x + 25), f64::from(z + 25)],
        [f64::from(x - 25), f64::from(z + 25)],
    ];
    for &road in roads {
        if distance(center, projection(road, center)) > 65.
            || !(-0.16..=1.16).contains(&parameter(road, center))
        {
            continue;
        }
        let v = delta(road.a, road.b);
        let normal = [-v[1] / road.length(), v[0] / road.length()];
        let offset = f64::from(road.class.width()) / 2. + 2.;
        let origin = road.a.map(f64::from);
        let signed = |p: [f64; 2]| normal[0] * (p[0] - origin[0]) + normal[1] * (p[1] - origin[1]);
        let side = signed(center.map(f64::from)).signum();
        let dist = |p: [f64; 2]| side * signed(p) - offset;
        let mut next = vec![];
        for i in 0..polygon.len() {
            let a = polygon[(i + polygon.len() - 1) % polygon.len()];
            let b = polygon[i];
            let da = dist(a);
            let db = dist(b);
            if (da >= 0.) != (db >= 0.) {
                let t = da / (da - db);
                next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
            }
            if db >= 0. {
                next.push(b);
            }
        }
        polygon = next;
        if polygon.is_empty() {
            break;
        }
    }
    let mut output = polygon
        .into_iter()
        .map(|p| p.map(|v| v.round() as i32))
        .collect::<Vec<_>>();
    output.dedup();
    output
}

/// Enumerate faces of the planar street graph. Each clockwise successor
/// traverses the boundary of one actual bounded city block.
fn blocks(streets: &[Street], project: u64) -> Vec<Block> {
    let mut adjacency = BTreeMap::<P, Vec<(P, usize)>>::new();
    for s in streets.iter().filter(|s| s.clearance == 0) {
        let a = s.points[0];
        let b = s.points[2];
        adjacency.entry(a).or_default().push((b, s.id));
        adjacency.entry(b).or_default().push((a, s.id));
    }
    for (&p, row) in &mut adjacency {
        row.sort_by(|a, b| {
            let angle = |q: P| f64::from(q[1] - p[1]).atan2(f64::from(q[0] - p[0]));
            angle(a.0).total_cmp(&angle(b.0))
        });
    }
    let mut seen = BTreeSet::new();
    let mut result = vec![];
    for (&start, neighbors) in &adjacency {
        for &(first, _) in neighbors {
            if seen.contains(&(start, first)) {
                continue;
            }
            let mut polygon = vec![];
            let mut edges = vec![];
            let mut a = start;
            let mut b = first;
            let mut closed = false;
            for _ in 0..streets.len() * 2 + 1 {
                if !seen.insert((a, b)) {
                    closed = a == start && b == first;
                    break;
                }
                polygon.push(a);
                let row = &adjacency[&a];
                if let Some((_, id)) = row.iter().find(|(q, _)| *q == b) {
                    edges.push(*id);
                }
                let row = &adjacency[&b];
                let Some(index) = row.iter().position(|(q, _)| *q == a) else {
                    break;
                };
                let next = row[(index + row.len() - 1) % row.len()].0;
                a = b;
                b = next;
            }
            if closed && polygon.len() >= 3 {
                let area: i64 = (0..polygon.len())
                    .map(|i| {
                        let a = polygon[i];
                        let b = polygon[(i + 1) % polygon.len()];
                        i64::from(a[0]) * i64::from(b[1]) - i64::from(a[1]) * i64::from(b[0])
                    })
                    .sum();
                if area > 800 {
                    edges.sort_unstable();
                    edges.dedup();
                    result.push(Block {
                        polygon,
                        streets: edges,
                        project,
                    });
                }
            }
        }
    }
    result
}

/// Commission capacity on actual generated street conduits using the regular
/// management approval and construction work orders.
pub(crate) fn utility_proposal(city: &City, directive: &Directive, tick: u32) -> Option<Proposal> {
    use crate::utilities::Utility;
    if directive.family != Family::Utility || !directive.roads.is_empty() {
        return None;
    }
    let roads: Vec<_> = city
        .urban
        .streets
        .iter()
        .filter(|s| {
            s.commissioned
                && !city.urban.closed.contains(&s.id)
                && directive
                    .area
                    .contains(s.points[1][0] as f64, s.points[1][1] as f64)
        })
        .map(|s| s.id)
        .collect();
    if roads.is_empty() {
        return None;
    }
    let work = match directive.utility {
        Some(Utility::Power) => Work::Power,
        Some(Utility::Water) => Work::Water,
        None => Work::Utilities,
    };
    let cap = directive.target;
    let cost = 2000 + roads.len() as u64 * 300 + u64::from(cap) * 30;
    let count = roads.len();
    let mut p = project(city.next, work, None, None, 1, cap, cost, 3600, vec![]);
    p.roads = roads;
    p.power_capacity = if matches!(work, Work::Power | Work::Utilities) {
        cap
    } else {
        0
    };
    p.water_capacity = if work == Work::Water {
        cap
    } else if work == Work::Utilities {
        cap.div_ceil(2)
    } else {
        0
    };
    let mut blockers = vec![];
    if cost > directive.budget || cost > city.treasury.saturating_sub(city.committed) {
        blockers.push("Estimated cost exceeds available project funds".into());
    }
    if cost > city.strategy.allocation_remaining(directive.family) {
        blockers.push("Citywide allocation for this investment category is exhausted".into());
    }
    Some(Proposal {
        revision: city.revision,
        tick,
        directive: directive.clone(),
        projects: vec![p],
        cost,
        capacity: cap,
        reserve: None,
        blockers,
        notes: vec![format!("Reinforce {count} actual urban utility conduits")],
    })
}
