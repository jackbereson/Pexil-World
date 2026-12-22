//! Citywide finance, earned progression, and policy-controlled priorities.
use crate::management::{City, Family, Status};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Stage {
    Settlement,
    Town,
    City,
    Metropolis,
    Megacity,
    Capital,
}
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Policy {
    pub tax_rate: u8,
    pub rent_cap: u32,
    pub transit_fare: u8,
    pub emission_limit: u8,
    pub allocation_enabled: bool,
    pub allocations: [u8; 4],
    pub priorities: [u8; 4],
}
impl Default for Policy {
    fn default() -> Self {
        Self {
            tax_rate: 10,
            rent_cap: 0,
            transit_fare: 0,
            emission_limit: 0,
            allocation_enabled: false,
            allocations: [40, 25, 25, 10],
            priorities: [3; 4],
        }
    }
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Day {
    pub tick: u32,
    pub residents: u32,
    pub housing: u32,
    pub occupied: u32,
    pub employed: u32,
    pub service_percent: u32,
    pub satisfaction: u32,
    pub pollution: u32,
    pub treasury: u64,
    pub committed: u64,
    pub income: u64,
    pub expenses: u64,
    pub debt: u64,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Milestone {
    pub stage: Stage,
    pub tick: u32,
    pub grant: u64,
}
#[derive(Debug, Serialize, Deserialize)]
pub struct Strategy {
    pub stage: Stage,
    pub policy: Policy,
    pub milestones: Vec<Milestone>,
    pub history: Vec<Day>,
    pub bank: u64,
    pub grant_fund: u64,
    pub principal: u64,
    pub interest_due: u64,
    pub allocation_base: u64,
    pub allocation_used: [u64; 4],
    allocations: BTreeMap<u64, (usize, u64)>,
    pub last_transaction: u64,
    pub forecast_30_days: i64,
}
pub fn category(family: Family) -> usize {
    match family {
        Family::Residential => 0,
        Family::Employment | Family::Industry | Family::Logistics => 1,
        Family::Transport
        | Family::Utility
        | Family::Repair
        | Family::Waste
        | Family::Transit
        | Family::Grade
        | Family::Recovery
        | Family::Streetscape
        | Family::Corridor => 2,
        Family::Service
        | Family::Research
        | Family::Spaceport
        | Family::Launch
        | Family::LifeSupport => 3,
    }
}
impl Strategy {
    pub fn new() -> Self {
        Self {
            stage: Stage::Settlement,
            policy: Policy::default(),
            milestones: vec![],
            history: vec![],
            bank: 1_000_000,
            grant_fund: 200_000,
            principal: 0,
            interest_due: 0,
            allocation_base: 0,
            allocation_used: [0; 4],
            allocations: BTreeMap::new(),
            last_transaction: 0,
            forecast_30_days: 0,
        }
    }
    pub fn max_levels(&self) -> u8 {
        match self.stage {
            Stage::Settlement => 4,
            Stage::Town => 6,
            _ => 7,
        }
    }
    pub fn allocation_remaining(&self, family: Family) -> u64 {
        if !self.policy.allocation_enabled {
            return u64::MAX;
        }
        let index = category(family);
        (self.allocation_base * u64::from(self.policy.allocations[index]) / 100)
            .saturating_sub(self.allocation_used[index])
    }
    pub fn reserve(&mut self, id: u64, family: Family, cost: u64) {
        if self.policy.allocation_enabled {
            let index = category(family);
            self.allocation_used[index] += cost;
            self.allocations.insert(id, (index, cost));
        }
    }
    pub fn release(&mut self, id: u64) {
        if let Some((index, cost)) = self.allocations.remove(&id) {
            self.allocation_used[index] -= cost;
        }
    }
}
impl City {
    pub fn set_policy(&mut self, revision: u64, policy: Policy) -> Result<(), String> {
        if revision != self.revision {
            return Err("City has changed. Review the latest policy and retry".into());
        }
        if policy.tax_rate > 30
            || policy.rent_cap > 100
            || (policy.rent_cap > 0 && policy.rent_cap < 10)
            || policy.transit_fare > 10
            || policy.emission_limit > 100
            || policy.priorities.iter().any(|n| !(1..=5).contains(n))
            || policy.allocation_enabled
                && policy
                    .allocations
                    .iter()
                    .map(|&n| u16::from(n))
                    .sum::<u16>()
                    != 100
        {
            return Err("Invalid tax, fare, allocation or priority setting".into());
        }
        if self.strategy.stage < Stage::Town
            && (policy.rent_cap > 0 || policy.emission_limit > 0 || policy.transit_fare > 0)
        {
            return Err("Earn town progression to unlock affordability, transport fare and emission policies".into());
        }
        if self.strategy.policy.allocation_enabled != policy.allocation_enabled
            || self.strategy.policy.allocations != policy.allocations
        {
            self.strategy.allocation_base = self.treasury.saturating_sub(self.committed);
            self.strategy.allocation_used = [0; 4];
            self.strategy.allocations.clear();
        }
        self.strategy.policy = policy;
        self.revision += 1;
        // Formal policy applications use the existing authoritative validation.
        // An operational council processes and records the approved decision.
        if let Some((&site,facility))=self.specializations.facilities.iter_mut().find(|(_,f)|f.active&&f.operation=="council"){
            let reviews=&mut self.specializations.civic.policy_reviews;
            if reviews.len()>=128 {reviews.remove(0);}
            reviews.push((self.revision,site));
            facility.produced+=1;
        }
        Ok(())
    }
    pub fn borrow(&mut self, amount: u64, tick: u32) -> Result<(), String> {
        if self.strategy.stage < Stage::Town {
            return Err("Town progression unlocks municipal finance".into());
        }
        if amount == 0
            || amount > 200_000
            || amount > self.strategy.bank
            || self.strategy.principal + amount > 500_000
        {
            return Err("Loan exceeds the available credit limit".into());
        }
        self.strategy.bank -= amount;
        self.treasury += amount;
        self.strategy.principal += amount;
        self.economy.post(tick, "regional bank", "treasury", amount);
        self.revision += 1;
        Ok(())
    }
    pub fn repay(&mut self, amount: u64, tick: u32) -> Result<(), String> {
        if amount == 0
            || amount > self.strategy.principal + self.strategy.interest_due
            || amount > self.treasury.saturating_sub(self.committed)
        {
            return Err("Repayment exceeds debt or available treasury".into());
        }
        let interest = amount.min(self.strategy.interest_due);
        self.strategy.interest_due -= interest;
        self.strategy.principal -= amount - interest;
        self.treasury -= amount;
        self.strategy.bank += amount;
        self.economy.post(tick, "treasury", "regional bank/interest", interest);
        self.economy.post(tick, "treasury", "regional bank/principal", amount - interest);
        self.revision += 1;
        Ok(())
    }
    pub fn prioritize(&mut self, plan_id: u64, priority: u8, revision: u64) -> Result<(), String> {
        if revision != self.revision || !(1..=5).contains(&priority) {
            return Err("Invalid or stale investment priority".into());
        }
        let plan = self
            .plans
            .iter_mut()
            .find(|p| p.id == plan_id)
            .ok_or("Unknown plan")?;
        if plan
            .projects
            .iter()
            .all(|p| matches!(p.status, Status::Complete | Status::Cancelled))
        {
            return Err("Plan has no unfinished work".into());
        }
        plan.directive.priority = priority;
        self.revision += 1;
        Ok(())
    }
    pub fn record_day(&mut self, tick: u32, residents: u32, employed: u32, satisfaction: u32) {
        if !self.founded {
            return;
        }
        self.record_waste_day(tick);
        let housing = self.sites.iter().map(|s| s.housing()).sum();
        let occupied = self.households.iter().filter(|h| h.active).count() as u32;
        let ratio = |delivered: u32, demand: u32| {
            (u64::from(delivered) * 100)
                .checked_div(u64::from(demand))
                .unwrap_or(100) as u32
        };
        let service_percent = ratio(self.utilities.power.delivered, self.utilities.power.demand)
            .min(ratio(
                self.utilities.water.delivered,
                self.utilities.water.demand,
            ));
        let pollution = self
            .services
            .fields
            .iter()
            .filter(|f| f.health > 0)
            .map(|f| u32::from(f.pollution))
            .sum::<u32>()
            / self
                .services
                .fields
                .iter()
                .filter(|f| f.health > 0)
                .count()
                .max(1) as u32;
        if tick.is_multiple_of(3600 * 30) && self.strategy.principal > 0 {
            let interest = self.strategy.principal.div_ceil(100);
            self.strategy.interest_due += interest;
            let paid = self
                .strategy
                .interest_due
                .min(self.treasury.saturating_sub(self.committed));
            self.strategy.interest_due -= paid;
            self.treasury -= paid;
            self.strategy.bank += paid;
            self.economy.post(tick, "treasury", "regional bank/interest", paid);
        }
        let target = if residents >= 6000 && occupied >= 3000 && employed >= 2700
            && service_percent >= 97 && satisfaction >= 65
            && self.services.school_visits > 0 && self.services.clinic_visits > 0 {
            Stage::Capital
        } else if residents >= 2500 && occupied >= 1250 && employed >= 1125
            && service_percent >= 95 && satisfaction >= 60
            && self.services.school_visits > 0 && self.services.clinic_visits > 0 {
            Stage::Megacity
        } else if residents >= 750
            && occupied >= 375
            && employed >= 375
            && service_percent >= 95
            && satisfaction >= 55
        {
            Stage::Metropolis
        } else if residents >= 200
            && occupied >= 100
            && employed >= 100
            && service_percent >= 90
            && self.services.school_visits > 0
            && self.services.clinic_visits > 0
        {
            Stage::City
        } else if residents >= 64 && occupied >= 32 && employed >= 16 && service_percent >= 90 {
            Stage::Town
        } else {
            Stage::Settlement
        };
        for stage in [Stage::Town, Stage::City, Stage::Metropolis, Stage::Megacity, Stage::Capital] {
            if stage > self.strategy.stage && stage <= target {
                let grant = self
                    .strategy
                    .grant_fund
                    .min(crate::management::profile_rules().grant(match stage {
                        Stage::Town => 25000,
                        Stage::City => 50000,
                        Stage::Metropolis => 75000,
                        Stage::Megacity => 100000,
                        Stage::Capital => 150000,
                        _ => 0,
                    }));
                self.strategy.grant_fund -= grant;
                self.treasury += grant;
                self.strategy.stage = stage;
                self.strategy
                    .milestones
                    .push(Milestone { stage, tick, grant });
                self.economy
                    .post(tick, "regional grants", "treasury", grant);
                self.revision += 1;
            }
        }
        let (mut income, mut expenses) = (0u64, 0u64);
        for tx in self
            .economy
            .ledger
            .iter()
            .rev()
            .take_while(|tx| tx.id > self.strategy.last_transaction)
        {
            if tx.to == "treasury" {
                income += tx.amount;
            }
            if tx.from == "treasury" {
                expenses += tx.amount;
            }
        }
        self.strategy.last_transaction = self.economy.next_transaction.saturating_sub(1);
        self.strategy.history.push(Day {
            tick,
            residents,
            housing,
            occupied,
            employed,
            service_percent,
            satisfaction,
            pollution,
            treasury: self.treasury,
            committed: self.committed,
            income,
            expenses,
            debt: self.strategy.principal + self.strategy.interest_due,
        });
        if self.strategy.history.len() > 3650 {
            self.strategy.history.remove(0);
        }
        // Daily totals retain a decade. Detailed transactions retain a year,
        // including the complete 30-day treasury reporting window. This frees
        // retired freight and payroll history in long-running saved cities.
        // Account balances and transaction IDs remain cumulative.
        if tick.is_multiple_of(3600 * 30) {
            let cutoff = tick.saturating_sub(3600 * 365);
            self.economy.ledger.retain(|transaction| transaction.tick >= cutoff);
            // Retired households no longer participate in residency or
            // accounting. Keep active identities and a bounded recent history
            // without renumbering the surviving records or their members.
            const RECENT_HOUSEHOLDS: usize = 4096;
            if self.households.len().saturating_sub(occupied as usize) > RECENT_HOUSEHOLDS * 2 {
                let keep_from = self.households.len() - RECENT_HOUSEHOLDS;
                let mut index = 0;
                self.households.retain(|household| {
                    let keep = household.active || index >= keep_from;
                    index += 1;
                    keep
                });
            }
        }
        let days = self.strategy.history.iter().rev().take(30);
        let (balance, count) = days.fold((0i64, 0i64), |(sum, count), day| {
            (sum + day.income as i64 - day.expenses as i64, count + 1)
        });
        self.strategy.forecast_30_days = self.treasury.saturating_sub(self.committed) as i64
            + balance * 30 / count.max(1)
            - self.strategy.interest_due as i64
            - self.strategy.principal.div_ceil(100) as i64;
        self.revision += 1;
    }
}
