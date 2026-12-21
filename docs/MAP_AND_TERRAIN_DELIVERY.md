# PixelCity map and terrain delivery plan

**Decision frozen on December 21, 2026. Implementation and verification are ongoing.**

Players can pull back from a building to the galaxy and return to the same parcel. They can also choose another star, inspect an undeveloped coast, see what is already built and decide whether to settle. The journey preserves the campaign clock, selection history and active work.

This document governs sequencing, camera behavior and shared acceptance. Keep the detailed [Universal Map milestones and terrain repairs](UNIVERSAL_MAP_IMPLEMENTATION_PLAN.md), [natural terrain catalog and tests](NATURAL_TERRAIN_AND_BIOME_IMPLEMENTATION_PLAN.md), [Neon Bay terrain rules](NEON_BAY_PLAN.md) and [4X progression](PLANETARY_4X.md). The five delivery stages below group existing work without renumbering UMAP or NAT. A stage closes only with evidence from the integrated build.

## One journey through seven levels

| Level | Player view | What stays fixed on the way out |
| --- | --- | --- |
| L1 City | Voxel buildings, roads, trees, rocks and construction | Parcel ID, local offset and city orientation |
| L2 Region | River bends, forest edges, neighboring sites and project footprints | Geographic point and settlement ID when applicable |
| L3 Planet | Rotatable globe, climate, coastlines and settlements | Body ID and surface normal at the focus |
| L4 Star System | Lit bodies, moons, stations, orbits and mission paths | Parent star and the selected body's orbital position |
| L5 Current Sector | Individual stars, known destinations and connections | System ID and its atlas coordinates |
| L6 Sector Map | Adjacent sectors, boundaries and strategic labels | Same star field and selected sector |
| L7 Galaxy | Spiral structure, dust, dense core and large-scale political information | Same atlas projection with aggregated distant stars |

Orbit is a distance within L3–L4. Clusters are groups of stars at L5. L5–L7 share a spatial frame. Sector boundaries fade in as an overlay, so the camera never switches to a separate polygon board. Keep level shortcuts, Back and Home City. Wheel and pinch alone must cover the full route.

## Stage 1 — Camera, terrain and the first playable Terra journey

### Local integration record, December 21, 2026

The [map renderer](../src/universal-map/map.ts) now places the child scene at the parent body's or atlas object's position and uses one depth buffer during the transition. Sector boundaries and galaxy stars use the same scene. A stationary pointer retains the return branch even while labels move. Two fingers can start over map labels. V4 extends the former system overview stop to generated observation worlds.

Run `node bench/zoom-journey-browser.mjs` on port 5194. Set `UMAP_SIZE` to the city size, `ZOOM_CAPTURE` to a local capture directory and `ZOOM_HOLD=1` for extended half-level stops. The [browser scenario](../bench/zoom-journey-browser.mjs) uses an isolated Chrome profile with development reloads disabled.

- Wheel and emulated two-finger journeys passed at 12, 32, 64 and 128 blocks per side, including the fixed-pointer return, deliberate Mars selection, reversal and paused clock. The 12-block run held fractional stops for 3.5 seconds in both directions. An additional 12-block check entered an uncharted system, stopped at L4 and returned to Sol through Back.
- The two-city Prism Coast integration run reported six built structures. Region to close view measured 16.7 ms p50 and 16.8 ms p95 over 69 animation intervals. The off-center handoff matched at (570, 500) CSS px before the editor recentered for its panel. Fifty City–Region reentries retained 150 cached tiles, 96 visible and zero pending. Collected JavaScript heap went from 12,526 to 13,306 KiB. These samples do not establish a GPU memory bound or an idle-machine performance comparison.
- See the [UMAP repair record](UNIVERSAL_MAP_IMPLEMENTATION_PLAN.md) for terrain integration. Open checks include physical touch hardware, additional off-center landmarks and night lighting. Surface detail still changes at the orbital LOD boundary. Star, planet and strategic art belong to stages 2–4.

The local map already opens from the city and supports all seven levels. Earlier Chrome captures showed two Terras and a visible sun through the globe at fractional zoom. In a fixed-pointer return trip, Sol changed to s21-0 and then s6-0. The camera stopped at L4. Treat these as regression fixtures and reproduce on the current build before attributing a failure to new work.

### Shared camera contract

