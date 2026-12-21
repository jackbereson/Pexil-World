use crate::world::Random;
pub const SAND: u8 = 1;
pub const CLAY: u8 = 2;
pub const DUST: u8 = 3;
pub const ROCK: u8 = 4;
pub const RUST: u8 = 5;
pub const ROAD: u8 = 6;
pub const ASPHALT: u8 = 7;
pub const PAINT: u8 = 8;
pub const CURB: u8 = 9;
pub const INK: u8 = 10;
pub const STEEL: u8 = 11;
pub const GREY: u8 = 12;
pub const IVORY: u8 = 13;
pub const CREAM: u8 = 14;
pub const RED: u8 = 15;
pub const GOLD: u8 = 16;
pub const GLASS: u8 = 17;
pub const SEA: u8 = 18;
pub const MINT: u8 = 19;
pub const LEAF: u8 = 20;
pub const LIME: u8 = 21;
pub const LIGHT: u8 = 22;
pub const BEACON: u8 = 23;
pub const SOLAR: u8 = 24;
pub const BLUE: u8 = 25;
pub const WHITE: u8 = 26;
pub const NATIVE_GROUND: u8 = 37;
pub const NATIVE_SHADE: u8 = 38;
pub const NATIVE_LIGHT: u8 = 39;
pub const NATIVE_STONE: u8 = 40;
pub const PAVING: u8 = 41;
pub const PAVING_JOINT: u8 = 42;

// Grid coordinates use z for elevation. The renderer swaps y/z at mesh export.
#[derive(Default)]
pub struct Grid {
    pub cells: Vec<u8>,
    pub height: usize,
    pub side: usize,
    pub step: usize,
    omit_streets: bool,
    pub outdoor_planting: bool,
}
impl Grid {
    pub fn reset(&mut self, step: usize) {
        self.step = step;
        self.height = 0;
        self.outdoor_planting = true;
        self.side = 50 / step;
        self.cells
            .resize(self.side * self.side * (86 / step + 1), 0);
        self.cells.fill(0);
    }

    /// Give undeveloped ground independent material IDs before a building can
    /// place structural clay, stone, concrete or intentional garden surfaces.
    pub fn native_ground(&mut self, developed: bool, outdoor_planting: bool) {
        self.outdoor_planting = outdoor_planting;
        let layer = self.side * self.side;
        for (index, cell) in self.cells.iter_mut().take(self.height * layer).enumerate() {
            *cell = match *cell {
                SAND => NATIVE_GROUND,
                CLAY if index < layer => NATIVE_SHADE,
                DUST => NATIVE_LIGHT,
                ROCK if index < layer && developed => NATIVE_GROUND,
                CLAY | ROCK if developed => 0,
                CLAY | ROCK => NATIVE_STONE,
                other => other,
            };
        }
    }

    /// Finish only exposed native voxels. Building-specific slabs, grass,
    /// equipment, road markings and entrances retain their authored material.
    /// Role: 0 residential, 1 commercial, 2 industrial, 3 civic, 4 park,
    /// 5 agriculture, 6 utility/transport, 7 undeveloped terrain.
    pub fn finish_parcel(&mut self, role: u32, tier: u32) {
        if role == 7 {
            return;
        }
        let side = self.side;
        let step = self.step;
        let layer = side * side;
        for z in 0..side {
            for x in 0..side {
                let index = z * side + x;
                let px = x * step;
                let pz = z * step;
                if !self.omit_streets
                    && tier > 0
                    && self.cells[index] == CURB
                    && (px >= 38 || pz >= 38)
                {
                    self.cells[index] = PAVING;
                }
                if !self.outdoor_planting && self.cells[index + layer] == LEAF {
                    self.cells[index + layer] = PAVING;
                }
                if !matches!(
                    self.cells[index],
                    NATIVE_GROUND | NATIVE_SHADE | NATIVE_LIGHT
                ) {
                    continue;
                }
                let frontage = (14..=23).contains(&px) && pz >= 28;
                let nature = matches!(role, 4 | 5);
                let hard_yard =
                    matches!(role, 1 | 2 | 3 | 6) && (3..35).contains(&px) && (3..37).contains(&pz);
                let paving = frontage
                    || hard_yard
                    || (!nature && (tier >= 2 || tier == 1 && px < 38 && pz < 38));
                if paving {
                    self.cells[index] = if tier >= 2 && (px % 7 < step || pz % 7 < step) {
                        PAVING_JOINT
                    } else if role == 2 && tier < 2 {
                        GREY
                    } else {
                        PAVING
                    };
                }
            }
        }
        // Furnish only clear ground inside the buildable pad. Authored
        // buildings, entrances and operational equipment take precedence.
        if tier >= 1 && matches!(role, 0 | 1 | 3 | 4) && self.outdoor_planting {
            for (x, z) in [(5, 5), (29, 5), (5, 29), (29, 29)] {
                if self.open_yard(x, z, 5, 5) {
                    self.fill(x, z, 1, 5, 5, 1, CURB);
                    self.fill(x + 1, z + 1, 2, 3, 3, 1, LEAF);
                    self.fill(x + 2, z + 2, 3, 1, 1, 3, RUST);
                    self.fill(x + 1, z + 1, 6, 3, 3, 2, LEAF);
                    self.fill(x + 2, z + 2, 8, 2, 2, 1, LIME);
                }
            }
        }
        if tier >= 1 && role == 2 {
            for x in [5, 12, 25, 32] {
                if self.open_yard(x, 29, 2, 5) {
                    self.fill(x, 29, 1, 1, 5, 1, PAINT);
                }
            }
        }
    }

