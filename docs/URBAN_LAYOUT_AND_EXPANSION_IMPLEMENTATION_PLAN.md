# Pexil World · Urban layouts and city expansion

**Implementation proposal — 36 procedural planning styles, incremental growth and one persistent city map**

This extends the approved design direction discussed for city layouts and expansion. Implementation has yet to begin. The [Road and Zoning Toolset](MAP_ROAD_AND_ZONING_TOOLS.md), [City Simulation Implementation Plan](CITY_SIMULATION_IMPLEMENTATION_PLAN.md), [simulation progress](CITY_SIMULATION_PROGRESS.md) and [planetary campaign](PLANETARY_4X.md) remain the foundation for existing game systems. The milestone names in this proposal are local to this feature.

## 1. Intended player experience

A player can found a modest settlement using a recognizable planning style, develop a portion of that plan, and expand in response to terrain, population, employment, traffic, public services and funding. The original settlement survives as an identifiable part of the wider city. New districts can inherit its style or introduce another.

The system supports the following complete loop.

1. Found a settlement and survey the accessible land. Select the first development boundary, desired growth capacity and budget.
2. Open **City Planning**, choose one of 36 planning styles, and select the center, orientation, block size and desired street hierarchy. The planner suggests sensible parameters and entrances for the selected land.
3. Generate up to three viable alternatives from the selected style. Inspect planned streets, zones, parks, utility routes, civic centers, buildable parcels and estimated construction phases directly on the map.
4. Choose an alternative, refine the alignment or protected areas, review the costs and dependencies, and approve all or a selected viable phase.
5. Watch existing construction crews, material deliveries, road commissioning, utilities, development and resident activity carry out the approved work.
6. When growth is needed, select a new boundary, a direction, an outer ring, a transit corridor or a satellite site. Repeat the planning process using the existing city's network as a starting constraint.
7. Revisit the master plan, revise future proposals, and deliberately redevelop older areas when worthwhile. Inspect actual traffic and resident effects after each commissioned phase.

### 1.1 Urban scale and continuity

- The selected preset applies to a **district, corridor or particular expansion phase**. A city can contain multiple styles and centers. The plan can be revisited throughout the game.
- The first settlement defines an initial civic center. A city may develop several distinct centers, including new commercial, industrial and transit hubs.
- Existing roads, occupied buildings, protected land and active construction are hard constraints for ordinary planning. Road upgrades and demolition are separately priced redevelopment projects with traffic and occupancy checks.
- The master plan is an editable long-term spatial strategy, with optional land reservations for future arterials, utility corridors, transit and parks. Construction follows approved projects with actual funding and resources.
- Founding and expansion use the existing continuous local map and its supported dimensions (12, 24, 32, 64 and 128 plots per side). A generous initial survey allows expansion without moving existing coordinates or changing IDs. At the survey limit, show remaining eligible land and the existing regional planning options. Extending a local city beyond its surveyed map would require a coordinate-stable regional map extension and is a subsequent scope decision.
- In Management and Campaign, use the established budgets, progression, utilities, life support and construction rules. Sandbox offers preview, revision, direct application and undo through its existing editor semantics. Campaign cities have independent planning states under the campaign's shared clock.

## 2. Current implementation and engineering impact

| Component | Current behavior | Required extension |
|---|---|---|
| `crates/core/src/plan.rs`, `roads.rs` | Row-major grid segment IDs, two lane strips per street, fixed junction anchors and bypass/express links | Authoritative variable-geometry streets and junctions with persistent IDs, road-width/class metadata, explicit intersections, and a legacy adapter |
| `crates/core/src/management.rs` | When `Directive.roads` is empty, `City::assess` selects grid segments intersecting the area. Greenfield planning connects to existing or approved roads. `City::approve` re-assesses revision and commits work | Add explicit urban layout requests, generated alternatives and master-plan reservations. Compile selected layouts into verified, phased projects using the existing economy |
| `crates/core/src/terrain.rs` | Seeded Neon Bay survey, curvature on grid anchors, three surveyed bridge alignments and individual diagonal corridors | Generalize terrain queries, right-of-way validation, bridge/earthwork dependencies and planned corridor geometry for every applicable style |
| `crates/core/src/population.rs`, `traffic.rs` | Grid plot-to-junction lookup. Live road updates preserve existing lane IDs and append corridor links on existing nodes | Use an explicit parcel entrance mapping. Allocate and safely append new junctions and links, update routing, drainage, pending queues, visible vehicles and route caches |
| `crates/core/src/utilities.rs`, `logistics.rs`, `bus.rs`, `rail.rs`, `services.rs` | Plot/segment-indexed connectivity, service coverage and operations | Resolve actual road/utility endpoints and site entrances so new districts participate in working city systems. Retain the appropriate protected crossings and regional transit interfaces |
| `src/world.ts`, voxel geometry and tile workers | 50-unit plot pitch, integer lot IDs, fixed building footprints | Keep plot IDs and procedural building assets for occupied sites. Introduce surveyed parcel shapes, valid build pads, frontage, footprint orientation and an explicit site-placement transform for generated vacant land |
| `src/planning.ts`, `src/management.ts`, `main.ts`, `index.html`, `style.css` | Polygon/rectangle area tools, directive form, build panel, draft road selection and proposal review | Add an integrated style gallery, parameter controls, alternatives, expansion editing and master-plan overlays using the same map and project review |
| `src/streets.ts`, `src/terrain.ts`, `src/road-editor.ts`, `src/construction.ts` | Fixed road meshes, surveyed curvature, road overlays and active worksites | Render, select, edit and construct the same authoritative road/parcel geometry used by Rust. Preserve the current isometric pixel/voxel visual identity |
| `crates/core/src/lib.rs`, `campaign.rs` | Bincode snapshot v19 and loaders for v16–18. Persisted local and offscreen cities | Versioned migration for geometry, planning and ID mappings. Test the binary schemas and existing save/load compatibility explicitly |

The existing organic map demonstrates curved roads and one-off diagonal connections. Grid-derived plot entrances, lane IDs, simulation arrays, utility conduits and rendering are still core dependencies. Authentic rings, hexagonal blocks, new intersections and arbitrary expansions require addressing those dependencies. Complete the geometry/runtime foundation before exposing layouts that depend on it.

## 3. Shared planning architecture

### 3.1 Authoritative model

Implement the generator and validation in Rust/Wasm. TypeScript owns input, map interaction and rendering. Begin with a pure generator that accepts immutable source data. Integrate it through the existing simulation worker and management command surface. A proposed module organization is `urban_layout` for generator recipes and geometry, plus an extension of the current road and management modules for runtime integration. Name modules according to the code structure at implementation time.

| Record | Proposed fields and responsibility |
|---|---|
| `LayoutStyle` | Stable snake-case preset ID, generator version, allowed parameter ranges, terrain prerequisites, default road classes and land-use preferences |
| `LayoutRequest` | City ID, source revision, area polygon with exclusions, style, layout seed, expansion mode, selected anchors and entrances, target capacity, budget, settings, preserved sites/roads and optional master-plan reservation IDs |
| `LayoutCandidate` | Local candidate ID and deterministic digest, exact proposed geometry, parcel/build-pad assignments, open-space/land-use plan, network connections, infrastructure requirements, phases, estimates and validation findings |
| `Junction` | Persistent ID, world coordinates, elevation, connection/turn metadata and historical status. Runtime graph indices may be mapped from IDs |
| `Street` | Persistent physical ID, junction endpoints, centerline, elevation profile, class, width, lane configuration, footprint, road/access and construction state, parent lineage if divided |
| `Lane` | Stable association with physical street and direction, traversal cost, capacity, restrictions and runtime index mapping |
| `Parcel` | Persistent parcel ID, polygon, land-use, eligible build pads/site IDs, frontage/entrance IDs, development limits, reservations and terrain status |
| `UrbanDistrict` | Geographic area, canonical name, style provenance, center(s), development phases, neighbor/access relationships and planning origin |
| `MasterPlan` | Versioned spatial strategy per city, district boundaries/centers, reserved corridors/land, future concepts and references to approved plans. Actual assets and projects remain authoritative in the existing simulation |
| `ExpansionRequest` | Target area and mode, selected existing city anchors, desired function/capacity, style inheritance or chosen style, connection constraints, phase budget and priority |
| `LayoutPlan` | Approved immutable geometry version with dependencies and project IDs, approved against a specific city revision. Links retain their approved construction and commissioning history |

