// Preserve the v1 generator's unsigned, wrapping JavaScript arithmetic.
pub struct Random(pub u32);
impl Random {
    pub fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_mul(1664525).wrapping_add(1013904223);
        f64::from(self.0) / 4294967296.0
    }
    pub fn pick(&mut self, limit: usize) -> usize {
        (self.next() * limit as f64) as usize
    }
}
#[no_mangle]
pub extern "C" fn seed_for(id: u32, seed: u32) -> u32 {
    (seed ^ id.wrapping_add(1).wrapping_mul(0x9e3779b9)).wrapping_mul(131)
}

// Low byte stores kind + 1 (zero is vacant), high byte stores floor count.
#[no_mangle]
pub extern "C" fn make_lot(id: u32, size: u32, seed: u32, density: i32, limit: u32) -> u32 {
    assert!((2..=128).contains(&size) && id < size * size);
    let x = (id % size) as i32 - (size / 2) as i32 + 1;
    let y = (id / size) as i32 - (size / 2) as i32 + 1;
    let d = (2 * x - 1).pow(2) + (2 * y - 1).pow(2);
    let mut r = Random(seed_for(id, seed));
    let mut kind = if r.next() * 100.0 > f64::from(density) - if d > 64 { 34.0 } else { 0.0 } {
        -1
    } else {
        [0, 0, 0, 1, 1, 2, 2, 3, 4, 5, 5, 6, 7][r.pick(13)]
    };
    if d < 4 {
        kind = [7, 2, 1, 9][(x + 2 * y) as usize]
    }
    if x == -1 && y == 2 {
        kind = 8
    }
    if d > 4 {
        kind = match kind {
            2 if r.next() < 0.48 => 10,
            5 if r.next() < 0.3 => 9,
            7 => 3,
            4 if r.next() < 0.65 => 0,
            other => other,
        }
    }
    (kind + 1) as u32 | ((1 + r.pick(limit as usize) as u32) << 8)
}
