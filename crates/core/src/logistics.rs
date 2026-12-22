//! Conserved inventory and cargo reservations on the authoritative road network.
use crate::management::{City, Status, Work};
use crate::roads::Network;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

pub const FREIGHT_BASE: usize = 100_000;
pub fn freight_vehicle(index: usize) -> usize { FREIGHT_BASE + 3 * index }
pub const MATERIAL_PRICE: u64 = 10;
// At full attendance a workshop makes twenty goods per worker-day, with a
// 120-credit wage. Goods made from ten-credit recovered material need a
// wholesale price above sixteen credits to cover that real production cost.
pub const GOODS_PRICE: u64 = 18;
pub const GOODS_RETAIL_PRICE: u64 = 40;
pub const COMMERCIAL_SERVICE_PRICE: u64 = 15;
pub const RAW_PRICE: u64 = 2;
const BLOCKED_ROUTE_REASSESS_TICKS: u32 = 7 * 3600;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Commodity {
    Material,
    Goods,
    Raw,
    Waste,
}

#[cfg(test)]
mod fiscal_tests {
    use super::*;

    #[test]
    fn municipal_working_capital_is_limited_by_actual_operating_surplus() {
        let mut kinds = [-1; 144];
        kinds[0] = 1;
        let mut city = City::new("fiscal-test".into(), true, &kinds, vec![1; 144], vec![false; 144], vec![0; crate::plan::segments(12)]).unwrap();
        city.open_businesses(0);
        city.economy.employers = 100_000;
        city.logistics.businesses.get_mut(&0).unwrap().balance = 0;
        city.strategy.history = (1..=30).map(|day| crate::strategy::Day {
            tick: day * 3600, residents: 96, housing: 48, occupied: 48, employed: 48,
            service_percent: 100, satisfaction: 70, pollution: 0, treasury: city.treasury,
            committed: 0, income: 0, expenses: 10_000, debt: 0,
        }).collect();
        let treasury = city.treasury;
        city.reinvest_private_income(30 * 3600, &BTreeMap::new());
        assert_eq!(city.treasury, treasury);
        assert_eq!(city.logistics.businesses[&0].balance, 0);
        for day in &mut city.strategy.history { day.income = 3_000; }
        city.reinvest_private_income(30 * 3600, &BTreeMap::new());
        assert_eq!(city.treasury, treasury - 3_000);
        assert_eq!(city.logistics.businesses[&0].balance, 3_000);
    }

    fn disconnect_node(net: &mut Network, node: usize) {
        for junction in &mut net.nodes { junction.outgoing.retain(|&edge| net.links[edge].to != node); }
        net.nodes[node].incoming.clear();
    }

    #[test]
    fn unreachable_private_shipments_return_inventory_and_escrow() {
        let mut kinds = [-1; 144];
        kinds[0] = 3;
        kinds[2] = 1;
        let mut city = City::new("blocked-order".into(), true, &kinds, vec![1; 144], vec![false; 144], vec![0; crate::plan::segments(12)]).unwrap();
        city.open_businesses(0);
        city.logistics.external_goods = 0;
        city.logistics.raw = 0;
        city.economy.materials = 0;
        let workshop = city.logistics.businesses.get_mut(&0).unwrap();
        workshop.goods = 100;
        workshop.raw = 0;
        workshop.material = 0;
        let buyer = city.logistics.businesses.get_mut(&2).unwrap();
        buyer.goods = 0;
        buyer.balance = 2_000;
        let mut net = Network::new(12);
        city.prepare_cargo(60, 12, &net, |_| true);
        assert_eq!(city.logistics.active_shipments.len(), 1);
        assert_eq!(city.logistics.escrow, 80 * GOODS_PRICE);
        let destination = city.site_node(2, 12);
        disconnect_node(&mut net, destination);
        city.prepare_cargo(60 + BLOCKED_ROUTE_REASSESS_TICKS, 12, &net, |_| true);
        assert!(city.logistics.active_shipments.is_empty());
        assert_eq!(city.logistics.shipments[0].state, CargoState::Cancelled);
        assert_eq!(city.logistics.businesses[&0].goods, 100);
        assert_eq!(city.logistics.businesses[&2].balance, 2_000);
        assert_eq!(city.logistics.escrow, 0);
    }

    #[test]
    fn congested_construction_load_uses_an_available_stocked_supplier() {
        let mut kinds = [-1; 144];
        kinds[0] = 3;
        kinds[4] = 3;
        let mut city = City::new("construction-source".into(), true, &kinds, vec![1; 144], vec![false; 144], vec![0; crate::plan::segments(12)]).unwrap();
        city.open_businesses(0);
        city.logistics.raw = 0;
        city.economy.materials = 0;
        city.logistics.businesses.get_mut(&0).unwrap().material = 0;
        city.logistics.businesses.get_mut(&4).unwrap().material = 20;
        let origin = city.site_node(0, 12);
        let alternate = city.site_node(4, 12);
        let destination = city.site_node(8, 12);
        assert_ne!(origin, alternate);
        let net = Network::new(12);
        city.logistics.reserve(Shipment {
            id: 0, commodity: Commodity::Material, quantity: 20, seller: Some(0), buyer: None,
            project: Some(1), waste_site: None, origin, destination, state: CargoState::Blocked,
            payment: 20 * MATERIAL_PRICE, created: 0, departed: None, delivered: None,
        });
        let treasury = city.treasury;
        city.prepare_cargo(BLOCKED_ROUTE_REASSESS_TICKS - 1, 12, &net, |node| node != origin);
        assert_eq!(city.logistics.shipments[0].seller, Some(0));
        city.prepare_cargo(BLOCKED_ROUTE_REASSESS_TICKS, 12, &net, |_| false);
        assert_eq!(city.logistics.shipments[0].seller, Some(0));
        city.prepare_cargo(BLOCKED_ROUTE_REASSESS_TICKS, 12, &net, |node| node != origin);
        let shipment = &city.logistics.shipments[0];
        assert_eq!(shipment.seller, Some(4));
        assert_eq!(shipment.origin, alternate);
        assert_eq!(shipment.quantity, 20);
        assert_eq!(shipment.payment, 20 * MATERIAL_PRICE);
        assert_eq!(shipment.state, CargoState::Reserved);
        assert_eq!(city.logistics.businesses[&0].material, 20);
        assert_eq!(city.logistics.businesses[&4].material, 0);
        assert_eq!(city.treasury, treasury);
    }