1. In [UniversalMap](../src/universal-map/map.ts), separate hover, committed navigation target and the gesture anchor. On the first wheel or pinch sample, resolve the visible object under the pointer or pinch midpoint. Empty space retains the current branch. Freeze its ancestor IDs and screen position until the gesture settles. Newly appearing labels cannot redirect it.
2. Keep the last valid child, focus, zoom, orientation and pan per visited parent in bounded view history. Outward travel stores the return path. Reversing restores it unless the player deliberately retargets. A fresh gesture over another visible body or a direct selection can start a new branch. Back restores the previous view. Home City explicitly returns to the active settlement.
3. Project the same anchor into both camera frames before changing scale. Interpolate distance and orientation, compensating pan to hold the anchor. At L3–L4 shrink the globe toward its actual orbital position and introduce the star and neighbors around it. At L4–L5 collapse the system onto its own atlas star. Render each shared object once. Limit fades to aligned detail, atmosphere and labels. A stationary fractional zoom must remain a valid view.
4. Preload adjacent detail, retain the last valid parent until children are ready and discard late results by world, body, request generation and tile revision. Reversal cancels pending entry. Surface picking waits for accurate geometry. Stars without authored worlds open a seeded system with observation access and a working return path. Orbital sites expose orbital actions only.
5. Keep [application orchestration](../main.ts) responsible for acknowledged city entry. Wheel into a developed site directly. Show actual built, queued, blocked and in-progress work on background sites. Show terrain inspection, Survey or Found according to eligibility on empty land. Inspection never founds a city, spends funds or advances paused time. Preserve the retired map screens' replacement workflows.

### Merge order for the two active workstreams

| Checkpoint | Universal Map in order | Terra natural terrain in parallel | Evidence before advancing |
| --- | --- | --- | --- |
| Baseline | UMAP 0–1 review and 2.0 | NAT 0 records Classic, surveyed and legacy fixtures | Freeze seed, save, site, camera, viewport, lighting and performance baseline before edits. Keep a reproducible Prism Coast before frame. |
| Ground | 2.1 adaptive tiles, then 2.2 settlement integrated into the terrain | NAT 1 derives cover from the same elevation, moisture, slope, water and protected cells | Prism Coast has no floating slab, holes or cracks. Parent and child edges agree. Demonstrate before expanding art coverage. |
| Landscape | 2.3 local materials, then 2.4 shorelines and relief | NAT 2 adds seeded forest clusters, undergrowth, grass, gravel and boulders | Match dry orange Terra and forested Terra in daylight. Individual objects resolve into stable canopy and rock patches at distance. |
| Entry | 2.5 cursor handoff, then 2.6 contextual controls | NAT 3 integrates survey, founding, protection and authorized clearance | Enter Prism Coast by wheel, reverse and reload. Compare the same parcel, shore and trees before and after construction. Repeat on a second developed city. |

Rust owns stable world, site, parcel and natural-feature identities, terrain samples and clearance. Keep a single geographic transform and tile contract across both streams. Workers produce bounded meshes and instance batches. Shaders consume terrain IDs and coverage. They cannot move coasts, create buildable ground or regrow cleared forest. Preview and rejected work leave all features intact. Paid work changes only the authorized footprint at the simulation's clearance step. Preserve sandbox undo and existing protected-land rules.

## Stage 2 — Planet materials and natural diversity

### V2 atlas expansion

- The map now displays 48 worlds in seven systems. Earth orbit remains a separate station. Browse planets lists destinations by system. Sol, Nymari and Kharuun retain their original campaign destinations. Aurelia, Thalassa, Vayun and Umbra add six observation worlds each.
- The 43 additional worlds support inspection only. Venus and ten gas or ice giants stop at the cloud deck. The other 32 support Region inspection. No new landing rights, colonies, production rules or hazards are implied. The same Rust samples feed orbital meshes and terrain tiles.
- Run `npm run unit` for the Wasm atlas, save validation and tile seam checks. Set `PLANET_CATALOG=1` and `PLANET_CAPTURE` to a local output directory for `node bench/planet-materials-browser.mjs` on port 5194. Unset `PLANET_CATALOG` to check the original five worlds.
- Chrome at 1440 x 980, size 12 and seed 1842 rendered all 48 Planet views and seven System views. Regional samples covered Mercury, Glacia, Cinder, Prism, Lumen and Noctis. Cloud deck checks covered Venus, Saturn, Neptune, Tempest and Ion. Performance across the expanded catalog and physical touch remain unmeasured.

