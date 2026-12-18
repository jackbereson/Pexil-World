//! One isolated Wasm instance per JS realm. All buffers belong to Rust.
//! Callers copy output before the next mutating call or memory growth.
mod buildings;
mod mesh;
mod population;
mod voxel;
mod world;

use mesh::Mesh;
use population::Population;
use std::cell::RefCell;
use voxel::Grid;
use world::Random;

struct Terrain {
    grid: Grid,
    mesh: Mesh,
    palette: [[f64; 3]; 37],
}
thread_local! {
 static TERRAIN: RefCell<Terrain> = RefCell::new(Terrain{grid:Grid::default(),mesh:Mesh::default(),palette:[[0.0;3];37]});
 static KINDS: RefCell<Vec<i8>> = const {RefCell::new(Vec::new())};
 static PEOPLE: RefCell<Option<Population>> = const {RefCell::new(None)};
}
#[no_mangle]
pub extern "C" fn palette_ptr() -> *mut [f64; 3] {
    TERRAIN.with_borrow_mut(|t| t.palette.as_mut_ptr())
}
#[no_mangle]
pub extern "C" fn plot(
    kind: i32,
    levels: usize,
    variant: u32,
    seed: u32,
    x: i32,
    y: i32,
    step: usize,
) -> usize {
    assert!((1..=7).contains(&levels) && (1..=2).contains(&step) && (-1..=10).contains(&kind));
    TERRAIN.with_borrow_mut(|t| {
        t.grid.reset(step);
        t.grid.terrain(x, y, seed);
        let rng = Random(seed.wrapping_add(variant.wrapping_mul(8377)));
        t.grid.build(kind, levels, x, y, rng);
        t.mesh.generate(&t.grid, &t.palette);
        t.mesh.positions.len()
    })
}
macro_rules! mesh_pointer {
    ($name:ident,$field:ident,$ty:ty) => {
        #[no_mangle]
        pub extern "C" fn $name() -> *const $ty {
            TERRAIN.with_borrow(|t| t.mesh.$field.as_ptr())
        }
    };
}
mesh_pointer!(positions_ptr, positions, u8);
mesh_pointer!(colors_ptr, colors, f32);
mesh_pointer!(normals_ptr, normals, i8);
mesh_pointer!(indices_ptr, indices, u32);

#[no_mangle]
pub extern "C" fn kinds_ptr(size: usize) -> *mut i8 {
    assert!((2..=128).contains(&size));
    KINDS.with_borrow_mut(|k| {
        k.resize(size * size, -1);
        k.as_mut_ptr()
    })
}
#[no_mangle]
pub extern "C" fn init_population(count: usize, seed: u32, size: usize) {
    PEOPLE.with_borrow_mut(|p| {
        *p = Some(KINDS.with_borrow(|k| Population::new(count, seed, size, k)))
    });
}
#[no_mangle]
pub extern "C" fn tick_population() -> *const f64 {
    PEOPLE.with_borrow_mut(|p| {
        p.as_mut()
            .expect("init_population before tick")
            .step()
            .as_ptr()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn all_recipes_fit_both_grids() {
        for step in 1..=2 {
            for kind in -1..=10 {
                for level in 1..=7 {
                    let mut grid = Grid::default();
                    grid.reset(step);
                    grid.terrain(0, 0, 1842);
                    grid.build(kind, level, 0, 0, Random(1842));
                    let mut mesh = Mesh::default();
                    mesh.generate(&grid, &[[0.5; 3]; 37]);
                    assert_eq!(mesh.positions.len(), mesh.normals.len());
                    assert_eq!(mesh.colors.len(), mesh.positions.len());
                    assert!(mesh
                        .indices
                        .iter()
                        .all(|&idx| (idx as usize) < mesh.positions.len() / 3));
                }
            }
        }
    }
}
