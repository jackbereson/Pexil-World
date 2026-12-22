# Urban layout and expansion progress

Implementation plan [36 urban layouts and city expansion](URBAN_LAYOUT_AND_EXPANSION_IMPLEMENTATION_PLAN.md).

The [dynamic city territory and planetary settlement implementation](DYNAMIC_CITY_TERRITORY_AND_EXPANSION_PLAN.md) introduces freely placed 12 × 12 settlements, centered funded ring expansion, mixed-size campaigns and automatic PEXI growth. Existing founded settlement positions are migrated into territorial records. The legacy fixed-location commands remain available for compatibility fixtures.

The browser workflow has verified arbitrary first and second city placement, PEXI-funded 12 → 24 expansion, and a 24 → 12 → 24 round trip with full-state backup import. Core growth and preservation are exercised through `bench/advisor-long-play.mjs` and `bench/territory.test.mjs`.

Territorial ring construction now supports a separately reserved fee and starter-work commitment, with commission and cancellation commands and a persisted seven-day waste-readiness window. The extended native test scenarios select viable starting parcels from the authoritative terrain survey and continue after reaching the maximum ring.

## U0–U7 implementation

| Milestone | Delivered |
| --- | --- |
| U0 | Existing road, construction, population and snapshot behavior recorded. Captured a real single-city v19 fixture and verified compatible v16–19 single-city schema decoding. |
| U1 | Nine grid-compatible generators, actual connected road subsets, gallery, spacing, orientation, seed, candidate comparison, founding and directional expansion. |
| U2 | Persistent junction, street and parcel identifiers, geometric intersection assembly, road classes and widths, parcel entrances and fitted voxel buildings. Live graph installation preserves existing link identities and trips. Transport, freight, bus access, utility topology and construction use the commissioned graph. |
| U3 | Eleven straight, geometric and ceremonial patterns, including Bagua, hexagonal, triangular, diamond, diagonal, herringbone, octagon-square, star, pinwheel, trident and fishbone. |
| U4 | Seven curved/radial styles with sampled centerlines, actual street junctions, loops and legal building pads. |
| U5 | Waterfront, organic, canal, archipelago, hillside, canyon, crater and spaceport layouts. Surveyed bridge approaches, raised road profiles, terrain-aware parcels, grading projects, flood closure and funded recovery. Offworld colony founding includes crater survey and existing progression and habitat mechanics. |
| U6 | Directional, inherited continuation, outer ring, corridor, satellite, infill and redevelopment. Hybrid permits composition of two selectable geometric presets. Editable future master plans reserve land, retain the chosen candidate, reject conflicting/stale approval and release reservations. Funded redevelopment supports same-use density upgrades, widening safe commissioned streets and clearing vacant housing. Larger districts can use two independent connections when eligible. |
| U7 | All 36 thumbnails generated from actual candidates. Management and Sandbox selection and review, terrain-conditional planning, regression, seed determinism, persistence, actual construction and large-map performance verified. Sandbox previews and applies all 36 directly, supports revisions and undo, and exports the actual graph in a v2 save. |

## Verification

- 16 native Rust tests passed, with a separate release-mode stress benchmark. Clippy passed with warnings treated as errors.
- All 130 Wasm/Node tests passed and cover all 36 management construction workflows, all 36 Sandbox direct application and replay workflows, existing simulation mechanics, campaign switching, flood recovery and the seven expansion modes.
- Two independent 7,200-case sweeps, with 200 seeds/settings per preset, accepted every eligible fixture. Both sweeps produced the same digest `fd2c298df037326356aa3ad1978d35f4dcba3acc0fb9f13e2e3088c7d0fbef84`.
- Browser checks cover all 36 Sandbox previews, Bagua direct application/undo/reopen, management gallery, candidate selection, master-plan review, directional expansion, established founding, terrain recovery, regional trade, planetary licenses and planning navigation. Legacy Sandbox editing, save/export and road editing also pass.
- The v19 fixture is in `bench/fixtures/urban-v19-management.bin` with a reference JSON report. Existing compatible v16–19 single-city schemas can restore it. New snapshots use v20 and include active/offscreen cities' urban state. The older regional schema fixtures use a single-city payload, so their offscreen campaign combinations are not established by those fixtures.

## Performance

Measured on December 20, 2026 in release-mode Wasm using the 20-preview hybrid fixture. Each applied district completed its access, utility and building work and supported 32 residents. These are representative district-sized requests at each supported map size.

| Map | Preview p50 | Preview p95 | Tick p95 | Snapshot |
| --- | ---: | ---: | ---: | ---: |
| 12×12 | 2.61 ms | 5.11 ms | 0.0075 ms | 2.48 MB |
| 32×32 | 5.78 ms | 10.32 ms | 0.055 ms | 2.66 MB |
| 64×64 | 8.83 ms | 13.09 ms | 0.025 ms | 3.16 MB |
| 128×128 | 12.11 ms | 19.42 ms | 0.085 ms | 5.13 MB |

The 128×128 Chrome hybrid fixture with 1,000 residents rendered at 60.13 FPS and 16.8 ms p95 frame time. The map was ready in approximately 438 ms and the direct application completed in approximately 480 ms.

The existing 128×128 100,000-resident Wasm live-edit day completed all 3,600 ticks at 5.83 ms p95. The paired native release-mode live hybrid motion benchmark maintained 100,000 commuters. It measured 1.849 ms p95 for the legacy core and 2.039 ms after adding 102 commissioned geometric streets, an increase of 10.26%. Nodes grew from 4,375 to 4,460, open lanes from 7,496 to 7,700, and estimated simulation memory from 7.318 MB to 7.323 MB. This synthetic motion fixture attaches a verified geometric plan and directly commissions it to isolate transport performance. Actual paid hybrid construction is covered by the separate integration tests.

Repeat measurements with `node bench/urban-performance.mjs`, `node bench/urban-performance-browser.mjs`, `node bench/m0-live-100k.mjs /tmp/urban-live.json` and `cargo test --release hybrid_100k_motion_benchmark -- --ignored --nocapture`.

## Current constraints

- Ordinary expansion connects at existing legal junctions and preserves commissioned streets. New intersections within proposed geometry are real split junctions. A joint construction project that splits and rewires an already operational mid-segment street is outside the current connection workflow.
- Canal City uses surveyed water channels and real bridge geometry. Excavating a new canal through existing land would require a separate water-engineering project.
- Demolition clears vacant residential buildings. Occupied housing, active businesses, civic facilities and protected land require their own relocation/decommissioning mechanics before clearance is possible.
- Plan geometry remains inside the current world survey. New regional settlements and planet-specific sites use the campaign system.

## PEXI guidance

The managed planning advisor now follows the Layout gallery, detail settings, assessed candidate comparison, district expansion survey and master-plan workflow. It uses the current survey, confirmed district metadata, proposal cost, capacity, blockers and saved reservations. See [PEXI advisor](PEXI_ADVISOR_PLAN.md).
