use crate::{voxel::*, world::Random};
impl Grid {
    fn tree(&mut self, x: usize, y: usize, h: usize) {
        if !self.outdoor_planting { return; }
        self.fill(x, y, 1, 1, 1, h, RUST);
        self.disk(x, y, h, 2, 2, 28);
        self.disk(x, y, h + 2, 3, 2, 29);
        self.disk(x - 1, y, h + 4, 2, 1, 30);
        self.disk(x + 2, y, h + 1, 1, 2, 28);
    }
    fn cargo(&mut self, x: usize, y: usize, c: u8) {
        self.fill(x, y, 1, 4, 4, 3, c);
        self.fill(x + 1, y, 1, 1, 4, 3, RUST);
        self.fill(x + 1, y + 1, 3, 2, 2, 1, CREAM);
    }
    fn tower(&mut self, x: usize, y: usize, z: usize, h: usize) {
        self.fill(x - 1, y - 1, z, 3, 3, 3, STEEL);
        for i in 0..h {
            self.fill(x, y, z + i, 1, 1, 1, if i % 6 < 3 { RED } else { WHITE });
        }
        self.fill(x - 1, y - 1, z + h, 3, 3, 1, BEACON);
    }
    fn tank(&mut self, x: usize, y: usize, z: usize, a: usize, h: usize, c: u8) {
        self.disk(x, y, z, a, 2, STEEL);
        self.disk(x, y, z + 2, a - 1, h, c);
        self.disk(x, y, z + h / 2, a, 1, CREAM);
        self.disk(x, y, z + h, a, 1, IVORY);
        self.disk(x, y, z + h + 1, a - 1, 1, GREY);
        self.disk(x, y, z + h + 2, 1, 1, STEEL);
    }
    fn ac(&mut self, x: usize, y: usize, z: usize) {
        self.fill(x, y, z, 6, 5, 3, GREY);
        self.fill(x, y, z + 3, 6, 5, 1, IVORY);
        for j in 1..=3 {
            self.fill(
                x + 1,
                y + j,
                z + 3,
                4,
                1,
                1,
                if j == 2 { GREY } else { STEEL },
            );
        }
        self.fill(x + 1, y + 4, z + 1, 4, 1, 1, STEEL);
    }
    #[allow(clippy::too_many_arguments)]
    fn block(
        &mut self,
        r: &mut Random,
        x: usize,
        y: usize,
        z: usize,
        w: usize,
        d: usize,
        n: usize,
        c: u8,
    ) -> usize {
        let t = z + n * 7;
        self.fill(x, y, z, w, d, n * 7, c);
        self.fill(x, y, z, w, d, 2, STEEL);
        for j in (z..t).step_by(7) {
            self.fill(x, y, j + 5, w, d, 1, if c == IVORY { CREAM } else { c });
            for i in (2..w - 3).step_by(5) {
                self.fill(x + i, y + d - 1, j + 2, 4, 1, 3, INK);
                self.fill(
                    x + i,
                    y + d - 1,
                    j + 3,
                    3,
                    1,
                    2,
                    if r.next() < 0.35 { LIGHT } else { SEA },
                );
                self.fill(x + i, y + d, j + 5, 4, 1, 1, c);
            }
            for i in (2..d - 3).step_by(5) {
                self.fill(x + w - 1, y + i, j + 2, 1, 4, 3, INK);
                self.fill(
                    x + w - 1,
                    y + i,
                    j + 3,
                    1,
                    3,
                    2,
                    if r.next() < 0.29 { LIGHT } else { GLASS },
                );
            }
        }
        self.fill(x - 1, y - 1, t, w + 2, d + 2, 1, STEEL);
        self.fill(x - 1, y - 1, t + 1, w + 2, d + 2, 1, IVORY);
        self.fill(x + 1, y + 1, t + 1, w - 2, d - 2, 1, GREY);
        self.fill(
            x + 2,
            y + 2,
            t + 1,
            w - 4,
            d - 4,
            1,
            if c == IVORY { CREAM } else { c },
        );
        t + 2
    }
    fn garden(&mut self, x: usize, y: usize, z: usize, w: usize) {
        for i in 0..w {
            let rim = i % 6 == 0 || i == w - 1;
            for j in 0usize..9 {
                let h = 2 + ((16 - j.abs_diff(4).pow(2)) as f64).sqrt().round() as usize;
                self.fill(
                    x + i,
                    y + j - 4,
                    z,
                    1,
                    1,
                    h,
                    if rim {
                        IVORY
                    } else if j >= 7 {
                        LEAF
                    } else if j >= 5 {
                        LIME
                    } else {
                        SEA
                    },
                );
                self.fill(
                    x + i,
                    y + j - 4,
                    z + h - 1,
                    1,
                    1,
                    1,
                    if rim {
                        WHITE
                    } else if j == 6 {
                        MINT
                    } else {
                        SEA
                    },
                );
            }
        }
    }
    pub fn build(&mut self, k: i32, f: usize, sx: i32, sy: i32, mut r: Random) {
        // Explicit legacy catalog choices keep their authored shapes; ordinary
        // development uses the new age-dependent recipes.
        let legacy = match k {
            134 => Some(0), 135 => Some(1), 136 => Some(3), 193 => Some(5),
            _ => None,
        };
        let k = legacy.unwrap_or(k);
        if k == 18 || (k == 11 && sy == -2) {
            self.river(sx, sy, r);
            self.roundabout(sx, sy);
            return;
        }
        if (130..=133).contains(&k) {
            self.compact_complex(k - 104);
            return;
        }
        if (crate::urban_architecture::FIRST..=crate::urban_architecture::LAST).contains(&k) {
            crate::urban_architecture::build(self, k, r);
            self.roundabout(sx, sy);
            return;
        }
        if legacy.is_none() {
            if let Some(design) = crate::urban_architecture::default_design(k, f, &mut r) {
                crate::urban_architecture::build(self, design, r);
                self.roundabout(sx, sy);
                return;
            }
        }
        if k >= 30 {
            crate::architecture::build(self, k);
            return;
        }
        if k >= 26 {
            self.complex(k, sx, sy);
            return;
        }
        if k >= 14 {
            self.landmark(k, r);
            return;
        }
        if k >= 11 {
            self.civic(k, sx, sy, r);
            self.roundabout(sx, sy);
            return;
        }
        let accent = [RED, SEA, GOLD, BLUE][r.pick(4)];
        let wall = [IVORY, 31, 32, 33, 34, 35, 36][r.pick(7)];
        if k >= 0 {
            self.fill(3, 3, 1, 32, 32, 1, CURB);
            self.fill(4, 4, 1, 30, 30, 1, CREAM);
            self.fill(5, 5, 1, 28, 28, 1, GREY);
            if k == 0 || k == 1 {
                let t = self.block(
                    &mut r,
                    6,
                    6,
                    2,
                    25,
                    21,
                    if k == 1 { f.min(2) } else { f },
                    wall,
                );
                self.ac(9, 9, t);
                self.tank(24, 13, t, 4, 5, accent);
                self.tower(11, 21, t, 8);
                self.fill(14, 26, 2, 6, 1, 6, INK);
                self.fill(15, 26, 2, 4, 1, 5, GLASS);
                for i in 0..24 {
                    let c = if k == 1 {
                        if i % 6 < 3 {
                            RED
                        } else {
                            WHITE
                        }
                    } else {
                        accent
                    };
                    for j in 0..5 {
                        self.fill(6 + i, 27 + j, 8 - j / 2, 1, 1, 1, c);
                    }
                }
                if k == 1 {
                    self.fill(10, 24, t, 16, 2, 6, INK);
                    self.fill(11, 25, t + 1, 14, 1, 4, RED);
                    for i in (12..25).step_by(3) {
                        self.fill(i, 25, t + 2, 2, 1, 2, LIGHT);
                    }
                    for i in (7..=24).step_by(8) {
                        self.cargo(i, 31, if i == 7 { LIME } else { GOLD });
                    }
                } else {
                    self.fill(28, 27, 3, 2, 1, t - 2, accent);
                    if r.next() < 0.55 {
                        for i in 0..5 {
                            self.fill(
                                7,
                                7 + i * 2,
                                t + i,
                                23,
                                21 - i * 4,
                                1,
                                if wall == 33 { STEEL } else { 33 },
                            );
                        }
                        self.fill(7, 17, t + 5, 23, 1, 1, RUST);
                    } else {
                        for i in 0..3 {
                            self.fill(16, 10 + i * 4, t, 2, 3, 1, STEEL);
                        }
                    }
                }
            } else if k == 2 {
                self.block(&mut r, 5, 5, 2, 10, 26, 2, IVORY);
                for j in (9..33).step_by(10) {
                    self.garden(16, j, 2, 17);
                }
                self.tank(10, 12, 18, 3, 4, SEA);
            } else if k == 3 {
                let t = self.block(&mut r, 5, 7, 2, 15, 21, 2, CREAM);
                for i in 0..2 {
                    self.tank(
                        27,
                        12 + i * 13,
                        2,
                        5,
                        12 + i * 4,
                        if i != 0 { RED } else { IVORY },
                    );
                    let h = 12 + i * 7;
                    self.disk(10, 12 + i * 10, t, 3, h, RUST);
                    for j in (2..h).step_by(6) {
                        self.disk(10, 12 + i * 10, t + j, 3, 3, IVORY);
                    }
                    self.disk(10, 12 + i * 10, t + h, 3, 1, STEEL);
                }
                self.cargo(6, 31, GOLD);
                self.cargo(11, 31, RED);
            } else if k == 4 {
                self.disk(19, 19, 2, 15, 4, STEEL);
                self.disk(19, 19, 6, 15, 3, IVORY);
                self.disk(19, 19, 9, 14, 3, GLASS);
                self.disk(19, 19, 12, 15, 1, RED);
                for i in 0..14 {
                    let a = (196usize - i * i).isqrt();
                    self.disk(19, 19, 13 + i, a, 1, IVORY);
                    self.fill(17, 19, 13 + i, 4, a + 1, 1, STEEL);
                    self.fill(18, 19, 13 + i, 2, a + 1, 1, GLASS);
                }
                self.fill(15, 32, 2, 8, 3, 6, RED);
                self.fill(16, 34, 2, 6, 1, 5, INK);
            } else if k == 5 {
                let mut t = 2;
                for j in 0..f.min(4) {
                    t = self.block(&mut r, 5, 5, t, 27 - j * 5, 27 - j * 5, 1, wall);
                    if j < 3 {
                        self.garden(6, 27 - j * 5, t, 25 - j * 5);
                    }
                }
                self.ac(7, 7, t);
                self.tower(14, 8, t, 9);
            } else if k == 6 {
                for i in (5..30).step_by(15) {
                    for j in (5..30).step_by(10) {
                        self.fill(i + 5, j + 3, 2, 2, 2, 4, STEEL);
                        for a in 0..8 {
                            self.fill(
                                i,
                                j + a,
                                7 - a / 2,
                                13,
                                1,
                                1,
                                if a % 4 == 0 { BLUE } else { SOLAR },
                            );
                            for b in (0..13).step_by(4) {
                                self.fill(i + b, j + a, 7 - a / 2, 1, 1, 1, BLUE);
                            }
                        }
                    }
                }
            } else if k == 8 {
                self.disk(19, 19, 2, 15, 1, STEEL);
                self.disk(19, 19, 3, 12, 1, PAINT);
                self.disk(19, 19, 3, 11, 1, ROAD);
                self.disk(19, 19, 4, 5, 4, INK);
                self.disk(19, 19, 8, 6, 31, IVORY);
                for [a, b] in [[10, 19], [28, 19], [19, 10], [19, 28]] {
                    self.disk(a, b, 4, 3, 3, STEEL);
                    self.disk(a, b, 7, 3, 15, RED);
                    self.disk(a, b, 22, 3, 3, WHITE);
                    self.disk(a, b, 25, 2, 3, RED);
                    self.disk(a, b, 28, 1, 2, RED);
                }
                self.disk(19, 19, 29, 6, 3, RED);
                self.disk(19, 19, 35, 6, 3, GLASS);
                for i in 0..7 {
                    self.disk(
                        19,
                        19,
                        39 + i * 2,
                        6 - i,
                        2,
                        if i > 3 { RED } else { WHITE },
                    );
                }
                for i in 0..6 {
                    self.fill(6, 7, 2 + i * 7, 5, 5, 6, STEEL);
                    self.fill(5, 6, 8 + i * 7, 7, 7, 1, GOLD);
                }
                self.fill(8, 9, 34, 12, 2, 2, STEEL);
                self.tower(8, 9, 44, 8);
            } else if k == 9 {
                self.fill(3, 3, 1, 32, 32, 1, IVORY);
                self.disk(20, 20, 2, 13, 1, CURB);
                self.disk(20, 20, 2, 12, 1, MINT);
                self.disk(20, 20, 2, 11, 1, SEA);
                for _ in 0..11 {
                    let a = r.pick(18);
                    let b = r.pick(18);
                    self.fill(10 + a, 11 + b, 2, 2, 1, 1, MINT);
                }
                for i in (6..34).step_by(7) {
                    self.tree(i, 32, 5 + r.pick(6));
                    self.tree(32, i, 3 + r.pick(6));
                }
                self.disk(22, 22, 3, 5, 2, IVORY);
                self.disk(22, 22, 5, 4, 1, LEAF);
                self.tree(22, 22, 12);
            } else if k == 10 {
                for i in 0..2 {
                    let x = 5 + 14 * i;
                    self.fill(x, 5, 2, 13, 21, 9, wall);
                    self.fill(x + 2, 26, 2, 9, 1, 7, STEEL);
                    for j in 0..4 {
                        self.fill(x + 2, 26, 3 + j * 2, 9, 1, 1, GREY);
                    }
                    for j in 0..7 {
                        self.fill(
                            x + j,
                            5,
                            11,
                            13 - j * 2,
                            21,
                            1 + j / 2,
                            if i != 0 { RUST } else { STEEL },
                        );
                        for a in (0..21).step_by(5) {
                            self.fill(
                                x + j,
                                5 + a,
                                12 + j / 2,
                                13 - j * 2,
                                1,
                                1,
                                if i != 0 { ROCK } else { GREY },
                            );
                        }
                    }
                }
                for i in 0..4 {
                    self.cargo(4 + i * 6, 30, if i % 2 != 0 { RED } else { GOLD });
                }
            } else {
                self.block(&mut r, 6, 6, 2, 24, 24, 2, wall);
                for i in 0..4 {
                    self.disk(
                        18,
                        18,
                        18 + i * 8,
                        7 - i,
                        7,
                        if i % 2 != 0 { wall } else { accent },
                    );
                    self.disk(18, 18, 25 + i * 8, 8 - i, 1, STEEL);
                }
                self.disk(18, 18, 48, 10, 2, INK);
                self.disk(18, 18, 50, 11, 2, IVORY);
                self.disk(18, 18, 52, 10, 4, SEA);
                self.disk(18, 18, 56, 11, 2, IVORY);
                self.disk(18, 18, 58, 8, 1, RED);
                self.tower(18, 18, 59, 14);
            }
            if k != 1 {
                self.cargo(30, 31, accent);
            }
            if sx % 2 != 0 {
                for i in (7..=31).step_by(8) {
                    if r.next() < 0.54 {
                        self.tree(40, i, 3 + r.pick(6));
                    }
                }
            }
            if sy % 2 != 0 {
                for i in (8..=32).step_by(8) {
                    if r.next() < 0.54 {
                        self.tree(i, 41, 4 + r.pick(5));
                    }
                }
            }
        } else {
            let mut i = 0;
            while (i as f64) < 2.0 + r.next() * 7.0 {
                i += 1;
                let a = 2 + r.pick(5);
                let x = 8 + r.pick(20);
                let y = 8 + r.pick(20);
                self.disk(x, y, 1, a, 2, RUST);
                self.disk(x, y, 3, a - 1, a, ROCK);
                self.disk(x, y, 3 + a, a - 1, 1, CLAY);
            }
        }
    }
}