Use canonical quantized world coordinates (for example integer subunits) in geometry comparisons. Define precision and snap tolerance in the implementation and keep it separate from the renderer's floating-point coordinates. Sort candidate input collections and canonicalize geometry before hashing. Keep stable source IDs across edits, and allocate permanent IDs only when an approved transaction commits. Preserve existing IDs and map candidate-local IDs to allocated IDs exactly once. Internal array indices and original legacy grid IDs need explicit translation.

### 3.2 Shared generation pipeline

Every style uses the same implementation stages. Each recipe supplies only its characteristic street skeleton, local subdivision rules and defaults.

```mermaid
flowchart TD
  A[City snapshot, selection, style and seed] --> B[Survey feasible land, constraints and entry anchors]
  B --> C[Create primary street skeleton]
  C --> D[Clip, snap, connect and repair junctions]
  D --> E[Generate secondary streets and road footprints]
  E --> F[Extract blocks, parcels, build pads and entrances]
  F --> G[Assign land use, public space, utilities and transit]
  G --> H[Validate staged access, cost and environmental constraints]
  H --> I{Feasible?}
  I -->|Yes| J[Score and show alternatives]
  I -->|Repair within limits| C
  I -->|No| K[Explain blocking constraints and feasible input changes]
  J --> L[Player selects or edits]
  L --> M[Revalidate and compile approved phases]
  M --> N[Existing construction and simulation]
```

1. **Survey.** Intersect the requested region with the local world and legal buildable land. Classify occupied/protected parcels, water, slope, floodplain, existing/approved rights-of-way, desired entrances, level crossings and optional reserved areas. Determine actual buildable area before estimating capacity.
2. **Primary graph.** Place the center or spine(s) using the explicit player anchor, entrance priorities, terrain and style requirements. Generate arterial/collector centerlines analytically or with a constrained path search. Generate the symbolic layout in local axes and transform it into world coordinates.
3. **Topology.** Clip curves against the effective planning area, carve road footprints, snap eligible endpoints to existing nodes, split true same-level crossings, preserve separate levels and create explicit bridge/ramp work when supported. Merge nearly duplicate junctions with a tolerance. Reject tiny road fragments, acute unusable junctions and unauthorized overlaps.
4. **Secondary network.** Fill selected districts with compatible local streets and pedestrian paths. Maintain block-size targets, useful alternative routes and a serviceable street hierarchy. Preserve the identifiable signature of the chosen style while adapting edge districts to the boundary.
5. **Land.** Extract faces of the bounded road graph, subtract rights-of-way, forbidden terrain and reserved green/open space, and subdivide faces into viable frontage parcels. Select stable build pads whose complete building footprints fit the parcel, including setbacks and orientation. The player can retain unusual leftover areas as gardens, public land or future reserves.
6. **Access.** Attach every proposed development pad to a legal street entrance and utility graph. Assess freight turns, pedestrian access and emergency/service coverage. Merge candidate streets with commissioned streets and valid approved dependencies for access analysis. Phases must separately pass their own commissioning checks.
7. **Validation and scoring.** Evaluate distinctive geometry, terrain, cost, route connectivity, accessible capacity, public space, network redundancy and fit to requested functions. Repair bounded failures or reject the candidate with a concrete cause. Compare viable alternatives under the same request.
8. **Construction compilation.** Allocate phased street and infrastructure projects, then buildings and services using existing catalog/capacity calculations. Use the exact approved geometry for commissioning and visuals.

Use the procedural generation approach from the terrain system, with a versioned PRNG, independent streams for primary skeleton, local subdivision, land use and decoration, and a saved canonical candidate. Fix the seed when adjusting a parameter so the player can see the effect of the adjustment. Generate alternative seeds deterministically from the request seed and alternative index, with bounded repair attempts and a reproducible selection order.

### 3.3 Geometry and road hierarchy

| Road role | Generation rule | Gameplay and visual role |
|---|---|---|
| Arterial / major avenue | Connect main entrances, urban centers, trunk utility routes and major transit corridors. Protect continuous alignment | High-capacity road and visible urban structure. Wider paved surface and optional medians |
| Collector | Join multiple local blocks to arterials, branching intersections or ring roads | Distribute traffic and support buses/services |
| Local street | Frontage for valid parcels and routes between blocks | Narrower roads, building access, walking infrastructure |
| Pedestrian path | Connect plazas, parks, stops, gardens and local destinations | Walking connectivity. Access rules distinguish pedestrians from freight/ordinary cars |
| Freight road | Dedicated connector from industry/depots to collectors or regional access | Truck capacity, turning clearance and reduced residential through-traffic |
| Bridge / grade-separated connection | Explicit surveyed crossing with elevation, structural footprint and dependency | Construction cost, actual lane/utility crossing and separate graph levels |

Road width, target speed/capacity, minimum junction separation and curvature limits must be centralized in a calibration table derived from the present 50-world-unit lot scale. Start by preserving the current two-way street dimensions and lane behavior, measure the additional classes before tuning them, and distinguish render width from network capacity. The catalog below uses block counts and angles as initial defaults because the exact unit-to-distance calibration needs playtesting.

Centerlines are straight segments or bounded sampled curves, with an elevation profile and road footprint derived from the same authoritative source. Intersections must share a real junction ID at the same elevation. Existing high-volume corridors keep their current alignments and protected connections. If a proposed connection requires splitting a live road, commission the new junction through an explicit phased change that drains affected lanes and remaps routes safely. Endpoint connections are the first supported live-edit case.

### 3.4 Parcel and building strategy

Implementation proceeds in two compatible layers. First, retain existing grid site IDs and building footprints, filter each candidate pad by intersection with actual new road rights-of-way and reserve land, and attach it using actual frontage access. This supports meaningful early styles while retaining occupied sites and the existing catalog. Newly generated roads must be able to reach the new sites directly.

Second, create genuine polygonal blocks and subdivisions for the complex styles. Reuse existing building templates with a per-site transform and valid build pad. A parcel can contain several development pads and each actual household/business stays associated with its persistent site ID. Never duplicate a building capacity because a group of site IDs shares a parcel. Existing sites keep their IDs and world positions. Reserve road/utility surfaces before parcel allocation.

A phase-ready parcel meets the following conditions.

- A valid non-overlapping polygon and minimum usable area for the intended building footprint, including access/setback space.
- A legal road entrance connected to the commissioned network, or a specific enforceable road-project dependency.
- Defined power and water service connections and any required life-support, freight and emergency access dependencies.
- Suitable terrain, slope and flood protection for the land use. Building and construction mesh geometry must fit the same approved pad.

The land-use generator respects manually marked zones and conserved land. Suggested allocation follows demand, accessibility and the style's character, for example commercial/civic uses at a ring hub, logistics close to a freight arterial, housing around green loops, and parks on inaccessible leftovers. Existing demand, density and building-catalog limits determine actual occupied capacity.

## 4. Complete 36-layout catalog

All 36 names below correspond to the reviewed layout catalog. Each preset has a stable identifier, recognizable primary geometry, tunable characteristic parameters, a local subdivision policy and an acceptance condition. An unsuitable site can return a specific explanation and suggest a feasible boundary, size or terrain selection. Hybrid is a composition of presets in distinct districts using shared connections.

**Release group A** uses compatible subsets of the current street graph while the common topology work is completed. **B** uses the generalized straight-line graph and parcel access. **C** adds curved and radial geometry. **D** uses terrain, specialized systems or multi-style composition. The groups indicate engineering dependencies. Terrain styles can be completed in parallel where their shared geometry is ready.

### 4.1 Core urban patterns (12)

