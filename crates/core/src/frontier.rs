use crate::universe::{sector_position, SECTOR_COUNT};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

// One bit per stable atlas sector. The three masks are mutually exclusive.
const _: () = assert!(SECTOR_COUNT == 64);
const NAMES: [&str; 3] = ["human", "nymari", "kharuun"];
const HOMES: [u64; 3] = [1, 1 << 8, 1 << 1];
const EXPANSION: u32 = 600;

#[derive(Default, Serialize, Deserialize)]
struct Fleet {
    station: u16,
    destination: u16,
    departure: u32,
    arrival: u32,
    orders: u32,
}

#[derive(Serialize, Deserialize)]
pub struct Frontier {
    control: [u64; 3],
    last_seen: [u64; 3],
    charted: u64,
    visible: u64,
    fleets: [Fleet; 2],
    next_expansion: u32,
}

impl Default for Frontier {
    fn default() -> Self {
        Self {
            control: HOMES,
            last_seen: [1, 0, 2],
            charted: 31,
            visible: 1,
            fleets: Default::default(),
            next_expansion: 0,
        }
    }
}

fn distance(seed: u32, a: u16, b: u16) -> f32 {
    let [x, _, z] = sector_position(seed, a);
    let [u, _, v] = sector_position(seed, b);
    (x - u).hypot(z - v)
}

fn duration(seed: u32, index: usize, from: u16, to: u16) -> u32 {
    let cruise = if index == 0 { 60. } else { 110. };
    30 + (distance(seed, from, to) * cruise).round() as u32
}

impl Frontier {
    pub fn started(&self) -> bool {
        self.next_expansion != 0
    }

    fn sensors(&self, seed: u32) -> u64 {
        let mut visible = self.control[0];
        for (i, f) in self.fleets.iter().enumerate() {
            if f.arrival != 0 {
                continue;
            }
            visible |= 1 << f.station;
            if i == 0 && f.orders > 0 {
                for id in 0..SECTOR_COUNT {
                    if distance(seed, f.station, id) <= 0.26 {
                        visible |= 1 << id;
                    }
                }
            }
        }
        visible
    }

    fn refresh(&mut self, seed: u32) {
        self.visible = self.sensors(seed);
        self.charted |= self.visible;
        for (seen, actual) in self.last_seen.iter_mut().zip(self.control) {
            *seen = (*seen & !self.visible) | (actual & self.visible);
        }
    }

    fn allowed(&self, index: usize, target: u16) -> bool {
        let f = &self.fleets[index];
        f.arrival == 0
            && f.station != target
            && (index == 0
                || (self.charted & (1 << target) != 0
                    && (self.last_seen[1] | self.last_seen[2]) & (1 << target) == 0))
    }

    pub fn dispatch(
        &mut self,
        seed: u32,
        tick: u32,
        index: usize,
        target: u16,
        orders: u32,
    ) -> Result<(), String> {
        if index >= 2
            || target >= SECTOR_COUNT
            || self.fleets[index].orders != orders
            || !self.allowed(index, target)
        {
            return Err("Fleet unavailable, stale order or invalid destination".into());
        }
        let f = &mut self.fleets[index];
        let arrival = tick
            .checked_add(duration(seed, index, f.station, target))
            .ok_or("Campaign clock exhausted")?;
        let next = tick
            .checked_add(EXPANSION)
            .ok_or("Campaign clock exhausted")?;
        f.orders = orders.checked_add(1).ok_or("Order limit reached")?;
        f.departure = tick;
        f.arrival = arrival;
        f.destination = target;
        if !self.started() {
            self.next_expansion = next;
        }
        self.refresh(seed);
        Ok(())
    }

    // Arrivals resolve before rival expansion on the same tick. An outdated
    // report can lead to a failed claim, never a silent takeover.
    pub fn due(&self, tick: u32) -> bool {
        self.started()
            && (tick == self.next_expansion
                || self
                    .fleets
                    .iter()
                    .any(|f| f.arrival != 0 && f.arrival == tick))
    }
    pub fn advance(&mut self, seed: u32, tick: u32) {
        for (i, f) in self.fleets.iter_mut().enumerate() {
            if f.arrival == 0 || f.arrival != tick {
                continue;
            }
            f.station = f.destination;
            f.arrival = 0;
            f.departure = 0;
            let bit = 1 << f.station;
            if i == 1 && (self.control[1] | self.control[2]) & bit == 0 {
                self.control[0] |= bit;
            }
        }
        if tick == self.next_expansion {
            for i in 1..=2 {
                // Each rival has a finite expedition budget of seven outposts.
                if self.control[i].count_ones() >= 8 {
                    continue;
                }
                let occupied = self.control.iter().fold(0, |a, b| a | b);
                let home = HOMES[i].trailing_zeros() as u16;
                if let Some(id) = (0..SECTOR_COUNT)
                    .filter(|id| occupied & (1 << id) == 0)
                    .min_by_key(|&id| (distance(seed, home, id) * 10000.) as u32)
                {
                    self.control[i] |= 1 << id;
                }
            }
            self.next_expansion = tick.saturating_add(EXPANSION);
        }
        self.refresh(seed);
    }

