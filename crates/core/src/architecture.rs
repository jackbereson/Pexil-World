use crate::management::{Directive, Family};
use crate::services::ServiceKind;
use crate::utilities::Utility;
use crate::voxel::*;
use serde::Deserialize;
use std::f64::consts::{FRAC_PI_2, PI, TAU};
use std::sync::OnceLock;

#[derive(Deserialize)]
struct Entry {
    id: usize,
    role: String,
    height: usize,
    footprint: String,
    render: usize,
    era: Option<String>,
    parcels: Option<[usize; 2]>,
    #[serde(default)]
    landmark: bool,
}
fn entries() -> &'static [Entry] {
    static CATALOG: OnceLock<Vec<Entry>> = OnceLock::new();
    CATALOG.get_or_init(|| {
        serde_json::from_str(include_str!("../../../src/architecture-catalog.json"))
            .expect("maintained architecture catalog")
    })
}
pub fn design_id(
    directive: &Directive,
    stage: crate::strategy::Stage,
    size: usize,
) -> Result<Option<usize>, String> {
    let Some(id) = directive.area.id.strip_prefix("free-placement/design/") else {
        return Ok(None);
    };
    let id = id.parse::<usize>().map_err(|_| "Invalid architecture ID")?;
    let entry = entries()
        .get(id)
        .filter(|e| e.id == id)
        .ok_or("Unknown architecture")?;
    let minimum = if entry.landmark {
        crate::strategy::Stage::Metropolis
    } else {
        match entry.era.as_deref() {
            Some("Town") => crate::strategy::Stage::Town,
            Some("City") => crate::strategy::Stage::City,
            Some("Metropolis") => crate::strategy::Stage::Metropolis,
            _ => crate::strategy::Stage::Settlement,
        }
    };
    if stage < minimum {
        return Err(format!("Architecture requires {minimum:?} progression"));
    }
    let role_matches = match entry.role.as_str() {
        "residential" => directive.family == Family::Residential,
        "employment" => directive.family == Family::Employment,
        "industry" => directive.family == Family::Industry,
        "logistics" => directive.family == Family::Logistics,
        "waste" => directive.family == Family::Waste,
        "research" => directive.family == Family::Research,
        "spaceport" => directive.family == Family::Spaceport,
        "life_support" => directive.family == Family::LifeSupport,
        "power" => directive.family == Family::Utility && directive.utility == Some(Utility::Power),
        "water" => directive.family == Family::Utility && directive.utility == Some(Utility::Water),
        "school" => {
            directive.family == Family::Service && directive.service == Some(ServiceKind::School)
        }
        "clinic" => {
            directive.family == Family::Service && directive.service == Some(ServiceKind::Clinic)
        }
        "fire" => {
            directive.family == Family::Service && directive.service == Some(ServiceKind::Fire)
        }
        "police" => {
            directive.family == Family::Service && directive.service == Some(ServiceKind::Police)
        }
        "park" => {
            directive.family == Family::Service && directive.service == Some(ServiceKind::Park)
        }
        _ => false,
    };
    let [width, depth] = entry.parcels.unwrap_or([1, 1]);
    let count = width * depth;
    if !role_matches || directive.zone.len() != count || !directive.direct_placement() {
        return Err(
            "Architecture requires its matching function and one exact vacant parcel or its complete campus footprint".into(),
        );
    }
    if count > 1 {
        if directive.zone.iter().any(|&site| site >= size * size) {
            return Err("Campus footprint extends outside the city".into());
        }
        let x = directive.zone.iter().map(|site| site % size).min().unwrap();
        let y = directive.zone.iter().map(|site| site / size).min().unwrap();
        if x + width > size
            || y + depth > size
            || (y..y + depth)
                .any(|row| (x..x + width).any(|col| !directive.zone.contains(&(row * size + col))))
        {
            return Err("Campus requires its complete rectangular footprint".into());
        }
        let units = match directive.family {
            Family::Residential => 6 * u32::from(directive.levels),
            Family::Employment => 8 * u32::from(directive.levels),
            _ => 24,
        };
        if directive.target != units * count as u32 {
            return Err("Campus target must cover every required parcel".into());
        }
    }
    Ok(Some(id))
}

pub fn parcel_count(id: usize) -> usize {
    entries()
        .get(id)
        .and_then(|entry| entry.parcels)
        .map_or(1, |[w, d]| w * d)
}

pub fn render_height(kind: i32) -> usize {
    entries()
        .iter()
        .find(|entry| entry.render == kind as usize)
        .map_or(86, |entry| {
            let scale = entry
                .footprint
                .split('×')
                .filter_map(|part| part.parse::<usize>().ok())
                .max()
                .unwrap_or(1);
            (entry.height / scale).max(12)
        })
}

// The concept massing is drawn in a normalized 36-unit building pad.
// Scale elevation independently to the design height, leaving street rights
// of way and neighboring sites untouched. There is an empty voxel above it
// for mesh face generation at both LOD resolutions.
struct Design<'a> {
    grid: &'a mut Grid,
    height: usize,
}
#[derive(Clone, Copy)]
enum Form {
    Oval,
    Tapered,
    Waisted,
    Twisted,
    Leaning,
    Faceted,
    Polygon(usize),
    TwistedPolygon(usize),
    Capsule,
}

