use crate::voxel::{Grid, BEACON, LIGHT};

#[derive(Default)]
pub struct Mesh {
    pub positions: Vec<u8>,
    pub normals: Vec<i8>,
    pub colors: Vec<f32>,
    pub indices: Vec<u32>,
}
impl Mesh {
    fn face(&mut self, origin: [usize; 3], width: usize, axis: usize, rgb: [f32; 3], step: usize) {
        let [x, y, z] = origin;
        let vertices = match axis {
            0 => [x, y - 1, z, x, y, z, x, y, z + width, x, y - 1, z + width],
            1 => [x, y, z, x + width, y, z, x + width, y + 1, z, x, y + 1, z],
            _ => [x, y, z, x, y, z + 1, x + width, y, z + 1, x + width, y, z],
        };
        let n = self.positions.len() as u32 / 3;
        self.positions.extend(vertices.map(|v| (v * step) as u8));
        self.indices
            .extend_from_slice(&[n, n + 1, n + 2, n, n + 2, n + 3]);
        let normal = [[1, 0, 0], [0, 0, 1], [0, 1, 0]][axis];
        for _ in 0..4 {
            self.normals.extend_from_slice(&normal);
            self.colors.extend_from_slice(&rgb);
        }
    }
    pub fn generate(&mut self, grid: &Grid, palette: &[[f64; 3]; 37]) {
        self.positions.clear();
        self.colors.clear();
        self.normals.clear();
        self.indices.clear();
        let side = grid.side;
        let layer = side * side;
        let g = &grid.cells;
        let step = grid.step;
        for z in 0..grid.height {
            for y in 0..side {
                for x in 0..side {
                    let i = x + y * side + z * layer;
                    let c = g[i];
                    if c == 0 {
                        continue;
                    }
                    let color = |ao: f64| {
                        let [r, g, b] = palette[c as usize];
                        let glow = match c {
                            LIGHT => 2.0,
                            BEACON => 4.0,
                            _ => 0.0,
                        };
                        [(r * ao + glow) as f32, (g * ao) as f32, (b * ao) as f32]
                    };
                    if g[i + layer] == 0 && !(x > 0 && g[i - 1] == c && g[i + layer - 1] == 0) {
                        let mut w = 1;
                        while x + w < side && g[i + w] == c && g[i + w + layer] == 0 {
                            w += 1
                        }
                        let shaded = (y + 1 < side && g[i + layer + side] != 0)
                            || (y > 0 && g[i + layer - side] != 0);
                        let ao = if !shaded {
                            1.0
                        } else if z == 0 {
                            0.93
                        } else {
                            0.78
                        };
                        self.face([x, z + 1, y], w, 2, color(ao), step);
                    }
                    let edge = x + 1 == side;
                    if (edge || g[i + 1] == 0)
                        && !(y > 0 && g[i - side] == c && (edge || g[i - side + 1] == 0))
                    {
                        let mut w = 1;
                        while y + w < side
                            && g[i + side * w] == c
                            && (edge || g[i + side * w + 1] == 0)
                        {
                            w += 1
                        }
                        self.face([x + 1, z + 1, y], w, 0, color(1.0), step)
                    }
                    let edge = y + 1 == side;
                    if (edge || g[i + side] == 0)
                        && !(x > 0 && g[i - 1] == c && (edge || g[i + side - 1] == 0))
                    {
                        let mut w = 1;
                        while x + w < side && g[i + w] == c && (edge || g[i + w + side] == 0) {
                            w += 1
                        }
                        self.face([x, z, y + 1], w, 1, color(1.0), step)
                    }
                }
            }
        }
    }
}