### V2 local shader pass, December 21, 2026

[PlanetFinish](../src/universal-map/planet-material.ts) supplies original Three.js materials for the four existing planets and the Moon. The detailed surface and orbital meshes use the same body-local lighting, weather and palette rules. Rust still owns terrain. The tile layout and save schema are unchanged. The [orbital mesh worker](../src/universal-map/surface-mesh.worker.ts) now sends a byte per vertex for the Rust-derived water class. [SurfaceCache](../src/universal-map/surfaces.ts) checks the length before upload.

- Terra fades to the existing survey materials at Region. Individual trees and building meshes give way to markers and night lights at orbital scale. The shader uses up to four commissioned settlement anchors per body. Weather advances with campaign ticks. The Moon has no atmosphere. Craters, dunes and rock strata are visual detail and do not alter picking, collision or construction.
- The incoming light turns toward the system star during V1 descent and ascent. Small bodies skip the secondary cloud sample and finest crater layer. Stone Ring uses a tilted transparent annulus with two-way shadows. Its Planet camera pulls back to fit the bands. Other bodies keep their previous framing.
- Run `node bench/planet-materials-browser.mjs` on port 5194 with `PLANET_CAPTURE` set to a local directory for the UI and map captures. Chrome at 1440 × 980, seed 1842, 12 × 12 passed all five Planet → 2.5 → Planet routes, ring rotation, stable tiles and paused clock checks. Separate two-city save checks covered day, dusk and night. The wheel and emulated pinch City–Galaxy regression and the map save/reload scenario passed. One earlier navigation run timed out during concurrent edits. Both isolated and ordinary reruns passed.
- A local Terra rotation check with V2 effects disabled and enabled measured 16.7 ms p50 and 16.8 ms p95 in both runs, about 60 animation callbacks per second. These are browser frame intervals from a moving camera, not GPU timings. The two runs used the same save, 160 pointer moves, and sampled 234 and 141 intervals respectively after warm-up. Hardware touch, low-end GPUs, and all survey seeds remain unverified.
- This pass covers presentation for the existing 4A and 4B destinations. The full natural recipe catalog, new worlds and gameplay rules remain separate work.

Keep the existing 3D globe, pixel silhouettes and terrain picking. Fix mesh seams before shading. Use quantized light bands, restrained dithering, a directional day/night boundary, atmosphere rim, moving cloud shadows and water highlights. Derive night lights from actual developed areas. Reduce secondary layers at system scale and disable expensive effects first on slower GPUs.

| NAT release | First visible checks |
| --- | --- |
| 4A | Terra keeps dry and forested identities. Mars shows dunes and exposed ridges. The Moon has crater rims, hard shadows and no vegetation or atmospheric glow. |
| 4B | Tide Garden emphasizes islands, shallow water and clouds. Stone Ring has separated ring bands, correct near/far occlusion and a visible ring shadow. |
| 4C–4D | Track the full 20 environments and NT001–NT100 in the catalog. Verify each applicable scale and access condition. Keep unsupported habitats inspectable only. |

Start Stage 3 once 4A–4B pass. Continue 4C–4D by supported world type. NAT 5 conservation, ecology and fire depend on validated simulation and event rules. Track these separately from the camera release.

