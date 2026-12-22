//! One isolated Wasm instance per JS realm. All buffers belong to Rust.
//! Callers copy output before the next mutating call or memory growth.
mod architecture;
mod buildings;
mod bus;
mod campaign;
mod cash_feedback;
mod complex;
mod events;
mod deck_voxel;
mod destruction;
mod frontier;
mod logistics;
mod management;
mod mesh;
mod nature;
mod plan;
mod population;
mod rail;
mod roads;
mod services;
mod specialized;
mod station;
mod specialized_civic;
mod specialized_mobility;
mod strategy;
mod treasury;
mod streetscape;
mod terrain;
mod territory;
mod universe;
mod traffic;
mod urban_architecture;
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
    palette: [[f64; 3]; 43],
    fractures: Vec<f32>,
}
thread_local! {
 static TERRAIN: RefCell<Terrain> = RefCell::new(Terrain{grid:Grid::default(),mesh:Mesh::default(),palette:[[0.0;3];43],fractures:Vec::new()});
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
    assert!((1..=7).contains(&levels) && (1..=2).contains(&step) && ((-1..=136).contains(&kind) || (urban_architecture::FIRST..=urban_architecture::LAST).contains(&kind)));
    TERRAIN.with_borrow_mut(|t| {
        t.fractures.clear();
        t.grid.reset(step);
        t.grid.terrain(x, y, seed, omit_streets);
        let rng = Random(seed.wrapping_add(variant.wrapping_mul(8377)));
        t.grid.build(kind, levels, x, y, rng);
        t.mesh.generate(&t.grid, &t.palette);
        t.mesh.positions.len()
    })
}
#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn plot_streetscape(
    kind: i32, levels: usize, variant: u32, seed: u32, x: i32, y: i32,
    step: usize, omit_streets: bool, role: u32, tier: u32, outdoor_planting: bool, destruction: u32,
) -> usize {
    assert!((1..=7).contains(&levels) && (1..=2).contains(&step) && ((-1..=136).contains(&kind) || (urban_architecture::FIRST..=urban_architecture::LAST).contains(&kind)));
    assert!(role <= 7 && tier <= 3);
    TERRAIN.with_borrow_mut(|t| {
        t.grid.reset(step);
        t.grid.terrain(x, y, seed, omit_streets);
        t.grid.native_ground(role != 7, outdoor_planting);
        let rng = Random(seed.wrapping_add(variant.wrapping_mul(8377)));
        t.grid.build(kind, levels, x, y, rng);
        t.grid.finish_parcel(role, tier);
        t.fractures = t.grid.fracture_blast(destruction.min(3), seed ^ variant, &t.palette);
        t.mesh.generate(&t.grid, &t.palette);
        t.mesh.positions.len()
    })
}
#[no_mangle]
pub extern "C" fn deck_begin(step: usize) {
    TERRAIN.with_borrow_mut(|t| {
        t.grid.reset(step.clamp(1, 2));
        t.fractures.clear();
    });
}
#[no_mangle]
pub extern "C" fn deck_piece(kind: u32, x: i32, y: i32, span: u32, transpose: bool) {
    TERRAIN.with_borrow_mut(|t| {
        if t.grid.step != 0 {
            deck_voxel::piece(&mut t.grid, kind, x, y, span, transpose);
        }
    });
}
#[no_mangle]
pub extern "C" fn deck_finish() -> usize {
    TERRAIN.with_borrow_mut(|t| {
        t.mesh.generate(&t.grid, &t.palette);
        t.mesh.positions.len()
    })
}
#[no_mangle]
pub extern "C" fn fractures_ptr() -> *const f32 {
    TERRAIN.with_borrow(|t| t.fractures.as_ptr())
}
#[no_mangle]
pub extern "C" fn fractures_len() -> usize {
    TERRAIN.with_borrow(|t| t.fractures.len())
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
pub extern "C" fn set_profile_rules(
    frequency: u8,
    severity: u8,
    support: u8,
    wear: u8,
    disasters: bool,
    incidents: bool,
    event_groups: u8,
) {
    management::set_profile_rules(management::ProfileRules {
        frequency: frequency.min(2),
        severity: severity.min(2),
        support: support.min(2),
        wear: wear.min(2),
        disasters,
        incidents,
        weather: event_groups & 32 != 0,
        event_groups: event_groups & 31,
    });
}
#[no_mangle]
pub extern "C" fn set_building_damage(enabled: bool) {
    management::set_building_damage_enabled(enabled);
    if enabled {
        return;
    }
    PEOPLE.with_borrow_mut(|population| {
        if let Some(population) = population.as_mut() {
            let tick = population.event_tick();
            let seed = population.world_seed();
            if let Some(city) = population.management.as_mut() {
                city.restore_building_condition();
                city.observe_events(tick, seed, city.sites.len().isqrt(), false);
            }
        }
    });
    CAMPAIGN.with_borrow_mut(|campaign| {
        if let Some(campaign) = campaign {
            for population in campaign.offscreen.values_mut() {
                let tick = population.event_tick();
                let seed = population.world_seed();
                if let Some(city) = population.management.as_mut() {
                    city.restore_building_condition();
                    city.observe_events(tick, seed, city.sites.len().isqrt(), false);
                }
            }
        }
    });
}
#[no_mangle]
pub extern "C" fn apply_lots() -> bool {
    KINDS.with_borrow(|k| PEOPLE.with_borrow_mut(|p| p.as_mut().unwrap().apply_lots(k)))
}
#[no_mangle]
pub extern "C" fn tick_population(x: f32, y: f32, w: f32, h: f32) -> *const f64 {
    tick_population_sampled([x,y,w,h], true)
}

fn tick_population_sampled(view: [f32; 4], sample: bool) -> *const f64 {
    PEOPLE.with_borrow_mut(|p| {
        let population = p.as_mut().expect("init_population before tick");
        CAMPAIGN.with_borrow_mut(|campaign| {
            if let Some(c) = campaign {
                let (cap, operational) = c.habitat(population);
                if sample { population.step_with_habitat(view, cap, operational); }
                else { population.step_with_habitat_sampled(view, cap, operational, false); }
                c.advance(population);
            } else {
                if sample { population.step(view); }
                else { population.step_with_habitat_sampled(view, 100_000, true, false); }
            }
        });
        population.report().as_ptr()
    })
}

#[cfg(not(target_arch = "wasm32"))]
pub fn advance_population_headless(ticks: u64, view: [f32; 4]) {
    for tick in 0..ticks { tick_population_sampled(view, tick + 1 == ticks); }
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
// v24 retains the v23 layout and records that legacy treasury grants are settled.
const SNAPSHOT_VERSION: u32 = 24;
// Only campaigns with fleet orders append a fixed-size strategic record.
const FRONTIER_VERSION: u32 = 25;
const STATION_VERSION: u32 = 26;
const STATION_OPERATIONS_VERSION: u32 = 27;
const STATION_DECKS_VERSION: u32 = 28;
const STATION_SAFETY_VERSION:u32=29;
const TERRITORY_VERSION:u32=30;
const TERRITORY_PROGRESS_VERSION:u32=31;
const FREIGHT_SLOTS_VERSION:u32=32;
const RECENT_TRAVEL_VERSION:u32=33;
const COMPACT_STATE_VERSION: u32 = 34;
const SNAPSHOT_LIMIT: u64 = 128 * 1024 * 1024;
fn snapshot_options() -> impl Options {
    bincode::DefaultOptions::new()
        .with_fixint_encoding()
        .with_limit(SNAPSHOT_LIMIT)
        .reject_trailing_bytes()
}
fn compact_snapshot_options() -> impl Options {
    bincode::DefaultOptions::new()
        .with_varint_encoding()
        .with_limit(SNAPSHOT_LIMIT - 4)
        .reject_trailing_bytes()
}
fn needs_compact_snapshot(active: &Population, campaign: Option<&campaign::Campaign>) -> bool {
    // Mature cities retain detailed account transactions. Their repeated
    // small integer fields benefit from compact encoding; smaller saves keep
    // the existing format and the same 128 MiB encoded snapshot limit.
    std::iter::once(active).chain(campaign.into_iter().flat_map(|region| region.offscreen.values()))
        .filter_map(|population| population.management.as_ref())
        .map(|city| city.economy.ledger.len()).sum::<usize>() >= 500_000
}
fn compact_snapshot<T: serde::Serialize>(state: &T) -> Vec<u8> {
    // The fixed-width version header remains recognizable before decoding the
    // variable-width payload. Every field of the full state is retained.
    let mut bytes = COMPACT_STATE_VERSION.to_le_bytes().to_vec();
    compact_snapshot_options().serialize_into(&mut bytes, state).unwrap();
    bytes
}
#[no_mangle]
pub extern "C" fn snapshot_save() -> usize {
    PEOPLE.with_borrow(|p| {
        SNAPSHOT.with_borrow_mut(|bytes| {
            *bytes = CAMPAIGN.with_borrow(|campaign| {
                let active = p.as_ref().unwrap();
                let urban = urban_geometry::capture(active, campaign.as_ref());
                let incidents = events::capture(active, campaign.as_ref());
                let operations = specialized::capture(active, campaign.as_ref());
                let territories=territory::capture(active,campaign.as_ref());
                let progress=territory::capture_progress(active,campaign.as_ref());
                let recent_travel=population::capture_recent_travel(active,campaign.as_ref());
                let freight = std::iter::once(active).chain(campaign.iter().flat_map(|c| c.offscreen.values()))
                    .any(|p| p.management.as_ref().is_some_and(|city| !city.logistics.shipments.is_empty()));
                if needs_compact_snapshot(active, campaign.as_ref()) {
                    let strategic = campaign.as_ref().map(|r| (&r.frontier, &r.station, &r.station.operations, &r.station.upper_decks, &r.station.safety));
                    return compact_snapshot(&(active, campaign, urban, incidents, operations, territories, strategic, progress, recent_travel));
                }
                if !recent_travel.is_empty() {
                    let strategic=campaign.as_ref().map(|r|(&r.frontier,&r.station,&r.station.operations,&r.station.upper_decks,&r.station.safety));
                    return snapshot_options().serialize(&(RECENT_TRAVEL_VERSION,active,campaign,urban,incidents,operations,territories,strategic,progress,recent_travel)).unwrap();
                }
                if !progress.is_empty() || freight {
                    let strategic=campaign.as_ref().map(|r|(&r.frontier,&r.station,&r.station.operations,&r.station.upper_decks,&r.station.safety));
                    return snapshot_options().serialize(&(FREIGHT_SLOTS_VERSION,active,campaign,urban,incidents,operations,territories,strategic,progress)).unwrap();
                }
                if !territories.is_empty(){
                    let strategic=campaign.as_ref().map(|r|(&r.frontier,&r.station,&r.station.operations,&r.station.upper_decks,&r.station.safety));
                    return snapshot_options().serialize(&(TERRITORY_VERSION,active,campaign,urban,incidents,operations,territories,strategic)).unwrap();
                }
                if let Some(region) = campaign.as_ref().filter(|c| c.station.started()) {
                    if region.station.safety.started() {
                        return snapshot_options().serialize(&(STATION_SAFETY_VERSION,active,campaign,urban,incidents,operations,&region.frontier,&region.station,&region.station.operations,&region.station.upper_decks,&region.station.safety)).unwrap();
                    }
                    if !region.station.upper_decks.is_empty() {
                        return snapshot_options().serialize(&(STATION_DECKS_VERSION, active, campaign, urban, incidents, operations, &region.frontier, &region.station, &region.station.operations, &region.station.upper_decks)).unwrap();
                    }
                    if region.station.operations.enabled {
                        return snapshot_options().serialize(&(STATION_OPERATIONS_VERSION, active, campaign, urban, incidents, operations, &region.frontier, &region.station, &region.station.operations)).unwrap();
                    }
                    return snapshot_options().serialize(&(STATION_VERSION, active, campaign,
                        urban, incidents, operations, &region.frontier, &region.station)).unwrap();
                }
                if let Some(region) = campaign.as_ref().filter(|c| c.frontier.started()) {
                    return snapshot_options().serialize(&(FRONTIER_VERSION, active, campaign,
                        urban, incidents, operations, &region.frontier)).unwrap();
                }
                snapshot_options()
                    .serialize(&(SNAPSHOT_VERSION, active, campaign, urban, incidents, operations))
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
            let active = p.as_ref().unwrap();
            let recent_travel = population::capture_recent_travel(active, None);
            if needs_compact_snapshot(active, None) {
                type Strategic = (frontier::Frontier, station::Station, station::operations::Operations, Vec<station::Station>, station::safety::Safety);
                *bytes = compact_snapshot(&(active, None::<campaign::Campaign>,
                    urban_geometry::capture(active, None), events::capture(active, None), specialized::capture(active, None),
                    territory::capture(active, None), None::<Strategic>, territory::capture_progress(active, None), recent_travel));
                return bytes.len();
            }
            if !recent_travel.is_empty() {
                type Strategic = (frontier::Frontier, station::Station, station::operations::Operations, Vec<station::Station>, station::safety::Safety);
                *bytes = snapshot_options().serialize(&(RECENT_TRAVEL_VERSION, active, None::<campaign::Campaign>,
                    urban_geometry::capture(active, None), events::capture(active, None), specialized::capture(active, None),
                    territory::capture(active, None), None::<Strategic>, territory::capture_progress(active, None), recent_travel)).unwrap();
                return bytes.len();
            }
            if active.management.as_ref().is_some_and(|city| !city.logistics.shipments.is_empty()) {
                type Strategic = (frontier::Frontier, station::Station, station::operations::Operations, Vec<station::Station>, station::safety::Safety);
                *bytes = snapshot_options().serialize(&(FREIGHT_SLOTS_VERSION, active, None::<campaign::Campaign>,
                    urban_geometry::capture(active, None), events::capture(active, None), specialized::capture(active, None),
                    territory::capture(active, None), None::<Strategic>, territory::capture_progress(active, None))).unwrap();
                return bytes.len();
            }
            *bytes = snapshot_options()
                .serialize(&(
                    SNAPSHOT_VERSION,
                    p.as_ref().unwrap(),
                    None::<campaign::Campaign>,
                    urban_geometry::capture(p.as_ref().unwrap(), None),
                    events::capture(p.as_ref().unwrap(), None),
                    specialized::capture(p.as_ref().unwrap(), None),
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
fn install_snapshot(mut pop: Population, mut campaign: Option<campaign::Campaign>, version: u32) -> bool {
    for population in std::iter::once(&mut pop).chain(campaign.iter_mut().flat_map(|c| c.offscreen.values_mut())) {
        if !population.migrate_freight_slots(version < FREIGHT_SLOTS_VERSION) { return false; }
        population.initialize_recent_travel();
    }
    // Only credit validated, founded cities. Publish nothing if any ledger would overflow.
    if version < 24 {
        const GRANT: i64 = 1_000_000_000_000;
        let mut total = 0_i64;
        let offscreen = campaign.iter_mut().flat_map(|c| c.offscreen.values_mut());
        for population in std::iter::once(&mut pop).chain(offscreen) {
            let Some(city) = population.management.as_mut().filter(|city| city.founded) else {
                continue;
            };
            let (Some(balance), Some(initial), Some(forecast), Some(sum)) = (
                city.treasury.checked_add(GRANT as u64),
                city.economy.initial_total.checked_add(GRANT),
                city.strategy.forecast_30_days.checked_add(GRANT),
                total.checked_add(GRANT),
            ) else {
                return false;
            };
            city.treasury = balance;
            city.economy.initial_total = initial;
            city.strategy.forecast_30_days = forecast;
            total = sum;
        }
        if let Some(region) = &mut campaign {
            let Some(initial) = region.initial_funds.checked_add(total) else {
                return false;
            };
            region.initial_funds = initial;
        }
    }
    PEOPLE.with_borrow_mut(|p| *p = Some(pop));
    CAMPAIGN.with_borrow_mut(|c| *c = campaign);
    true
}

#[no_mangle]
pub extern "C" fn snapshot_load(size: usize, count: usize) -> bool {
    if SNAPSHOT.with_borrow(|bytes|bytes.starts_with(&TERRITORY_PROGRESS_VERSION.to_le_bytes()) || bytes.starts_with(&FREIGHT_SLOTS_VERSION.to_le_bytes()) || bytes.starts_with(&RECENT_TRAVEL_VERSION.to_le_bytes()) || bytes.starts_with(&COMPACT_STATE_VERSION.to_le_bytes())) {
        type Strategic=(frontier::Frontier,station::Station,station::operations::Operations,Vec<station::Station>,station::safety::Safety);
        let decoded = SNAPSHOT.with_borrow(|bytes| {
            if bytes.starts_with(&COMPACT_STATE_VERSION.to_le_bytes()) {
                compact_snapshot_options().deserialize::<(Population,Option<campaign::Campaign>,urban_geometry::Snapshot,events::Snapshot,specialized::Snapshot,territory::Snapshot,Option<Strategic>,territory::ProgressSnapshot,population::RecentTravelSnapshot)>(&bytes[4..])
                    .map(|(pop,region,urban,incidents,operations,territories,strategic,progress,recent_travel)| (COMPACT_STATE_VERSION,pop,region,urban,incidents,operations,territories,strategic,progress,recent_travel))
            } else if bytes.starts_with(&RECENT_TRAVEL_VERSION.to_le_bytes()) {
                snapshot_options().deserialize::<(u32,Population,Option<campaign::Campaign>,urban_geometry::Snapshot,events::Snapshot,specialized::Snapshot,territory::Snapshot,Option<Strategic>,territory::ProgressSnapshot,population::RecentTravelSnapshot)>(bytes)
            } else {
                snapshot_options().deserialize::<(u32,Population,Option<campaign::Campaign>,urban_geometry::Snapshot,events::Snapshot,specialized::Snapshot,territory::Snapshot,Option<Strategic>,territory::ProgressSnapshot)>(bytes)
                    .map(|(version,pop,region,urban,incidents,operations,territories,strategic,progress)| (version,pop,region,urban,incidents,operations,territories,strategic,progress,population::RecentTravelSnapshot::new()))
            }
        });
        let Ok((version,mut pop,mut region,urban,incidents,operations,territories,strategic,progress,recent_travel))=decoded else {return false;};
        if let Some((frontier,mut deck,ops,decks,safety))=strategic {
            let Some(c)=region.as_mut() else {return false;};
            if deck.started()&&(!deck.valid(pop.clock())||!ops.valid_or_default(pop.clock())){return false;}
            deck.operations=ops;deck.upper_decks=decks;deck.safety=safety;c.frontier=frontier;c.station=deck;
        }
        if !urban_geometry::restore(&mut pop,region.as_mut(),urban)||!events::restore(&mut pop,region.as_mut(),incidents,false)||!specialized::restore(&mut pop,region.as_mut(),operations)||!territory::restore(&mut pop,region.as_mut(),territories)||!territory::restore_progress(&mut pop,region.as_mut(),progress)||!pop.matches(size,count)||!region.as_ref().is_none_or(|c|c.validate(&pop)){return false;}
        if !population::restore_recent_travel(&mut pop,region.as_mut(),recent_travel){return false;}
        return install_snapshot(pop,region,version);
    }
    if SNAPSHOT.with_borrow(|bytes|bytes.starts_with(&TERRITORY_VERSION.to_le_bytes())) {
        type Strategic=(frontier::Frontier,station::Station,station::operations::Operations,Vec<station::Station>,station::safety::Safety);
        let Ok((TERRITORY_VERSION,mut pop,mut region,urban,incidents,operations,territories,strategic))=SNAPSHOT.with_borrow(|bytes|snapshot_options().deserialize::<(u32,Population,Option<campaign::Campaign>,urban_geometry::Snapshot,events::Snapshot,specialized::Snapshot,territory::Snapshot,Option<Strategic>)>(bytes)) else {return false;};
        if let Some((frontier,mut deck,ops,decks,safety))=strategic {
            let Some(c)=region.as_mut() else {return false;};
            if deck.started()&&(!deck.valid(pop.clock())||!ops.valid_or_default(pop.clock())){return false;}
            deck.operations=ops;deck.upper_decks=decks;deck.safety=safety;c.frontier=frontier;c.station=deck;
        }
        if !urban_geometry::restore(&mut pop,region.as_mut(),urban)||!events::restore(&mut pop,region.as_mut(),incidents,false)||!specialized::restore(&mut pop,region.as_mut(),operations)||!territory::restore(&mut pop,region.as_mut(),territories)||!pop.matches(size,count)||!region.as_ref().is_none_or(|c|c.validate(&pop)){return false;}
        return install_snapshot(pop,region,TERRITORY_VERSION);
    }
    if SNAPSHOT.with_borrow(|bytes|bytes.starts_with(&STATION_SAFETY_VERSION.to_le_bytes())) {
        let Ok((STATION_SAFETY_VERSION,mut pop,Some(mut region),urban,incidents,specialized,frontier,mut deck,ops,upper_decks,safety))=
            SNAPSHOT.with_borrow(|bytes|snapshot_options().deserialize::<(u32,Population,Option<campaign::Campaign>,urban_geometry::Snapshot,
                events::Snapshot,specialized::Snapshot,frontier::Frontier,station::Station,station::operations::Operations,Vec<station::Station>,station::safety::Safety)>(bytes))
        else{return false;};
        if !deck.valid(pop.clock()) || !ops.valid_or_default(pop.clock()) {return false;}
        deck.operations=ops;
        deck.upper_decks=upper_decks;
        if !deck.valid_decks(pop.clock()) || !safety.valid(deck.upper_decks.len()+1,pop.clock()) {return false;}
        deck.safety=safety;
        region.frontier=frontier;
        region.station=deck;
        if !urban_geometry::restore(&mut pop,Some(&mut region),urban)
          || !events::restore(&mut pop,Some(&mut region),incidents,false)
          || !specialized::restore(&mut pop,Some(&mut region),specialized)
          || !pop.matches(size,count) || !region.validate(&pop) {return false;}
        return install_snapshot(pop,Some(region),STATION_SAFETY_VERSION);
    }
    if SNAPSHOT.with_borrow(|bytes| bytes.starts_with(&STATION_DECKS_VERSION.to_le_bytes())) {
        let Ok((STATION_DECKS_VERSION, mut pop, Some(mut region), urban, incidents, specialized, frontier, mut deck, ops, upper_decks)) =
            SNAPSHOT.with_borrow(|bytes| snapshot_options().deserialize::<(
                u32, Population, Option<campaign::Campaign>, urban_geometry::Snapshot,
                events::Snapshot, specialized::Snapshot, frontier::Frontier, station::Station, station::operations::Operations, Vec<station::Station>,
            )>(bytes))
        else {return false;};
        if !deck.valid(pop.clock()) || !ops.valid_or_default(pop.clock()) || upper_decks.is_empty() {return false;}
        deck.operations=ops;
        deck.upper_decks=upper_decks;
        if !deck.valid_decks(pop.clock()) {return false;}
        region.frontier=frontier;
        region.station=deck;
        if !urban_geometry::restore(&mut pop, Some(&mut region), urban)
            || !events::restore(&mut pop, Some(&mut region), incidents, false)
            || !specialized::restore(&mut pop, Some(&mut region), specialized)
            || !pop.matches(size,count) || !region.validate(&pop) {return false;}
        return install_snapshot(pop,Some(region),STATION_DECKS_VERSION);
    }
    if SNAPSHOT.with_borrow(|bytes| bytes.starts_with(&STATION_OPERATIONS_VERSION.to_le_bytes())) {
        let Ok((STATION_OPERATIONS_VERSION, mut pop, Some(mut region), urban, incidents, specialized, frontier, mut deck, ops)) =
            SNAPSHOT.with_borrow(|bytes| snapshot_options().deserialize::<(
                u32, Population, Option<campaign::Campaign>, urban_geometry::Snapshot,
                events::Snapshot, specialized::Snapshot, frontier::Frontier, station::Station, station::operations::Operations,
            )>(bytes))
        else { return false; };
        if !deck.valid(pop.clock()) || !ops.valid(pop.clock()) { return false; }
        deck.operations=ops;
        region.frontier=frontier;
        region.station=deck;
        if !urban_geometry::restore(&mut pop, Some(&mut region), urban)
            || !events::restore(&mut pop, Some(&mut region), incidents, false)
            || !specialized::restore(&mut pop, Some(&mut region), specialized)
            || !pop.matches(size,count) || !region.validate(&pop) {return false;}
        return install_snapshot(pop,Some(region),STATION_OPERATIONS_VERSION);
    }
    if SNAPSHOT.with_borrow(|bytes| bytes.starts_with(&STATION_VERSION.to_le_bytes())) {
        let Ok((STATION_VERSION, mut pop, Some(mut region), urban, incidents, operations, frontier, deck)) =
            SNAPSHOT.with_borrow(|bytes| snapshot_options().deserialize::<(
                u32, Population, Option<campaign::Campaign>, urban_geometry::Snapshot,
                events::Snapshot, specialized::Snapshot, frontier::Frontier, station::Station,
            )>(bytes))
        else { return false; };
        if !deck.valid(pop.clock()) { return false; }
        region.frontier = frontier;
        region.station = deck;
        if !urban_geometry::restore(&mut pop, Some(&mut region), urban)
            || !events::restore(&mut pop, Some(&mut region), incidents, false)
            || !specialized::restore(&mut pop, Some(&mut region), operations)
            || !pop.matches(size, count) || !region.validate(&pop) {
            return false;
        }
        return install_snapshot(pop, Some(region), STATION_VERSION);
    }
    if SNAPSHOT.with_borrow(|bytes| bytes.starts_with(&FRONTIER_VERSION.to_le_bytes())) {
        let Ok((FRONTIER_VERSION, mut pop, Some(mut region), urban, incidents, operations, frontier)) =
            SNAPSHOT.with_borrow(|bytes| snapshot_options().deserialize::<(
                u32, Population, Option<campaign::Campaign>, urban_geometry::Snapshot,
                events::Snapshot, specialized::Snapshot, frontier::Frontier,
            )>(bytes))
        else { return false; };
        region.frontier = frontier;
        if !region.frontier.started()
            || !urban_geometry::restore(&mut pop, Some(&mut region), urban)
            || !events::restore(&mut pop, Some(&mut region), incidents, false)
            || !specialized::restore(&mut pop, Some(&mut region), operations)
            || !pop.matches(size, count) || !region.validate(&pop) {
            return false;
        }
        return install_snapshot(pop, Some(region), FRONTIER_VERSION);
    }
    let decoded = SNAPSHOT.with_borrow(|bytes| {
        snapshot_options().deserialize::<(
            u32,
            Population,
            Option<campaign::Campaign>,
            urban_geometry::Snapshot,
            events::Snapshot,
            specialized::Snapshot,
        )>(bytes)
    });
    if let Ok((version @ (23 | SNAPSHOT_VERSION), mut pop, mut campaign, urban, event_data, operations)) = decoded {
        if !urban_geometry::restore(&mut pop, campaign.as_mut(), urban)
            || !events::restore(&mut pop, campaign.as_mut(), event_data, false)
            || !specialized::restore(&mut pop, campaign.as_mut(), operations) {
            return false;
        }
        if pop.matches(size, count) && campaign.as_ref().is_none_or(|c| c.validate(&pop)) {
            return install_snapshot(pop, campaign, version);
        }
    }
    let legacy_22 = SNAPSHOT.with_borrow(|bytes| {
        snapshot_options().deserialize::<(u32, Population, Option<campaign::Campaign>, urban_geometry::Snapshot, events::Snapshot, specialized::LegacySnapshot)>(bytes)
    });
    if let Ok((22, mut pop, mut campaign, urban, event_data, operations)) = legacy_22 {
        let operations = operations.into_iter().map(|(id, old)| (id, old.into())).collect();
        if !urban_geometry::restore(&mut pop, campaign.as_mut(), urban)
            || !events::restore(&mut pop, campaign.as_mut(), event_data, false)
            || !specialized::restore(&mut pop, campaign.as_mut(), operations) {
            return false;
        }
        if pop.matches(size, count) && campaign.as_ref().is_none_or(|c| c.validate(&pop)) {
            return install_snapshot(pop, campaign, 22);
        }
    }
    let legacy_21 = SNAPSHOT.with_borrow(|bytes| {
        snapshot_options().deserialize::<(u32, Population, Option<campaign::Campaign>, urban_geometry::Snapshot, events::Snapshot)>(bytes)
    });
    if let Ok((21, mut pop, mut campaign, urban, event_data)) = legacy_21 {
        if !urban_geometry::restore(&mut pop, campaign.as_mut(), urban)
            || !events::restore(&mut pop, campaign.as_mut(), event_data, false)
            || !specialized::restore(&mut pop, campaign.as_mut(), specialized::Snapshot::new()) {
            return false;
        }
        if pop.matches(size, count) && campaign.as_ref().is_none_or(|c| c.validate(&pop)) {
            return install_snapshot(pop, campaign, 21);
        }
    }
    let legacy_20 = SNAPSHOT.with_borrow(|bytes| {
        snapshot_options().deserialize::<(u32, Population, Option<campaign::Campaign>, urban_geometry::Snapshot)>(bytes)
    });
    if let Ok((20, mut pop, mut campaign, urban)) = legacy_20 {
        if !urban_geometry::restore(&mut pop, campaign.as_mut(), urban) {
            return false;
        }
        if pop.matches(size, count) && campaign.as_ref().is_none_or(|c| c.validate(&pop)) {
            if !events::restore(&mut pop, campaign.as_mut(), events::Snapshot::new(), true) || !specialized::restore(&mut pop, campaign.as_mut(), specialized::Snapshot::new()) { return false; }
            return install_snapshot(pop, campaign, 20);
        }
    }
    let legacy_19 = SNAPSHOT.with_borrow(|bytes| {
        snapshot_options().deserialize::<(u32, Population, Option<campaign::Campaign>)>(bytes)
    });
    if let Ok((19, mut pop, mut campaign)) = legacy_19 {
        if pop.matches(size, count) && campaign.as_ref().is_none_or(|c| c.validate(&pop)) {
            events::restore(&mut pop, campaign.as_mut(), events::Snapshot::new(), true);
            return install_snapshot(pop, campaign, 19);
        }
    }
    let space_legacy = SNAPSHOT.with_borrow(|bytes| {
        snapshot_options()
            .deserialize::<(u32, Population, Option<campaign::LegacySpaceCampaign>)>(bytes)
    });
    if let Ok((18, mut pop, old)) = space_legacy {
        let mut campaign = old.map(campaign::Campaign::from_space_legacy);
        if pop.matches(size, count) && campaign.as_ref().is_none_or(|c| c.validate(&pop)) {
            events::restore(&mut pop, campaign.as_mut(), events::Snapshot::new(), true);
            return install_snapshot(pop, campaign, 18);
        }
    }
    let regional_legacy = SNAPSHOT.with_borrow(|bytes| {
        snapshot_options().deserialize::<(u32, Population, Option<campaign::LegacyCampaign>)>(bytes)
    });
    if let Ok((17, mut pop, old)) = regional_legacy {
        let mut campaign = old.map(campaign::Campaign::from_legacy);
        if pop.matches(size, count) && campaign.as_ref().is_none_or(|c| c.validate(&pop)) {
            events::restore(&mut pop, campaign.as_mut(), events::Snapshot::new(), true);
            return install_snapshot(pop, campaign, 17);
        }
    }
    // The single-city organic prototype used the same Population schema.
    let legacy =
        SNAPSHOT.with_borrow(|bytes| snapshot_options().deserialize::<(u32, Population)>(bytes));
    if let Ok((16, mut pop)) = legacy {
        if pop.matches(size, count) {
            events::restore(&mut pop, None, events::Snapshot::new(), true);
            return install_snapshot(pop, None, 16);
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
                        if matches!(&command,campaign::RegionalCommand::AutoStates { .. }){return Ok(serde_json::json!([]));}
                        *campaign = Some(campaign::Campaign::new(slot.as_ref().unwrap())?);
                    }
                    campaign.as_mut().unwrap().command(slot, command)
                })
            })
        } else {
            let view_only = serde_json::from_slice::<serde_json::Value>(data).ok()
                .and_then(|command| command.get("view_only").and_then(serde_json::Value::as_bool))
                .unwrap_or(false);
            serde_json::from_slice(data)
                .map_err(|e| e.to_string())
                .and_then(|command| {
                    PEOPLE.with_borrow_mut(|p| {
                        let pop = p.as_mut().unwrap();
                        if let management::Command::TreasuryReport { days, before } = command {
                            CAMPAIGN.with_borrow(|campaign| {
                                let city = pop.management.as_ref().ok_or("City not initialized")?;
                                city.treasury_report(pop.clock(), days, before,
                                    campaign.as_ref().map_or(&[], |c| c.deliveries.as_slice()))
                            })
                        } else {
                            let expanding=matches!(&command,management::Command::ApproveTerritory{..}|management::Command::CommissionTerritory{..});
                            let old=pop.world_size();
                            let value=pop.management_command_with_view(command,view_only)?;
                            if expanding && old!=pop.world_size(){if let Some(id)=pop.management.as_ref().map(|city|city.id.as_str()) {CAMPAIGN.with_borrow_mut(|c|{if let Some(c)=c{c.remap_delivery_sites(id,old,pop.world_size());}});}}
                            Ok(value)
                        }
                    })
                })
        };
        *data = match result {
            Ok(value) => serde_json::to_vec(&serde_json::json!({"value":value})).unwrap(),
            Err(error) => serde_json::to_vec(&serde_json::json!({"error":error})).unwrap(),
        };
        if data.len() > 32 * 1024 * 1024 {
            *data = serde_json::to_vec(&serde_json::json!({"error":"Diagnostic response exceeds the command buffer limit; request ui_state or a paginated report"})).unwrap();
        }
        data.len()
    })
}
#[no_mangle]
pub extern "C" fn population_report() -> *const f64 {
    PEOPLE.with_borrow(|p| p.as_ref().unwrap().report().as_ptr())
}
#[no_mangle]
pub extern "C" fn population_size() -> usize {
    PEOPLE.with_borrow(|p|p.as_ref().unwrap().world_size())
}
#[no_mangle]
pub extern "C" fn event_alert_revision() -> u32 {
    PEOPLE.with_borrow(|p| p.as_ref().and_then(|p| p.management.as_ref()).map_or(0, |city| city.events.critical_revision))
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
    fn compact_state_preserves_transactions_and_rejects_truncation() {
        let size = 12;
        let mut pop = Population::new(0, 1842, size, &[-1; 144]);
        pop.management_command(management::Command::Initialize {
            id: "compact-save".into(), founded: true, levels: vec![1; 144],
            locks: vec![false; 144], view_only: true,
        }).unwrap();
        let city = pop.management.as_mut().unwrap();
        city.treasury -= 100;
        city.economy.contractors += 100;
        city.economy.post(0, "treasury", "utility operators", 100);
        let expected_ledger = serde_json::to_value(&city.economy.ledger).unwrap();
        let expected_total = pop.total_funds();
        type Strategic = (frontier::Frontier, station::Station, station::operations::Operations, Vec<station::Station>, station::safety::Safety);
        let bytes = compact_snapshot(&(&pop, None::<campaign::Campaign>, urban_geometry::capture(&pop, None),
            events::capture(&pop, None), specialized::capture(&pop, None), territory::capture(&pop, None),
            None::<Strategic>, territory::capture_progress(&pop, None), population::capture_recent_travel(&pop, None)));
        assert!(bytes.starts_with(&COMPACT_STATE_VERSION.to_le_bytes()));
        SNAPSHOT.with_borrow_mut(|slot| *slot = bytes.clone());
        assert!(snapshot_load(size, 0));
        let verify = || PEOPLE.with_borrow(|slot| {
            let restored = slot.as_ref().unwrap();
            assert_eq!(restored.total_funds(), expected_total);
            assert_eq!(serde_json::to_value(&restored.management.as_ref().unwrap().economy.ledger).unwrap(), expected_ledger);
        });
        verify();
        SNAPSHOT.with_borrow_mut(|slot| *slot = bytes[..bytes.len() - 1].to_vec());
        assert!(!snapshot_load(size, 0));
        verify();
    }
    #[test]
    fn version_twenty_active_flood_migrates_without_reapplying_damage() {
        let size = 32;
        let mut pop = Population::new(0, 1842, size, &vec![-1; size * size]);
        pop.management_command(management::Command::Initialize {
            id: "legacy-flood".into(), founded: false, levels: vec![1; size * size],
            locks: vec![false; size * size], view_only: true,
        }).unwrap();
        pop.management_command(management::Command::SurveyTerrain { seed: 1842, kind: terrain::SurveyKind::River }).unwrap();
        let area = pop.management.as_ref().unwrap().areas.iter().find(|area| area.id == "riverfront").unwrap().clone();
        pop.management_command(management::Command::Found { name: "Legacy".into(), budget: 500_000, area: area.clone() }).unwrap();
        pop.management_command(management::Command::Flood { area }).unwrap();
        let urban = urban_geometry::capture(&pop, None);
        let before: Vec<_> = pop.management.as_ref().unwrap().sites.iter().map(|s| s.condition).collect();
        let incidents = events::capture(&pop, None);
        let legacy_twenty = snapshot_options().serialize(&(20u32, &pop, None::<campaign::Campaign>, &urban)).unwrap();
        let legacy_twenty_one = snapshot_options().serialize(&(21u32, &pop, None::<campaign::Campaign>, &urban, incidents)).unwrap();
        SNAPSHOT.with_borrow_mut(|slot| *slot = legacy_twenty);
        assert!(snapshot_load(size, 0));
        SNAPSHOT.with_borrow_mut(|slot| *slot = legacy_twenty_one);
        assert!(snapshot_load(size, 0));
        PEOPLE.with_borrow(|slot| {
            let city = slot.as_ref().unwrap().management.as_ref().unwrap();
            assert_eq!(city.sites.iter().map(|s| s.condition).collect::<Vec<_>>(), before);
            let report = city.event_report();
            assert!(report["events"].as_array().unwrap().iter().any(|event| event["kind"] == "flood" && event["phase"] == "active"));
        });
    }
    #[test]
    fn architecture_catalog_has_distinct_meshes_at_both_lods() {
        for step in 1..=2 {
            let mut signatures = std::collections::BTreeSet::new();
            for kind in (30..=136).chain(urban_architecture::FIRST..=urban_architecture::LAST) {
                let mut grid = Grid::default();
                grid.reset(step);
                grid.terrain(0, 0, 1842, true);
                grid.build(kind, 1, 0, 0, Random(1842));
                let mut mesh = Mesh::default();
                mesh.generate(&grid, &[[0.5; 3]; 37]);
                assert_eq!(mesh.positions.len(), mesh.normals.len(), "kind {kind}");
                assert!(
                    mesh.positions.as_chunks::<3>().0.iter().any(|v| v[1] > 3),
                    "kind {kind}"
                );
                assert!(
                    mesh.indices
                        .iter()
                        .all(|&idx| (idx as usize) < mesh.positions.len() / 3),
                    "kind {kind}"
                );
                assert!(signatures.insert(mesh.positions), "duplicate kind {kind}");
            }
        }
    }

    #[test]
    fn ordinary_architecture_variants_fit_and_change_silhouettes() {
        for step in 1..=2 {
            for kind in urban_architecture::FIRST..=urban_architecture::LAST {
                let mut signatures = std::collections::BTreeSet::new();
                for seed in [0, 600, 1200, 1500] {
                    let mut grid = Grid::default();
                    grid.reset(step);
                    grid.terrain(0, 0, 1842, true);
                    grid.build(kind, 1, 0, 0, Random(seed));
                    let mut mesh = Mesh::default();
                    mesh.generate(&grid, &[[0.5; 3]; 37]);
                    assert!(mesh.indices.iter().all(|&idx| (idx as usize) < mesh.positions.len() / 3), "kind {kind}, seed {seed}");
                    signatures.insert(mesh.positions);
                }
                if [137, 141, 149, 153, 161, 165, 173, 177].contains(&kind) {
                    assert!(signatures.len() >= 3, "kind {kind}, LOD {step}");
                }
            }
        }
    }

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
