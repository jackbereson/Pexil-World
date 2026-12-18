use crate::world::Random;

const DAY: u32 = 360;
pub struct Population {
    side: u16,
    tick: u32,
    home: Vec<u16>,
    work: Vec<u16>,
    at: Vec<u16>,
    phase: Vec<u16>,
    progress: Vec<u16>,
    balance: Vec<i32>,
    traffic: Vec<u32>,
    next: Vec<u32>,
    report: [f64; 8],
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
            if k < 0 {
                continue;
            }
            let node = ((i / size / 2) * side + (i % size) / 2) as u16;
            occupied.push(node);
            match k {
                0 | 5 => housing.push(node),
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
        let mut s = Self {
            side: side as u16,
            tick: 0,
            home: vec![0; count],
            work: vec![0; count],
            at: vec![0; count],
            phase: vec![0; count],
            progress: vec![0; count],
            balance: vec![0; count],
            traffic: vec![0; side * side],
            next: vec![0; side * side],
            report: [0.0; 8],
        };
        for i in 0..count {
            s.home[i] = starts[rng.pick(starts.len())];
            s.work[i] = ends[rng.pick(ends.len())];
            s.phase[i] = rng.pick(DAY as usize) as u16;
            s.at[i] = if s.phase[i] < 180 {
                s.home[i]
            } else {
                s.work[i]
            };
        }
        s
    }
    // Convert the previous loads into speeds once per junction, then
    // accumulate this tick's departures in the other buffer.
    pub fn step(&mut self) -> &[f64; 8] {
        let count = self.at.len();
        let mut working = 0usize;
        let mut moving = 0usize;
        let mut peak = 0;
        let mut net = 0i64;
        let side = self.side;
        for load in &mut self.traffic {
            *load = (2560 / (10 + *load)).max(32);
        }
        let time = self.tick % DAY;
        self.next.fill(0);
        for i in 0..count {
            let on_shift = (time + u32::from(self.phase[i])) % DAY < DAY / 2;
            let target = if on_shift { self.work[i] } else { self.home[i] };
            let node = self.at[i];
            let index = node as usize;
            let delta = if node != target {
                moving += 1;
                self.next[index] += 1;
                peak = peak.max(self.next[index]);
                self.progress[i] += self.traffic[index] as u16;
                if self.progress[i] >= 256 {
                    self.progress[i] -= 256;
                    let (tx, nx) = if side.is_power_of_two() {
                        (target & (side - 1), node & (side - 1))
                    } else {
                        (target % side, node % side)
                    };
                    let same_row = target - tx == node - nx;
                    self.at[i] = if tx != nx && (same_row || i % 2 == 0) {
                        if tx > nx {
                            node + 1
                        } else {
                            node - 1
                        }
                    } else if target > node {
                        node + side
                    } else {
                        node - side
                    };
                }
                -1
            } else if on_shift {
                working += 1;
                4
            } else {
                -1
            };
            self.balance[i] = self.balance[i].wrapping_add(delta);
            net += i64::from(self.balance[i]);
        }
        std::mem::swap(&mut self.traffic, &mut self.next);
        self.tick = self.tick.wrapping_add(1);
        self.report = [
            self.tick as f64,
            count as f64,
            working as f64,
            moving as f64,
            (count - working - moving) as f64,
            peak as f64,
            net as f64,
            (count * 14 + self.traffic.len() * 8) as f64,
        ];
        &self.report
    }
}
