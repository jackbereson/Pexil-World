# Pixel City · Mars Colony

[Quy hoạch tổng thể Neon Bay](docs/CITY_MASTER_PLAN.md) · [Tra cứu 100 hạng mục đô thị](docs/CITY_MASTER_PLAN.html)

A browser-based isometric city editor and persistent city-management simulation. Rust compiles to WebAssembly. TypeScript drives the interface, Three.js, WebGL2 and Web Workers. No backend or browser extensions are required.

## Local development

Use stable Rust with Cargo, Node 26 and npm. From the project root run

```sh
rustup target add wasm32-unknown-unknown
npm ci
npm run dev -- --port 5194 --strictPort
```

Open [Pexil World planning mode](http://localhost:5194/) to survey undeveloped terrain, [Neon Bay](http://localhost:5194/?mode=planning&map=organic&size=32) for the organic map, [Sandbox](http://localhost:5194/?mode=sandbox) to edit the generated city, or the [100k stress scenario](http://localhost:5194/?size=128&population=100000&perf). The default scene has 144 plots. City settings links to larger sizes. Press P for diagnostics.

The dev and production scripts compile the Rust crate in release mode and stage the Wasm asset automatically. After editing Rust, run `npm run wasm` and reload the page. Run `npm run build` to produce a static site in `dist`. Serve the directory over HTTP with the application/wasm MIME type. Keep all hashed worker and Wasm assets together.

## Controls and saves

- Drag to pan, scroll to zoom, use the focus icon to reset the camera. H hides the UI.
- Enter a seed to reproduce a layout. Generate chooses a fresh seed if the number is unchanged.
- Click a plot to edit its type, floor count when supported, or lock state. Adjust density and floor limits in settings.
- The classic Sandbox Save exports city JSON version 1. Urban-layout Sandbox, State and planning Save export version 2 with the Rust simulation snapshot, street geometry and planning areas. Load either format at the same map size. Save before refreshing. PNG export waits for pending geometry to finish.
- Traffic defaults to six residents per plot. Use `?population=0` to disable it or `?size=128&population=100000&perf` for the benchmark city. Generating a new Sandbox layout or importing a version 1 layout initializes a census. Version 2 restores the saved census, clock, balances and active journeys. Lot edits and live road undo preserve the running census.
- Cars follow simulated trips. Up to 128 vehicles near the camera use the original instanced models. Pause freezes the current view. Express spans use the road graph and rise above the surface streets.
- Press R or click Metro to follow a worker through the station, train and final walk. On the 12 × 12 map, lines A and B connect via line C at A2–C3 and B2–C1. Passengers walk across the station bridges and queue again for each connection. Pedestrians wait for a walk signal at the curb. All approaches yield through the crossing and clearance interval. Four two-way ramps let cars move directly between express decks. P shows passenger transfers, jobs reached after transfers, crosswalk entries, vehicle yield ticks and ramp entries. The default map starts 400 simulation ticks into the day for populations up to 3,000. Trains carry up to 36 passengers. Boarding, alighting and pay are driven by the worker simulation.
- Generate applies the river branch to unlocked plots. Loading an older map preserves its existing lot types.

## City and campaign planning

- Capture or draw a planning area, select an objective, assess the proposed infrastructure, review the budget and approve the work. Construction, businesses, households, freight, utilities, services and finance advance on the shared simulation clock.
- The Layout tab offers 36 street patterns with actual candidate previews, seed, spacing, orientation and funded approval. In a district, City expansion offers directional growth, continuation, outer rings, corridors, satellites, infill and redevelopment. Save and revise optional future master plans, or connect new districts with different styles.
- In Sandbox, open City settings and choose an urban pattern to preview variants and apply it directly. Undo restores the previous layout and simulation.
- Neon Bay includes a seeded river survey, seven districts, protected parcels, grading, surveyed bridges, live diagonal corridors and funded flood recovery.
- After founding a settlement, open **Region** to authorize additional settlement plans and supply corridors. Both cities continue to simulate while you navigate between them. Town progression unlocks the research laboratory and launch pad; funded research and staffed operations enable orbital cargo and subsequent surveyed outposts. Offworld settlements use delivered supplies and life-support recycling, with native settlement licenses and species-specific supply requirements in the planetary prototype.
- Version 2 campaign saves retain all settlements, active journeys, regional and orbital cargo, and the local map views. Keep the same map size when loading. Version 1 Sandbox layouts remain supported; simulation snapshot schemas from development milestones before the current compatibility window may require starting a new managed game.

See [city simulation progress](docs/CITY_SIMULATION_PROGRESS.md) and [urban layout progress and benchmarks](docs/URBAN_LAYOUT_PROGRESS.md) for verified milestones, controls and current constraints.

## Surface roads

- Press B or click Roads. Click a highlighted segment, select two-way, two parallel lanes in one direction, one open lane, or Close road. Apply validates and updates the running network. Cars drain affected lanes in the old direction before reversing or closing them. A closed street retains the pavement with closure markings. Reopen it with Two-way. Reset all restores the original network. Undo, JSON and regeneration retain road settings. Old saves default to two-way streets.
- Press T or click Traffic for live occupancy per lane. Select a segment for vehicles / capacity in its two physical lanes. Blue means empty, green below 35%, amber below 65% and red at or above 65%. A cross marks a closed lane. Esc dismisses both tools. Start the simulation to receive live data.
- Classic Grid road changes use existing surface segments between junctions. Organic Neon Bay additionally supports surveyed curved routes and approved diagonal corridors. Express decks, ramps, the outer ring, roundabout arcs and rail remain fixed. Rust checks reachability in both directions before applying a layout. A* sees permitted directions and lane costs. Vehicles choose the available lane at entry based on their next turn and queue length.
- `crates/core/src/plan.rs` assigns stable segment IDs and validates the graph. `src/road-editor.ts` draws the overlay in one instanced draw. No road data is transferred per tick while both tools are closed.

## Architecture

- `crates/core/src/world.rs` owns seed derivation, lot selection and levels. `voxel.rs`, `buildings.rs` and `mesh.rs` turn the recipes into transferable geometry. `population.rs` owns resident arrays and simulation ticks. `rail.rs` handles footpaths, queues, timetables and passenger transfers. `src/transit.ts` draws the rail and highway infrastructure and interpolates simulation snapshots. `roads.rs` constructs directed links and runs A*. `traffic.rs` manages lane slots, signals, roundabout priority, queueing and detours.
- `crates/core/src/lib.rs` exposes a small C ABI to `src/engine.ts`. The JS side creates independent instances for world generation, mesh workers and each simulation. Rust owns all Wasm buffers. Read output immediately and copy arrays before sending them to another thread. Buffer views can become invalid after memory growth.
- `city.ts` maps Three.js colors and typed geometry buffers. `src/tiles.ts` handles the viewport, LOD, upload scheduling and disposal. `src/pool.ts` runs up to four workers. `src/population.worker.ts` schedules ticks at 10 Hz and transfers summaries and local vehicle snapshots.
- `main.ts`, `src/lighting.ts` and `traffic.ts` handle UI, camera, editing, saves, lighting, GLSL, smoke and vehicles. Keep graphical changes separate from core migration checks.
- `bench/reference-ts` is a frozen copy of the previous frontend and TypeScript workers used only for comparison. Keep it out of runtime imports. The original art pipeline was inspired by [Jonas Hietala's article](https://www.jonashietala.se/blog/2026/12/14/pixel_art_for_an_incompetent_artist/).

## Verification

Run Chrome benchmarks separately on an idle machine. The test scripts use installed Chrome via Playwright.

| Command | Coverage |
| --- | --- |
| `cargo test` and `cargo clippy --all-targets -- -D warnings` | Native Rust geometry checks and lints |
| `npm run lint`, `npm run unit`, `npm run build` | Frontend checks, Wasm tests and production build |
| `npm test`, `npm run test:large` | Browser interaction with the local server on 5194 |
| `npm run parity` | Compare old and new lot metadata, geometry bytes and six WebGL frames with vehicles disabled |
| `npm run compare` | Run archived Rust and traffic Chrome benchmarks sequentially, then a simulated day under Node |
| `npm run bench` | Sweep five map sizes without traffic |
| `npm run bench:100k`, `npm run bench:previous` | Current and pre-traffic Rust builds in Chrome |
| `npm run bench:day`, `npm run bench:stress` | One simulated day with local job preference or unrestricted random jobs |
| `node bench/planning-browser.mjs` | Planning areas, empty world, navigation and save/resume at 12 and 32 plots per side |
| `node bench/terrain-browser.mjs`, `node bench/terrain-performance.mjs` | Organic terrain survey, flood recovery planning and large-map rendering comparison |
| `node bench/campaign-browser.mjs`, `node bench/orbital-browser.mjs`, `node bench/planetary-browser.mjs` | Regional settlement switching, orbital assembly and native-license outpost founding |
| `node bench/urban-layouts-browser.mjs`, `node bench/sandbox-urban-browser.mjs` | Layout gallery, actual previews, master plans, direct application and undo |
| `node bench/urban-layout-seeds.mjs`, `node bench/urban-performance.mjs` | 7,200 seeded generations and 12–128 plot hybrid performance |
| `npm run test:roads` | Chrome road edits, undo, load, invalid plan rejection and reset on port 5194 |
| `npm run bench:lanes` | Chrome and a full simulation day with three edited segments and live lane data |

See [lane benchmarks](bench/LANES.md), [traffic results](bench/TRAFFIC.md), [migration results](bench/MIGRATION.md) and [historical TypeScript measurements](bench/RESULTS.md).


Kế hoạch 100 kiến trúc: [docs/KIENTRUC_100.md](docs/KIENTRUC_100.md) · [Bảng duyệt](docs/KIENTRUC_100.html)