| ID / preset | Generation recipe and defaults | Local streets, zoning and expansion | Acceptance condition / group |
|---|---|---|---|
| 01 `classic_grid` · Classic grid | Orthogonal axes, equal or independently adjustable block spacing, 0° orientation. Keep an arterial every 3–5 local blocks | Rectangular frontage parcels. Residential/business mix. Extend existing rows and columns through the boundary | Continuous axes. Rectangular blocks on flat land. Legacy empty automatic directive retains equivalent behavior. A |
| 02 `cross` · Cross / civic axis | Two perpendicular main avenues centered on a reserved civic plaza. 2–4 blocks of growth along each arm. Configurable arm lengths and width | Quadrants receive local streets, collector loops and accessible plazas. Extend any selected arm as later development | Four recognizable arms and an accessible civic center. At least two independent connections for developed quadrants when site permits. A for grid-aligned, B for arbitrary orientation |
| 03 `bagua` · Bagua / octagonal rings | Eight compass bearings at 45° increments. Construct a central public space, 1–3 regular octagonal rings and eight gate/radial alignments. Vary ring pitch and orientation | Subdivide wedge blocks into usable pads while preserving the eight-sided form. Commercial/civic at inner ring. Add external full/partial octagonal bands or connect an outer gate | Octagonal ring(s), eight radial sectors on a suitable unblocked flat site. Connected real junctions at ring gates. Usable sector plots. B |
| 04 `ring_radial` · Ring & radial | Circular rings centered on selected anchor with 6–12 spokes. 1–3 rings, radial spacing and optional outer bypass | Divide annular sectors into parcels, route transit on rings/spokes. Append partial/full ring or extend spokes | Curved or consistently sampled ring(s), spoke intersections and accessible annular blocks. Independent ring routing. C |
| 05 `diagonal_boulevards` · Diagonal boulevards | Build orthogonal base blocks plus one or two long diagonal main corridors, accepting a chosen bearing | Split crossed blocks into viable triangular/trapezoidal plots, reserve central civic intersection. Carry a new diagonal toward growth boundary | Diagonal corridor physically traversable, real junctions at surface crossings, acute remnants handled as reserves/parks. B |
| 06 `hexagonal_honeycomb` · Hexagonal honeycomb | Tessellate flat-top or pointy-top regular hexagons using axial coordinates, adjustable radius and orientation. Deduplicate shared edges | Add collectors along continuous sequences of hex edges. Subdivide interior with short frontage streets if required. Append full or clipped cells at frontier | Recognizable hex blocks with three-way vertices and stable shared edges. No duplicate roads. B |
| 07 `linear_transit_spine` · Linear transit spine | One main corridor with 2–4 stop/hub anchors across selected area. Adjustable depth, stop spacing and cross streets | Higher density within transit catchments. Side grids with perpendicular collectors. Extend spine to next hub | Continuous main road with multiple access nodes, accessible side development and valid transit reservations. A |
| 08 `waterfront` · Waterfront | Trace developable shoreline with setback and a continuous collector. Connect landward roads to selected entrances and surveyed crossings | Waterfront promenade/public space, commercial access and landward blocks. Grow along shore in either direction | Road/parcel footprints respect water setbacks and flooded/protected land. Only legal bridge approaches, continuous waterfront access. D |
| 09 `organic` · Organic terrain-following | Sample terrain/land constraints. Generate cost-weighted center-to-entry paths and collector loops, then bounded irregular local blocks | Adapt curvature and block sizes to terrain, existing assets, land-use needs and slope. Extend naturally around obstacles | Connected curved/angled streets, acceptable slope/radius, distinct seeds and usable irregular plots. Preserve protected land. D |
| 10 `garden_city` · Garden city | Central public green and 3–6 curved neighborhood loops with cross-connections and radial access routes | Low/mid-density housing, walkable civic and commercial nodes, protected green space. Add another loop or satellite garden | Connected loops and accessible central park. Each inhabited loop has meaningful road access and a legal walking option. C |
| 11 `polycentric` · Polycentric hubs | Choose 2–4 distinct feasible centers with separation, connect them with collectors/arterials, grow local grids around each | Each hub has housing, jobs and civic/transit access. Retain green corridors. Add a new hub or connect expanding hub edges | Two or more usable centers connected to the city, with functional internal blocks and no artificial duplicated hubs. A for grid hubs. B/C for arbitrary local styles |
| 12 `hybrid` · Hybrid master plan | Partition development region into multiple chosen subdistricts by terrain, reserves and existing boundaries. Assign other preset IDs per district. Generate shared trunk graph first | Each district keeps its own recognizable form. Intermediate parcels/collectors connect styles. Extend any existing district or add a new type | At least two distinct chosen styles visible, shared junction/utility connectivity and coherent border geometry. D |

### 4.2 Geometric tessellations (6)

| ID / preset | Generation recipe and defaults | Local streets, zoning and expansion | Acceptance condition / group |
|---|---|---|---|
| 13 `rotated_diamond_grid` · Rotated diamond grid | Transform the orthogonal grid by a configurable 15–75° bearing, default 45°, aligned to a diagonal entrance if appropriate | Fill rotated rectangular blocks. Transition edge strips to existing axes and connect crossings. Extend transformed rows | Full transformed straight axes and usable diagonal-facing parcels on suitable land. Intersections match existing roads. B |
| 14 `triangular_mesh` · Triangular mesh | Three families of parallel streets at 0°, 60°, 120° using adjustable triangular edge length | Use triangles as blocks, subdivide sufficiently large triangles into usable pads. Extend lattice cells | Recognizable equilateral or near-equilateral cells and true shared vertices. Acute pieces below footprint limits reserved. B |
| 15 `staggered_brick_grid` · Staggered brick grid | Parallel rows of blocks. Shift perpendicular connectors in alternate rows by half a block or an adjustable offset | T-junctions distribute local circulation, connect collectors across rows. Extend by stagger parity | Repeated alternating offset connectors and connected rows, with no disconnected stubs at T-junctions. A on compatible spacing. B for arbitrary offsets |
| 16 `superblocks` · Superblocks | Arterials ring large units of 3×3 or 4×4 standard blocks. Each unit gets internal low-speed loops and pedestrian connections | Central courtyards or green spaces, local services and mixed use on edges. Append large units at arterials | Visible arterial-bounded units, internal access to every proposed pad, protected interior public land and through-traffic controlled by actual road class. A |
| 17 `herringbone` · Herringbone | Two or more spines with alternating mirrored oblique local branches, default 45°–60°. Perimeter collectors join ends | Subdivide angled blocks, locate small local centers at spines. Repeat or mirror a branch module | Alternating directional branches remain legible. Edge connections avoid unnecessary dead ends. B |
| 18 `octagon_square_lattice` · Octagon-square lattice | Tile with regular octagons and interstitial squares (truncated square topology). Adjustable cell size and rotation | Allocate larger octagons to residential/mixed-use and smaller squares to suitable pads or civic space. Append complete tile modules | Both face shapes exist and the common edges share IDs. Small-square sizing supports their intended use. B |

### 4.3 Monumental and symmetrical (6)

| ID / preset | Generation recipe and defaults | Local streets, zoning and expansion | Acceptance condition / group |
|---|---|---|---|
| 19 `concentric_squares` · Concentric squares | Centered nested square/rectangular ring roads, 1–4 bands and cardinal connectors. Adjustable aspect ratio | Outer belts and corner blocks with civic core. Extend a new square band or individual quadrant | Closed nested rectilinear rings and useful cardinal connections. Routes avoid cutting the reserved civic core. A for grid-aligned. B for rotated geometry |
| 20 `star_citadel` · Star citadel | Construct 5–8 radial points with alternating inner and outer radii, enclosed core and radial gates. Default six points | Inward collector ring and suitable wedge blocks. Reserve narrow tips as parks/civic landmarks. Extend outward from gates | Distinct star outline with connected gates and interior streets. No unsafe angle or unusable tip counted as development capacity. B |
| 21 `radial_fan` · Radial fan | Select gateway on a boundary, form a sector of adjustable opening angle (60–180°), radial spokes and 1–3 fan-shaped cross-arc roads | Grow accessible wedge blocks away from harbor/station/central gate. Increase fan radius or open another adjoining sector | Diverging primary routes and curved/segmented cross arcs, useful access across sectors, gateway capacity assessed. C |
| 22 `spiral_boulevard` · Spiral boulevard | Sample an Archimedean-style curve with adjustable turn count and spacing, add a central plaza and transverse shortcuts | Develop annular strip blocks with frontage. Add radial connectors to avoid long detours. Extend outer turn | Recognizable spiral and at least one independent shortcut/collector system connecting turns. Acceptable curve radii and route lengths. C |
| 23 `rotational_pinwheel` · Rotational pinwheel | Design four bent arterial arms related by quarter-turn symmetry around a civic center. Adjustable arm length, turn direction and offset | Subdivide arm districts with local grids/corners, add external loop or inter-arm links. Extend arms consistently | Four visually rotational arms on unobstructed land, connected core and edge streets, preserved existing center. B |
| 24 `twin_rings` · Twin rings | Choose two separated centers, each with 1–2 circular rings, local spokes and a shared inter-center boulevard | Distinct mixed-use/residential centers. Place shared services along trunk. Grow outer rings or a third separate district using another style | Two real ring centers with a traversable inter-center road and individually accessible ring blocks. C |

### 4.4 Corridor and branching layouts (6)

