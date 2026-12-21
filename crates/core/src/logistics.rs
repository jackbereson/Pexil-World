//! Conserved inventory and cargo reservations on the authoritative road network.
use crate::management::{City, Status, Work};
use crate::roads::Network;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

pub const FREIGHT_BASE: usize = 100_000;
pub const MATERIAL_PRICE: u64 = 10;
pub const GOODS_PRICE: u64 = 5;
pub const RAW_PRICE: u64 = 2;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Commodity {
    Material,
    Goods,
    Raw,
    Waste,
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
        shipment.id = FREIGHT_BASE + self.shipments.len() * 3;
        self.shipments.push(shipment);
    }
    fn active(shipment: &Shipment) -> bool {
        !matches!(
            shipment.state,
            CargoState::Delivered | CargoState::Cancelled
        )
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

    pub fn produce(&mut self, attendance: &BTreeMap<usize, u64>) {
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
            let quantity =
                (factory_attendance / 90 * u64::from(self.sites[business.site].condition) / 100)
                    .min(business.raw / 2);
            business.raw -= quantity * 2;
            self.logistics.raw_consumed += quantity * 2;
            self.logistics.material_produced += quantity;
            self.logistics.goods_produced += quantity;
            business.material += quantity;
            business.goods += quantity;
            business.produced += quantity;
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

    pub fn prepare_cargo(&mut self, tick: u32, size: usize, net: &Network) {
        if !self.founded {
            return;
        }
        self.open_businesses(tick);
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
            let reachable = directly_placed.then(|| net.round_trip_reachable(destination));
            let local_drop = directly_placed
                && staging.is_none_or(|origin| !reachable.as_ref().unwrap()[origin]);
            let supplier = self
                .logistics
                .businesses
                .iter()
                .filter(|(site, b)| {
                    !local_drop
                        && work != Work::Recovery
                        && b.material > 0
                        && b.kind != BusinessKind::Market
                        && reachable
                            .as_ref()
                            .is_none_or(|nodes| nodes[self.urban.site_node(**site, size)])
                })
                .min_by_key(|(site, b)| {
                    (
                        b.kind != BusinessKind::Warehouse,
                        self.urban.site_node(**site, size).abs_diff(destination),
                    )
                })
                .map(|(&site, _)| site);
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
                let quantity = remaining.min(self.economy.materials).min(64);
                self.economy.materials -= quantity;
                (
                    None,
                    if local_drop {
                        destination
                    } else {
                        staging.unwrap_or(destination)
                    },
                    quantity,
                )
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
                .filter(|b| {
                    b.site != buyer && (
                        (b.kind==BusinessKind::Workshop && match commodity {Commodity::Goods=>b.goods>0,Commodity::Material=>b.material>0,_=>false})
                        || (self.specializations.facilities.get(&b.site).is_some_and(|f|f.active&&matches!(f.operation.as_str(),"trading_warehouse"|"distribution_warehouse"))
                            && self.logistics.businesses.get(&buyer).is_some_and(|buyer|buyer.kind!=BusinessKind::Warehouse)
                            && match commodity {Commodity::Goods=>b.goods>0,Commodity::Material=>b.material>0,Commodity::Raw=>b.raw>0,Commodity::Waste=>false})
                    )
                })
                .min_by_key(|b| self.urban.site_node(b.site, size).abs_diff(destination))
                .map(|b| b.site);
            let (seller, origin, quantity) = if let Some(supplier) = supplier {
                let business = self.logistics.businesses.get_mut(&supplier).unwrap();
                let stock = match commodity {
                    Commodity::Goods=>&mut business.goods,
                    Commodity::Raw=>&mut business.raw,
                    _=>&mut business.material,
                };
                let quantity = quantity.min(*stock);
                *stock -= quantity;
                (
                    Some(supplier),
                    self.urban.site_node(supplier, size),
                    quantity,
                )
            } else {
                let Some(origin) = self.staging_node(size, net) else {
                    continue;
                };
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

    pub fn prepare_waste(&mut self, tick: u32, size: usize) {
        if self.utilities.waste.facilities.is_empty() {
            return;
        }
        for site in 0..self.utilities.waste.stored.len() {
            let amount = self.utilities.waste.stored[site];
            if amount == 0 {
                continue;
            }
            let facilities = &self.utilities.waste.facilities;
            let facility = facilities
                .values()
                .filter_map(|f| {
                    let incoming: u64 = self
                        .logistics
                        .active_shipments
                        .iter()
                        .map(|&id| &self.logistics.shipments[id])
                        .filter(|s| s.waste_site == Some(f.site))
                        .map(|s| s.quantity)
                        .sum();
                    let spare = (u64::from(f.capacity) * 2).saturating_sub(f.stock + incoming);
                    (spare > 0).then_some((f.site, spare))
                })
                .min_by_key(|(destination, _)| {
                    (site / size).abs_diff(*destination / size)
                        + (site % size).abs_diff(*destination % size)
                });
            let Some((destination, spare)) = facility else {
                break;
            };
            let quantity = amount.min(spare).min(64);
            self.utilities.waste.stored[site] -= quantity;
            self.logistics.reserve(Shipment {
                id: 0,
                commodity: Commodity::Waste,
                quantity,
                seller: None,
                buyer: None,
                project: None,
                origin: self.urban.site_node(site, size),
                destination: self.urban.site_node(destination, size),
                waste_site: Some(destination),
                state: CargoState::Reserved,
                payment: 0,
                created: tick,
                departed: None,
                delivered: None,
            });
        }
    }
    pub fn receive_cargo(&mut self, id: usize, tick: u32) {
        let Some(ship) = self.logistics.shipments.get_mut((id - FREIGHT_BASE) / 3) else {
            return;
        };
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
                .remove(&((id - FREIGHT_BASE) / 3));
            self.logistics.delivered_shipments += 1;
            self.revision += 1;
            return;
        }
        let amount = ship.payment;
        let from = if let Some(project) = ship.project {
            let target = self
                .plans
                .iter_mut()
                .flat_map(|p| &mut p.projects)
                .find(|p| p.id == project)
                .unwrap();
            target.material_delivered += ship.quantity;
            target.material_paid += amount;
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
            format!("business/{seller}")
        } else {
            self.logistics.external_cash += amount;
            "external suppliers".into()
        };
        self.economy.post(tick, from, &to, amount);
        ship.state = CargoState::Delivered;
        ship.delivered = Some(tick);
        self.logistics
            .active_shipments
            .remove(&((id - FREIGHT_BASE) / 3));
        self.logistics.delivered_shipments += 1;
        self.revision += 1;
    }
}
