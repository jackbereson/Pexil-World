//! The railway clock, queues and passenger positions are shared by all three lines.
const LEG: u32 = 80;
const CAPACITY: usize = 36;
type Point = [f32; 3]; // x, z, foot height
#[derive(Clone, Copy, Debug, serde::Serialize, serde::Deserialize)]
struct Line {
    id: usize,
    first: i32,
    spacing: i32,
    axis: i32,
    level: f32,
    intervals: usize,
}
impl Line {
    fn new(id: usize, size: usize) -> Self {
        let (center, spacing, axis, level) = match id {
            0 => (70, 200, 144, 28.),
            1 => (70, 200, -156, 28.),
            _ => (20, 150, 144, 58.),
        };
        let half = size as i32 * 25;
        let left = (half + center - 105).max(0) / spacing;
        let right = (half - center - 5).max(0) / spacing;
        Self {
            id,
            first: center - left * spacing,
            spacing,
            axis,
            level,
            intervals: (left + right) as usize,
        }
    }
    fn stop(self, s: usize) -> f32 {
        (self.first + self.spacing * s as i32) as f32
    }
    fn nearest(self, a: i32) -> usize {
        ((a - self.first + self.spacing / 2) / self.spacing).clamp(0, self.intervals as i32)
            as usize
    }
    fn point(self, u: f32, v: f32, y: f32) -> Point {
        let lateral = self.axis as f32 + v;
        if self.id == 2 {
            [lateral, u, y]
        } else {
            [u, lateral, y]
        }
    }
    fn hub(self, other: usize) -> usize {
        self.nearest(if self.id != 2 {
            70
        } else if other == 0 {
            170
        } else {
            -130
        })
    }
}
#[derive(Clone, Copy, Debug, serde::Serialize, serde::Deserialize)]
struct Leg {
    line: Line,
    from: usize,
    to: usize,
}
impl Leg {
    fn dir(self) -> i32 {
        if self.to > self.from {
            1
        } else {
            -1
        }
    }
    fn platform(self, s: usize, offset: f32) -> Point {
        self.line.point(
            self.line.stop(s) + offset,
            self.dir() as f32 * 10.,
            self.line.level,
        )
    }
    fn door(self, s: usize, id: usize) -> Point {
        self.line.point(
            self.line.stop(s) + door_offset(id),
            self.dir() as f32 * 5.,
            self.line.level,
        )
    }
}
fn door_offset(id: usize) -> f32 {
    ((id % 3) as f32 - 1.) * 12.
}
fn queue_offset(id: usize) -> f32 {
    door_offset(id) + ((id / 3 % 5) as f32 - 2.) * 2.
}
#[derive(serde::Serialize, serde::Deserialize)]
struct Passenger {
    id: usize,
    leg: Leg,
    next: Vec<Leg>,
    path: Vec<Point>,
    exit: Vec<Point>,
    pos: Point,
    state: Stage,
    started: u32,
    job: bool,
    red: bool,
    rides: u8,
}
#[derive(Clone, Copy, serde::Serialize, serde::Deserialize)]
enum Stage {
    Approach,
    Queue(u32),
    Board(usize),
    Ride(usize),
    Transfer,
    Leave,
}
#[derive(serde::Serialize, serde::Deserialize)]
struct Train {
    line: Line,
    index: usize,
    stop: usize,
    dir: i32,
    phase: u32,
    load: usize,
}
#[derive(serde::Serialize, serde::Deserialize)]
pub struct Railway {
    size: usize,
    lines: [Line; 3],
    trains: Vec<Train>,
    riders: Vec<Passenger>,
    pub people: Vec<[f32; 5]>,
    pub fleet: Vec<[f32; 5]>,
    pub boarded: u64,
    pub alighted: u64,
    pub jobs: u64,
    pub completed: u64,
    pub queued: usize,
    pub onboard: usize,
    pub elapsed: u64,
    pub focus: [f64; 7],
    next_focus: u32,
    pub line: usize,
    pub transfers: u64,
    pub through_jobs: u64,
    pub crossings: Vec<u8>,
    pub waiting_red: usize,
    pub crossed: u64,
}