Use [Deep-Fold PixelPlanets](https://github.com/Deep-Fold/PixelPlanets) for palette and banding studies and [Tinyplanet](https://github.com/lasseastrup/Tinyplanet) for atmosphere and cloud studies. Build original Three.js materials. Verify licenses, notices, Three.js compatibility and GPU cost before importing any third-party code. No new dependency is selected.

## Stage 3 — Star systems and destinations

The [local V3 inspection pass](CELESTIAL_OBJECTS_V3.md#local-inspection-pass) adds 24 objects alongside the 48 V2 worlds. Nine existing system slots in sectors 2 through 4 host the stellar examples. These objects are observation targets only. Discovery progression, persistent event outcomes and full performance acceptance remain open.

Use the [V3 celestial object plan](CELESTIAL_OBJECTS_V3.md) for the eight object families, 24 reference variants, zoom limits, discovery and release evidence. Stage 4 consumes the same object IDs and visibility rules.

Complete UMAP 3 and the system side of UMAP 4. Give stars an animated surface, corona and bounded glow. Illuminate planets from the local star. Show orbit hierarchy, stations, asteroid belts where supported and real mission traffic. Keep label boxes off bodies, prioritize the selection and collapse low-priority details on narrow screens. Verify Sol, Nymari and Kharuun, including the Terra–Moon pair, Earth orbit and a ring viewed edge-on.

## Stage 4 — Strategic star map

### V4 local exploration

The [Rust atlas](../crates/core/src/universe.rs) retains seven authored systems and populates the other 2,041 with three to six deterministic planets each. Generated addresses encode system, orbit slot and material. Rust checks them against the campaign seed before sampling terrain. The current system uses V2 materials and preserves V3 host objects. Observation grants no settlement, discovery or trade rights.

Click a sector beacon in Galaxy or Sector Map, then click a bright star in Current Sector. Hover reveals a suppressed name. The [map](../src/universal-map/map.ts) projects centers independently of label placement. Decorative background dust has no address. Browse destinations lists local worlds alongside the permanent catalog.

Run `node bench/galaxy-v4-browser.mjs` on port 5194. With seed 1842, Chrome checked 32 hover targets in sector index 8, opened S8-16 directly, restored S8-16 II and entered Nova Lyra via a galaxy beacon. Set `GALAXY_CAPTURE` to a screenshot directory and `GALAXY_VIDEO=1` to include a WebM. The [Wasm sweep](../bench/planet-catalog.test.mjs) covers 64 sectors, 32 systems each, and tile seams across all 43 generated materials.

### Remaining strategic work

Complete UMAP 4–6 with an original PixelCity strategic map inspired by Stellaris. Draw the stellar distribution from the seeded atlas. Use layered dust and nebulae for depth with subdued contrast behind labels. Keep stars selectable across density changes. Offer separate overlays for known travel links, sector boundaries, exploration, ownership and shipments. Show neighboring destinations at system exits and follow a real shipment across ports and cities.

Sector geometry conveys geography. Political boundaries and faction names require confirmed ownership. Hyperlanes require authoritative travel links. If those data are absent, expose only known routes and record the missing simulation capability. Never infer reachable routes from star proximity or reveal hidden resources through fog. Keep any new gameplay rules in Rust under the 4X milestones.

## Stage 5 — Integrated release gates

Extend [Universal Map browser tests](../bench/universal-map-browser.mjs) and [campaign tests](../bench/campaign-browser.mjs) on port 5194. Run each relevant row at its stage and repeat the full matrix for UMAP 7–8.

| Gate | Required result |
| --- | --- |
| Return path | At 1440 × 980 start at Region in Sol, hold the pointer at (435, 380), scroll ten +210 px steps and ten −210 px steps. Log actual IDs after every stop. Return to the original region. Repeat by pinch, with rapid reversal and with an intentional destination change. |
| Transitions | Hold each half level for at least 3.5 seconds in both directions. No duplicate body, sun bleed, atlas jump, stale label or unintended selection. Capture intermediate frames during motion too. |
| Surface | At three off-center landmarks require identical interior parcel IDs, deterministic edge ownership, round-trip error ≤0.01 parcel and unexpected handoff drift ≤2 CSS px. Include poles, tile seams and delayed worker results. |
| Player workflow | Travel from Galaxy to a background city and back without a settlement button. Test empty, restricted, surveyed, building and completed sites. Verify panel actions, unchanged paused balances and continued live trips, cargo and construction. |
| Persistence | Test v1 layouts and v2 full saves, missing optional camera fields, mid-trip and mid-project reload, city switching and invalid view fallback. Keep bounded snapshots and validate before replacing live state. |
| Evidence | Publish matched Prism Coast before/after frames with controls hidden and visible, plus system and galaxy comparisons. Record seed, build, dimensions, browser/GPU, camera, errors and unresolved defects. Missing before frames require a labeled baseline reconstruction. |
| Performance | Compare fresh release Wasm on the same idle machine at 12, 32, 64 and 128 blocks per side. Record frame and tick p50/p95, FPS, 10 Hz scheduling, memory, graph and snapshot sizes, uploads and cache growth over 50 round trips. Target about 60 FPS and p95 tick below 10 ms. Run 100,000 residents for 3,600 ticks for simulation or routing changes and flag comparable hybrid regressions above 15%. |

Run the repository's Rust, Wasm, lint, build and relevant browser suites for runtime changes. Report functional, visual and performance results separately. Keep unsupported catalog entries and missing strategic data visible in the release record.