// City-scale landmarks share the existing street grid and plot picking mesh.
impl Grid {
    fn civic(&mut self, kind: i32, sx: i32, sy: i32, mut rng: Random) {
        let bridge = crate::roads::street(sx);
        let w = if bridge { 38 } else { 50 };
        let d = if crate::roads::street(sy) { 38 } else { 50 };
        self.fill(0, 0, 1, w, d, 3, 0);
        match kind {
            11 => {
                self.fill(0, 0, 0, w, 38, 1, STEEL);
                self.fill(0, 5, 0, w, 27, 1, GLASS);
                for _ in 0..42 {
                    let a = rng.pick(w - 6);
                    let b = 6 + rng.pick(24);
                    let c = if rng.pick(5) == 0 { MINT } else { SEA };
                    self.fill(a, b, 0, 2 + rng.pick(5), 1, 1, c);
                }
                for b in [0, 32] {
                    self.fill(0, b, 1, w, 5, 1, GREY);
                    self.fill(0, b + 2, 2, w, 1, 1, IVORY);
                    for a in (2..w - 1).step_by(10) {
                        self.fill(a, b + 2, 3, 2, 1, 1, LIGHT);
                    }
                }
                if bridge {
                    // Leave the existing 12-unit road deck level for cars.
                    for a in [38, 49] {
                        self.fill(a, 3, 1, 1, 31, 2, STEEL);
                        for b in [7, 27] {
                            self.fill(a, b, 2, 1, 2, 13, IVORY);
                            self.fill(a, b, 15, 1, 2, 1, BEACON);
                        }
                        for b in 4usize..32 {
                            let h = 5 + b.abs_diff(17).min(10);
                            self.fill(a, b, h, 1, 1, 1, LIGHT);
                            if b % 4 == 0 {
                                self.fill(a, b, 3, 1, 1, h - 3, STEEL);
                            }
                        }
                    }
                }
            }
            12 => {
                self.fill(0, 0, 0, w, d, 2, GREY);
                for a in (0..w - 5).step_by(6) {
                    for b in (0..d - 5).step_by(6) {
                        self.fill(a, b, 1, 5, 5, 1, if (a + b) % 12 == 0 { IVORY } else { 31 });
                    }
                }
                for b in [6, d - 8] {
                    for a in [8, w - 10] {
                        self.disk(a, b, 2, 4, 1, STEEL);
                        self.disk(a, b, 3, 3, 1, LEAF);
                        self.tree(a, b, 8);
                        self.fill(a - 3, b + 4, 2, 6, 1, 2, RUST);
                    }
                }
                if bridge {
                    self.disk(17, 20, 2, 9, 2, STEEL);
                    self.disk(17, 20, 4, 8, 1, SEA);
                    self.disk(17, 20, 5, 5, 1, MINT);
                    // A floating diamond above the reflecting pool.
                    for i in 0usize..15 {
                        let r = 7 - i.abs_diff(7);
                        for x in [17 - r, 17 + r] {
                            self.fill(x, 20, 7 + i, 2, 2, 1, if i % 3 == 0 { LIGHT } else { GOLD });
                        }
                    }
                } else {
                    for i in [11, 15, 19] {
                        self.fill(i, 16, 2, 2, 2, 23 - i, BLUE);
                    }
                }
            }
            _ => {
                let tiers = 3 + rng.pick(2);
                self.fill(2, 2, 1, 34, 34, 2, STEEL);
                for j in 0..tiers {
                    let a = 3 + j * 3;
                    let span = 38 - 2 * a;
                    let base = 3 + 16 * j;
                    self.fill(a, a, base, span, span, 16, INK);
                    for h in (base + 1..base + 16).step_by(4) {
                        for b in (a + 1..a + span - 2).step_by(3) {
                            let c = if rng.pick(4) == 0 {
                                LIGHT
                            } else if j % 2 == 0 {
                                SEA
                            } else {
                                GLASS
                            };
                            self.fill(b, a + span - 1, h, 2, 1, 2, c);
                            self.fill(a + span - 1, b, h, 1, 2, 2, c);
                        }
                    }
                    self.fill(a, a, base + 14, span, span, 1, IVORY);
                    self.fill(a, a, base + 15, span, span, 1, BLUE);
                    self.fill(
                        a + span - 2,
                        a + span - 2,
                        base,
                        2,
                        2,
                        16,
                        if j % 2 == 0 { MINT } else { LIGHT },
                    );
                }
                let top = 3 + 16 * tiers;
                self.disk(19, 19, top, 6, 3, STEEL);
                self.disk(19, 19, top + 3, 4, 3, SEA);
                self.tower(19, 19, top + 6, 9);
            }
        }
    }
}