| ID / preset | Generation recipe and defaults | Local streets, zoning and expansion | Acceptance condition / group |
|---|---|---|---|
| 25 `trident_avenues` · Trident avenues | Main spine and two angled arms converge at a chosen gateway or plaza. Adjustable opening angle and arm length | Local blocks between arms with transverse connectors and a public focal point. Extend any arm | Three distinct major routes and one connected common gateway. Transverse access reduces unnecessary trips through the gateway. B |
| 26 `fishbone` · Fishbone | A longitudinal spine, bilateral diagonal branches with fixed/variable interval and mirrored direction options | Connect branch ends where feasible, subdivide strips for frontage. Extend spine and repeat branch pairs | Repeated diagonal ribs and a continuous spine, with legal exits and accessible development sites. B |
| 27 `ladder_avenues` · Ladder avenues | Two parallel arterial rails with regular perpendicular rungs. Adjustable spacing, offset, cross-link count and end connections | Rectangular neighborhoods between rails, services/transit near rungs. Add more rungs along rails | Two continuous connected spines with several transverse routes and actual frontage on proposed building pads. A |
| 28 `crescent` · Crescent city | Two to three parallel offset arcs around an open landscape/civic edge, connected by selected radial cross streets | Crescent-shaped blocks with central green/amenity reserve. Extend both arc ends or add a larger arc | Distinct arcs around a reserved open area and functioning cross-links. No remnant parcel overlaps curvature setbacks. C |
| 29 `green_finger` · Green finger plan | Main spine plus parallel development fingers separated by reserved continuous green belts. Spacing and belt width adjustable | Local streets inside each finger. Entrances and public access at collector/transit spine. Extend a finger or add one | Continuous protected green corridors remain clear and each development finger has network access. A when grid-aligned. B for rotated patterns |
| 30 `braided_corridors` · Braided corridors | Sample two offset wave-like major paths, choose crossing points deliberately and join corridor-side loops. Adjustable amplitude and wavelength | Curved lens/strip blocks, collectors and explicit junctions at every same-level crossing. Extend another wave section | Distinct interwoven corridors, connected topology, no phantom crossings or unsupported overpasses. C |

### 4.5 Terrain and planetary settlements (6)

| ID / preset | Generation recipe and defaults | Local streets, zoning and expansion | Acceptance condition / group |
|---|---|---|---|
| 31 `canal_city` · Canal city | Use surveyed existing water channels or approved water-engineering corridors to form a channel lattice. Streets run on stable banks with selected crossings | Waterfront blocks, walking paths, parks and bridges. Extend channels/bank streets with engineering and crossing projects | Water geometry and bridge dependencies reflect the real terrain, with accessible dry plots. Natural-channel variant uses existing survey. An engineered canal requires a real terrain/waterway construction command and water-impact validation. D |
| 32 `archipelago` · Archipelago | Identify viable disconnected land components, establish a small hub on sufficient islands and generate a minimum-cost surveyed connection graph. Add useful redundant links where feasible | Internal loops/blocks on islands, bridge approach reserves and coastal services. Expand to another island by commissioning its connection | Every occupied island is connected to required road/freight/utility access before development. Requires actual terrain components and feasible crossings. Otherwise report suitable survey targets. D |
| 33 `hillside_terraces` · Hillside terraces | Follow elevation contours for longitudinal streets and fit pads into viable bands. Connect levels via grade-limited switchbacks and supported grade projects | Terraced rows of plots, public viewpoints and preserved steep land. Extend adjacent contour band | Measured grades and pad elevations satisfy supported terrain limits, real grade projects and road access to each terrace. Retain safety and protected land. D |
| 34 `canyon` · Canyon settlements | Survey two stable banks or terrace shelves around a ravine. Generate longitudinal streets, connect across at surveyed bridge points | Linear clusters on each usable side, protect canyon floor and provide stable bridge approaches. Extend along valley | Actual ravine/terrain constraint, lawful crossings, parcel footprints on stable land and cross-bank accessibility after commissioning. D |
| 35 `crater_habitat` · Crater habitat | Survey viable crater floor/rim or comparable enclosed terrain, choose one or more habitat anchors and construct concentric or elliptical internal roads and spokes | Place biospheres, habitat modules, utilities and logistics close to hubs. Reserve crater edge and life-support routes. Expand with rim/interior ring or separate hub | Genuine crater/enclosed survey where required, safe road grades, actual offworld life-support and freight dependencies, capacity tied to supplied habitats. D |
| 36 `spaceport_industrial_spine` · Spaceport industrial spine | Reserve a launch/landing/assembly corridor, generate parallel freight access and modular depot, refinery and research blocks. Adjustable clearance and module spacing | Separate public/residential access where present, provide truck loops and utility/reserve corridors. Extend an industrial module or new logistics branch | Clearance around real launch-pad/spaceport footprint, usable freight routes, actual progression and research/utility/funding dependencies. Geometric variants available on suitable world sites. D |

### 4.6 Style prerequisites and small settlements

The gallery exposes every preset with a thumbnail and short explanation. Terrain-specific presets show exact requirements from the current survey. A small starting area may support a compact version of a style (one octagonal ring, one garden loop, one commercial corridor) with smaller block counts. Use geometry/footprint validation to determine the minimum viable area dynamically. An area incapable of expressing a preset's defining geometry should report the reason and preview the needed boundary or suitable site.

The 36 recipes use shared geometric primitives including rectangular, staggered and transformed lattices, polygonal tessellation, closed loops, concentric bands, arcs, radial connectors, branching spines, constrained pathfinding and hybrid districts. Adding new presets uses these existing tested primitives. The release accepts a named style only when its own signature geometry, parcel access and actual street simulation pass.

## 5. City expansion system

### 5.1 Expansion modes

| Mode | Player controls | Planner behavior |
|---|---|---|
| Directional | Select a frontier, compass direction or custom polygon. Choose scale/capacity and optional style | Determine available land on chosen side, find valid border anchors and connect a new district to existing networks |
| Pattern continuation | Select the existing district/style and direction or next phase | Extend existing grid lines, hex tiles, Bagua gates, fan sectors, outer rings or branches using original anchor, orientation and spacing metadata |
| Ring / belt | Select city or local center and inner/outer boundary. Optionally select ring sectors | Reserve or develop circumferential arterial/collector and accessible bands around the built area. Adapt ring/outer band to terrain and neighboring districts |
| Corridor | Select two anchors, an existing arterial/transit spine or intended access point, set width and hubs | Connect with a continuous trunk and grow discrete local neighborhoods/blocks with adequate station/road access |
| Satellite | Choose a separated eligible center and target function. Choose connection preference | Generate a distinct district with a staged connector, utilities, transport and services. Accessible before its buildings commission |
| Infill | Select a vacant or under-served existing area | Fill eligible frontage parcels, improve local streets and service capacity while respecting existing geometry and reservations |
| Redevelopment | Select explicitly affected sites/roads and replacement proposal | Assess relocation, road drainage, replacement access, funding and service continuity. Submit priced phased works after player review |

The planner offers a suggested mode and feasible directions based on surveyed land, congestion, accessible jobs/homes, infrastructure headroom, build cost, freight access and the player's objective. A player can select any feasible direction or manually define an area. Suggestions amount to proposals. Approval controls construction.

### 5.2 City and master-plan map states

The player sees one continuous isometric map at every stage. Provide a map overlay selectable in the existing Plan/Layer tools.

| State | Spatial representation | Interaction |
|---|---|---|
| Commissioned | Real road/building meshes, colored zoning and stable city labels | Inspect actual trips, residents, services and economy |
| Under construction | Actual worksite and stage/progress marker with approved geometry | Inspect project dependencies, status and cost |
| Approved queued | Thin solid or work-dashed alignment and reserved parcel outline distinct from actual construction | Inspect schedule, budget and permissible changes |
| Future master-plan reservation | Low-opacity corridor or land-use outline with reservation marker | Revise or remove reservation when no approved work depends on it |
| Active proposal | Prominent dashed candidate geometry and translucent destination parcels/build pads. Same world position as the existing city | Compare alternatives, change settings/anchors, revalidate and approve |
| Conflict | Red outline or hatching and reason at the relevant obstruction | Refine boundary, geometry, prerequisites or authorized redevelopment |

Hide inactive proposal geometry from normal Explore view. Provide master-plan visibility toggle and optional road, zoning, services and utilities layers using existing map navigation. Maintain viewport, selection, time and current city when changing an overlay, selecting an alternative or switching cities. Use a color and line/fill pattern plus legend for each state.