// Ground-level paths are axis aligned. Hold at the near curb until a protected
// walk phase starts. An admitted walker has twelve steps to clear the street.
fn advance(
    r: &mut Passenger,
    size: usize,
    tick: u32,
    crossings: &mut [u8],
    crossed: &mut u64,
) -> bool {
    r.red = false;
    if let Some(&next) = r.path.last() {
        let p = &mut r.pos;
        let delta = [next[0] - p[0], next[1] - p[1], next[2] - p[2]];
        let distance = delta[0].abs() + delta[1].abs() + delta[2].abs();
        let mut speed = if delta[2] != 0. { 2.4 } else { 1.35 };
        if p[2] < 3. && next[2] < 3. && distance > 0. {
            let axis = usize::from(delta[0] == 0.);
            let dir = delta[axis].signum();
            let street = 44. + 100. * ((p[axis] - 44.) / 100.).round();
            let curb = street - dir * 8.;
            let gap = (curb - p[axis]) * dir;
            if gap >= -0.001 && gap < speed && (next[axis] - street) * dir >= 7.9 {
                if gap > 0.001 {
                    speed = gap;
                } else {
                    let n = size as i32 / 2;
                    let grid = |v: f32| ((v - 44.) / 100.).round() as i32 + n / 2 - 1;
                    let (x, z) = (grid(p[0]), grid(p[1]));
                    if x >= 0 && z >= 0 && x < n && z < n {
                        let j = (z * n + x) as usize;
                        let signal = &mut crossings[j];
                        // Two clearance ticks precede the walk interval. An all-red
                        // reservation lasts to the far curb even if the light changes.
                        if (tick as usize + j * 7).is_multiple_of(40) {
                            *signal = 16;
                        }
                        if *signal != 14 {
                            r.red = true;
                            return false;
                        }
                        *crossed += 1;
                    }
                }
            }
        }
        if distance <= speed {
            *p = next;
            r.path.pop();
        } else {
            for k in 0..3 {
                p[k] += delta[k] * speed / distance;
            }
        }
    }
    r.path.is_empty()
}

