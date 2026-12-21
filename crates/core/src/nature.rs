//! Terra v1. Derive clearance from the persisted work ledger so replay and old
//! saves need no additional mutable object list.
use crate::management::{City, Status, Work};
use crate::terrain::Terrain;
use serde_json::{json, Value};
use std::collections::BTreeSet;

fn hash(seed: u32, x: i32, z: i32) -> u32 {
    let mut v = seed ^ (x as u32).wrapping_mul(0x9e3779b9) ^ (z as u32).wrapping_mul(0x85ebca6b);
    v ^= v >> 16;
    v = v.wrapping_mul(0x7feb352d);
    v ^= v >> 15;
    v = v.wrapping_mul(0x846ca68b);
    v ^ (v >> 16)
}

fn field(seed: u32, x: i32, z: i32, span: i32) -> i32 {
    let (a, b) = (x.div_euclid(span), z.div_euclid(span));
    let (u, v) = (x.rem_euclid(span), z.rem_euclid(span));
    let row = |j| {
        let h = |i| (hash(seed, i, j) & 255) as i32;
        (h(a) * (span - u) + h(a + 1) * u) / span
    };
    (row(b) * (span - v) + row(b + 1) * v) / span
}

/// One 12.5-unit sample. Bits 0..2 are feature, 3..10 vegetation,
/// 11..18 relief, 19..31 stable visual variation. Water owns no land cover.
#[no_mangle]
pub extern "C" fn natural_sample(seed: u32, x: i32, z: i32, zone: u32) -> u32 {
    if zone >= 4 {
        return 0;
    }
    let h = hash(seed ^ 0x5ad4, x, z);
    let moisture = (field(seed, x, z, 13) * 2 + field(seed ^ 37, x, z, 5)) / 3;
    let relief = field(seed ^ 159, x, z, 9);
    let bias = match zone {
        1 => 58,
        2 => -98,
        3 => 24,
        _ => -15,
    };
    let green = (moisture + bias).clamp(0, 255);
    let roll = (h % 100) as i32;
    let feature = if green > 125 && roll < (green - 104).min(74) {
        1
    } else if h % 200 == 199 || (zone == 2 || relief > 175) && roll >= 95 {
        2
    } else if roll < green / 9 {
        3
    } else if roll == 98 {
        4
    } else {
        0
    };
    feature | (green as u32) << 3 | (relief as u32) << 11 | (h & 0xfff80000)
}

pub fn survey(terrain: Option<&Terrain>) -> Value {
    terrain.map_or(Value::Null, |t| {
        let cells: Vec<_> = t
            .cells
            .iter()
            .enumerate()
            .map(|(i, c)| {
                u16::from(c.elevation)
                    | (u16::from(c.water) << 8)
                    | (u16::from(c.floodplain) << 9)
                    | (u16::from(t.flooded.contains(&i)) << 10)
            })
            .collect();
        json!({"cells":cells,"river":t.waterway})
    })
}

impl City {
    pub fn natural_clearance(&self) -> Value {
        if !self.greenfield {
            return Value::Null;
        }
        let mut plots: BTreeSet<_> = self
            .sites
            .iter()
            .enumerate()
            .filter(|(_, s)| s.kind >= 0 || s.building.is_some())
            .map(|(i, _)| i)
            .collect();
        let mut grid = self.serviced.clone();
        let mut paths = Vec::new();
        let mut active = BTreeSet::new();
        for p in self.plans.iter().flat_map(|plan| &plan.projects) {
            if !matches!(p.status, Status::Building | Status::Complete) {
                continue;
            }
            if p.work.building()
                || matches!(
                    p.work,
                    Work::Grade | Work::Power | Work::Water | Work::Demolition
                )
            {
                plots.extend(p.site);
            }
            if p.status == Status::Building {
                active.insert(p.id);
                if matches!(p.work, Work::Access | Work::Transport) {
                    grid.extend(&p.roads);
                }
                if let Some(c) = &p.corridor {
                    paths.push((c.profile.points, 14));
                }
            }
        }
        if let Some(t) = &self.terrain {
            for id in std::mem::take(&mut grid) {
                if let Some(r) = t.roads.get(id) {
                    paths.push((r.points, 14));
                }
            }
            paths.extend(t.corridors.iter().map(|c| (c.profile.points, 14)));
        }
        for street in &self.urban.streets {
            if street.commissioned || active.contains(&street.project) {
                paths.push((
                    street.points.map(|p| p.map(|x| x as f32)),
                    street.class.width(),
                ));
            }
        }
        json!({"plots":plots,"grid":grid,"paths":paths})
    }
}
