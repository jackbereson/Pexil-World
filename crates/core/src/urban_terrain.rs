//! Survey-aware urban patterns. Dry land components and surveyed bridges
//! determine which neighborhoods can actually be connected and developed.
use crate::management::{Area, City};
use crate::terrain::SurveyKind;
use crate::urban_design::{site_center, Sketch};
use crate::urban_geometry::RoadClass::{Arterial, Bridge, Collector, Local};
use crate::urban_layout::{Settings, Style};
use std::collections::{BTreeSet, VecDeque};
use std::f64::consts::TAU;

pub fn is_terrain_style(style: Style) -> bool {
    matches!(
        style,
        Style::Waterfront
            | Style::Organic
            | Style::CanalCity
            | Style::Archipelago
            | Style::HillsideTerraces
            | Style::Canyon
            | Style::CraterHabitat
            | Style::SpaceportIndustrialSpine
            | Style::Hybrid
    )
}
fn components(city: &City, area: &Area, size: usize) -> Result<Vec<BTreeSet<usize>>, String> {
    let terrain = city
        .terrain
        .as_ref()
        .ok_or("Survey the appropriate terrain for this planning style")?;
    let mut unseen: BTreeSet<_> = area
        .lots(size)?
        .into_iter()
        .filter(|&id| terrain.buildable(id))
        .collect();
    let mut result = vec![];
    while let Some(start) = unseen.pop_first() {
        let mut set = BTreeSet::from([start]);
        let mut queue = VecDeque::from([start]);
        while let Some(id) = queue.pop_front() {
            let x = id % size;
            let z = id / size;
            for n in [
                x.checked_sub(1).map(|_| id - 1),
                (x + 1 < size).then_some(id + 1),
                z.checked_sub(1).map(|_| id - size),
                (z + 1 < size).then_some(id + size),
            ]
            .into_iter()
            .flatten()
            {
                if unseen.remove(&n) {
                    set.insert(n);
                    queue.push_back(n);
                }
            }
        }
        if set.len() >= 8 {
            result.push(set);
        }
    }
    result.sort_by_key(|set| std::cmp::Reverse(set.len()));
    Ok(result)
}
fn bounds(component: &BTreeSet<usize>, size: usize) -> [usize; 4] {
    let mut r = [size, size, 0, 0];
    for &id in component {
        let x = id % size;
        let z = id / size;
        r[0] = r[0].min(x);
        r[1] = r[1].min(z);
        r[2] = r[2].max(x);
        r[3] = r[3].max(z);
    }
    r
}
fn component_grid(
    s: &mut Sketch,
    component: &BTreeSet<usize>,
    size: usize,
    spacing: usize,
    longitudinal: bool,
    phase: usize,
) {
    let [x0, z0, x1, z1] = bounds(component, size);
    let step = spacing.max(3);
    // Roads run through the surveyed dry component, leaving unroaded pads
    // inside its blocks. Each fragment is checked again against terrain.
    for &id in component {
        let x = id % size;
        let z = id / size;
        let [a, b] = site_center(id, size);
        let h = (z - z0 + phase).is_multiple_of(step) || z == z0 || z == z1;
        let v = (x - x0 + phase).is_multiple_of(step) || x == x0 || x == x1;
        if x < x1 && h && component.contains(&(id + 1)) {
            s.world_line(
                [a, b],
                site_center(id + 1, size),
                if longitudinal { Local } else { Collector },
            );
        }
        if z < z1 && v && component.contains(&(id + size)) {
            s.world_line(
                [a, b],
                site_center(id + size, size),
                if longitudinal { Arterial } else { Local },
            );
        }
    }
}
fn nearest_component(point: [i32; 2], groups: &[BTreeSet<usize>], size: usize) -> Option<usize> {
    groups
        .iter()
        .enumerate()
        .filter_map(|(i, c)| {
            c.iter()
                .map(|&id| {
                    let p = site_center(id, size);
                    (p[0] - point[0]).pow(2) + (p[1] - point[1]).pow(2)
                })
                .min()
                .map(|d| (d, i))
        })
        .min()
        .filter(|(d, _)| *d <= 90 * 90)
        .map(|(_, id)| id)
}
fn add_crossings(
    s: &mut Sketch,
    city: &City,
    area: &Area,
    groups: &[BTreeSet<usize>],
    size: usize,
) {
    if groups.len() < 2 {
        return;
    }
    let terrain = city.terrain.as_ref().unwrap();
    let mut candidates = vec![];
    for (id, c) in terrain.roads.iter().enumerate() {
        if !c.bridge || !c.allowed || terrain.closed.contains(&id) {
            continue;
        }
        let [a, _, b] = c.points.map(|p| p.map(|v| v.round() as i32));
        if !area.contains(a[0] as f64, a[1] as f64) || !area.contains(b[0] as f64, b[1] as f64) {
            continue;
        }
        let Some(x) = nearest_component(a, groups, size) else {
            continue;
        };
        let Some(y) = nearest_component(b, groups, size) else {
            continue;
        };
        if x != y {
            candidates.push((id, x, y, a, b));
        }
    }
    // Keep a minimum connecting set of the surveyed bridges. Additional
    // crossings can be developed by subsequent approved transport plans.
    let mut root: Vec<_> = (0..groups.len()).collect();
    for (_, x, y, a, b) in candidates {
        let old = root[y];
        let new = root[x];
        if old == new {
            continue;
        }
        s.world_line(a, b, Bridge);
        for r in &mut root {
            if *r == old {
                *r = new;
            }
        }
    }
}
fn wave_grid(s: &mut Sketch, settings: Settings, seed: u32) {
    let [width, depth] = s.size();
    let cols = ((width / (150. * settings.block_size as f64)).round() as usize).clamp(2, 8);
    let rows = ((depth / (150. * settings.block_size as f64)).round() as usize).clamp(2, 8);
    let phase = (seed % 1009) as f64 / 1009. * TAU;
    for i in 0..=cols {
        let x = -0.92 + 1.84 * i as f64 / cols as f64;
        let points = (0..=16)
            .map(|j| {
                let z = -0.92 + 1.84 * j as f64 / 16.;
                [x + 0.065 * (z * 4. + phase + i as f64).sin(), z]
            })
            .collect::<Vec<_>>();
        s.path(&points, if i % 3 == 0 { Collector } else { Local });
    }
    for i in 0..=rows {
        let z = -0.92 + 1.84 * i as f64 / rows as f64;
        let points = (0..=16)
            .map(|j| {
                let x = -0.92 + 1.84 * j as f64 / 16.;
                [x, z + 0.045 * (x * 5. + phase + i as f64).cos()]
            })
            .collect::<Vec<_>>();
        s.path(&points, if i % 3 == 0 { Arterial } else { Local });
    }
}
pub fn sketch(
    s: &mut Sketch,
    city: &City,
    area: &Area,
    settings: Settings,
    seed: u32,
    size: usize,
) -> Result<(), String> {
    match settings.style {
        Style::SpaceportIndustrialSpine => {
            let width = 0.24 + (seed % 3) as f64 * 0.025;
            s.grid([-0.96, -0.95, -width, 0.95], 2, 4, Collector);
            s.grid([width, -0.95, 0.96, 0.95], 2, 4, Collector);
            s.line([-width, -0.95], [-width, 0.95], Arterial);
            s.line([width, -0.95], [width, 0.95], Arterial);
            s.line([-width, -0.95], [width, -0.95], Arterial);
            s.line([-width, 0.95], [width, 0.95], Arterial);
            s.reserve(&[
                [-width + 0.02, -0.87],
                [width - 0.02, -0.87],
                [width - 0.02, 0.87],
                [-width + 0.02, 0.87],
            ]);
            return Ok(());
        }
        Style::Hybrid => {
            if let Some(styles) = settings.hybrid {
                if styles[0] == styles[1] || styles.iter().any(|&style| is_terrain_style(style)) {
                    return Err(
                        "Choose two distinct geometric planning styles for the hybrid district"
                            .into(),
                    );
                }
                let x0 = area
                    .polygon
                    .iter()
                    .map(|p| p[0])
                    .fold(f64::INFINITY, f64::min);
                let x1 = area
                    .polygon
                    .iter()
                    .map(|p| p[0])
                    .fold(f64::NEG_INFINITY, f64::max);
                let z0 = area
                    .polygon
                    .iter()
                    .map(|p| p[1])
                    .fold(f64::INFINITY, f64::min);
                let z1 = area
                    .polygon
                    .iter()
                    .map(|p| p[1])
                    .fold(f64::NEG_INFINITY, f64::max);
                let middle = (x0 + x1) / 2.;
                for (i, [left, right]) in [[x0, middle - 25.], [middle + 25., x1]]
                    .into_iter()
                    .enumerate()
                {
                    let sub = Area {
                        id: area.id.clone(),
                        name: area.name.clone(),
                        polygon: vec![[left, z0], [right, z0], [right, z1], [left, z1]],
                    };
                    let mut local = Sketch::new(&sub, settings.rotation);
                    let mut opts = settings;
                    opts.style = styles[i];
                    opts.hybrid = None;
                    crate::urban_patterns::sketch(
                        &mut local,
                        opts,
                        seed.wrapping_add(i as u32 * 7919),
                    )?;
                    s.roads.extend(local.roads);
                    s.reserved.extend(local.reserved);
                }
                return Ok(());
            }
            // Shared arterial between a compact radial center and an adjacent
            // rectangular commercial/industrial district.
            let center = [-0.48, 0.];
            let r = 0.39 + (seed % 5) as f64 * 0.01;
            for radius in [r * 0.48, r] {
                let path = (0..=8)
                    .map(|i| {
                        let a = TAU * i as f64 / 8.;
                        [center[0] + radius * a.cos(), center[1] + radius * a.sin()]
                    })
                    .collect::<Vec<_>>();
                s.path(&path, Collector);
            }
            for i in 0..8 {
                let a = TAU * i as f64 / 8.;
                s.line(
                    [
                        center[0] + r * 0.48 * a.cos(),
                        center[1] + r * 0.48 * a.sin(),
                    ],
                    [center[0] + r * a.cos(), center[1] + r * a.sin()],
                    Local,
                );
            }
            s.grid([0.08, -0.94, 0.94, 0.94], 2, 3, Local);
            s.line([center[0] + r, 0.], [0.94, 0.], Arterial);
            return Ok(());
        }
        _ => (),
    }
    let terrain = city.terrain.as_ref().ok_or(
        "This layout requires a surveyed terrain. Choose an appropriate world from the world menu.",
    )?;
    let kind = city.urban.survey;
    let required = match settings.style {
        Style::CanalCity => Some(SurveyKind::Canals),
        Style::Archipelago => Some(SurveyKind::Archipelago),
        Style::HillsideTerraces => Some(SurveyKind::Hillside),
        Style::Canyon => Some(SurveyKind::Canyon),
        Style::CraterHabitat => Some(SurveyKind::Crater),
        _ => None,
    };
    if required.is_some_and(|r| r != kind) {
        return Err(format!(
            "Select the {:?} terrain survey for this style",
            required.unwrap()
        ));
    }
    let groups = components(city, area, size)?;
    if groups.is_empty() {
        return Err("Choose a larger region of usable surveyed land".into());
    }
    match settings.style {
        Style::CraterHabitat => {
            let sides = 24;
            let shift = (seed % 5) as f64 * 0.006;
            for r in [0.30 + shift, 0.62 + shift, 0.92] {
                let points = (0..=sides)
                    .map(|i| {
                        let a = TAU * i as f64 / sides as f64;
                        [r * a.cos(), r * a.sin()]
                    })
                    .collect::<Vec<_>>();
                s.path(&points, if r > 0.8 { Arterial } else { Collector });
            }
            for i in 0..8 {
                let a = TAU * i as f64 / 8.;
                s.line(
                    [(0.3 + shift) * a.cos(), (0.3 + shift) * a.sin()],
                    [0.92 * a.cos(), 0.92 * a.sin()],
                    Local,
                );
            }
            s.reserve(&[[-0.16, -0.16], [0.16, -0.16], [0.16, 0.16], [-0.16, 0.16]]);
        }
        Style::HillsideTerraces => {
            let [x0, z0, x1, z1] = bounds(&groups[0], size);
            let step = (settings.block_size * 2).max(3) + (seed as usize % 2);
            for x in (x0..=x1).step_by(step) {
                for z in z0..z1 {
                    let a = z * size + x;
                    let b = a + size;
                    if groups[0].contains(&a) && groups[0].contains(&b) {
                        s.world_line(site_center(a, size), site_center(b, size), Arterial);
                    }
                }
            }
            // Cross each contour band with alternating short switchbacks.
            for z in (z0..=z1).step_by(step) {
                for x in x0..x1 {
                    let a = z * size + x;
                    let dz = if x % 2 == 0 && z < z1 { 1 } else { 0 };
                    let b = (z + dz) * size + x + 1;
                    if groups[0].contains(&a) && groups[0].contains(&b) {
                        s.world_line(site_center(a, size), site_center(b, size), Collector);
                    }
                    if dz == 1 && groups[0].contains(&(b - size)) {
                        s.world_line(site_center(b, size), site_center(b - size, size), Collector);
                    }
                }
            }
        }
        Style::Organic => {
            wave_grid(s, settings, seed);
            add_crossings(s, city, area, &groups, size);
        }
        Style::Waterfront => {
            if !area
                .lots(size)?
                .iter()
                .any(|&id| terrain.cells[id].water || terrain.cells[id].floodplain)
            {
                return Err("Select a surveyed shoreline or floodplain".into());
            }
            for g in &groups {
                component_grid(s, g, size, settings.block_size * 2, true, seed as usize % 2);
            }
            // Existing rivers supply the genuine curved shore alignment.
            if !terrain.waterway.is_empty() {
                for sign in [-1., 1.] {
                    let mut previous = None;
                    for p in terrain.waterway.iter().step_by(6) {
                        let next = [(p[0] + sign * 112.).round() as i32, p[1].round() as i32];
                        if let Some(from) = previous {
                            s.world_line(from, next, Arterial);
                        }
                        previous = Some(next);
                    }
                }
            }
            add_crossings(s, city, area, &groups, size);
        }
        Style::CanalCity | Style::Archipelago | Style::Canyon => {
            if groups.len() < 2 {
                return Err(
                    "Select an area spanning two or more dry surveyed banks or islands".into(),
                );
            }
            for g in &groups {
                component_grid(
                    s,
                    g,
                    size,
                    settings.block_size * 2,
                    settings.style == Style::Canyon,
                    seed as usize % 2,
                );
            }
            add_crossings(s, city, area, &groups, size);
        }
        _ => return Err("Unknown terrain planning style".into()),
    }
    // The bridge and island templates are expressed in surveyed world axes.
    // Only the recipes with explicit local curves apply the requested angle.
    Ok(())
}