    #[test]
    fn blocked_waste_is_reassigned_to_a_reachable_plant_without_recreating_cargo() {
        let mut city = City::new("waste-route".into(), true, &[-1; 144], vec![1; 144], vec![false; 144], vec![0; crate::plan::segments(12)]).unwrap();
        for site in [2, 36] {
            city.utilities.waste.facilities.insert(site, crate::utilities::WasteFacility { site, capacity: 64, stock: 0, processed: 0 });
        }
        city.utilities.waste.stored[0] = 64;
        let mut net = Network::new(12);
        city.prepare_waste(60, 12, &net);
        assert_eq!(city.logistics.active_shipments.len(), 1);
        let shipment = &city.logistics.shipments[0];
        let id = shipment.id;
        let origin = shipment.origin;
        assert_eq!(shipment.waste_site, Some(2));
        let destination = shipment.destination;
        disconnect_node(&mut net, destination);
        city.prepare_waste(120, 12, &net);
        assert_eq!(city.logistics.active_shipments.len(), 1);
        let shipment = &city.logistics.shipments[0];
        assert_eq!(shipment.id, id);
        assert_eq!(shipment.quantity, 64);
        assert_eq!(shipment.origin, origin);
        assert_eq!(shipment.waste_site, Some(36));
        assert_eq!(shipment.state, CargoState::Reserved);
        assert_eq!(city.utilities.waste.stored[0], 0);
    }

    #[test]
    fn profitable_workshops_reinvest_private_surplus_without_municipal_funding() {
        let mut kinds = [-1; 144];
        kinds[0] = 3;
        kinds[1] = 1;
        let mut city = City::new("private-dividends".into(), true, &kinds, vec![1; 144], vec![false; 144], vec![0; crate::plan::segments(12)]).unwrap();
        city.open_businesses(0);
        city.logistics.businesses.get_mut(&0).unwrap().balance = 100_000;
        city.logistics.businesses.get_mut(&1).unwrap().balance = 0;
        city.economy.employers = 100_000;
        city.economy.landlords = 0;
        city.economy.shops = 0;
        city.economy.contractors = 0;
        let treasury = city.treasury;
        city.reinvest_private_income(3600, &BTreeMap::new());
        assert_eq!(city.treasury, treasury);
        assert_eq!(city.logistics.businesses[&0].balance, 94_000);
        assert_eq!(city.logistics.businesses[&1].balance, 6_000);
        assert_eq!(city.economy.employers, 100_000);
    }

    #[test]
    fn private_working_capital_reaches_all_firms_with_equal_need() {
        let mut kinds = [-1; 144];
        kinds[0] = 1;
        kinds[1] = 1;
        let mut city = City::new("working-capital".into(), true, &kinds, vec![1; 144], vec![false; 144], vec![0; crate::plan::segments(12)]).unwrap();
        city.open_businesses(0);
        for business in city.logistics.businesses.values_mut() { business.balance = 0; }
        city.economy.employers = 103_000;
        city.economy.landlords = 0;
        city.economy.shops = 0;
        city.economy.contractors = 0;
        let treasury = city.treasury;
        city.reinvest_private_income(3600, &BTreeMap::new());
        assert_eq!(city.treasury, treasury);
        assert_eq!(city.logistics.businesses[&0].balance, 1_500);
        assert_eq!(city.logistics.businesses[&1].balance, 1_500);
        assert_eq!(city.economy.employers, 100_000);
    }

    #[test]
    fn recycling_uses_only_material_surplus_while_construction_awaits_delivery() {
        let mut kinds = [-1; 144];
        kinds[0] = 3;
        let mut city = City::new("recycling-reserve".into(), true, &kinds, vec![1; 144], vec![false; 144], vec![0; crate::plan::segments(12)]).unwrap();
        city.open_businesses(0);
        city.logistics.raw = 0;
        let directive: crate::management::Directive = serde_json::from_value(serde_json::json!({
            "area":{"id":"free-placement","name":"New homes","polygon":[[-250,-250],[350,-250],[350,350],[-250,350]]},
            "family":"residential","target":6,"levels":1,"budget":500000,"priority":3,
            "reserve_service":false,"zone":[1],"roads":[],"road_mode":0
        })).unwrap();
        let proposal = city.assess(directive, 12, 0).unwrap();
        assert!(proposal.blockers.is_empty(), "{:?}", proposal.blockers);
        city.approve(proposal, 12, 0, crate::management::Metrics::default()).unwrap();
        let needed = city.plans.iter().flat_map(|plan| &plan.projects)
            .map(|project| project.material_needed()).sum::<u64>();
        assert!(needed > 0);
        city.economy.materials = needed;
        let workshop = city.logistics.businesses.get_mut(&0).unwrap();
        workshop.raw = 0;
        workshop.material = 30;
        workshop.goods = 0;
        city.produce(&BTreeMap::from([(0, 3600)]));
        assert_eq!(city.logistics.businesses[&0].goods, 30);
        assert_eq!(city.economy.materials, needed);
        assert_eq!(city.logistics.businesses[&0].material, 0);
        assert_eq!(city.logistics.material_consumed, 30);
    }

    #[test]
    fn recycled_workshops_do_not_trade_each_others_production_buffer() {
        let mut kinds = [-1; 144];
        kinds[0] = 3;
        kinds[1] = 3;
        let mut city = City::new("recycled-inputs".into(), true, &kinds, vec![1; 144], vec![false; 144], vec![0; crate::plan::segments(12)]).unwrap();
        city.open_businesses(0);
        city.logistics.raw = 0;
        city.economy.materials = 0;
        for business in city.logistics.businesses.values_mut() {
            business.raw = 0;
            business.material = 100;
            business.workers = 12;
            business.balance = 5_000;
        }
        let net = Network::new(12);
        city.prepare_cargo(60, 12, &net, |_| true);
        assert!(city.logistics.active_shipments.is_empty());
        city.logistics.businesses.get_mut(&0).unwrap().material = 300;
        city.prepare_cargo(120, 12, &net, |_| true);
        let shipments: Vec<_> = city.logistics.active_shipments.iter()
            .map(|&id| &city.logistics.shipments[id]).collect();
        assert_eq!(shipments.len(), 1);
        assert_eq!(shipments[0].quantity, 60);
        assert_eq!(shipments[0].seller, Some(0));
        assert_eq!(shipments[0].buyer, Some(1));
        assert_eq!(city.logistics.businesses[&0].material, 240);
    }

