//! Read-only municipal cashflow reports over the authoritative transaction ledger.
use crate::{campaign::Delivery, management::City};
use serde::Serialize;
use std::collections::{BTreeMap, VecDeque};

const TICKS_PER_DAY: u32 = 3600;
const TRANSACTION_PAGE: usize = 50;

#[derive(Default, Serialize)]
struct CashDay {
    day: u32,
    income: u64,
    expenses: u64,
}

#[derive(Serialize)]
struct CashTransaction<'a> {
    id: u64,
    tick: u32,
    from: &'a str,
    to: &'a str,
    category: &'static str,
    income: bool,
    amount: u64,
}

fn income_category(from: &str, tick: u32) -> &'static str {
    match from {
        "households/income tax" => "Income tax",
        "households/public service fees" => "Public service fees",
        "households" if !tick.is_multiple_of(TICKS_PER_DAY) => "Public service fees",
        // Older saves used the same payer for taxes and service fees.
        "households" => "Household taxes & fees (legacy)",
        "households/transit fares" => "Transit fares",
        "regional grants" => "Development grants",
        "regional bank" => "Loan proceeds",
        "regional trade escrow" => "Regional exports",
        "orbital station account" => "Station transfers",
        _ => "Other income",
    }
}

fn expense_category(to: &str) -> &'static str {
    match to {
        "public service staff" => "Public staff wages",
        "employers/working capital" => "Business working capital",
        "utility operators" => "Electricity & water",
        "waste operators" => "Waste processing",
        "construction contractors" | "regional corridor contractors" => "Construction",
        "contractors" => "Construction & repairs (legacy)",
        "repair contractors" | "orbital pressure repair contractors" => "Repairs",
        "regional bank/interest" => "Loan interest",
        "regional bank/principal" => "Loan principal",
        "regional bank" => "Debt payments (legacy)",
        "regional trade escrow" => "Regional imports",
        "research operations" | "station research contract" => "Research",
        "orbital station account" | "orbital lift and deck contractors" | "orbital contractors" => {
            "Orbital program"
        }
        "native polity settlement license" => "Settlement licenses",
        "households/civic relief" => "Civic relief",
        _ if to.ends_with("/repair materials") => "Repairs",
        _ if to.starts_with("business/") || matches!(to, "external suppliers" | "local material depot") => "Construction materials",
        _ if to.starts_with("settlement/") => "Regional founding",
        _ => "Other expenses",
    }
}

impl City {
    /// Recent recurring public costs for territory affordability. Founding
    /// capital, purchased land and committed construction are already handled
    /// by their own transactions, so they must not be charged as operating debt.
    pub(crate) fn recent_operating_expenses(&self, tick: u32) -> u64 {
        let since = tick.saturating_sub(30 * TICKS_PER_DAY);
        self.economy.ledger.iter().rev()
            .take_while(|transaction| transaction.tick >= since)
            .filter(|transaction| transaction.from == "treasury" && matches!(
                expense_category(&transaction.to),
                "Public staff wages" | "Electricity & water" | "Waste processing" |
                "Repairs" | "Loan interest" | "Civic relief" | "Research"
            ))
            .map(|transaction| transaction.amount)
            .fold(0, u64::saturating_add)
    }

    pub(crate) fn treasury_report(
        &self,
        tick: u32,
        days: u32,
        before: Option<u64>,
        deliveries: &[Delivery],
    ) -> Result<serde_json::Value, String> {
        if !matches!(days, 1 | 7 | 30) {
            return Err("Choose a 1, 7 or 30 day treasury period".into());
        }
        let current_day = tick / TICKS_PER_DAY;
        let first_day = current_day.saturating_sub(days - 1);
        let chart_start = current_day.saturating_sub(29);
        let mut chart: Vec<_> = (chart_start..=current_day)
            .map(|day| CashDay {
                day,
                ..Default::default()
            })
            .collect();
        let mut income = BTreeMap::<&str, u64>::new();
        let mut expenses = BTreeMap::<&str, u64>::new();
        let mut transactions = Vec::new();
        let mut has_more = false;

        // Earlier campaign saves recorded every shipment as "regional exporter".
        // Match the actual delivered orders in reverse ledger order to determine
        // the municipal share without counting private firms' sales as revenue.
        let mut legacy_exports = BTreeMap::<(u32, u64), VecDeque<bool>>::new();
        for delivery in deliveries.iter().rev().filter(|d| {
            d.delivered && d.from == self.id && d.arrival / TICKS_PER_DAY >= chart_start
        }) {
            legacy_exports
                .entry((delivery.arrival, delivery.payment))
                .or_default()
                .push_back(delivery.seller.is_none());
        }
        for tx in self.economy.ledger.iter().rev() {
            let day = tx.tick / TICKS_PER_DAY;
            if day < chart_start {
                break;
            }
            if day > current_day {
                continue;
            }
            let is_income = tx.to == "treasury";
            let is_expense = tx.from == "treasury";
            let legacy_export = if tx.from == "regional trade escrow" {
                let municipal = legacy_exports
                    .get_mut(&(tx.tick, tx.amount))
                    .and_then(VecDeque::pop_front)
                    .unwrap_or(false);
                tx.to == "regional exporter" && municipal
            } else {
                false
            };
            if !is_income && !is_expense && !legacy_export {
                continue;
            }
            let is_income = is_income || legacy_export;
            let category = if is_income {
                income_category(&tx.from, tx.tick)
            } else {
                expense_category(&tx.to)
            };
            let day_totals = &mut chart[(day - chart_start) as usize];
            if is_income {
                day_totals.income += tx.amount;
            } else {
                day_totals.expenses += tx.amount;
            }
            if day < first_day {
                continue;
            }
            let totals = if is_income {
                &mut income
            } else {
                &mut expenses
            };
            *totals.entry(category).or_default() += tx.amount;
            if before.is_none_or(|id| tx.id < id) {
                if transactions.len() < TRANSACTION_PAGE {
                    transactions.push(CashTransaction {
                        id: tx.id,
                        tick: tx.tick,
                        from: &tx.from,
                        to: if legacy_export { "treasury" } else { &tx.to },
                        category,
                        income: is_income,
                        amount: tx.amount,
                    });
                } else {
                    has_more = true;
                }
            }
        }
        let next_before = if has_more {
            transactions.last().map(|tx| tx.id)
        } else {
            None
        };
        Ok(serde_json::json!({
            "city_id": self.id, "name": self.name, "tick": tick, "days": days,
            "treasury": self.treasury, "committed": self.committed,
            "available": self.treasury.saturating_sub(self.committed),
            "debt": self.strategy.principal + self.strategy.interest_due,
            "forecast": (!self.strategy.history.is_empty()).then_some(self.strategy.forecast_30_days),
            "income": income, "expenses": expenses, "chart": chart,
            "transactions": transactions, "next_before": next_before,
        }))
    }
}
