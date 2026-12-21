// Build in block coordinates, clipping each primitive to the current mesh job.
// The two halves share the same facade rhythm, even at reduced detail.
use crate::voxel::*;

struct Block<'a> {
    grid: &'a mut Grid,
    x: usize,
    y: usize,
    compact: Option<[usize; 2]>,
}
impl Block<'_> {
    fn slab(&mut self, [x, y, z]: [usize; 3], [w, d, h]: [usize; 3], c: u8) {
        if let Some([width, depth]) = self.compact {
            let a = 2 + x * 34 / width;
            let b = 2 + y * 34 / depth;
            let u = 2 + (x + w).min(width) * 34 / width;
            let v = 2 + (y + d).min(depth) * 34 / depth;
            if a < 36 && b < 36 {
                let scale = width.max(depth);
                let start = z * 34 / scale;
                let end = (z + h) * 34 / scale;
                self.grid.fill(
                    a,
                    b,
                    start.max(1),
                    u.saturating_sub(a).max(1),
                    v.saturating_sub(b).max(1),
                    end.saturating_sub(start).max(1),
                    c,
                );
            }
            return;
        }
        let (a, b) = (x.max(self.x), y.max(self.y));
        let (u, v) = ((x + w).min(self.x + 50), (y + d).min(self.y + 50));
        if a < u && b < v {
            self.grid
                .fill(a - self.x, b - self.y, z, u - a, v - b, h, c);
        }
    }
    fn hall(&mut self, [x, y, z]: [usize; 3], [w, d, h]: [usize; 3], tint: u8) {
        self.slab([x, y, z], [w, d, h], INK);
        for k in (z + 2..z + h - 1).step_by(5) {
            for a in (x + 2..x + w - 3).step_by(4) {
                self.slab(
                    [a, y + d - 1, k],
                    [3, 1, 2],
                    if (a * 3 + k) % 11 < 2 { LIGHT } else { tint },
                );
            }
            for b in (y + 2..y + d - 3).step_by(4) {
                self.slab(
                    [x + w - 1, b, k],
                    [1, 3, 2],
                    if (b + k * 2) % 17 < 3 { LIGHT } else { tint },
                );
            }
        }
        self.slab([x, y, z + h - 1], [w, d, 1], STEEL);
    }
    fn bastion(&mut self) {
        // A deep central canyon, stepped industrial wings and a suspended crown.
        self.hall([5, 5, 3], [80, 78, 20], GLASS);
        self.slab([4, 4, 22], [82, 80, 2], RED);
        self.hall([18, 9, 24], [54, 40, 115], SEA);
        for (x, y, h) in [(6, 22, 112), (58, 31, 88)] {
            self.hall([x, y, 24], [26, 80 - y, h], GLASS);
            for k in (35..24 + h).step_by(22) {
                self.slab([x - 2, y - 1, k], [30, 83 - y, 4], STEEL);
                self.slab([x - 2, 82, k + 1], [30, 1, 1], GOLD);
            }
            for a in [x + 1, x + 22] {
                self.slab([a, 80, 24], [3, 4, h], INK);
                self.slab([a, 84, 24], [2, 1, h], RED);
            }
            self.slab([x + 4, y + 4, 24 + h], [18, 21, 5], STEEL);
        }
        for k in [52, 97] {
            self.hall([24, 49, k], [44, 23, 11], SEA);
            self.slab([24, 72, k + 8], [44, 1, 2], LIGHT);
        }
        self.hall([10, 12, 139], [70, 44, 15], GLASS);
        self.slab([9, 11, 154], [72, 46, 2], RED);
        for i in 0..6 {
            self.slab([16 + i * 9, 20, 156], [6, 23, 3], STEEL);
        }
        self.slab([34, 83, 4], [20, 2, 14], INK);
        self.slab([33, 84, 18], [22, 2, 2], LIGHT);
    }
    fn arch(&mut self) {
        for x in [4, 62] {
            self.hall([x, 4, 3], [22, 29, 116], SEA);
            for a in [x, x + 19] {
                self.slab([a, 33, 3], [3, 2, 116], IVORY);
                self.slab([a, 35, 5], [1, 1, 110], MINT);
            }
        }
        // Stepped arch underside and suspended pedestrian deck.
        for i in 0..9 {
            for x in [26 + i * 2, 60 - i * 2] {
                self.slab([x, 7, 49 + i * 5], [2, 23, 51 - i * 5], STEEL);
                self.slab([x, 30, 49 + i * 5], [2, 2, 3], LIGHT);
            }
        }
        self.hall([2, 3, 98], [84, 31, 19], GLASS);
        self.slab([2, 34, 115], [84, 1, 2], MINT);
        self.hall([18, 13, 39], [52, 18, 7], GLASS);
        for x in (29..60).step_by(6) {
            self.slab([x, 16, 46], [1, 1, 53], GOLD);
        }
        for i in 0..4 {
            self.slab(
                [5 + 4 * i, 5, 119 + 3 * i],
                [78 - 8 * i, 26, 3],
                if i % 2 == 0 { STEEL } else { SEA },
            );
        }
    }
    fn skyport(&mut self) {
        self.hall([4, 6, 3], [30, 78, 19], SEA);
        for y in [9, 58] {
            self.hall([8, y, 22], [21, 20, 49], GLASS);
            for k in [33, 56] {
                self.slab([6, y - 2, k], [25, 24, 3], GOLD);
            }
        }
        self.slab([2, 2, 71], [34, 84, 6], STEEL);
        self.slab([2, 2, 75], [34, 84, 1], LIGHT);
        self.slab([4, 4, 77], [30, 80, 1], INK);
        for x in [5, 32] {
            for y in (6..84).step_by(5) {
                self.slab([x, y, 78], [1, 2, 1], MINT);
            }
        }
        for y in [28, 62] {
            for x in [12, 24] {
                self.slab([x, y - 7, 78], [2, 14, 1], IVORY);
            }
            self.slab([14, y - 1, 78], [10, 2, 1], IVORY);
        }
        self.hall([8, 5, 78], [21, 12, 25], SEA);
        self.slab([6, 3, 103], [25, 16, 3], IVORY);
        self.slab([17, 9, 106], [2, 2, 12], STEEL);
        self.slab([17, 9, 118], [2, 2, 2], BEACON);
    }
    fn arena(&mut self) {
        // Open bowl, luminous track, raked seating and scalloped roof.
        let side = if self.compact.is_some() { 90 } else { 50 };
        for x in self.x..self.x + side {
            for y in self.y..self.y + side {
                let dx = x.abs_diff(44);
                let dy = y.abs_diff(44);
                let r = (dx * dx + dy * dy * 4 / 3).isqrt();
                if r > 41 {
                    continue;
                }
                let paint = dx == 0 || dx == 16 || dy == 10 || r == 6;
                let (height, color) = match r {
                    0..=18 => (3, if paint { IVORY } else { LEAF }),
                    19..=21 => (3, if r == 20 { MINT } else { INK }),
                    _ => (5 + (r - 22) / 2 * 2, if r % 4 < 2 { BLUE } else { SEA }),
                };
                self.slab([x, y, 2], [1, 1, height], INK);
                self.slab([x, y, 2 + height], [1, 1, 1], color);
                if r >= 34 {
                    let h = 29 + dx / 4;
                    if r >= 40 || (x + y) % 7 == 0 {
                        self.slab([x, y, 4], [1, 1, h - 4], STEEL);
                    }
                    self.slab([x, y, h], [1, 1, 3], if r == 34 { LIGHT } else { IVORY });
                    if r == 41 {
                        for k in [10, 20, h - 2] {
                            self.slab([x, y, k], [1, 1, 2], MINT);
                        }
                    }
                }
            }
        }
    }
}
impl Grid {
    pub fn compact_complex(&mut self, kind: i32) {
        self.cells
            .resize(self.side * self.side * (168 / self.step + 1), 0);
        let mut b = Block {
            grid: self,
            x: 0,
            y: 0,
            compact: Some([
                if kind == 28 { 38 } else { 90 },
                if kind == 27 { 38 } else { 90 },
            ]),
        };
        b.slab(
            [2, 2, 1],
            [
                if kind == 28 { 34 } else { 84 },
                if kind == 27 { 34 } else { 84 },
                2,
            ],
            STEEL,
        );
        match kind {
            26 => b.bastion(),
            27 => b.arch(),
            28 => b.skyport(),
            29 => b.arena(),
            _ => unreachable!(),
        }
    }
    pub fn complex(&mut self, kind: i32, sx: i32, sy: i32) {
        self.cells
            .resize(self.side * self.side * (168 / self.step + 1), 0);
        let mut b = Block {
            grid: self,
            x: if kind != 28 && sx % 2 == 0 { 50 } else { 0 },
            y: if kind != 27 && sy % 2 == 0 { 50 } else { 0 },
            compact: None,
        };
        let w = if kind == 28 { 34 } else { 84 };
        let d = if kind == 27 { 34 } else { 84 };
        b.slab([2, 2, 1], [w, d, 2], STEEL);
        match kind {
            26 => b.bastion(),
            27 => b.arch(),
            28 => b.skyport(),
            29 => b.arena(),
            _ => unreachable!(),
        }
    }
}