    fn open_yard(&self, x: usize, z: usize, width: usize, depth: usize) -> bool {
        let layer = self.side * self.side;
        for row in z / self.step..(z + depth).div_ceil(self.step) {
            for col in x / self.step..(x + width).div_ceil(self.step) {
                let index = row * self.side + col;
                if !matches!(
                    self.cells[index],
                    NATIVE_GROUND | NATIVE_SHADE | NATIVE_LIGHT | PAVING | PAVING_JOINT
                ) || (1..self.height).any(|h| self.cells[index + h * layer] != 0)
                {
                    return false;
                }
            }
        }
        true
    }
    #[allow(clippy::too_many_arguments)]
    pub fn fill(&mut self, x: usize, y: usize, z: usize, w: usize, d: usize, h: usize, c: u8) {
        let step = self.step;
        let end = (z + h).div_ceil(step);
        self.height = self.height.max(end);
        let side = self.side;
        for k in z / step..end {
            for j in y / step..(y + d).div_ceil(step) {
                let i = (k * side + j) * side;
                self.cells[i + x / step..i + (x + w).div_ceil(step)].fill(c);
            }
        }
    }
    pub fn disk(&mut self, x: usize, y: usize, z: usize, a: usize, h: usize, c: u8) {
        for j in y - a..=y + a {
            let dy = j.abs_diff(y);
            let b = (a * a - dy * dy).isqrt();
            self.fill(x - b, j, z, 2 * b + 1, 1, h, c)
        }
    }
    fn street(&mut self, swap: bool) {
        let mut strip = |x, y, w, d, c, z| {
            if swap {
                self.fill(y, x, z, d, w, 1, c)
            } else {
                self.fill(x, y, z, w, d, 1, c)
            }
        };
        strip(0, 38, 50, 12, ROAD, 0);
        strip(0, 39, 50, 1, ASPHALT, 0);
        strip(0, 48, 50, 1, ASPHALT, 0);
        strip(0, 38, 50, 1, CURB, 0);
        strip(0, 49, 50, 1, CURB, 0);
        for i in (0..50).step_by(8) {
            strip(i, 43, 4.min(50 - i), 1, PAINT, 0)
        }
        for i in (0..50).step_by(5) {
            strip(i, 37, 4, 1, CREAM, 1)
        }
    }
    pub fn terrain(&mut self, sx: i32, sy: i32, seed: u32, omit_streets: bool) {
        self.omit_streets = omit_streets;
        let mut r = Random(seed);
        self.fill(0, 0, 0, 50, 50, 1, SAND);
        for _ in 0..88 {
            self.fill(
                r.pick(46),
                r.pick(49),
                0,
                1 + r.pick(4),
                1,
                1,
                if r.next() < 0.4 { DUST } else { CLAY },
            )
        }
        for _ in 0..12 {
            let (a, b) = (r.pick(37), r.pick(37));
            self.fill(a, b, 1, 2, 1, 1, ROCK);
            self.fill(a, b, 2, 1, 1, 1, CLAY)
        }
        if omit_streets {
            return;
        }
        if crate::roads::street(sx) {
            self.street(true)
        }
        if crate::roads::street(sy) {
            self.street(false)
        }
        if crate::roads::street(sx) && crate::roads::street(sy) {
            self.fill(38, 38, 0, 12, 12, 1, ROAD);
            for i in (40..=48).step_by(2) {
                self.fill(35, i, 0, 3, 1, 1, IVORY);
                self.fill(i, 35, 0, 1, 3, 1, IVORY)
            }
            self.fill(36, 36, 1, 1, 1, 9, INK);
            self.fill(36, 36, 10, 4, 1, 1, STEEL);
            self.fill(38, 36, 9, 2, 1, 1, LIGHT);
        }
        self.roundabout(sx, sy);
    }
    pub fn roundabout(&mut self, sx: i32, sy: i32) {
        if !self.omit_streets && (0..=1).contains(&sx) && (0..=1).contains(&sy) {
            for x in 0..50 {
                for y in 0..50 {
                    let a = f64::from(x as i32 + sx * crate::roads::PITCH - crate::roads::CENTER);
                    let b = f64::from(y as i32 + sy * crate::roads::PITCH - crate::roads::CENTER);
                    let d = a.hypot(b);
                    if d > 22.0 {
                        continue;
                    }
                    self.fill(x, y, 1, 1, 1, 12, 0);
                    let lane = d > 15.0 && d < 16.0 && (a.atan2(b) * 14.0).sin() > 0.0;
                    let c = if d < 10.0 {
                        IVORY
                    } else if d < 11.0 {
                        CURB
                    } else if lane {
                        PAINT
                    } else if d < 20.0 || a.abs().min(b.abs()) < 6.0 {
                        ROAD
                    } else {
                        CURB
                    };
                    self.fill(x, y, 0, 1, 1, 1, c);
                    if d < 8.0 {
                        self.fill(x, y, 1, 1, 1, 1, if d < 6.0 { SEA } else { STEEL })
                    }
                    if d < 4.0 {
                        self.fill(x, y, 2, 1, 1, (6.0 - d).ceil() as usize, MINT)
                    }
                }
            }
        }
    }
}
