//! Municipal decisions and banking liabilities tied to real projects, reports,
//! households and existing cash accounts.
use crate::management::{City, Status};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Complaint {
    Utility,
    Damage,
    Waste,
    Housing,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct Case {
    pub resident: usize,
    pub home: usize,
    pub kind: Complaint,
    pub filed: u32,
    pub reviewed: Option<u32>,
    pub resolved: Option<u32>,
    pub award: u64,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct BusinessLoan {
    pub creditor: usize,
    pub lender_building: String,
    pub borrower_building: String,
    pub remaining: u64,
}

#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct Civic {
    pub cases: Vec<Case>,
    pub permits: BTreeSet<u64>,
    pub policy_reviews: Vec<(u64, usize)>,
    pub household_loans: BTreeMap<String, u64>,
    pub business_loans: BTreeMap<usize, BusinessLoan>,
}

#[derive(Default)]
pub struct CivicVisitContext {
    problems: BTreeMap<usize, Complaint>,
    filed: BTreeSet<(usize, usize, Complaint)>,
    court: BTreeSet<usize>,
    pending_permits: bool,
}
impl CivicVisitContext {
    pub fn eligible(&self, operation: &str, resident: usize, home: usize) -> bool {
        match operation {
            "civic_hall" => self
                .problems
                .get(&home)
                .is_some_and(|&kind| !self.filed.contains(&(resident, home, kind))),
            "court" => self.court.contains(&resident),
            "council" => self.pending_permits || self.problems.contains_key(&home),
            _ => true,
        }
    }
}
impl City {
    fn civic_complaint_from(&self, home: usize, unpaid: bool) -> Option<Complaint> {
        let site = self.sites.get(home)?;
        if site.housing() == 0 {
            return None;
        }
        if !self.utilities.coverage[home].supplied() {
            return Some(Complaint::Utility);
        }
        if site.condition < 80 {
            return Some(Complaint::Damage);
        }
        if self.utilities.waste.stored[home] >= 30 {
            return Some(Complaint::Waste);
        }
        unpaid.then_some(Complaint::Housing)
    }
    pub fn civic_complaint(&self, home: usize) -> Option<Complaint> {
        self.civic_complaint_from(
            home,
            self.households
                .iter()
                .any(|h| h.home == home && h.active && h.unpaid_days > 0),
        )
    }
    /// Build the municipal demand index once per day, rather than scanning
    /// households or petitions for every candidate resident.
    pub fn civic_visit_context(&self) -> CivicVisitContext {
        let unpaid: BTreeSet<_> = self
            .households
            .iter()
            .filter(|h| h.active && h.unpaid_days > 0)
            .map(|h| h.home)
            .collect();
        let problems = self
            .sites
            .iter()
            .enumerate()
            .filter_map(|(id, _)| {
                self.civic_complaint_from(id, unpaid.contains(&id))
                    .map(|kind| (id, kind))
            })
            .collect();
        let cases = &self.specializations.civic.cases;
        CivicVisitContext {
            problems,
            filed: cases.iter().map(|c| (c.resident, c.home, c.kind)).collect(),
            court: cases
                .iter()
                .filter(|c| c.resolved.is_none() && c.reviewed.is_none())
                .map(|c| c.resident)
                .collect(),
            pending_permits: self
                .plans
                .iter()
                .flat_map(|p| &p.projects)
                .any(|p| matches!(p.status, Status::Queued | Status::Blocked)),
        }
    }
    #[cfg(test)]
    pub fn civic_visit_eligible(&self, operation: &str, resident: usize, home: usize) -> bool {
        self.civic_visit_context()
            .eligible(operation, resident, home)
    }

    pub fn process_civic_visit(
        &mut self,
        site: usize,
        resident: usize,
        home: usize,
        balance: &mut i64,
        tick: u32,
        operation: &str,
    ) {
        if operation == "court" {
            let pending = self.specializations.civic.cases.iter().position(|c| {
                c.resident == resident && c.resolved.is_none() && c.reviewed.is_none()
            });
            if let Some(index) = pending {
                let case = &mut self.specializations.civic.cases[index];
                case.reviewed = Some(tick);
                // A verified unresolved utility, housing, damage or waste complaint
                // is eligible for a small court-directed municipal relief award.
                let award = self.treasury.saturating_sub(self.committed).min(15);
                self.treasury -= award;
                *balance += award as i64;
                case.award = award;
                case.resolved = Some(tick);
                self.economy
                    .post(tick, "treasury", "households/civic relief", award);
                self.economy.cash_feedback.record(tick, site, crate::cash_feedback::CashKind::Spent, award);
                self.specializations
                    .facilities
                    .get_mut(&site)
                    .unwrap()
                    .consumed += award;
                self.revision += 1;
            }
        } else if let Some(kind) = self.civic_complaint(home) {
            let cases = &mut self.specializations.civic.cases;
            if !cases.iter().any(|c| {
                c.resident == resident && c.home == home && c.kind == kind && c.resolved.is_none()
            }) {
                if cases.len() >= 1024 {
                    if let Some(index) = cases.iter().position(|c| c.resolved.is_some()) {
                        cases.remove(index);
                    } else {
                        return;
                    }
                }
                cases.push(Case {
                    resident,
                    home,
                    kind,
                    filed: tick,
                    reviewed: None,
                    resolved: None,
                    award: 0,
                });
                self.specializations
                    .facilities
                    .get_mut(&site)
                    .unwrap()
                    .produced += 1;
            }
        }
    }

    /// An operating council reviews funded permits for work that has not yet
    /// begun. This shortens administrative lead time while leaving approved
    /// funding, materials, project dependencies and player priorities intact.
    pub fn operate_civic_day(&mut self, tick: u32) {
        let context = if self.specializations.civic.cases.is_empty() {
            CivicVisitContext::default()
        } else {
            self.civic_visit_context()
        };
        let resolved: Vec<_> = self
            .specializations
            .civic
            .cases
            .iter()
            .enumerate()
            .filter_map(|(i, c)| {
                (c.resolved.is_none() && context.problems.get(&c.home).copied() != Some(c.kind))
                    .then_some(i)
            })
            .collect();
        for i in resolved {
            self.specializations.civic.cases[i].resolved = Some(tick);
        }
        let halls: Vec<_> = self
            .specializations
            .facilities
            .iter()
            .filter_map(|(&site, f)| {
                (f.active && f.operation == "council").then_some((site, f.staff.min(4)))
            })
            .collect();
        let permits = &mut self.specializations.civic.permits;
        for (site, capacity) in halls {
            let mut done = 0;
            for project in self
                .plans
                .iter_mut()
                .flat_map(|p| &mut p.projects)
                .filter(|p| {
                    p.start.is_none() && matches!(p.status, Status::Queued | Status::Blocked)
                })
            {
                if done >= capacity || permits.len() >= 10_000 {
                    break;
                }
                if permits.insert(project.id) {
                    project.duration = project
                        .duration
                        .saturating_sub(project.duration / 10)
                        .max(60);
                    done += 1;
                }
            }
            if done > 0 {
                let f = self.specializations.facilities.get_mut(&site).unwrap();
                f.produced += u64::from(done);
                self.revision += 1;
            }
        }
        self.operate_business_credit(tick);
    }

    pub fn operate_household_credit(
        &mut self,
        site: usize,
        resident: usize,
        balance: &mut i64,
        tick: u32,
    ) {
        let Some(f) = self.specializations.facilities.get_mut(&site) else {
            return;
        };
        let Some(firm) = self.logistics.businesses.get_mut(&site) else {
            return;
        };
        let loans = &mut self.specializations.civic.household_loans;
        let key = format!("{site}/{resident}");
        let owed = loans.get(&key).copied().unwrap_or(0);
        if owed > 0 && *balance > 75 {
            let payment = owed.min((*balance - 60) as u64).min(20);
            *balance -= payment as i64;
            firm.balance += payment;
            if payment == owed {
                loans.remove(&key);
            } else {
                loans.insert(key, owed - payment);
            }
            f.received += payment;
            self.economy.post(
                tick,
                "households",
                &format!("business/{site}/loan repayment"),
                payment,
            );
            self.economy.cash_feedback.record(tick, site, crate::cash_feedback::CashKind::Received, payment);
        } else if owed == 0
            && *balance < 30
            && f.deposits.get(&resident).copied().unwrap_or(0) == 0
            && loans.len() < 100_000
        {
            let reserve = f.deposits.values().copied().fold(0u64, u64::saturating_add);
            let amount = firm.balance.saturating_sub(reserve + 100).min(40);
            if amount > 0 {
                firm.balance -= amount;
                *balance += amount as i64;
                loans.insert(key, amount);
                f.delivered += amount;
                self.economy.post(
                    tick,
                    &format!("business/{site}/credit"),
                    "households",
                    amount,
                );
                self.economy.cash_feedback.record(tick, site, crate::cash_feedback::CashKind::Spent, amount);
            }
        }
    }

    fn operate_business_credit(&mut self, tick: u32) {
        let loans = &mut self.specializations.civic.business_loans;
        let debtors: Vec<_> = loans.keys().copied().collect();
        for borrower in debtors {
            let loan = &loans[&borrower];
            let valid = self.sites.get(borrower).and_then(|s| s.building.as_ref())
                == Some(&loan.borrower_building)
                && self
                    .sites
                    .get(loan.creditor)
                    .and_then(|s| s.building.as_ref())
                    == Some(&loan.lender_building);
            if !valid {
                loans.remove(&borrower);
                continue;
            }
            let creditor = loan.creditor;
            let payment = self
                .logistics
                .businesses
                .get(&borrower)
                .map_or(0, |b| b.balance.saturating_sub(100))
                .min(loan.remaining)
                .min(25);
            if payment > 0 && self.logistics.businesses.contains_key(&creditor) {
                self.logistics
                    .businesses
                    .get_mut(&borrower)
                    .unwrap()
                    .balance -= payment;
                self.logistics
                    .businesses
                    .get_mut(&creditor)
                    .unwrap()
                    .balance += payment;
                loans.get_mut(&borrower).unwrap().remaining -= payment;
                if loans[&borrower].remaining == 0 {
                    loans.remove(&borrower);
                }
                if let Some(f) = self.specializations.facilities.get_mut(&creditor) {
                    f.received += payment;
                }
                self.economy.post(
                    tick,
                    &format!("business/{borrower}"),
                    &format!("business/{creditor}/credit repayment"),
                    payment,
                );
                self.economy.cash_feedback.record(tick, borrower, crate::cash_feedback::CashKind::Spent, payment);
                self.economy.cash_feedback.record(tick, creditor, crate::cash_feedback::CashKind::Received, payment);
            }
        }
        let lenders: Vec<_> = self
            .specializations
            .facilities
            .iter()
            .filter_map(|(&s, f)| (f.active && f.operation == "financial_center").then_some(s))
            .collect();
        for creditor in lenders {
            if loans.len() >= 1024 {
                break;
            }
            let reserve = self.specializations.facilities[&creditor]
                .deposits
                .values()
                .copied()
                .fold(0u64, u64::saturating_add);
            let available = self
                .logistics
                .businesses
                .get(&creditor)
                .map_or(0, |b| b.balance.saturating_sub(reserve + 100));
            if available < 50 {
                continue;
            }
            let borrower = self.logistics.businesses.iter().find_map(|(&s, b)| {
                (s != creditor
                    && b.balance < 50
                    && !loans.contains_key(&s)
                    && b.kind != crate::logistics::BusinessKind::Market)
                    .then_some(s)
            });
            if let Some(borrower) = borrower {
                let Some(building) = self.sites[borrower].building.clone() else {
                    continue;
                };
                let lender_building = self.specializations.facilities[&creditor].building.clone();
                self.logistics
                    .businesses
                    .get_mut(&creditor)
                    .unwrap()
                    .balance -= 50;
                self.logistics
                    .businesses
                    .get_mut(&borrower)
                    .unwrap()
                    .balance += 50;
                loans.insert(
                    borrower,
                    BusinessLoan {
                        creditor,
                        lender_building,
                        borrower_building: building,
                        remaining: 50,
                    },
                );
                self.specializations
                    .facilities
                    .get_mut(&creditor)
                    .unwrap()
                    .delivered += 50;
                self.economy.post(
                    tick,
                    &format!("business/{creditor}/credit"),
                    &format!("business/{borrower}"),
                    50,
                );
                self.economy.cash_feedback.record(tick, creditor, crate::cash_feedback::CashKind::Spent, 50);
                self.economy.cash_feedback.record(tick, borrower, crate::cash_feedback::CashKind::Received, 50);
            }
        }
    }
}