impl Design<'_> {
    /// Rasterize a rotated oval or faceted cross-section into horizontal runs.
    /// Curves remain stepped at the game's voxel resolution, with no change
    /// to the parcel boundaries or legacy voxel mesh ABI.
    #[allow(clippy::too_many_arguments)]
    fn section(
        &mut self,
        center: [f64; 2],
        radius: [f64; 2],
        rotation: f64,
        z: usize,
        h: usize,
        material: u8,
        facade: bool,
        sides: Option<usize>,
    ) {
        let [cx, cy] = center;
        let [rx, ry] = radius.map(|r| r.max(0.8));
        let (sin, cos) = rotation.sin_cos();
        let extent = rx.hypot(ry);
        let xmin = (cx - extent).floor().max(1.0) as usize;
        let xmax = (cx + extent).ceil().min(36.0) as usize;
        let ymin = (cy - extent).floor().max(1.0) as usize;
        let ymax = (cy + extent).ceil().min(36.0) as usize;
        for y in ymin..=ymax {
            let mut start = xmin;
            let mut previous = 0;
            for x in xmin..=xmax + 1 {
                let color = if x > xmax {
                    0
                } else {
                    let a = x as f64 + 0.5 - cx;
                    let b = y as f64 + 0.5 - cy;
                    let u = (a * cos + b * sin) / rx;
                    let v = (-a * sin + b * cos) / ry;
                    let radius_squared = u * u + v * v;
                    let distance = if let Some(n) = sides {
                        let half = PI / n as f64;
                        let angle = (v.atan2(u) + half).rem_euclid(2.0 * half) - half;
                        let outer = half.cos() / angle.cos();
                        radius_squared / (outer * outer)
                    } else {
                        radius_squared
                    };
                    if distance > 1.0 {
                        0
                    } else if facade && distance > 0.76 && (x + 2 * y).is_multiple_of(9) {
                        if (x + y + z / 4).is_multiple_of(17) {
                            LIGHT
                        } else if matches!(material, IVORY | WHITE | CREAM | GOLD) {
                            GLASS
                        } else {
                            STEEL
                        }
                    } else {
                        material
                    }
                };
                if color != previous {
                    if previous != 0 {
                        self.b(start, y, z, x - start, 1, h, previous);
                    }
                    start = x;
                    previous = color;
                }
            }
        }
    }

    fn oval(&mut self, center: [f64; 2], radius: [f64; 2], z: usize, h: usize, c: u8) {
        self.section(center, radius, 0.0, z, h, c, false, None);
    }

    #[allow(clippy::too_many_arguments)]
    fn polygon(
        &mut self,
        center: [f64; 2],
        radius: [f64; 2],
        z: usize,
        h: usize,
        sides: usize,
        rotation: f64,
        c: u8,
    ) {
        self.section(center, radius, rotation, z, h, c, false, Some(sides));
    }

    #[allow(clippy::too_many_arguments)]
    fn form(
        &mut self,
        center: [f64; 2],
        radius: [f64; 2],
        z: usize,
        h: usize,
        style: Form,
        material: u8,
    ) {
        for offset in (0..h).step_by(4) {
            let t = (offset as f64 + 2.0) / h as f64;
            let t = t.min(1.0);
            let (scale, angle, shift) = match style {
                Form::Oval => (1.0, 0.0, 0.0),
                Form::Tapered => (1.0 - 0.65 * t, 0.0, 0.0),
                Form::Waisted => (0.42 + 0.58 * (2.0 * t - 1.0).abs(), 0.0, 0.0),
                Form::Twisted => (0.92 - 0.22 * t, t * PI, 0.0),
                Form::Leaning => (1.0 - 0.26 * t, -0.3, 8.0 * (t - 0.5)),
                Form::Faceted => (0.92 - 0.36 * t, t * 0.8, 0.0),
                Form::Polygon(_) => (0.98 - 0.10 * t, 0.3, 0.0),
                Form::TwistedPolygon(_) => (1.0 - 0.25 * t, t * 2.7, 0.0),
                Form::Capsule => ((1.0 - (2.0 * t - 1.0).powi(2)).sqrt().max(0.28), 0.0, 0.0),
            };
            let c = [center[0] + shift, center[1] - shift * 0.3];
            let r = radius.map(|r| r * scale);
            let sides = match style {
                Form::Faceted => Some(4),
                Form::Polygon(n) | Form::TwistedPolygon(n) => Some(n),
                _ => None,
            };
            let belt = offset % 20 == 16;
            self.section(
                c,
                r,
                angle,
                z + offset,
                if belt { 3 } else { 4 },
                material,
                true,
                sides,
            );
            if belt {
                self.section(
                    c,
                    r.map(|r| r + 0.35),
                    angle,
                    z + offset + 3,
                    1,
                    if matches!(material, IVORY | WHITE | CREAM | GOLD) {
                        STEEL
                    } else {
                        IVORY
                    },
                    false,
                    sides,
                );
            }
        }
    }

    /// A solid ellipsoid or hemisphere, drawn in normalized elevation units.
    fn ellipsoid(
        &mut self,
        center: [f64; 2],
        radius: [f64; 2],
        z: usize,
        h: usize,
        c: u8,
        dome: bool,
    ) {
        for offset in (0..h).step_by(3) {
            let t = (offset as f64 + 1.5) / h as f64;
            let v = if dome { t } else { 2.0 * t - 1.0 };
            let scale = (1.0 - v * v).max(0.0).sqrt();
            self.oval(
                center,
                radius.map(|r| r * scale),
                z + offset,
                3,
                if offset % 15 == 0 { IVORY } else { c },
            );
        }
    }

    /// Swept tube in a vertical, horizontal, or inclined plane.
    #[allow(clippy::too_many_arguments)]
    fn arc(
        &mut self,
        center: [f64; 3],
        a: [f64; 3],
        b: [f64; 3],
        start: f64,
        end: f64,
        radius: usize,
        material: u8,
    ) {
        for step in 0..=96 {
            let angle = start + (end - start) * step as f64 / 96.0;
            let (sin, cos) = angle.sin_cos();
            let point: [f64; 3] = std::array::from_fn(|i| center[i] + a[i] * cos + b[i] * sin);
            let x = point[0].round().clamp(1.0, 35.0) as usize;
            let y = point[1].round().clamp(1.0, 35.0) as usize;
            let z = point[2].round().clamp(0.0, 98.0) as usize;
            self.disk(x, y, z, radius, radius * 2 + 2, material);
        }
    }

    fn loop_tube(
        &mut self,
        center: [f64; 3],
        a: [f64; 3],
        b: [f64; 3],
        radius: usize,
        material: u8,
    ) {
        self.arc(center, a, b, 0.0, TAU, radius, material);
    }

    #[allow(clippy::too_many_arguments)]
    fn b(&mut self, x: usize, y: usize, z: usize, w: usize, d: usize, h: usize, c: u8) {
        if z >= 100 || x >= 37 || y >= 37 {
            return;
        }
        let start = 1 + z * self.height / 100;
        let end = 1 + (z + h).min(100) * self.height / 100;
        self.grid.fill(
            x,
            y,
            start,
            w.min(37 - x),
            d.min(37 - y),
            (end - start).max(1),
            c,
        );
    }
    fn disk(&mut self, x: usize, y: usize, z: usize, r: usize, h: usize, c: u8) {
        if z >= 100 {
            return;
        }
        let r = r.min(x).min(y).min(36 - x).min(36 - y);
        let start = 1 + z * self.height / 100;
        let end = 1 + (z + h).min(100) * self.height / 100;
        self.grid.disk(x, y, start, r, (end - start).max(1), c);
    }
    #[allow(clippy::too_many_arguments)]
    fn tower(&mut self, x: usize, y: usize, w: usize, d: usize, z: usize, h: usize, c: u8) {
        self.b(x, y, z, w, d, h, INK);
        for level in (z + 2..z + h.saturating_sub(1)).step_by(5) {
            self.b(x, y, level, w, d, 1, STEEL);
            for a in (x + 1..x + w - 1).step_by(4) {
                self.b(
                    a,
                    y + d - 1,
                    level + 1,
                    2,
                    1,
                    2,
                    if (a + level) % 9 < 2 { LIGHT } else { c },
                );
            }
            for a in (y + 1..y + d - 1).step_by(4) {
                self.b(x + w - 1, a, level + 1, 1, 2, 2, c);
            }
        }
        self.b(x, y, z + h, w, d, 2, c);
    }
    fn beam(&mut self, a: [usize; 3], b: [usize; 3], c: u8) {
        let n = (0..3).map(|i| a[i].abs_diff(b[i])).max().unwrap().max(1);
        for t in 0..=n {
            let p = std::array::from_fn::<_, 3, _>(|i| (a[i] * (n - t) + b[i] * t) / n);
            self.b(p[0], p[1], p[2], 2, 2, 3, c);
        }
    }
    fn tree(&mut self, x: usize, y: usize, z: usize) {
        self.b(x, y, z, 1, 1, 10, RUST);
        self.disk(x, y, z + 7, 2, 8, LEAF);
        self.disk(x, y, z + 14, 1, 7, LIME);
    }
    #[allow(clippy::too_many_arguments)]
    fn tank(&mut self, x: usize, y: usize, z: usize, r: usize, h: usize, c: u8) {
        self.disk(x, y, z, r, 3, STEEL);
        self.disk(x, y, z + 3, r - 1, h, c);
        self.disk(x, y, z + h, r, 4, IVORY);
        self.disk(x, y, z + h + 3, r - 2, 4, MINT);
    }
    fn deck(&mut self, z: usize, c: u8) {
        self.b(3, 3, z, 32, 32, 3, STEEL);
        self.b(4, 4, z + 3, 30, 30, 2, c);
    }
    fn build(&mut self, id: i32) {
        match id {
            8 | 11 | 13 | 16 | 17 | 18 | 41 | 45 | 48 | 52 | 53 | 56 | 58 | 62 | 63 | 64 | 67
            | 74 | 92 | 98 => self.deck(0, IVORY),
            31..=40 | 81..=90 => {
                self.oval([18.0, 18.0], [16.0, 13.0], 0, 3, STEEL);
                self.oval([18.0, 18.0], [14.0, 11.0], 3, 2, SEA);
            }
            _ => {
                self.oval([18.0, 18.0], [16.0, 15.0], 0, 3, STEEL);
                self.oval([18.0, 18.0], [14.0, 13.0], 3, 2, IVORY);
            }
        }
        match id {
            // Towers and offices
            1 => {
                for z in (5..86).step_by(3) {
                    let t = z as f64 / 86.0;
                    let bend = (PI * t).sin() * 4.0;
                    let radius = 5.0 - 2.0 * t;
                    self.section(
                        [8.0 + bend, 18.0],
                        [radius, 8.0 - 3.0 * t],
                        -0.55,
                        z,
                        3,
                        SEA,
                        true,
                        Some(6),
                    );
                    self.section(
                        [29.0 - bend, 18.0],
                        [radius, 7.0 - 2.0 * t],
                        0.55,
                        z,
                        3,
                        GLASS,
                        true,
                        Some(6),
                    );
                }
                self.loop_tube(
                    [18.0, 19.0, 64.0],
                    [10.0, -5.0, 0.0],
                    [0.0, 0.0, 24.0],
                    2,
                    GOLD,
                );
                self.loop_tube(
                    [18.0, 20.0, 64.0],
                    [8.0, -4.0, 0.0],
                    [0.0, 0.0, 20.0],
                    1,
                    LIGHT,
                );
            }
            2 => {
                for (x, y, h) in [(9.0, 10.0, 78), (19.0, 16.0, 94), (27.0, 25.0, 66)] {
                    self.form([x, y], [5.0, 10.0], 4, h, Form::Leaning, GLASS);
                    self.arc(
                        [x, y, 40.0],
                        [2.0, 0.0, 0.0],
                        [0.0, 5.0, 35.0],
                        -FRAC_PI_2,
                        FRAC_PI_2,
                        1,
                        SEA,
                    );
                }
                self.oval([18.0, 18.0], [14.0, 10.0], 4, 2, SEA);
            }
            3 => {
                self.form(
                    [18.0, 18.0],
                    [10.0, 10.0],
                    4,
                    74,
                    Form::TwistedPolygon(3),
                    IVORY,
                );
                self.polygon([18.0, 18.0], [12.0, 12.0], 75, 9, 3, 0.6, GOLD);
                self.ellipsoid([18.0, 18.0], [6.0, 6.0], 83, 11, GLASS, false);
                self.loop_tube(
                    [18.0, 18.0, 89.0],
                    [10.0, 0.0, 0.0],
                    [0.0, 10.0, 0.0],
                    1,
                    LIGHT,
                );
            }
            4 => {
                for i in 0..7 {
                    let z = 4 + i * 13;
                    self.polygon(
                        [18.0 + (i % 3) as f64 * 1.1, 18.0],
                        [14.0 - i as f64 * 0.6, 12.5],
                        z,
                        11,
                        5,
                        i as f64 * 0.37,
                        INK,
                    );
                    self.polygon(
                        [18.0 + (i % 3) as f64 * 1.1, 18.0],
                        [14.0 - i as f64 * 0.6, 12.5],
                        z + 11,
                        2,
                        5,
                        i as f64 * 0.37,
                        RED,
                    );
                }
            }
            5 => {
                self.form([18.0, 18.0], [6.0, 6.0], 4, 90, Form::Polygon(6), SEA);
                for i in 0..5 {
                    let angle = i as f64 * TAU / 5.0;
                    let center = [18.0 + 10.0 * angle.cos(), 18.0 + 10.0 * angle.sin()];
                    let z = 12 + i * 14;
                    self.section(center, [7.0, 3.6], angle, z, 12, GLASS, true, None);
                    self.section(center, [7.0, 4.0], angle, z + 12, 2, SOLAR, false, None);
                }
            }
            6 => {
                self.form([18.0, 18.0], [8.0, 6.0], 4, 90, Form::Twisted, INK);
                for z in (6..91).step_by(2) {
                    let a = z as f64 * 0.17;
                    let center = [18.0 + 10.0 * a.cos(), 18.0 + 10.0 * a.sin()];
                    self.section(center, [5.5, 2.5], a + FRAC_PI_2, z, 4, IVORY, false, None);
                }
                self.oval([18.0, 18.0], [14.0, 10.0], 91, 4, WHITE);
            }
            7 => {
                self.beam([18, 18, 5], [10, 12, 53], STEEL);
                self.beam([18, 18, 5], [26, 23, 53], STEEL);
                self.form([11.0, 11.0], [9.0, 8.0], 48, 46, Form::Capsule, SEA);
                self.form([26.0, 24.0], [8.0, 9.0], 47, 44, Form::Capsule, GLASS);
                self.ellipsoid([26.0, 24.0], [5.0, 5.0], 28, 20, GOLD, false);
                self.arc(
                    [18.0, 18.0, 53.0],
                    [12.0, 4.0, 0.0],
                    [0.0, 0.0, 8.0],
                    0.0,
                    PI,
                    1,
                    IVORY,
                );
            }
            8 => {
                for i in 0..9 {
                    let h = 43 + (i * 19) % 51;
                    self.tower(
                        4 + 3 * i,
                        9,
                        3,
                        19,
                        4,
                        h,
                        if i % 2 == 0 { IVORY } else { INK },
                    );
                }
            }
            9 => {
                for (a, b) in [
                    ([18, 7, 5], [4, 7, 48]),
                    ([4, 7, 48], [18, 7, 94]),
                    ([18, 7, 94], [31, 7, 48]),
                    ([31, 7, 48], [18, 7, 5]),
                ] {
                    self.beam(a, b, STEEL);
                    self.beam([a[0], 29, a[2]], [b[0], 29, b[2]], GOLD);
                }
                self.form([18.0, 18.0], [9.0, 7.0], 35, 26, Form::Faceted, GLASS);
                self.loop_tube(
                    [18.0, 18.0, 47.0],
                    [11.5, 0.0, 0.0],
                    [0.0, 11.5, 0.0],
                    1,
                    LIGHT,
                );
            }
            10 => {
                self.form(
                    [18.0, 18.0],
                    [11.0, 11.0],
                    4,
                    76,
                    Form::TwistedPolygon(6),
                    SEA,
                );
                self.polygon([18.0, 18.0], [10.0, 10.0], 78, 5, 6, 0.25, STEEL);
                for i in 0..6 {
                    let a = i as f64 * TAU / 6.0;
                    let x = (18.0 + 12.0 * a.cos()) as usize;
                    let y = (18.0 + 12.0 * a.sin()) as usize;
                    self.beam([18, 18, 80], [x, y, 96], WHITE);
                    self.disk(x, y, 94, 1, 4, BEACON);
                }
            }
            // Megablocks
            11 => {
                for x in [4, 14, 24] {
                    self.tower(x, 6, 9, 25, 18, 65, CREAM);
                    self.b(x + 2, 6, 4, 5, 7, 14, STEEL);
                }
                self.b(4, 6, 83, 29, 25, 3, LEAF);
                self.b(12, 14, 86, 12, 9, 10, IVORY);
            }
            12 => {
                for z in (6..92).step_by(4) {
                    let t = z as f64 / 92.0;
                    let r = 4.0 + 12.0 * t;
                    self.polygon(
                        [18.0, 18.0],
                        [r, r],
                        z,
                        3,
                        3,
                        0.2 + t * 0.6,
                        if z % 12 == 6 { GLASS } else { SEA },
                    );
                    self.polygon(
                        [18.0, 18.0],
                        [r + 0.4, r + 0.4],
                        z + 3,
                        1,
                        3,
                        0.2 + t * 0.6,
                        IVORY,
                    );
                }
                self.polygon([18.0, 18.0], [15.0, 15.0], 92, 3, 3, 0.8, GLASS);
            }
            13 => {
                self.tower(4, 5, 10, 28, 4, 86, CREAM);
                self.tower(24, 5, 10, 28, 4, 86, GLASS);
                for z in [18, 41, 65] {
                    self.b(12, 13, z, 14, 9, 4, GLASS);
                }
                self.b(16, 7, 4, 6, 20, 3, SEA);
            }
            14 => {
                for i in 0..8 {
                    let angle = i as f64 * TAU / 8.0;
                    let position = [18.0 + 12.0 * angle.cos(), 18.0 + 12.0 * angle.sin()];
                    self.form(position, [5.0, 5.0], 4, 64, Form::Polygon(6), STEEL);
                    self.section(position, [5.4, 5.4], angle, 67, 3, RED, false, Some(6));
                }
                self.polygon([18.0, 18.0], [15.0, 15.0], 4, 7, 8, 0.35, INK);
                self.form([18.0, 18.0], [7.0, 7.0], 11, 41, Form::Polygon(8), GLASS);
            }
            15 => {
                self.oval([18.0, 16.0], [15.0, 11.0], 4, 9, STEEL);
                for i in 0..7 {
                    let r = 14.5 - i as f64 * 1.3;
                    self.section(
                        [18.0, 13.0 + i as f64 * 1.3],
                        [r, 0.7 * r],
                        i as f64 * 0.12,
                        11 + i * 8,
                        7,
                        if i % 2 == 0 { CREAM } else { SEA },
                        true,
                        None,
                    );
                }
                self.ellipsoid([18.0, 20.0], [8.0, 5.5], 68, 24, GLASS, true);
                self.arc(
                    [18.0, 20.0, 64.0],
                    [12.0, 0.0, 0.0],
                    [0.0, 6.0, 7.0],
                    0.0,
                    PI,
                    1,
                    GOLD,
                );
            }
            16 => {
                for (x, y) in [(7.0, 7.0), (29.0, 7.0), (7.0, 29.0), (29.0, 29.0)] {
                    self.form([x, y], [4.0, 4.0], 4, 90, Form::Polygon(8), SEA);
                }
                for (z, a) in [(23, 0.3), (49, -0.6), (74, 1.1)] {
                    self.section([18.0, 18.0], [17.0, 7.0], a, z, 10, GLASS, true, None);
                    self.section([18.0, 18.0], [17.0, 7.3], a, z + 10, 2, LIGHT, false, None);
                }
            }
            17 => {
                self.b(6, 6, 4, 26, 26, 7, STEEL);
                for i in 0..7 {
                    self.b(7 + i % 2 * 5, 6, 11 + i * 11, 21, 26, 7, INK);
                    self.b(5, 9, 18 + i * 11, 25, 20, 2, GOLD);
                }
                self.beam([29, 29, 4], [29, 29, 95], RED);
                self.b(11, 27, 91, 20, 3, 3, GOLD);
            }
            18 => {
                for i in 0..7 {
                    let z = 4 + i * 11;
                    let r = 15.0 - i as f64 * 1.5;
                    let cx = 16.0 + i as f64 * 0.9;
                    self.oval(
                        [cx, 18.0],
                        [r, 13.4 - i as f64],
                        z,
                        10,
                        if i % 2 == 0 { CREAM } else { GLASS },
                    );
                    self.oval([cx, 18.0], [r + 0.6, 13.9 - i as f64], z + 10, 2, LEAF);
                    if i < 5 {
                        self.tree((cx + r - 3.0).min(33.0) as usize, 19, z + 12);
                    }
                }
            }
            19 => {
                for (x, y, z) in [
                    (10.0, 10.0, 5),
                    (25.0, 10.0, 16),
                    (18.0, 18.0, 25),
                    (10.0, 26.0, 13),
                    (25.0, 26.0, 4),
                ] {
                    self.form([x, y], [8.0, 8.0], z, 60, Form::Polygon(6), CREAM);
                    self.polygon([x, y], [7.5, 7.5], z + 60, 3, 6, 0.3, GOLD);
                    self.polygon([x, y], [3.0, 3.0], z + 53, 13, 6, 0.3, INK);
                    self.polygon([x, y], [2.0, 2.0], z + 66, 1, 6, 0.3, LIGHT);
                }
            }
            20 => {
                self.form([9.5, 18.0], [8.0, 14.0], 4, 90, Form::Leaning, GLASS);
                self.form([27.0, 18.0], [7.0, 14.0], 4, 90, Form::Twisted, SEA);
                for z in [20, 42, 64] {
                    self.section(
                        [18.0, 18.0],
                        [14.0, 5.0],
                        0.3 + (z as f64) * 0.04,
                        z,
                        5,
                        LEAF,
                        false,
                        None,
                    );
                    self.tree(16, 22, z + 5);
                }
            }
            // Roofs, domes and gateways
            21 => {
                self.oval([18.0, 18.0], [13.0, 13.0], 4, 3, SEA);
                self.ellipsoid([18.0, 18.0], [15.0, 14.0], 47, 43, GLASS, true);
                self.oval([18.0, 18.0], [15.0, 14.0], 46, 4, IVORY);
                for i in 0..9 {
                    let a = i as f64 * TAU / 9.0;
                    for z in (8..48).step_by(3) {
                        let r = 11.0 + 2.0 * (z as f64 * 0.23 + a).sin();
                        self.oval(
                            [18.0 + r * a.cos(), 18.0 + r * a.sin()],
                            [1.4, 1.4],
                            z,
                            4,
                            MINT,
                        );
                    }
                }
            }
            22 => {
                self.oval([18.0, 18.0], [15.0, 13.0], 4, 7, SEA);
                for i in 0..8 {
                    let angle = i as f64 * 0.66;
                    let center = [18.0 + 4.0 * angle.cos(), 18.0 + 4.0 * angle.sin()];
                    let r = 13.0 - i as f64;
                    self.section(
                        center,
                        [r, 6.0],
                        angle,
                        11 + i * 9,
                        10,
                        if i % 2 == 0 { IVORY } else { GOLD },
                        false,
                        None,
                    );
                }
                self.arc(
                    [18., 18., 48.],
                    [10., -4., 0.],
                    [0., 0., 35.],
                    -1.3,
                    2.65,
                    1,
                    LIGHT,
                );
            }
            23 => {
                self.ellipsoid([18., 18.], [15., 15.], 7, 76, SEA, true);
                for i in 0..6 {
                    let angle = i as f64 * TAU / 6.0;
                    self.arc(
                        [18., 18., 7.],
                        [14.5 * angle.cos(), 14.5 * angle.sin(), 0.],
                        [0., 0., 76.],
                        0.,
                        FRAC_PI_2,
                        1,
                        IVORY,
                    );
                }
                self.loop_tube([18., 18., 35.], [14., 0., 0.], [0., 14., 0.], 1, LIGHT);
            }
            24 => {
                self.b(4, 7, 4, 30, 24, 7, INK);
                for i in 0..7 {
                    let x = 5.0 + i as f64 * 4.5;
                    self.arc([x, 18., 20.], [0., 12., 0.], [0., 0., 52.], 0., PI, 1, GOLD);
                    for y in [6, 29] {
                        self.disk(x.round() as usize, y, 4, 1, 17, IVORY);
                    }
                }
                self.b(5, 13, 11, 28, 5, 10, RED);
                self.b(5, 24, 11, 28, 5, 10, GLASS);
            }
            25 => {
                for y in [5.0, 11.0, 17.0, 23.0, 29.0] {
                    self.arc(
                        [18., y, 15.],
                        [12., 0., 0.],
                        [0., 0., 76.],
                        0.,
                        PI,
                        1,
                        IVORY,
                    );
                    self.disk(6, y as usize, 4, 2, 17, GLASS);
                    self.disk(30, y as usize, 4, 2, 17, GLASS);
                }
                self.b(4, 5, 4, 3, 26, 29, GLASS);
                self.b(31, 5, 4, 3, 26, 29, GLASS);
                self.loop_tube([18., 29., 51.], [6., 0., 0.], [0., 0., 19.], 1, MINT);
            }
            26 => {
                self.polygon([8., 9.], [6., 6.], 4, 20, 5, 0.4, STEEL);
                self.polygon([28., 27.], [7., 7.], 4, 26, 5, -0.3, STEEL);
                self.arc(
                    [18., 18., 20.],
                    [10., 9., 0.],
                    [0., 0., 72.],
                    0.,
                    PI,
                    2,
                    STEEL,
                );
                self.arc([18., 18., 20.], [9., 8., 0.], [0., 0., 67.], 0., PI, 1, SEA);
                for z in (29..90).step_by(4) {
                    self.disk(18, 18, z, 1, 2, LIGHT);
                }
            }
            27 => {
                self.ellipsoid([10., 11.], [8., 8.], 5, 58, GLASS, true);
                self.ellipsoid([27., 13.], [7., 8.], 5, 71, MINT, true);
                self.ellipsoid([18., 26.], [9., 8.], 5, 49, SEA, true);
                self.oval([18., 18.], [5., 4.], 5, 2, SEA);
                self.tree(18, 18, 8);
            }
            28 => {
                self.form([18., 18.], [7., 9.], 4, 30, Form::Oval, GLASS);
                for i in 0..10 {
                    let t = i as f64 / 9.0;
                    let y = 5. + 28. * t;
                    let z = 33 + (45.0 * (t * PI).sin()) as usize;
                    self.section([10., y], [9., 3.0 + t], 0.25, z, 5, IVORY, false, Some(5));
                    self.section(
                        [27., y],
                        [8., 3.0 + t],
                        -0.25,
                        z + 5,
                        5,
                        SEA,
                        false,
                        Some(5),
                    );
                }
            }
            29 => {
                self.form([18., 18.], [13., 13.], 4, 75, Form::Waisted, GOLD);
                self.oval([18., 18.], [15., 15.], 78, 6, RUST);
                self.oval([18., 18.], [13.8, 13.8], 84, 3, GOLD);
                for i in 0..12 {
                    let a = i as f64 * TAU / 12.;
                    self.oval(
                        [18. + 10.5 * a.cos(), 18. + 10.5 * a.sin()],
                        [1.2, 1.2],
                        87,
                        2,
                        LIGHT,
                    );
                }
                self.disk(18, 18, 88, 4, 2, IVORY);
            }
            30 => {
                self.b(4, 4, 4, 30, 30, 4, WHITE);
                for y in (5..=32).step_by(3) {
                    let z = 13 + (y - 5) * 2;
                    self.arc(
                        [18., y as f64, z as f64],
                        [13., 0., 0.],
                        [0., 0., 28.],
                        0.,
                        PI,
                        1,
                        GLASS,
                    );
                    self.b(17, y, z, 3, 3, 3, SEA);
                }
                self.b(4, 5, 9, 30, 3, 15, IVORY);
            }
            // Floating concepts, with ground-level landing or anchor pads.
            31 => {
                self.oval([18., 18.], [14., 12.], 4, 2, SEA);
                for z in (46..82).step_by(3) {
                    let t = (z - 46) as f64 / 36.0;
                    let r = 1.5 + 12.5 * t;
                    self.section(
                        [17. + 2. * t.sin(), 18.],
                        [r, 0.8 * r],
                        t * 0.7,
                        z,
                        3,
                        if z % 9 == 1 { RUST } else { ROCK },
                        false,
                        Some(5),
                    );
                }
                self.oval([18., 18.], [14., 12.], 82, 3, LEAF);
                for (x, y) in [(9, 18), (19, 11), (26, 22)] {
                    self.tree(x, y, 85);
                }
                for z in (9..83).step_by(3) {
                    self.oval(
                        [25. + (z as f64 * 0.07).sin() * 1.6, 19.],
                        [1.1, 1.4],
                        z,
                        3,
                        SEA,
                    );
                }
            }
            32 => {
                self.oval([18., 18.], [14., 12.], 43, 6, CREAM);
                for (i, (x, y)) in [
                    (8., 8.),
                    (18., 7.),
                    (28., 9.),
                    (8., 27.),
                    (18., 29.),
                    (28., 27.),
                ]
                .into_iter()
                .enumerate()
                {
                    self.ellipsoid(
                        [x, y],
                        [4.3, 5.0],
                        67,
                        29,
                        if i % 2 == 0 { RED } else { GOLD },
                        false,
                    );
                    self.beam(
                        [x as usize, y as usize, 48],
                        [x as usize, y as usize, 69],
                        STEEL,
                    );
                }
                self.oval([18., 18.], [8., 5.], 50, 4, GLASS);
            }
            33 => {
                self.arc(
                    [18., 18., 66.],
                    [11., -4., 0.],
                    [0., 0., 28.],
                    0.45,
                    5.5,
                    3,
                    IVORY,
                );
                self.arc(
                    [18., 18., 66.],
                    [10., -3., 0.],
                    [0., 0., 26.],
                    0.65,
                    5.25,
                    2,
                    GLASS,
                );
                for z in [47, 61, 75] {
                    self.oval([12., 20.], [5., 3.], z, 5, SEA);
                }
                self.oval([18., 18.], [4., 4.], 5, 3, STEEL);
            }
            34 => {
                self.polygon([18., 18.], [16., 16.], 70, 8, 3, 0.5, STEEL);
                self.polygon([18., 18.], [14., 14.], 79, 4, 3, 0.5, SEA);
                for i in 0..3 {
                    let a = 0.5 + i as f64 * TAU / 3.;
                    let x = 18. + 10. * a.cos();
                    let y = 18. + 10. * a.sin();
                    self.ellipsoid([x, y], [4.2, 4.2], 52, 18, INK, false);
                    self.oval([x, y], [3., 3.], 51, 3, LIGHT);
                }
                self.ellipsoid([18., 18.], [6., 8.], 80, 13, GLASS, true);
            }
            35 => {
                for (i, z) in [36, 48, 59, 70].into_iter().enumerate() {
                    let r = 13.0 - i as f64 * 2.2;
                    self.ellipsoid(
                        [17. + i as f64 * 0.6, 18.],
                        [r, 0.7 * r],
                        z,
                        11,
                        ROCK,
                        false,
                    );
                }
                self.form([18., 18.], [5.5, 5.5], 82, 13, Form::Polygon(6), RED);
                self.polygon([18., 18.], [7., 7.], 93, 3, 6, 0.3, GOLD);
            }
            36 => {
                self.ellipsoid([18., 18.], [13., 13.], 33, 22, GLASS, false);
                self.oval([18., 18.], [12., 12.], 58, 3, STEEL);
                self.ellipsoid([18., 18.], [13., 13.], 71, 25, SEA, true);
                self.loop_tube([18., 18., 62.], [14., 0., 0.], [0., 14., 0.], 1, LIGHT);
                self.loop_tube([18., 18., 66.], [12., 0., 0.], [0., 10., 5.], 1, GOLD);
            }
            37 => {
                for (x, y, z, rotation) in [(10., 18., 48, 0.3), (26., 18., 56, -0.4)] {
                    for i in 0..9 {
                        let r = 2. + i as f64 * 0.72;
                        self.section(
                            [x, y],
                            [r, 0.8 * r],
                            rotation,
                            z + i * 4,
                            4,
                            if i % 3 == 0 { IVORY } else { GLASS },
                            false,
                            Some(6),
                        );
                    }
                    self.arc(
                        [18., 18., 12.],
                        [x - 18., 0., 0.],
                        [0., 0., 40.],
                        0.,
                        FRAC_PI_2,
                        1,
                        SEA,
                    );
                }
                self.ellipsoid([18., 18.], [6., 6.], 4, 20, SEA, false);
            }
            38 => {
                self.ellipsoid([18., 18.], [8.5, 8.5], 52, 35, INK, false);
                self.oval([18., 22.], [5.5, 4.], 66, 9, LIGHT);
                self.loop_tube([18., 18., 70.], [13., 0., 0.], [0., 0., 26.], 1, STEEL);
                self.loop_tube([18., 18., 70.], [0., 13., 0.], [0., 0., 26.], 1, GOLD);
                self.loop_tube([18., 18., 70.], [13., 0., 0.], [0., 13., 8.], 1, MINT);
            }
            39 => {
                for (x, y, z) in [
                    (7., 7., 52),
                    (12., 15., 66),
                    (18., 24., 78),
                    (25., 15., 66),
                    (29., 7., 52),
                ] {
                    self.ellipsoid([x, y], [4.1, 5.2], z, 14, SEA, false);
                    self.polygon([x, y], [6.5, 4.5], z + 8, 3, 3, 0.6, IVORY);
                }
                self.loop_tube([18., 18., 60.], [12., 0., 0.], [0., 12., 9.], 1, GOLD);
                self.disk(18, 18, 4, 5, 3, STEEL);
            }
            40 => {
                for z in (43..93).step_by(3) {
                    let r = 2. + (z - 43) as f64 * 0.22;
                    self.polygon(
                        [18., 18.],
                        [r, r],
                        z,
                        3,
                        3,
                        0.5,
                        if z % 9 == 7 { GOLD } else { INK },
                    );
                }
                for (x, y) in [(4, 4), (31, 4), (18, 31)] {
                    self.beam([x, y, 4], [18, 18, 44], MINT);
                    self.polygon([x as f64, y as f64], [2.7, 2.7], 4, 3, 3, 0., STEEL);
                }
            }
            // Mobility and transport architecture
            41 => {
                self.form([18., 18.], [5., 5.], 4, 86, Form::Polygon(6), GLASS);
                for (z, a) in [(14, 0.), (38, FRAC_PI_2), (62, 0.)] {
                    self.section([18., 18.], [16., 5.2], a, z, 8, STEEL, false, None);
                    self.section([18., 18.], [15., 4.4], a, z + 8, 5, GLASS, true, None);
                }
            }
            42 => {
                self.oval([18., 18.], [14., 11.], 4, 26, CREAM);
                self.ellipsoid([18., 18.], [14., 11.], 29, 28, IVORY, true);
                self.loop_tube([18., 29., 70.], [10., 0., 0.], [0., 0., 23.], 2, STEEL);
                self.beam([18, 29, 70], [18, 29, 88], GOLD);
                self.beam([18, 29, 70], [25, 29, 70], INK);
            }
            43 => {
                self.form([18., 18.], [5.5, 5.5], 4, 86, Form::Polygon(6), GLASS);
                for i in 0..72 {
                    let t = i as f64 * TAU / 24.;
                    let center = [18. + 11. * t.cos(), 18. + 11. * t.sin()];
                    self.section(
                        center,
                        [4., 2.2],
                        t + FRAC_PI_2,
                        8 + i,
                        5,
                        ROAD,
                        false,
                        None,
                    );
                    self.section(
                        [18. + 13.5 * t.cos(), 18. + 13.5 * t.sin()],
                        [1.2, 1.2],
                        0.0,
                        11 + i,
                        3,
                        LIGHT,
                        false,
                        None,
                    );
                }
            }
            44 => {
                self.oval([18., 18.], [15., 13.], 4, 4, SEA);
                self.form([18., 18.], [5., 5.], 8, 78, Form::Tapered, IVORY);
                for i in 0..3 {
                    let a = i as f64 * TAU / 3. - 0.5;
                    for j in 0..18 {
                        let r = j as f64 * 0.8;
                        let angle = a + (r / 14.).powi(2) * 0.18;
                        let pos = [18. + r * angle.cos(), 18. + r * angle.sin()];
                        self.section(pos, [2.8, 2.], angle, 24, 7, STEEL, false, None);
                    }
                    let x = (18. + 14. * a.cos()).round() as usize;
                    let y = (18. + 14. * a.sin()).round() as usize;
                    self.beam([18, 18, 82], [x, y, 31], GOLD);
                }
            }
            45 => {
                self.b(4, 11, 12, 30, 16, 6, STEEL);
                self.b(4, 8, 4, 30, 3, 4, SEA);
                for x in [5, 13, 21, 29] {
                    self.tower(x, 12, 5, 5, 19, 24, RED);
                    self.tower(x, 22, 5, 5, 19, 24, GLASS);
                }
                self.b(4, 13, 47, 30, 13, 4, GLASS);
            }
            46 => {
                self.ellipsoid([18., 18.], [13., 11.], 4, 48, SEA, true);
                self.loop_tube([18., 24., 72.], [12., 0., 0.], [0., 0., 22.], 2, RED);
                self.beam([6, 8, 90], [31, 28, 59], STEEL);
                for (x, y, z) in [(8., 11., 78), (18., 18., 69), (27., 25., 60)] {
                    self.ellipsoid([x, y], [3.5, 3.5], z - 7, 11, GLASS, false);
                }
            }
            47 => {
                self.form([18., 18.], [9., 9.], 4, 90, Form::TwistedPolygon(6), GLASS);
                for z in [20, 42, 64, 86] {
                    self.polygon([18., 18.], [14., 12.], z, 5, 6, (z as f64) * 0.03, STEEL);
                    self.loop_tube(
                        [18., 18., (z + 5) as f64],
                        [13., 0., 0.],
                        [0., 12., 0.],
                        1,
                        LIGHT,
                    );
                }
            }
            48 => {
                self.ellipsoid([18., 18.], [15., 13.], 4, 75, GLASS, true);
                self.section([18., 22.], [12., 6.], 0., 7, 31, INK, false, None);
                self.arc(
                    [18., 29., 15.],
                    [13., 0., 0.],
                    [0., 0., 57.],
                    0.,
                    PI,
                    2,
                    STEEL,
                );
                self.ellipsoid([18., 22.], [5., 8.], 22, 12, GOLD, false);
                self.oval([18., 30.], [10., 2.], 5, 2, ROAD);
            }
            49 => {
                self.oval([18., 18.], [15., 13.], 4, 5, ROAD);
                for i in 0..4 {
                    let x = 7. + i as f64 * 7.0;
                    self.arc(
                        [x, 18., 12.],
                        [0., 9., 0.],
                        [3., 0., 66.],
                        0.,
                        1.8,
                        1,
                        SOLAR,
                    );
                    self.ellipsoid([x, 13.], [2.5, 3.], 9, 18, MINT, false);
                }
            }
            50 => {
                self.oval([18., 18.], [15., 12.], 4, 5, SEA);
                self.arc(
                    [18., 26., 8.],
                    [12., 0., 0.],
                    [0., 0., 66.],
                    0.,
                    PI,
                    3,
                    IVORY,
                );
                self.b(8, 18, 9, 20, 9, 3, ROAD);
                for (x, y) in [(6., 7.), (28., 7.)] {
                    self.form([x, y], [4., 4.], 4, 50, Form::Polygon(8), STEEL);
                }
                self.loop_tube([18., 24., 47.], [8., 0., 0.], [0., 0., 30.], 1, MINT);
            }
            // Houses
            51 => {
                for (i, (x, y, a)) in [
                    (7., 11., -0.8),
                    (12., 7., -0.4),
                    (18., 6., 0.),
                    (24., 8., 0.4),
                    (30., 12., 0.8),
                ]
                .into_iter()
                .enumerate()
                {
                    self.section([x, y], [4.5, 7.0], a, 4, 38 + i * 8, CREAM, true, Some(6));
                    self.section([x, y], [4.8, 7.3], a, 42 + i * 8, 4, RUST, false, Some(6));
                }
                self.oval([18., 23.], [8., 5.], 4, 2, LEAF);
                self.tree(18, 23, 7);
            }
            52 => {
                for i in 0..8 {
                    let a = 0.35 + i as f64 * 0.48;
                    let pos = [18. + 12. * a.cos(), 18. + 12. * a.sin()];
                    self.form(
                        pos,
                        [4.2, 4.2],
                        4,
                        75,
                        Form::Polygon(6),
                        if i % 2 == 0 { CREAM } else { GLASS },
                    );
                }
                self.loop_tube([18., 18., 45.], [12., 0., 0.], [0., 12., 0.], 1, GOLD);
                self.disk(18, 18, 4, 6, 3, SEA);
                self.tree(18, 18, 8);
            }
            53 => {
                for i in 0..5 {
                    self.b(
                        5 + i % 2 * 9,
                        6 + i % 2 * 5,
                        4 + i * 15,
                        23,
                        9,
                        13,
                        [RED, SEA, GOLD, CREAM, BLUE][i],
                    );
                    self.b(7 + i % 2 * 9, 15 + i % 2 * 5, 8 + i * 15, 7, 1, 4, GLASS);
                }
                self.beam([7, 26, 7], [29, 26, 80], GOLD);
            }
            54 => {
                self.form([18., 18.], [4., 4.], 4, 82, Form::Tapered, RUST);
                for (x, y, z) in [(8., 8., 24), (27., 9., 45), (10., 26., 60), (26., 26., 76)] {
                    self.beam([18, 18, z - 10], [x as usize, y as usize, z], STEEL);
                    self.ellipsoid([x, y], [6.2, 5.4], z, 22, CREAM, false);
                    self.oval([x, y], [4., 3.], z + 12, 4, GLASS);
                }
                self.ellipsoid([18., 18.], [11., 10.], 83, 15, LEAF, true);
            }
            55 => {
                for i in 0..5 {
                    let x = 17. + (i % 2) as f64 * 3.;
                    self.ellipsoid([x, 18.], [10.5, 9.0], 5 + i * 17, 19, RED, false);
                    self.oval([x, 18.], [10.5, 9.0], 12 + i * 17, 2, GOLD);
                    self.oval([x, 18.], [8.5, 8.0], 18 + i * 17, 3, IVORY);
                }
                self.oval([18., 18.], [5., 5.], 91, 3, LIGHT);
            }
            56 => {
                for (x, y, w, d) in [
                    (4, 4, 30, 8),
                    (4, 26, 30, 8),
                    (4, 12, 8, 14),
                    (26, 12, 8, 14),
                ] {
                    self.tower(x, y, w, d, 4, 68, CREAM);
                    self.b(x, y, 75, w, d, 5, RUST);
                }
                self.disk(19, 19, 4, 6, 5, SEA);
            }
            57 => {
                self.form(
                    [11., 17.],
                    [7.0, 10.0],
                    4,
                    85,
                    Form::TwistedPolygon(6),
                    CREAM,
                );
                self.form([27., 20.], [7.0, 9.0], 5, 85, Form::TwistedPolygon(5), SEA);
                for z in [15, 38, 61, 81] {
                    self.arc(
                        [19., 18., z as f64],
                        [8., 0., 0.],
                        [0., 0., 8.],
                        0.,
                        PI,
                        1,
                        GOLD,
                    );
                }
            }
            58 => {
                for (i, y) in [7., 18., 29.].into_iter().enumerate() {
                    self.b(4, y as usize, 4, 30, 2, 5, STEEL);
                    self.section(
                        [18., y],
                        [14., 4.2],
                        0.,
                        9,
                        38,
                        if i % 2 == 0 { RED } else { SEA },
                        true,
                        None,
                    );
                    self.ellipsoid([18., y], [14., 4.3], 46, 14, IVORY, true);
                }
                self.tree(19, 15, 4);
            }
            59 => {
                self.ellipsoid([18., 18.], [14., 13.], 4, 75, ROCK, true);
                self.arc([18., 29., 5.], [7., 0., 0.], [0., 0., 43.], 0., PI, 2, INK);
                self.oval([18., 29.], [5.5, 2.5], 8, 28, GLASS);
                self.tank(25, 21, 57, 4, 26, STEEL);
            }
            60 => {
                self.ellipsoid([16., 18.], [10., 12.], 4, 39, ROCK, false);
                self.section([18., 18.], [15., 9.], 0.25, 35, 39, GLASS, true, None);
                self.ellipsoid([18., 18.], [15., 9.], 72, 18, IVORY, true);
                self.section([27., 17.], [8., 5.], -0.2, 85, 5, SEA, false, None);
                self.loop_tube([27., 17., 89.], [7., 0., 0.], [0., 4., 0.], 1, GLASS);
            }
            // Civic and cultural designs
            61 => {
                self.polygon([18., 18.], [15., 14.], 4, 9, 6, 0.4, INK);
                for i in 0..4 {
                    let a = 0.4 + i as f64 * TAU / 4.;
                    let x = 18. + 12. * a.cos();
                    let y = 18. + 12. * a.sin();
                    self.form([x, y], [3.5, 3.5], 4, 42, Form::Polygon(6), STEEL);
                    self.beam([x as usize, y as usize, 46], [18, 18, 69], MINT);
                }
                self.ellipsoid([18., 18.], [6.5, 6.5], 45, 38, SEA, false);
                self.loop_tube([18., 18., 66.], [12., 0., 0.], [0., 12., 7.], 1, LIGHT);
            }
            62 => {
                for i in 0..7 {
                    let a = i as f64 * TAU / 7.0;
                    let r = if i == 0 { 0. } else { 10. };
                    let position = [18. + r * a.cos(), 18. + r * a.sin()];
                    self.form(
                        position,
                        [6., 6.],
                        4,
                        28 + i * 9,
                        Form::TwistedPolygon(3 + i % 3),
                        if i % 2 == 0 { IVORY } else { GLASS },
                    );
                }
                self.loop_tube([18., 18., 38.], [13., 0., 0.], [0., 13., 0.], 1, MINT);
            }
            63 => {
                for (x, y) in [(9., 9.), (27., 9.), (9., 27.), (27., 27.)] {
                    self.form([x, y], [6., 6.], 4, 54, Form::Polygon(6), SEA);
                    self.polygon([x, y], [6., 6.], 59, 3, 6, 0.3, SOLAR);
                    self.beam([x as usize, y as usize, 24], [18, 18, 24], LIGHT);
                }
                self.form([18., 18.], [8., 8.], 4, 84, Form::TwistedPolygon(8), GLASS);
            }
            64 => {
                for (x, y) in [(18., 7.), (29., 18.), (18., 29.), (7., 18.)] {
                    self.form([x, y], [6., 6.], 4, 63, Form::Polygon(6), IVORY);
                    self.beam([x as usize, y as usize, 25], [18, 18, 25], WHITE);
                }
                self.form([18., 18.], [9.0, 9.0], 4, 87, Form::Polygon(8), GLASS);
                self.oval([18., 18.], [8., 8.], 88, 3, WHITE);
                self.b(13, 17, 91, 11, 3, 2, RED);
                self.b(17, 13, 91, 3, 11, 2, RED);
            }
            65 => {
                for (x, y, r, h) in [(9., 9., 6., 52), (26., 12., 7., 61), (18., 27., 8., 44)] {
                    self.oval([x, y], [r, r], 4, 5, SEA);
                    self.ellipsoid([x, y], [r, r], 8, h, GLASS, true);
                }
                self.arc(
                    [18., 22., 8.],
                    [12., 0., 0.],
                    [0., 0., 66.],
                    0.,
                    PI,
                    1,
                    RUST,
                );
            }
            66 => {
                self.form([18., 18.], [8., 8.], 4, 82, Form::Polygon(5), IVORY);
                self.beam([5, 18, 78], [31, 18, 78], GOLD);
                for x in [8., 28.] {
                    self.ellipsoid([x, 18.], [7., 7.], 39, 21, SEA, false);
                    self.beam([x as usize, 18, 61], [x as usize, 18, 78], STEEL);
                }
                self.loop_tube([18., 18., 78.], [9., 0., 0.], [0., 9., 0.], 1, LIGHT);
            }
            67 => {
                for (i, z) in [5, 33, 61].into_iter().enumerate() {
                    let angle = -0.65 + i as f64 * 0.6;
                    self.section([18., 18.], [15., 8.5], angle, z, 23, GLASS, true, None);
                    self.section([18., 18.], [15., 8.5], angle, z + 23, 4, RED, false, None);
                }
                self.oval([18., 18.], [10., 10.], 92, 2, STEEL);
            }
            68 => {
                self.oval([18., 18.], [15., 14.], 4, 40, STEEL);
                for i in 0..100 {
                    let t = i as f64 * TAU / 100.0;
                    let pos = [18. + 12. * t.sin(), 18. + 7. * (2. * t).sin()];
                    let z = 47 + (11. * (t.cos() + 1.0)) as usize;
                    self.oval(pos, [2.7, 2.7], z, 4, ROAD);
                    self.oval(pos, [0.9, 0.9], z + 4, 1, IVORY);
                }
                self.loop_tube([18., 18., 43.], [14., 0., 0.], [0., 13., 0.], 1, SEA);
            }
            69 => {
                self.form([18., 18.], [14., 14.], 4, 90, Form::Waisted, GLASS);
                for z in (10..91).step_by(10) {
                    let t = z as f64 / 95.;
                    let r = 14. * (0.42 + 0.58 * (2. * t - 1.).abs());
                    self.loop_tube([18., 18., z as f64], [r, 0., 0.], [0., r, 0.], 1, GOLD);
                }
                self.oval([18., 18.], [11., 11.], 94, 2, LIGHT);
            }
            70 => {
                self.form([18., 18.], [6.5, 6.5], 4, 88, Form::Polygon(6), SEA);
                for i in 0..4 {
                    let a = i as f64 * FRAC_PI_2;
                    let x = 18. + 9. * a.cos();
                    let y = 18. + 9. * a.sin();
                    let z = 25 + i * 18;
                    self.ellipsoid([x, y], [6.5, 3.5], z, 12, IVORY, false);
                    self.arc(
                        [x, y, (z + 5) as f64],
                        [6. * a.sin(), 6. * a.cos(), 0.],
                        [0., 0., 8.],
                        0.,
                        PI,
                        1,
                        RED,
                    );
                }
            }
            // Production and utilities
            71 => {
                for (x, y, h) in [(9., 9., 58), (27., 9., 70), (9., 27., 66), (27., 27., 79)] {
                    self.form([x, y], [5.8, 5.8], 6, h, Form::Capsule, LEAF);
                    self.loop_tube([x, y, 30.], [6., 0., 0.], [0., 6., 0.], 1, IVORY);
                    self.oval([x, y], [4., 4.], 4, 4, STEEL);
                }
                self.oval([18., 18.], [5., 5.], 4, 14, GLASS);
            }
            72 => {
                self.form([18., 18.], [7., 7.], 4, 83, Form::Tapered, IVORY);
                self.ellipsoid([18., 18.], [5.5, 5.5], 86, 12, LIGHT, false);
                for i in 0..8 {
                    let a = i as f64 * TAU / 8.;
                    let center = [18. + 12. * a.cos(), 18. + 12. * a.sin()];
                    self.section(center, [4.6, 3.0], a, 5, 5, STEEL, false, Some(6));
                    self.section(center, [4.6, 2.7], a, 10, 6, SOLAR, false, None);
                }
            }
            73 => {
                self.ellipsoid([18., 18.], [10., 11.], 34, 38, INK, false);
                self.polygon([18., 18.], [8., 8.], 6, 10, 6, 0.4, STEEL);
                for i in 0..8 {
                    let a = i as f64 * TAU / 8.;
                    let x = (18. + 14. * a.cos()).round() as usize;
                    let y = (18. + 14. * a.sin()).round() as usize;
                    self.beam([x, y, 5], [x, y, 45], STEEL);
                    self.beam([x, y, 45], [18, 18, 58], RED);
                }
                self.ellipsoid([18., 18.], [5., 5.], 68, 12, GOLD, false);
            }
            74 => {
                for (i, (x, y)) in [
                    (8., 8.),
                    (18., 8.),
                    (28., 8.),
                    (8., 26.),
                    (18., 26.),
                    (28., 26.),
                ]
                .into_iter()
                .enumerate()
                {
                    self.form([x, y], [5.0, 8.0], 5, 60 + i % 3 * 10, Form::Leaning, BLUE);
                    self.polygon(
                        [x, y],
                        [4.8, 6.5],
                        67 + i % 3 * 10,
                        3,
                        4,
                        i as f64 * 0.45,
                        WHITE,
                    );
                }
                self.oval([18., 18.], [14., 6.], 4, 3, SEA);
            }
            75 => {
                for x in [8., 18., 28.] {
                    self.form([x, 18.], [3.0, 5.0], 6, 80, Form::Oval, INK);
                    for i in 0..42 {
                        let t = i as f64 * TAU / 12.0;
                        self.oval(
                            [x + 3.2 * t.cos(), 18. + 4.2 * t.sin()],
                            [1.5, 1.5],
                            10 + i * 2,
                            3,
                            GOLD,
                        );
                    }
                    self.ellipsoid([x, 18.], [4., 4.], 86, 9, MINT, false);
                }
            }
            76 => {
                for i in 0..8 {
                    let r = 15.0 - i as f64;
                    let z = 4 + i * 5;
                    self.polygon(
                        [18., 18.],
                        [r, r],
                        z,
                        5,
                        8,
                        0.4,
                        if i % 2 == 0 { ROCK } else { RUST },
                    );
                    self.polygon([18., 18.], [r - 1.8, r - 1.8], z, 6, 8, 0.4, INK);
                }
                self.beam([5, 7, 52], [27, 27, 18], GOLD);
                self.polygon([5., 7.], [4., 4.], 52, 18, 6, 0.4, STEEL);
            }
            77 => {
                for (x, y, h) in [(8., 8., 72), (27., 8., 86), (8., 27., 80), (27., 27., 63)] {
                    self.form([x, y], [1.5, 1.5], 4, h, Form::Oval, STEEL);
                    for i in 0..32 {
                        let t = i as f64 * TAU / 16.;
                        let z = 10 + i * 2;
                        for a in [t, t + PI] {
                            self.section(
                                [x + 3.6 * a.cos(), y + 3.6 * a.sin()],
                                [2.8, 1.2],
                                a + FRAC_PI_2,
                                z,
                                5,
                                IVORY,
                                false,
                                None,
                            );
                        }
                    }
                }
            }
            78 => {
                for (x, y) in [(9., 10.), (27., 10.), (18., 27.)] {
                    self.ellipsoid([x, y], [7.2, 7.2], 16, 57, WHITE, false);
                    self.loop_tube([x, y, 42.], [7.1, 0., 0.], [0., 7.1, 0.], 1, RED);
                    self.beam(
                        [(x - 4.) as usize, (y - 4.) as usize, 4],
                        [(x + 4.) as usize, (y + 4.) as usize, 32],
                        STEEL,
                    );
                    self.beam(
                        [(x - 4.) as usize, (y + 4.) as usize, 4],
                        [(x + 4.) as usize, (y - 4.) as usize, 32],
                        STEEL,
                    );
                }
                self.b(7, 17, 13, 23, 3, 4, RED);
            }
            79 => {
                self.form([18., 18.], [8., 8.], 4, 59, Form::Polygon(6), SEA);
                self.loop_tube([18., 18., 16.], [13., 0., 0.], [0., 12., 0.], 2, GOLD);
                self.loop_tube([18., 18., 23.], [10., 0., 0.], [0., 9., 0.], 1, STEEL);
                for (x, y) in [(5., 8.), (30., 9.), (18., 30.)] {
                    self.polygon([x, y], [4., 4.], 4, 13, 6, 0.3, LEAF);
                }
            }
            80 => {
                self.beam([10, 11, 4], [15, 17, 94], STEEL);
                self.beam([27, 27, 4], [20, 20, 94], STEEL);
                self.form([18., 18.], [5., 5.], 22, 57, Form::Capsule, IVORY);
                for z in (8..90).step_by(10) {
                    self.loop_tube([18., 18., z as f64], [6., 0., 0.], [0., 6., 0.], 1, GOLD);
                }
                self.ellipsoid([18., 18.], [3.5, 3.5], 83, 11, LIGHT, false);
            }
            // Waterfront and nature
            81 => {
                for (x, y) in [(10., 14.), (26., 22.)] {
                    self.ellipsoid([x, y], [7., 10.], 5, 32, RUST, false);
                    self.section([x, y], [5., 7.], 0., 27, 38, CREAM, true, None);
                    self.ellipsoid([x, y], [6., 8.], 64, 16, IVORY, true);
                }
                self.arc(
                    [18., 18., 9.],
                    [14., 0., 0.],
                    [0., 7., 0.],
                    0.,
                    PI,
                    1,
                    STEEL,
                );
            }
            82 => {
                self.polygon([18., 18.], [8., 8.], 4, 12, 6, 0.35, CREAM);
                for i in 0..6 {
                    let a = i as f64 * TAU / 6.;
                    let pos = [18. + 9. * a.cos(), 18. + 9. * a.sin()];
                    for z in (28..81).step_by(7) {
                        let r = 4.5 + 3.0 * (z as f64 / 81.);
                        self.section(
                            pos,
                            [r, 3.8],
                            a,
                            z,
                            7,
                            if i % 2 == 0 { GLASS } else { IVORY },
                            false,
                            None,
                        );
                    }
                    self.beam([18, 18, 16], [pos[0] as usize, pos[1] as usize, 47], STEEL);
                }
                self.ellipsoid([18., 18.], [5., 5.], 80, 13, GOLD, true);
            }
            83 => {
                for (x, y, rx, ry) in [(12., 12., 9., 7.), (26., 23., 8., 10.), (8., 26., 6., 6.)] {
                    self.oval([x, y], [rx, ry], 4, 3, SEA);
                }
                for i in 0..37 {
                    let t = i as f64 / 36.;
                    self.oval(
                        [4. + 28. * t, 18. + 9. * (t * 7.0).sin()],
                        [1.8, 1.8],
                        9,
                        4,
                        RUST,
                    );
                }
                for (x, y) in [(7, 26), (14, 7), (22, 29), (29, 14)] {
                    self.disk(x, y, 7, 3, 2, LEAF);
                    self.tree(x, y, 11);
                }
            }
            84 => {
                for i in 0..4 {
                    let z = 8 + i * 18;
                    let r = 14.0 - i as f64 * 2.1;
                    self.arc(
                        [18., 18., z as f64],
                        [r, 0., 0.],
                        [0., r * 0.7, 0.],
                        0.,
                        PI,
                        2,
                        STEEL,
                    );
                    self.oval([18., 17. - i as f64 * 1.5], [r - 1., 5.], z, 5, SEA);
                }
                self.arc(
                    [18., 18., 83.],
                    [12., 0., 0.],
                    [0., 8., 0.],
                    0.,
                    PI,
                    1,
                    IVORY,
                );
            }
            85 => {
                for i in 0..25 {
                    let t = i as f64 / 24.;
                    let pos = [6. + 24. * t, 18. + 6. * (t * PI).sin()];
                    self.ellipsoid(pos, [4.5, 5.5], 8, 53, GLASS, true);
                    if i % 4 == 0 {
                        self.oval(pos, [3.5, 4.], 7, 3, SEA);
                    }
                }
                self.arc(
                    [18., 18., 78.],
                    [14., 0., 0.],
                    [0., 8., 0.],
                    0.,
                    PI,
                    1,
                    STEEL,
                );
            }
            86 => {
                for i in 0..6 {
                    let a = i as f64 * TAU / 6.;
                    let pos = [18. + 10. * a.cos(), 18. + 10. * a.sin()];
                    self.section(pos, [6.5, 4.5], a, 6, 5, STEEL, false, Some(6));
                    self.section(pos, [6., 4.], a, 11, 4, LEAF, false, Some(6));
                    for j in 0..4 {
                        let b = a + j as f64 * 0.4;
                        self.oval(
                            [pos[0] + 2.5 * b.cos(), pos[1] + 2.5 * b.sin()],
                            [1.3, 1.3],
                            15,
                            16,
                            LIME,
                        );
                    }
                }
                self.form([18., 18.], [5.5, 5.5], 4, 61, Form::Polygon(6), CREAM);
            }
            87 => {
                self.form([18., 18.], [10., 9.], 4, 90, Form::TwistedPolygon(6), SEA);
                for z in (11..88).step_by(8) {
                    let a = z as f64 * 0.065;
                    self.section([18., 18.], [13.5, 10.7], a, z, 3, LEAF, false, Some(6));
                    for i in 0..5 {
                        let t = a + i as f64 * TAU / 5.;
                        self.oval(
                            [18. + 11. * t.cos(), 18. + 9. * t.sin()],
                            [2., 2.],
                            z + 3,
                            4,
                            LIME,
                        );
                    }
                }
            }
            88 => {
                self.ellipsoid([18., 18.], [15., 14.], 4, 79, LEAF, true);
                self.arc([18., 29., 6.], [7., 0., 0.], [0., 0., 45.], 0., PI, 2, ROCK);
                self.oval([18., 29.], [5., 2.5], 8, 31, GLASS);
                for i in 0..22 {
                    let t = i as f64 * 0.37;
                    let r = 13.0 - i as f64 * 0.45;
                    self.oval(
                        [18. + r * t.cos(), 18. + r * t.sin()],
                        [1.4, 1.4],
                        10 + i * 3,
                        3,
                        CREAM,
                    );
                }
                self.tree(18, 18, 84);
            }
            89 => {
                for (i, (x, y)) in [(9., 10.), (27., 10.), (9., 26.), (27., 26.)]
                    .into_iter()
                    .enumerate()
                {
                    self.arc(
                        [x, y, 8.],
                        [4., 1.5, 0.],
                        [0., 0., 62.],
                        -1.2,
                        1.6,
                        2,
                        IVORY,
                    );
                    self.beam([x as usize, y as usize, 12], [18, 18, 57], WHITE);
                    self.ellipsoid([x, y], [5., 5.], 38 + i * 8, 20, GLASS, false);
                }
                self.ellipsoid([18., 18.], [7., 7.], 67, 28, GLASS, true);
            }
            90 => {
                self.oval([18., 18.], [13., 12.], 5, 6, LEAF);
                self.form([18., 18.], [10., 10.], 10, 46, Form::Polygon(8), RED);
                for (z, r) in [(56, 13.), (71, 10.), (85, 7.)] {
                    for i in 0..5 {
                        self.polygon(
                            [18., 18.],
                            [r - i as f64 * 1.4, r - i as f64 * 1.4],
                            z + i * 2,
                            3,
                            8,
                            0.4,
                            GOLD,
                        );
                    }
                }
                self.disk(18, 18, 95, 1, 3, BEACON);
            }
            // Landmarks and public realm
            91 => {
                self.form([18., 18.], [4.5, 4.5], 4, 74, Form::Tapered, RUST);
                for (i, (x, y, z)) in [
                    (7., 8., 35.),
                    (29., 9., 48.),
                    (8., 29., 61.),
                    (29., 28., 76.),
                ]
                .into_iter()
                .enumerate()
                {
                    self.arc(
                        [18., 18., z - 17.],
                        [x - 18., y - 18., 0.],
                        [0., 0., 20.],
                        0.,
                        FRAC_PI_2,
                        1,
                        STEEL,
                    );
                    self.loop_tube([x, y, z], [4., 0., 0.], [0., 0., 10.], 1, GOLD);
                    self.oval(
                        [x, y],
                        [2., 2.],
                        z as usize,
                        2,
                        if i % 2 == 0 { LIGHT } else { MINT },
                    );
                }
            }
            92 => {
                for i in 0..10 {
                    self.b(
                        4 + i * 3,
                        16,
                        4,
                        1 + i % 2,
                        5,
                        35 + (i * 19) % 59,
                        if i % 2 == 0 { INK } else { LIGHT },
                    );
                }
                self.b(4, 14, 4, 30, 9, 3, STEEL);
            }
            93 => {
                self.polygon([18., 18.], [11., 11.], 4, 5, 6, 0.4, ROCK);
                self.ellipsoid([19., 18.], [5.7, 5.5], 34, 30, INK, false);
                self.ellipsoid([21., 18.], [5.5, 5.2], 66, 23, IVORY, false);
                self.oval([21., 21.], [4.0, 2.5], 73, 8, GLASS);
                self.beam([18, 16, 37], [10, 19, 13], STEEL);
                self.beam([10, 19, 13], [6, 24, 8], STEEL);
                self.beam([21, 20, 38], [28, 25, 10], STEEL);
                self.beam([17, 17, 51], [8, 10, 67], STEEL);
                self.beam([22, 18, 54], [15, 8, 67], STEEL);
                self.ellipsoid([11., 9.], [4.5, 4.5], 67, 19, LIGHT, false);
            }
            94 => {
                self.oval([18., 18.], [15., 13.], 4, 3, SEA);
                self.loop_tube([18., 18., 45.], [12., 0., 0.], [0., 9., 40.], 3, STEEL);
                self.loop_tube([18., 18., 45.], [10., 0., 0.], [0., 7., 35.], 1, MINT);
                for i in 0..8 {
                    let a = i as f64 * TAU / 8.;
                    self.arc(
                        [18., 18., 5.],
                        [10. * a.cos(), 10. * a.sin(), 0.],
                        [0., 0., 36.],
                        0.,
                        FRAC_PI_2,
                        1,
                        SEA,
                    );
                }
            }
            95 => {
                for (i, (x, y, h)) in [
                    (7., 8., 62),
                    (18., 7., 83),
                    (28., 8., 49),
                    (8., 19., 92),
                    (25., 20., 67),
                    (7., 29., 55),
                    (27., 28., 78),
                ]
                .into_iter()
                .enumerate()
                {
                    self.form(
                        [x, y],
                        [4., 5.],
                        4,
                        h,
                        Form::TwistedPolygon(3 + i % 4),
                        GLASS,
                    );
                }
                self.arc(
                    [18., 18., 5.],
                    [12., 0., 0.],
                    [0., 11., 0.],
                    0.,
                    TAU,
                    1,
                    LIGHT,
                );
            }
            96 => {
                self.b(17, 17, 4, 3, 3, 89, STEEL);
                for (x, y, z) in [(5, 17, 23), (20, 17, 44), (17, 5, 65), (17, 20, 84)] {
                    self.b(
                        x,
                        y,
                        z,
                        if y == 17 { 13 } else { 3 },
                        if y == 17 { 3 } else { 13 },
                        4,
                        GOLD,
                    );
                    self.b(x, y, z + 4, 3, 3, 4, MINT);
                }
            }
            97 => {
                for i in 0..3 {
                    let a = i as f64 * TAU / 3.;
                    self.arc(
                        [18., 18., 4.],
                        [13. * a.cos(), 13. * a.sin(), 0.],
                        [0., 0., 87.],
                        0.,
                        FRAC_PI_2,
                        1,
                        STEEL,
                    );
                }
                for (i, (x, y, z)) in [
                    (9., 12., 39),
                    (15., 10., 24),
                    (22., 10., 47),
                    (28., 15., 53),
                    (18., 26., 34),
                ]
                .into_iter()
                .enumerate()
                {
                    self.oval(
                        [x, y],
                        [1.6, 1.6],
                        z,
                        78 - z,
                        if i % 2 == 0 { GOLD } else { IVORY },
                    );
                }
            }
            98 => {
                for x in 0..6 {
                    for y in 0..6 {
                        self.b(
                            4 + x * 5,
                            4 + y * 5,
                            4,
                            5,
                            5,
                            if (x + y) % 5 == 0 { 30 } else { 5 },
                            if (x + y) % 2 == 0 { WHITE } else { INK },
                        );
                    }
                }
                self.b(12, 12, 38, 14, 14, 6, RED);
            }
            99 => {
                for i in 0..6 {
                    let y = 5. + i as f64 * 5.;
                    let a = 0.15 + i as f64 * 0.13;
                    self.arc(
                        [18., y, 5.],
                        [12. * a.cos(), 12. * a.sin(), 0.],
                        [0., 0., 83.],
                        0.,
                        PI,
                        1,
                        STEEL,
                    );
                    self.arc(
                        [18., y, 5.],
                        [10.5 * a.cos(), 10.5 * a.sin(), 0.],
                        [0., 0., 80.],
                        0.35,
                        2.8,
                        1,
                        LIGHT,
                    );
                }
                self.b(13, 4, 4, 10, 30, 3, INK);
            }
            100 => {
                self.polygon([7., 12.], [7., 8.], 4, 10, 5, 0.4, INK);
                self.polygon([29., 24.], [7., 8.], 4, 10, 5, -0.4, INK);
                self.arc(
                    [18., 18., 8.],
                    [11., 6., 0.],
                    [0., 0., 84.],
                    FRAC_PI_2,
                    PI,
                    3,
                    STEEL,
                );
                self.arc(
                    [18., 18., 8.],
                    [11., 6., 0.],
                    [0., 0., 84.],
                    0.,
                    FRAC_PI_2,
                    3,
                    GOLD,
                );
                self.arc(
                    [18., 18., 8.],
                    [8., 4., 0.],
                    [0., 0., 78.],
                    0.,
                    PI,
                    1,
                    LIGHT,
                );
            }
            _ => unreachable!("validated concept id"),
        }
    }
}

