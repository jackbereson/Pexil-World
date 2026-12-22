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

Open the [Pexil World main menu](http://localhost:5194/) and choose New game to create a profile or resume an existing one. Managed profiles begin at an eligible planet-surface location selected by the player, with 144 playable plots and a reserved 128 × 128 territory. Cities earn and fund centered expansion through 24, 48, 64, 96 and 128 plots per side. Profile creation selects gameplay mode, city name, seed, difficulty and starting funds. Relaxed, Standard, Challenging and Custom configure incident frequency, damage severity, deterioration and finite milestone grants. Gameplay and event-group preferences belong to each profile. Direct links open [planning mode](http://localhost:5194/?mode=planning), [legacy Neon Bay](http://localhost:5194/?mode=planning&map=organic&size=32), [Sandbox](http://localhost:5194/?mode=sandbox), or the [100k stress scenario](http://localhost:5194/?size=128&population=100000&perf). Sandbox and diagnostic sessions support explicit map dimensions. Press P for diagnostics.

The dev and production scripts compile the Rust crate in release mode and stage the Wasm asset automatically. After editing Rust, run `npm run wasm` and reload the page. Run `npm run build` to produce a static site in `dist`. Serve the directory over HTTP with the application/wasm MIME type. Keep all hashed worker and Wasm assets together.

## Controls and saves

- Select the active world and region title in the HUD to open the main menu and resume the same session afterward. Settings has General (five saved interface themes), Graphic (automatic, full or half rendering resolution), Sound (audio availability) and Gameplay (saved PEXI advisor visibility and Building Damage preference). Turn off Building Damage to restore existing building condition and stop further deterioration. Exit game saves the current profile before ending the session. A single time control cycles Pause, 1×, 2× and 4×, and Undo is in the bottom toolbar. The fast-forward icon advances a day in a founded city.
- General offers Mars Colony, Cyber Neon, Terra Green, Retro Pixel and Orbital Command. The selected theme applies to the title menu, HUD, panels, advisor, controls, tooltips, charts, survey overlays and regional map chrome. The browser stores the choice independently of city snapshots. `src/themes.css` owns the shared colors, typography, radii and semantic status tokens, and `src/theme.ts` exposes the same palette to canvas and WebGL interface overlays.
- Drag to pan, scroll to zoom, use the focus icon to reset the camera. H hides the UI.
- Set a seed with the slider or randomize it with the dice button. Generate chooses a fresh seed if the number is unchanged.
- Click a plot to edit its type, floor count when supported, or lock state. Adjust density and floor limits in settings.
- Each profile keeps an independent version 2 simulation snapshot in IndexedDB, including its speed, city state, routes and regional campaign. Autosave runs every 15 seconds, after gameplay changes and before leaving through the menu. The HUD displays an autosave icon with a status indicator. Hover or focus the icon to see the current state and the last successful save date and time. The profile list includes the last saved city preview, population, treasury, progression, calendar, rules and last save time. Continue, rename, duplicate, export or delete a profile (deletion requires confirmation; exit the active profile first). Full-state backups include the profile rules; importing them into an active profile applies those settings after validation. Classic Sandbox version 1 layout import remains supported at the same map size. PNG export waits for pending geometry to finish.
- Traffic defaults to six residents per plot. Use `?population=0` to disable it or `?size=128&population=100000&perf` for the benchmark city. Generating a new Sandbox layout or importing a version 1 layout initializes a census. Version 2 restores the saved census, clock, balances and active journeys. Lot edits and live road undo preserve the running census.
- Cars follow simulated trips. Up to 128 vehicles near the camera use the original instanced models. Pause freezes the current view. Express spans use the road graph and rise above the surface streets.
- Press R or click Metro to follow a worker through the station, train and final walk. On the 12 × 12 map, lines A and B connect via line C at A2–C3 and B2–C1. Passengers walk across the station bridges and queue again for each connection. Pedestrians wait for a walk signal at the curb. All approaches yield through the crossing and clearance interval. Four two-way ramps let cars move directly between express decks. P shows passenger transfers, jobs reached after transfers, crosswalk entries, vehicle yield ticks and ramp entries. The default map starts 400 simulation ticks into the day for populations up to 3,000. Trains carry up to 36 passengers. Boarding, alighting and pay are driven by the worker simulation.
- Generate applies the river branch to unlocked plots. Loading an older map preserves its existing lot types.

## City and campaign planning

- Open **Galaxy → Military** or **Sector Map → Territory**. Click a sector label or use the arrows, send the scout and run the simulation. The scout reveals nearby sectors on arrival. Send the task force to claim a charted neutral sector. Orders use simulation ticks and survive saving, switching cities and reloading. The first order starts rival expansion. Exploration distinguishes live sensors, last reports and unknown sectors. See [Frontier rules](docs/CITY_SIMULATION_PROGRESS.md#galaxy-frontier).

- City Overview combines PEXI recommendations, Quick Build, current service and utility shortages, and shortcuts to Plans, Budget and Layers. A recommended or quick-build action prepares an actual assessed proposal for approval. Advanced planning remains available, and panels and option galleries scroll continuously.
- Capture or draw a planning area, select an objective, assess the proposed infrastructure, review the budget and approve the work. City, settlement and district names have a Random button. Numeric sliders show their current values and limits. Construction and regional founding budgets, borrowing, repayment, and paid cargo quantities respect the applicable available funds. Construction, businesses, households, freight, utilities, services and finance advance on the shared simulation clock.
- The Layout tab offers 36 street patterns with actual candidate previews, seed, spacing, orientation and funded approval. In a district, City expansion offers directional growth, continuation, outer rings, corridors, satellites, infill and redevelopment. Save and revise optional future master plans, or connect new districts with different styles.
- In Sandbox, open City settings and choose an urban pattern to preview variants and apply it directly. Undo restores the previous layout and simulation.
- Neon Bay includes a seeded river survey, seven districts, protected parcels, grading, surveyed bridges, live diagonal corridors and funded flood recovery.
- After founding a settlement, open **Region** or **Planet** and choose an unclaimed surface point to establish another city. Settlements have independent territorial limits and continue to simulate while you navigate between them. Town progression unlocks the research laboratory and launch pad; funded research and staffed operations enable orbital cargo and subsequent surveyed outposts. Offworld settlements use delivered supplies and life-support recycling, with native settlement licenses and species-specific supply requirements in the planetary prototype.
- Use the bottom-right map dock to switch between City, Region, Planet, Star System, Current Sector, Sector Map and Galaxy. The left overview follows the selection. Use **Browse destinations** to find planets or celestial objects, **Back** to retrace a view and **Home city** to return to the active settlement. Expand **Settlement statistics** in Region or **Space program** on eligible local maps for more controls.
- Version 2 campaign saves retain independent settlement dimensions, active journeys, regional and orbital cargo, and local map views. Managed profiles reopen at the active settlement's saved size, including mixed-size backup imports. Version 1 Sandbox layouts remain supported at their original map dimensions; simulation snapshot schemas from development milestones before the current compatibility window may require starting a new managed game.

See [city simulation progress](docs/CITY_SIMULATION_PROGRESS.md) and [urban layout progress and benchmarks](docs/URBAN_LAYOUT_PROGRESS.md) for verified milestones, controls and current constraints.

Open the **Events** bell in the city header for the searchable overview and history, or click an icon below the bell to open all incidents of that type. Badges show how many incidents share an icon. Surveyed cities support deterministic flood forecasts, automatic floods and funded recovery. Seasonal weather changes actual road movement, utility needs and wellbeing. The initial later-phase panels include surveyed earthquakes and landslides, transit and healthcare pressure, commissioned venue sessions, finance, freight and colony life support. Critical-event pause stops on the authoritative event tick. PEXI links to existing emergency and repair workflows. See the [world events roadmap](docs/WORLD_EVENTS_AND_SOCIAL_SIMULATION_PLAN.md) and [event panel concepts and implementation status](docs/WORLD_EVENT_PANELS_DESIGN.md) for the full catalog and remaining phase work.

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
| `node bench/theme-browser.mjs` | Shared theme switching, palette previews, saved preference and regional HUD |
| `node bench/profile-browser.mjs` | Profile creation, difficulty and options, map size, independent settings, profile management, autosave and resume |
| `npm run parity` | Compare old and new lot metadata, geometry bytes and six WebGL frames with vehicles disabled |
| `npm run compare` | Run archived Rust and traffic Chrome benchmarks sequentially, then a simulated day under Node |
| `npm run bench` | Sweep five map sizes without traffic |
| `npm run bench:100k`, `npm run bench:previous` | Current and pre-traffic Rust builds in Chrome |
| `npm run bench:day`, `npm run bench:stress` | One simulated day with local job preference or unrestricted random jobs |
| `node bench/planning-browser.mjs` | Planning areas, empty world, navigation and save/resume at 12 and 32 plots per side |
| `node bench/terrain-browser.mjs`, `node bench/terrain-performance.mjs` | Organic terrain survey, flood recovery planning and large-map rendering comparison |
| `node bench/weather-vfx-browser.mjs`, `node bench/world-events-browser.mjs`, `node bench/geological-events-browser.mjs`, `node bench/industrial-explosion-browser.mjs` | Seeded weather, zoom and pause behavior, fire, geological damage, industrial blast, fractured structures and rigid-body rubble |
| `node bench/campaign-browser.mjs`, `node bench/orbital-browser.mjs`, `node bench/planetary-browser.mjs` | Regional settlement switching, orbital assembly and native-license outpost founding |
| `node bench/urban-layouts-browser.mjs`, `node bench/sandbox-urban-browser.mjs` | Layout gallery, actual previews, master plans, direct application and undo |
| `node bench/urban-layout-seeds.mjs`, `node bench/urban-performance.mjs` | 7,200 seeded generations and 12–128 plot hybrid performance |
| `npm run test:roads` | Chrome road edits, undo, load, invalid plan rejection and reset on port 5194 |
| `npm run bench:lanes` | Chrome and a full simulation day with three edited segments and live lane data |

See [lane benchmarks](bench/LANES.md), [traffic results](bench/TRAFFIC.md), [migration results](bench/MIGRATION.md) and [historical TypeScript measurements](bench/RESULTS.md).


## Building catalog

After founding a city, open **Buildings** and filter by function, building era, architectural style or name. The 187 entries include the original 137 choices and 50 new designs: 48 residential, commercial, industrial and civic designs across Settlement, Town, City and Metropolis, plus a neighborhood substation and municipal water tower. Ordinary development selects architecture from the earned city stage and requested density. Iconic futuristic landmarks require Metropolis progression; previously commissioned architecture retains its identity. Research and launch facilities still require Town progression, and life-support facilities are available in colonies.

Select a district and choose its architecture preference in Buildings. The preference applies to newly commissioned ordinary buildings and is saved with the city. Sandbox City settings offers four building-era generators on the same seeded street grid, plus the original futuristic generator. The Sandbox plot editor can select any catalog entry.

Ten campus designs occupy complete 2×1, 2×2 or 3×3 parcel rectangles where space permits. A single funded approval reserves every required parcel and commissions the individual campus components. Components respect existing rights of way. Earlier concept models retain their compact parcel-scale geometry. Building wear follows the authoritative condition measurement, and repair restores the visual finish.

The architectural identity survives funded construction and full-state saves. The existing simulation roles drive building use, availability and construction costs. Transport-themed buildings use their labeled workplace, freight or amenity roles; their proposed new transport modes and special animations are future work.

Regenerate catalog and density thumbnails from the actual voxel mesh recipes with `node scripts/render-build-templates.mjs --architecture` and `node scripts/render-build-templates.mjs` against the local server on port 5194. Run `node bench/architecture-era-browser.mjs <output-directory>` for the four fixed-seed daytime and nighttime Sandbox review scenes and importable layouts.

Kế hoạch 100 kiến trúc: [docs/KIENTRUC_100.md](docs/KIENTRUC_100.md) · [Bảng duyệt](docs/KIENTRUC_100.html)

### Orbital station

From a founded city, open the orbital map, select Earth Orbit and zoom into the deck. Launch or expand the station through the construction review. Use Overview to inspect installed capacity, the limiting utility, the paying settlement and pending assembly. See the [station implementation record and roadmap](docs/ORBITAL_STATION_COLONY_PLAN.md).