An expansion preview uses the existing city position and camera, so the player can see the exact junctions where new roads attach. Zooming to the boundary is optional. A satellite district can be in a different part of the local map, with its connector visible between old and new areas.

### 5.3 Generating a connected expansion

1. Compute the developed footprint from commissioned roads and buildings and include approved projects and reserved areas as separate constraints. The expansion starting boundary is the actual accessible edge of development, derived from geometry and parcel availability.
2. Intersect the chosen region with feasible vacant land. For directional growth, sample frontier segments within the indicated angle and rank usable access nodes. For pattern continuation, recover the original district's style anchors and spacing.
3. Select connection candidates on compatible roads at appropriate elevation. Prefer junctions and continuing reserved roads, then safe extensions. Propose a new mid-segment junction only after the topology-change system supports it. Account for existing traffic, geometry, water, grade and protected parcels.
4. Generate local primary and secondary roads in the expansion region. Preserve existing roads and buildings in graph assembly, reuse approved connections as dependencies, and merge candidate links with actual matching endpoints and reuse shared pavement.
5. Connect all developable candidate components to the existing city. Aim for two useful independent route connections for larger districts where geography permits. Small or island areas with a single feasible connector show the dependency and accessibility implications. Treat a gateway without a legal public road as an explicit connection project.
6. Reserve the power, water, freight and public access corridors required by the candidate. Assess utility headroom and infrastructure dependencies against existing city state. A satellite or planetary district may require a new local source or life-support facility.
7. Score candidates and display affected existing corridors, capacity estimates, dependencies, cost and the next viable construction phase. Retain the geometry, seed, source revision and district identity upon acceptance.

### 5.4 Master-plan editing and reservations

The master plan contains the desired urban structure and optional reserved corridors. It can include a city center, multiple future district centers, ring-road intentions and future corridors with rough geometry. The player can reserve some corridors to protect them from private infill and building placement. A reservation stores a future land claim. Road, utility and construction projects enter the queue through approval. The effect of the reservation on available land is visible in review.

- Save future intentions as editable master-plan entries and preview candidate alignments in the same map position.
- When a plan becomes approved, store its exact geometry and dependencies. Replacing a future reservation increments the city revision and triggers assessment of affected drafts. Reservation release checks references from approved projects and other reservations.
- Reuse the existing cancellation rules for queued construction without delivered materials, shared infrastructure dependencies, escrow and in-flight freight. Changes to started or completed construction follow the existing project/redevelopment rules. For a completed street, preserve the live graph while the replacement works are being commissioned and affected lanes drain.
- An untouched draft can be discarded or regenerated without consuming game funds, materials or changing resident state. If an approval becomes stale, keep its preview, show the reason, and reassess against current city geometry before a fresh approval.

### 5.5 Worked growth sequence

| Step | Example player action | Existing city after the step |
|---|---|---|
| Founding | Choose Bagua, center plaza and one octagonal ring. Approve one starter sector and required access/utilities | Commissioned roads and buildings occupy the first sector. The remaining ring may appear as a saved future concept/reservation |
| First growth | Continue the Bagua pattern into other sectors as housing demand rises | The original ring grows into a coherent first district, its civic plaza and entrance retained |
| Directional growth | Select eastern vacant land, choose Classic Grid or Diagonal Boulevards. Connect two existing Bagua gates where feasible | Two districts coexist with real inter-district trips and shared or expanded trunk utilities |
| Waterfront | Select southern surveyed shoreline, choose Waterfront, connect existing collector and construct required bridge or services | A third distinct neighborhood grows along actual geography |
| Ring integration | Select a belt around the developed districts, reserve bypass segments and approve the viable portions | A new connection serves both old and new districts. The player can commission it in funded stages |
| Secondary center | Select a satellite site and Garden City or Polycentric Hubs, generate regional/local access and utilities | A functioning multi-center city or region, depending on location scope |
| Further revisions | Infill vacant parcels, upgrade congested arterials or authorize specific redevelopment | The city evolves from its accumulated history, with updated master-plan concepts and measured results |

This example uses a planned city center as the historical nucleus. The player may grow asymmetrically, select a different pattern later, or complete more of the original concept depending on gameplay goals.

## 6. Planning interface and player controls

Integrate the feature with the existing Plans panel and the current Build/Map Tools. Reuse selection, map previews, project review, pause controls, world navigation, advisor and construction tracking. Design the normal viewport to remain focused on the city geometry.

### 6.1 Flow and panels

| Screen / interaction | Contents and actions |
|---|---|
| Founding / selected district | Existing city/area summary, developed and eligible vacant land, housing/job capacity, dominant style if known. `Plan district`, `Expand` and `Master plan` actions appear when applicable |
| Expansion selector | Direction arrows on the city boundary, polygon/rectangle selection, area adjustment, mode selector. `Suggest area` uses deterministic assessment and remains editable |
| Style gallery | 36 small top-down diagrams from the catalog, grouped by the five catalog families. Search/filter by suitability or family if needed for navigation, selection highlight, name and short geometry description, terrain/size prerequisites and optional recommended styles |
| Style setup | Area boundary, center/anchor tool, orientation, density/block size, road hierarchy and style-specific controls. Existing/preserved sites and mandatory connection points are visible on the map |
| Candidate comparison | Up to three valid variants. Each has a concise spatial thumbnail, cost, road length, usable development capacity, connected entrances and additional infrastructure dependency. Selecting one updates the world overlay. `Regenerate`, `Refine` and `Review` remain available |
| Review | Existing live construction review extended with phase breakdown, affected areas, actual prerequisites, estimated material/cash cost, forecast capacity, blocked geometries and selected phase budget. Confirm geometry and scope before approval |
| Master plan | Named district list, center(s), style, reservation geometry, approved phases and current proposal. Toggle planning layers, select/edit future intent and connect to actual project tracking |
| Construction and outcome | Existing worksite rendering/queue/status. Monitor commissioned streets, supplied homes/jobs, actual occupancy, services, trip network and further planning proposals |

Default controls should offer a playable plan with minimal setup. Expand the advanced controls only for parameters relevant to the selected style. Use accessible labels, keyboard focus, clear error states, map hit tests and Escape/Clear Draft behavior compatible with the existing tools. A geometry/path edit should invalidate the affected candidate metrics until a new assessment completes.

### 6.2 Common and style-dependent settings

| Setting | Initial behavior |
|---|---|
| Layout style | Player choice or advisor recommendation. Saved stable ID |
| Seed / variant | Stable per layout request. `Regenerate` derives a new variant while preserving hard constraints. Explicit seed is optional in advanced settings |
| Existing district / inherit | Reuse selected district anchor, axes, block pitch, style settings and preserved infrastructure when continuing a pattern |
| Center and orientation | Editable anchor. 0–360° bearing when supported. Graph-aligned styles expose supported grid orientations until generalized geometry is available |
| Block size | Compact / standard / spacious presets with bounded numeric adjustment where appropriate. Measured against viable footprint and access requirements |
| Road density & hierarchy | Target block/street spacing and arterial spacing with class limits. Collector placement follows access and demand |
| Symmetry / adaptation | Controls allowable perturbation from intended geometry. Terrain/protected land/occupied structures always constrain valid geometry |
| Civic/public space | Center plaza, protected green-space target and optional reserve for public services. Show actual reserved land after generation |
| Expansion depth / extent | Boundary editing, ring count, corridor length, sector selection or desired number of blocks according to mode |
| Connections | Required and optional snapped existing nodes, existing future reservations, permitted bridge connections, utility tie-ins |
| Land-use and density | Existing residential/employment/industrial and public-service planning parameters. Optional mixed district allocation where supported, respecting progression and actual building capacities |
| Budget & phasing | Existing treasury/uncommitted budget and construction priority. Choose a proposed feasible phase and show full plan cost separately |

The following controls are specific to groups and map directly to the recipes in section 4. Ring/octagonal/square styles expose ring spacing and sector count. Hub styles expose hub count and separation. Tessellations expose cell radius/length and rotation. Corridor/branch styles expose spine bearing, branch angle/spacing, corridor depth. Terrain styles expose surveyed site, setback, permissible grades and crossing choices. The hybrid style exposes district-style assignments and shared trunk anchors. Provide bounded defaults and reset values by preset.

### 6.3 Candidate evaluation and selection

Keep selection transparent. All candidates must first satisfy hard geometry, site protection, access, terrain, utility/phase and budget rules for the selected approval scope. A large master-plan concept may exceed current budget and show feasible funded subphases.

