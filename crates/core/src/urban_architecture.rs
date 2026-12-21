use crate::voxel::*;
use crate::world::Random;

pub const FIRST: i32 = 137;
pub const LAST: i32 = 196;

// The first 12 designs form a small settlement; the subsequent sets form a
// town, a city and a metropolis. All coordinates fit the buildable pad.
pub fn default_design(kind: i32, levels: usize, random: &mut Random) -> Option<i32> {
    let tier = match levels {
        1..=2 => 0,
        3..=4 => 1,
        5..=6 => 2,
        _ => 3,
    };
    let start = FIRST + tier * 12;
    match kind {
        0 | 5 => Some(start + random.pick(4) as i32),
        1 => Some(start + 4 + random.pick(3) as i32),
        3 => Some(start + 7 + random.pick(if tier < 2 { 3 } else { 2 }) as i32),
        _ => None,
    }
}

#[derive(Clone, Copy)]
struct Mass {
    x: usize,
    y: usize,
    w: usize,
    d: usize,
}
impl Mass {
    fn new(x: usize, y: usize, w: usize, d: usize) -> Self {
        Self { x, y, w, d }
    }
    fn inset(self, n: usize) -> Self {
        Self::new(self.x + n, self.y + n, self.w - 2 * n, self.d - 2 * n)
    }
}

