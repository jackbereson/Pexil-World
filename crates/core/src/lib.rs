//! One isolated Wasm instance per JS realm. All buffers belong to Rust.
//! Callers copy output before the next mutating call or memory growth.
mod buildings;
mod bus;
mod campaign;
mod complex;
mod logistics;
mod management;
mod mesh;
mod plan;
mod population;
mod rail;
mod roads;
mod services;
mod strategy;
mod terrain;
mod traffic;
mod urban_design;
mod urban_expansion;
mod urban_geometry;
mod urban_layout;
mod urban_patterns;
mod urban_terrain;
mod utilities;
mod voxel;
mod world;

use bincode::Options;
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
 static SNAPSHOT: RefCell<Vec<u8>> = const {RefCell::new(Vec::new())};
 static COMMAND_BYTES: RefCell<Vec<u8>> = const {RefCell::new(Vec::new())};
 static LOT_COUNTS: RefCell<Vec<[u32; 2]>> = const {RefCell::new(Vec::new())};
 static PEOPLE: RefCell<Option<Population>> = const {RefCell::new(None)};
 static CAMPAIGN: RefCell<Option<campaign::Campaign>> = const {RefCell::new(None)};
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
    omit_streets: bool,
) -> usize {
    assert!((1..=7).contains(&levels) && (1..=2).contains(&step) && (-1..=29).contains(&kind));
    TERRAIN.with_borrow_mut(|t| {
        t.grid.reset(step);
        t.grid.terrain(x, y, seed, omit_streets);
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
    CAMPAIGN.with_borrow_mut(|c| *c = None);
    PEOPLE.with_borrow_mut(|p| {
        *p = Some(KINDS.with_borrow(|k| Population::new(count, seed, size, k)))
    });
}
#[no_mangle]
pub extern "C" fn apply_lots() -> bool {
    KINDS.with_borrow(|k| PEOPLE.with_borrow_mut(|p| p.as_mut().unwrap().apply_lots(k)))
}
#[no_mangle]
pub extern "C" fn tick_population(x: f32, y: f32, w: f32, h: f32) -> *const f64 {
    PEOPLE.with_borrow_mut(|p| {
        let population = p.as_mut().expect("init_population before tick");
        CAMPAIGN.with_borrow_mut(|campaign| {
            if let Some(c) = campaign {
                let (cap, operational) = c.habitat(population);
                population.step_with_habitat([x, y, w, h], cap, operational);
                c.advance(population);
            } else {
                population.step([x, y, w, h]);
            }
        });
        population.report().as_ptr()
    })
}

#[no_mangle]
pub extern "C" fn tick_motion(x: f32, y: f32, w: f32, h: f32) -> *const f64 {
    PEOPLE.with_borrow_mut(|p| p.as_mut().unwrap().step_motion([x, y, w, h]).as_ptr())
}

#[no_mangle]
pub extern "C" fn motion_layout() -> u64 {
    PEOPLE.with_borrow(|p| p.as_ref().unwrap().motion_layout())
}

#[no_mangle]
pub extern "C" fn vehicles_ptr() -> *const [f32; 5] {
    PEOPLE.with_borrow(|p| {
        p.as_ref()
            .expect("population not initialized")
            .traffic
            .visible
            .as_ptr()
    })
}
#[no_mangle]
pub extern "C" fn grades_ptr() -> *const f32 {
    PEOPLE.with_borrow(|p| p.as_ref().unwrap().traffic.grades.as_ptr())
}
#[no_mangle]
pub extern "C" fn crossings_ptr() -> *const u8 {
    PEOPLE.with_borrow(|p| p.as_ref().unwrap().rail.crossings.as_ptr())
}
#[no_mangle]
pub extern "C" fn heights_ptr() -> *const f32 {
    PEOPLE.with_borrow(|p| p.as_ref().unwrap().traffic.heights.as_ptr())
}
#[no_mangle]
pub extern "C" fn walkers_ptr() -> *const [f32; 5] {
    PEOPLE.with_borrow(|p| p.as_ref().unwrap().visible_walkers.as_ptr())
}
#[no_mangle]
pub extern "C" fn trains_ptr() -> *const [f32; 5] {
    PEOPLE.with_borrow(|p| p.as_ref().unwrap().rail.fleet.as_ptr())
}
// Versioned, bounded serialized simulation state, including in-flight journeys,
// the railway clock, queues, balances, and any partially drained lanes.
const SNAPSHOT_VERSION: u32 = 20;
const SNAPSHOT_LIMIT: u64 = 128 * 1024 * 1024;
fn snapshot_options() -> impl Options {
    bincode::DefaultOptions::new()
        .with_fixint_encoding()
        .with_limit(SNAPSHOT_LIMIT)
        .reject_trailing_bytes()
}
#[no_mangle]
pub extern "C" fn snapshot_save() -> usize {
    PEOPLE.with_borrow(|p| {
        SNAPSHOT.with_borrow_mut(|bytes| {
            *bytes = CAMPAIGN.with_borrow(|campaign| {
                let active = p.as_ref().unwrap();
                let urban = urban_geometry::capture(active, campaign.as_ref());
                snapshot_options()
                    .serialize(&(SNAPSHOT_VERSION, active, campaign, urban))
                    .unwrap()
            });
            bytes.len()
        })
    })
}
// The visual copy needs only the active city, even within a regional campaign.
#[no_mangle]
pub extern "C" fn motion_snapshot_save() -> usize {
    PEOPLE.with_borrow(|p| {
        SNAPSHOT.with_borrow_mut(|bytes| {
            *bytes = snapshot_options()
                .serialize(&(
                    SNAPSHOT_VERSION,
                    p.as_ref().unwrap(),
                    None::<campaign::Campaign>,
                    urban_geometry::capture(p.as_ref().unwrap(), None),
                ))
                .unwrap();
            bytes.len()
        })
    })
}
#[no_mangle]
pub extern "C" fn snapshot_ptr(length: usize) -> *mut u8 {
    SNAPSHOT.with_borrow_mut(|bytes| {
        assert!(length as u64 <= SNAPSHOT_LIMIT);
        bytes.resize(length, 0);
        bytes.as_mut_ptr()
    })
}
#[no_mangle]
pub extern "C" fn snapshot_load(size: usize, count: usize) -> bool {
    let decoded = SNAPSHOT.with_borrow(|bytes| {
        snapshot_options().deserialize::<(u32, Population, Option<campaign::Campaign>, urban_geometry::Snapshot)>(bytes)
    });
    if let Ok((SNAPSHOT_VERSION, mut pop, mut campaign, urban)) = decoded {
        if !urban_geometry::restore(&mut pop, campaign.as_mut(), urban) { return false; }
        if pop.matches(size, count) && campaign.as_ref().is_none_or(|c| c.validate(&pop)) {
            PEOPLE.with_borrow_mut(|p| *p = Some(pop));
            CAMPAIGN.with_borrow_mut(|c| *c = campaign);
            return true;
        }
    }
    let legacy_19 = SNAPSHOT.with_borrow(|bytes| {
        snapshot_options().deserialize::<(u32, Population, Option<campaign::Campaign>)>(bytes)
    });
    if let Ok((19, pop, campaign)) = legacy_19 {
        if pop.matches(size, count) && campaign.as_ref().is_none_or(|c| c.validate(&pop)) {
            PEOPLE.with_borrow_mut(|p| *p = Some(pop));
            CAMPAIGN.with_borrow_mut(|c| *c = campaign);
            return true;
        }
    }
    let space_legacy = SNAPSHOT.with_borrow(|bytes| {
        snapshot_options()
            .deserialize::<(u32, Population, Option<campaign::LegacySpaceCampaign>)>(bytes)
    });
    if let Ok((18, pop, old)) = space_legacy {
        let campaign = old.map(campaign::Campaign::from_space_legacy);
        if pop.matches(size, count) && campaign.as_ref().is_none_or(|c| c.validate(&pop)) {
            PEOPLE.with_borrow_mut(|p| *p = Some(pop));
            CAMPAIGN.with_borrow_mut(|c| *c = campaign);
            return true;
        }
    }
    let regional_legacy = SNAPSHOT.with_borrow(|bytes| {
        snapshot_options().deserialize::<(u32, Population, Option<campaign::LegacyCampaign>)>(bytes)
    });
    if let Ok((17, pop, old)) = regional_legacy {
        let campaign = old.map(campaign::Campaign::from_legacy);
        if pop.matches(size, count) && campaign.as_ref().is_none_or(|c| c.validate(&pop)) {
            PEOPLE.with_borrow_mut(|p| *p = Some(pop));
            CAMPAIGN.with_borrow_mut(|c| *c = campaign);
            return true;
        }
    }
    // The single-city organic prototype used the same Population schema.
    let legacy =
        SNAPSHOT.with_borrow(|bytes| snapshot_options().deserialize::<(u32, Population)>(bytes));
    if let Ok((16, pop)) = legacy {
        if pop.matches(size, count) {
            PEOPLE.with_borrow_mut(|p| *p = Some(pop));
            CAMPAIGN.with_borrow_mut(|c| *c = None);
            return true;
        }
    }
    false
}
#[no_mangle]
pub extern "C" fn command_ptr(length: usize) -> *mut u8 {
    COMMAND_BYTES.with_borrow_mut(|data| {
        assert!(length <= 32 * 1024 * 1024);
        data.resize(length, 0);
        data.as_mut_ptr()
    })
}
#[no_mangle]
pub extern "C" fn management_command() -> usize {
    COMMAND_BYTES.with_borrow_mut(|data| {
        let regional = serde_json::from_slice::<campaign::RegionalCommand>(data);
        let result = if let Ok(command) = regional {
            PEOPLE.with_borrow_mut(|slot| {
                CAMPAIGN.with_borrow_mut(|campaign| {
                    if campaign.is_none() {
                        *campaign = Some(campaign::Campaign::new(slot.as_ref().unwrap())?);
                    }
                    campaign.as_mut().unwrap().command(slot, command)
                })
            })
        } else {
            serde_json::from_slice(data)
                .map_err(|e| e.to_string())
                .and_then(|command| {
                    PEOPLE.with_borrow_mut(|p| p.as_mut().unwrap().management_command(command))
                })
        };
        *data = match result {
            Ok(value) => serde_json::to_vec(&serde_json::json!({"value":value})).unwrap(),
            Err(error) => serde_json::to_vec(&serde_json::json!({"error":error})).unwrap(),
        };
        data.len()
    })
}
#[no_mangle]
pub extern "C" fn population_report() -> *const f64 {
    PEOPLE.with_borrow(|p| p.as_ref().unwrap().report().as_ptr())
}
#[no_mangle]
pub extern "C" fn road_draining() -> bool {
    PEOPLE.with_borrow(|p| p.as_ref().unwrap().traffic.draining())
}
#[no_mangle]
pub extern "C" fn lot_counts() -> *const [u32; 2] {
    PEOPLE.with_borrow(|p| {
        LOT_COUNTS.with_borrow_mut(|counts| {
            p.as_ref().unwrap().lot_counts(counts);
            counts.as_ptr()
        })
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn all_recipes_fit_both_grids() {
        for step in 1..=2 {
            for kind in -1..=29 {
                for level in 1..=7 {
                    let mut grid = Grid::default();
                    grid.reset(step);
                    grid.terrain(0, 0, 1842, false);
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