For viable alternatives, compare normalized measures in an explainable deterministic score. Proposed initial weights are 25% road/network accessibility and redundancy, 20% requested home/job/service capacity, 20% construction/access/utility cost efficiency, 15% fidelity to selected style, 10% public/green land and 10% terrain adaptability and service headroom. Tune these weights after playtests. Avoid double-counting reserved or occupied land. Include only feasible building pads in capacity. User objective can adjust explicit weights, and ties use canonical stable ordering. Hard constraints are applied before scoring.

Use real graph metrics and construction quantities, including street length by class, new junction count, entry connections, reachability, independently connected access routes, eligible floor capacity, serviced parcels, utility expansion, estimated bridge/earthwork cost and land consumed. Use inexpensive route-distance samples and accessible jobs/services estimates. Clearly label forecasts and estimated cost/demand. The actual resident/traffic/economy simulation after construction remains the observed outcome. Prefer diverse viable alternatives when available, retaining the style signature while varying street spacing, local subdivision, fit or cost.

## 7. Construction, economy and operating city integration

### 7.1 Compile a candidate to executable phases

Reuse existing `Proposal`, `ApprovedPlan`, `Project`, `City::assess`, `City::approve`, `City::advance`, logistics, strategy budgets and service systems. Extend work/project data only where the new geometry requires it. Preserve existing direct-building placement, manual road drafts and legacy directives. An explicit layout mode distinguishes the new generator from the current default grid assessment.

A source of truth is the accepted candidate geometry. Compile the selected phase into a dependency DAG, with stable project IDs and cost/quantity totals. A phase may approve a coherent subset of a larger proposal if it has all prerequisite infrastructure, its construction staging access and a useful urban outcome. The remaining conceptual layout can be retained as editable future intent. Corridor reserves and rights-of-way protect approved project geometry from overlapping district plans.

```mermaid
flowchart TD
  A[Approve exact candidate and viable phase] --> B[Reserve footprints and funds]
  B --> C[Clear or grade eligible land, build required crossings]
  C --> D[Commission trunk access and road junctions]
  D --> E[Road collectors, local streets and utility connections]
  E --> F[Construction material delivery and public services]
  E --> G[Eligible building projects]
  F --> G
  G --> H[Occupancy, economic activity and actual journeys]
  H --> I[Resident effects and further expansion assessment]
```

Use the existing worksite access and material delivery mechanism to build enabling roads from commissioned access or a valid founding access point. A new site can receive freight only when the required road connection is operational. Sequence earthwork/bridge prerequisites and trunk segments from reachable staging locations, followed by local roads and utility branches. Validate the dependency graph to avoid a road that requires freight from a building whose access depends on that same road.

### 7.2 Cost and capacity accounting

- Use actual road footprint length/width/class, bridge/earthwork quantities, build pads, utilities, and catalog building types to compute cost, material and construction duration. Calibrate per-world-unit values against current grid road and corridor projects. The same quantity routine drives preview, commitment and work orders.
- Reserve public and private funds using the existing strategy/economy mechanisms. Approval commits resources once, logistics deliveries transfer actual inventory and payment, and completion changes commissioned state once. Keep the existing public/private funding distinctions.
- Reuse prior approved projects providing the same connection as dependencies. Geometry overlaps and site reservations are checked before funds commit. If funding changes, return an updated review.
- Define a safe road-network installation transaction at commissioning. Validate the new geometry against the current graph, append/allocate runtime IDs, initialize new lane/junction arrays, maintain existing pending trips, and activate only commissioned/available links. Recheck actual road access and utilities before dependent buildings become operable. On recoverable blockage, keep the project and cost status consistent and surface the blocker.
- Report the estimated full layout and selected phase costs separately. Show additional utility source or service requirements in the proposal, including offworld life-support and freight dependencies. Occupied capacity follows existing building type/density and operational rules.

### 7.3 Live traffic, pedestrians, utility and service integration

The existing road graph, population, freight, buses and utilities must consume the same street and site-entrance mapping. A curve or diagonal is therefore a functioning physical route whose actual distance, capacity, grade and elevation determine simulation and rendered vehicle movement.

1. Audit current grid IDs (`4 + 2 * segment`, `id ^ 1`, grid-node arithmetic, fixed array lengths, `u16` plot/junction references and lane-load exports). Keep legacy adapters for grid assets and use explicit physical street/lane references for generated assets. Introduce runtime node/edge ID maps and handle width, length, class, availability and elevation uniformly. Select checked bounds or widen ID storage before exceeding its range.
2. Extend `Traffic::install` for new nodes as well as its current appended corridors, including pending queues, protected crossings, router capacity, lane arrays and route cache invalidation. Preserve active trips, stable IDs, safe lane draining/closures, existing express and rail connections, and actual traffic at newly split junctions. Test topology and lane state updates while a city is running.
3. Replace direct plot-to-junction arithmetic in population placement, management access/metrics, logistics, services, bus routes and utility connections with the site entrance resolver. Use actual graph access distances for applicable metrics. Preserve home/work identifiers and assignment records. Route changes trigger valid rerouting rather than population regeneration.
4. Map power/water conduit edges and source nodes to actual road/corridor/utility rights-of-way and parcel service points. Existing flow capacity, interruptions and repairs remain functional. Reserve additional trunks or local sources when capacity is insufficient. Utility conduits may follow an explicit planned corridor independent of vehicle-lane direction.
5. Use walking connections and transit stop nodes to reach actual urban blocks. Build the appropriate walking-path representation before exposing pedestrian-only layouts, or retain local road frontage for every developed pad until that support passes. Ordinary vehicles, freight and emergency access use legal road routes. Private infill and direct-placement validation must respect generated parcel pads, reserves and entrances.

## 8. Rendering and visual quality

Keep Pexil World's existing isometric projection, terrain textures, lighting, voxel buildings, pixel-scale materials, construction activity and level-of-detail approach. Use a single authoritative geometry export for both planning and commissioned roads.

- Generate instanced/merged road meshes or tile-local ribbons from sampled centerlines and true widths. Build intersection patches from incident street footprints, match lane markings to class/direction and bridge/elevation profiles, and remove overlapping duplicate deck surfaces.
- Render road, pedestrian and cycling geometry, public-space boundaries and building pads in world coordinates. Building mesh orientation, placement and construction equipment should use the approved pad/road geometry, including angled and irregular blocks.
- Precompute style thumbnails from actual generator fixtures once each recipe is functional. During early development use the reviewed schematic catalog as design reference. Add representative examples for each style on a common unblocked site and meaningful terrain-specific sites. On the game map, favor streets with coherent width and markings, distinct civic landmarks and visible green spaces. Road curvature should remain legible at the existing pixel scale.
- Show the same geometry as a low-opacity draft, with actual occupied meshes fully visible. As projects commission, transition the relevant footprint to actual road/building meshes without a jump or position mismatch. Highlight individual conflicts and dependencies spatially.
- Render only visible map chunks and filter overlays by layer, zoom and selected plan. Rebuild affected road, parcel and intersection meshes on geometry revision, reuse cached buffers, dispose obsolete candidate geometry, and batch transfer of geometry with changed revisions. Preserve existing active construction animation and tile LOD performance.
- Verify styles at founding-scale and wider city-scale, with the same top-down diagram for topology and in-game isometric view for appearance. Visually inspect curves, multi-road junctions, tile seams, road-to-existing-road joins, road/building overlap, bridge ends, parcel shapes, parks and the visibility of existing city vs planned expansion.

## 9. Worker API, revisions and persistence

Use existing `management_command` JSON exchange and Wasm worker ownership. The following command names are proposed. Align their concrete spelling with the existing command conventions during implementation.

| Command | Input | Behavior |
|---|---|---|
| `survey_expansion` | Current city ID, selected area/direction/mode, objective | Returns eligible land, obstacles, existing entrances, utility constraints and suggested viable areas |
| `generate_layout` | Canonical `LayoutRequest`, source revision, requested variant count/seed | Returns bounded candidate payloads or specific generation findings. Assessment is side-effect-free |
| `assess_layout` | Selected candidate digest or validated edited geometry, selected construction phase(s), budget/priority | Returns current verified proposal and phase dependencies. Persist exact candidate payload or reproducible descriptor in request context |
| `approve_layout` | Current city ID, source revision, candidate digest, chosen phases and verified proposal | Recompute/revalidate against authoritative state and atomically record reservations, projects, allocations and budget commitment |
| `save_master_plan` / `revise_master_plan` | Revision-checked future concept and optional reservation edit | Validate occupied/approved conflicts and update relevant geographic records and revision |
| Existing plan/cancel/project commands | Approved plan or project ID | Existing economy, construction, priority and cancellation behavior with geometry/dependency-aware validation |

