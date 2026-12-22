#[path = "station_crew.rs"]
mod crew;
#[path = "station_floor.rs"]
mod floor;
#[path = "station_operations.rs"]
pub mod operations;
#[path = "station_safety.rs"]
pub mod safety;
use crate::population::Population;
use floor::Floor;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Default, Serialize, Deserialize)]
pub struct Station {
    hulls: Vec<Hull>,
    rooms: Vec<Room>,
    revision: u32,
    #[serde(skip)]
    pub operations: operations::Operations,
    #[serde(skip)]
    pub upper_decks: Vec<Station>,
    #[serde(skip)]
    pub safety: safety::Safety,
}
#[derive(Serialize, Deserialize, Clone, Copy)]
struct Hull {
    arm: u8,
    kind: u8,
    ready: u32,
}
#[derive(Serialize, Deserialize, Clone, Copy)]
struct Room {
    hull: usize,
    side: u8,
    row: u8,
    kind: usize,
    ready: u32,
}
#[derive(Deserialize)]
pub struct Request {
    revision: u32,
    #[serde(default)]
    assess: bool,
    #[serde(default)]
    payer: Option<String>,
    #[serde(default)]
    expected_placements: Option<Vec<[usize; 4]>>,
    action: Action,
}
#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum Action {
    Launch,
    Connect,
    AddDeck,
    Safety {
        order: safety::Order,
    },
    Operate {
        order: operations::Order,
    },
    Extend {
        arm: u8,
        kind: u8,
    },
    Install {
        hull: usize,
        side: u8,
        row: u8,
        kind: usize,
    },
    Remove {
        index: usize,
    },
    BatchInstall {
        district: u8,
        kind: usize,
        count: u8,
    },
}
// Name, depth from aisle, length along aisle, beds, utility capacity (power, air, water).
const ROOMS: [(&str, u8, u8, u16, i16, i16, i16); 24] = [
    ("Crew bunk pod", 1, 2, 2, -1, 0, 0),
    ("Compact dormitory", 2, 3, 8, -2, 0, 0),
    ("Private capsule", 1, 1, 1, -1, 0, 0),
    ("Mess hall", 2, 3, 0, -2, 0, 0),
    ("Food kiosk", 1, 1, 0, -1, 0, 0),
    ("Supply shop", 1, 2, 0, -1, 0, 0),
    ("Oxygen generator", 2, 2, 0, -3, 16, 0),
    ("Water purifier", 2, 2, 0, -2, 0, 16),
    ("Air reserve", 1, 2, 0, -1, 4, 0),
    ("Power distributor", 1, 1, 0, 12, 0, 0),
    ("Hydroponic rack", 1, 2, 0, -2, 2, 0),
    ("Maintenance bench", 1, 2, 0, -1, 0, 0),
    ("Research console", 1, 2, 0, -2, 0, 0),
    ("Command room", 2, 2, 0, -2, 0, 0),
    ("First-aid pod", 1, 2, 0, -1, 0, 0),
    ("Emergency shelter", 2, 3, 0, -2, 0, 0),
    ("Cargo rack", 1, 2, 0, 0, 0, 0),
    ("Pallet bay", 2, 2, 0, -1, 0, 0),
    ("Dock desk", 1, 2, 0, -1, 0, 0),
    ("Shower room", 1, 2, 0, -1, 0, 0),
    ("Sanitation", 1, 2, 0, -1, 0, 0),
    ("Scrubber", 1, 2, 0, -1, 4, 0),
    ("Water tank", 1, 2, 0, 0, 0, 4),
    ("Ventilation", 1, 1, 0, -1, 2, 0),
];
const HULLS: [(&str, u8); 4] = [
    ("Corridor", 12),
    ("Crew habitat", 10),
    ("Airlock gallery", 8),
    ("Station sector", 21),
];
const LAUNCH: (u64, u64, u32) = (24000, 120, 40);
const ADD_DECK: (u64, u64, u32) = (18000, 108, 40);
const MAX_DECKS: usize = safety::MAX_DECKS;
fn price(area: u8) -> (u64, u64, u32) {
    (300 * u64::from(area), u64::from(area), 10)
}
fn hull_price(len: u8) -> (u64, u64, u32) {
    (500 * u64::from(len), u64::from(len) * 3, 30)
}