pub fn build(grid: &mut Grid, kind: i32) {
    let height = render_height(kind);
    // Only new recipes expand the vertical grid, so the original mesh cost
    // and byte-for-byte output remain unchanged for legacy buildings.
    grid.cells.resize(
        grid.side * grid.side * ((height + 4).div_ceil(grid.step) + 2),
        0,
    );
    Design { grid, height }.build(kind - 29);
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    fn footprint(sides: Option<usize>, angle: f64) -> BTreeSet<(usize, usize)> {
        let mut grid = Grid::default();
        grid.reset(1);
        Design {
            grid: &mut grid,
            height: 100,
        }
        .section([18.0, 18.0], [14.0, 14.0], angle, 0, 1, SEA, false, sides);
        let side = grid.side;
        grid.cells[side * side..2 * side * side]
            .iter()
            .enumerate()
            .filter_map(|(i, &color)| (color != 0).then_some((i % side, i / side)))
            .collect()
    }

    #[test]
    fn geometric_cross_sections_are_distinct_and_rotatable() {
        let triangle = footprint(Some(3), 0.0);
        let pentagon = footprint(Some(5), 0.0);
        let hexagon = footprint(Some(6), 0.0);
        let octagon = footprint(Some(8), 0.0);
        let circle = footprint(None, 0.0);
        assert!(triangle.len() < pentagon.len());
        assert!(pentagon.len() < hexagon.len());
        assert!(hexagon.len() < octagon.len());
        assert!(octagon.len() < circle.len());
        assert_ne!(hexagon, footprint(Some(6), PI / 12.0));
        assert!(!hexagon.contains(&(5, 5)));
        assert!(hexagon.contains(&(18, 18)));
    }
}