impl Grid {
    // A floor band spans four voxels. Recess the glazing behind structural fins.
    fn curtain_wall(&mut self, origin: [usize; 3], extent: [usize; 3], tint: u8, rng: &mut Random) {
        let [x, y, z] = origin;
        let [w, d, h] = extent;
        self.fill(x, y, z, w, d, h, INK);
        for floor in (z + 1..z + h - 1).step_by(4) {
            for i in (1..w - 2).step_by(3) {
                let c = if rng.pick(7) == 0 { LIGHT } else { tint };
                self.fill(x + i, y + d - 1, floor, 2, 1, 2, c);
            }
            for i in (1..d - 2).step_by(3) {
                let c = if rng.pick(7) == 0 { LIGHT } else { tint };
                self.fill(x + w - 1, y + i, floor, 1, 2, 2, c);
            }
        }
        self.fill(x, y, z + h - 1, w, d, 1, STEEL);
    }

    fn landmark(&mut self, kind: i32, mut r: Random) {
        // Allocate tall grids only for landmark plots, including one empty layer for meshing.
        self.cells
            .resize(self.side * self.side * (168 / self.step + 1), 0);
        self.fill(2, 2, 1, 34, 34, 4, STEEL);
        self.curtain_wall([3, 3, 5], [32, 32, 8], SEA, &mut r);
        self.fill(2, 2, 13, 34, 34, 1, IVORY);
        self.fill(13, 35, 2, 12, 1, 8, GLASS);
        self.fill(12, 35, 10, 14, 2, 1, LIGHT);
        match kind {
            22 => {
                // Layered flared eaves wrapping a narrow lantern core.
                let levels = 5 + r.pick(3);
                for i in 0..levels {
                    let h = 14 + i * 17;
                    let a = 6 + i;
                    self.curtain_wall([a, a, h], [38 - 2 * a, 38 - 2 * a, 14], SEA, &mut r);
                    for j in 0..4 {
                        let b = a + j - 4;
                        self.fill(
                            b,
                            b,
                            h + 13 + j,
                            38 - 2 * b,
                            38 - 2 * b,
                            1,
                            if j == 0 { GOLD } else { BLUE },
                        );
                    }
                    for x in [a - 4, 41 - a] {
                        for y in [a - 4, 41 - a] {
                            self.fill(x, y, h + 13, 1, 1, 4, LIGHT);
                        }
                    }
                }
                let roof = 14 + levels * 17;
                self.disk(19, 19, roof, 6, 4, RED);
                self.tower(19, 19, roof + 4, 17);
            }
            23 => {
                // Perimeter exoskeleton with two counter-wound illuminated ribs.
                let h = 96 + 8 * r.pick(5);
                self.curtain_wall([6, 6, 14], [26, 26, h], GLASS, &mut r);
                for k in 0..h {
                    for p in [k % 52, 51 - k % 52] {
                        let a = 5 + p.min(51 - p);
                        self.fill(a, 32, 14 + k, 3, 2, 1, IVORY);
                        self.fill(32, a, 14 + k, 2, 3, 1, MINT);
                    }
                }
                self.fill(4, 4, 14 + h, 30, 30, 3, STEEL);
                self.fill(4, 4, 17 + h, 30, 30, 1, MINT);
                for i in 0..7 {
                    self.disk(19, 19, 18 + h + i, 11 - i, 1, SEA);
                }
            }
            24 => {
                // A sloping solar roof terminating in a vertical blade.
                for i in 0..10 {
                    let h = 14 + i * 12;
                    let w = 30 - 3 * i;
                    self.curtain_wall([4, 5, h], [w, 28, 12], SEA, &mut r);
                    self.fill(w + 1, 5, h + 11, 3, 28, 1, SOLAR);
                    self.fill(w + 3, 33, h, 1, 1, 12, GOLD);
                    self.fill(w + 4, 5, h, 1, 28, 1, LIGHT);
                }
                self.fill(3, 4, 14, 2, 31, 126, IVORY);
                self.tower(5, 16, 140, 10);
            }
            25 => {
                // Plug-in pods around a shared service shaft.
                let floors = 7 + r.pick(4);
                self.fill(8, 8, 14, 21, 21, floors * 12 + 6, STEEL);
                for j in 0..floors {
                    let h = 14 + j * 12;
                    for i in 0..3 {
                        let a = 4 + i * 10;
                        let d = 4 + r.pick(5);
                        let c = [IVORY, RED, GOLD, BLUE][r.pick(4)];
                        self.fill(a, 28, h, 9, d, 10, c);
                        self.fill(a + 1, 27 + d, h + 2, 7, 1, 6, INK);
                        self.fill(a + 2, 27 + d, h + 3, 5, 1, 3, SEA);
                        self.fill(28, a, h, d, 9, 10, c);
                        self.fill(27 + d, a + 1, h + 2, 1, 7, 6, INK);
                        self.fill(27 + d, a + 2, h + 3, 1, 5, 3, LIGHT);
                    }
                }
                self.tower(18, 18, 20 + floors * 12, 10);
            }
            19 => {
                // Alternating residential blocks with planted setback terraces.
                let tiers = 4 + r.pick(3);
                for i in 0..tiers {
                    let h = 14 + i * 20;
                    let a = if i % 2 == 0 { 3 } else { 9 };
                    self.curtain_wall(
                        [a, 4, h],
                        [26, 29, 18],
                        if i % 2 == 0 { SEA } else { GLASS },
                        &mut r,
                    );
                    self.fill(a, 33, h, 3, 1, 18, IVORY);
                    self.fill(a + 23, 33, h, 2, 1, 18, GOLD);
                    self.fill(2, 3, h + 18, 34, 32, 1, IVORY);
                    self.fill(3, 4, h + 19, 32, 30, 1, LEAF);
                    self.fill(2, 35, h + 18, 34, 1, 1, MINT);
                    for y in [8, 18, 28] {
                        let x = if a == 3 { 5 } else { 32 };
                        self.fill(x, y, h + 20, 1, 1, 4, RUST);
                        self.disk(x, y, h + 23, 2, 3, LIME);
                    }
                }
                self.fill(10, 9, 14 + tiers * 20, 18, 14, 4, STEEL);
            }
            20 => {
                // Round exchange with two cantilevered observation rings.
                let top = 114 + r.pick(4) * 8;
                for h in (14..top).step_by(4) {
                    let radius = if h < 38 || h > top - 18 { 13 } else { 10 };
                    self.disk(19, 19, h, radius, 1, INK);
                    self.disk(
                        19,
                        19,
                        h + 1,
                        radius,
                        3,
                        if h % 12 == 2 { SEA } else { GLASS },
                    );
                }
                for (x, y) in [(18, 29), (29, 18), (25, 26), (26, 25), (11, 25), (25, 11)] {
                    self.fill(x, y, 14, 2, 2, top - 14, STEEL);
                }
                for h in [38, top - 20, top] {
                    self.disk(19, 19, h, 16, 5, STEEL);
                    self.disk(19, 19, h + 1, 17, 1, MINT);
                    self.disk(19, 19, h + 3, 17, 1, LIGHT);
                }
                self.disk(19, 19, top + 5, 10, 4, INK);
                self.disk(19, 19, top + 9, 8, 2, GOLD);
                self.tower(19, 19, top + 11, 12);
            }
            21 => {
                // Paired blades with a diagonal crown and glass sky lobbies.
                let top = 126 + r.pick(3) * 8;
                for (a, b, h) in [(3, 4, top), (21, 9, top - 24)] {
                    self.curtain_wall([a, b, 14], [13, 24, h - 14], GLASS, &mut r);
                    for i in 0..13 {
                        self.fill(a + i, b, h, 1, 24, 14 - i, STEEL);
                        self.fill(a + i, b, h + 13 - i, 1, 24, 1, LIGHT);
                    }
                    for x in [a, a + 11] {
                        self.fill(x, b + 24, 14, 2, 1, h - 14, RED);
                        self.fill(x, b + 25, 14, 1, 1, h - 14, LIGHT);
                    }
                }
                for h in [42, 90] {
                    self.curtain_wall([2, 8, h], [33, 22, 8], SEA, &mut r);
                    self.fill(2, 8, h + 7, 33, 22, 1, MINT);
                }
                self.tower(5, 15, top + 12, 10);
            }
            14 => {
                // A stepped needle with a recessed, illuminated spine.
                for i in 0..6 {
                    let b = 14 + 20 * i;
                    let a = 3 + i * 2;
                    let span = 38 - 2 * a;
                    self.curtain_wall(
                        [a, a, b],
                        [span, span, 20],
                        if i % 2 == 1 { GLASS } else { SEA },
                        &mut r,
                    );
                    for off in [a, a + span - 2] {
                        self.fill(off, a + span, b, 2, 1, 20, IVORY);
                        self.fill(a + span, off, b, 1, 2, 20, IVORY);
                    }
                    self.fill(18, a + span, b, 2, 1, 20, LIGHT);
                    self.fill(a + span, 18, b, 1, 2, 20, MINT);
                    self.fill(a, a, b + 18, span, span, 1, GOLD);
                }
                self.disk(19, 19, 134, 5, 6, IVORY);
                self.disk(19, 19, 140, 3, 6, SEA);
                self.tower(19, 19, 146, 17);
            }
            15 => {
                // Three offset towers supporting a cantilevered botanical deck.
                for (x, y) in [(3, 16), (14, 9), (25, 3)] {
                    self.curtain_wall([x, y, 14], [9, 17, 68], SEA, &mut r);
                    for a in [x, x + 8] {
                        self.fill(a, y + 17, 14, 1, 1, 68, IVORY);
                    }
                    for b in [30, 54, 78] {
                        self.fill(x, y, b, 9, 17, 1, LIGHT);
                    }
                }
                for i in 0..35 {
                    let a = 15 - i / 3;
                    self.fill(i + 1, a, 82, 1, 20, 5, STEEL);
                    self.fill(i + 1, a, 85, 1, 20, 1, LIGHT);
                    self.fill(i + 1, a, 87, 1, 20, 1, IVORY);
                    self.fill(i + 1, a + 1, 88, 1, 17, 1, LEAF);
                    self.fill(i + 1, a + 12, 89, 1, 5, 1, MINT);
                }
                for i in [6, 14, 23, 30] {
                    let y = 20 - i / 3;
                    self.fill(i, y, 89, 1, 1, 4, RUST);
                    self.disk(i, y, 93, 3, 2, LEAF);
                    self.disk(i, y, 95, 2, 2, LIME);
                }
            }
            16 => {
                // Open atrium, transverse sky lobbies and exposed outriggers.
                for a in [3, 24] {
                    self.curtain_wall([a, 4, 14], [11, 28, 80], GLASS, &mut r);
                    for b in [24, 48, 72] {
                        self.fill(a, 3, b, 11, 31, 4, STEEL);
                        self.fill(a, 33, b + 1, 11, 1, 2, GOLD);
                    }
                    self.fill(a, 32, 14, 2, 1, 80, RED);
                }
                for b in [40, 84] {
                    self.curtain_wall([2, 3, b], [34, 31, 12], SEA, &mut r);
                    self.fill(2, 3, b + 11, 34, 31, 1, GOLD);
                }
                self.fill(3, 4, 96, 12, 26, 7, STEEL);
                self.tower(8, 12, 103, 10);
                self.tower(11, 19, 103, 6);
            }
            _ => {
                self.curtain_wall([4, 4, 14], [30, 30, 104], GLASS, &mut r);
                for a in [3, 33] {
                    self.fill(a, 34, 14, 2, 1, 105, STEEL);
                    self.fill(34, a, 14, 1, 2, 105, STEEL);
                }
                for h in [15, 112, 117] {
                    self.fill(3, 3, h, 32, 32, 1, LIGHT);
                }
                self.disk(19, 19, 118, 14, 3, STEEL);
                self.disk(19, 19, 121, 12, 1, MINT);
                self.disk(19, 19, 122, 10, 1, INK);
                self.disk(19, 19, 123, 6, 3, GLASS);
                self.tower(19, 19, 126, 9);
            }
        }
    }
}

