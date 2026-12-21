# PixelCity · Universal Map Implementation Plan

**Delivery decision, December 21, 2026.** Follow the [integrated map and terrain plan](MAP_AND_TERRAIN_DELIVERY.md) for sequencing, camera transitions and release gates. The UMAP identifiers and detailed tests below remain in force.

**Design proposal · UMAP 0–8.** Scale limits, camera parameters and performance budgets are implementation targets to be measured during each phase. This roadmap extends [Planetary 4X](PLANETARY_4X.md), [city simulation progress](CITY_SIMULATION_PROGRESS.md), [urban layout and expansion](URBAN_LAYOUT_AND_EXPANSION_IMPLEMENTATION_PLAN.md) and [Neon Bay terrain](NEON_BAY_PLAN.md).

## 1. Goal and current local implementation

Scroll continuously from a voxel building in Neon Bay to its city, neighboring settlements, the curved horizon, a rotating planet, the planetary system, the stars in the current sector, adjacent sectors and the entire galaxy. Reverse the journey to reach any surveyed destination and its actual settlement. Follow a real shipment from production through terrestrial and orbital ports to the receiving city. All levels share the campaign clock and simulation state. Camera motion preserves existing residents, trips, projects, balances, cargo, selection and approved orders.

### Local runtime update, December 21, 2026

The normal campaign workflow now opens the WebGL Universal Map through the Region button or an outward wheel gesture at minimum city zoom. The original flat region, circular Terra and mixed survey canvas have been removed. The historical baseline below records the state before this change. The current local Rust snapshot version is 22. The map adds optional presentation metadata to v2 backups and does not change the simulation schema.