    pub fn view(&self, seed: u32) -> Value {
        let sectors: Vec<_> = (0..SECTOR_COUNT)
            .map(|id| {
                let bit = 1 << id;
                let state = if self.visible & bit != 0 {
                    "live"
                } else if self.charted & bit != 0 {
                    "memory"
                } else {
                    "unknown"
                };
                let owner = self
                    .last_seen
                    .iter()
                    .position(|m| m & bit != 0)
                    .map(|i| NAMES[i]);
                let eta = [0, 1].map(|i| {
                    self.allowed(i, id)
                        .then(|| duration(seed, i, self.fleets[i].station, id))
                });
                json!({"state":state,"owner":owner,"eta":eta})
            })
            .collect();
        json!({"sectors":sectors,"fleets":self.fleets,"held":self.control[0].count_ones(),
               "next_expansion":self.next_expansion})
    }

    pub fn valid(&self, seed: u32, tick: u32) -> bool {
        let mut union = 0;
        for (i, &home) in HOMES.iter().enumerate() {
            let mask = self.control[i];
            if mask & home == 0
                || mask & union != 0
                || self.last_seen[i] & !mask != 0
                || self.last_seen[i] & !self.charted != 0
                || (self.last_seen[i] ^ mask) & self.visible != 0
                || (i > 0 && mask.count_ones() > 8)
            {
                return false;
            }
            union |= mask;
        }
        self.started()
            && self.next_expansion > tick
            && self.next_expansion - tick <= EXPANSION
            && self.charted & 31 == 31
            && self.visible & !self.charted == 0
            && self.fleets.iter().any(|f| f.orders > 0)
            && self.fleets.iter().enumerate().all(|(i, f)| {
                f.station < SECTOR_COUNT
                    && f.destination < SECTOR_COUNT
                    && (f.orders != 0 || (f.station == 0 && f.arrival == 0))
                    && if f.arrival == 0 {
                        f.departure == 0 && f.station == f.destination
                    } else {
                        f.station != f.destination
                            && f.departure <= tick
                            && tick < f.arrival
                            && f.arrival - f.departure
                                == duration(seed, i, f.station, f.destination)
                            && (i == 0 || self.charted & (1 << f.destination) != 0)
                    }
            })
            && self.visible == self.sensors(seed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rival_arrivals_do_not_leak_or_overwrite_territory() {
        let mut map = Frontier::default();
        map.dispatch(1842, 0, 0, 63, 0).unwrap();
        map.advance(1842, map.fleets[0].arrival);
        let visible = map.visible;
        let mut prior = map.control;
        for n in 1..=9 {
            let tick = EXPANSION * n;
            map.advance(1842, tick);
            assert!(map.valid(1842, tick));
            for (i, mask) in prior.iter().enumerate() {
                assert_eq!(map.control[i] & mask, *mask);
                assert_eq!((map.control[i] ^ mask) & !visible & map.last_seen[i], 0);
            }
            prior = map.control;
        }
        assert_eq!(map.control.map(u64::count_ones), [1, 8, 8]);
    }

    #[test]
    fn stale_claim_loses_to_earlier_outpost_and_scout_report_updates() {
        let mut map = Frontier::default();
        map.dispatch(1842, 0, 0, 63, 0).unwrap();
        map.advance(1842, map.fleets[0].arrival);
        let target = 3;
        let bit = 1 << target;
        map.dispatch(1842, 590, 1, target, 0).unwrap();
        // Simulate a rival establishing an outpost beyond sensor range.
        map.control[2] |= bit;
        map.advance(1842, 600);
        assert_eq!(map.last_seen[2] & bit, 0);
        let arrival = map.fleets[1].arrival;
        map.advance(1842, arrival);
        assert_eq!(map.control[0], 1);
        assert_eq!(map.last_seen[2] & bit, bit);
        assert!(map.valid(1842, arrival));
        map.fleets[0].station = 64;
        assert!(!map.valid(1842, arrival));
    }
}
