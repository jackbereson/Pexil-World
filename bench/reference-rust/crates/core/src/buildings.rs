use crate::{voxel::*, world::Random};
impl Grid {
    fn tree(&mut self, x: usize, y: usize, h: usize) {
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