Bound serialized request sizes, candidate counts, coordinates, vertices, junctions and street counts. Run generation on a worker to keep the UI responsive. Use monotonically identified requests/results per selected city. Discard results from a stale selection or replaced parameter request. Reuse the current pause/review flow where appropriate. Validate all user- and client-supplied geometry in Rust and use deterministic assessment against trusted city state before approval.

For slow generation use a cancellable/chunked computation or a separate immutable survey/generator worker so the simulation's tick loop and map remain responsive. Central management still owns final validation and all mutation. Keep the draft independent of the live network. Results and geometry exports should be revision-keyed and avoid large per-tick transfers.

### 9.1 Save and migration strategy

The checked code uses binary snapshot schema v19 with explicit v16–18 compatibility and a 128 MiB bound. A new revision that changes serializable Rust structs must include proper legacy decoders and conversions. Bincode positional encoding requires exact legacy payload shapes. JSON field defaults alone cannot restore changed binary structures.

- Create exact legacy schema definitions/fixtures from current supported versions before changing the serialized road, population, city or project structures. Migrate existing graph, roads, lane modes, site IDs, in-flight journeys, household/business state, utilities, plan IDs, economy, terrain, campaign/offscreen cities and existing approved works with equivalent coordinates and behavior.
- Import existing grid roads and organic corridor geometry into stable persistent IDs without renumbering runtime references unexpectedly. Preserve old grid segment lookup and legacy Sandbox v1 layout import/export behavior as supported. Define an extended portable layout format for new arbitrary geometry while retaining v1 imports and a clear export choice. New saves must restore their entire generated layout.
- Serialize the exact commissioned streets, junction IDs, parcel/frontage assignments, candidate geometry accepted for construction, active master-plan reservations, district/style provenance, geometry revision and all approved phase/project dependencies. Persist generator version and seed for replay and provenance. Loading an old approved plan uses its stored geometry, so later generator changes cannot reshape a colony on reload.
- Store unapproved master-plan concepts and explicitly saved drafts as editable planning state. Transient alternative previews may be regenerated from saved request settings and source revision. An approved candidate always uses stored exact geometry. Preserve city-specific camera/selection state and campaign time using existing mechanisms.
- Add a validated migration for each supported legacy version and test snapshots with in-flight vehicles, construction, active freight and offscreen settlements. Save/reload during proposal, after approval, during partial commissioning, after route changes and after expansion. Cover byte-identical deterministic resume where the existing save tests expect it, otherwise compare canonical state, time and ID continuity with measured simulation equality.

## 10. Implementation milestones and delivery order

Complete foundations and vertically integrated slices before expanding the gallery. A release gate requires an actual playable end-to-end flow and functional network, construction and saves. Keep presets visible as planned or unavailable where their prerequisites are missing. Each milestone adds its specified finished styles to the public gallery. The user may review the road geometry and in-game visual identity at the end of each style group.

| Milestone | Work and deliverable | Acceptance gate |
|---|---|---|
| U0 · Baseline and technical design | Record existing grid/organic map fixtures, existing save samples v16–19, current simulation/road/utility API assumptions and 12/32/128 benchmarks. Pin deterministic geometry precision, road classes, ID bounds and generator schema | Run existing checks, confirm a clean baseline or document pre-existing failures. Freeze migration fixtures and one reference founding/expansion scenario |
| U1 · Generator preview and grid-compatible slice | Ship style registry/gallery, scoped layout request, immutable deterministic candidate generation and review overlay. Generate nine compatible styles (01, 02, 07, 11, 15, 16, 19, 27 and 29) in their grid-aligned forms. Implement first founding and directional expansion on current grid with exact selected street subsets and legal site access. Connect via existing grid connector where valid | Each of nine forms works on suitable grid terrain and through existing construction. Empty explicit manual draft semantics, default grid and direct placement regressions pass. A Cross starter city and directional expansion with another style preserve residents and roads after approval |
| U2 · Generalized street/parcel runtime | Introduce stable authoritative road/junction IDs, geometric intersections, quantized centerlines, class widths, live graph install, explicit site access and utility topology. Integrate actual geometry/road rendering, worksite rendering, parcel pads, campaign and snapshot migration. Maintain Grid and Neon Bay use cases | A diagonal street and a newly introduced junction commission through paid projects. Residents, freight and conduit flows use the new graph while prior in-flight journeys survive. Old snapshots and existing roads reopen with equivalent state |
| U3 · Straight geometric and ceremonial patterns | Add 03 Bagua, 05 Diagonal, 06 Hexagonal, 13 Rotated Diamond, 14 Triangular, 17 Herringbone, 18 Octagon-square, 20 Star, 23 Pinwheel, 25 Trident and 26 Fishbone (20 total). Enable arbitrary orientations and offsets for compatible U1 presets. Implement style-specific authentic block subdivision and pad fitting | All 20 patterns produce distinct signature geometry on a flat eligible area. Bagua requires real octagonal bands and connected gates. Every developed pad is accessible and approved streets support actual vehicle movement. Diagonal/junction and parcel screenshot fixtures pass |
| U4 · Curves, radial and circular styles | Extend curve/grade profiles and footprints, curved intersection patches, curve-aware lanes and vehicle rendering, annular/wedge/curved parcel subdivision, center plazas and loop/service rules. Add 04 Ring & Radial, 10 Garden City, 21 Radial Fan, 22 Spiral, 24 Twin Rings, 28 Crescent, 30 Braided Corridors (27 total) | All 27 geometry-capable styles support deterministic preview, actual construction, graph routing, safe curves with no phantom intersections, correct terrain clearance and save/reload |
| U5 · Terrain and specialized styles | Complete terrain queries, grade/bridge dependency assessment, terrain-specific parcels, water/terrain engineering needed for surveyed or engineered canals, additional surveyed terrain types for suitable islands, hills, canyon and crater, and offworld facility constraints. Add 08 Waterfront, 09 Organic, 31 Canal, 32 Archipelago, 33 Hillside, 34 Canyon, 35 Crater and 36 Spaceport Industrial Spine (35 total) | Each style has at least one suitable surveyed playable world and explicit infeasibility reporting on unsuitable sites. Actual bridge, grade, footprint, water/utility or life-support requirements are fulfilled through game mechanics. No road or building is placed through an invalid surface |
| U6 · Full expansion and master plans | Complete all seven modes in section 5, district inheritance, additional centers, optional reservations, phased commissioning, overlap checks, extension connectors, revised proposal review, re-assessment and deliberate redevelopment integration. Finish 12 Hybrid as the 36th style, composing prior presets on one graph. Expand advisor/overview and save state | Full scenario in section 5.5 with Bagua core, directional mixed-style growth, waterfront, outer ring, satellite center, infill, revisions and persisted concepts. All 36 styles usable as defined on suitable sites. Each tested through the intended workflow |
| U7 · Quality, performance and balancing | Seed sweeps, gameplay/budget calibration, large-map optimization, accessibility, visual review and regression suites. Address blockers, validate final catalog thumbnails against real geometry and update relevant project docs | All section 11 gates pass. Complete player-facing release checklist and report measured results for every applicable map size and 100,000-resident case |

Expansion support deliberately arrives in slices. U1 provides directional/grid continuation, U2–U4 add geometry-aware growth and ring/corridor previews, U5 expands feasible terrain, U6 completes the master-plan reservations and hybrid/secondary-center/redevelopment workflow. For every stage, only available geometry and functional mechanics can be commissioned.

## 11. Verification and completion criteria

Add targeted tests for behavior, migration and regression risks specific to this feature. Use the current Rust native tests, Node Wasm unit tests and Playwright browser scenario structure. Use existing test helpers where possible. Baseline measurement and new thresholds must be recorded on the same machine/build before final acceptance.

### 11.1 Procedural generation acceptance

