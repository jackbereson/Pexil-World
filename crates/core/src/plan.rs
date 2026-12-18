//! Row-major grid segments, east then south from each junction. The two
//! physical strips keep their IDs when reversed or closed.
use crate::roads::{Id, Kind, Network};
use std::cell::RefCell;
pub fn segments(size: usize) -> usize {
    let n = size / 2;
    2 * n * (n - 1)
}

impl Network {
    pub fn apply_plan(&mut self, modes: &[u8]) -> bool {
        for (i, &mode) in modes.iter().enumerate() {
            if mode == 0 {
                continue;
            }
            if mode > 5 {
                return false;
            }
            for side in 0..2 {
                let id = 4 + 2 * i + side;
                let e = &mut self.links[id];
                debug_assert_eq!(e.kind, Kind::Street);
                let reversed = (mode == 1 && side == 1) || (mode == 2 && side == 0);
                let closed = mode == 3 || (mode == 4 && side == 1) || (mode == 5 && side == 0);
                if !closed && !reversed {
                    continue;
                }
                self.nodes[e.from].outgoing.retain(|&x| x != id);
                self.nodes[e.to].incoming.retain(|&x| x != id);
                if reversed {
                    std::mem::swap(&mut e.from, &mut e.to);
                    e.reversed = true;
                    self.nodes[e.from].outgoing.push(id);
                    self.nodes[e.to].incoming.push(id);
                } else {
                    self.closed += 1;
                }
            }
        }
        self.connected(false) && self.connected(true)
    }
    fn connected(&self, reverse: bool) -> bool {
        let mut seen = vec![false; self.nodes.len()];
        let mut stack = vec![0];
        while let Some(i) = stack.pop() {
            if std::mem::replace(&mut seen[i], true) {
                continue;
            }
            let node = &self.nodes[i];
            for &id in if reverse {
                &node.incoming
            } else {
                &node.outgoing
            } {
                let e = &self.links[id];
                stack.push(if reverse { e.from } else { e.to });
            }
        }
        seen.into_iter().all(|x| x)
    }
    pub fn partner(&self, id: Id) -> Option<Id> {
        if self.links[id].kind != Kind::Street {
            return None;
        }
        let other = id ^ 1;
        (self.links[other].from == self.links[id].from).then_some(other)
    }
}

thread_local! {
 static MODES: RefCell<Vec<u8>>=const{RefCell::new(Vec::new())};
 static LAYOUT: RefCell<Vec<[i32;5]>>=const{RefCell::new(Vec::new())};
}
#[no_mangle]
pub extern "C" fn plan_ptr(size: usize) -> *mut u8 {
    assert!((2..=128).contains(&size) && size.is_multiple_of(2));
    MODES.with_borrow_mut(|m| {
        m.resize(segments(size), 0);
        m.as_mut_ptr()
    })
}
#[no_mangle]
pub extern "C" fn street_layout(size: usize) -> *const [i32; 5] {
    plan_ptr(size);
    let net = Network::new(size);
    LAYOUT.with_borrow_mut(|v| {
        v.clear();
        for i in 0..segments(size) {
            let e = &net.links[4 + i * 2];
            let a = net.nodes[e.from].pos;
            let b = net.nodes[e.to].pos;
            v.push([a.0, a.1, b.0, b.1, e.capacity as i32]);
        }
        v.as_ptr()
    })
}
// Only called on a fresh population, before the first simulated tick.
// Validate on a separate graph so rejected edits never detach live routes.
#[no_mangle]
pub extern "C" fn check_plan(size: usize, install: bool) -> bool {
    if !(2..=128).contains(&size) || !size.is_multiple_of(2) {
        return false;
    }
    MODES.with_borrow(|m| {
        if m.len() != segments(size) {
            return false;
        }
        let mut net = Network::new(size);
        if !net.apply_plan(m) {
            return false;
        }
        if !install {
            return true;
        }
        crate::PEOPLE.with_borrow_mut(|p| {
            let Some(pop) = p else { return false };
            if pop.traffic.protected.len() != size * size / 4 || pop.traffic.searches != 0 {
                return false;
            }
            pop.traffic.net = net;
            true
        })
    })
}
#[no_mangle]
pub extern "C" fn lane_loads() -> *const u8 {
    crate::PEOPLE.with_borrow_mut(|p| p.as_mut().unwrap().traffic.sample_loads())
}