struct DeckContext {
    index: usize,
    others: Vec<(usize, Station)>,
    safety: safety::Safety,
}
impl DeckContext {
    fn total(&self, local: &Station, tick: u32) -> (i32, i32, i32, i32, i32) {
        let (mut beds, mut air, mut water, mut power, mut free) = (0, 0, 0, 32, 0);
        for (index, deck) in
            std::iter::once((self.index, local)).chain(self.others.iter().map(|(i, d)| (*i, d)))
        {
            if !self.safety.safe(index) {
                continue;
            }
            let (b, a, w, p, f) = deck.capacities(tick);
            beds += b;
            air += a;
            water += w;
            power += p - 32;
            free += f;
        }
        (beds, air, water, power, free)
    }
    fn blocked_beds(&self, local: &Station, tick: u32) -> i32 {
        std::iter::once((self.index, local))
            .chain(self.others.iter().map(|(i, d)| (*i, d)))
            .filter(|(i, _)| !self.safety.safe(*i))
            .map(|(_, d)| d.capacities(tick).0)
            .sum()
    }
    fn berths(&self, local: &Station, tick: u32, power: i32) -> usize {
        std::iter::once((self.index, local))
            .chain(self.others.iter().map(|(i, d)| (*i, d)))
            .filter(|(i, _)| self.safety.safe(*i))
            .map(|(_, d)| d.berths(tick, power))
            .sum()
    }
    fn safe_decks<'a>(&'a self, local: &'a Station, tick: u32) -> [Option<&'a Station>; MAX_DECKS] {
        let mut decks = [None; MAX_DECKS];
        if self.safety.safe(self.index) && local.started() && local.hulls[0].ready <= tick {
            decks[self.index] = Some(local);
        }
        for (i, deck) in &self.others {
            if self.safety.safe(*i) && deck.started() && deck.hulls[0].ready <= tick {
                decks[*i] = Some(deck);
            }
        }
        decks
    }
    fn allocation(&self, local: &Station, tick: u32, crew: usize) -> [usize; MAX_DECKS] {
        let mut beds = [0usize; MAX_DECKS];
        if self.safety.safe(self.index) {
            beds[self.index] = local.capacities(tick).0 as usize;
        }
        for (i, deck) in &self.others {
            if self.safety.safe(*i) {
                beds[*i] = deck.capacities(tick).0 as usize;
            }
        }
        let mut assigned = [0; MAX_DECKS];
        let mut remaining = crew;
        while remaining > 0 {
            let before = remaining;
            for i in 0..MAX_DECKS {
                if assigned[i] < beds[i] && remaining > 0 {
                    assigned[i] += 1;
                    remaining -= 1;
                }
            }
            if remaining == before {
                break;
            }
        }
        assigned
    }
}
impl Station {
    fn starter(ready: u32) -> Self {
        let mut station = Self::default();
        for (arm, kind) in [1, 0, 2, 1].into_iter().enumerate() {
            station.hulls.push(Hull {
                arm: arm as u8,
                kind,
                ready,
            });
        }
        for (hull, side, row, kind) in [
            (0, 0, 0, 1),
            (0, 0, 4, 1),
            (0, 1, 0, 3),
            (0, 1, 4, 4),
            (0, 1, 6, 19),
            (1, 0, 0, 14),
            (1, 0, 3, 12),
            (1, 1, 0, 10),
            (1, 1, 2, 10),
            (1, 1, 4, 10),
            (2, 0, 0, 6),
            (2, 0, 3, 7),
            (2, 1, 0, 8),
            (2, 1, 3, 9),
            (2, 1, 5, 16),
            (3, 0, 0, 11),
            (3, 0, 3, 17),
            (3, 1, 0, 5),
            (3, 1, 3, 13),
        ] {
            station.rooms.push(Room {
                hull,
                side,
                row,
                kind,
                ready,
            });
        }
        station.connect(ready);
        station
    }
    fn expanded(&self) -> bool {
        self.hulls.iter().any(|h| h.arm >= 4)
    }
    fn connect(&mut self, ready: u32) {
        for arm in 4..34 {
            let hull = self.hulls.len();
            self.hulls.push(Hull {
                arm,
                kind: 3,
                ready,
            });
            let kit = match arm {
                24 | 25 => [12, 14, 10],
                26..=33 => {
                    if arm % 2 == 0 {
                        [17, 16, 18]
                    } else {
                        [11, 9, 16]
                    }
                }
                _ => [[1, 19, 5], [3, 4, 10], [0, 14, 20], [1, 10, 9], [2, 12, 8]]
                    [(arm as usize - 4) % 5],
            };
            for (kind, side, row) in [(kit[0], 0, 0), (kit[1], 1, 0), (kit[2], 1, 3)] {
                self.rooms.push(Room {
                    hull,
                    side,
                    row,
                    kind,
                    ready,
                });
            }
        }
    }
    pub fn started(&self) -> bool {
        !self.hulls.is_empty()
    }
    fn fits(&self, r: Room, limit: usize) -> bool {
        let Some(h) = self.hulls.get(r.hull) else {
            return false;
        };
        let Some(&(_, _, len, ..)) = ROOMS.get(r.kind) else {
            return false;
        };
        r.side < 2
            && r.ready >= h.ready
            && r.row.saturating_add(len) <= HULLS[h.kind as usize].1
            && self.rooms[..limit].iter().all(|o| {
                o.hull != r.hull
                    || o.side != r.side
                    || o.row >= r.row + len
                    || o.row + ROOMS[o.kind].2 <= r.row
            })
    }
    pub fn valid(&self, tick: u32) -> bool {
        let mut ends = [0; 4];
        let mut wings = 0;
        let mut sectors = 0;
        (4..=62).contains(&self.hulls.len())
            && self.revision > 0
            && self.rooms.len() <= 2028
            && self.hulls.iter().enumerate().all(|(i, h)| {
                if i >= 4 && h.arm >= 4 {
                    sectors += 1;
                    return h.kind == 3
                        && h.arm == sectors + 3
                        && h.ready <= tick.saturating_add(40);
                }
                wings += 1;
                if h.arm >= 4
                    || h.kind >= 3
                    || (i < 4 && usize::from(h.arm) != i)
                    || h.ready > tick.saturating_add(40)
                {
                    return false;
                }
                let end = &mut ends[h.arm as usize];
                if i >= 4 && (*end > tick || h.ready < *end) {
                    return false;
                }
                *end = h.ready;
                true
            })
            && (sectors == 0 || sectors == 30)
            && wings <= 32
            && self
                .rooms
                .iter()
                .enumerate()
                .all(|(i, &r)| r.ready <= tick.saturating_add(40) && self.fits(r, i))
    }
    fn capacities(&self, tick: u32) -> (i32, i32, i32, i32, i32) {
        let mut power = 32i32;
        let (mut beds, mut air, mut water) = (0i32, 0i32, 0i32);
        let mut free = 0i32;
        for h in self.hulls.iter().filter(|h| h.ready <= tick) {
            free += 4 * i32::from(HULLS[h.kind as usize].1);
            power -= 2;
            // Paired exterior arrays feed the permanent station sectors.
            if h.arm >= 4 {
                power += 6;
            }
        }
        for r in &self.rooms {
            let (_, _, l, b, p, a, v) = ROOMS[r.kind];
            if self.hulls[r.hull].ready <= tick {
                // Single-depth rooms reserve the rear service strip.
                free -= 2 * i32::from(l)
            }
            if r.ready <= tick {
                beds += i32::from(b);
                power += i32::from(p);
                air += i32::from(a);
                water += i32::from(v)
            }
        }
        (beds, air, water, power, free)
    }
    fn capacity_limit(beds: i32, air: i32, water: i32, power: i32) -> (i32, &'static str) {
        if power < 0 {
            return (0, "Power");
        }
        [(beds, "Beds"), (air, "Air"), (water, "Water")]
            .into_iter()
            .min_by_key(|(value, _)| *value)
            .unwrap()
    }
    fn berths(&self, tick: u32, power: i32) -> usize {
        if power < 0 {
            return 0;
        }
        self.rooms
            .iter()
            .filter(|r| r.kind == 18 && r.ready <= tick)
            .count()
    }
    pub fn exterior(&self, tick: u32) -> Value {
        let preview = !self.started();
        let starter = preview.then(|| Self::starter(0));
        let station = starter.as_ref().unwrap_or(self);
        let half = floor::AISLE_WIDTH / 2 + 2;
        let levels:Vec<_>=std::iter::once(station).chain(station.upper_decks.iter()).enumerate().map(|(index,deck)|{
            let outline=Floor::outline(deck);
            let hulls:Vec<_>=deck.hulls.iter().zip(outline.positions.iter()).enumerate().map(|(id,(h,[x,y,dir]))|{
                let len=i32::from(HULLS[h.kind as usize].1);
                let rect=match dir {0=>[*x,*y-half,len,2*half],1=>[*x-half,*y,2*half,len],2=>[*x-len,*y-half,len,2*half],_=>[*x-half,*y-len,2*half,len]};
                json!({"id":id,"kind":h.kind,"axis":dir%2,"rect":rect,"ready":h.ready<=tick})
            }).collect();
            let passages:Vec<_>=outline.passages.iter().map(|[[x,y],[u,v]]|[
                (*x).min(*u)-half,(*y).min(*v)-half,(x-u).abs()+2*half,(y-v).abs()+2*half
            ]).collect();
            json!({"index":index,"ready":deck.hulls[0].ready<=tick,"safe":station.safety.safe(index),"hulls":hulls,"passages":passages})
        }).collect();
        json!({"preview":preview,"levels":levels,"moduleCount":station.hulls.len()+station.upper_decks.iter().map(|d|d.hulls.len()).sum::<usize>()})
    }
    fn layout_copy(&self) -> Station {
        Station {
            hulls: self.hulls.clone(),
            rooms: self.rooms.clone(),
            revision: self.revision,
            ..Default::default()
        }
    }
    fn level(&self, index: usize) -> Option<&Station> {
        if index == 0 {
            Some(self)
        } else {
            self.upper_decks.get(index - 1)
        }
    }
    fn context(&self, index: usize) -> DeckContext {
        DeckContext {
            index,
            safety: self.safety.clone(),
            others: (0..=self.upper_decks.len())
                .filter(|&i| i != index)
                .map(|i| (i, self.level(i).unwrap().layout_copy()))
                .collect(),
        }
    }
    fn new_deck(ready: u32, revision: u32) -> Station {
        Station {
            hulls: (0..4)
                .map(|arm| Hull {
                    arm,
                    kind: 2,
                    ready,
                })
                .collect(),
            revision,
            ..Default::default()
        }
    }
    pub fn valid_decks(&self, tick: u32) -> bool {
        self.upper_decks.len() < MAX_DECKS
            && self.upper_decks.iter().all(|deck| {
                deck.valid(tick)
                    && !deck.expanded()
                    && deck.revision <= self.revision
                    && deck.hulls[..4]
                        .iter()
                        .all(|h| h.kind == 2 && h.ready == deck.hulls[0].ready)
            })
    }
    pub fn advance_operations(&mut self, tick: u32, seed: u32) {
        if !self.started() || !tick.is_multiple_of(60) {
            return;
        }
        let mut commissioned = [false; MAX_DECKS];
        let mut power = 32;
        let mut air = 0;
        for (i, d) in std::iter::once(&*self)
            .chain(self.upper_decks.iter())
            .enumerate()
        {
            commissioned[i] = d.hulls[0].ready <= tick;
            let (_, a, _, p, _) = d.capacities(tick);
            power += p - 32;
            air += a;
        }
        if self.safety.advance(
            tick,
            seed,
            commissioned,
            power >= 0 && air > 0,
            self.operations.enabled && tick.saturating_sub(self.hulls[0].ready) >= 30 * 3600,
        ) {
            self.revision = self.revision.saturating_add(1);
        }
        if !self.operations.enabled {
            return;
        }
        let context = self.context(0);
        let (beds, air, water, power, _) = context.total(self, tick);
        let (capacity, _) = Self::capacity_limit(beds, air, water, power);
        let berths = context.berths(self, tick, power);
        let crew = self.operations.crew_limit(capacity) as usize;
        let allocation = context.allocation(self, tick, crew);
        let lab_staff = if tick.is_multiple_of(3600) {
            crew::research_staff(&context, self, tick, allocation)
        } else {
            0
        };
        self.operations.advance(tick, berths, capacity, lab_staff);
    }
    pub fn command(
        &mut self,
        pop: &mut Population,
        request: Option<Request>,
        exchange: &mut operations::Exchange,
        index: usize,
    ) -> Result<Value, String> {
        let tick = pop.clock();
        if self.level(index).is_none() {
            return Err("Unknown station deck".into());
        }
        if let Some(req) = request.as_ref() {
            if let Action::Safety { order } = req.action {
                let city = pop
                    .management
                    .as_mut()
                    .filter(|c| c.founded)
                    .ok_or("Found a settlement first")?;
                if req.revision != self.revision
                    || req.payer.as_ref().is_some_and(|id| id != &city.id)
                {
                    return Err("Station or paying settlement changed. Assess again.".into());
                }
                if !self.level(index).unwrap().started()
                    || self.level(index).unwrap().hulls[0].ready > tick
                {
                    return Err("Commission this pressure zone first".into());
                }
                let quote = self.safety.assess(index, order)?;
                let mut next = self.safety.clone();
                next.apply(index, order, tick)?;
                let (cash, materials, payer_name) = if self.operations.enabled {
                    (
                        self.operations.balance,
                        self.operations.materials(),
                        "Station account",
                    )
                } else {
                    (
                        city.treasury.saturating_sub(city.committed),
                        city.economy.materials,
                        city.name.as_str(),
                    )
                };
                if req.assess {
                    let mut context = self.context(index);
                    context.safety = next;
                    let (beds, air, water, power, free) =
                        context.total(self.level(index).unwrap(), tick);
                    let (capacity, limiting) = Self::capacity_limit(beds, air, water, power);
                    return Ok(
                        json!({"revision":self.revision,"payer":city.id,"payerName":payer_name,"cost":quote.cost,"materials":quote.materials,
                        "duration":quote.duration,"affordable":cash>=quote.cost&&materials>=quote.materials,"availableCash":cash,"availableMaterials":materials,
                        "description":quote.description,"forecast":{"beds":beds,"air":air,"water":water,"power":power,"free":free,"capacity":capacity,"limiting":limiting},"placements":[]}),
                    );
                }
                let revision = self.revision.checked_add(1).ok_or("Revision limit")?;
                if quote.cost > 0 || quote.materials > 0 {
                    let funded = if self.operations.enabled {
                        self.operations.build(quote.cost, quote.materials)
                    } else {
                        city.fund_infrastructure(
                            tick,
                            quote.cost,
                            quote.materials,
                            "orbital pressure repair contractors",
                        )
                    };
                    if !funded {
                        return Err("Insufficient repair funds or materials".into());
                    }
                }
                self.safety = next;
                self.revision = revision;
                return self.command(pop, None, exchange, index);
            }
            if !self.safety.safe(index) && !matches!(req.action, Action::Operate { .. }) {
                return Err("Restore pressure and reopen this deck before construction".into());
            }
        }
        if request
            .as_ref()
            .is_some_and(|r| matches!(r.action, Action::AddDeck))
        {
            let req = request.unwrap();
            let city = pop
                .management
                .as_mut()
                .filter(|c| c.founded)
                .ok_or("Found a settlement first")?;
            if req.revision != self.revision || req.payer.as_ref().is_some_and(|p| p != &city.id) {
                return Err("Station or paying settlement changed. Assess again.".into());
            }
            if !self.started()
                || self.upper_decks.len() + 1 >= MAX_DECKS
                || (0..=self.upper_decks.len())
                    .any(|i| self.level(i).unwrap().hulls[0].ready > tick || !self.safety.safe(i))
            {
                return Err(
                    "Commission the current lift and starter deck before adding another floor"
                        .into(),
                );
            }
            let (cost, material, duration) = ADD_DECK;
            let revision = self.revision.checked_add(1).ok_or("Revision limit")?;
            let new = Self::new_deck(tick.saturating_add(duration), revision);
            let ctx = self.context(0);
            let (beds, air, water, power, _) = ctx.total(self, tick.saturating_add(duration));
            let (_, _, _, extra_power, free) = new.capacities(tick.saturating_add(duration));
            let power = power + extra_power - 32;
            let (capacity, limiting) = Self::capacity_limit(beds, air, water, power);
            let (cash, materials, payer_name) = if self.operations.enabled {
                (
                    self.operations.balance,
                    self.operations.materials(),
                    "Station account",
                )
            } else {
                (
                    city.treasury.saturating_sub(city.committed),
                    city.economy.materials,
                    city.name.as_str(),
                )
            };
            if req.assess {
                return Ok(
                    json!({"revision":self.revision,"payer":city.id,"payerName":payer_name,
                    "cost":cost,"materials":material,"duration":duration,"affordable":cash>=cost&&materials>=material,
                    "availableCash":cash,"availableMaterials":materials,"forecast":{"beds":beds,"air":air,"water":water,"power":power,"free":free,"capacity":capacity,"limiting":limiting},"placements":[]}),
                );
            }
            let funded = if self.operations.enabled {
                self.operations.build(cost, material)
            } else {
                city.fund_infrastructure(tick, cost, material, "orbital lift and deck contractors")
            };
            if !funded {
                return Err("Insufficient available cash or materials".into());
            }
            self.revision = revision;
            self.upper_decks.push(new);
            return self.command(pop, None, exchange, self.upper_decks.len());
        }
        if index > 0
            && request
                .as_ref()
                .is_some_and(|r| matches!(r.action, Action::Connect | Action::Launch))
        {
            return Err("Only the primary deck can launch or connect its habitat ring".into());
        }
        let mut local = self.level(index).unwrap().layout_copy();
        local.revision = self.revision;
        local.operations = self.operations.clone();
        let ctx = self.context(index);
        let mutate = request.as_ref().is_some_and(|r| !r.assess);
        let result = local.command_local(pop, request, exchange, &ctx);
        if result.is_ok() && mutate {
            self.revision = local.revision;
            self.operations = local.operations;
            let target = if index == 0 {
                self
            } else {
                &mut self.upper_decks[index - 1]
            };
            target.hulls = local.hulls;
            target.rooms = local.rooms;
            target.revision = local.revision;
        }
        result
    }
    fn command_local(
        &mut self,
        pop: &mut Population,
        request: Option<Request>,
        exchange: &mut operations::Exchange,
        context: &DeckContext,
    ) -> Result<Value, String> {
        let tick = pop.clock();
        let city = pop
            .management
            .as_mut()
            .filter(|c| c.founded)
            .ok_or("Found a settlement first")?;
        if let Some(req) = request {
            if req.payer.as_ref().is_some_and(|payer| payer != &city.id) {
                return Err("Paying settlement changed. Assess again.".into());
            }
            if req.revision != self.revision {
                return Err("Station changed. Refresh the deck.".into());
            }
            if let Action::Operate { ref order } = req.action {
                if !self.started() || self.hulls[0].ready > tick {
                    return Err("Commission the station before opening operations".into());
                }
                let (beds, air, water, power, free) = context.total(self, tick);
                let (capacity, limiting) = Self::capacity_limit(beds, air, water, power);
                let berths = context.berths(self, tick, power);
                let quote = self.operations.assess(city, order, exchange, berths)?;
                if req.assess {
                    return Ok(json!({
                        "revision":self.revision,"payer":city.id,
                        "payerName":if quote.from_city {city.name.as_str()} else {"Station account"},
                        "cost":quote.cost,"materials":0,"duration":quote.duration,"affordable":quote.affordable,
                        "availableCash":if quote.from_city {city.treasury.saturating_sub(city.committed)} else {self.operations.balance},
                        "availableMaterials":self.operations.materials(),"description":quote.description,
                        "forecast":{"beds":beds,"air":air,"water":water,"power":power,"free":free,"capacity":capacity,"limiting":limiting},
                        "placements":[]
                    }));
                }
                let revision = self.revision.checked_add(1).ok_or("Revision limit")?;
                self.operations
                    .approve(city, order, exchange, berths, tick)?;
                self.revision = revision;
            } else {
                let mut next = Self {
                    revision: self.revision,
                    hulls: self.hulls.clone(),
                    rooms: self.rooms.clone(),
                    operations: self.operations.clone(),
                    upper_decks: Vec::new(),
                    safety: safety::Safety::default(),
                };
                let (cost, material, duration) = match req.action {
                    Action::Launch if !self.started() => {
                        next = Self::starter(tick.saturating_add(LAUNCH.2));
                        LAUNCH
                    }
                    Action::Connect
                        if self.started()
                            && !self.expanded()
                            && self.hulls.iter().all(|h| h.ready <= tick) =>
                    {
                        next.connect(tick.saturating_add(40));
                        (18000, 90, 40)
                    }
                    Action::Extend { arm, kind }
                        if arm < 4
                            && kind < 3
                            && self.hulls.iter().filter(|h| h.arm < 4).count() < 32 =>
                    {
                        let end = self
                            .hulls
                            .iter()
                            .rev()
                            .find(|h| h.arm == arm)
                            .ok_or("Unknown port")?;
                        if end.ready > tick {
                            return Err("Wait for hull commissioning".into());
                        }
                        let quote = hull_price(HULLS.get(kind as usize).ok_or("Unknown hull")?.1);
                        next.hulls.push(Hull {
                            arm,
                            kind,
                            ready: tick.saturating_add(quote.2),
                        });
                        quote
                    }
                    Action::Install {
                        hull,
                        side,
                        row,
                        kind,
                    } => {
                        let &(_, w, l, ..) = ROOMS.get(kind).ok_or("Unknown facility")?;
                        let quote = price(w * l);
                        let r = Room {
                            hull,
                            side,
                            row,
                            kind,
                            ready: tick.saturating_add(quote.2),
                        };
                        if !self.fits(r, self.rooms.len()) || self.hulls[hull].ready > tick {
                            return Err("Choose an empty commissioned bay".into());
                        }
                        next.rooms.push(r);
                        quote
                    }
                    Action::BatchInstall {
                        district,
                        kind,
                        count,
                    } => {
                        if !self.started() || district > 3 || !(1..=32).contains(&count) {
                            return Err("Choose a district and 1 to 32 facilities".into());
                        }
                        let &(_, w, l, ..) = ROOMS.get(kind).ok_or("Unknown facility")?;
                        let (cost, material, duration) = price(w * l);
                        let mut installed = 0;
                        'modules: for (hull, h) in self.hulls.iter().enumerate() {
                            let zone = match h.arm {
                                4..=23 => 2,
                                26..=33 => 3,
                                _ => 1,
                            };
                            if h.ready > tick || (district != 0 && district != zone) {
                                continue;
                            }
                            for side in 0..2 {
                                for row in 0..HULLS[h.kind as usize].1 {
                                    let r = Room {
                                        hull,
                                        side,
                                        row,
                                        kind,
                                        ready: tick.saturating_add(duration),
                                    };
                                    if next.fits(r, next.rooms.len()) {
                                        next.rooms.push(r);
                                        installed += 1;
                                        if installed == count {
                                            break 'modules;
                                        }
                                    }
                                }
                            }
                        }
                        if installed != count {
                            return Err(format!(
                                "Only {installed} eligible bays fit this district plan"
                            ));
                        }
                        (
                            cost * u64::from(count),
                            material * u64::from(count),
                            duration,
                        )
                    }
                    Action::Remove { index } => {
                        if self.rooms.get(index).is_none_or(|r| r.ready > tick) {
                            return Err("Facility unavailable".into());
                        }
                        next.rooms.remove(index);
                        (0, 0, 0)
                    }
                    _ => return Err("No available hull port".into()),
                };
                next.revision = self.revision.checked_add(1).ok_or("Revision limit")?;
                let new_rooms = next.rooms.get(self.rooms.len()..).unwrap_or(&[]);
                let placements: Vec<_> = new_rooms
                    .iter()
                    .map(|r| [r.hull, r.side as usize, r.row as usize, r.kind])
                    .collect();
                if req
                    .expected_placements
                    .as_ref()
                    .is_some_and(|expected| expected != &placements)
                {
                    return Err("Placement changed. Assess the district again.".into());
                }
                if req.assess {
                    let (cash, materials, payer_name) = if self.operations.enabled {
                        (
                            self.operations.balance,
                            self.operations.materials(),
                            "Station account",
                        )
                    } else {
                        (
                            city.treasury.saturating_sub(city.committed),
                            city.economy.materials,
                            city.name.as_str(),
                        )
                    };
                    let affordable = cash >= cost && materials >= material;
                    let (beds, air, water, power, free) =
                        context.total(&next, tick.saturating_add(duration));
                    let (capacity, limiting) = Self::capacity_limit(beds, air, water, power);
                    return Ok(json!({
                        "revision":self.revision,"payer":city.id,"payerName":payer_name,
                        "cost":cost,"materials":material,"duration":duration,"affordable":affordable,
                        "availableCash":cash,"availableMaterials":materials,
                        "forecast":{"beds":beds,"air":air,"water":water,"power":power,"free":free,"capacity":capacity,"limiting":limiting},
                        "placements":new_rooms.iter().map(|r|json!({"hull":r.hull,"side":r.side,"row":r.row,"kind":r.kind})).collect::<Vec<_>>()
                    }));
                }
                let funded = if self.operations.enabled {
                    next.operations.build(cost, material)
                } else {
                    city.fund_infrastructure(tick, cost, material, "orbital contractors")
                };
                if !funded {
                    return Err("Insufficient available cash or materials".into());
                }
                *self = next;
            }
        }
        let preview = Self::starter(0);
        let layout: &Station = if self.started() { self } else { &preview };
        let (beds, air, water, power, total_free) = context.total(layout, tick);
        let free = if context.safety.safe(context.index) {
            layout.capacities(tick).4
        } else {
            0
        };
        let (capacity, limiting) = Self::capacity_limit(beds, air, water, power);
        let total_crew = if layout.revision > 0 {
            self.operations.crew_limit(capacity)
        } else {
            0
        };
        let allocation = context.allocation(layout, tick, total_crew as usize);
        let floor = Floor::new(layout);
        let crew = crew::roster(context, layout, tick, allocation);
        let (cash, materials, payer_name) = if self.operations.enabled {
            (
                self.operations.balance,
                self.operations.materials(),
                "Station account",
            )
        } else {
            (
                city.treasury.saturating_sub(city.committed),
                city.economy.materials,
                city.name.as_str(),
            )
        };
        let ops = self.operations.view(
            tick,
            context.berths(layout, tick, power),
            capacity,
            exchange,
            city,
        );
        Ok(
            json!({"safety":context.safety.view(context.others.len()+1,context.index,tick,context.blocked_beds(layout,tick)),"deckIndex":context.index,"deckCount":context.others.len()+1,"assignedCrew":allocation[context.index],"stationCrew":total_crew,"stationFree":total_free,"operations":ops,"aisleWidth":floor::AISLE_WIDTH,"sectorLength":HULLS[3].1,"positions":floor.positions,"passages":floor.passages,"ports":floor.ports,"expanded":layout.expanded(),"crew":crew.visible,"crewLocations":crew.locations,"tick":tick,"revision":layout.revision,"payer":city.id,"payerName":payer_name,"cash":cash,"materials":materials,
        "hulls":layout.hulls,"rooms":layout.rooms,"launch":LAUNCH,"beds":beds,"air":air,"power":power,"water":water,"free":free,"capacity":capacity,"limiting":limiting,
        "catalog":ROOMS.iter().map(|&(name,w,l,b,p,a,v)|json!([name,w,l,price(w*l),b,p,a,v])).collect::<Vec<_>>(),
        "shells":HULLS.iter().take(3).map(|&(name,len)|json!([name,len,hull_price(len)])).collect::<Vec<_>>() }),
        )
    }
}