struct Builder<'a> {
    grid: &'a mut Grid,
    rng: Random,
    variant: usize,
}
impl Builder<'_> {
    fn slab(&mut self, m: Mass, z: usize, h: usize, material: u8) {
        self.grid.fill(m.x, m.y, z, m.w, m.d, h, material);
    }
    #[allow(clippy::too_many_arguments)]
    fn box_at(&mut self, x: usize, y: usize, z: usize, w: usize, d: usize, h: usize, c: u8) {
        self.slab(Mass::new(x, y, w, d), z, h, c);
    }
    fn tree(&mut self, x: usize, y: usize) {
        if !self.grid.outdoor_planting { return; }
        self.box_at(x, y, 2, 1, 1, 5, RUST);
        self.grid.disk(x, y, 6, 3, 3, LEAF);
        self.grid.disk(x, y, 9, 2, 2, LIME);
    }
    fn yard(&mut self, garden: bool) {
        self.slab(Mass::new(3, 3, 32, 32), 1, 1, CURB);
        self.slab(
            Mass::new(4, 4, 30, 30),
            1,
            1,
            if garden && self.grid.outdoor_planting { LEAF } else { GREY },
        );
        self.box_at(16, 25, 2, 5, 10, 1, CREAM);
        if garden {
            self.tree(7, 30);
            self.tree(30, 29);
            if self.variant == 1 || self.variant == 3 {
                self.tree(7, 8);
                self.box_at(26, 30, 2, 3, 2, 1, GOLD);
            }
            if self.variant == 2 {
                self.box_at(5, 17, 2, 2, 10, 1, CREAM);
                self.box_at(6, 18, 3, 1, 8, 1, LIME);
            }
            self.box_at(4, 33, 2, 9, 1, 2, IVORY);
            self.box_at(25, 33, 2, 9, 1, 2, IVORY);
        }
    }
    fn windows(&mut self, m: Mass, z: usize, floors: usize, material: u8, vertical: bool) {
        let floor = 6;
        self.slab(m, z, floors * floor, material);
        for level in 0..floors {
            let y = z + level * floor + 2;
            for x in (m.x + 2..m.x + m.w - 2).step_by(if vertical { 4 } else { 5 }) {
                let color = if self.rng.pick(8) == 0 { LIGHT } else { GLASS };
                self.box_at(x, m.y, y, 2, 1, 3, color);
                self.box_at(x, m.y + m.d - 1, y, 2, 1, 3, color);
            }
            for x in (m.y + 2..m.y + m.d - 2).step_by(5) {
                self.box_at(m.x, x, y, 1, 2, 3, GLASS);
                self.box_at(m.x + m.w - 1, x, y, 1, 2, 3, GLASS);
            }
            if !vertical {
                self.box_at(m.x, m.y, z + (level + 1) * floor - 1, m.w, 1, 1, CREAM);
                self.box_at(
                    m.x,
                    m.y + m.d - 1,
                    z + (level + 1) * floor - 1,
                    m.w,
                    1,
                    1,
                    CREAM,
                );
            }
        }
        self.box_at(m.x + m.w / 2 - 2, m.y + m.d - 1, z, 4, 1, 5, INK);
        self.box_at(m.x + m.w / 2 - 1, m.y + m.d - 1, z + 1, 2, 1, 3, GLASS);
    }
    fn flat(&mut self, m: Mass, z: usize, c: u8, equipment: bool) {
        self.slab(m, z, 2, c);
        self.slab(m.inset(2), z + 1, 1, GREY);
        if equipment {
            match self.variant {
                0 => {
                    self.box_at(m.x + 3, m.y + 3, z + 2, 5, 4, 2, STEEL);
                    self.box_at(m.x + 4, m.y + 4, z + 4, 3, 2, 1, IVORY);
                    self.box_at(m.x + m.w - 6, m.y + m.d - 5, z + 2, 3, 3, 3, STEEL);
                }
                1 => {
                    self.box_at(m.x + 3, m.y + 3, z + 2, m.w / 2, 3, 3, BLUE);
                    self.box_at(m.x + 3, m.y + 3, z + 5, m.w / 2, 3, 1, SOLAR);
                    self.box_at(m.x + m.w - 5, m.y + m.d - 5, z + 2, 3, 3, 2, STEEL);
                }
                2 => {
                    self.box_at(m.x + 3, m.y + 3, z + 2, m.w / 2, m.d / 2, 1, LEAF);
                    self.box_at(m.x + 4, m.y + 4, z + 3, 2, 2, 2, LIME);
                    self.box_at(m.x + m.w - 7, m.y + m.d - 6, z + 2, 4, 4, 3, CREAM);
                }
                _ => {
                    self.box_at(m.x + m.w / 2 - 2, m.y + m.d / 2 - 2, z + 2, 5, 5, 4, STEEL);
                    self.box_at(m.x + m.w / 2 - 1, m.y + m.d / 2 - 1, z + 6, 3, 3, 1, IVORY);
                }
            }
        }
    }
    fn gable(&mut self, m: Mass, z: usize, roof: u8, hip: bool) {
        for n in 0..m.w / 2 {
            let depth = if hip || self.variant == 3 {
                n.min(m.d / 2 - 1)
            } else {
                0
            };
            self.box_at(
                m.x + n,
                m.y + depth,
                z + n * [1, 2, 3, 2][self.variant] / 3,
                m.w - 2 * n,
                m.d - 2 * depth,
                2,
                roof,
            );
        }
        self.box_at(m.x + 2, m.y + 3, z + 3, 2, 2, 5, RUST);
    }
    fn house(&mut self, m: Mass, floors: usize, wall: u8, roof: u8, hip: bool) {
        self.windows(m, 2, floors, wall, false);
        let roof = match self.variant {
            1 => 32,
            2 => STEEL,
            3 => BLUE,
            _ => roof,
        };
        self.gable(m, 2 + floors * 6, roof, hip || self.variant == 3);
        let x = m.x + m.w / 2 - 3;
        self.box_at(x, m.y + m.d, 2, 6, 3, 1, CREAM);
        self.box_at(x, m.y + m.d, 3, 1, 1, 4, IVORY);
        self.box_at(x + 5, m.y + m.d, 3, 1, 1, 4, IVORY);
        self.box_at(x, m.y + m.d, 7, 6, 3, 1, roof);
    }
    fn apartment(&mut self, m: Mass, floors: usize, wall: u8, terraces: bool) {
        let floors = if floors >= 4 {
            (floors + usize::from(self.variant == 3)).saturating_sub(usize::from(self.variant == 0))
        } else {
            floors
        };
        let wall = if self.variant == 2 {
            32
        } else if self.variant == 3 {
            34
        } else {
            wall
        };
        self.windows(m, 2, floors, wall, terraces);
        for n in 1..floors {
            let z = 2 + n * 6;
            self.box_at(m.x + 2, m.y + m.d, z, m.w - 4, 2, 1, IVORY);
            self.box_at(
                m.x + 2,
                m.y + m.d + 1,
                z + 1,
                m.w - 4,
                1,
                2,
                if terraces { SEA } else { STEEL },
            );
        }
        self.flat(m, 2 + floors * 6, wall, true);
    }
    fn shop(&mut self, m: Mass, floors: usize, wall: u8, awning: u8, pitched: bool) {
        self.windows(m, 2, floors, wall, false);
        self.box_at(m.x + 1, m.y + m.d - 1, 2, m.w - 2, 1, 5, INK);
        for x in (m.x + 2..m.x + m.w - 2).step_by(4) {
            self.box_at(x, m.y + m.d - 1, 3, 3, 1, 3, GLASS);
            self.box_at(x, m.y + m.d, 7, 3, 3, 1, awning);
            self.box_at(x + 3, m.y + m.d, 7, 1, 3, 1, IVORY);
        }
        self.box_at(m.x + 3, m.y + m.d - 1, 8, m.w - 6, 1, 2, STEEL);
        for x in (m.x + 4..m.x + m.w - 4).step_by(3) {
            self.box_at(x, m.y + m.d - 1, 8, 1, 1, 2, LIGHT);
        }
        if pitched {
            self.gable(m, 2 + floors * 6, roof_for(wall), false);
        } else {
            self.flat(m, 2 + floors * 6, wall, true);
        }
    }
    fn parking(&mut self, x: usize, y: usize, count: usize) {
        self.box_at(x, y, 2, count * 5, 6, 1, ASPHALT);
        for i in 0..count {
            let a = x + i * 5;
            self.box_at(a, y, 3, 1, 6, 1, WHITE);
            if i % 2 == 0 {
                self.box_at(a + 1, y + 1, 3, 3, 4, 2, [RED, BLUE, IVORY][i % 3]);
                self.box_at(a + 1, y + 2, 5, 3, 2, 1, GLASS);
            }
        }
    }
    fn factory(&mut self, style: usize) {
        self.yard(false);
        let m = Mass::new(6, 5, 24, 19);
        match style {
            0 => {
                self.house(Mass::new(8, 7, 14, 13), 1, CREAM, RUST, false);
                for x in (5..32).step_by(4) {
                    self.box_at(x, 27, 2, 2, 6, 1, LIME);
                }
                self.box_at(28, 7, 2, 5, 11, 5, RUST);
            }
            1 | 3 | 5 => {
                self.windows(m, 2, 2, if style == 1 { RUST } else { 33 }, false);
                for x in (6..30).step_by(8) {
                    self.gable(
                        Mass::new(x, 5, 8, 19),
                        14,
                        if style == 1 { RUST } else { STEEL },
                        false,
                    );
                    self.box_at(x + 1, 23, 2, 6, 1, 7, INK);
                    self.box_at(x + 2, 23, 3, 4, 1, 1, STEEL);
                }
                if style == 1 || style == 5 {
                    self.grid
                        .disk(30, 7, 2, 2, if style == 1 { 17 } else { 31 }, RUST);
                    self.grid
                        .disk(30, 7, if style == 1 { 18 } else { 32 }, 3, 2, STEEL);
                }
                self.parking(8, 28, 4);
            }
            2 | 4 => {
                self.windows(
                    Mass::new(5, 6, 25, 18),
                    2,
                    1,
                    if style == 2 { CREAM } else { 31 },
                    false,
                );
                self.flat(Mass::new(5, 6, 25, 18), 10, STEEL, true);
                for x in (6..28).step_by(7) {
                    self.box_at(x, 23, 2, 5, 1, 6, INK);
                    self.box_at(x, 25, 2, 5, 7, 4, [RED, BLUE, GOLD][x % 3]);
                }
                self.box_at(31, 6, 2, 2, 22, 4, STEEL);
                if style == 4 {
                    self.box_at(21, 5, 12, 8, 17, 5, STEEL);
                    self.box_at(22, 7, 17, 6, 12, 1, SOLAR);
                }
            }
            6 => {
                self.windows(m, 2, 3, 31, true);
                self.flat(m, 20, IVORY, true);
                self.box_at(5, 5, 2, 2, 19, 18, SEA);
                self.box_at(29, 5, 2, 2, 19, 18, SEA);
                self.parking(7, 28, 5);
            }
            7 => {
                self.windows(Mass::new(5, 5, 19, 22), 2, 3, CREAM, false);
                self.flat(Mass::new(5, 5, 19, 22), 20, STEEL, true);
                for y in [9, 21] {
                    self.grid.disk(29, y, 2, 4, 14, IVORY);
                    self.grid.disk(29, y, 16, 3, 2, SEA);
                }
                self.parking(7, 28, 4);
            }
            8 => {
                self.windows(m, 2, 4, STEEL, true);
                for n in 0..4 {
                    self.box_at(5, 4, 5 + n * 6, 26, 21, 1, SEA);
                }
                self.flat(m, 26, IVORY, true);
                self.box_at(15, 26, 2, 8, 6, 3, BLUE);
            }
            _ => {
                for (x, y) in [(10, 10), (25, 10), (10, 25), (25, 25)] {
                    self.grid.disk(x, y, 2, 6, 9, STEEL);
                    self.grid.disk(x, y, 11, 6, 2, SEA);
                    self.grid.disk(x, y, 13, 4, 3, GLASS);
                    self.grid.disk(x, y, 16, 2, 1, LIME);
                }
                self.box_at(17, 5, 3, 2, 26, 2, CREAM);
                self.box_at(5, 17, 3, 26, 2, 2, CREAM);
            }
        }
    }
    fn curtain_wall(&mut self, m: Mass, z: usize, floors: usize, accent: u8) {
        self.slab(m, z, floors * 6, STEEL);
        for floor in 0..floors {
            let y = z + floor * 6 + 1;
            self.box_at(m.x + 1, m.y, y, m.w - 2, 1, 4, GLASS);
            self.box_at(m.x + 1, m.y + m.d - 1, y, m.w - 2, 1, 4, GLASS);
            self.box_at(m.x, m.y + 1, y, 1, m.d - 2, 4, GLASS);
            self.box_at(m.x + m.w - 1, m.y + 1, y, 1, m.d - 2, 4, GLASS);
            for x in (m.x + 2..m.x + m.w - 1).step_by(4) {
                self.box_at(x, m.y, y, 1, 1, 4, accent);
                self.box_at(x, m.y + m.d - 1, y, 1, 1, 4, accent);
                if self.rng.pick(7) == 0 {
                    self.box_at(x + 1, m.y + m.d - 1, y + 1, 2, 1, 2, LIGHT);
                }
            }
            for a in (m.y + 2..m.y + m.d - 1).step_by(4) {
                self.box_at(m.x, a, y, 1, 1, 4, accent);
                self.box_at(m.x + m.w - 1, a, y, 1, 1, 4, accent);
            }
        }
        self.box_at(m.x + m.w / 2 - 2, m.y + m.d - 1, z, 5, 1, 5, INK);
    }
    fn tower(&mut self, style: usize, floors: usize, wall: u8) {
        let floors = (floors + usize::from(self.variant == 3))
            .saturating_sub(usize::from(self.variant == 0))
            .min(14);

        self.yard(style.is_multiple_of(2));
        let base = Mass::new(5, 5, 28, 23);
        self.windows(base, 2, 2, wall, false);
        self.flat(base, 14, IVORY, false);
        let m = Mass::new(9, 8, 20, 17);
        if style == 0 {
            self.windows(
                m,
                16,
                floors,
                if self.variant == 2 { CREAM } else { wall },
                true,
            );
            for x in [m.x, m.x + 5, m.x + 10, m.x + 15, m.x + m.w - 1] {
                self.box_at(x, m.y + m.d - 1, 16, 1, 1, floors * 6, IVORY);
            }
        } else {
            self.curtain_wall(
                m,
                16,
                floors,
                match self.variant {
                    0 => STEEL,
                    1 => 31,
                    2 => SEA,
                    _ => IVORY,
                },
            );
        }
        let top = 16 + floors * 6;
        self.flat(m, top, IVORY, true);
        match style {
            0 => {
                let a = m.inset(3);
                self.windows(a, top + 2, 2, wall, true);
                self.flat(a, top + 14, CREAM, false);
                self.box_at(17, 15, top + 16, 5, 5, 7, CREAM);
            }
            1 => {
                for x in [8, 29] {
                    self.box_at(x, 8, 15, 1, 17, floors * 6, CREAM);
                }
                self.box_at(16, 15, top + 3, 6, 5, 3, STEEL);
            }
            2 => {
                for (x, y) in [(9, 8), (28, 8), (9, 24), (28, 24)] {
                    self.box_at(x, y, 15, 1, 1, floors * 6 + 7, SEA);
                }
                match self.variant {
                    0 => self.grid.disk(19, 16, top + 3, 4, 2, SEA),
                    1 => {
                        self.box_at(12, 12, top + 2, 14, 10, 3, GLASS);
                        self.flat(Mass::new(12, 12, 14, 10), top + 5, IVORY, false);
                    }
                    2 => {
                        self.box_at(15, 12, top + 2, 8, 8, 7, STEEL);
                        self.box_at(18, 15, top + 9, 2, 2, 7, SEA);
                    }
                    _ => {
                        self.slab(m.inset(3), top + 2, 1, LEAF);
                        self.box_at(17, 15, top + 3, 4, 4, 2, GLASS);
                    }
                }
            }
            _ => {
                let a = m.inset(2);
                self.windows(a, top + 2, 2, STEEL, true);
                self.flat(a, top + 14, SEA, false);
                self.box_at(18, 16, top + 15, 2, 2, 9, IVORY);
            }
        }
        self.box_at(15, 28, 2, 8, 6, 1, CREAM);
    }
    fn civic(&mut self, style: usize) {
        self.yard(style != 3 && style != 5);
        let m = Mass::new(6, 7, 26, 21);
        match style {
            0 | 2 | 6 => {
                self.windows(
                    m,
                    2,
                    if style == 6 { 3 } else { 2 },
                    if style == 0 {
                        RUST
                    } else if style == 2 {
                        CREAM
                    } else {
                        IVORY
                    },
                    false,
                );
                let top = 2 + if style == 6 { 18 } else { 12 };
                if style == 0 {
                    self.gable(m, top, RUST, true);
                } else {
                    self.flat(m, top, CREAM, true);
                }
                self.box_at(15, 28, 2, 8, 4, 2, CREAM);
                self.box_at(15, 27, top - 3, 8, 2, 2, GOLD);
                if style == 2 {
                    self.box_at(8, 10, top + 1, 5, 5, 7, CREAM);
                    self.box_at(8, 15, top + 4, 5, 1, 2, LIGHT);
                }
            }
            1 | 4 | 8 => {
                let fl = if style == 1 {
                    1
                } else if style == 4 {
                    3
                } else {
                    5
                };
                self.windows(m, 2, fl, IVORY, false);
                self.flat(m, 2 + fl * 6, CREAM, true);
                self.box_at(16, 28, 3, 6, 4, 5, GLASS);
                self.box_at(17, 28, 2 + fl * 6 - 4, 4, 1, 6, RED);
                self.box_at(15, 28, 2 + fl * 6 - 2, 8, 1, 2, RED);
                self.parking(7, 29, 4);
            }
            3 | 5 => {
                self.windows(m, 2, 2, if style == 3 { RUST } else { 31 }, false);
                self.flat(m, 14, CREAM, true);
                for x in [8, 17, 26] {
                    self.box_at(x, 27, 2, 6, 1, 7, INK);
                    for z in [3, 5, 7] {
                        self.box_at(x, 27, z, 6, 1, 1, STEEL);
                    }
                    self.box_at(x + 1, 29, 2, 4, 5, 3, if style == 3 { RED } else { BLUE });
                }
                self.box_at(14, 27, 14, 10, 1, 2, if style == 3 { RED } else { BLUE });
                if style == 3 {
                    self.box_at(8, 8, 16, 5, 5, 12, RUST);
                    self.flat(Mass::new(7, 7, 7, 7), 28, IVORY, false);
                } else {
                    self.box_at(20, 9, 16, 9, 8, 5, 31);
                    self.box_at(24, 12, 21, 1, 1, 6, STEEL);
                }
            }
            7 => {
                self.windows(m, 2, 3, CREAM, true);
                self.flat(m, 20, IVORY, false);
                for x in (7..32).step_by(6) {
                    self.box_at(x, 28, 2, 2, 2, 17, IVORY);
                }
                self.box_at(5, 27, 20, 28, 4, 3, IVORY);
                self.grid.disk(19, 17, 23, 7, 3, STEEL);
                self.grid.disk(19, 17, 26, 5, 4, SEA);
            }
            _ => {
                self.windows(m, 2, 2, 31, true);
                self.flat(m, 14, IVORY, false);
                for x in [9, 25] {
                    self.box_at(x, 9, 16, 5, 15, 10, GLASS);
                    self.flat(Mass::new(x - 1, 8, 7, 17), 26, SEA, false);
                }
                self.box_at(14, 14, 18, 11, 4, 2, SEA);
                self.box_at(15, 28, 2, 9, 4, 5, GLASS);
            }
        }
    }
}