| Phase | Implemented locally | Remaining validation or work |
| --- | --- | --- |
| 0 | Stable campaign IDs, legacy load tests and deterministic atlas queries | Full comparable pre-change performance baseline and exact parcel round-trip |
| 1 | Wheel and pinch targeting, contextual panels and parcel projection into the editor | Verify more off-center samples and physical touch devices |
| 2 | Adaptive terrain tiles, shared city ground and integrated natural cover | Verify lighting, dense cities and additional surveyed boundaries |
| 3–5 | Nested camera transitions, shared sector and galaxy frame, selection, view export and reload | Uncharted systems have no playable surface. See the [V1 integration record](MAP_AND_TERRAIN_DELIVERY.md#local-integration-record-december-21-2026). |
| 6 | Commissioned roads, project outlines, routes, deliveries and missions at applicable scales | Full strategic filters and end-to-end shipment inspection |
| 7–8 | Bounded footprint grids, pooled geometry workers, scene eviction and local Chrome checks | Extended memory and simulation benchmarks, touch hardware and release playtesting |

The read-only `campaign_footprints` query includes background cities. Distant settlements use a bounded overview; grids larger than 32 × 32 retain the tallest structure per bin unless selected for full-grid inspection. On approach, the selected city uses the existing editor's parcel geometry when available and streams missing parcels through the city geometry worker. Classic cities include their vacant parcels and the same static transport infrastructure. Their perimeter highway and access roads share the City and Region ground shader. The close-detail window supports all parcels through 32 × 32 and up to 1,024 parcels around the landing point on larger maps. It stays warm during wheel reversal. On city entry, compatible preview geometry seeds the editor's bounded upload queue. The editor validates the full geometry inputs before adoption and generates changed or missing parcels normally. The camera handoff does not depend on completion of the regional terrain stream. The panel always uses full campaign totals. A saved design is reused when available. A previously unvisited city can use a role-based model until the editor resolves its architecture. Queued, active and blocked work appears as outlines. A site guide represents a possible location and does not commit a development plan.

Chrome on localhost port 5194 exercised wheel-only inspection of empty terrain and Prism Coast, immediate reversal, entering Neon Bay, switching to a developed Prism Coast, all seven levels, two known sectors, campaign export and reload, orbital delivery, colony licensing and isolated profile reload. A paused 12 × 12 descent at 1440 × 980 sampled 57 animation frames at 16.7 ms median and 16.8 ms p95. Separate 32, 64 and 128 smoke checks covered empty-site inspection and return to the founded city. These samples do not establish sustained performance. One campaign run timed out waiting for trade controls. The isolated rerun passed. A reported invalid user snapshot could not be reproduced from the available fixtures.

### Historical baseline before implementation (December 21, 2026)

- City progress records implemented M0–M8, including organic Neon Bay terrain, paid construction, households/businesses, freight, utilities, services, finance, regional and offworld campaign workflows. Urban progress records the implemented 36-pattern catalog and city expansion/master plans. Current local architecture catalog, profile/autosave, theme and PEXI work is also present. Use these running systems as dependencies and rerun relevant tests in UMAP 0.
- **Actual map renderer:** `src/campaign.ts` defines `MapScale = "city" | "region" | "planet"`. `RegionalMap.draw` paints the flat synthetic river/coast region in Canvas 2D, or clips the same relief into a circle alongside Earth orbit, Moon, Mars, Tide Garden and Stone Ring. The city has its own Three.js renderer and local zoom.
- **Actual UI/entry points:** `main.ts` owns `openRegion`, `closeRegion`, `syncRegion`, `renderRegion`, `regionSelect`, campaign polling, canvas picking, Region/Planet buttons and `campaignViews` indexed by city ID. `index.html` contains `regionalCanvas`, `regionalPanel`, location picker, founding, city entry, corridor, trade, shipment, lab, launch, support, license and return controls. Offworld selection currently activates the legacy `planet` view. The global Worlds/profile control and save workflow are separate established entry points.
- **Actual simulation:** `crates/core/src/campaign.rs` owns `Location` IDs and positions, commissioned settlements, offscreen full `Population` instances, routes, deliveries, funded founding, research/launch and missions, supplies, survey flags, licenses and colonies. `World` is currently the enum `EarthOrbit`, `Moon`, `Mars`, `TideGarden`, `StoneRing`; Terra is the terrestrial origin. `campaign_state`, `campaign_switch`, `campaign_found`, corridor, trade, mission and license commands already exist. `src/population.worker.ts` handles authoritative city switching. The current Rust snapshot schema checked in `lib.rs` is **20**; the outer full-state format is v2, with separate v1 Sandbox layouts and supported migrations.
- **Existing evidence:** progress records previously verified regional switching, funded construction, shared-clock conservation, staffed orbital assembly, cargo, native licenses, colony supply and snapshot replay. Relevant existing scenarios are `bench/campaign-browser.mjs`, `bench/orbital-browser.mjs`, `bench/planetary-browser.mjs`. These are historical test results, so rerun current local workflows and benchmarks before implementation rather than assuming past passes still hold.
- **Standalone visual concept:** `concepts/planet/` uses a procedural voxel cube-sphere, sample cities, orbit, atmosphere, lighting and five surface zoom detail stops. It informs camera and art design. Its fictional world and simplified buildings serve only as visual samples; production uses actual saved terrain, architecture and settlements. At baseline, the Universal Map was separate from the game runtime.

## 2. Seven semantic map levels

| Level | UI | Scene and progressively loaded detail | Player decisions and data |
| --- | --- | --- | --- |
| L1 | City | Current isometric voxel roads, buildings, terrain, vehicles and residents; street, block and whole-city zoom | City editor, construction, mobility, services, economy and planning |
| L2 | Region | Surface tiles, real city footprints, coastlines, rivers, mountains, settlement markers, terrestrial corridors | Survey, founding, expansion, regional corridors, freight and budgets |
| L3 | Planet | Rotatable 3D globe, continents, oceans, poles, atmosphere/clouds when compatible, illumination and nearby orbit | Select landing regions, survey hazards/resources, settlement and transport overview |
| L4 | Star System | Host star(s), planets, moons, orbital stations, belts, actual flight paths and focusable bodies | Research, survey, launch, cargo, orbit and landing operations |
| L5 | Current Sector | Individual systems within the selected sector, discovery fog, interstellar routes and gates when supported | Explore systems, select systems/outposts, inspect interstellar supply and access |
| L6 | Sector Map | Multiple adjacent sectors, stable boundaries, aggregated routes and ownership where implemented | Compare sectors, allocate transport and capacity, overview of trade and diplomacy |
| L7 | Galaxy | Seeded galactic disk, core and spiral arms, density fields and sector clusters | Campaign-wide exploration, aggregate economy, control, strategic objectives and drill-down |

L5 shows the stars/systems within a sector. L6 shows the sectors themselves. Moons, orbital stations, belts and multi-star/rogue bodies are catalog targets inside appropriate levels. Gas giants have compatible orbital sites and atmospheric environments.

```mermaid
flowchart TD
    G[Galaxy · L7] --> S[Sector Map · L6]
    S --> C[Current Sector · L5]
    C --> H[Star System · L4]
    H --> P[Planet · L3]
    P --> R[Region · L2]
    R --> Z[City · L1]
```

### Continuous view scale and surface sublevels

| Level | Proposed horizontal span near focus | Local units |
| --- | --- | --- |
| City | 0.05–10 km equivalent, finalized from existing parcel scale | Existing editor coordinates / meters equivalent |
| Region | 10–2,000 km | km, geographic coordinates |
| Planet | 2,000 km to several body diameters | Body-relative coordinates, km |
| Star System | Several body diameters to approximately 100 AU | km, AU |
| Current Sector | Approximately 5–100 light-years, including a transition from system scale | Light-years |
| Sector Map | 100–5,000 light-years | Sector grid, light-years |
| Galaxy | 5,000–100,000 light-years or generated galaxy dimension | Light-years, normalized positions |

The semantic levels overlap on one logarithmic zoom axis. Use smooth nonlinear scale mapping across large unit gaps; tailor boundaries to body sizes and screen-space error. The concept's Planet → Continent → Region → City → Street stops are **detail sublevels of L3–L1**. Actual surface descent must reveal increasing terrain tessellation, landmarks, settlement footprints, roads and individual game buildings, with smooth perspective/tilt and stable geography. Finalize the parcel-to-geographic scale before UMAP 2 without changing stored city topology, economic costs or vehicle speed. Marker sizes can be exaggerated for readability, while meaningful distance and ETA come from authoritative simulation.

## 3. Camera, navigation and scene transitions

- Wheel, trackpad, pinch, +/- controls and a level slider set the same continuous log-distance target. Interpolate camera position, orientation, projection and altitude using real frame time, bounded acceleration, interrupted flights and reversals. Anchor zoom on terrain/sphere/target beneath the cursor; keep focus when no object is hit. Orbit at far scales; near the surface, pan relative to the tangent frame with altitude-scaled sensitivity.
- At each adjacent boundary, prewarm required scene/tiles, align identical focus landmarks and overlap the scenes. Blend geometry/labels and coordinate frames, preserving the visual footprint from city to globe to system and back. Smoothly change from the current isometric camera to perspective/globe and back around common control points. Target a 250–600 ms blend when ready, with longer controlled flights across large scale differences. Apply approximately 10–15% hysteresis at LOD boundaries and support immediate reversal.
- Provide level breadcrumbs `Galaxy / Sector / System / Planet / Region / City`, searchable destinations, selection, Back/Home, bookmarks and a meaningful scale bar. Double-click a marker to fly to it. Persist recent camera pose, layers and selection per stable location ID. Back restores that view; ordinary wheel zoom preserves the current focused route.
- View transition state includes target address, navigation revision, camera pose, relevant worker requests, authority switch and picking. While loading, keep a coarse valid source/target scene instead of a blank screen. Cancel/discard stale results. City commands become available only when the destination is acknowledged as active by the worker. Preserve approved work and pending previews; revalidate stale plans before applying. Recover to the last valid view on failure. Escape interrupts flights; UI has input priority over canvas; reduced motion uses shortened controlled transitions.
- Zoom into undeveloped/unsurveyed land reveals appropriate terrain or discovery state with valid Survey/Found actions when allowed. A camera operation never creates a city, advances the campaign clock, fills a stockpile or spends funds.

## 4. Universe data, coordinates and world generation

Authoritative hierarchy: Galaxy → Sector → System → Body → Region → Settlement. Each sector has unambiguous spatial bounds; a system owns stars, bodies or orbital objects; bodies have geographical regions or compatible orbital sites. City retains its current street graph, parcels and population.

| Record | Required data |
| --- | --- |
| GalaxyId / SectorId | Seed, generator version, coordinates/bounds, adjacent sectors, discovered children |
| SystemId | Parent sector, position, stellar/body catalog, intersystem link IDs |
| BodyId | Parent system/orbit, body type, radii, environment, orbit/rotation, survey state |
| RegionId | BodyId, geographic bounds, tile IDs, compatible landing/settlement candidates |
| SettlementId / CityId | Existing persistent city ID, region/orbit address, local transform, environment, status |
| RouteId / MissionId | Source/destination addresses, actual legs, schedule, payload, capacity, cost and state |

IDs derive deterministically from a versioned seed plus spatial address or are allocated once for player-created objects. Renaming does not alter ID. Validate hierarchy, uniqueness, bounds, reachability and access at Rust command/query entry points. Persist metadata of discovered/settled objects and player modifications; regenerate immutable background by stored generator version. Preserve known locations when generator algorithms evolve.

- Universe position uses f64 local coordinates (sector-grid integer position + f64 offset; systems in AU/km; body geographic coordinates and elevation). Each Region holds an explicit tangent frame for the existing city coordinate system. City editor scale stays unchanged. For rendering, subtract a camera-relative f64 origin before uploading Float32 geometry. Select near/far planes and rebase thresholds per view. Picking/routes share these transforms; test extremes and round trips.
- Planet surface uses six cube-sphere faces with deterministic quadtree tiles keyed by `(BodyId, face, depth, x, y, generatorVersion)`. Height, biome, coastline and progressively finer detail derive from a common source. Ensure edge/corner ownership, tile seams, poles and antimeridian. Map actual surveyed/commissioned city terrain and footprints onto the surface. Use skirts/stitching or equivalent adjacent-LOD edge strategy.
- Generate Galaxy → Sector → System → Body → Region from independent derived seeds. Begin with fixed legacy mappings for Earth orbit, Moon, Mars, Tide Garden and Stone Ring; keep terrestrial origin Terra and existing city/mission IDs, elapsed/due times, cost, stocks and licenses. Introduce the rest of the universe catalog around these facts. Initially support Terra, Moon and Mars environments and visual styles for the two existing interstellar destinations; expand following the 20 proposed environment types in Planetary 4X. Gas giants and stations use compatible orbital locations.
- Initial catalog test scope: one galaxy, 64 sector IDs; 8 sectors in representative medium fixtures, 8–32 systems per sector with 2–12 bodies/system plus compatible orbit nodes. Stress query/visualize 256 sectors × 64 systems = 16,384 systems. Generate/query lazily. Active-city simulation limits require independent measurement; catalog size does not imply that all systems/cities have ongoing detailed simulations.

## 5. Rendering and streaming

Use the established procedural isometric voxel/pixel-art identity. The globe and regional surface maintain terraced relief, climate-specific palettes, water/ice, cloud/atmosphere where compatible. Near the surface, actual building catalog identity, street topology, traffic and terrain become visible. Use the concept for appearance and camera tests while authoritative geography and city meshes supply production content.

| Level | Renderer and fallback |
| --- | --- |
| L1 | Existing Three.js city tile/mesh workers, instanced geometry and traffic; real footprints and coarse blocks when distant |
| L2 | Terrain quadtree, water/coasts/relief, city footprints and real regional corridor polylines; clustered markers farther away |
| L3 | Cube-sphere globe, climate tiles, sky/atmosphere and day/night; whole coarse globe available while visible regions refine |
| L4 | Low-LOD body meshes, orbit and flight lines; focused body's terrain refines progressively |
| L5 | Instanced star/system markers, spatial index, discovery state and interstellar connections |
| L6 | Sector shapes/boundaries, aggregated markers and route bundles |
| L7 | Seeded galaxy core/spiral density field, sector clusters and aggregate information |

- Choose LOD by screen-space error, not only a zoom threshold. Preserve overlap/hysteresis and unload distant detail using frustum/horizon culling. Preload destination data in the direction of travel. Coarse fallback stays usable while refined tiles load; crossfade progressively to avoid visible gaps and hard texture changes.
- Use bounded map tile/mesh jobs in existing or separate worker pool, independent from 10 Hz simulation. Each result carries key, generator/data version and navigation revision. Copy Rust-owned buffer views before invalidating calls/transfers. Main thread installs relevant results, budgets GPU uploads, discards stale results. Weighted LRU cache has measured CPU/GPU byte limits and pins current/next tiles; dispose owned geometry, texture and material when evicted/profile exited. Overlap at most two adjacent detailed scenes.
- Keep smooth log camera motion even under loading pressure; use asynchronous mesh generation, adaptive render resolution where measured useful, reduced LOD under load, and stable zoom behavior. Separate simulation tick from rendering. Instancing, clustering, route bundles and spatial picking avoid creating every star/ship/city as a full mesh. Decorative starfield has no selectable game objects.
- Respect saved UI themes, pixel-art palette, city silhouettes, selection and warning contrast. Display the actual commissioned geometry, architecture and live city motion at street level, rather than the standalone concept's fictional sample towers/static cars.

## 6. Mandatory replacement of all old campaign map screens

The three current legacy screens must be removed from normal gameplay as Universal Map is delivered. Replace the shared Canvas 2D `RegionalMap` renderer and its disconnected scale switches with the 3D controller and contextual campaign panels. The production visuals must use the existing real campaign, including the four original home sites.

| Current legacy screen | Production replacement | Mandatory cutover |
| --- | --- | --- |
| **NEON BAY REGION** — flat rectangular river/coast relief with Neon Bay, Prism Coast, Iron Ridge and Sunreach dots | L2 regional 3D terrain, real geography, buildings/settlement footprints, access/corridors, selected status and founding availability. Pan/zoom to L1 City or L3 Terra | UMAP 1 controller and real actions; UMAP 2 final aligned terrain and visual replacement |
| **Terra circular map** — synthetic land clipped to a circle, place markers, Earth orbit dot | L3 true rotatable voxel Terra globe with continents/relief/atmosphere and real geographic positions of the original settlements; Earth orbit actual node connected to L4 | UMAP 2 replaces circular Terra draw and old Region/Planet switching with continuous zoom |
| **PLANETARY & INTERSTELLAR SURVEY** — fixed gradient circles for Terra, Moon, Mars, Tide Garden and Stone Ring | L4 3D system with star, Terra, Earth orbit, Moon, Mars and orbital/mission lines; L5 real star-system markers with Tide Garden and Stone Ring; L6/L7 broader navigation. Every body has appropriate environment, survey status and compatible landing/orbital view | UMAP 3 near bodies/system; UMAP 4 existing interstellar destinations; UMAP 5 final legacy overview and renderer retirement |

### Legacy workflow migration

1. Map existing UI routes (`regionTool`, `regionScale`, `planetScale`, `regionLocation`, `regionEnter`, `regionReturn`) and canvas picking to the shared controller and stable IDs with shortcuts to relevant levels. Breadcrumb and search supplement these shortcuts. Return to active city restores its camera and selection. Reuse `campaign_switch` acknowledgment and `campaignViews`. The existing Worlds/profile menu retains its profile/save behavior; distinguish changing the camera target from changing the game/profile.
2. Move working `regionalPanel` controls into appropriate contextual views: L2 site founding, specialization, city summary, corridor and supply contract; L3 landing/survey, actual population/resource info; L4 research and launch readiness, actual mission destinations/payloads, life support and cargo; L5 interstellar survey, native license and mission status. Keep global time, pause/speed, PEXI, balances and autosave HUD working through all levels. Preserve readiness and valid budgets in the existing commands.
3. Every migrated panel gets real resident count, treasury, housing, jobs, material, projects, subsequent deliveries, research points, lab staffing, launch readiness, orbital supplies, licenses and species from the current campaign/management report. Routes/ships represent actual mission ID/status/progress. Retain accessible selection of each original site, available and occupied status, route direction and actual funded actions.
4. Assign authoritative geographic addresses to Neon Bay, Prism Coast, Iron Ridge and Sunreach. Map Terra, orbital nodes and all legacy destinations to stable body/system IDs. Preserve commissioned cities, urban terrain/graph, saved selections, native licenses, stocks, shipments, and remaining ETAs during migration. No regeneration of established city layouts.
5. Use an internal incremental release switch until each replacement's acceptance gates pass. At UMAP 5 remove obsolete legacy `RegionalMap` draw/pick logic, synthetic rectangular/circular rendering, fixed gradient body locations and superseded UI mode state/events. Retain legacy save readers and current simulation contracts. Audit every normal map entry/fallback so a player never encounters any of the three legacy screenshots after cutover. Provide appropriate coarse 3D fallback during load.

### Required before/after cutover evidence

- Capture matched images of all three legacy views and their new equivalents. Demonstrate City→Region→Terra→System→Sector and return by wheel and explicit shortcuts; review Moon/Mars as focusable 3D bodies and Tide Garden/Stone Ring in correct systems.
- Run existing campaign fixtures through both reference and replacement workflows: select original sites; authorize founding and reject invalid founding; commission corridor; reserve/dispatch/deliver regional freight; switch live cities; research, staff launch pad and approve real mission; land, resupply and recover colony life support; license and found permitted offworld location. Compare identical city/mission IDs, funds, stock, trips, projects and shared clock, with old camera behavior mapped into new contexts.
- Validate mid-trip, mid-project and mid-mission save/load at all levels, legacy v2 view migration, v1 Sandbox, profile isolation, pause/speed, HUD/PEXI, camera restoration and current contextual command availability. Legacy offworld `planet` view resolves its saved destination rather than always opening Terra. Verify no remaining legacy visual or broken action in the playable flow.

## 7. Simulation, data contracts and module ownership

Rust/Wasm owns world generation, addresses, simulation, progression, cargo, licensing, ownership and validation. TypeScript owns presentation, input, transitions and worker orchestration. Begin with existing reports/commands and introduce generalized catalogs as the phases require them.

| Module | Responsibility |
| --- | --- |
| `crates/core/src/campaign.rs` | Reuse existing campaign rules and financial operations; stable endpoint lookup, legacy mapping |
| New Rust `universe` module (UMAP 3+) | Versioned hierarchical catalog, spatial query and deterministic generation using current world/terrain logic where appropriate |
| `crates/core/src/lib.rs`, `src/engine.ts` | Compact Wasm ABI for bounded queries/validated commands |
| `src/residents.ts`, `src/population.ts`, `src/population.worker.ts` | Typed revisioned queries/report and existing active-city acknowledgment; shared clock and bounded scheduling |
| Proposed `src/universal-map/` | Camera, transitions, renderer scene adapters, picking, layers, stream/cache and level state |
| `src/tiles.ts`, mesh workers | Existing viewport culling, city tile LOD and upload/disposal behavior |
| `src/campaign.ts`, `main.ts`, `index.html`, `style.css` | Replace legacy renderer and navigation integration; preserve real command and panel behavior; composition in main |
| `src/profiles.ts`, save workflow | Profile view metadata, migrations, load/autosave |

Proposed query contracts (finalize names and types using current conventions):

- `map_children(parentId, bounds, cursor, limit)`: validate scope, authorization and paging; return catalog child IDs and version.
- `map_summary(scopeId, layers, sinceRevision)`: authoritative tick/revision, summary or delta; full report upon first request or revision gap. Initial map polling 1–5 Hz with priority events, separate from camera display refresh.
- `map_surface_tile(bodyId, face, depth, x, y, version)`: bounded tile source for geometry workers, using shared authoritative terrain and known scene modifications.
- Existing campaign commands and compatible extensions: validate entity, reachability, rights, funds, quantity/capacity, material/crew and plan revision in Rust. Retry stale reads, not non-idempotent economic operations.

Keep one clock and the current full offscreen populations through UMAP 1–6. Outer map selection is separate from the active editable city. UMAP 7 profiles and may add bounded distant batch/event scheduling only when tests prove parity for jobs/residents, cash, material/stocks, active shipments, trips, projects and snapshot replay; otherwise retain detailed simulation with measured limits. Aggregate actual descendants exactly once and separate in-transit cargo from on-hand. A high-level route overlay represents the same authoritative RouteId and MissionId throughout its surface/orbit/interplanetary/interstellar legs, not extra traffic. Show route ETA, port capability, rights and cost based on campaign data. Deeper 4X gameplay and environment catalog expansions remain governed by their roadmap. Preserve Sandbox direct edits and undo; show universe context in Sandbox only when an appropriate seed/view has been defined; activate campaign actions only in supported modes.

## 8. Save compatibility and recovery

- UMAP 0 records current full-state v2/schema 20 fixtures with multiple cities, old view metadata, journeys, native licenses, mid-flight supplies and mid-construction projects plus v1 layout and supported legacy fixtures. Inspect `snapshot_load` and supported migrations at the implementation phase that changes schema. Decode and validate into temporary state before replacing active data; reject malformed/out-of-bounds IDs, incompatible versions or corrupted snapshots atomically.
- Version presentation metadata separately where appropriate. Map legacy `city`→L1, `region`→L2, `planet`→correct L3/L4/L5 address derived from `regionSite` and World mapping (default Terra L3 only when no valid subject). Save focus ID, projection/local pose, log-scale, selected layers and per-place view memory. Save a coherent committed pose during transition. Requery/reconstruct coarse view on restore; keep mesh and pending request caches out of saves.
- Migrate World endpoint identities one-to-one and persist generator version/seed and legacy mapping. Retain existing city IDs, survey and license state, treasury, stocks, mission IDs, payload/ETA, active journeys and established terrain/parcel data. Do not invent new flight cost or duration for previously saved missions. Keep all supported v1/v2 and legacy Rust snapshot paths working.
- Restore authoritative clock/state before enabling commands; a broken/unknown saved view address falls back to active city. Preserve existing bounded snapshot behavior and IndexedDB quota/profile isolation; measure actual data growth, report load errors without mutating active state.

## 9. Phase roadmap and acceptance gates

Each phase is a complete, testable vertical slice, independent of the P0–P6 gameplay milestone names. UMAP 1–5 establish the seven levels and replace existing visuals; UMAP 6–8 expand layers, scale and quality.

### UMAP 0 · Baseline, coordinate contract and fixtures

- Recheck current running game and local implementation, including architecture, profile/autosave, PEXI, campaign and urban expansion changes. Record baseline Chrome screenshots for City and all three legacy screens. Measure release Wasm/Chrome at 12/32/64/128 plots and the 100k resident / 3,600 tick workload; capture multi-city, launch, cargo and legacy save fixtures.
- Finalize parcel-to-geographic scale, authoritative terrain mapping, identity mapping for existing World destinations, camera/scene interface and shared landmark projection. Prototype alignment, round-trip and legacy migration tests.
- **Gate:** current local command outcomes and relevant test state recorded; fixture replay works; coordinate round-trip ≤0.01 parcel or stricter precision appropriate to editor. Identify any pre-existing failures explicitly.

### UMAP 1 · City–Region (L1–L2)

- Shared semantic camera controller, log zoom, cursor anchor, overlap, breadcrumb, Back/Home, view revision/picking, memory, city adapter. Replace City/Region entry flow with new Region surface/settlement view driven by real campaign IDs, summaries, roads and available actions.
- Begin coordinate-aligned region terrain and select/switch actual city with acknowledgment. Keep funded founding, planning, corridor contracts and supply commands accessible.
- **Gate:** 50 zoom cycles, reverse during transition, select/switch two live cities and back, restore view/selection, pause/speed, run parity independent of view. No editor applied to wrong city and relevant campaign/Sandbox saves/tests pass.

### UMAP 2 · Planet globe and surface LOD (L2–L3)

- True Terra cube-sphere tranches plus seeded environment, geographically aligned terrain tiles, day/night, atmosphere, rotation, actual four home-region markers, routes and focus. Finish the 3D Region replacement and remove flat rectangle and circular Terra rendering from normal gameplay.
- Implement smooth L1↔L2↔L3 perspective/LOD improvement through continent, region, city and street (actual city mesh). Fog/survey and parent tile fallback. Maintain existing surveyed terrain footprints. Provide body-style groundwork for Moon/Mars.
- **Gate:** same landmarks aligned across City↔Region↔Terra; test seams, poles, antimeridian, alignment and coarse fallback; no holes or visual jumps in camera capture. Existing site selection, founding, return and save restoration across globe/region work.

### UMAP 3 · Star System and near bodies (L3–L4)

- Follow the [V3 celestial object plan](CELESTIAL_OBJECTS_V3.md) for host stars, small bodies, belts, non-spherical worlds and stellar events. Carry their selection and discovery into UMAP 4.

- Catalog with host star, Terra, Earth orbit station, Moon and Mars; stable BodyId mapping; orbital path/rotation state and compatible survey/landing design. Integrate existing orbital mission/cargo state and command readiness. Render L3↔L4 and focus/descend to the three supported terrestrial environments. Move existing operational survey and cargo controls into new context.
- **Gate:** fly Terra↔system↔Moon/Mars, follow existing cargo/mission to one delivery, preserve ETA, stocks, license and identity mid-flight save/load. Pause/speed and supply readiness carry through visual changes. Near legacy gradient circles are replaced by system/orbit and body views.

### UMAP 4 · Current Sector and interstellar targets (L4–L5)

- Seed nearby star systems and IDs/links within sector; map existing Tide Garden/Stone Ring destinations to systems/bodies with native licensing/surveys and real missions intact. Fog and authorized discovery, star picking, summaries, system focus and drill-down. Use actual interstellar landing and supply workflows already supported.
- **Gate:** deterministic 32-system fixture, zoom into/out of three systems including existing interstellar destinations, correct fog/authority, native licensing and colony founding, route/stock/mission ID preservation and replay. Replace remaining interstellar gradient-circle view.

### UMAP 5 · Sector Map and Galaxy (L5–L7)

#### V4 Galaxy presentation

The [galaxy renderer](../src/universal-map/galaxy.ts) keeps the Rust sector coordinates and layers a seeded asymmetric disc, dust, dark lanes and a warm core behind them. One instanced draw renders sector symbols. Pulsar, black hole and supernova symbols indicate catalog families. Red dwarf, blue giant and binary symbols are illustrative. Small companion lights count catalogued systems. Cyan lanes use geometric neighbors, with brighter links at the selection. Gold links represent unlocked destinations from the active settlement. These guides do not authorize travel or simulate freight.

Use Galaxy or Sector Map to switch [overlays](../src/universal-map/galaxy-layers.ts). Territory draws luminous boundaries around reported sovereignty. Exploration distinguishes live coverage, remembered sectors and unknown space. Military shows ready fleets, jump tracks and remaining ticks. All three provide orders and use the same [campaign intelligence](CITY_SIMULATION_PROGRESS.md#galaxy-frontier). Fog protects strategic information while the astronomical atlas stays browsable. Resources totals settlement inventories and Trade counts outstanding deliveries touching the sector. A layer selection lasts for the current session.

Run `node bench/galaxy-layers-browser.mjs` against port 5194. Set `GALAXY_VIDEO` to a local capture directory for video and screenshots. The seed 1842 Chrome check at 1440 × 980 exercised six modes, descent and paused time. Across 99 animation-frame intervals, median and p95 were 16.7 and 16.8 ms, compared with 16.7 and 17.0 ms before. This measures callback scheduling under recording. The idle sky refreshes at 15 Hz. Concurrent builds limit timing comparisons.

#### Remaining plan

- Stable neighboring sector boundaries, generated galaxy spiral/density fields, sector clusters, exploration, real aggregates and route bundling. Enable navigation across all seven semantic levels, search/Back/Home, coarse-to-fine loading and camera continuity. Complete the §6 cutover; remove legacy `RegionalMap` runtime draw/pick, obsolete scale state and old screens/events after gates pass.
- **Gate:** deterministic 64-sector fixture, City→Galaxy→City, two systems in two sectors, save/restore each level, matched screenshot ladder and continuous zoom clip. All existing map command/panel acceptance tests pass; no fallback to legacy visual. Achieve Universal Map Alpha navigation.

### UMAP 6 · Gameplay layers and transport across seven levels

- Scope population, balances, supply, resources, survey, warning and ownership layers to real reports and visibility. Drill down from an aggregate or blocked route to the actual affected port/city/service. Expose real founding, supply and transport operations at relevant scope. Add intersector legs when Planetary 4X core supports routes with valid endpoints.
- **Gate:** actual authorized logistics across supported levels, interrupted route/port and drill-down to affected destination. Compare totals independently, reject stale/unauthorized/insufficient-funded commands atomically and replay save without missing/duplicating cargo.

### UMAP 7 · Scale, streaming budgets and background simulation

- Measure 2/4/8/16 cities on shared clock, 100k total residents and separate 100k single-city baseline, 16,384 marker catalog stress, tile memory/backlog, cache churn, stale work, cleanup on profile exit. Choose measured CPU/GPU/cache/scheduler limits; optimize away render-time simulation contention.
- If necessary, introduce versioned distant batch/event scheduling only after parity against detailed existing full-population behavior. Retain full mechanism with measured active-city limits when parity/capacity insufficient.
- **Gate:** measured performance budget or explicit justified deviation, no resource growth after 50 zoom/switch cycles, authoritative population/cash/stock/ongoing projects and replay match control runs across map navigation, speed change and pause/resume. Publish comparable 100k results.

### UMAP 8 · Polish, playtest and delivery

- Refine seamless camera/LOD, terrain, atmosphere, day/night, marker legibility, picking, route layers, touch and keyboard, reduced motion and WebGL context-loss/recovery, loading/error UX. Capture fixed seed/camera images of all seven levels, full continuous zoom video, city-origin→galaxy→another colony journey. Check Sandbox, managed/campaign, undo, profile/autosave, export/import, current building catalog and advisor controls.
- **Gate:** relevant full regression suite, performance and visual checks completed; no console/WebGL errors; all known limits/features recorded. Ship the verified capability.

| Release | Phases | Result |
| --- | --- | --- |
| Surface Explorer | 0–2 | City, Region and real globe; old region and Terra visuals replaced |
| Space Explorer | 3–4 | Planet, system, current sector with existing orbital/interstellar destinations |
| Universal Map Alpha | 5 | All seven levels and complete legacy-renderer cutover |
| Universal Map Beta | 6–7 | Working strategic layers, measured large-scale campaign behavior |
| Universal Map 1.0 | 8 | Polished release with full verification |

Proceed in order for adjacent scene and identity contracts; separate geometry, layer and test work can proceed once contracts are stable. Performance control begins in UMAP 1 and is reassessed at full size in UMAP 7. Estimate delivery schedule after UMAP 0 baseline and UMAP 2 globe risks are measured. UMAP 6 transport expansion depends on real Planetary 4X functionality.

## 10. Performance and verification

Use release Wasm, fixed seeds/poses, equivalent workload, same Chrome/GPU/settings and idle measurements. These are initial targets, not measured results.

| Metric | Proposed budget / measurement |
| --- | --- |
| Frame stability | Approximately 60 FPS, steady p95 interval ≤20 ms, transition p95 ≤25 ms; track dropped frames and render resolution |
| Tick scheduling | 10 Hz at 1×, p95 ≤10 ms, comparable hybrid regression ≤15%; 100,000 residents, 3,600 ticks plus multi-city scenario |
| Input | p95 input-to-visible-frame ≤50 ms; responsive reversal and pan/pinch; no synchronous mesh generation blocking camera |
| Cold/warm transition | Warm blend begins ≤100 ms, cold coarse fallback ≤250 ms, prioritized refined detail ≤1 s target at baseline; track cache and throttled conditions |
| Main-thread uploads | Initial budget ≤3 ms per frame; p50/p95, pending and cancelled jobs |
| Extra map cache | Initial CPU/GPU ≤128/128 MiB beyond measured City budget; adapt to Graphics setting and demonstrate memory plateau after 50 cycles |
| Queries and batching | Initial ≤4 concurrent map jobs, ≤1,024 items or fixed byte limit per scoped query, ≤2 detailed scenes overlapping |
| Snapshot | Existing bounded policy. Size scales with actual simulated/modified content, preserve v1/v2 support; measure bytes and quota/errors |

- Native Rust: deterministic seed/order and eligible-site sweeps, ID/address bounds and uniqueness, projection round-trip/seam, sector ownership, fog rights, aggregation/conservation, route endpoint validation, rejection, snapshot migration and malformed input.
- Wasm/Node: `bench/*.test.mjs` scoped query/command contract, actual city/mission state, population/cash/material conservation, exact replay mid-trip/project/mission and multi-city. Compare fixed-seed identical command sequence with and without navigation.
- Browser port 5194: proposed `bench/universal-map-browser.mjs` wheel/drag/pinch, zoom reversals, camera flight and all 7 levels, picking, delayed/stale worker results, actual city switching, 50 cycles, coarse fallback, context loss, profile view restore and current command readiness. Include before/after screenshots for all three legacy graphics and continuous zoom clip. Rerun existing campaign/orbital/planetary/profile scenarios, `npm test`, `npm run test:roads`, `npm run test:large` and relevant planning, catalog, theme and advisor scenarios.
- Rust/Wasm changes use `cargo test`, `cargo clippy --all-targets -- -D warnings`, `npm run unit`; runtime changes use `npm run lint` and `npm run build`. Measure p50/p95 frame/tick, FPS, dropped frames, worker latency, memory/resource estimate, graph/geometry counts, transfer and snapshot bytes. Publish actual commands, seed/build/GPU and limitations. Inspect rendered frames for seam gaps, motion discontinuity, readability and visual regression. Use software-renderer results separately from hardware baseline; adaptation must be assessed on representative hardware.

## 11. Design risks and decisions

| Risk | Resolution phase |
| --- | --- |
| City-to-globe unit/terrain mismatch | UMAP 0/2 agreed transform and actual footprint/control-point tests |
| Scale precision and depth precision | Local f64 frames, camera-relative GPU positions, per-scene depth/frustum, extreme tests UMAP 2–5 |
| Globe visual conflicts with real city | Shared versioned terrain data, city footprints/actual architecture, fixed-seed visual alignment |
| Legacy destinations or saved views shift | UMAP 3/4 one-to-one World ID mapping, current-schema fixtures, retain existing time/supply/license state |
| Legacy map screens linger or working controls disappear | §6 mandatory cutover, actual campaign workflow parity and before/after evidence by UMAP 5 |
| Generator changes move settlements | Durable IDs and versioned seed, stored settled/modified data, atomic migration |
| Zoom/large-map load hurts renderer or simulation | Bounded job/batch/cache, prewarm, adaptive detail/resolution, measure from UMAP 1 and large-scale UMAP 7 |
| Too many active cities | Benchmark independent from catalog scale; use verified schedule or limit active cities |
| Unreadable system/sector/galaxy layers | Spatial indexes, label/marker clusters, route bundling and layer selection, screenshot checks UMAP 4–5 |
| UI offers unavailable strategic actions | Render existing readiness and command validation, expand actual gameplay in Planetary 4X phases |
| View state diverges from simulation/save | Stable addressing, revision and acknowledgment, validated metadata, replay and profile testing |

## 12. Definition of done

- Smooth and interruptible two-way navigation through all 7 semantic levels. Surface descent exposes planet, continent, region and actual city/street detail; landmarks and routes stay aligned. Search, orbit/pan and Back reach the correct address.
- All three legacy 2D screens are retired from normal map runtime, with full contextual campaign command behavior and current HUD/profile/save/simulation preserved and verified. Original home sites, orbital/planetary destinations, colonies, missions and supplies remain accessible through new views.
- Catalog, hierarchy, visibility, IDs and generator versions are deterministic and save-compatible. Viewing and switching correctly preserve the clock, residents, balances, cargo and projects; active-city edits require the correct authoritative acknowledgment. A real shipment can be traced through implemented scales.
- Relevant regression, save/import and performance tests pass, including current v1/v2 support, multi-city fixtures, 100k workload and screenshot/video review. Report actual measured limits and remaining 4X work. UMAP 5 completes navigation and legacy retirement; UMAP 8 completes the release.

## Regional descent and construction visibility

1. Query Rust for compact, read-only land and construction footprints across active and background cities. Aggregate every parcel into at most 32 × 32 cells per city. Keep queued, building, blocked and commissioned work distinct. Invalidate on city revision or project status changes. Never switch cities to inspect a site.
2. Resolve wheel and pinch intent from the marker or surface under the pointer. Hold the destination through a burst, interpolate camera distance below Region and cancel automatic entry on reversal or drag. Opening from the city starts at the same close scale. Restore saved camera focus without triggering entry.
3. At arrival, enter a founded city through the existing switch command. For open sites, expose requirements and funding without spending or creating a settlement. For terrain outside designated sites, suppress unrelated settlement controls. Keep survey controls available for remote worlds.
4. Test empty-site descent, reversal, city entry, offscreen development, export and reload, and all seven scales in Chrome on port 5194. Inspect rendered frames and verify that a paused campaign clock and funds survive inspection.

## Natural terrain integration

Apply the [shared terrain acceptance tests](NATURAL_TERRAIN_AND_BIOME_IMPLEMENTATION_PLAN.md#shared-zoom-and-terrain-acceptance-tests) to the [100 natural terrain recipes](NATURAL_TERRAIN_AND_BIOME_IMPLEMENTATION_PLAN.md#nat-4-detailed-natural-terrain-recipe-catalog-100). UMAP owns focus, navigation, streaming and contextual controls. NAT owns terrain generation, land cover and the representation of edits at each scale. Both consume the same geographic address and acknowledged campaign revision.

UMAP 1–2 and NAT 0–3 share the first Terra round trip. Check the existing orange site and a forested site before expanding the catalog. UMAP 3–5 and NAT 4 extend this check to each compatible destination. UMAP 6 and NAT 3–5 check edits, construction and hazards across active and background locations. UMAP 7–8 repeat the route under load and after reload. Track navigation and terrain acceptance separately so passing the seven-level route cannot mark any recipe complete.

## UMAP 2 repair plan for continuous terrain

**Status** — The first implementation of 2.0–2.6 is in the local game. See the verification record below for remaining acceptance work. This expands UMAP 2 and the City handoff in UMAP 1. It adds no navigation levels. Follow [NAT ownership and scheduling](NATURAL_TERRAIN_AND_BIOME_IMPLEMENTATION_PLAN.md#cross-plan-schedule-and-ownership) for terrain data and the [shared test matrix](NATURAL_TERRAIN_AND_BIOME_IMPLEMENTATION_PLAN.md#shared-zoom-and-terrain-acceptance-tests) for cross-scale correctness.

### First playable result

Approach Prism Coast from Terra with Neon Bay active. Track the end of a commissioned road beside the coast, zoom into the editor, reverse and return. The road should stay connected to the same parcels, the coastline should retain its shape and the orange ground should gain detail continuously. No square edge, hazy band across water, floating road or giant staircase should betray the boundary of the city. Keep the PixelCity stepped silhouette where the terrain actually contains a cliff.

Use the supplied day 16 view as a reference for the two-city scenario. In that frame Prism Coast has 24 residents, six buildings and seven completed projects. Neon Bay has 48 residents. These are distinct measures. The campaign report for the captured tick supplies the expected values in automated tests. Never hard-code the screenshot values into the renderer.

### Pre-repair evidence from the local renderer

| Visible problem | Current behavior | Repair owner |
| --- | --- | --- |
| Large slabs dwarf the settlement | [Rust surface generation](../crates/core/src/universe.rs) supports 24, 48 and 96 cells per cube face. The [mesh worker](../src/universal-map/surface-mesh.worker.ts) gives a cell a flat top and walls. Near the center of a radius-10 face, a 96-cell sample spans roughly 0.21 map units, about one third of a 0.65-wide city. | NAT sampling and UMAP tile selection |
| City appears pasted over the shore | [Map placement](../src/universal-map/map.ts) places a tangent group at radius + 0.36. [Settlement rendering](../src/universal-map/settlements.ts) adds a feathered ground plane 1.8 times the city width. Its material can extend over the sea. | Shared surface geometry and water mask |
| A change of scale changes what a player sees | The initial overview reduced each axis to 32 bins and drew up to 48 detailed models for small cities. Several parcels could share a bin. The city has separate [survey rendering](../src/terrain.ts) and [lighting](../src/lighting.ts). | Bounded local detail and shared material inputs |
| A chosen point moves toward the center | Surface picking uses a fixed sphere and a site anchor. The final transition switches to the existing editor camera. | UMAP camera and [application handoff](../main.ts) |

### UMAP 2.0 — Freeze a reproducible baseline

1. Extend [campaign browser coverage](../bench/campaign-browser.mjs) at the point where the second settlement has a completed corridor. Save an isolated test backup with its actual seed, tick, city IDs, terrain revision, lots, camera, viewport, lighting and project counts. Preserve the user's profiles.
2. Capture the same camera path in both directions at Planet, Region, close Region and editor entry. Include intermediate frames around the seam. Record a road endpoint, a building entrance, a shoreline point and an empty parcel. Use a surveyed organic map as a second fixture and the NAT forest fixture when available.
3. Record cold and warm frame times, GPU uploads, tile counts and worker queue lengths on release Wasm. Keep browser, GPU, screen size and simulation speed fixed.

**Exit gate** — The baseline reproduces the slab scale and shore overlap. The test identifies the first frame where the tracked point drifts or the ground changes. Keep these captures locally for matched comparisons.

### UMAP 2.1 — Refine visible terrain first

- Define a reversible transform between site-local coordinates, geographic direction and cube-face tile coordinates. Use the existing site identity, plot pitch, orientation and city origin. Test it before changing the renderer.
- Add a bounded read-only tile request alongside the existing whole-body query. Rust owns deterministic height, material, water and edit data. Sample shared edges at identical global coordinates, including across face rotations. Return a one-sample neighbor border for normals and water tests.
- In [SurfaceCache](../src/universal-map/surfaces.ts), refine visible tiles by projected geometric error, starting at 2 px to split and 1 px to merge. Limit adjacent depths to a difference of one and stitch coarse edges. Retain a parent until all visible replacement children are uploaded. Keep the existing coarse globe for distant views.
- Prioritize the cursor and visible coastline. Keep at most two surface queries in flight initially. Bound cache bytes and uploads, cancel obsolete jobs and dispose evicted geometry. Reject stale results by profile, body, site, generator, terrain revision and navigation request.

**Exit gate** — Pan across a tile boundary and a cube edge while delaying one child. No holes, doubled faces or alternating detail levels. A fixed camera settles with bounded work. Verify local subdivision without increasing whole-planet resolution.

### UMAP 2.2 — Replace the floating settlement surface

- Request full-resolution parcel data for the visible local window. Return exact site IDs, surveyed elevation, protected land, water, flood state, commissioned road profiles, bridges, parcel orientation, building identity and project state. Keep the compact campaign report for distance views and panel totals.
- Use the same local height samples in the editor and nearby regional tiles. Preserve the editor's existing buildable pads, access geometry and surveyed waterways. Legacy flat sites keep their flat interior and procedural desert coordinates. When sources disagree, adapt the surrounding generated relief outside the authoritative site. Never move an existing building or change simulation terrain to hide a seam.
- Give each surface triangle one owner. Replace the corresponding parent area with the local mesh and stitch its outer boundary to neighboring samples. Use a shared water mask from the first pass. Remove the oversized ground plane and fixed height offsets from the migrated path once coverage is complete.
- Project roads, models, construction outlines, pins and picking onto that surface. Keep bridge deck clearance separate from ground height. Stream real lot models for the visible window in large cities. Retain stable IDs while swapping detail. Never turn a queued project into a commissioned building.

**Exit gate** — At Prism Coast, orbit through four bearings and stop halfway through descent. No visible square, land tint on water, exposed underside, submerged foundation or disconnected road. Compare every visible commissioned lot and pending project to the paused report. Repeat on a 64 × 64 city where multiple parcels previously occupied one bin.

### UMAP 2.3 — Carry local materials into the surrounding landscape

- Share desert noise coordinates, palette, lighting flags and day/night inputs with the city. Blend compatible land materials using terrain features and distance from edits. Preserve orange gravel around the reference site and forest cover at the NAT control site.
- Compute distant color from area-weighted land cover. Retain water and snow as separate classes. Replace the broad Terra color override only after legacy anchors have equivalent coverage at every detail level.
- Introduce seeded gravel, outcrops and sparse vegetation at appropriate scales. Anchor detail in world coordinates. Exclude active projects, parcels, road clearances and water. Use batched instances and stable thinning as the camera recedes.

**Exit gate** — Compare matched daylight images with labels hidden. Across each land-only boundary, the material class stays consistent and the edge cannot be traced as a rectangle. Repeat at sunset and night. Changing the UI theme must leave terrain identity unchanged.

### UMAP 2.4 — Resolve shoreline and relief

- Derive shore crossings from the same height and water samples on both sides of a tile. Preserve surveyed river paths, crossings, flood extents and protected banks. Where no survey exists, continue the deterministic regional coast outside the site.
- Subdivide the land-water boundary before adding shallow water, dry sand and deeper water bands. Vary their width by slope. Keep sharp ledges on rock, use smaller height increments on gentle slopes and soften dark wall lighting without hiding real elevation changes.
- Compare channels and bridge approaches at several scales. Confirm that visual changes cannot grant build rights or change pathfinding.

**Exit gate** — No dry ground over the sea or water climbing a road during refinement. The same bank remains on the same side of each reference parcel. Floods and commissioned grading invalidate the affected tiles and their ancestors only.

### UMAP 2.5 — Preserve the cursor through city entry

- Store the terrain hit and its screen position at the start of wheel or pinch input. Use the actual mesh for picking. Keep a marker's center as the fallback for label-only navigation. Interpolate scale, orientation and origin together, compensating for the visible area beside the panel.
- Match the editor projection to the tracked parcel before the final swap. Keep the last valid view until the destination geometry and required worker acknowledgment are ready. Reversing before dispatch cancels entry. After dispatch, reconcile the acknowledged active city before applying further navigation.
- Keep unbuilt sites inspectable without a founding command. Restore the local focus on outward zoom. Save stable view metadata only and never serialize tile caches. A failed restore must leave the original profile intact.

**Exit gate** — Coordinate round trip within 0.01 parcel and identical interior parcel ID. Target at most 2 CSS px of unexpected screen movement at the handoff in matched frames. Verify wheel, pinch, immediate reversal, side-panel resize, paused inspection and save/reopen.

### UMAP 2.6 — Contextual controls and release checks

- At Planet show destination and survey status. At Region show settlement counts, connectivity and relevant inbound cargo. At close range show the selected site's name, construction state, population and access first. Collapse unrelated panels while retaining access to trade and space actions.
- Distinguish the active city in the top HUD from the inspected destination. Show funding and requirements only at eligible unbuilt sites. Show no city metrics on unassigned terrain. Keep a compact return control and avoid covering the pointer or tracked parcel.
- Run the existing [performance and verification checks](#10-performance-and-verification) on localhost port 5194. Cover 12, 32, 64 and 128 plots per side, a full seven-level round trip, 50 repeated crossings, camera reversal, delayed responses, active construction, cargo, survey, landing, profile reload and Sandbox regression. Record p50/p95 and memory after warm-up. Investigate sustained growth, input p95 above 50 ms, transition p95 above 25 ms or uploads above 3 ms per frame.
- Review paired screenshots and uninterrupted video with controls hidden and visible. Record remaining defects per phase in this document. Verify browser errors and campaign invariants separately from visual sign-off.

**Delivery order** — Demonstrate 2.0–2.2 on Prism Coast before expanding art coverage. Finish 2.3–2.4 on both terrain families, then 2.5–2.6 across all supported sizes. During rollout, a failed tile request keeps the last valid parent and disables inaccurate parcel picking. Retire the temporary surface path after the visual and save gates pass. Keep the three retired campaign canvases out of runtime.


### UMAP 2.0–2.6 local verification record — 2026-12-21

| Phase | Local result | Remaining coverage or constraint |
| --- | --- | --- |
| 2.0 | Captured a paused day 16 campaign in an isolated Chrome session on localhost port 5194. Both runs load the same version 2 backup, seed 1842, 12 × 12, 1440 × 980, with Neon Bay active and Prism Coast selected. Prism Coast has 24 residents, six buildings and seven completed projects. | Matched screenshots cover Region, close Region and City. Planet and the outward path were recorded after the change only. |
| 2.1 | [TerrainStream](../src/universal-map/terrain.ts) requests at most two 24 × 24 tiles at once. Rust returns 27 × 27 samples with borders. The stream retains parents, balances adjacent depths, stitches boundaries and evicts unused geometry above 240 tiles per body. Holding one depth-2 response on a 32 × 32 organic map preserved six cube faces of total leaf area before and after release. | Area checks complement visual inspection. Exhaustive rotated-edge tests and measured GPU upload time remain open. |
| 2.2 | [Campaign footprints](../crates/core/src/campaign.rs) carry surveyed water, flooding and clearances. The selected large city can return a full grid up to 128 × 128. The close preview reuses editor geometry and details up to 1,024 nearby parcels. | Full selected grids cost more than a clipped window. Dense 64 × 64 parcel-by-parcel visual parity remains open. |
| 2.3 | Shared desert noise, local tree and rock generation, clearance data and a tapered woodland fringe preserve the orange terrain around Prism Coast. The local nature implementation changed during this run and contributes to the visible difference. | Distant cover still uses the Terra palette override. Area-weighted coverage and night lighting parity remain open. |
| 2.4 | The mesh worker blends the local grade into generated terrain. Continuous coastal samples separate sea, shallows and sand. Interpolating signed distance to the surveyed river fixed broken narrow channels found in the first organic capture. Changes invalidate overlapping tiles and ancestors. | Surveyed river extensions fade beyond the survey. Full watershed continuity and four-bearing bridge checks remain open. |
| 2.5 | A surface hit supplies the editor target and screen coordinates. The last map and first editor projection both measured (570, 500) CSS px in one off-center test. Transform round trips across the four sizes stayed below 0.01 parcel. The camera then eases clear of the editor panel. Close Terra entry borrows visible terrain geometry while the map is suspended. | The borrowed backdrop applies to unsurveyed greenfield sites entered from close range. Direct profile loads and surveyed cities retain their own editor ground. Pinch was checked at an empty site. The pixel measurement covers one wheel path. |
| 2.6 | The close panel distinguishes an inspected settlement from the active city. More actions reveals trade and space controls. Browser checks exercised all seven levels, reversal, unbuilt inspection, founded entry, 32/64/128 navigation, trade, orbital delivery, planetary landing, flood recovery, profiles and Sandbox. | Frame measurements below describe one machine and one route. Input latency, cold GPU costs and every combination of viewport and destination remain unverified. |

The matched Region-to-close runs each sampled 69 animation frames. Both measured 16.7 ms p50 and 16.8 ms p95. A separate 50-crossing run sampled 150 cached tiles, 96 visible and zero pending at each checkpoint. Chrome main-page JS heap after forced collection measured 13,165 KiB at crossing 20 and 13,189 KiB at crossing 50. This excludes worker heaps and GPU memory.

To repeat the scenario, run [campaign browser coverage](../bench/campaign-browser.mjs) against the local game. Save a test backup after the corridor delivers and the second city is selected. Reload that same backup for both captures. Hover the Prism Coast marker, wheel by −250, wait for the stable close view, then wheel by −100 at (490, 485). For the separate drift check use (570, 500). Local comparison files are under `.scratch/prism/` and stay out of source control.

### V1 Prism Coast return — 2026-12-21

The [campaign test](../bench/campaign-browser.mjs) enters the developed second settlement, pans off center and invokes the [Prism Coast round trip](../bench/prism-round-trip.mjs). Run it on localhost port 5194 with `PRISM_CAPTURE` set to a local output folder for both directions. The test checks each half level, Terra in Sol, the paused calendar, exact camera coordinates and the simulation snapshot hash. The [view validation test](../bench/universal-return.test.mjs) covers legacy views and malformed return data.

A Galaxy backup previously lost the city destination and stopped at close Region on the way back. The optional `cityReturn` field records site, local coordinates, viewport fractions and the last gesture position. The renderer checks the site, body and city bounds before restoring the route. A deliberate retarget still selects another body. At editor entry, terrain refinement uses the site center and a fixed split threshold so the coast does not change with the approach direction.

Local Chrome checks passed for the continuous wheel trip, an emulated pinch trip and a Galaxy export/import trip. On the day 16 fixture the wheel and pinch runs returned to (100.73694525168416, 8.711488943448298), zoom 0, with 24 residents and identical simulation hashes. The 1440 × 980 wheel captures matched in every RGB channel across the central city rectangle x 421–1319, y 81–839. HUD pixels changed. The capture covers paused play. A 100,000-resident frame-rate measurement requires a separate workload. Physical multitouch and future shader revisions require separate verification.
