use crate::{
    traffic::{Traffic, Trip, HALF_DAY},
    world::Random,
};
const DAY: usize = HALF_DAY * 2;
const TRAVELLING: u16 = u16::MAX;
pub struct Population {
    tick: u32,
    pub rail: crate::rail::Railway,
    plots: Vec<[u16; 2]>,
    home: Vec<u16>,
    work: Vec<u16>,
    at: Vec<u16>,
    phase: Vec<u16>,
    balance: Vec<i32>,
    trips: Vec<Trip>,
    arrivals: Vec<usize>,
    pub traffic: Traffic,
    report: [f64; 44],
}
impl Population {
    pub fn new(count: usize, seed: u32, size: usize, kinds: &[i8]) -> Self {
        assert!(
            count <= 100_000
                && (2..=128).contains(&size)
                && size.is_multiple_of(2)
                && kinds.len() == size * size
        );
        let side = size / 2;
        let (mut housing, mut jobs, mut occupied) = (Vec::new(), Vec::new(), Vec::new());
        for (i, &k) in kinds.iter().enumerate() {
            if k < 0 || k == 11 || k == 18 {
                continue;
            }
            let node = i as u16;
            occupied.push(node);
            match k {
                0 | 5 | 19 | 25 => housing.push(node),
                9 => (),
                _ => jobs.push(node),
            }
        }
        if occupied.is_empty() {
            occupied.push(0)
        }
        let starts = if housing.is_empty() {
            &occupied
        } else {
            &housing
        };
        let ends = if jobs.is_empty() { &occupied } else { &jobs };
        let mut rng = Random(seed);
        let mut job_rng = Random(seed ^ 0xc9e8_4521);
        let mut s = Self {
            tick: 0,
            rail: crate::rail::Railway::new(size),
            plots: vec![[0; 2]; count],
            home: vec![0; count],
            work: vec![0; count],
            at: vec![0; count],
            phase: vec![0; count],
            balance: vec![0; count],
            trips: (0..count).map(|_| Trip::default()).collect(),
            arrivals: vec![],
            traffic: Traffic::new(size),
            report: [0.0; 44],
        };
        let node_for = |p: u16| ((p as usize / size / 2) * side + (p as usize % size) / 2) as u16;
        for i in 0..count {
            s.home[i] = starts[rng.pick(starts.len())];
            s.work[i] = ends[rng.pick(ends.len())];
            // Most workers choose among nearby employers. Keep one in five
            // unrestricted, and preserve the original home/shift RNG stream.
            if !cfg!(feature = "random-jobs") && i % 5 != 0 {
                let a = node_for(s.home[i]) as usize;
                let distance = |b: u16| {
                    let b = node_for(b) as usize;
                    (a % side).abs_diff(b % side) + (a / side).abs_diff(b / side)
                };
                for _ in 1..6 {
                    let candidate = ends[job_rng.pick(ends.len())];
                    if distance(candidate) < distance(s.work[i]) {
                        s.work[i] = candidate;
                    }
                }
            }
            s.plots[i] = [s.home[i], s.work[i]];
            s.home[i] = node_for(s.home[i]);
            s.work[i] = node_for(s.work[i]);
            s.phase[i] = rng.pick(DAY) as u16;
            // Distribute shift changes through the day instead of releasing everyone at startup.
            s.at[i] = if (s.phase[i] as usize) < HALF_DAY {
                s.work[i]
            } else {
                s.home[i]
            };
        }
        s
    }
    pub fn step(&mut self, view: [f32; 4]) -> &[f64; 44] {
        let now = self.tick as usize % DAY;
        let count = self.at.len();
        self.arrivals.clear();
        self.rail.step(self.tick, view, &mut self.arrivals);
        for (hold, &phase) in self.traffic.protected.iter_mut().zip(&self.rail.crossings) {
            *hold = phase > 0;
        }
        self.traffic
            .step(self.tick, &mut self.trips, &mut self.arrivals);

        for &id in &self.arrivals {
            self.at[id] = self.trips[id].goal as u16;
        }
        let (mut moving, mut working, mut net) = (0usize, 0usize, 0i64);
        for i in 0..count {
            let shift = (now + self.phase[i] as usize) % DAY < HALF_DAY;
            let dest = if shift { self.work[i] } else { self.home[i] };
            let node = self.at[i];
            if node != TRAVELLING && node != dest {
                let trip = &mut self.trips[i];
                trip.goal = dest as usize;
                trip.started = self.tick;
                trip.wait = 0;
                let [home, work] = self.plots[i];
                let (start, end) = if shift { (home, work) } else { (work, home) };
                if (i % 4 != 0 && self.rail.depart(i, start, end, self.tick, shift))
                    || self.traffic.depart(i, node as usize, trip)
                {
                    self.at[i] = TRAVELLING
                }
            }
            let wage = if self.at[i] == TRAVELLING {
                moving += 1;
                -1
            } else if shift && self.at[i] == dest {
                working += 1;
                4
            } else {
                -1
            };
            self.balance[i] = self.balance[i].wrapping_add(wage);
            net += i64::from(self.balance[i]);
        }
        self.tick += 1;
        let t = &mut self.traffic;
        t.sample(view);
        let lanes = t.net.links.len() - t.net.closed;
        let nodes = t.net.nodes.len();
        let bytes = count * (16 + std::mem::size_of::<Trip>()) + t.storage();
        self.report[..30].copy_from_slice(&[
            self.tick as f64,
            count as f64,
            working as f64,
            moving as f64,
            (count - working - moving) as f64,
            t.peak as f64,
            net as f64,
            bytes as f64,
            nodes as f64,
            lanes as f64,
            t.searches as f64,
            t.finished as f64,
            t.waiting as f64,
            t.stopped as f64,
            t.reroutes as f64,
            t.blocked as f64,
            t.travel_ticks as f64,
            t.visible.len() as f64,
            DAY as f64,
            self.rail.people.len() as f64,
            self.rail.fleet.len() as f64,
            self.rail.active() as f64,
            self.rail.queued as f64,
            self.rail.onboard as f64,
            self.rail.boarded as f64,
            self.rail.alighted as f64,
            self.rail.jobs as f64,
            self.rail.completed as f64,
            self.rail.elapsed as f64,
            t.elevated as f64,
        ]);
        self.report[30..37].copy_from_slice(&self.rail.focus);
        self.report[37..].copy_from_slice(&[
            self.rail.line as f64,
            self.rail.transfers as f64,
            self.rail.through_jobs as f64,
            self.rail.waiting_red as f64,
            self.rail.crossed as f64,
            t.yields as f64,
            t.ramps as f64,
        ]);
        &self.report
    }
}