impl Railway {
    pub(crate) fn resize_territory(&mut self,map:&crate::territory::ResizeMap){
        let lines=std::array::from_fn(|id|Line::new(id,map.new));
        let remap=|leg:&mut Leg|{let next=lines[leg.line.id];let delta=((leg.line.first-next.first)/leg.line.spacing) as usize;leg.from+=delta;leg.to+=delta;leg.line=next;};
        for rider in &mut self.riders{remap(&mut rider.leg);for leg in &mut rider.next{remap(leg);}}
        for train in &mut self.trains{let next=lines[train.line.id];train.stop+=((train.line.first-next.first)/train.line.spacing) as usize;train.line=next;}
        let mut crossings=vec![0;map.new*map.new/4];
        for (id,&value) in self.crossings.iter().enumerate(){crossings[map.node(id)]=value;}
        self.crossings=crossings;self.size=map.new;self.lines=lines;
    }
    pub fn new(size: usize) -> Self {
        let lines = std::array::from_fn(|i| Line::new(i, size));
        let trains = lines
            .iter()
            .flat_map(|&line| {
                (0..line.intervals).map(move |index| Train {
                    line,
                    index,
                    stop: 0,
                    dir: 1,
                    phase: 0,
                    load: 0,
                })
            })
            .collect();
        Self {
            size,
            lines,
            trains,
            riders: vec![],
            people: vec![],
            fleet: vec![],
            boarded: 0,
            alighted: 0,
            jobs: 0,
            completed: 0,
            queued: 0,
            onboard: 0,
            elapsed: 0,
            focus: [-1.; 7],
            next_focus: 0,
            line: 0,
            transfers: 0,
            through_jobs: 0,
            crossings: vec![0; size * size / 4],
            waiting_red: 0,
            crossed: 0,
        }
    }
    fn door(&self, plot: u16) -> (i32, i32) {
        let origin = 1 - self.size as i32 / 2;
        (
            (plot as i32 % self.size as i32 + origin) * 50,
            (plot as i32 / self.size as i32 + origin) * 50,
        )
    }
    fn station(&self, (x, z): (i32, i32)) -> Option<(Line, usize)> {
        let (line, s, dist) = self
            .lines
            .iter()
            .map(|&line| {
                let (u, v) = if line.id == 2 {
                    (z + 18, x + 18)
                } else {
                    (x + 18, z + 18)
                };
                let stop = line.nearest(u);
                (
                    line,
                    stop,
                    (u - line.stop(stop) as i32).abs() + (v - line.axis).abs(),
                )
            })
            .min_by_key(|a| a.2)?;
        (dist <= 290 && line.intervals > 0).then_some((line, s))
    }
    fn itinerary(&self, start: (i32, i32), end: (i32, i32)) -> Option<Vec<Leg>> {
        let (a, origin) = self.station(start)?;
        let (b, goal) = self.station(end)?;
        let mut legs = Vec::with_capacity(3);
        let mut add = |line: Line, from: usize, to: usize| {
            if from != to {
                legs.push(Leg { line, from, to })
            }
        };
        if a.id == b.id {
            add(a, origin, goal);
        } else {
            add(a, origin, a.hub(b.id));
            if a.id != 2 && b.id != 2 {
                let c = self.lines[2];
                add(c, c.hub(a.id), c.hub(b.id));
            }
            add(b, b.hub(a.id), goal);
        }
        let hops: usize = legs.iter().map(|l| l.from.abs_diff(l.to)).sum();
        (hops > 0 && hops <= 10).then_some(legs)
    }
    fn path((x, z): (i32, i32), leg: Leg, stop: usize, id: usize) -> Vec<Point> {
        let x0 = (x + 18) as f32;
        let z0 = (z + 36) as f32;
        let curb = if x % 100 == 0 { x + 36 } else { x + 2 } as f32;
        let mut route = vec![[x0, z0, 2.4], [curb, z0, 2.4]];
        let lift = leg.platform(stop, 16.);
        if leg.line.id == 2 {
            let lane = if z % 100 == 0 { z + 36 } else { z + 2 } as f32;
            route.extend([[curb, lane, 2.4], [lift[0], lane, 2.4]]);
        } else {
            route.push([curb, lift[1], 2.4]);
        }
        route.extend([
            [lift[0], lift[1], 2.4],
            lift,
            leg.platform(stop, queue_offset(id)),
        ]);
        route.dedup();
        route
    }
    pub fn depart(&mut self, id: usize, start: u16, end: u16, tick: u32, job: bool) -> bool {
        let (a, b) = (self.door(start), self.door(end));
        let Some(mut next) = self.itinerary(a, b) else {
            return false;
        };
        let last = *next.last().unwrap();
        next.reverse();
        let leg = next.pop().unwrap();
        let mut path = Self::path(a, leg, leg.from, id);
        path.reverse();
        let pos = path.pop().unwrap();
        self.riders.push(Passenger {
            id,
            leg,
            next,
            path,
            exit: Self::path(b, last, last.to, id),
            pos,
            state: Stage::Approach,
            started: tick,
            job,
            red: false,
            rides: 0,
        });
        true
    }
    pub fn active(&self) -> usize {
        self.riders.len()
    }
    pub(crate) fn active_rider_ids(&self) -> impl Iterator<Item = usize> + '_ {
        self.riders.iter().map(|rider| rider.id)
    }
    pub fn step(&mut self, tick: u32, view: [f32; 4], arrivals: &mut Vec<usize>) {
        self.people.clear();
        self.fleet.clear();
        self.queued = 0;
        self.onboard = 0;
        self.waiting_red = 0;
        for s in &mut self.crossings {
            *s = s.saturating_sub(1);
        }
        for t in &mut self.trains {
            let time = tick + t.line.id as u32 * 24;
            let n = t.line.intervals;
            let k = ((time / LEG) as usize + 2 * t.index) % (2 * n);
            t.stop = k.min(2 * n - k);
            t.dir = if k < n { 1 } else { -1 };
            t.phase = time % LEG;
        }
        for r in &mut self.riders {
            let current = r.state;
            match current {
                Stage::Ride(i) if self.trains[i].phase == 0 && self.trains[i].stop == r.leg.to => {
                    self.trains[i].load -= 1;
                    self.alighted += 1;
                    let old = r.leg;
                    r.pos = old.door(old.to, r.id);
                    let off = old.platform(old.to, door_offset(r.id));
                    if let Some(new) = r.next.pop() {
                        let a = old.platform(old.to, 16.);
                        let b = new.platform(new.from, 16.);
                        // A skybridge at level 43 links the two platform lifts.
                        let corner = if old.line.id == 2 {
                            [a[0], b[1], 43.]
                        } else {
                            [b[0], a[1], 43.]
                        };
                        r.path = vec![
                            new.platform(new.from, queue_offset(r.id)),
                            b,
                            [b[0], b[1], 43.],
                            corner,
                            [a[0], a[1], 43.],
                            a,
                            off,
                        ];
                        r.leg = new;
                        r.state = Stage::Transfer;
                    } else {
                        r.path = std::mem::take(&mut r.exit);
                        r.path.push(off);
                        r.state = Stage::Leave;
                    }
                }
                Stage::Approach | Stage::Transfer | Stage::Board(_)
                    if advance(r, self.size, tick, &mut self.crossings, &mut self.crossed) =>
                {
                    r.state = match r.state {
                        Stage::Board(i) => Stage::Ride(i),
                        _ => Stage::Queue(tick),
                    };
                }
                _ => (),
            }
        }
        if self.trains.iter().any(|t| t.phase == 16) {
            self.riders.sort_by_key(|r| match r.state {
                Stage::Queue(s) => (s, r.id),
                _ => (u32::MAX, r.id),
            });
            for r in &mut self.riders {
                if !matches!(r.state, Stage::Queue(_)) {
                    continue;
                }
                let l = r.leg;
                if let Some((i, t)) = self.trains.iter_mut().enumerate().find(|(_, t)| {
                    t.phase == 16
                        && t.line.id == l.line.id
                        && t.stop == l.from
                        && t.dir == l.dir()
                        && t.load < CAPACITY
                }) {
                    if r.rides > 0 {
                        self.transfers += 1;
                    }
                    t.load += 1;
                    self.boarded += 1;
                    r.rides += 1;
                    r.path.push(l.door(l.from, r.id));
                    r.path.push(l.platform(l.from, door_offset(r.id)));
                    r.state = Stage::Board(i);
                }
            }
        }
        self.riders.retain_mut(|r| {
            if matches!(r.state, Stage::Leave)
                && advance(r, self.size, tick, &mut self.crossings, &mut self.crossed)
            {
                arrivals.push(r.id);
                self.completed += 1;
                self.jobs += u64::from(r.job);
                if r.job && r.rides > 1 {
                    self.through_jobs += 1;
                }
                if self.focus[0] == r.id as f64 {
                    self.focus[1] = 6.;
                    self.next_focus = tick + 32;
                }
                self.elapsed += u64::from(tick - r.started);
                return false;
            }
            let stage = match r.state {
                Stage::Queue(_) => {
                    self.queued += 1;
                    1
                }
                Stage::Board(_) => 2,
                Stage::Ride(_) => return true,
                Stage::Leave => 3,
                Stage::Transfer => 4,
                _ => 0,
            };
            if r.red {
                self.waiting_red += 1;
            }
            let [x, z, y] = r.pos;
            let a = x - view[0];
            let b = z - view[1];
            if self.people.len() < 512
                && (a - b).abs() < view[2] * 1.42 + 60.
                && (a + b).abs() < view[3] * 2.84 + 200.
            {
                self.people
                    .push([r.id as f32, x, z, y, if r.red { 5. } else { stage as f32 }]);
            }
            true
        });
        for t in &self.trains {
            let progress = (t.phase as f32 - 32.).max(0.) / 48.;
            let eased = progress * progress * (3. - 2. * progress);
            let u = t.line.stop(t.stop) + t.line.spacing as f32 * t.dir as f32 * eased;
            let switch = if t.stop == 0 || t.stop == t.line.intervals {
                ((t.phase as f32 - 6.) / 10.).clamp(0., 1.) * 2. - 1.
            } else {
                1.
            };
            self.onboard += t.load;
            let [x, z, _] = t.line.point(u, 5. * t.dir as f32 * switch, 0.);
            self.fleet.push([
                x,
                z,
                t.dir as f32 * (1 + t.line.id) as f32,
                t.load as f32,
                t.phase as f32,
            ]);
        }
        if tick >= self.next_focus {
            let current = self
                .riders
                .iter()
                .find(|r| r.job && r.id as f64 == self.focus[0]);
            if let Some(r) = current.or_else(|| {
                self.riders
                    .iter()
                    .filter(|r| r.job && matches!(r.state, Stage::Approach))
                    .max_by_key(|r| (!r.next.is_empty(), r.started))
            }) {
                let mut p = r.pos;
                let stage = if r.red {
                    8
                } else {
                    match r.state {
                        Stage::Approach => 0,
                        Stage::Queue(_) => 1,
                        Stage::Board(_) => 2,
                        Stage::Ride(i) => {
                            p = [self.fleet[i][0], self.fleet[i][1], r.leg.line.level + 8.];
                            3
                        }
                        Stage::Leave if p[2] >= r.leg.line.level => 4,
                        Stage::Leave => 5,
                        Stage::Transfer => 7,
                    }
                };
                self.line = r.leg.line.id;
                self.focus = [
                    r.id as f64,
                    stage as f64,
                    p[0] as f64,
                    p[1] as f64,
                    p[2] as f64,
                    r.leg.from as f64,
                    r.leg.to as f64,
                ];
            } else {
                self.focus = [-1.; 7];
            }
        }
    }
}
