# Pexil World · Road and Zoning Toolset

**Design proposal | One continuous planning map**

[Map Planning and Simulation](CITY_SIMULATION_IMPLEMENTATION_PLAN.md) · [Road Editor V2](ROAD_EDITOR_V2.md) · [UI Concepts](MAP_PLANNING_UI_CONCEPTS.md) · [SimCity 4 Research](SIMCITY4_GAMEPLAY_REFERENCE.md)

## 1. Interaction model

The player can sketch the intended road network, mark areas for development, set land-use and density rules, and let the planning simulation turn these instructions into projects and functioning neighborhoods.

SimCity 4 is a reference for practical road and RCI zoning controls. Pexil also supports organic parcels, mixed-use development and automatically generated local streets through its own continuous map interface. [SimCity 4 zoning screenshot](https://www.mobygames.com/game/7999/simcity-4/screenshots/windows/37476/).

Two workflows share the same tools:

- **Plan** — mark roads, corridors, zones and constraints together. Preview the generated master plan, review costs and estimated resident effects, then approve development.
- **Direct edit** — use the same geometry tools for precise strategic connections, operational road changes, or creative Sandbox construction. In management play, construction and redevelopment follow the approved costs, resource requirements and project lifecycle.

Districts are geographical planning scopes. They enable convenient inspection and objectives, while the actual zoning and road networks determine what is permitted or accessible on each site. The player can use an existing district boundary or draw a new area anywhere on the single map.

## 2. Toolbar and map controls

Expose five planning-tool groups in the context of the existing Explore, Layers and Plans navigation.

| Tool group | Main actions |
|---|---|
| **Select** | Inspect place, select polygon/rectangle, lasso, capture current viewport, edit boundary |
| **Roads** | Straight, polyline, curve, freehand, connect, upgrade, close, change direction, demolish |
| **Zones** | Paint residential/commercial/industrial, mixed use, public services, parks/reserve, erase zoning, density |
| **Infrastructure** | Reserve utility corridors, place proposed stations/facilities, connect capacity, inspect network effects |
| **Plan** | Auto-layout, generate proposal, revise, check dependencies, approve, track construction |

Map tools share ground snapping, a visible preview, cancel/undo, layer transparency, and context-sensitive instructions. The currently selected tool controls the right panel.

- Mouse drag pans the map unless actively drawing or editing a shape. Mouse wheel zooms around the cursor.
- Click or drag creates a road or zone draft according to the selected drawing mode.
- Confirm finishes the draft shape. Esc cancels an unfinished operation. Undo removes the last draft step or requests a validated reversal for a previously committed edit.
- Retain the existing **B** shortcut for Roads and **T** for Traffic. Proposed shortcuts are **Z** for Zones and **P** remains the existing performance diagnostic, so planning should use the visible Plans control or a distinct shortcut.
- Show ghost geometry and a concise cursor-side status (valid, blocked, or additional dependency). Use geometry colors and labels together, for example a red blocked crossing plus its reason.

The toolset is available at relevant map scales. At regional scale the player sketches broad corridors and large planning areas; at neighborhood scale they refine alignment and zoning; the street scale supports precise entrance or lane edits.

### Tool concept images

The three concepts use the same undeveloped Neon Bay area and preserve the voxel game palette and map geography. They show successive editable proposal states before final plan approval; costs and capacity figures are illustrative.

**Road drawing**

![Road drawing tool](assets/map-planning-concepts/tool-01-draw-roads.png)

Draw the main road, select its class and direction, adjust control points and snap to access nodes.

**Zoning**

![Zoning tool](assets/map-planning-concepts/tool-02-paint-zones.png)

Paint residential, commercial, industrial, mixed-use, civic and park areas adjacent to the drafted road. Choose shape mode, density and frontage requirements.

**Auto-layout**

![Auto-layout tool](assets/map-planning-concepts/tool-03-auto-layout.png)

Generate the local street network and parcels within the zoning polygons while retaining the player's main road. Inspect estimated capacities, costs and dependencies before reviewing the proposal.

**Image generation prompt set.** Built-in image generation, using the existing game's actual voxel city screenshot and prior empty-terrain concept as visual references:

| Image | Prompt direction |
|---|---|
| Road drawing | Same empty terrain, district outline and access point; editable curved two-lane main road, branch, control points, snap, length, cost, validity and road draft confirmation |
| Zoning | Same drafted alignment; colored editable polygons for six land uses, density, shape, height/frontage settings and zone confirmation |
| Auto-layout | Same road spine and zoning shapes; new dashed street links, parcel outlines, low-rise ghost building previews, layout pattern, block size, preserved roads, cost and review proposal |

## 3. Road drawing

### 3.1. Road types

Dimensions are initial design parameters and require calibration against the current world's 50-unit plot pitch and the selected conversion to real-world distance.

| Road type | Purpose | Proposed options |
|---|---|---|
| Path / pedestrian street | Access to homes, stations, parks and public spaces | Walk/cycle access, no ordinary car traffic |
| Alley | Short local and service access | Narrow shared or one-way layout |
| Local street | Frontage and neighborhood circulation | Two lanes, sidewalks, optional parking |
| Collector / avenue | Connect blocks and districts | Two to four lanes, sidewalks, turning control |
| Boulevard | Principal urban corridor | Four to six lanes, median, walking/transit provision |
| Expressway | Long-distance passenger and freight movement | Controlled access, ramps, multiple lanes |
| Transit corridor | Bus, light rail or metro alignment | Stops/stations, direction, reserved right-of-way |
| Freight access | Warehouses, port, industrial sites | Cargo-appropriate turns, width and vehicle policy |

Start with pedestrian paths, two-lane streets and avenues. Preserve the current fixed expressway/metro infrastructure, with new expressway, bridge, tunnel and transit geometry following when supported.

### 3.2. Drawing modes

| Mode | Interaction | Use |
|---|---|---|
| Straight | Click start, aim, click end | Fast aligned streets |
| Polyline | Click a series of points, finish | Angled corridors and irregular districts |
| Curved | Set start/end and bend handles | Terrain-following routes and round approaches |
| Freehand | Drag, simplify the sampled points, preview | Sketch a broad corridor before precise alignment |
| Grid layout | Drag a rectangle and choose spacing/orientation | Generate a local street network within that area |
| Connect | Pick two sites or existing nodes | Propose a feasible route across available land |
| Upgrade | Select a path or connected segments | Change width/class/capacity while preserving access |
| Operations | Select a road or corridor | Closures and one-way/lane control |
| Remove | Select a segment or route | Preview relocation, detour and demolition requirements |

A manual sketch can become an enforceable alignment or a flexible preferred corridor. An enforceable alignment reserves the location and respects validation. A preferred corridor allows the planner to propose a cheaper or better-connected route inside its declared buffer.

### 3.3. Snapping and preview

Provide independent snap settings for grid, existing nodes/edges, road direction, lot boundaries and terrain. Existing road endpoints and junctions have priority when appropriate. Show distance and estimated width in consistent world units.

Preview the road centerline, right-of-way footprint, lane directions, crossings, proposed junctions and elevation changes. Display length, estimated construction cost, displaced land, existing buildings affected, and unsatisfied access dependencies. Show candidate bridge or tunnel requirements when the route crosses water or another elevation layer.

- Same-level roads intersect through a real graph junction. Split existing segments at valid interior intersections.
- Different-level roads remain independent unless an explicit ramp or connection is proposed.
- Buildings, locked lots, protected land, steep terrain and waterways require appropriate clearance, redesign or a related work order.
- A road serving a new zone must connect to an accessible network or be bundled with its required external connection.
- For an operational closure, identify trapped vehicles and affected journeys. Allow work to drain existing lanes and reroute trips before completing the change.

### 3.4. Automatic road layout

The area planner generates local streets under player constraints. A user can draw only the principal roads and leave the interior layout to the planner.

| Layout preset | Purpose |
|---|---|
| Grid | Rectangular blocks and simple frontage for an initial settlement |
| Rotated grid | Align streets and blocks with an existing avenue or shoreline |
| Organic | Follow terrain, protected areas, natural boundaries and existing routes |
| Transit-oriented | Concentrate accessible block development around a station or transit corridor |
| Industrial access | Allocate freight-friendly blocks with direct collector or cargo access |

Inputs include polygon boundary, target block size, road hierarchy, preferred entrances, protected areas, terrain and required route connections. The output is a proposed network of street IDs and geometry, an estimate of serviced land area and buildability, and a list of parcels.

Approval creates phased infrastructure projects. Development can proceed on each portion once its required access is commissioned.

## 4. Zone and area drawing

### 4.1. Area, zoning and building distinction

| Spatial object | Function |
|---|---|
| Planning area | Named selection or arbitrary polygon used for directives and statistics |
| Zoning area | Permitted use, density and development rules geographically attached to land |
| Parcel/lot | Buildable land unit with legal footprint, frontage and entrances |
| Building | Actual constructed asset with occupancy, cost, output and service capacity |

One planning area may contain several zoning polygons, parcels, roads and buildings. A road corridor may cross several areas. The user is free to inspect overlapping planning selections; the city counts each real household, building and transaction once.

A vacant zone can exist before construction. It authorizes development according to the rules, while demand, financing, materials, access and utility capacity determine when development is feasible.

### 4.2. Zone palette

| Use | Map color | Development examples |
|---|---|---|
| Residential | Green | Habitats, low/mid-rise housing, residential towers |
| Commercial | Blue | Market, stores, offices, services |
| Industrial | Amber | Workshop, refinery, manufacturing, logistics |
| Mixed use | Violet | Housing and shops or offices in the same area |
| Civic / services | Teal | School, clinic, administration, response facilities |
| Utilities | Cyan | Energy, water, treatment and network facilities |
| Public space | Soft green with pattern | Park, oasis, plaza and recreation |
| Transport corridor | White/dashed | Future roads, rail, stations and rights-of-way |
| Protected reserve | Hatched gray | Environmental protection, historic buildings, no-development constraints |

Use a distinct color plus icon, label or hatch so the same palette also works for color-vision deficiencies and terrain backgrounds. Show only the active layers to keep the normal game map visually readable.

Density is a setting on eligible residential, commercial, mixed-use or industrial zones: low, medium, high and a custom maximum. Functional limits use floor-area ratio, height, setbacks, frontage, open-space share and utility limits. Approved density establishes what may be built. Actual building size follows demand, investment feasibility, site suitability and infrastructure capacity.

A zone can also express a controlled mix, such as 70% residential and 30% commercial floor area, or a target for affordable homes. The planner may allocate individual parcels and select suitable architecture according to these constraints.

### 4.3. Drawing modes

| Mode | Behavior |
|---|---|
| Rectangle | Drag corners to define a planning area or zone on the world map |
| Polygon | Click vertices to follow coastlines, blocks or irregular boundaries |
| Brush | Paint selectable land cells or parcels with adjustable width |
| Roadside strip | Follow an existing road frontage with a chosen depth |
| Block fill | Select land enclosed by existing or proposed roads |
| Edit shape | Move, insert or remove boundary vertices; trim, split or merge |
| Multi-select | Select multiple areas/blocks for a joint directive |
| Dezone | Remove the future land-use permission from a selected area |
| Protect / reserve | Mark a site, corridor or building as unavailable for redevelopment |

Roads and reserved infrastructure take priority in buildable parcel calculations. If a new zoning polygon overlaps an old designation, show the affected area and proposed effective land use before committing the change. Preserve occupancy and already-approved commitments until a compatible change, lawful relocation, or explicit redevelopment project is accepted.

### 4.4. Zone inspector

When a player draws or clicks a zone, show:

- Name, type, density and area.
- Buildable area, road frontage, access and protected/occupied properties.
- Current capacity, occupancy, vacant lots and local demand.
- Target housing or job capacity, affordability, expected floor area and service requirement.
- Infrastructure dependencies, expected cost, timeframe and proposed layout.

Controls include `Generate layout`, `Set development target`, `Reserve services`, `Refine boundary` and `Review proposal`. A player can approve the generated plan, or return to road and zone tools to refine its geometry.

## 5. How roads and zones work together

```mermaid
flowchart TD
  A[Select a planning area] --> B[Sketch key roads or corridors]
  B --> C[Draw land-use zones and rules]
  C --> D[Generate local street and parcel layout]
  D --> E[Assess access, capacity, services, cost and effects]
  E --> F{Plan review}
  F -->|Refine| B
  F -->|Approve| G[Schedule enabling infrastructure]
  G --> H[Construct roads and utilities]
  H --> I[Develop eligible parcels]
  I --> J[Occupancy, jobs and actual trips]
  J --> K[Map layers and resident impact]
```

### Example: the first Neon Bay district

1. Select the undeveloped site from the continuous map.
2. Use Straight/Polyline to sketch the main access road from the regional access point.
3. Mark a residential polygon, a smaller commercial polygon for the market, an industrial/workshop area and a site for power/water utilities.
4. Set medium-density development and targets of 120 homes and 80 jobs.
5. Choose Grid layout and generate internal streets and buildable parcels while keeping the main road fixed.
6. Review the infrastructure sequence, estimates, constraints and expected population.
7. Approve the plan. The city constructs roads and utilities, then develops eligible parcels through public/private projects.
8. Observe the first residents and workers, actual trips, remaining housing demand, utility load and cost. Later inspect a nearby area without interrupting this plan.

The planning review also supports an automatic-only path: select an area and set objectives, then receive a complete infrastructure and zoning proposal that can be inspected or refined with the same tools.

## 6. Visualization states

| State | Presentation |
|---|---|
| Existing | Normal actual game geometry; faint overlay if a relevant layer is active |
| Draft | Editable thin road/zone outlines and translucent proposed footprint; no construction cost reserved |
| Blocked | Invalid footprint or unresolved dependency with a visible reason |
| Proposed | Coherent layout of candidate roads, parcels, buildings, estimated cost and effects |
| Approved / queued | Confirmed projects and reserved land displayed by a subtle plan overlay |
| Under construction | Roads, foundations, progress, equipment and construction markers represented by the physical scene |
| Completed | Finished road/building geometry and actual access, occupancy, capacity and operations |
| Impact | Traffic, population, job access, commercial demand, environment and services over the same map |

Layer legends separate land-use color, project state and actual dynamic conditions. For example, a green residential zone can contain amber construction sites and a utility shortage warning. At large scales show aggregate colors and location markers; at closer scales reveal parcel edges, lanes, entrances and site progress.

The player can choose different map layers independently, including zoning, traffic and accessibility, projects, utilities, population, prices or environment. Selection and preview state persist when panning or zooming, and active city projects continue while the player works elsewhere.

## 7. Technical model

Reuse the existing Rust transport simulation and Three.js rendering. Extend the map's geometry model in stages.

| Record | Proposed data |
|---|---|
| Road alignment | Stable ID, ordered points, elevation/layer, width, road class, design constraints, network version |
| Road node/junction | ID, coordinates, elevation, connected segments, turn rules and control type |
| Road segment and lane | ID, from/to, alignment distance, lane directions, capacity, status, connection and access rules |
| Zoning polygon | Stable ID, geometry, permitted uses, density rules, priority, revision |
| Parcel | ID, geometry, zoning reference, frontage/access point, ownership and occupied building reference |
| Strategic constraint | Protected polygon, building, reserved corridor, terrain context or preservation rule |
| Plan/project | IDs, directive, draft geometry, dependencies, approvals, resources, construction and commissioning state |

Render the same road geometry used for vehicle movement, path costs, picking and lane heatmaps. Maintain stable IDs when edits split edges; record the mapping from old segments and lane positions to new ones so active trips can be resolved. Updating a planning shape should invalidate only affected spatial queries and candidate proposals.

Use a two-layer geometry implementation:

- **Grid MVP** uses world-aligned cells and the current lot IDs, with rectangular/brush/block zoning, grid street drafts and known access points.
- **Organic extension** supports arbitrary polygon parcels, polylines, curves, elevations and intersections without changing the planning UI or directive schema.

Generate parcels from usable land bounded by zone boundaries and roads. Preserve minimum frontage, area and buildable shape. Where a portion of a polygon cannot support a legal parcel, retain it as open space/reserved land or report it as an unresolved constraint.

The route geometry and parcel boundaries should be stored in world coordinates and rendered across tile boundaries without seams. Place labels and user-created planning areas remain persistent once the camera moves.

### 7.1. Commands

Proposed command families:

```text
CreatePlanningArea
DrawRoadDraft
EditRoadDraft
SetZoneDraft
GenerateLocalLayout
AssessPlan
ApprovePlan
RevisePlan
ApplyRoadProject
CommissionBuilding
QueryAreaImpact
```

Draft commands operate on a candidate geometry revision. Approval validates targets, available land, infrastructure dependencies and the authoritative world version before committing work. Construction projects apply the actual road/building modifications when executed. Existing Road Editor V2's live commands still govern operational changes such as closing or reversing a lane.

For current v1 layout exports, preserve the established fixed-grid structure. The managed-city save format should persist zone polygons, road alignments, stable IDs, approval versions, project reservations and active trips. Loading a saved city restores the authoritative model and the relevant map overlays.

## 8. Implementation order

Align with [M0–M2 and M7 in the main implementation plan](CITY_SIMULATION_IMPLEMENTATION_PLAN.md) and the technical tasks of [Road Editor V2](ROAD_EDITOR_V2.md).

| Phase | What to build | Acceptance |
|---|---|---|
| 1. Shared map tool foundation | Common coordinate transforms, hit testing, layer tools, area geometry and draft state; persistent live command path | Select an area, pan/zoom, edit a draft and cancel without changing the active city |
| 2. Grid road and zone tools | Straight/snapped road drafts, rectangular/brush/block zoning, type/density palette | Sketch the first road and RCI layout on empty land, with clear map feedback and unchanged draft state |
| 3. Auto-layout and plan preview | Generate local streets and parcels, calculate capacities, dependencies, and estimated cost | Choose a growth directive, generate a coherent proposed district and refine principal roads or zones |
| 4. Approved execution | Plan commitments, staged construction, street enabling, utility provision, parcel commissioning | Approve first district, see buildings and road work advance and actual residents move in |
| 5. Live road editing and expansion | Preserve trips during closure, upgrade, change direction and direct precise edits | A newly opened road changes access, active residents survive edits and savings/queues are retained |
| 6. Organic road and parcel tools | Diagonal/curved/freehand paths, true polygon zoning, terrain, same-level intersections, bridge/tunnel integration | Generate a waterfront plan from a curved avenue and irregular zone, preserve legal parcel access |
| 7. Advanced networks and effects | Transit corridors, utility reservation, protected zones, advanced road types, citywide impact comparison | Overlapping housing and road projects share capacity and show cross-area effects |

Phases 1–4 form the first map-planning prototype. Phase 1 also includes Road Editor V2's live-state foundation so later approved road projects can apply without recreating the city. Start with the 12×12 or 24×24 map, then test larger cities as tools mature.

## 9. Verification scenarios

| Scenario | Required result |
|---|---|
| First district on empty land | Draw primary road, zone R/C/I and services, generate internal roads and parcels; approve and watch construction |
| Road and zone preview cancellation | No authoritative world changes, treasury spending or simulation reset |
| Zone crossing an existing street | Candidate buildable parcels exclude road right-of-way and obtain legal access |
| Overlapping zoning | Effective designation changes only after confirmation; existing commitments remain accounted for |
| Occupied or protected site | Preview identifies conflict, offers feasible alternatives or corresponding approved redevelopment |
| Bending and joining a road | Valid topological intersections, continuous visual geometry, correct routes and lane IDs |
| Bridge or overpass | Different-level roads connect only via explicit ramp/link |
| Closing and reopening a busy road | Vehicles drain or reroute safely, time and resident money persist |
| Unserved new residential area | Plan reveals road/utility dependency and delays commissioning until resolved |
| Cross-area effect | Road improvement changes actual accessibility and trips outside its planning polygon |
| Save/load | Restores zones, pending plans, networks, active projects, population and money |
| Scale | Existing 100,000-resident scenario retains responsive tools; distinguish edit processing time from simulation and rendering time |

This toolset is a design proposal. Current runtime supports existing street-segment lane/direction controls and manual lot edits. The freeform and zoning authoring tools, automatic street/parcel planning, project approval and persistent execution are implementation work.
