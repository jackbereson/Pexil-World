//! Deck recipes share the ground city's voxel grid, palette, AO and mesh builder.
//! One deck cell is 25 voxels. Clip each recipe against the current 50x50 plot.
use crate::voxel::*;

struct Piece<'a> {
    grid: &'a mut Grid,
    x: i32,
    y: i32,
    transpose: bool,
}

impl Piece<'_> {
    #[allow(clippy::too_many_arguments)]
    fn block(&mut self, x: i32, y: i32, z: i32, w: i32, d: i32, h: i32, c: u8) {
        let (x, y, w, d) = if self.transpose {
            (y, x, d, w)
        } else {
            (x, y, w, d)
        };
        let (x, y) = (self.x + x, self.y + y);
        let (a, b) = (x.max(0), y.max(0));
        let (u, v) = ((x + w).min(50), (y + d).min(50));
        if a < u && b < v {
            self.grid.fill(
                a as usize,
                b as usize,
                (z + 14) as usize,
                (u - a) as usize,
                (v - b) as usize,
                h as usize,
                c,
            );
        }
    }
    fn tank(&mut self, x: i32, y: i32, z: i32, r: i32, h: i32, color: u8) {
        for i in -r..=r {
            let width = (r * r - i * i).isqrt();
            self.block(x - width, y + i, z, width * 2 + 1, 1, h, color);
        }
    }
    fn console(&mut self, x: i32, y: i32, color: u8) {
        self.block(x, y, 0, 14, 7, 8, STEEL);
        self.block(x, y, 7, 14, 8, 2, WHITE);
        self.block(x + 1, y + 1, 9, 12, 2, 8, INK);
        self.block(x + 2, y + 2, 10, 10, 1, 6, SEA);
        for i in 0..4 {
            self.block(x + 3 + i * 2, y + 3, 11, 1, 1, 1 + (i * 3) % 5, color);
        }
        self.block(x + 3, y + 5, 9, 7, 2, 1, GLASS);
        self.block(x + 11, y + 5, 9, 2, 1, 1, LIGHT);
        self.block(x + 6, y + 11, 0, 2, 2, 5, STEEL);
        self.block(x + 4, y + 9, 5, 6, 6, 2, color);
        self.block(x + 4, y + 14, 6, 6, 2, 6, INK);
    }
    fn plant(&mut self, x: i32, y: i32, z: i32, flower: bool) {
        self.block(x - 3, y - 3, z, 7, 7, 5, CREAM);
        self.block(x - 2, y - 2, z + 5, 5, 5, 1, RUST);
        for i in 0..8 {
            self.block(
                x - 3 + (i * 5) % 7,
                y - 3 + (i * 2) % 7,
                z + 6,
                2,
                2,
                2 + i % 4,
                if flower && i % 3 == 0 {
                    29
                } else if i % 2 == 1 {
                    LEAF
                } else {
                    LIME
                },
            );
        }
    }
    fn cabin(&mut self, kind: u32, len: i32) {
        let trim = match kind {
            0..=2 | 15 => 28,
            3..=5 => GOLD,
            6..=8 | 21..=23 => BLUE,
            10 => LEAF,
            11 | 16 | 17 => GOLD,
            14 => SEA,
            _ => GLASS,
        };
        self.block(1, 1, 0, 48, len - 2, 1, STEEL);
        self.block(
            2,
            2,
            1,
            46,
            len - 4,
            1,
            if kind <= 5 { CREAM } else { GREY },
        );
        for i in 0..2 {
            let length = if i == 0 { 50 } else { len };
            self.transpose = !self.transpose;
            self.block(1, 1, 1, 3, length - 2, 19, STEEL);
            self.block(1, 1, 20, 3, length - 2, 3, IVORY);
            self.block(4, 2, 3, 1, length - 4, 2, trim);
            self.block(4, 2, 16, 1, length - 4, 2, INK);
            for j in (5..length - 8).step_by(12) {
                self.block(4, j, 17, 2, 7, 1, LIGHT);
                self.block(3, j - 1, 5, 2, 1, 10, GREY);
                self.block(4, j + 1, 9, 1, 5, 4, GLASS);
                self.block(4, j + 1, 11, 1, 5, 1, SEA);
            }
        }
        self.block(1, 1, 0, 5, 5, 24, IVORY);
        self.block(2, 2, 24, 3, 3, 1, trim);
        self.block(46, 2, 0, 3, 4, 22, IVORY);
        self.block(2, len - 6, 0, 3, 4, 22, IVORY);
        self.block(6, len - 3, 2, 12, 2, 2, trim);
        self.block(32, len - 3, 2, 12, 2, 2, trim);
        match kind {
            0..=2 | 15 => {
                for j in (6..len - 10).step_by(23) {
                    for x in [7, 26] {
                        let wall = if x == 7 { 28 } else { IVORY };
                        for k in 0..if kind == 2 { 1 } else { 2 } {
                            let z = 2 + k * 10;
                            self.block(x, j, z, 17, 12, 10, wall);
                            self.block(x + 1, j + 1, z + 1, 15, 11, 7, INK);
                            self.block(x + 1, j + 3, z + 2, 15, 9, 2, WHITE);
                            self.block(x + 2, j + 4, z + 4, 4, 6, 1, IVORY);
                            self.block(x + 8, j + 4, z + 4, 7, 7, 1, if k == 0 { SEA } else { 29 });
                            self.block(x + 3, j + 11, z + 7, 7, 1, 1, LIGHT);
                            self.block(x + 15, j + 12, z + 5, 2, 1, 2, MINT);
                        }
                        self.block(
                            x + 1,
                            j + 1,
                            if kind == 2 { 12 } else { 22 },
                            15,
                            10,
                            1,
                            wall,
                        );
                    }
                }
                if len > 25 {
                    self.plant(11, len - 9, 2, true);
                    self.block(23, len - 10, 2, 17, 6, 4, 28);
                    self.block(23, len - 11, 3, 17, 2, 7, RED);
                }
            }
            3..=5 => {
                for x in [7, 20, 33] {
                    self.block(x, 6, 2, 12, 5, 14, RUST);
                    for z in [5, 10, 15] {
                        self.block(x, 6, z, 12, 6, 1, IVORY);
                        for k in 0..4 {
                            self.block(
                                x + 1 + 3 * k,
                                9,
                                z + 1,
                                2,
                                2,
                                2 + k % 2,
                                [RED, LIME, LIGHT, SEA][(k + z) as usize % 4],
                            );
                        }
                    }
                }
                self.block(8, 13, 2, 35, 6, 7, 28);
                self.block(7, 13, 9, 37, 7, 2, IVORY);
                self.block(14, 5, 18, 23, 2, 6, RED);
                for x in [17, 22, 27, 32] {
                    self.block(x, 7, 20, 3, 1, 2, LIGHT);
                }
                for j in (24..len - 11).step_by(22) {
                    for x in [10, 29] {
                        self.block(x + 5, j + 3, 2, 2, 2, 5, STEEL);
                        self.block(x, j, 7, 12, 8, 2, 2);
                        for i in [2, 7] {
                            self.block(x + i, j + 2, 9, 3, 3, 1, WHITE);
                            self.block(x + i, j + 4, 10, 2, 1, 1, GOLD);
                            self.block(x + i, j + 10, 2, 4, 4, 4, RED);
                            self.block(x + i, j + 13, 5, 4, 1, 4, 28);
                        }
                    }
                }
            }
            6..=8 | 21 | 22 => {
                for x in [12, 25, 38] {
                    self.tank(
                        x,
                        13,
                        2,
                        6,
                        21,
                        if kind == 7 || kind == 22 { SEA } else { BLUE },
                    );
                    for z in [3, 18, 23] {
                        self.tank(x, 13, z, 6, 1, IVORY);
                    }
                    self.tank(x, 13, 24, 4, 2, GREY);
                    self.block(x - 1, 12, 26, 3, 3, 4, GOLD);
                    self.block(x - 2, 19, 9, 4, 1, 5, WHITE);
                    self.block(x, 20, 10, 1, 1, 3, SEA);
                    self.block(x, 23, 2, 1, 1, 7, GOLD);
                }
                self.block(11, 12, 29, 29, 2, 2, STEEL);
                self.block(11, 23, 8, 29, 1, 1, GOLD);
                if len > 25 {
                    self.console(8, 29, MINT);
                    self.tank(36, 36, 2, 7, 9, GLASS);
                    self.tank(36, 36, 11, 6, 2, MINT);
                }
            }
            10 => {
                for j in [7, 24] {
                    for x in [7, 25, 43] {
                        self.block(x, j, 2, 2, 10, 22, GLASS);
                    }
                    for z in [3, 10, 17] {
                        self.block(7, j, z, 38, 11, 2, IVORY);
                        for i in 0..12 {
                            let h = 2 + (i + z) % 3;
                            self.block(
                                8 + i * 3,
                                j + 1,
                                z + 2,
                                2,
                                8,
                                h,
                                if i % 3 == 0 { LEAF } else { LIME },
                            );
                            self.block(
                                8 + i * 3,
                                j + 7,
                                z + 2 + h,
                                2,
                                2,
                                1,
                                if i % 2 == 0 { 29 } else { GOLD },
                            );
                        }
                        self.block(7, j + 10, z + 6, 38, 1, 1, 29);
                    }
                }
                self.plant(13, 41, 2, true);
                self.plant(32, 42, 2, false);
            }
            11 => {
                self.console(6, 7, MINT);
                self.tank(32, 18, 2, 8, 5, STEEL);
                self.tank(32, 18, 7, 6, 4, GOLD);
                for i in 0..10 {
                    self.block(30 - i, 16, 10 + i, 5, 5, 4, GOLD);
                    self.block(20, 16 + i, 22 + i / 2, 4, 4, 4, GOLD);
                }
                for (x, y, z) in [(20, 15, 20), (19, 26, 26)] {
                    self.block(x, y, z, 6, 6, 5, INK);
                    self.block(x + 1, y + 1, z + 5, 4, 4, 1, IVORY);
                }
                for x in [19, 24] {
                    self.block(x, 29, 17, 1, 3, 10, STEEL);
                }
                self.block(8, 29, 2, 35, 11, 7, STEEL);
                self.block(7, 28, 9, 37, 12, 2, IVORY);
                for x in [11, 17, 29, 35] {
                    self.block(x, 31, 11, 4, 5, 3, RED);
                }
            }
            14 => {
                self.block(16, 5, 12, 14, 2, 13, SEA);
                self.block(22, 7, 14, 3, 1, 9, WHITE);
                self.block(19, 7, 17, 9, 1, 3, WHITE);
                for x in [8, 26] {
                    self.block(x, 13, 2, 13, 23, 5, STEEL);
                    self.block(x, 13, 7, 13, 23, 2, WHITE);
                    self.block(x + 1, 15, 9, 11, 4, 2, IVORY);
                    self.block(x + 1, 22, 9, 11, 13, 1, MINT);
                    self.block(x + 14, 12, 2, 1, 2, 15, GREY);
                    self.block(x + 13, 11, 16, 3, 3, 3, SEA);
                }
            }
            16 | 17 => {
                for (x, y, h) in [(7, 7, 2), (24, 7, 1), (8, 24, 1), (29, 27, 1)] {
                    for k in 0..h {
                        let z = k * 12 + 2;
                        self.block(x, y, z, 15, 14, 12, if k == 0 { GOLD } else { STEEL });
                        for i in [2, 11] {
                            self.block(x + i, y, z, 2, 14, 12, INK);
                        }
                        self.block(x + 5, y + 14, z + 5, 5, 1, 3, IVORY);
                    }
                }
            }
            19 | 20 => {
                for x in [7, 25] {
                    self.block(x, 7, 2, 16, 16, 1, WHITE);
                    self.block(x, 7, 2, 2, 15, 19, SEA);
                    self.block(x, 7, 20, 11, 2, 2, GREY);
                    for i in [6, 9] {
                        self.block(x + i, 9, 6, 1, 1, 12, MINT);
                    }
                    self.tank(x + 8, 33, 2, 5, 5, IVORY);
                    self.tank(x + 8, 33, 7, 3, 1, SEA);
                }
            }
            _ => {
                for x in [7, 26] {
                    self.console(x, 7, if kind == 9 { GOLD } else { MINT });
                }
                if len > 25 {
                    if kind == 12 {
                        self.block(8, 28, 2, 33, 10, 8, WHITE);
                        for x in [13, 24, 35] {
                            self.tank(x, 33, 10, 3, 7, SEA);
                            self.tank(x, 33, 17, 2, 1, LIME);
                        }
                    } else {
                        self.console(14, 27, 29);
                        self.plant(39, 37, 2, false);
                    }
                }
            }
        }
    }
}
// The tile origin is local to the mesh worker. Negative offsets are required
// for multi-tile rooms. Codes 0..23 match station::ROOMS by catalog index.
pub fn piece(grid: &mut Grid, kind: u32, x: i32, y: i32, span: u32, transpose: bool) {
    if !(-200..50).contains(&x) || !(-200..50).contains(&y) || !(1..=8).contains(&span) {
        return;
    }
    let mut p = Piece {
        grid,
        x,
        y,
        transpose,
    };
    let len = span as i32 * 25;
    match kind {
        0..=23 => p.cabin(kind, len),
        24..=27 => {
            p.block(0, 0, -14, 25, 25, 12, INK);
            for (z, c) in [(-13, STEEL), (-10, GREY), (-6, GLASS), (-4, CREAM)] {
                p.block(0, 0, z, 25, 25, 2, c);
            }
            p.block(0, 0, -2, 25, 25, 1, STEEL);
            let color = match kind {
                24 => GREY,
                25 => IVORY,
                26 => CREAM,
                _ => STEEL,
            };
            p.block(0, 0, -1, 24, 24, 1, color);
            for i in [2, 21] {
                for j in [2, 21] {
                    p.block(i, j, -1, 1, 1, 1, STEEL);
                }
            }
            if kind == 25 {
                p.block(0, 0, -1, 2, 25, 1, GOLD);
                p.block(1, 6, -1, 1, 9, 1, LIGHT);
                p.block(22, 9, -1, 1, 6, 1, WHITE);
            }
            if kind == 26 {
                p.block(23, 0, -1, 2, 25, 1, GOLD);
                p.block(23, 6, -1, 1, 9, 1, MINT);
            }
            if kind == 27 {
                for i in (1..23).step_by(5) {
                    p.block(i, 0, 0, 2, 2, 1, GOLD);
                }
            }
        }
        28 | 29 => {
            let high = kind == 28;
            let h = if high { 19 } else { 4 };
            p.block(0, 0, -12, 5, 25, 12 + h, STEEL);
            p.block(0, 0, h - 2, 6, 24, 2, IVORY);
            p.block(0, 1, h - 5, 6, 23, 2, INK);
            p.block(0, 6, h - 4, 6, 11, 1, if high { LIGHT } else { MINT });
            p.block(0, 0, 0, 6, 3, h + 1, CREAM);
            p.block(0, 1, h + 1, 4, 1, 1, GREY);
            if high {
                p.block(5, 4, 3, 1, 16, 9, GLASS);
                p.block(5, 5, 8, 1, 14, 2, SEA);
                p.block(1, 1, h, 2, 2, 5, STEEL);
                p.block(1, 1, h + 5, 2, 2, 2, BEACON);
            } else {
                for (z, c) in [(-12, SEA), (-8, GOLD), (-4, GREY)] {
                    p.block(5, 0, z, 3, 25, 2, c);
                    p.block(5, 4, z - 1, 4, 2, 4, STEEL);
                }
                p.block(5, 15, -13, 5, 8, 12, INK);
                p.block(6, 16, -12, 5, 6, 10, GREY);
                p.block(10, 17, -8, 2, 4, 2, MINT);
            }
        }
        30 => {
            for i in [0, 46] {
                p.block(i, 0, 0, 4, 5, 22, STEEL);
                p.block(i + 1, 1, 3, 2, 5, 16, GOLD);
                p.block(i, 0, 20, 4, 6, 5, IVORY);
            }
            p.block(0, 0, 23, 50, 4, 3, IVORY);
            p.block(5, 3, 23, 40, 2, 2, GLASS);
            p.block(17, 4, 24, 16, 2, 1, MINT);
        }
        31 => {
            p.tank(25, 25, 0, 24, 4, STEEL);
            p.tank(25, 25, 4, 22, 2, MINT);
            p.tank(25, 25, 6, 20, 2, GLASS);
            p.tank(25, 25, 8, 11, 1, LIGHT);
            for (a, b) in [(4, 25), (25, 4), (46, 25), (25, 46)] {
                p.tank(a, b, 5, 3, 4, IVORY);
                p.tank(a, b, 9, 2, 1, MINT);
            }
        }
        32 | 33 => {
            p.block(1, 1, 0, 23, 23, 4, STEEL);
            p.block(2, 2, 4, 21, 21, 2, IVORY);
            p.block(3, 3, 6, 19, 19, 1, RUST);
            p.block(11, 11, 7, 3, 3, 12, RUST);
            for (a, b, h) in [(8, 9, 16), (17, 12, 17), (11, 16, 19), (12, 10, 23)] {
                p.tank(a, b, h, 7, 6, if kind == 32 { LEAF } else { 28 });
                p.tank(a, b, h + 6, 5, 3, if kind == 32 { LIME } else { 29 });
            }
            p.block(3, 22, 4, 19, 3, 2, 28);
        }
        34 => {
            for i in [2, 43] {
                p.block(i, 2, 0, 3, len - 4, 2, GOLD);
                p.block(i, 2, 2, 3, 3, 14, STEEL);
                p.block(i, len - 5, 2, 3, 3, 14, STEEL);
            }
            for j in [2, len - 5] {
                p.block(2, j, 16, 44, 3, 2, GOLD);
            }
            p.block(12, 8, 0, 19, 12, 8, STEEL);
            p.block(14, 9, 8, 13, 9, 1, CREAM);
        }
        35 => {
            p.block(0, 0, -8, 50, 50, 2, IVORY);
            for a in 0..6 {
                for b in 0..6 {
                    p.block(1 + a * 8, 1 + b * 8, -6, 7, 7, 1, SOLAR);
                    p.block(1 + a * 8, 1 + b * 8, -5, 1, 7, 1, BLUE);
                }
            }
        }
        36 => {
            // Cutaway lift cabin and rear service tower. Its shaft occupies the
            // same two-by-two footprint on each connected floor.
            p.block(0, 0, 0, 50, 50, 3, STEEL);
            p.block(3, 3, 3, 44, 44, 2, IVORY);
            p.block(5, 5, 5, 40, 40, 1, GLASS);
            for x in [2, 43] {
                for y in [2, 43] {
                    p.block(x, y, 3, 5, 5, 30, GREY);
                    p.block(x + 1, y + 1, 25, 3, 3, 7, MINT);
                }
            }
            p.block(3, 3, 3, 44, 5, 28, STEEL);
            p.block(9, 8, 8, 32, 2, 17, GLASS);
            p.block(8, 3, 30, 34, 7, 4, IVORY);
            p.block(12, 8, 26, 26, 2, 2, MINT);
            p.block(42, 13, 6, 5, 6, 13, INK);
            p.block(42, 15, 16, 5, 3, 2, LIGHT);
            for y in [10, 20, 30] {
                p.block(23, y, 6, 4, 6, 1, GOLD);
            }
        }
        _ => (),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn deck_recipes_clip_at_tile_edges() {
        for step in [1, 2] {
            let mut grid = Grid::default();
            for kind in 0..37 {
                for flip in [true, false] {
                    grid.reset(step);
                    piece(&mut grid, kind, 0, 0, 3, flip);
                    assert!(grid.cells.iter().any(|&c| c > 0));
                    piece(&mut grid, kind, -24, -49, 3, flip);
                    assert!(grid.cells.iter().all(|&c| c < 37));
                }
            }
        }
    }
}
