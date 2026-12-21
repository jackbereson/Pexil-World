use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const MAX_DECKS: usize = 3;
const SAFE_PRESSURE: u16 = 700;
const OPEN_PRESSURE: u16 = 900;
const FULL_PRESSURE: u16 = 1000;
const REPAIR_TICKS: u32 = 120;

#[derive(Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
struct Zone {
    pressure: u16,
    isolated: bool,
    leak: bool,
    repair_at: Option<u32>,
}
impl Default for Zone {
    fn default() -> Self {
        Self {
            pressure: FULL_PRESSURE,
            isolated: false,
            leak: false,
            repair_at: None,
        }
    }
}
impl Zone {
    fn safe(self) -> bool {
        !self.isolated && self.pressure >= SAFE_PRESSURE
    }
}

#[derive(Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct Safety {
    zones: [Zone; MAX_DECKS],
    incidents: u32,
}
#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Order {
    Drill,
    Isolate,
    Repair,
    Reopen,
}
pub struct Quote {
    pub cost: u64,
    pub materials: u64,
    pub duration: u32,
    pub description: &'static str,
}
impl Safety {
    pub fn safe(&self, deck: usize) -> bool {
        self.zones[deck].safe()
    }
    pub fn started(&self) -> bool {
        self != &Self::default()
    }
    pub fn assess(&self, deck: usize, order: Order) -> Result<Quote, String> {
        let zone = self.zones[deck];
        let (cost,materials,duration,description)=match order {
            Order::Drill if !zone.leak && !zone.isolated && zone.pressure==FULL_PRESSURE => (0,0,0,"Start a pressure-loss drill on this deck. The leak is simulated by the same pressure and repair rules as natural failures."),
            Order::Isolate if !zone.isolated => (0,0,0,"Close this deck's pressure bulkheads. Its rooms stop serving the station and crew duties move to safe decks."),
            Order::Repair if zone.isolated && zone.leak && zone.repair_at.is_none() => (1200,4,REPAIR_TICKS,"Repair the isolated pressure seal. Repressurization follows using powered life support. Reopen only after the pressure test passes."),
            Order::Reopen if zone.isolated && !zone.leak && zone.repair_at.is_none() && zone.pressure>=OPEN_PRESSURE => (0,0,0,"Reopen the tested bulkheads and reconnect this deck's equipment and crew access."),
            Order::Drill => return Err("The deck must be sealed and pressurized before starting a drill".into()),
            Order::Isolate => return Err("This deck is already isolated".into()),
            Order::Repair => return Err("Isolate the leaking deck before ordering repair".into()),
            Order::Reopen => return Err("Complete the repair and restore at least 90 kPa before reopening".into()),
        };
        Ok(Quote {
            cost,
            materials,
            duration,
            description,
        })
    }
    pub fn apply(&mut self, deck: usize, order: Order, tick: u32) -> Result<(), String> {
        self.assess(deck, order)?;
        let zone = &mut self.zones[deck];
        match order {
            Order::Drill => {
                zone.leak = true;
                self.incidents = self.incidents.saturating_add(1);
            }
            Order::Isolate => zone.isolated = true,
            Order::Repair => {
                zone.repair_at = Some(
                    tick.checked_add(REPAIR_TICKS)
                        .ok_or("Repair exceeds time limit")?,
                )
            }
            Order::Reopen => zone.isolated = false,
        }
        Ok(())
    }
    // Each deck is a pressure zone. The lift shaft has its own sealed landing
    // doors and remains traversable between other healthy decks.
    pub fn advance(
        &mut self,
        tick: u32,
        seed: u32,
        commissioned: [bool; MAX_DECKS],
        recovery: bool,
        operating: bool,
    ) -> bool {
        if !tick.is_multiple_of(60) {
            return false;
        }
        let mut changed = false;
        let day = tick / 3600;
        if operating
            && tick.is_multiple_of(3600)
            && day >= 30
            && day % 32 == seed % 32
            && !self.zones.iter().any(|z| z.leak)
        {
            let candidates: Vec<_> = commissioned
                .iter()
                .enumerate()
                .filter_map(|(i, &ready)| (ready && self.zones[i].safe()).then_some(i))
                .collect();
            if !candidates.is_empty() {
                let index = candidates[(seed.wrapping_add(day * 17) as usize) % candidates.len()];
                self.zones[index].leak = true;
                self.incidents = self.incidents.saturating_add(1);
                changed = true;
            }
        }
        for (index, zone) in self.zones.iter_mut().enumerate() {
            if !commissioned[index] {
                continue;
            }
            if zone.repair_at.is_some_and(|at| at <= tick) {
                zone.repair_at = None;
                zone.leak = false;
                changed = true;
            }
            if zone.leak {
                zone.pressure = zone.pressure.saturating_sub(120);
                if zone.pressure < SAFE_PRESSURE && !zone.isolated {
                    zone.isolated = true;
                    changed = true;
                }
            } else if recovery && zone.pressure < FULL_PRESSURE {
                zone.pressure = (zone.pressure + 100).min(FULL_PRESSURE);
            }
        }
        changed
    }
    pub fn view(&self, count: usize, index: usize, tick: u32, blocked_beds: i32) -> Value {
        let zones:Vec<_>=self.zones[..count].iter().enumerate().map(|(deck,z)|json!({
            "deck":deck,"pressure":z.pressure as f32/10.0,"safe":z.safe(),"isolated":z.isolated,
            "leak":z.leak,"repairTicks":z.repair_at.map(|at|at.saturating_sub(tick)),
            "canReopen":z.isolated&&!z.leak&&z.repair_at.is_none()&&z.pressure>=OPEN_PRESSURE
        })).collect();
        json!({"current":zones[index],"zones":zones,"incidents":self.incidents,"blockedBeds":blocked_beds})
    }
    pub fn valid(&self, count: usize, tick: u32) -> bool {
        if count == 0 || count > MAX_DECKS {
            return false;
        }
        self.zones.iter().enumerate().all(|(i, z)| {
            if i >= count {
                return z == &Zone::default();
            }
            z.pressure <= FULL_PRESSURE
                && (z.pressure >= SAFE_PRESSURE || z.isolated)
                && z.repair_at.is_none_or(|at| {
                    z.isolated
                        && z.leak
                        && at <= tick.saturating_add(REPAIR_TICKS)
                        && at.saturating_add(60) > tick
                })
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn leak_isolates_then_repairs_and_requires_pressure_test() {
        let mut safety = Safety::default();
        safety.apply(1, Order::Drill, 0).unwrap();
        for tick in [60, 120, 180] {
            safety.advance(tick, 1, [true, true, false], true, false);
        }
        assert!(safety.safe(0));
        assert!(!safety.safe(1));
        assert!(safety.assess(1, Order::Reopen).is_err());
        safety.apply(1, Order::Repair, 180).unwrap();
        for tick in [240, 300, 360, 420, 480, 540, 600, 660, 720, 780] {
            safety.advance(tick, 1, [true, true, false], true, false);
        }
        assert!(!safety.safe(1));
        assert!(safety.valid(2, 780));
        safety.apply(1, Order::Reopen, 780).unwrap();
        assert!(safety.safe(1));
    }
}
