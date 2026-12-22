# PixelCity V3 celestial objects

**Status** Local inspection pass implemented as an extension to [Stage 3 and Stage 4](MAP_AND_TERRAIN_DELIVERY.md#stage-3--star-systems-and-destinations) and [UMAP 3–4](UNIVERSAL_MAP_IMPLEMENTATION_PLAN.md#umap-3--star-system-and-near-bodies-l3l4). This plan defines the first playable inspection pass. Names, placements, variant counts and performance budgets are proposed.

## Local inspection pass

- Open Region in a founded planning game. Use Celestial objects to inspect 24 named entries in eight groups. Use Preview motion to play a local animation without advancing the simulation. Stop preview returns to campaign time. Drag to orbit, use the related-object button to move between a belt and its named member, and use Back to retrace the view.
- The [shared catalog](../src/universal-map/celestial.json) defines the known reference objects. [Rust](../crates/core/src/universe.rs) exposes their membership through the atlas. [CelestialModel](../src/universal-map/celestial.ts) renders geometry and instanced debris. [Stellar materials](../src/universal-map/stellar.ts) draw procedural coronas, ejecta, compact stars and lensing. The [map](../src/universal-map/map.ts) retains the last body and stores a separate validated focus. Existing surface queries reject object IDs.
- Current scope uses the Planet camera stop for belt inspection as well as individual objects. The three named asteroids have fixed parent belts. Belt debris stays stationary in the system and inspection views, including during motion preview. Other particles are decorative. All entries are known at launch. The supernova sequence is a visual function of campaign ticks with an optional independent five-second preview. Lensing uses a procedural local star field. These effects do not change gameplay, produce impacts, or permanently replace a host.
- The remaining design targets below include incremental discovery, a dedicated belt segment query, physical event outcomes and the full performance matrix. They remain outside this inspection pass.

### Local checks

Run [celestial-browser.mjs](../bench/celestial-browser.mjs) with Node against port 5194. Set CELESTIAL_CAPTURE to a local folder to save screenshots and CELESTIAL_VIDEO to 1 for WebM recordings. CELESTIAL_IDS accepts comma-separated IDs for targeted reruns. Omit it for the full navigation, save and compact-view checks. Keep generated files outside source control.

Chrome at 1440 x 980 with seed 1842 and a 12 x 12 city rendered all 24 entries and recorded their motion previews. The test restored Morrow after visiting Polar Engine, followed a belt member and returned, checked wheel reversal at 2.5 and returned to Terra with the clock paused. A 740 x 820 check used reduced motion. Both V2 browser paths covered all 48 spherical worlds. The V1 wheel and emulated pinch tests completed the City to Galaxy round trip. The [Wasm catalog test](../bench/planet-catalog.test.mjs) verified object membership, saved focus validation, tile rejection and unchanged campaign state.

## Player journey

Start at Prism Coast, pull back past Terra and select the Outer Belt beyond Neptune. Open a single rock, rotate it and return to the same belt arc. Pull out to the sector, choose a pulsar, follow its beams to the source and inspect its poles. Back retraces the selected objects. Home returns to the original city, zoom and pointer anchor.

Keep City → Region → Planet → Star System → Current Sector → Sector Map → Galaxy. Reuse Planet scale for close inspection with an object-specific title. A belt uses a focused camera inside Star System. Neither adds a global zoom stop. Unsupported descent stops at the inspection limit and explains why. Wheel, pinch, double-click, controller buttons where present and keyboard activation share the same target and limits.

## Catalog and art direction

Ship eight families with three visually distinct reference variants each. A palette swap alone does not count. Use the PixelCity stepped lighting, restrained highlights, crisp silhouettes and stable local pixel sampling of [PlanetFinish](../src/universal-map/planet-material.ts). Keep labels and selection outlines readable over bright effects.

| Family | Three reference variants | Inspection and visual acceptance |
| --- | --- | --- |
| Meteoroids and meteors | Rocky flyby, icy fragment train, metallic atmospheric streak | Follow the parent track. Show a short luminous trail only during atmospheric entry, with fragments fading independently. A meteorite requires a confirmed surviving impact. No invented ground damage. |
| Asteroids | Porous carbon rubble, faceted metal, fractured ice | Rotate an irregular, cratered mesh. The silhouette changes with orientation. Show spin, lit face and parent belt. Avoid perfect spheres. |
| Asteroid belts | Thin ring with gaps, inclined double band, clustered arcs | Show an annulus from afar, then clumps and individual tumbling rocks. Pick the band through empty space or a specific large member. Hide rear members behind the star and planets. |
| Disc worlds | Ocean plate with waterfalls, terraced basalt mesa, artificial garden disc | Orbit above, below and edge-on. Model a solid rim, top surface and underside. Water ends at designated outlets. A disc remains solid through the center and reads separately from Saturn’s rings. |
| Split planets | Molten core, glacial rift, shattered forest world | Cut one seeded crust into matching halves with exposed layers, separate faces and floating debris. Both halves share one ID. Empty space between them stays transparent and unpickable. |
| Supernovae | Expanding shell, asymmetric ejecta, filamentary remnant | Show one timeline from precursor through a bounded flare and expansion to a persistent remnant. Inspect elapsed time and shell extent. Replay only in a clearly marked preview. |
| Neutron stars | Quiet compact star, sweeping pulsar, magnetic arc star | Pair a tiny bright core with a minimum-size pick target. Show the spin axis, tilted beams or localized arcs. Beam orientation follows the clock. Reduced motion uses static cones. |
| Black holes | Quiet silhouette, luminous tilted accretion disc, jet-producing core | Render a dark center, a bent far-side disc and localized background distortion. Rotate through pole-on and edge-on views. Jets align with the disc normal. UI and foreground planets remain undistorted. |

### Proposed reference atlas

- **Sol** hosts the Outer Belt at radii 42 to 47 in system map units, beyond Neptune. Morrow sits in the band and Perseid lies just outside it. The atmospheric entry horizon appears only in the Perseid close-up. The saved belt ID remains `main-belt`. Carbon, metallic and icy debris use separate procedural rock textures with per-instance variation. Keep the Moon, Earth orbit and existing mission paths clear. Use actual projected gaps after orbit spacing is applied.
- **Nymari, Thalassa and Aurelia** each showcase one disc. Place a split body in **Kharuun, Vayun and Umbra**. Add the second belt to Aurelia, clustered arcs to Kharuun and remaining flybys to Thalassa and Umbra.
- Reserve nine seeded, previously unoccupied system slots outside campaign destinations for the three stellar families. Allocate three per family. Retain existing system IDs, positions and legacy visit history. Never replace Sol or another inhabited host. Keep the existing 48 spherical worlds and Earth orbit independently addressable.
- Provide a searchable **Celestial objects** view grouped by system and family beside Browse planets. Show only known entries. A developer fixture unlocks all examples for QA. Establish a normal discovery path for each family before release. Selecting an entry travels through the map and focuses its parent before closing in.
- At Galaxy and Sector Map scales show only known exceptional systems with sparse class glyphs. At Current Sector show the host, event state and selection. At Star System show bodies, belt extent and real mission traffic. Use the same ID across zoom levels. Never expose undiscovered resources or imply a route by proximity.

## Implementation order and exit criteria

### V3.0 — Object identity, ordinary stars and camera

Extend the [Rust atlas](../crates/core/src/universe.rs) with typed host, object and event records. Keep the existing body list, seed indices and tile ABI stable. Derive IDs from stable sector, system and local keys. Store shape, parent, local bounds, orbital or spin parameters, inspection capabilities and visibility. Query detailed members only for a visible belt segment. Reject unknown IDs, invalid parents, cyclic references and excessive ranges.

Extend [catalog validation](../src/universal-map/catalog.ts) and [map navigation](../src/universal-map/map.ts) with an optional object focus separate from the campaign body. Preserve the last playable body and city return record. Validate object membership after atlas resolution. Missing cosmetic focus falls back to the parent system. Invalid commands never mutate campaign state. Keep version 1 layouts and version 2 snapshots readable.

Give ordinary stars a stepped photosphere, bounded corona and local light direction. Use a shared bounding volume for framing, picking and label exclusion, with precise mesh hits for holes and gaps. Preserve the camera during reversals and transitions. Prioritize the selected label, reserve space for HUD panels and keep Home visible.

**Exit** Load old saves, inspect Sol, reverse at every transition and return to the same city. Verify all 48 existing views and Earth orbit. Preserve cargo ETA, stocks, survey access and the simulation clock.

### V3.1 — Small bodies and belts

Generate deterministic large members in Rust. Generate decorative dust from the same segment seed in the rendering worker. Batch by material and LOD using instancing. Start with a maximum of 2,048 decorative rocks, 32 selectable members and one label per unfocused belt. Promote a selected member without changing its ID or position. Avoid per-rock simulation ticks. Keep time-varying transforms derived from the campaign clock.

**Exit** Select an asteroid from an inclined belt, save, reload and return to the same member and camera. Confirm no member jumps across LOD boundaries. Verify atmospheric entry, flyby and no-atmosphere cases.

### V3.2 — Disc and split geometry

Build indexed meshes in a worker using planar coordinates for discs and a shared fracture plane for split worlds. Generate caps, rim normals, interior strata and conservative bounds. Reuse surface palettes and lighting. Keep shape-specific geometry outside the spherical cube-face tile stream. Resolve occlusion and picking separately for each fragment.

**Exit** Capture face-on, profile and underside views for all six specimens. Check seams, shadows, gap picking and camera clearance. Region, landing and construction stay unavailable until supported by real terrain commands.

### V3.3 — Compact objects and supernova lifecycle

Add a host renderer selected from the authoritative star kind. Implement neutron stars first, then black holes, then transient events. Use a bounded local effect pass for lensing with a procedural far-side arc fallback. Clamp exposure and avoid full-screen flashes. Reduced motion disables animated beams, flare pulses and camera shake.

Derive event phase from start tick and duration. Rust owns any persistent event, remnant identity and discovery. Use a seeded outcome per event. Preserve the parent system and selection as the host changes. Prevent repeat explosions on reload or at accelerated speed. Keep hazards, destruction, mining, colonization and route changes outside this inspection release. Any later gameplay effects require explicit Rust rules, save migration and campaign tests.

**Exit** Pause, accelerate, save and reload before, during and after a flare. Compare phase, remnant and selection with uninterrupted playback. Test edge-on lensing, beam visibility and reduced motion. No active city or shipment changes because an effect was viewed.

### V3.4 — Strategic integration and release

Integrate discovery, search, class glyphs, event history and the selected-object panel into UMAP 4. Explain inspection limits in context. Hide invalid mission and settlement actions. Keep selected objects visible through overlapping labels and allow keyboard navigation without precision pointing.

**Exit** Discover and inspect all eight families from a normal campaign. Verify Back, Home, cross-system search, unknown systems and a mid-flight save. Release only after the evidence below is recorded.

## Verification and evidence

- Extend [catalog tests](../bench/planet-catalog.test.mjs) with deterministic seed sweeps, object uniqueness, bounded queries, malformed IDs, legacy saves and read-only inspection. Keep the 48-world seam checks. Run cargo test, strict Clippy, npm run unit, npm run lint and npm run build.
- Use Chrome on port 5194 with release Wasm, seed 1842 and 12 × 12 and 32 × 32 cities. Repeat scale-sensitive checks at 64 × 64 and 128 × 128. Run [zoom journeys](../bench/zoom-journey-browser.mjs), [existing materials](../bench/planet-materials-browser.mjs) and a new celestial browser scenario. Include wheel, pinch, rapid reversal, narrow screens, hidden HUD, reduced motion and WebGL error checks.
- Capture the same seven systems before and after, plus a sector overview and close-up for each of 24 specimens. For new objects use the original host view as the baseline. Include short clips for flybys, pulsars and supernovae. Record seed, tick, camera, viewport, GPU and build in an indexed gallery.
- Benchmark the same camera script before and after on an idle machine. Report FPS, p50/p95 frame time, simulation tick p95, draw calls, GPU uploads and retained memory after 20 round trips. Target 60 FPS, 10 Hz simulation, p95 ticks below 10 ms and no continuing growth after cache warm-up. Reduce dust, shell detail and lensing resolution first. Preserve selection and camera continuity.
