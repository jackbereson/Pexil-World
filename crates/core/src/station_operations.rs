use crate::management::City;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const MAX_SHIPS: usize = 16;
const MAX_CREW: u16 = 64;
const MAX_CASH: u64 = 1_000_000_000_000_000;
const MAX_STOCK: u64 = 1_000_000_000;
const DAILY_WAGE: u64 = 10;
const DATA_PRICE: u64 = 250;
const DATA_RESEARCH_TICKS: u64 = 180;
const RESEARCH_LIMIT: u64 = 24 * 1800;
const UNLOAD_STEPS: u8 = 2;

#[derive(Clone, Copy, Serialize, Deserialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Cargo {
    Material,
    Support,
}
impl Cargo {
    fn index(self) -> usize {
        match self {
            Self::Material => 0,
            Self::Support => 1,
        }
    }
    fn name(self) -> &'static str {
        match self {
            Self::Material => "construction materials",
            Self::Support => "life-support supplies",
        }
    }
    fn price(self) -> u64 {
        match self {
            Self::Material => 45,
            Self::Support => 30,
        }
    }
    fn stock(self, city: &City) -> u64 {
        match self {
            Self::Material => city.economy.materials,
            Self::Support => city.logistics.external_goods,
        }
    }
    fn stock_mut(self, city: &mut City) -> &mut u64 {
        match self {
            Self::Material => &mut city.economy.materials,
            Self::Support => &mut city.logistics.external_goods,
        }
    }
}
#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Order {
    Fund { amount: u64 },
    Charter { cargo: Cargo, quantity: u64 },
    Collect { cargo: Cargo, quantity: u64 },
    ExportData { quantity: u64 },
    SetCrewTarget { target: u16 },
}

#[derive(Clone, Serialize, Deserialize, PartialEq, Eq)]
struct Shipment {
    id: u64,
    source: String,
    cargo: Cargo,
    quantity: u64,
    arrival: u32,
    remaining: u8,
}

#[derive(Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct Operations {
    pub enabled: bool,
    crew_target: u16,
    pub balance: u64,
    contractors: u64,
    transferred: u64,
    shipping: u64,
    construction: u64,
    wages: u64,
    revenue: u64,
    data: u64,
    data_produced: u64,
    data_exported: u64,
    stock: [u64; 2],
    received: [u64; 2],
    dispatched: [u64; 2],
    consumed: [u64; 2],
    next: u64,
    ships: Vec<Shipment>,
}

pub struct Exchange {
    pub orbital: [u64; 2],
    pub research_ticks: u64,
    pub flight: u32,
}
pub struct Quote {
    pub cost: u64,
    pub from_city: bool,
    pub duration: u32,
    pub affordable: bool,
    pub description: String,
}