// Signed distance to two winding channels. World coordinates keep banks
// continuous across mesh jobs, including the two confluences.
fn river_bank(x: f32, z: f32) -> f32 {
    let main = -81.0 + 7.0 * (x * 0.038).sin() + 2.5 * (x * 0.087).cos();
    let trunk = (z - main).abs() - (9.3 + 1.8 * (x * 0.059).cos());
    let left = -81.0 + 7.0 * ((z + 81.0) * 0.061).sin();
    let right = 119.0 - 7.0 * ((z + 81.0) * 0.061).sin();
    let north = -181.0 + 7.0 * ((x + 81.0) * std::f32::consts::PI / 50.0).sin();
    let end = (x - 19.0).abs() - 100.0;
    let vertical = (x - left).abs().min((x - right).abs());
    let side = vertical.hypot((-181.0 - z).max(0.0));
    let cross = (z - north).hypot(end.max(0.0));
    // Round the inside banks at confluences as well as the outside elbows.
    let blend = |a: f32, b: f32| a.min(b) - (9.0 - (a - b).abs()).max(0.0).powi(2) / 36.0;
    blend(trunk, blend(cross, side.max(z - main)) - 7.2)
}
impl Grid {
    fn river(&mut self, sx: i32, sy: i32, mut rng: Random) {
        let vx = crate::roads::street(sx);
        let vz = crate::roads::street(sy);
        let w = if vx { 38 } else { 50 };
        let d = if vz { 38 } else { 50 };
        let bank_at = |a: usize, b: usize| {
            if sy == -2 || (sy == -4 && sx.abs() <= 2) || (sy == -3 && sx.abs() == 2) {
                river_bank((sx * 50 + a as i32) as f32, (sy * 50 + b as i32) as f32)
            } else {
                (a as f32 - 19.0 - 7.0 * ((sy * 50 + b as i32) as f32 * 0.06).sin()).abs() - 7.2
            }
        };
        self.fill(0, 0, 1, w, d, 3, 0);
        for a in (0..w).step_by(self.step) {
            for b in (0..d).step_by(self.step) {
                let bank = bank_at(a, b);
                let c = if bank < -4.0 {
                    GLASS
                } else if bank < 0.0 {
                    SEA
                } else if bank < 1.5 {
                    MINT
                } else if bank < 3.5 {
                    STEEL
                } else {
                    GREY
                };
                self.fill(a, b, 0, self.step, self.step, 1, c);
                if bank >= 1.5 {
                    self.fill(
                        a,
                        b,
                        1,
                        self.step,
                        self.step,
                        1,
                        if bank < 3.5 { IVORY } else { GREY },
                    );
                    if bank < 2.5 && (a + b) % 11 == 0 {
                        self.fill(a, b, 2, 1, 1, 1, LIGHT);
                    }
                }
            }
        }
        for _ in 0..65 {
            let a = 3 + rng.pick(w - 8);
            let b = 3 + rng.pick(d - 8);
            let bank = bank_at(a, b);
            if bank < -4.0 {
                self.fill(
                    a,
                    b,
                    0,
                    1 + rng.pick(4),
                    1,
                    1,
                    if rng.pick(5) == 0 { MINT } else { SEA },
                );
            } else if bank > 6.0 && a < 31 && b < 31 && rng.pick(7) == 0 {
                self.disk(a, b, 2, 2, 1, LEAF);
                self.tree(a, b, 5 + rng.pick(4));
            }
        }
        if vx && (sy == -2 || sy == -4 && sx < 2) {
            for a in [38, 49] {
                self.fill(a, 2, 1, 1, 33, 2, STEEL);
                for b in [5, 31] {
                    self.fill(a, b, 2, 1, 2, 13, IVORY);
                    self.fill(a, b, 15, 1, 2, 1, BEACON);
                }
                for b in 3usize..35 {
                    let h = 4 + (b.abs_diff(18) * 11 / 13).min(11);
                    self.fill(a, b, h, 1, 1, 1, LIGHT);
                    if b % 4 == 0 {
                        self.fill(a, b, 3, 1, 1, h - 3, STEEL);
                    }
                }
            }
        }
        if vz && sy == -4 && sx.abs() == 2 {
            for b in [38, 49] {
                self.fill(2, b, 1, 33, 1, 2, STEEL);
                for a in (3..35).step_by(5) {
                    self.fill(a, b, 3, 2, 1, 1, LIGHT);
                }
            }
        }
    }
}

#[cfg(test)]
mod water_tests {
    use super::river_bank;
    #[test]
    fn both_channels_rejoin_around_a_dry_island() {
        // Sample the continuous channel under the road decks at voxel resolution.
        let mut seen = std::collections::HashSet::new();
        let mut stack = vec![(-81, -81)];
        while let Some((x, z)) = stack.pop() {
            if !(-110..=150).contains(&x)
                || !(-205..=-55).contains(&z)
                || river_bank(x as f32, z as f32) >= 0.0
                || !seen.insert((x, z))
            {
                continue;
            }
            stack.extend([(x - 1, z), (x + 1, z), (x, z - 1), (x, z + 1)]);
        }
        for p in [
            (-81, -130),
            (-81, -181),
            (19, -181),
            (119, -181),
            (119, -130),
            (119, -81),
        ] {
            assert!(seen.contains(&p), "missing water connection at {p:?}");
        }
        assert!(!seen.contains(&(19, -130)));
        for x in -105..=145 {
            assert!((-99..-62).any(|z| seen.contains(&(x, z))));
        }
    }
}
