//! Transient, parcel-local presentation of actual financial movements.
use serde::Serialize;

#[derive(Clone, Copy, Debug, Default, Serialize)]
pub(crate) struct SiteCashflow {
    pub site: usize,
    pub tick: u32,
    #[serde(skip)]
    window_start: u32,
    pub reserved: u64,
    pub spent: u64,
    pub received: u64,
}

#[derive(Clone, Copy)]
pub(crate) enum CashKind {
    Reserved,
    Spent,
    Received,
}

#[derive(Debug, Default)]
pub(crate) struct CashFeedback {
    sites: Vec<SiteCashflow>,
}

impl CashFeedback {
    pub(crate) fn record(&mut self, tick: u32, site: usize, kind: CashKind, amount: u64) {
        if amount == 0 {
            return;
        }
        if self.sites.len() <= site {
            self.sites.resize(site + 1, SiteCashflow::default());
        }
        let entry = &mut self.sites[site];
        if tick.saturating_sub(entry.window_start) > 3600
            || entry.reserved == 0 && entry.spent == 0 && entry.received == 0
        {
            *entry = SiteCashflow {
                window_start: tick,
                ..Default::default()
            };
        }
        entry.site = site;
        entry.tick = tick;
        let total = match kind {
            CashKind::Reserved => &mut entry.reserved,
            CashKind::Spent => &mut entry.spent,
            CashKind::Received => &mut entry.received,
        };
        *total = total.saturating_add(amount);
    }

    pub(crate) fn take_visible(&mut self, tick: u32, sites: &[usize]) -> Vec<SiteCashflow> {
        let mut result = Vec::new();
        for &site in sites {
            let Some(entry) = self.sites.get_mut(site) else {
                continue;
            };
            if tick.saturating_sub(entry.tick) <= 3600
                && (entry.reserved > 0 || entry.spent > 0 || entry.received > 0)
            {
                result.push(*entry);
                *entry = SiteCashflow::default();
            }
        }
        // The queue is only for the current viewport. Discard off-screen movements.
        self.sites.clear();
        result.sort_unstable_by_key(|entry| {
            std::cmp::Reverse((
                entry.reserved > 0,
                entry.spent > 0,
                entry.tick,
                entry.reserved.max(entry.spent).max(entry.received),
            ))
        });
        if result.len() > 48 {
            let remaining = result.split_off(24);
            // Preserve a representative set of receipts alongside the most recent payments.
            result.extend(
                remaining
                    .iter()
                    .filter(|entry| entry.received > 0)
                    .take(24)
                    .copied(),
            );
            result.extend(
                remaining
                    .iter()
                    .filter(|entry| entry.received == 0)
                    .take(48 - result.len())
                    .copied(),
            );
        }
        result
    }
}