| Coverage | Required verification |
|---|---|
| All 36 presets | At least one representative eligible layout constructed through its actual graph/parcel path, plus a canonical topology fixture and a visual reference capture per style. Check the style-specific acceptance conditions in section 4 |
| Reproducible seeds | Same style/seed/version, source revision and settings produce identical canonical candidate digest, graph, parcel plan and quantities across repeated generation and independent processes. Distinct seeds produce meaningful variation in eligible settings. Record unique digests and signature distribution for each style |
| Seed sweep | At least 200 seeds for each preset (7,200+ eligible runs across the full catalog), with appropriate representative terrain per style. Repeat independent-process digest checks. Track success, rejection reasons, repair counts, unique digests, roads/land/capacity metrics and failures. Require zero hard-constraint violations among returned valid candidates and bounded failure reporting. Require successful generation for all standard eligible fixture cases or fix the recipe/constraints |
| Geometry | No unlawful overlaps, duplicate shared edges, self-intersecting parcels, phantom intersections, unreachable building pads, unsupported terrain crossings or invalid elevation/grade. Terrain and protected sites are respected. Index/ID bounds and width/capacity remain valid |
| Boundary conditions | Minimum viable sizes, narrow/concave area, map edge, blocked center, occupied existing land, irregular boundary, constrained one-entrance access, overlapping reservations, steep terrain, water crossings, insufficient budget and no viable parcel. Reports remain actionable, with current city and approved state unchanged during preview |
| Topology features | Same-level crossing creates a shared junction. Grade-separated crossing stays separate. Every viable developed phase reaches existing/founding access. Grouped nodes share exact canonical coordinates. Lane direction validation permits necessary round-trip access |

### 11.2 City growth scenarios and regression tests

| Scenario | Assertions |
|---|---|
| Founding to three distinct districts | Found and commission Bagua phase. Extend an adjacent sector. Add a different-style eastern district. Preserve building, road, city, household and business IDs. Verify accepted geometry and visual proposal alignment match commissioning |
| Ring and radial expansion | Build portions of an outer ring connected to existing gates, inspect route choices, approve later extensions and confirm existing roads and plaza remain accessible throughout |
| Corridor and satellite | Approve a connector plus dependent new development. Verify material deliveries and utility service, complete it and observe actual commuting/freight between centers. Test no viable connector and delayed connection with blocked dependent projects |
| Pattern preservation and hybrid | Add a new region with inherited style geometry and another with a chosen different style. Verify transition junctions and parcel boundaries, coordinate continuity and one shared city graph |
| Master-plan revisions | Reserve a corridor, attempt conflicting placement, revise/release permissible future reserves, re-assess stale proposals, and preserve approved or operational assets and dependency links |
| Concurrent plans / budget / cancellation | Generate two same-revision proposals and approve one. Require re-assessment of the stale other. Prevent overlapping work and duplicate cost. Exercise retry, insufficient treasury, cancel queued work, shared connection dependency, freight in transit, interrupted/partial construction and conservation of cash/materials |
| Live road changes | Add junctions/corridors, close or reverse permitted lanes, deliberately redevelop a segment with traffic. Drain old vehicles safely and preserve trips, population state, lane IDs and unaffected trips |
| Terrain / planetary | Complete viable waterfront bridge, canal/bank connections, archipelago connector, graded terrace, canyon crossing, crater habitat and spaceport access. Test protected terrain, flood damage/recovery, life-support, commodity delivery and progression gates using real simulation data |
| Persistence | Snapshot before approval, after approval, during in-flight trips/freight, after partial road commissioning, during an edited future master plan and after expansion. Reload exact geometry and state. Verify v16–19 migration fixtures, legacy Sandbox imports and offscreen city/campaign switching |
| UI / map | Generate all gallery thumbnails or use tested fixtures, select/review each style and change advanced settings. Test expansion modes, map pan/zoom, hit testing, draft cancellation, stale generation responses, blocked candidate feedback, keyboard navigation and correct overlay state/legend |
| Existing functionality | Legacy grid and organic workflows, road editing, direct building placement, zoning, construction, private growth, freight, utilities, services, buses/traffic, progression, campaign, orbit, planetary views and existing save/undo scenarios continue to pass |

Suggested additions include native unit tests in generator/geometry modules, Wasm integration tests such as `bench/urban-layouts.test.mjs` and `bench/city-expansion.test.mjs`, browser tests such as `bench/urban-layouts-browser.mjs` and `bench/city-expansion-browser.mjs`, and a generator/expansion benchmark. Tests should invoke game entry points through the current Wasm/worker commands. Pure generator tests cover internal geometry and seed properties.

### 11.3 Performance budgets

Collect measurements on 12×12 and 32×32 maps for founding and normal expansion, 64×64 for larger cities, and 128×128 with 100,000 residents for the existing stress workload. The December 20 progress report records approximately 60 FPS for 128×128 classic and organic maps and 4.35 ms p95 for the M7 100,000-resident live-edit day. Treat these as historical measurements and re-establish baselines at U0.

Proposed initial performance targets guide calibration.

- Preview generation runs outside the renderer/UI thread. A typical 32×32 district should return the first eligible preview in approximately 1 second on the baseline machine. A large 128×128 request should return or show useful progress within 1 second and complete a bounded set of alternatives in approximately 5 seconds. Record p50/p95 and invalid/cancelled request behavior. Adjust algorithm/limits when necessary.
- Preserve normal map responsiveness while a layout is being generated/reviewed. Aim for the existing approximately 60 FPS visible-map behavior at 128×128 on the baseline machine with active overlays, with a measured 95th percentile frame-time comparison. Avoid rebuilding or retransmitting all geometry each tick.
- Retain current simulation scheduling and report p95 tick time, graph sizes, memory and active trips in representative connected hybrid city fixtures. Use a provisional max 15% p95 regression relative to the newly measured 100,000-resident baseline for comparable workloads, and record justified differences caused by actual additional geometry. Optimize routing/indexes and geometry exports before release.
- Keep serialized geometry/state and all campaign saves within the existing configured snapshot limit or explicitly revise and test a justified new bounded limit. Track snapshot bytes, worker memory, candidate payload size, and repeated-generation memory recovery.

### 11.4 Build and release checks

Run native `cargo test`, `cargo clippy --all-targets -- -D warnings`, `npm run unit`, `npm run lint`, `npm run build`, `npm test`, `npm run test:roads` and the relevant existing management/terrain/campaign/browser scenarios. Extend the current benchmark scripts or add a comparable workload for 128×128 hybrid expansion and report results. Use the current project dependency versions and adapt commands to the workspace at implementation time.

Completion requires the following player-facing outcomes.

- [ ] All 36 styles are selectable or conditionally available with accurate terrain/scale prerequisites, and each has a verified eligible playable scenario.
- [ ] A player can generate, compare, refine and approve real layouts on the existing isometric map, with matching road and parcel geometry in construction and simulation.
- [ ] Directional, inherited pattern, ring, corridor, satellite, infill and deliberate redevelopment workflows work with the master plan.
- [ ] Existing settlements preserve their commissioned identity and still participate in the same transport, utility, construction, freight and economic simulation while new districts grow.
- [ ] Construction happens only through the existing approval, funding, dependency and resource lifecycle in Management/Campaign. Sandbox follows its editor workflow.
- [ ] New and supported legacy saves load, partial expansion resumes correctly and campaign switching preserves each city's plans.
- [ ] Seed, visual, performance, native/Wasm/browser and existing gameplay regressions satisfy the gates above.

## 12. Key implementation decisions and dependencies

1. **Authentic geometry and real simulation.** Every offered pattern must be generated as traversable street geometry with viable actual building parcels. Start with existing grid-compatible recipes and advance the generalized graph/parcel foundation before exposing the complex layouts.
2. **Preserve the city as it grows.** The master plan expresses planned structure. Individual approved phases execute it. Existing infrastructure, households, businesses, active trips and construction remain authoritative through edits and expansion.
3. **Site-specific variants.** The catalog supports constrained terrain and world types without fabricating unsuitable crossings or ignoring progression. Archipelago/canyon/crater need real viable surveys. Engineered canal layouts depend on real supported water engineering.
4. **Shared generators and deterministic testing.** Implement a common pipeline with reusable geometry primitives, stable recipe IDs and versioned seeds. Each additional style contributes a characteristic skeleton, parcel strategy and explicit acceptance criteria.
5. **Finite local survey, regional campaign integration.** Complete meaningful incremental city growth within the surveyed map and retain current regional city selection/corridors. Plan coordinate-stable local-map enlargement as an additional feature if larger continuous surveys become a requirement.

**Recommended starting milestone.** U0 then U1. Ship and review an end-to-end Cross/Classic Grid founding and directional expansion slice alongside the other grid-compatible presets, then build the generalized geometry foundation for the signature Bagua style and the rest of the 36-style catalog.
