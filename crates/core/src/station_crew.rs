use super::{DeckContext, Floor, Station, MAX_DECKS, ROOMS};
use serde_json::{json, Value};
use std::collections::BTreeMap;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Destination {
    deck: usize,
    room: usize,
}

#[derive(Clone, Copy)]
struct Assignment {
    home: Destination,
    work: Destination,
    meal: Destination,
    visit: Destination,
}

fn assignments(
    decks: &[Option<&Station>; MAX_DECKS],
    tick: u32,
    counts: [usize; MAX_DECKS],
) -> Vec<Assignment> {
    let mut beds: [Vec<Destination>; MAX_DECKS] = Default::default();
    let mut jobs = Vec::new();
    let mut meals = Vec::new();
    let mut care = Vec::new();
    for (deck, level) in decks.iter().enumerate() {
        let Some(level) = level else {
            continue;
        };
        for (room, r) in level
            .rooms
            .iter()
            .enumerate()
            .filter(|(_, r)| r.ready <= tick)
        {
            let site = Destination { deck, room };
            match r.kind {
                0..=2 => beds[deck].extend(std::iter::repeat_n(site, usize::from(ROOMS[r.kind].3))),
                3 | 4 => meals.push(site),
                14 => care.push(site),
                5..=13 | 16..=18 | 21..=23 => jobs.push(site),
                _ => (),
            }
        }
    }
    let mut result = Vec::new();
    for deck in 0..MAX_DECKS {
        for &home in beds[deck].iter().take(counts[deck]) {
            let id = result.len();
            let choose = |list: &[Destination], index: usize, fallback| {
                list.get(index % list.len().max(1))
                    .copied()
                    .unwrap_or(fallback)
            };
            let work = choose(&jobs, id * 7, home);
            let meal = choose(&meals, id, home);
            let visit = if id.is_multiple_of(3) {
                choose(&care, id, meal)
            } else {
                work
            };
            result.push(Assignment {
                home,
                work,
                meal,
                visit,
            });
        }
    }
    result
}

pub(super) fn research_staff(
    context: &DeckContext,
    local: &Station,
    tick: u32,
    counts: [usize; MAX_DECKS],
) -> u64 {
    let decks = context.safe_decks(local, tick);
    assignments(&decks, tick, counts)
        .iter()
        .filter(|a| decks[a.work.deck].is_some_and(|d| d.rooms[a.work.room].kind == 12))
        .count() as u64
}

// Lift landings share a coordinate and are served by an independent airlocked
// shaft. Riding past an isolated floor does not open that floor's doors.
const LANDING: [i32; 2] = [3, 2];
const LIFT_TICKS_PER_FLOOR: u32 = 20;
type RouteKey = (usize, [i32; 2], [i32; 2]);
#[derive(Clone, Copy)]
struct Leg {
    start: u32,
    duration: u32,
    deck: usize,
    from: [i32; 2],
    to: [i32; 2],
    target: Destination,
    lift_to: Option<usize>,
}

fn walk(
    legs: &mut Vec<Leg>,
    elapsed: &mut u32,
    path: &[[i32; 2]],
    deck: usize,
    target: Destination,
) {
    for p in path.windows(2) {
        let duration = 3 * (p[0][0] - p[1][0]).abs().max((p[0][1] - p[1][1]).abs()) as u32;
        if duration == 0 {
            continue;
        }
        legs.push(Leg {
            start: *elapsed,
            duration,
            deck,
            from: p[0],
            to: p[1],
            target,
            lift_to: None,
        });
        *elapsed += duration;
    }
}

pub(super) struct Report {
    pub visible: Vec<Value>,
    pub locations: Vec<Value>,
}
pub(super) fn roster(
    context: &DeckContext,
    local: &Station,
    tick: u32,
    counts: [usize; MAX_DECKS],
) -> Report {
    if counts.iter().sum::<usize>() == 0 {
        return Report {
            visible: Vec::new(),
            locations: Vec::new(),
        };
    }
    let decks = context.safe_decks(local, tick);
    let floors: [Option<Floor>; MAX_DECKS] = std::array::from_fn(|i| decks[i].map(Floor::new));
    let mut paths: BTreeMap<RouteKey, Vec<[i32; 2]>> = BTreeMap::new();
    let origin_tick = decks
        .iter()
        .flatten()
        .map(|d| d.hulls[0].ready)
        .min()
        .unwrap_or(tick);
    let mut result = Vec::new();
    let mut locations = Vec::new();
    for (id, a) in assignments(&decks, tick, counts).into_iter().enumerate() {
        let door = |d: Destination| {
            floors[d.deck]
                .as_ref()
                .unwrap()
                .door(decks[d.deck].unwrap(), d.room)
        };
        let name = |d: Destination| ROOMS[decks[d.deck].unwrap().rooms[d.room].kind].0;
        let mut elapsed = 0;
        let mut legs = Vec::new();
        for pair in [a.home, a.work, a.meal, a.visit, a.home].windows(2) {
            let (from, to) = (pair[0], pair[1]);
            let from_door = door(from);
            let to_door = door(to);
            if from.deck != to.deck {
                let route = paths
                    .entry((from.deck, from_door, LANDING))
                    .or_insert_with(|| {
                        floors[from.deck].as_ref().unwrap().path(from_door, LANDING)
                    });
                walk(&mut legs, &mut elapsed, route, from.deck, to);
                let duration = LIFT_TICKS_PER_FLOOR * from.deck.abs_diff(to.deck) as u32;
                let landing = LANDING.map(|v| v * 2);
                legs.push(Leg {
                    start: elapsed,
                    duration,
                    deck: from.deck,
                    from: landing,
                    to: landing,
                    target: to,
                    lift_to: Some(to.deck),
                });
                elapsed += duration;
                let route = paths
                    .entry((to.deck, LANDING, to_door))
                    .or_insert_with(|| floors[to.deck].as_ref().unwrap().path(LANDING, to_door));
                walk(&mut legs, &mut elapsed, route, to.deck, to);
            } else {
                let route = paths
                    .entry((from.deck, from_door, to_door))
                    .or_insert_with(|| {
                        floors[from.deck].as_ref().unwrap().path(from_door, to_door)
                    });
                walk(&mut legs, &mut elapsed, route, from.deck, to);
            }
            let point = to_door.map(|v| v * 2);
            legs.push(Leg {
                start: elapsed,
                duration: 25,
                deck: to.deck,
                from: point,
                to: point,
                target: to,
                lift_to: None,
            });
            elapsed += 25;
        }
        let phase = (tick.saturating_sub(origin_tick) % elapsed + id as u32 * 37) % elapsed;
        let leg = legs.iter().rev().find(|l| l.start <= phase).unwrap();
        locations.push(json!({"id":id,"deck":leg.deck,"liftTo":leg.lift_to}));
        if leg.deck != context.index {
            continue;
        }
        result.push(json!({
            "id":id,"home":a.home.room,"homeDeck":a.home.deck,"homeName":name(a.home),
            "work":a.work.room,"workDeck":a.work.deck,"workName":name(a.work),
            "target":leg.target.room,"targetDeck":leg.target.deck,"targetName":name(leg.target),
            "deck":leg.deck,"liftTo":leg.lift_to,"from":leg.from,"to":leg.to,"duration":leg.duration,"progress":phase-leg.start
        }));
    }
    Report {
        visible: result,
        locations,
    }
}