    #[test]
    fn locally_stocked_material_is_paid_to_the_local_supplier() {
        let mut kinds = [-1; 144];
        kinds[0] = 3;
        let mut city = City::new("local-material".into(), true, &kinds, vec![1; 144], vec![false; 144], vec![0; crate::plan::segments(12)]).unwrap();
        city.open_businesses(0);
        city.logistics.raw = 0;
        city.economy.materials = 128;
        let workshop = city.logistics.businesses.get_mut(&0).unwrap();
        workshop.raw = 0;
        workshop.material = 0;
        workshop.workers = 4;
        workshop.balance = 2_000;
        let treasury = city.treasury;
        let contractors = city.economy.contractors;
        let net = Network::new(12);
        city.prepare_cargo(60, 12, &net, |_| true);
        let shipment = city.logistics.shipments.last().unwrap().clone();
        assert_eq!(shipment.commodity, Commodity::Material);
        assert_eq!(shipment.seller, None);
        assert_eq!(shipment.buyer, Some(0));
        assert_eq!(shipment.quantity, 128);
        assert_eq!(city.economy.materials, 0);
        assert_eq!(city.logistics.escrow, shipment.payment);
        city.receive_cargo(shipment.id, 120);
        city.receive_cargo(shipment.id, 120);
        assert_eq!(city.logistics.businesses[&0].material, 128);
        assert_eq!(city.logistics.businesses[&0].balance, 2_000 - shipment.payment);
        assert_eq!(city.economy.contractors, contractors + shipment.payment);
        assert_eq!(city.logistics.external_cash, 0);
        assert_eq!(city.logistics.escrow, 0);
        assert_eq!(city.treasury, treasury);

        city.logistics.raw = 128;
        city.prepare_cargo(180, 12, &net, |_| true);
        let import = city.logistics.shipments.last().unwrap().clone();
        assert_eq!(import.commodity, Commodity::Raw);
        assert_eq!(import.quantity, 128);
        city.receive_cargo(import.id, 240);
        assert_eq!(city.logistics.external_cash, import.payment);
        assert_eq!(city.logistics.businesses[&0].raw, 128);
        assert_eq!(city.economy.contractors, contractors + shipment.payment);
        assert_eq!(city.logistics.escrow, 0);
        assert_eq!(city.treasury, treasury);
    }
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BusinessKind {
    Workshop,
    Warehouse,
    Market,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Business {
    pub site: usize,
    pub kind: BusinessKind,
    pub balance: u64,
    pub material: u64,
    pub goods: u64,
    pub raw: u64,
    pub workers: u32,
    pub produced: u64,
    pub sold: u64,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CargoState {
    Reserved,
    Blocked,
    InTransit,
    Delivered,
    Cancelled,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Shipment {
    pub id: usize,
    pub commodity: Commodity,
    pub quantity: u64,
    pub seller: Option<usize>,
    pub buyer: Option<usize>,
    pub project: Option<u64>,
    pub waste_site: Option<usize>,
    pub origin: usize,
    pub destination: usize,
    pub state: CargoState,
    pub payment: u64,
    pub created: u32,
    pub departed: Option<u32>,
    pub delivered: Option<u32>,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Logistics {
    pub businesses: BTreeMap<usize, Business>,
    pub shipments: Vec<Shipment>,
    pub active_shipments: BTreeSet<usize>,
    pub delivered_shipments: usize,
    pub raw: u64,
    pub external_goods: u64,
    pub external_cash: u64,
    pub escrow: u64,
    pub private_escrow: u64,
    pub private_spent: u64,
    pub material_produced: u64,
    pub material_consumed: u64,
    pub material_recycled: u64,
    pub goods_produced: u64,
    pub goods_sold: u64,
    pub raw_consumed: u64,
}
impl Logistics {
    pub fn new() -> Self {
        Self {
            businesses: BTreeMap::new(),
            shipments: vec![],
            active_shipments: BTreeSet::new(),
            delivered_shipments: 0,
            raw: 100_000,
            external_goods: 50_000,
            external_cash: 0,
            escrow: 0,
            private_escrow: 0,
            private_spent: 0,
            material_produced: 0,
            material_consumed: 0,
            material_recycled: 0,
            goods_produced: 0,
            goods_sold: 0,
            raw_consumed: 0,
        }
    }
    fn reserve(&mut self, mut shipment: Shipment) {
        self.active_shipments.insert(self.shipments.len());
        shipment.id = self.shipments.last().map_or(FREIGHT_BASE, |previous| previous.id + 3);
        self.shipments.push(shipment);
    }
    fn shipment_index(&self, id: usize) -> Option<usize> {
        self.shipments.binary_search_by_key(&id, |shipment| shipment.id).ok()
    }
    /// Keep every in-flight or reserved shipment and the most recent completed
    /// history. The stored IDs stay strictly increasing across save and reload.
    pub(crate) fn prune_retired_shipments(&mut self) -> Option<Vec<(usize, usize)>> {
        const RECENT: usize = 4096;
        if self.shipments.len() <= RECENT * 2 { return None; }
        let keep_from = self.shipments.len() - RECENT;
        let mut index = 0;
        let mut kept = 0;
        let mut moving = vec![];
        self.shipments.retain(|shipment| {
            let keep = index >= keep_from || Self::active(shipment);
            if keep {
                if shipment.state == CargoState::InTransit {
                    moving.push((freight_vehicle(index), freight_vehicle(kept)));
                }
                kept += 1;
            }
            index += 1;
            keep
        });
        self.active_shipments = self.shipments.iter().enumerate()
            .filter_map(|(id, shipment)| Self::active(shipment).then_some(id)).collect();
        Some(moving)
    }
    fn active(shipment: &Shipment) -> bool {
        !matches!(
            shipment.state,
            CargoState::Delivered | CargoState::Cancelled
        )
    }
}
/// Cities usually have a single connected road network. Reuse each strongly
/// connected component's exact directed reachability across cargo orders.
struct CargoRoutes<'a> {
    net: &'a Network,
    components: Vec<Option<usize>>,
    reachable: Vec<Vec<bool>>,
}
impl<'a> CargoRoutes<'a> {
    fn new(net: &'a Network) -> Self {
        Self { net, components: vec![None; net.nodes.len()], reachable: Vec::new() }
    }
    fn can_reach(&mut self, origin: usize, destination: usize) -> bool {
        if origin >= self.net.nodes.len() || destination >= self.net.nodes.len() { return false; }
        if origin == destination { return true; }
        if self.net.nodes[origin].outgoing.is_empty() || self.net.nodes[destination].incoming.is_empty() { return false; }
        let component = if let Some(component) = self.components[origin] { component } else {
            let forward = self.net.reachable(origin, false);
            let backward = self.net.reachable(origin, true);
            let component = self.reachable.len();
            for (id, (&from, to)) in forward.iter().zip(backward).enumerate() {
                if from && to { self.components[id] = Some(component); }
            }
            self.reachable.push(forward);
            component
        };
        self.reachable[component][destination]
    }
}

impl City {
    // Reservations have already left supplier inventory. Count all cargo,
    // including blocked trucks, before recommending another workshop.
    pub(crate) fn construction_shortfall(&self) -> u64 {
        let needed = self
            .plans
            .iter()
            .flat_map(|plan| &plan.projects)
            .filter(|p| matches!(p.status, Status::Queued | Status::Blocked))
            .map(|p| p.material_needed())
            .sum::<u64>();
        if needed <= self.economy.materials {
            return 0;
        }
        let stored = self.logistics.businesses.values().map(|b| b.material).sum::<u64>();
        let reserved = self
            .logistics
            .active_shipments
            .iter()
            .map(|&id| &self.logistics.shipments[id])
            .filter(|s| s.commodity == Commodity::Material)
            .map(|s| s.quantity)
            .sum::<u64>();
        needed.saturating_sub(self.economy.materials + stored + reserved)
    }

    pub fn open_businesses(&mut self, tick: u32) {
        for (site, lot) in self.sites.iter().enumerate() {
            if self.logistics.businesses.contains_key(&site)
                || self.utilities.waste.facilities.contains_key(&site)
                || self.services.facilities.contains_key(&site)
            {
                continue;
            }
            let kind = match lot.kind {
                0 if self.specializations.facilities.get(&site).is_some_and(|f| matches!(f.operation.as_str(),"mixed_use"|"inn")) => BusinessKind::Market,
                1 => BusinessKind::Market,
                3 => BusinessKind::Workshop,
                10 => BusinessKind::Warehouse,
                _ => continue,
            };
            let balance = self.economy.employers.min(100_000);
            self.economy.employers -= balance;
            self.economy
                .post(tick, "employers", &format!("business/{site}"), balance);
            let material = if kind == BusinessKind::Warehouse && !self.greenfield {
                let quantity = self.economy.materials.min(100);
                self.economy.materials -= quantity;
                quantity
            } else {
                0
            };
            let goods = if kind == BusinessKind::Market && self.specializations.facilities.get(&site).is_none_or(|f|crate::specialized::consumer_market(&f.operation)) {
                let quantity = self.logistics.external_goods.min(80);
                self.logistics.external_goods -= quantity;
                quantity
            } else {
                0
            };
            self.logistics.businesses.insert(
                site,
                Business {
                    site,
                    kind,
                    balance,
                    material,
                    goods,
                    raw: 0,
                    workers: 0,
                    produced: 0,
                    sold: 0,
                },
            );
        }
    }

    /// Reinvest actual private income in operating employers. Landlords, retailers
    /// and contractors otherwise accumulate all circulating cash indefinitely.
    /// Payroll reserves are funded by those balances first. When private
    /// liquidity is exhausted, the city can invest uncommitted funds while
    /// retaining a month of operating expenses and an emergency reserve.
    pub fn reinvest_private_income(&mut self, tick: u32, attendance: &BTreeMap<usize, u64>) {
        const OPERATING_RESERVE: u64 = 100_000;
        let operating_buffer = |business: &Business| {
            let worked = attendance.get(&business.site).copied().unwrap_or(0);
            let payroll = worked * 120 / crate::traffic::HALF_DAY as u64;
            (payroll * 7).max(6000)
        };
        let needs: Vec<_> = self.logistics.businesses.values()
            .filter(|business| self.utilities.coverage[business.site].supplied())
            .filter_map(|business| {
                let amount = operating_buffer(business).saturating_sub(business.balance);
                (amount > 0).then_some((business.site, amount))
            })
            .collect();
        let target = OPERATING_RESERVE + needs.iter().map(|&(_, amount)| amount).sum::<u64>();
        let mut needed = target.saturating_sub(self.economy.employers);
        for (source, balance) in [
            ("landlords", self.economy.landlords),
            ("retail", self.economy.shops),
            ("contractors", self.economy.contractors),
        ] {
            let amount = balance.min(needed).min(balance.div_ceil(10));
            if amount == 0 { continue; }
            match source {
                "landlords" => self.economy.landlords -= amount,
                "retail" => self.economy.shops -= amount,
                _ => self.economy.contractors -= amount,
            }
            self.economy.employers += amount;
            needed -= amount;
            self.economy.post(tick, source, "employers/investment", amount);
        }
        // Ordinary firms also distribute a portion of accumulated surplus
        // into the shared private investment account. This keeps the wholesale
        // and retail supply chain circulating without drawing on public funds.
        for business in self.logistics.businesses.values_mut() {
            if needed == 0 { break; }
            // Specialized facilities can hold deposits, earmarked accounts
            // and other liabilities governed by their own financial rules.
            if self.specializations.facilities.contains_key(&business.site) { continue; }
            let surplus = business.balance.saturating_sub(operating_buffer(business));
            let amount = surplus.div_ceil(10).min(needed);
            if amount == 0 { continue; }
            business.balance -= amount;
            self.economy.employers += amount;
            needed -= amount;
            self.economy.post(tick, &format!("business/{}", business.site), "employers/investment", amount);
        }
        if needed > 0 && !needs.is_empty() && self.strategy.history.len() >= 30 {
            let operating_reserve = self.strategy.history.iter().rev().take(30)
                .map(|day| day.expenses).sum::<u64>().max(OPERATING_RESERVE);
            let available = self.treasury.saturating_sub(self.committed).saturating_sub(operating_reserve);
            // Business working capital is discretionary investment. Fund it
            // from recurring municipal surplus, not from a shrinking reserve
            // when essential public services already exceed revenue.
            let monthly_income = self.strategy.history.iter().rev().take(30)
                .map(|day| day.income).sum::<u64>();
            let surplus = monthly_income.saturating_sub(self.recent_operating_expenses(tick));
            let investment = needed.min(available).min(surplus / 30);
            self.treasury -= investment;
            self.economy.employers += investment;
            self.economy.post(tick, "treasury", "employers/working capital", investment);
        }
        let mut remaining_need = target - OPERATING_RESERVE;
        let mut available = self.economy.employers.saturating_sub(OPERATING_RESERVE).min(remaining_need);
        for (site, deficit) in needs {
            // Share scarce investment according to actual working-capital need.
            // Site ordering must not leave later firms permanently unfunded.
            if available == 0 { break; }
            let amount = ((u128::from(available) * u128::from(deficit)) / u128::from(remaining_need)) as u64;
            available -= amount;
            remaining_need -= deficit;
            if amount == 0 { continue; }
            self.economy.employers -= amount;
            self.logistics.businesses.get_mut(&site).unwrap().balance += amount;
            self.economy.post(tick, "employers", &format!("business/{site}/working capital"), amount);
        }
    }

    pub fn produce(&mut self, attendance: &BTreeMap<usize, u64>) {
        let material_needed = self.plans.iter().flat_map(|plan| &plan.projects)
            .filter(|project| matches!(project.status, Status::Queued | Status::Blocked))
            .map(|project| project.material_needed()).sum::<u64>();
        let mut recyclable_surplus = self.economy.materials
            .saturating_add(self.logistics.businesses.values().map(|business| business.material).sum::<u64>())
            .saturating_sub(material_needed);
        let construction_demand = self
            .plans
            .iter()
            .flat_map(|p| &p.projects)
            .filter(|p| {
                matches!(
                    p.status,
                    Status::Queued | Status::Building | Status::Blocked
                )
            })
            .count();
        let mut local_crews = 0;
        let connected:BTreeSet<usize>=self.specializations.facilities.values().filter(|f|f.active&&f.operation=="telecom_relay").flat_map(|f|f.covered.iter().copied()).collect();
        for business in self.logistics.businesses.values_mut() {
            let worked = attendance.get(&business.site).copied().unwrap_or(0);
            business.workers = (worked / 1800) as u32;
            if business.kind != BusinessKind::Workshop
                || self.specializations.facilities.get(&business.site).is_some_and(|f| crate::specialized::production_spec(&f.operation).is_some())
                || !self.utilities.coverage[business.site].supplied()
            {
                continue;
            }
            // One pair of raw units yields one construction material and one
            // consumer good; throughput comes from actual work attendance.
            let crews = if construction_demand > 4 {
                (business.workers as usize / 16).min(2)
            } else {
                0
            };
            local_crews += crews;
            let factory_attendance = worked.saturating_sub(crews as u64 * 8 * 1800);
            let factory_attendance=if connected.contains(&business.site){factory_attendance+factory_attendance/10}else{factory_attendance};
            let limit = self.strategy.policy.emission_limit;
            let exposure = self.services.fields[business.site].pollution;
            let factory_attendance = if limit > 0 && exposure > limit {
                factory_attendance * u64::from(limit) / u64::from(exposure)
            } else {
                factory_attendance
            };
            let throughput = factory_attendance / 90 * u64::from(self.sites[business.site].condition) / 100;
            let quantity = throughput.min(business.raw / 2);
            business.raw -= quantity * 2;
            self.logistics.raw_consumed += quantity * 2;
            self.logistics.material_produced += quantity;
            self.logistics.goods_produced += quantity;
            business.material += quantity;
            business.goods += quantity;
            business.produced += quantity;
            if self.logistics.raw == 0 && business.raw < 2 && recyclable_surplus > 0 {
                // Actual surplus recovered material can be used while projects
                // await delivery, preserving the full outstanding material need.
                let recovered = (throughput - quantity).min(business.material).min(recyclable_surplus);
                business.material -= recovered;
                recyclable_surplus -= recovered;
                self.logistics.material_consumed += recovered;
                self.logistics.goods_produced += recovered;
                business.goods += recovered;
                business.produced += recovered;
            }
        }
        self.economy.construction_slots = 4 + local_crews;
    }

    fn staging_node(&self, size: usize, net: &Network) -> Option<usize> {
        // Prefer a staffed logistics depot as the receiving point for external
        // supply. A new town uses its first commissioned surface junction.
        self.logistics
            .businesses
            .values()
            .find(|b| b.kind == BusinessKind::Warehouse)
            .map(|b| self.urban.site_node(b.site, size))
            .filter(|&id| !net.nodes[id].outgoing.is_empty())
            .or_else(|| {
                (0..size * size / 4).find(|&id| {
                    net.nodes[id]
                        .outgoing
                        .iter()
                        .any(|&edge| edge >= 4 && edge < 4 + 2 * crate::plan::segments(size))
                })
            })
            .or_else(|| {
                self.urban
                    .streets
                    .iter()
                    .find(|street| street.commissioned)
                    .map(|street| street.endpoints[0])
            })
    }

    fn destination_node(
        &self,
        project: u64,
        site: Option<usize>,
        roads: &[usize],
        size: usize,
        net: &Network,
    ) -> Option<usize> {
        if let Some(site) = site {
            return Some(self.urban.site_node(site, size));
        }
        // Generated streets receive materials at an existing end, or at the
        // external founding staging point when no street is commissioned.
        if let Some(streets) = self
            .urban
            .access_work
            .get(&project)
            .or_else(|| self.urban.utility_work.get(&project))
        {
            for street in streets.iter().filter_map(|&id| self.urban.road(id, size)) {
                for node in street.endpoints {
                    if net.nodes.get(node).is_some_and(|n| !n.outgoing.is_empty()) {
                        return Some(node);
                    }
                }
            }
        }
        // Road works receive supplies at the commissioned end of the corridor.
        for &segment in roads {
            if let Some(street) = self.urban.road(segment, size) {
                for node in street.endpoints {
                    if net.nodes.get(node).is_some_and(|n| !n.outgoing.is_empty()) {
                        return Some(node);
                    }
                }
                continue;
            }
            let edge = &net.links[4 + 2 * segment];
            for node in [edge.from, edge.to] {
                if !net.nodes[node].outgoing.is_empty() {
                    return Some(node);
                }
            }
        }
        self.staging_node(size, net)
    }

    pub fn prepare_cargo(&mut self, tick: u32, size: usize, net: &Network, source_available: impl Fn(usize) -> bool) {
        if !self.founded {
            return;
        }
        self.open_businesses(tick);
        let mut routes = CargoRoutes::new(net);
        // A connected supplier can still be unable to dispatch from a full
        // curb. Reassign an aged, unlaunched construction load only if another
        // reachable supplier has the entire quantity and can admit a truck.
        let congested: Vec<_> = self.logistics.active_shipments.iter().copied().filter(|&index| {
            let shipment = &self.logistics.shipments[index];
            shipment.project.is_some() && shipment.commodity == Commodity::Material &&
                shipment.state == CargoState::Blocked &&
                tick.saturating_sub(shipment.created) >= BLOCKED_ROUTE_REASSESS_TICKS &&
                !source_available(shipment.origin)
        }).collect();
        for index in congested {
            let shipment = &self.logistics.shipments[index];
            let quantity = shipment.quantity;
            let destination = shipment.destination;
            let eligible = |origin: usize| origin != shipment.origin &&
                (origin == destination || source_available(origin));
            let supplier = self.logistics.businesses.iter()
                .filter(|(_, business)| business.kind != BusinessKind::Market && business.material >= quantity)
                .map(|(&site, business)| (site, business.kind, self.urban.site_node(site, size)))
                .filter(|&(_, _, origin)| eligible(origin) && routes.can_reach(origin, destination))
                .min_by_key(|&(_, kind, origin)| (kind != BusinessKind::Warehouse, origin.abs_diff(destination)))
                .map(|(site, _, origin)| (Some(site), origin))
                .or_else(|| self.staging_node(size, net)
                    .filter(|&origin| self.economy.materials >= quantity && eligible(origin) && routes.can_reach(origin, destination))
                    .map(|origin| (None, origin)));
            let Some((seller, origin)) = supplier else { continue; };
            let old_seller = shipment.seller;
            if let Some(seller) = old_seller {
                self.logistics.businesses.get_mut(&seller).unwrap().material += quantity;
            } else {
                self.economy.materials += quantity;
            }
            if let Some(seller) = seller {
                self.logistics.businesses.get_mut(&seller).unwrap().material -= quantity;
            } else {
                self.economy.materials -= quantity;
            }
            let shipment = &mut self.logistics.shipments[index];
            shipment.seller = seller;
            shipment.origin = origin;
            shipment.state = CargoState::Reserved;
            self.revision += 1;
        }
        // Preserve reservations during temporary road closures. After a
        // sustained outage, release unlaunched private orders or public
        // reservations with reachable alternatives. Moving trucks are preserved.
        let unreachable: Vec<_> = self.logistics.active_shipments.iter().copied().filter(|&index| {
            let shipment = &self.logistics.shipments[index];
            shipment.commodity != Commodity::Waste &&
                matches!(shipment.state, CargoState::Reserved | CargoState::Blocked) &&
                tick.saturating_sub(shipment.created) >= BLOCKED_ROUTE_REASSESS_TICKS &&
                !routes.can_reach(shipment.origin, shipment.destination) &&
                (shipment.buyer.is_some() ||
                    (self.economy.materials > 0 && self.staging_node(size, net)
                        .is_some_and(|origin| routes.can_reach(origin, shipment.destination))) ||
                    self.logistics.businesses.values().any(|business|
                        business.kind != BusinessKind::Market && business.material > 0 &&
                            routes.can_reach(self.urban.site_node(business.site, size), shipment.destination)))
        }).collect();
        for index in unreachable {
            let shipment = &mut self.logistics.shipments[index];
            let stock = if let Some(seller) = shipment.seller {
                let firm = self.logistics.businesses.get_mut(&seller).unwrap();
                match shipment.commodity {
                    Commodity::Material => &mut firm.material,
                    Commodity::Goods => &mut firm.goods,
                    Commodity::Raw => &mut firm.raw,
                    Commodity::Waste => unreachable!(),
                }
            } else {
                match shipment.commodity {
                    Commodity::Material => &mut self.economy.materials,
                    Commodity::Goods => &mut self.logistics.external_goods,
                    Commodity::Raw => &mut self.logistics.raw,
                    Commodity::Waste => unreachable!(),
                }
            };
            *stock += shipment.quantity;
            if let Some(buyer) = shipment.buyer {
                self.logistics.businesses.get_mut(&buyer).unwrap().balance += shipment.payment;
                self.logistics.escrow -= shipment.payment;
                self.economy.post(tick, "cargo escrow", &format!("business/{buyer}"), shipment.payment);
            }
            shipment.state = CargoState::Cancelled;
            self.logistics.active_shipments.remove(&index);
            self.revision += 1;
        }
        let completed: BTreeSet<_> = self
            .plans
            .iter()
            .flat_map(|p| &p.projects)
            .filter(|p| p.status == Status::Complete)
            .map(|p| p.id)
            .collect();
        let mut requests: Vec<_> = self
            .plans
            .iter()
            .flat_map(|plan| {
                let priority = u16::from(plan.directive.priority)
                    * u16::from(
                        self.strategy.policy.priorities
                            [crate::strategy::category(plan.directive.family)],
                    );
                plan.projects
                    .iter()
                    .map(move |p| (priority, p, plan.directive.direct_placement()))
            })
            .filter(|(_, p, _)| {
                matches!(p.status, Status::Queued | Status::Blocked)
                    && p.dependencies.iter().all(|dep| completed.contains(dep))
            })
            .map(|(priority, p, directly_placed)| {
                (
                    std::cmp::Reverse(priority),
                    p.id,
                    p.material_needed(),
                    p.site,
                    p.roads.clone(),
                    p.work,
                    directly_placed,
                )
            })
            .collect();
        requests.sort_unstable_by_key(|&(priority, id, _, _, _, _, _)| (priority, id));
        for (_, project, required, site, roads, work, directly_placed) in requests {
            let incoming: u64 = self
                .logistics
                .active_shipments
                .iter()
                .map(|&id| &self.logistics.shipments[id])
                .filter(|s| s.project == Some(project) && Logistics::active(s))
                .map(|s| s.quantity)
                .sum();
            let remaining = required.saturating_sub(incoming);
            if remaining == 0 {
                continue;
            }
            let staging = self.staging_node(size, net);
            let destination = self.destination_node(project, site, &roads, size, net);
            // Founding access needs its first material drop before any road
            // exists. This is a declared external staging delivery at the site.
            if staging.is_none()
                && !directly_placed
                && !matches!(
                    work,
                    Work::Access
                        | Work::UrbanAccess
                        | Work::UrbanUpgrade
                        | Work::Transport
                        | Work::Grade
                        | Work::Recovery
                )
            {
                continue;
            }
            let destination = if work == Work::Recovery {
                staging.or(destination).unwrap_or(0)
            } else {
                destination.or(staging).unwrap_or(0)
            };
            let staging_reachable = staging.is_some_and(|origin| routes.can_reach(origin, destination));
            let local_drop = directly_placed && !staging_reachable;
            let supplier = self
                .logistics
                .businesses
                .iter()
                .filter(|(_, b)| {
                    !local_drop
                        && work != Work::Recovery
                        && b.material > 0
                        && b.kind != BusinessKind::Market
                })
                .map(|(&site, business)| {
                    let origin = self.urban.site_node(site, size);
                    (site, business.kind, origin, routes.can_reach(origin, destination))
                })
                .filter(|&(_, _, _, reachable)| reachable ||
                    (!directly_placed && !(staging_reachable && self.economy.materials > 0)))
                .min_by_key(|&(_, kind, origin, reachable)| {
                    (!reachable, origin != destination && !source_available(origin), kind != BusinessKind::Warehouse, origin.abs_diff(destination))
                })
                .map(|(site, _, _, _)| site);
            let (seller, origin, quantity) = if let Some(supplier) = supplier {
                let business = self.logistics.businesses.get_mut(&supplier).unwrap();
                let quantity = remaining.min(business.material).min(64);
                business.material -= quantity;
                (
                    Some(supplier),
                    self.urban.site_node(supplier, size),
                    quantity,
                )
            } else {
                let origin = if local_drop { destination } else { staging.unwrap_or(destination) };
                let quantity = remaining.min(self.economy.materials).min(64);
                self.economy.materials -= quantity;
                (None, origin, quantity)
            };
            if quantity == 0 {
                continue;
            }
            self.logistics.reserve(Shipment {
                id: 0,
                commodity: Commodity::Material,
                quantity,
                seller,
                buyer: None,
                project: Some(project),
                waste_site: None,
                origin,
                destination,
                state: CargoState::Reserved,
                payment: quantity * MATERIAL_PRICE,
                created: tick,
                departed: None,
                delivered: None,
            });
        }

        // Markets purchase consumer goods, warehouses buy material, and
        // workshops order raw input from a finite external stock.
        let can_use_recycled = self.logistics.raw == 0 && self.construction_shortfall() == 0;
        let recycled_target = |b: &Business| {
            (u64::from(b.workers) * 20).clamp(128, 2048)
        };
        let mut customers: Vec<_> = self
            .logistics
            .businesses
            .values()
            .filter(|b|b.kind!=BusinessKind::Market||self.specializations.facilities.get(&b.site).is_none_or(|f|crate::specialized::consumer_market(&f.operation)))
            .map(|b| {
                let (commodity, stock, target, price) = match b.kind {
                    BusinessKind::Market => (Commodity::Goods, b.goods, 80, GOODS_PRICE),
                    BusinessKind::Warehouse => {
                        (Commodity::Material, b.material, 80, MATERIAL_PRICE)
                    }
                    BusinessKind::Workshop if can_use_recycled && b.raw < 2 &&
                        !self.specializations.facilities.get(&b.site).is_some_and(|f| crate::specialized::production_spec(&f.operation).is_some()) => {
                            // A one-day input buffer follows actual staffed throughput.
                            let target = recycled_target(b);
                            (Commodity::Material, b.material, target, MATERIAL_PRICE)
                        },
                    BusinessKind::Workshop => (Commodity::Raw, b.raw, 2048, RAW_PRICE),
                };
                (b.site, commodity, b.balance, stock, target, price)
            })
            .collect();
        for (&site,facility) in &self.specializations.facilities {
            if facility.active&&matches!(facility.operation.as_str(),"trading_warehouse"|"distribution_warehouse"){
                if let Some(b)=self.logistics.businesses.get(&site){
                    customers.push((site,Commodity::Goods,b.balance,b.goods,120,GOODS_PRICE));
                }
            }
        }
        for (buyer, commodity, balance, stock, target, price) in customers {
            let incoming: u64 = self
                .logistics
                .active_shipments
                .iter()
                .map(|&id| &self.logistics.shipments[id])
                .filter(|s| {
                    s.buyer == Some(buyer) && s.commodity == commodity && Logistics::active(s)
                })
                .map(|s| s.quantity)
                .sum();
            if stock + incoming >= target {
                continue;
            }
            let balance=balance.min(self.logistics.businesses.get(&buyer).map_or(0,|b|b.balance));
            let quantity = (target - stock - incoming).min(balance / price).min(128);
            if quantity == 0 {
                continue;
            }
            let destination = self.urban.site_node(buyer, size);
            let supplier = self
                .logistics
                .businesses
                .values()
                .filter_map(|b| {
                    if b.site == buyer { return None; }
                    let workshop = b.kind == BusinessKind::Workshop;
                    let distributor = self.specializations.facilities.get(&b.site).is_some_and(|f|
                        f.active && matches!(f.operation.as_str(), "trading_warehouse" | "distribution_warehouse"))
                        && self.logistics.businesses.get(&buyer).is_some_and(|buyer| buyer.kind != BusinessKind::Warehouse);
                    if !workshop && !distributor { return None; }
                    let stock = match commodity {
                        Commodity::Goods => b.goods,
                        Commodity::Material => {
                            // Ordinary workshops need this buffer as recycled
                            // input. Selling it to another workshop would
                            // immediately trigger a replacement purchase.
                            let reserve = if workshop && can_use_recycled && b.raw < 2 &&
                                !self.specializations.facilities.get(&b.site).is_some_and(|f|
                                    crate::specialized::production_spec(&f.operation).is_some()) {
                                recycled_target(b)
                            } else { 0 };
                            b.material.saturating_sub(reserve)
                        },
                        Commodity::Raw if distributor => b.raw,
                        _ => 0,
                    };
                    (stock > 0 && routes.can_reach(self.urban.site_node(b.site, size), destination))
                        .then_some((b.site, stock))
                })
                .min_by_key(|&(site, _)| self.urban.site_node(site, size).abs_diff(destination));
            let (seller, origin, quantity) = if let Some((supplier, saleable)) = supplier {
                let business = self.logistics.businesses.get_mut(&supplier).unwrap();
                let stock = match commodity {
                    Commodity::Goods=>&mut business.goods,
                    Commodity::Raw=>&mut business.raw,
                    _=>&mut business.material,
                };
                let quantity = quantity.min(saleable).min(*stock);
                *stock -= quantity;
                (
                    Some(supplier),
                    self.urban.site_node(supplier, size),
                    quantity,
                )
            } else {
                let Some(origin) = self.staging_node(size, net) else { continue; };
                if !routes.can_reach(origin, destination) { continue; }
                let stock = match commodity {
                    Commodity::Goods => &mut self.logistics.external_goods,
                    Commodity::Material => &mut self.economy.materials,
                    Commodity::Raw => &mut self.logistics.raw,
                    Commodity::Waste => unreachable!(),
                };
                let quantity = quantity.min(*stock);
                *stock -= quantity;
                (None, origin, quantity)
            };
            if quantity == 0 {
                continue;
            }
            let payment = quantity * price;
            self.logistics.businesses.get_mut(&buyer).unwrap().balance -= payment;
            self.logistics.escrow += payment;
            self.economy
                .post(tick, &format!("business/{buyer}"), "cargo escrow", payment);
            self.economy.cash_feedback.record(tick, buyer, crate::cash_feedback::CashKind::Spent, payment);
            self.logistics.reserve(Shipment {
                id: 0,
                commodity,
                quantity,
                seller,
                buyer: Some(buyer),
                project: None,
                waste_site: None,
                origin,
                destination,
                state: CargoState::Reserved,
                payment,
                created: tick,
                departed: None,
                delivered: None,
            });
        }
    }

    pub fn prepare_waste(&mut self, tick: u32, size: usize, net: &Network) {
        if self.utilities.waste.facilities.is_empty() {
            return;
        }
        let mut routes = CargoRoutes::new(net);
        let mut incoming = BTreeMap::<usize, u64>::new();
        for &index in &self.logistics.active_shipments {
            let shipment = &self.logistics.shipments[index];
            if let Some(site) = shipment.waste_site {
                *incoming.entry(site).or_default() += shipment.quantity;
            }
        }
        let mut spare: Vec<_> = self.utilities.waste.facilities.values()
            .filter(|facility| self.utilities.coverage[facility.site].supplied())
            .map(|facility| (facility.site, (u64::from(facility.capacity) * 2)
                .saturating_sub(facility.stock + incoming.get(&facility.site).copied().unwrap_or(0))))
            .collect();
        // Reassign an unlaunched waste reservation if its treatment site is
        // no longer reachable or operating. The original pickup and quantity
        // remain exactly the same.
        for &index in &self.logistics.active_shipments {
            let shipment = &mut self.logistics.shipments[index];
            let Some(old_site) = shipment.waste_site else { continue; };
            if !matches!(shipment.state, CargoState::Reserved | CargoState::Blocked) { continue; }
            if self.utilities.waste.facilities.contains_key(&old_site) && self.utilities.coverage[old_site].supplied() {
                let destination = self.urban.site_node(old_site, size);
                if routes.can_reach(shipment.origin, destination) {
                    if shipment.destination != destination {
                        shipment.destination = destination;
                        shipment.state = CargoState::Reserved;
                        self.revision += 1;
                    }
                    continue;
                }
            }
            let Some(origin) = net.nodes.get(shipment.origin).map(|node| node.pos) else { continue; };
            let replacement = spare.iter().enumerate().filter(|(_, (site, capacity))|
                *capacity >= shipment.quantity && routes.can_reach(shipment.origin, self.urban.site_node(*site, size)))
                .min_by_key(|(_, (site, _))| {
                    let point = net.nodes[self.urban.site_node(*site, size)].pos;
                    origin.0.abs_diff(point.0) + origin.1.abs_diff(point.1)
                }).map(|(index, _)| index);
            let Some(replacement) = replacement else { continue; };
            let reserved = incoming.get_mut(&old_site).unwrap();
            *reserved -= shipment.quantity;
            if let Some((_, capacity)) = spare.iter_mut().find(|(site, _)| *site == old_site) {
                let facility = &self.utilities.waste.facilities[&old_site];
                *capacity = (u64::from(facility.capacity) * 2).saturating_sub(facility.stock + *reserved);
            }
            let (site, capacity) = &mut spare[replacement];
            *capacity -= shipment.quantity;
            *incoming.entry(*site).or_default() += shipment.quantity;
            shipment.waste_site = Some(*site);
            shipment.destination = self.urban.site_node(*site, size);
            shipment.state = CargoState::Reserved;
            self.revision += 1;
        }
        let mut origins: Vec<_> = self.utilities.waste.stored.iter().enumerate()
            .filter_map(|(site, &amount)| (amount >= 48).then_some((std::cmp::Reverse(amount), site)))
            .collect();
        origins.sort_unstable();
        for (_, site) in origins {
            let amount = self.utilities.waste.stored[site];
            let facility = spare.iter_mut()
                .filter(|(destination, capacity)| (*capacity >= 48 ||
                    (*capacity > 0 && self.urban.site_node(*destination, size) == self.urban.site_node(site, size))) &&
                    routes.can_reach(self.urban.site_node(site, size), self.urban.site_node(*destination, size)))
                .min_by_key(|(destination, _)| {
                    (site / size).abs_diff(*destination / size)
                        + (site % size).abs_diff(*destination % size)
                });
            let Some((destination, capacity)) = facility else {
                continue;
            };
            let quantity = amount.min(*capacity).min(64);
            *capacity -= quantity;
            self.utilities.waste.stored[site] -= quantity;
            self.logistics.reserve(Shipment {
                id: 0,
                commodity: Commodity::Waste,
                quantity,
                seller: None,
                buyer: None,
                project: None,
                origin: self.urban.site_node(site, size),
                destination: self.urban.site_node(*destination, size),
                waste_site: Some(*destination),
                state: CargoState::Reserved,
                payment: 0,
                created: tick,
                departed: None,
                delivered: None,
            });
        }
    }
    pub fn receive_cargo(&mut self, id: usize, tick: u32) {
        let Some(index) = self.logistics.shipment_index(id) else {
            return;
        };
        let ship = &mut self.logistics.shipments[index];
        if !matches!(ship.state, CargoState::Reserved | CargoState::InTransit) {
            return;
        }
        if let Some(site) = ship.waste_site {
            let facility = self.utilities.waste.facilities.get_mut(&site).unwrap();
            facility.stock += ship.quantity;
            self.utilities.waste.collected += ship.quantity;
            ship.state = CargoState::Delivered;
            ship.delivered = Some(tick);
            self.logistics
                .active_shipments
                .remove(&index);
            self.logistics.delivered_shipments += 1;
            self.revision += 1;
            return;
        }
        let amount = ship.payment;
        let mut repair_material = false;
        let from = if let Some(project) = ship.project {
            let target = self
                .plans
                .iter_mut()
                .flat_map(|p| &mut p.projects)
                .find(|p| p.id == project)
                .unwrap();
            target.material_delivered += ship.quantity;
            target.material_paid += amount;
            if let Some(site) = target.site {
                self.economy.cash_feedback.record(tick, site, crate::cash_feedback::CashKind::Spent, amount);
            }
            repair_material = matches!(target.work, crate::management::Work::Repair | crate::management::Work::Recovery);
            if target.private_payer.is_some() {
                self.logistics.private_escrow -= amount;
                self.logistics.private_spent += amount;
                "private construction escrow"
            } else {
                self.treasury -= amount;
                self.committed -= amount;
                self.spent += amount;
                "treasury"
            }
        } else if let Some(buyer) = ship.buyer {
            let business = self.logistics.businesses.get_mut(&buyer).unwrap();
            self.logistics.escrow -= amount;
            match ship.commodity {
                Commodity::Goods => business.goods += ship.quantity,
                Commodity::Material => business.material += ship.quantity,
                Commodity::Raw => business.raw += ship.quantity,
                Commodity::Waste => unreachable!(),
            }
            "cargo escrow"
        } else {
            return;
        };
        let to = if let Some(seller) = ship.seller {
            let business = self.logistics.businesses.get_mut(&seller).unwrap();
            business.balance += amount;
            business.sold += ship.quantity;
            self.economy.cash_feedback.record(tick, seller, crate::cash_feedback::CashKind::Received, amount);
            format!("business/{seller}")
        } else if ship.commodity == Commodity::Material {
            // The city staging depot supplies its existing material stock,
            // including recovered refuse. Pay the local depot operators;
            // only raw inputs and goods actually imported from outside the
            // city settle into the external suppliers account.
            self.economy.contractors += amount;
            "local material depot".into()
        } else {
            self.logistics.external_cash += amount;
            "external suppliers".into()
        };
        let to = if repair_material { format!("{to}/repair materials") } else { to };
        self.economy.post(tick, from, &to, amount);
        ship.state = CargoState::Delivered;
        ship.delivered = Some(tick);
        self.logistics
            .active_shipments
            .remove(&index);
        self.logistics.delivered_shipments += 1;
        self.revision += 1;
    }
}
