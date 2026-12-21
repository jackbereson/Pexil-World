use crate::voxel::{
    Grid, ASPHALT, BEACON, CURB, DUST, GLASS, LEAF, LIGHT, LIME, MINT, NATIVE_GROUND, NATIVE_LIGHT,
    NATIVE_SHADE, NATIVE_STONE, PAINT, PAVING, PAVING_JOINT, ROAD, SEA,
};

/// Fracture records use renderer coordinates: center xyz, extent xyz, linear RGB,
/// and local yaw. Each is an actual removed voxel group, approximated by a box.
pub const FRACTURE_STRIDE: usize = 10;
const MAX_FRAGMENTS: usize = 32;

fn structural(material: u8) -> bool {
    material != 0
        && !matches!(
            material,
            ROAD | ASPHALT
                | PAINT
                | CURB
                | LEAF
                | LIME
                | MINT
                | SEA
                | DUST
                | NATIVE_GROUND
                | NATIVE_LIGHT
                | NATIVE_SHADE
                | NATIVE_STONE
                | PAVING
                | PAVING_JOINT
        )
}

impl Grid {
    /// Cut a stepped blast-facing wedge from the actual building voxels, leaving
    /// ground, streets and the lower structural stump intact. Only buildable
    /// parcel interiors can be fractured. The same grouping is used at both LODs.
    pub fn fracture_blast(&mut self, stage: u32, seed: u32, palette: &[[f64; 3]]) -> Vec<f32> {
        if stage == 0 || self.height < 3 {
            return Vec::new();
        }
        let step = self.step;
        let side = self.side;
        let layer = side * side;
        let low = 4usize.div_ceil(step);
        let upper = 38usize.div_ceil(step).min(side);
        let mut min_x = upper;
        let mut min_z = upper;
        let mut max_x = low;
        let mut max_z = low;
        let mut layers = vec![0usize; self.height];
        for (y, count) in layers.iter_mut().enumerate().skip(low) {
            for z in low..upper {
                for x in low..upper {
                    if structural(self.cells[y * layer + z * side + x]) {
                        *count += 1;
                        min_x = min_x.min(x);
                        max_x = max_x.max(x + 1);
                        min_z = min_z.min(z);
                        max_z = max_z.max(z + 1);
                    }
                }
            }
        }
        let peak = layers.iter().copied().max().unwrap_or(0);
        if peak == 0 || max_x <= min_x || max_z <= min_z {
            return Vec::new();
        }
        // A tall chimney or antenna is not the building's main roof. Determine
        // the uppermost substantial layer before choosing the collapse depth.
        let bulk_height = layers
            .iter()
            .rposition(|&count| count >= (peak / 6).max(1))
            .unwrap_or(low)
            + 1;
        let height = bulk_height.saturating_sub(low).max(1) as f32;
        let block = 4 / step;
        let mut removed = Vec::new();
        for y in (low..self.height).step_by(block) {
            for z in (low..upper).step_by(block) {
                for x in (low..upper).step_by(block) {
                    let along = (x as f32 + block as f32 * 0.5 - min_x as f32)
                        / (max_x - min_x) as f32
                        + (z as f32 + block as f32 * 0.5 - min_z as f32) / (max_z - min_z) as f32;
                    let vertical = (y as f32 + block as f32 * 0.5 - low as f32) / height;
                    let hash = seed
                        ^ ((x * step) as u32).wrapping_mul(0x9e3779b9)
                        ^ ((z * step) as u32).wrapping_mul(0x85ebca6b)
                        ^ ((y * step) as u32).wrapping_mul(0x27d4eb2d);
                    let jagged = (hash.rotate_left(13) % 7) as f32 * 0.035;
                    let failed = match stage {
                        1 => vertical > 0.66 + jagged && along > 1.3 + jagged,
                        2 => {
                            (vertical > 0.43 + jagged && along > 1.13 + jagged)
                                || (vertical > 0.87 && along > 0.9)
                        }
                        _ => {
                            (vertical > 0.29 + jagged && along > 0.87 + jagged)
                                || vertical > 0.79 + jagged
                        }
                    };
                    if !failed {
                        continue;
                    }
                    let mut histogram = [0usize; 43];
                    let mut lo = [side, self.height, side];
                    let mut hi = [0; 3];
                    let mut volume = 0usize;
                    for yy in y..(y + block).min(self.height) {
                        for zz in z..(z + block).min(upper) {
                            for xx in x..(x + block).min(upper) {
                                let index = yy * layer + zz * side + xx;
                                let material = self.cells[index];
                                if !structural(material) {
                                    continue;
                                }
                                self.cells[index] = 0;
                                let sample =
                                    if material == GLASS || material == LIGHT || material == BEACON
                                    {
                                        crate::voxel::STEEL
                                    } else {
                                        material
                                    };
                                histogram[sample as usize] += 1;
                                for (axis, coordinate) in [xx, yy, zz].into_iter().enumerate() {
                                    lo[axis] = lo[axis].min(coordinate);
                                    hi[axis] = hi[axis].max(coordinate + 1);
                                }
                                volume += 1;
                            }
                        }
                    }
                    if volume == 0 {
                        continue;
                    }
                    let material = histogram
                        .iter()
                        .enumerate()
                        .max_by_key(|(_, count)| *count)
                        .map(|(i, _)| i)
                        .unwrap();
                    let [r, g, b] = palette[material];
                    let mut fragment = [0f32; FRACTURE_STRIDE];
                    for axis in 0..3 {
                        fragment[axis] = (lo[axis] + hi[axis]) as f32 * step as f32 * 0.5;
                        fragment[axis + 3] = (hi[axis] - lo[axis]) as f32 * step as f32;
                    }
                    fragment[6..9].copy_from_slice(&[
                        (r * 0.67) as f32,
                        (g * 0.67) as f32,
                        (b * 0.67) as f32,
                    ]);
                    removed.push((volume, fragment));
                }
            }
        }
        removed.sort_by_key(|(volume, _)| std::cmp::Reverse(*volume));
        removed
            .into_iter()
            .take(MAX_FRAGMENTS)
            .flat_map(|(_, fragment)| fragment)
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn blast_carves_actual_structure_and_preserves_ground() {
        let palette = [[0.5; 3]; 43];
        let mut grid = Grid::default();
        grid.reset(1);
        grid.fill(0, 0, 0, 50, 50, 1, ROAD);
        grid.fill(5, 5, 1, 30, 30, 25, crate::voxel::CLAY);
        let intact = grid.cells.clone();
        let fragments = grid.fracture_blast(3, 19, &palette);
        assert!(!fragments.is_empty() && fragments.len() % FRACTURE_STRIDE == 0);
        assert!(
            grid.cells.iter().filter(|&&v| v != 0).count()
                < intact.iter().filter(|&&v| v != 0).count()
        );
        assert_eq!(&grid.cells[..2500], &intact[..2500]);
        assert!(fragments
            .as_chunks::<FRACTURE_STRIDE>()
            .0
            .iter()
            .all(|f| f[3..6].iter().all(|&n| n > 0.)));
        assert!(fragments.len() <= MAX_FRAGMENTS * FRACTURE_STRIDE);
    }
}