impl Operations {
    pub fn funds(&self) -> i64 {
        (self.balance + self.contractors) as i64
    }
    pub fn materials(&self) -> u64 {
        self.stock[0]
    }
    pub fn crew_limit(&self, capacity: i32) -> i32 {
        if !self.enabled {
            return capacity.clamp(0, 12);
        }
        let crew = u64::try_from(capacity.max(0))
            .unwrap_or(0)
            .min(u64::from(self.crew_target));
        crew.min(self.stock[1]).min(self.balance / DAILY_WAGE) as i32
    }
    pub fn can_build(&self, cost: u64, material: u64) -> bool {
        self.balance >= cost && self.stock[0] >= material
    }
    pub fn build(&mut self, cost: u64, material: u64) -> bool {
        if !self.can_build(cost, material) {
            return false;
        }
        self.balance -= cost;
        self.contractors += cost;
        self.construction += cost;
        self.stock[0] -= material;
        self.consumed[0] += material;
        true
    }
    pub fn assess(
        &self,
        city: &City,
        order: &Order,
        exchange: &Exchange,
        berths: usize,
    ) -> Result<Quote, String> {
        match *order {
            Order::Fund { amount } => {
                if amount == 0
                    || self
                        .transferred
                        .checked_add(self.revenue)
                        .and_then(|n| n.checked_add(amount))
                        .is_none_or(|n| n > MAX_CASH)
                {
                    return Err(
                        "Choose a positive transfer within the station account limit".into(),
                    );
                }
                Ok(Quote {
                    cost: amount, from_city: true, duration: 0,
                    affordable: city.treasury.saturating_sub(city.committed) >= amount,
                    description: format!("Transfer ${amount} from {} into the station account. Construction and operations will use station reserves.", city.name),
                })
            }
            Order::SetCrewTarget { target } => {
                if !self.enabled || target > MAX_CREW {
                    return Err("Activate operations and choose a crew target from 0 to 64".into());
                }
                Ok(Quote { cost:0,from_city:false,duration:0,affordable:true,
                    description:format!("Set the scheduled crew target to {target}. Actual duty remains limited by installed life support, delivered supplies and available payroll.") })
            }
            Order::ExportData { quantity } => {
                if !self.enabled || !(1..=100).contains(&quantity) {
                    return Err("Choose 1 to 100 research data units".into());
                }
                let cost = quantity * DATA_PRICE;
                let ticks = quantity * DATA_RESEARCH_TICKS;
                let available =
                    RESEARCH_LIMIT.saturating_sub(exchange.research_ticks) / DATA_RESEARCH_TICKS;
                Ok(Quote {
                    cost, from_city:true, duration:0,
                    affordable:self.data>=quantity && available>=quantity &&
                        self.transferred.checked_add(self.revenue).and_then(|n|n.checked_add(cost)).is_some_and(|n|n<=MAX_CASH) &&
                        city.treasury.saturating_sub(city.committed)>=cost,
                    description:format!("Sell {quantity} research data units to {} for ${cost}. The campaign gains {ticks} research ticks. Remaining research demand: {available} units.",city.name)
                })
            }
            Order::Charter { cargo, quantity } | Order::Collect { cargo, quantity } => {
                if !self.enabled {
                    return Err("Fund the station account first".into());
                }
                if !(1..=100).contains(&quantity)
                    || self.ships.len() >= MAX_SHIPS
                    || self.dispatched[cargo.index()]
                        .checked_add(quantity)
                        .is_none_or(|n| n > MAX_STOCK)
                {
                    return Err(
                        "Choose 1 to 100 units within the shipment and inventory limits".into(),
                    );
                }
                if berths == 0 {
                    return Err("Commission a powered dock desk before dispatching cargo".into());
                }
                let charter = matches!(order, Order::Charter { .. });
                let (cost, available, duration, source) = if charter {
                    (
                        quantity * cargo.price() + 1000 * u64::from(exchange.flight).div_ceil(3600),
                        cargo.stock(city),
                        exchange.flight,
                        city.name.as_str(),
                    )
                } else {
                    (
                        0,
                        exchange.orbital[cargo.index()],
                        60,
                        "Earth orbital stock",
                    )
                };
                Ok(Quote {
                    cost, from_city:false, duration,
                    affordable:self.balance >= cost && available >= quantity,
                    description: format!("Dispatch {quantity} units of {} from {source}. Flight {}s, followed by berth queue and two unloading steps (6s each). Available at source: {available}.",cargo.name(),duration/10),
                })
            }
        }
    }
    pub fn approve(
        &mut self,
        city: &mut City,
        order: &Order,
        exchange: &mut Exchange,
        berths: usize,
        tick: u32,
    ) -> Result<(), String> {
        let quote = self.assess(city, order, exchange, berths)?;
        if !quote.affordable {
            return Err("Insufficient funds or cargo at source".into());
        }
        match *order {
            Order::Fund { amount } => {
                let initial = city
                    .economy
                    .initial_total
                    .checked_sub(amount as i64)
                    .ok_or("Ledger limit")?;
                city.treasury -= amount;
                city.economy.initial_total = initial;
                city.economy
                    .post(tick, "treasury", "orbital station account", amount);
                city.revision += 1;
                self.balance += amount;
                self.transferred += amount;
                if !self.enabled {
                    self.crew_target = 12;
                }
                self.enabled = true;
            }
            Order::SetCrewTarget { target } => self.crew_target = target,
            Order::ExportData { quantity } => {
                let initial = city
                    .economy
                    .initial_total
                    .checked_sub(quote.cost as i64)
                    .ok_or("Ledger limit")?;
                city.treasury -= quote.cost;
                city.economy.initial_total = initial;
                city.economy
                    .post(tick, "treasury", "station research contract", quote.cost);
                city.revision += 1;
                exchange.research_ticks += quantity * DATA_RESEARCH_TICKS;
                self.data -= quantity;
                self.data_exported += quantity;
                self.balance += quote.cost;
                self.revenue += quote.cost;
            }
            Order::Charter { cargo, quantity } | Order::Collect { cargo, quantity } => {
                let arrival = tick
                    .checked_add(quote.duration)
                    .ok_or("Flight exceeds time limit")?;
                let charter = matches!(order, Order::Charter { .. });
                let source = if charter {
                    let treasury = city
                        .treasury
                        .checked_add(quote.cost)
                        .ok_or("Treasury limit")?;
                    let initial = city
                        .economy
                        .initial_total
                        .checked_add(quote.cost as i64)
                        .ok_or("Ledger limit")?;
                    *cargo.stock_mut(city) -= quantity;
                    city.treasury = treasury;
                    city.economy.initial_total = initial;
                    city.economy
                        .post(tick, "orbital station account", "treasury", quote.cost);
                    city.revision += 1;
                    self.balance -= quote.cost;
                    self.shipping += quote.cost;
                    city.name.clone()
                } else {
                    exchange.orbital[cargo.index()] -= quantity;
                    "Earth orbital stock".to_owned()
                };
                self.next += 1;
                self.dispatched[cargo.index()] += quantity;
                self.ships.push(Shipment {
                    id: self.next,
                    source,
                    cargo,
                    quantity,
                    arrival,
                    remaining: UNLOAD_STEPS,
                });
                self.ships.sort_by_key(|s| (s.arrival, s.id));
            }
        }
        Ok(())
    }
    pub fn advance(&mut self, tick: u32, berths: usize, capacity: i32, lab_staff: u64) {
        if !self.enabled || !tick.is_multiple_of(60) {
            return;
        }
        for ship in self
            .ships
            .iter_mut()
            .filter(|s| s.arrival <= tick)
            .take(berths)
        {
            ship.remaining -= 1;
        }
        self.ships.retain(|s| {
            if s.remaining != 0 {
                return true;
            }
            self.stock[s.cargo.index()] += s.quantity;
            self.received[s.cargo.index()] += s.quantity;
            false
        });
        if tick.is_multiple_of(3600) {
            let crew = self.crew_limit(capacity) as u64;
            let wages = crew * DAILY_WAGE;
            self.stock[1] -= crew;
            self.consumed[1] += crew;
            self.balance -= wages;
            self.contractors += wages;
            self.wages += wages;
            let produced = lab_staff.min(crew).min(self.stock[0]);
            self.stock[0] -= produced;
            self.consumed[0] += produced;
            self.data += produced;
            self.data_produced += produced;
        }
    }
    pub fn view(
        &self,
        tick: u32,
        berths: usize,
        capacity: i32,
        exchange: &Exchange,
        city: &City,
    ) -> Value {
        let mut slots = berths;
        let ships:Vec<_>=self.ships.iter().map(|s| {
            let status=if s.arrival>tick { "flight" } else if slots>0 { slots-=1; "unloading" } else { "waiting" };
            json!({"id":s.id,"source":s.source,"cargo":s.cargo,"quantity":s.quantity,"arrival":s.arrival,"remaining":s.remaining*6,"status":status})
        }).collect();
        let target = if self.enabled { self.crew_target } else { 12 };
        let demand = capacity.clamp(0, i32::from(target)) as u64;
        json!({"enabled":self.enabled,"balance":self.balance,"transferred":self.transferred,
            "shipping":self.shipping,"construction":self.construction,"wages":self.wages,
            "materials":self.stock[0],"supplies":self.stock[1],"received":self.received,"consumed":self.consumed,
            "crewTarget":target,"demand":demand,"dailyWages":demand*DAILY_WAGE,"reserveDays":self.stock[1].checked_div(demand),
            "berths":berths,"ships":ships,"orbitalMaterials":exchange.orbital[0],"orbitalSupplies":exchange.orbital[1],
            "researchData":self.data,"researchProduced":self.data_produced,"researchExported":self.data_exported,"revenue":self.revenue,
            "researchDemand":RESEARCH_LIMIT.saturating_sub(exchange.research_ticks)/DATA_RESEARCH_TICKS,
            "sourceMaterials":city.economy.materials,"sourceSupplies":city.logistics.external_goods,
            "sourceFunding":city.treasury.saturating_sub(city.committed),"sourceName":city.name})
    }
    pub fn valid_or_default(&self, tick: u32) -> bool {
        if self.enabled {
            self.valid(tick)
        } else {
            self == &Self::default()
        }
    }
    pub fn valid(&self, tick: u32) -> bool {
        if !self.enabled || self.crew_target > MAX_CREW {
            return false;
        }
        if self
            .transferred
            .checked_add(self.revenue)
            .is_none_or(|n| n > MAX_CASH)
            || self.data.checked_add(self.data_exported) != Some(self.data_produced)
            || self.data_produced > self.consumed[0]
            || self.data_exported.checked_mul(DATA_PRICE) != Some(self.revenue)
            || self.ships.len() > MAX_SHIPS
            || self.next > MAX_STOCK * 2
            || self
                .balance
                .checked_add(self.contractors)
                .and_then(|n| n.checked_add(self.shipping))
                != self.transferred.checked_add(self.revenue)
            || self.construction.checked_add(self.wages) != Some(self.contractors)
            || self.dispatched.iter().any(|&n| n > MAX_STOCK)
        {
            return false;
        }
        let mut pending = [0u64; 2];
        let mut ids = std::collections::BTreeSet::new();
        for ship in &self.ships {
            if !(1..=100).contains(&ship.quantity)
                || !(1..=UNLOAD_STEPS).contains(&ship.remaining)
                || ship.id == 0
                || ship.id > self.next
                || !ids.insert(ship.id)
                || ship.arrival > tick.saturating_add(43200)
                || ship.source.is_empty()
            {
                return false;
            }
            pending[ship.cargo.index()] += ship.quantity;
        }
        if !self
            .ships
            .windows(2)
            .all(|w| (w[0].arrival, w[0].id) < (w[1].arrival, w[1].id))
        {
            return false;
        }
        (0..2).all(|i| {
            self.stock[i].checked_add(self.consumed[i]) == Some(self.received[i])
                && self.received[i].checked_add(pending[i]) == Some(self.dispatched[i])
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn dock_queue_waits_for_berths_and_unloads_exactly_once() {
        let mut ops = Operations {
            enabled: true,
            balance: 1000,
            transferred: 1000,
            dispatched: [30, 0],
            next: 2,
            ships: vec![
                Shipment {
                    id: 1,
                    source: "Earth".into(),
                    cargo: Cargo::Material,
                    quantity: 10,
                    arrival: 60,
                    remaining: 2,
                },
                Shipment {
                    id: 2,
                    source: "Earth".into(),
                    cargo: Cargo::Material,
                    quantity: 20,
                    arrival: 60,
                    remaining: 2,
                },
            ],
            ..Default::default()
        };
        ops.advance(60, 0, 12, 0);
        assert_eq!(ops.materials(), 0);
        ops.advance(120, 1, 12, 0);
        assert_eq!(ops.materials(), 0);
        ops.advance(180, 1, 12, 0);
        assert_eq!(ops.materials(), 10);
        assert_eq!(ops.ships.len(), 1);
        ops.advance(240, 1, 12, 0);
        assert_eq!(ops.materials(), 10);
        ops.advance(300, 1, 12, 0);
        ops.advance(360, 1, 12, 0);
        assert_eq!(ops.materials(), 30);
        assert!(ops.valid(360));
        assert!(ops.ships.is_empty());
    }
}
