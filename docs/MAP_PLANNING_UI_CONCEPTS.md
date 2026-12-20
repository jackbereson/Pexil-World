# Pexil World · Map Planning UI Concepts

**Concept review | Seven core states and nine tool concepts | One continuous map**

[Revised map-based implementation plan](CITY_SIMULATION_IMPLEMENTATION_PLAN.md) · [Gameplay reference](SIMCITY4_GAMEPLAY_REFERENCE.md)

These seven concept images illustrate the first M0–M2 prototype, from undeveloped land to the ongoing management of a developed city. Built-in image generation used the running game's isometric city capture and existing road-editor screenshot as visual references. The rendered UI and example figures are illustrative. The final game should maintain the exact world geography, dates, population, plan progress and finance values throughout the workflow.

## Founding an undeveloped area

SimCity 4 Deluxe presents a distinct opening sequence. It starts with a regional map, allows selection of an unincorporated city, shows undeveloped terrain and preparation tools, establishes the city with an identity and difficulty setting, and then enables urban development.

| SimCity 4 reference screen | What the screen communicates | Reference |
|---|---|---|
| Region view | Existing settlements, unincorporated land and map boundaries | [Region screenshot](https://www.mobygames.com/game/7999/simcity-4/screenshots/windows/37474/) |
| Unincorporated area | Selected blank area with no residents or businesses | [Official manual, region/city controls](https://cdn.akamai.steamstatic.com/steam/apps/24780/manuals/SIMC4DpcMAN%28ukeng%29_DDAM.pdf#page=8) |
| Terrain preparation | Empty terrain, elevation, forest and terrain editing | [Terraforming screenshot](https://tidbits.com/uploads/2014/06/Sim-City-4-empty-land.jpg) |
| Establish city | Name, mayor, difficulty and confirmation | [Prima guide, founding dialog](https://sim.mastrosim.one/SimCity_4_Rush_Hour_Prima_Official_eGuide_edit-v2.pdf#page=372) |
| First development | Zoning, road access, utility connections and initial development | [Early zoning screenshot](https://www.mobygames.com/game/7999/simcity-4/screenshots/windows/37476/) |

### A. Survey and establish a settlement

![Undeveloped land and settlement founding](assets/map-planning-concepts/00a-establish-settlement.png)

Select a buildable area on the empty terrain map. Inspect resources, accessibility and basic development constraints. Establish Neon Bay with a founding budget and zero residents.

### B. Review the first development plan

![First district development proposal](assets/map-planning-concepts/00b-first-development-plan.png)

The planner proposes a modest district of 120 homes, 80 jobs, a market, utilities and an access road. Preview the spatial layout, costs, expected population, construction sequence and prerequisites. The terrain remains undeveloped until approval.

### C. Construction and first occupancy

![Construction and initial resident effects](assets/map-planning-concepts/00c-first-district-construction.png)

The same district and terrain show commissioned utilities and streets, completed homes and businesses, active construction, and the first residents. Example values illustrate 48 of 120 dwellings completed, 96 residents and 32 filled jobs after 22 simulation days. Remaining projects continue under the approved directive.

The established area remains connected to the continuous world map. Subsequent growth uses the area-selection, directive, review and impact panels below. All displayed quantities are illustrative concept values.

## 1. Select an area

![Area selection](assets/map-planning-concepts/01-select-area.png)

Pan/zoom the map, click a labeled district or draw a custom area. The contextual panel displays residents, housing, occupancy, commuting and major issues. Select a planning objective.

## 2. Issue a development directive

![Development directive](assets/map-planning-concepts/02-directive.png)

Set a goal, such as 300 new homes. Choose density, protected buildings, service reservations, budget and priority. The city assesses available space and infrastructure before generating a proposal.

## 3. Review and approve the plan

![Review proposed plan](assets/map-planning-concepts/03-review-plan.png)

Show proposed buildings, access improvements, service sites and infrastructure dependencies as map overlays. Review cost, execution sequence, estimated duration and impacts. Revise constraints or approve the proposal using the same map.

## 4. Inspect implementation and population effects

![Resident impact](assets/map-planning-concepts/04-resident-impact.png)

Follow development in the city. Compare actual residence, housing and commuting outcomes to baseline values. Emerging problems such as school crowding and increased metro waiting can lead directly to a follow-up directive. Click individual metrics or route overlays to examine affected locations.

## Shared interface

See the [Road and Zoning Toolset](MAP_ROAD_AND_ZONING_TOOLS.md) for the drawing modes, planning areas, land-use palette and automatic parcel/road generation behind these screens.

| Component | Role |
|---|---|
| Global bar | Single city calendar, population, treasury and simulation speed |
| Explore | Pan/zoom, place labels, area selection and resident observation |
| Layers | Housing, jobs, transport, utilities, services, environment and planning overlays |
| Plans | Active proposals, construction progress, dependencies and alerts |
| Context panel | Area overview, directive form, proposal review or measured impact |
| Map | Existing voxel city, selected geometry, planned works, live construction and effects |

## Detailed map drawing tools

The three drawing modes are available from the same map during the drafting and review states. See [Road and Zoning Toolset](MAP_ROAD_AND_ZONING_TOOLS.md#tool-concept-images) for the road sketch, editable land-use polygons, and generated local streets and parcels.

## Additional map tools

These six interface concepts extend the road, zoning and automatic layout tools to the full urban planning workflow. All use the same geographical view and contextual panel. Example figures illustrate data presentation.

### Infrastructure networks

![Utility networks](assets/map-planning-concepts/tool-04-infrastructure.png)

Draw utility connections, identify overloaded or unserved segments, connect sources, and review proposed capacity, cost and resident coverage.

### Public transport

![Public transport route builder](assets/map-planning-concepts/tool-05-public-transport.png)

Design public transport routes and stop locations. Inspect transfer points, frequency, passenger capacity, walk catchment and estimated travel improvements. The concept stop numbering illustrates markers; actual routes must use unique, sequential stop IDs.

### Public services

![Public services planner](assets/map-planning-concepts/tool-06-public-services.png)

Plan schools, clinics, fire protection, policing, parks and civic facilities. Compare current capacity, demand, coverage, walking accessibility and proposed capacity.

### Terrain

![Terrain tools](assets/map-planning-concepts/tool-07-terrain.png)

Survey slopes and contours, preview grading, protect drainage corridors and estimate earthwork cost and changes to buildable land.

### Simulation layers

![Simulation map layers](assets/map-planning-concepts/tool-08-simulation-layers.png)

Toggle geographic data layers and inspect actual causes of congestion, service gaps, housing demand or environmental impacts. Compare with baseline and open a corrective planning directive.

### City management

![City management](assets/map-planning-concepts/tool-09-city-management.png)

Review a single citywide treasury, committed funds, active plans and project progress. Select geographically anchored projects or adjust priorities from the map.

## Prototype delivery sequence

1. Build the map shell, labels, area drawing/selection and contextual panel over the current city.
2. Connect an area to the residential development form and generate a preview from available parcels.
3. Approve the proposed work, schedule its construction and show project states across the same map.
4. Display real before/current housing, occupancy, population and travel metrics. Link an emerging shortage to a follow-up proposal.

The four states share the same camera, city ID and simulation time. Examples display mock values for UI review; in an implementation, the impact view advances calendar time and uses actual statistics, committed costs and completed project counts.

## Image generation prompts

All concepts were generated with the built-in image generation tool using an actual 24×24 game screenshot and the existing road editor as references.

Shared prompt: high-fidelity landscape Pexil World game interface, using the actual voxel city in Mars terracotta, navy and turquoise high-rises, elevated roads and rails, pink trees, and pixel-rendered geometry. Preserve the charcoal, cream, orange and turquoise current-game UI style. A continuous map fills about 72–75% of the screen, with one compact global bar, the Explore/Layers/Plans icon rail, accessible zoom controls, a turquoise area polygon and one contextual right-hand panel. Use South Bank as the selected area.

| Image | State-specific prompt |
|---|---|
| 00a | Existing voxel game style and uniform UI, undeveloped Martian terrain with a persistent survey polygon, crater and ravine, mineral deposit, zero residents, settlement name and starting budget |
| 00b | Same terrain, camera, polygon and UI, with cyan ghost homes, market/workshop, utility sites and road corridors; proposal of 120 homes, 80 jobs, cost and dependency review |
| 00c | Same scene and proposal geometry after 22 simulated days, with real low-rise voxel homes, market/workshop, solar and water infrastructure, road access, scaffolding and resident outcomes |
| 01 | Overview with district names, area boundary, housing shortage overlay, resident/home/occupancy/commute figures, residential, transport and public service directive options |
| 02 | Residential directive form for +300 homes, medium density, preservation of occupied homes, school reservation, 120,000 budget ceiling, high priority and visible access/water constraints |
| 03 | Automatic proposal with translucent cyan voxel buildings, dashed route/utility additions, school reserve, 300 homes, 106,000 cost estimate, 18-week estimate, sequencing and approval |
| 04 | Construction cranes and completed matching buildings, 280 of 300 homes, before/current comparison for population, housing, commute, metro wait and school load, cross-district transit arrows, and a follow-up school expansion decision |
| Tool 04 | Developed map, existing and proposed utility corridors, unserved homes, source capacity, utility plan review |
| Tool 05 | Developed map, linked metro and proposed feeder route, stop markers, walk access, frequency and journey forecasts |
| Tool 06 | Developed map, existing and proposed school sites, service catchment, unserved demand and capacity |
| Tool 07 | Empty terrain, contour and cross-section views, grading brush, protected drainage corridor and earthwork estimate |
| Tool 08 | Developed map, live traffic/accessibility overlays, layer toggles, before/current chart and intervention |
| Tool 09 | Developed map, geographically anchored project progress, treasury, commitments, surplus, priorities |

The concepts intentionally explore interface layout. The shipped renderer would use actual scene geometry and state rather than generated map pixels.