fn roof_for(wall: u8) -> u8 {
    if wall == RUST {
        STEEL
    } else {
        RUST
    }
}

pub fn build(grid: &mut Grid, kind: i32, mut rng: Random) {
    grid.cells
        .resize(grid.side * grid.side * (128 / grid.step + 2), 0);
    let variant = rng.pick(4);
    let mut b = Builder { grid, rng, variant };
    if kind > 184 {
        match kind {
            185 => {
                b.yard(true);
                for x in (5..32).step_by(5) {
                    b.box_at(x, 5, 2, 3, 25, 1, RUST);
                    for y in (6..30).step_by(4) {
                        b.box_at(x, y, 3, 2, 2, 2, [LEAF, LIME, GOLD][x % 3]);
                    }
                }
                b.box_at(5, 31, 2, 27, 2, 1, CREAM);
            }
            186 => {
                b.yard(true);
                b.house(Mass::new(6, 7, 17, 19), 1, RUST, STEEL, false);
                for y in [9, 19, 28] {
                    b.grid.disk(28, y, 2, 3, 9, IVORY);
                    b.grid.disk(28, y, 11, 3, 2, STEEL);
                }
            }
            187 => {
                b.yard(false);
                b.parking(5, 6, 5);
                b.parking(5, 26, 5);
                for x in [5, 16, 27] {
                    b.box_at(x, 15, 2, 6, 6, 4, [RED, BLUE, GOLD][x % 3]);
                }
            }
            188 => {
                b.yard(true);
                b.slab(Mass::new(6, 6, 26, 26), 2, 1, CREAM);
                b.grid.disk(19, 19, 3, 8, 1, IVORY);
                b.grid.disk(19, 19, 4, 7, 1, SEA);
                b.grid.disk(19, 19, 4, 2, 5, MINT);
                for (x, y) in [(8, 8), (30, 8), (8, 30), (30, 30)] {
                    b.tree(x, y);
                }
            }
            189 => {
                b.yard(false);
                b.windows(Mass::new(6, 6, 25, 19), 2, 2, 31, true);
                b.flat(Mass::new(6, 6, 25, 19), 14, IVORY, false);
                for x in (8..29).step_by(6) {
                    b.box_at(x, 9, 16, 4, 13, 1, SOLAR);
                }
                b.parking(6, 28, 5);
            }
            190 => {
                b.yard(true);
                b.apartment(Mass::new(7, 6, 24, 20), 3, IVORY, true);
            }
            191 => {
                b.yard(true);
                b.slab(Mass::new(6, 7, 26, 23), 2, 1, RUST);
                b.slab(Mass::new(9, 10, 20, 17), 3, 1, LEAF);
                b.box_at(18, 10, 4, 1, 17, 1, IVORY);
                b.box_at(10, 18, 4, 18, 1, 1, IVORY);
                b.grid.disk(18, 18, 4, 4, 1, CREAM);
            }
            192 => {
                b.yard(false);
                b.windows(Mass::new(7, 5, 24, 20), 2, 3, IVORY, false);
                b.flat(Mass::new(7, 5, 24, 20), 20, CREAM, true);
                b.box_at(16, 25, 2, 6, 4, 3, GLASS);
                b.parking(6, 29, 5);
            }
            194 => {
                b.yard(false);
                b.windows(Mass::new(5, 6, 19, 18), 2, 2, GREY, false);
                b.flat(Mass::new(5, 6, 19, 18), 14, STEEL, true);
                b.box_at(10, 23, 2, 9, 2, 6, INK);
                for y in [8, 17, 26] {
                    b.box_at(26, y, 2, 7, 6, 4, LEAF);
                    b.box_at(26, y, 6, 7, 6, 1, STEEL);
                    b.box_at(28, y + 1, 7, 3, 4, 1, MINT);
                }
                b.parking(5, 28, 4);
            }
            195 => {
                b.yard(false);
                b.windows(Mass::new(6, 7, 10, 9), 2, 1, CREAM, false);
                b.flat(Mass::new(6, 7, 10, 9), 8, STEEL, true);
                for x in [20, 28] {
                    b.box_at(x, 8, 2, 5, 12, 5, STEEL);
                    for y in [9, 13, 17] {
                        b.box_at(x + 1, y, 7, 3, 2, 3, IVORY);
                        b.box_at(x + 2, y, 10, 1, 1, 3, INK);
                    }
                    b.box_at(x + 2, 24, 2, 2, 2, 18, STEEL);
                    b.box_at(x, 24, 19, 6, 1, 1, STEEL);
                }
                b.box_at(21, 24, 19, 8, 1, 1, INK);
                for x in (5..34).step_by(5) {
                    b.box_at(x, 33, 2, 1, 1, 3, STEEL);
                }
                b.box_at(5, 33, 4, 28, 1, 1, STEEL);
            }
            196 => {
                b.yard(true);
                b.windows(Mass::new(5, 5, 13, 10), 2, 1, CREAM, false);
                b.flat(Mass::new(5, 5, 13, 10), 8, BLUE, true);
                for (x, y) in [(20, 10), (31, 10), (20, 21), (31, 21)] {
                    b.box_at(x, y, 2, 2, 2, 20, STEEL);
                }
                b.box_at(20, 10, 9, 13, 1, 1, STEEL);
                b.box_at(20, 21, 9, 13, 1, 1, STEEL);
                b.grid.disk(26, 16, 22, 7, 8, BLUE);
                b.grid.disk(26, 16, 30, 6, 2, IVORY);
                b.grid.disk(26, 16, 32, 4, 2, BLUE);
                b.box_at(25, 16, 2, 2, 2, 20, STEEL);
            }
            _ => unreachable!(),
        }
        return;
    }
    let i = (kind - FIRST) as usize;
    let tier = i / 12;
    let slot = i % 12;
    let wall = [CREAM, RUST, 31, IVORY][b.rng.pick(4)];
    if slot < 4 {
        b.yard(true);
        match (tier, slot) {
            (0, 0) => b.house(Mass::new(10, 8, 18, 17), 1, wall, RUST, false),
            (0, 1) => {
                b.house(Mass::new(6, 7, 13, 18), 2, CREAM, STEEL, false);
                b.house(Mass::new(20, 7, 13, 18), 1, wall, RUST, false);
            }
            (0, 2) => b.house(Mass::new(7, 7, 25, 17), 2, wall, BLUE, true),
            (0, _) => {
                b.house(Mass::new(9, 5, 19, 14), 1, IVORY, RUST, true);
                b.box_at(13, 24, 2, 12, 6, 1, SEA);
                b.box_at(12, 23, 2, 14, 1, 1, CREAM);
            }
            (1, 0) => {
                for x in [5, 20] {
                    b.house(Mass::new(x, 5, 13, 20), 3, RUST, STEEL, false);
                }
            }
            (1, 1) => b.apartment(Mass::new(6, 6, 25, 21), 4, CREAM, false),
            (1, 2) => {
                b.apartment(Mass::new(5, 6, 10, 20), 3, RUST, false);
                b.apartment(Mass::new(22, 6, 10, 20), 3, CREAM, false);
                b.box_at(15, 7, 2, 7, 16, 2, LEAF);
            }
            (1, _) => b.apartment(Mass::new(8, 5, 22, 22), 5, 31, true),
            (2, 0) => b.apartment(Mass::new(8, 6, 23, 22), 7, CREAM, false),
            (2, 1) => {
                b.apartment(Mass::new(5, 5, 12, 21), 7, 31, true);
                b.apartment(Mass::new(21, 5, 12, 21), 5, IVORY, true);
            }
            (2, 2) => b.tower(0, 8, RUST),
            (2, _) => {
                let m = Mass::new(6, 5, 26, 23);
                b.windows(m, 2, 4, IVORY, false);
                b.flat(m, 26, CREAM, false);
                b.windows(Mass::new(11, 8, 17, 15), 28, 5, 31, true);
                b.flat(Mass::new(11, 8, 17, 15), 58, IVORY, true);
            }
            (3, 0) => {
                b.tower(2, 12, 31);
                // Residential perimeter balconies distinguish the glass home
                // tower from the direct curtain wall of an office building.
                for z in (22..78).step_by(12) {
                    b.box_at(8, 24, z, 22, 3, 1, IVORY);
                    b.box_at(8, 26, z + 1, 22, 1, 2, SEA);
                    b.box_at(7, 8, z, 2, 17, 1, IVORY);
                }
            }
            (3, 1) => {
                for n in 0..4 {
                    let m = Mass::new(5 + n * 3, 5 + n * 2, 28 - n * 6, 23 - n * 4);
                    b.windows(m, 2 + n * 15, 2, IVORY, true);
                    b.slab(m, 14 + n * 15, 2, LEAF);
                }
                b.tree(30, 30);
            }
            (3, 2) => {
                b.tower(3, 13, STEEL);
                for z in [28, 46, 64, 82] {
                    b.box_at(7, 24, z, 24, 4, 2, IVORY);
                    b.box_at(8, 26, z + 2, 22, 2, 1, LEAF);
                    b.box_at(9, 26, z + 3, 3, 1, 3, LIME);
                    b.box_at(27, 26, z + 3, 2, 1, 3, LIME);
                }
            }
            _ => {
                b.apartment(Mass::new(5, 5, 12, 19), 12, 31, true);
                b.apartment(Mass::new(21, 6, 12, 19), 10, IVORY, true);
                b.box_at(16, 11, 48, 6, 8, 4, SEA);
                b.box_at(16, 11, 52, 6, 8, 1, LEAF);
            }
        }
    } else if slot < 7 {
        b.yard(false);
        match (tier, slot) {
            (0, 4) => b.shop(Mass::new(7, 6, 23, 20), 1, CREAM, RED, true),
            (0, 5) => b.shop(Mass::new(6, 5, 26, 22), 2, RUST, GOLD, false),
            (0, _) => {
                b.shop(Mass::new(5, 5, 28, 16), 1, IVORY, SEA, false);
                b.parking(6, 27, 5);
            }
            (1, 4) => {
                b.shop(Mass::new(5, 5, 28, 18), 2, 31, BLUE, false);
                b.parking(7, 27, 5);
            }
            (1, 5) => b.shop(Mass::new(7, 5, 23, 22), 4, RUST, GOLD, false),
            (1, _) => b.shop(Mass::new(6, 6, 26, 22), 5, CREAM, RED, false),
            (2, 4) => b.tower(0, 7, CREAM),
            (2, 5) => b.tower(1, 9, 31),
            (2, _) => {
                b.shop(Mass::new(5, 5, 28, 23), 4, IVORY, BLUE, false);
                b.windows(Mass::new(11, 9, 16, 16), 28, 4, 31, true);
            }
            (3, 4) => {
                b.tower(2, 13, 31);
                let wing = Mass::new(5, 5, 11, 23);
                b.curtain_wall(wing, 16, 7, IVORY);
                b.flat(wing, 58, IVORY, true);
                b.box_at(5, 28, 10, 28, 4, 3, IVORY);
            }
            (3, 5) => {
                b.tower(3, 14, STEEL);
                for n in 0..6 {
                    let z = 16 + n * 11;
                    b.box_at(6 + n / 2, 7 + n, z, 3, 19 - n * 2, 11, SEA);
                    b.box_at(29 - n / 2, 8 + n, z, 2, 17 - n * 2, 10, IVORY);
                }
                b.box_at(11, 27, 2, 17, 3, 8, GLASS);
            }
            _ => {
                b.tower(2, 11, IVORY);
                b.box_at(6, 5, 32, 3, 23, 42, SEA);
                b.box_at(29, 5, 32, 3, 23, 42, SEA);
            }
        }
    } else if slot < if tier < 2 { 10 } else { 9 } {
        let style = if tier < 2 {
            tier * 3 + slot - 7
        } else {
            6 + (tier - 2) * 2 + slot - 7
        };
        b.factory(style);
    } else {
        let style = if tier < 2 {
            tier * 2 + slot - 10
        } else {
            4 + (tier - 2) * 3 + slot - 9
        };
        b.civic(style);
    }
}
