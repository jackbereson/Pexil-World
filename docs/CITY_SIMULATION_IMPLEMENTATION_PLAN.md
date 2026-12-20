# Pexil World · Map-Based City Planning and Simulation

**Revised design and implementation plan | December 20, 2026 | Audited against commit `bcdad6b`**

Use the [SimCity 4 gameplay reference](SIMCITY4_GAMEPLAY_REFERENCE.md) for simulation mechanics and this document for the Pexil player experience and implementation order. Related work includes [City Master Plan](CITY_MASTER_PLAN.md), [Road Editor V2](ROAD_EDITOR_V2.md), [Neon Bay](NEON_BAY_PLAN.md), [Architecture Catalog](KIENTRUC_100.md) and [Planetary 4X](PLANETARY_4X.md).

## 1. Player vision

Pexil World is a continuous, navigable world map with a planning and development simulation beneath it. The player takes the role of an urban or regional planner. They explore the map, identify an area or issue, establish a development goal, review a proposed plan, authorize implementation, then observe how the city and its residents respond.

The interface should feel familiar to anyone who uses an interactive map. A single map supports panning, zooming, place labels, layer selection, and smooth movement from the scale of a whole region down to a street. Different frames in the viewport reveal the parts of the same world that are relevant at that scale.

### 1.1. One map, multiple scales

| Scale | What the player sees | What the player can direct |
|---|---|---|
| World or region (later campaign) | Continents, terrain, settlements, resources, major transport corridors | Settlement locations, regional connections, protected areas, broad investments |
| City overview | Named districts, urban growth, infrastructure, population and major projects | Citywide priorities, growth areas, major transit, overall budget |
| Neighborhood | Streets, zoning, capacity maps, local construction, access, service gaps | Area development directives, corridor priorities, density limits, public-service targets |
| Street and lot | Buildings, construction crews, nearby residents, vehicles, crowding and entrances | Inspect outcomes, preserve landmarks, refine a plan boundary or designate a strategic site |

At any scale, the player can see selected plans, proposals, commitments and effects. Zooming into a district keeps the same simulation, clock, treasury, entities and projects. Viewport boundaries affect map rendering and detail level. Persistent geographical areas define planning scope.

District names such as South Bank, Harbor and Prism District provide recognizable places. Planning can use a named district, a hand-drawn area, a group of blocks, a transport corridor or the entire city. Capturing the current viewport creates a fixed area with stored geographic bounds. Future panning changes the visible frame while that area's plan remains attached to its coordinates.

### 1.2. The core gameplay loop

```mermaid
flowchart TD
  A[Explore the continuous map] --> B[Identify an opportunity or problem]
  B --> C[Select an area or corridor]
  C --> D[Set a planning directive]
  D --> E[Review proposed layout, cost and impact]
  E --> F[Authorize resources and execution]
  F --> G[Simulation develops infrastructure and buildings]
  G --> H[Observe residents, activity and measured effects]
  H --> B
```

The player determines **what the area should become, which objectives matter, and how public resources are prioritized**. The planning and simulation systems handle subdivision, routing, building selection, contractor activities, private investment, household moves, employment and service use. Strategic interventions remain available when the city cannot meet a goal.

The 100 architecture concepts become a library for the simulation's building choices. In management mode the player typically designates land uses, capacity targets, high-priority sites and design rules. The existing direct-building tools can remain available in Sandbox and for designated strategic facilities.

### 1.3. Example of one map session

1. Zoom out, activate the Housing layer and see South Bank has few affordable vacancies.
2. Draw a boundary covering several blocks near two stations. Set the objective to add 300 affordable dwellings while keeping existing homes, reserving space for a school and improving walking access.
3. Review the proposed development plan, showing new parcels, permitted density, a proposed street connection, estimated investment, time, utility demand and likely population change.
4. Approve the plan against the citywide budget and construction capacity.
5. Return to the city overview, switch to the Harbor area and review a freight bottleneck. Direct an alternate logistics corridor as another proposal.
6. Pan back to South Bank after time passes. The map shows sites under construction, delivered units, new households, school trips, and changes in metro queues.
7. Inspect the effect panel. The new households have increased local retail demand and transport usage. If power or water capacity becomes limiting, the plan requests an infrastructure follow-up that the player can evaluate.

The areas can affect one another. A residential directive in South Bank may increase commuters in Prism District and sales in Old Town. A Harbor logistics directive may reduce truck traffic through central streets. These are measurable changes from the shared simulation.

## 2. Current game assessment

The project already supports a visually detailed isometric city, deterministic generation and a microscopic commuter simulation. The next step is to make the map the single interface for citywide planning, automatic development, and observable effects on citizens.

### Current implementation verified in source

| Capability | Evidence |
|---|---|
| World and geometry | Rust generates seeded building geometry, TS composes the city, supports 12/24/32/64/128 plot grids, and streams mesh detail by camera. The runtime catalog contains 30 lot kinds, including some multi-plot complexes. [World](../src/world.ts), [City](../city.ts), [Mesh streaming](../src/tiles.ts) |
| Editing | Lot type, floor count for supported buildings, reroll, lock, seed, density, undo and JSON v1 saves. Lot footprints and locked plots are validated. [Editor](../main.ts), [Lot functions](../src/world.ts) |
| Individual movement | Up to 100,000 seeded residents, each with home/work plot, current location, shift offset, balance and a trip. Current assignment uses eligible plot kinds with a bias towards local jobs. [Population](../crates/core/src/population.rs) |
| Road traffic | Directed links, A*, lane capacity and queues, intersections, roundabout priority, two express decks and ramps. Existing surface segments accept direction changes and closures, checked for connectivity in both directions. [Road graph](../crates/core/src/roads.rs), [Traffic](../crates/core/src/traffic.rs), [Road plan](../crates/core/src/plan.rs) |
| Passenger rail | Metro Lines A/B/C, walking sections, crossings, queues, boarding, alighting and transfers. The default city includes a follow-worker experience. [Rail](../crates/core/src/rail.rs), [Transit renderer](../src/transit.ts) |
| Simulation and diagnostics | The population worker runs at a target 10 Hz, and the current Rust model defines a day as 3,600 ticks. It sends summaries and camera-local movement buffers to the renderer. [Worker](../src/population.worker.ts), [Wasm client](../src/residents.ts), [Diagnostics](../src/monitor.ts) |
| Save and performance | JSON v1 preserves the city layout, roads and camera settings. Browser and Node benchmark scripts cover traffic, lane editing, geometry and 100,000 residents. [README](../README.md), [Lane benchmarks](../bench/LANES.md) |

### Critical continuity issue

Current lot-kind edits, road edits, undo and load call `population.reset()`. That method terminates the worker and constructs a new one. Initial residents and job assignments are regenerated, and simulated balances, trip state and time restart. The rail follow view can be restored visually from a report in paused undo, but that report is not a resumable simulation snapshot.

The Rust road installer in `check_plan` builds a separate graph and installs it before any A* searches have occurred. Its validation is valuable. Applying edits to a running graph and preserving active journeys is already the first item of Road Editor V2.

References: [main.ts](../main.ts), [population.ts](../src/population.ts), [population.worker.ts](../src/population.worker.ts), [plan.rs](../crates/core/src/plan.rs), [Road Editor V2, Phase 1](ROAD_EDITOR_V2.md).

### Baseline verification

| Check on December 20, 2026 | Outcome |
|---|---|
| `npm run lint` | Passed |
| `./node_modules/.bin/tsc --noEmit` | Passed |
| `node --test bench/*.test.mjs` | 11 passed, using the existing staged `src/pixel_core.wasm` |
| `cargo test --workspace` | Could not start. Cargo is unavailable in the current shell and no fresh Wasm compilation was performed. |

Historical measurements in [Road Editor V2](ROAD_EDITOR_V2.md) report 59.6 FPS, 20.5 ms p95 frame time and 7.4 ms p95 worker ticks on the 128×128/100,000-resident case. The lane benchmark recorded 3.84 ms p95 per tick in a separate full-day Node run without rendering. These measurements use different workloads and environments. Repeat the relevant benchmark after each substantial runtime change.

## 3. Gap analysis by gameplay system

Status indicates current runtime capability. Several missing mechanisms have already been designed in project documents.

- **Implemented** means a functional capability exists.
- **Partial** means there is a working foundation, but important management mechanics are absent.
- **Missing** means the inspected runtime has no complete working mechanism for this system.

| System | Status | Current state | Required gameplay work | Milestone |
|---|---|---|---|---|
| City editor and seeded geometry | Implemented | Procedural lot kinds, complexes, lighting, LOD, locks, PNG export | Use the same world pipeline for city management while supporting existing sandbox saves | M0–M1 |
| Persistent simulation and calendar | Partial | Tick counter, day cycle, pause and deterministic reseeding | Calendar, authoritative save, resumable trips and balances, stable edited state | M0 |
| Roads and access | Partial | Validated edits on fixed segments, lane occupancy and directed A* | Apply edits live, preserve trips, stable entrances, generate or alter corridors from a transport plan | M0–M1, M7 |
| Terrain and land use | Partial | Fixed grid, generated river/canal and district visuals | Spatial plan boundaries, zoning rules, automatic parcels, elevation, build constraints | M1, M7 |
| Population and households | Partial | Fixed count derived from the URL or plots, seeded work/home pairs | Household members, capacity, ages/skills, vacancies, arrivals/departures, affordability | M1–M2, M5 |
| Employment and wages | Partial | Jobs selected by broad plot kinds, random shifts and fixed per-tick money changes | Job slots, skill matching, firms, wage transactions, unemployment, household budgets | M1–M2 |
| RCI demand | Missing | Density slider influences generated layout | Actual residential, commercial and industrial gaps, accessible supply, demand explanations | M2 |
| Housing market | Missing | Habitat plots, no household leases or capacity-based occupancy | Unit inventory, tenancy, rent, relocation, vacancy and costs | M2 |
| Economy and municipal finance | Partial | Individual balance is a wrapping `i32` with no payer account | Integer ledger, treasury, business income/costs, tax, public construction, debt | M2, M6 |
| Commerce and manufacturing | Missing | Market, refinery, depot and industry-themed geometry | Firms, orders, production recipes, stock, labor, retail and demand | M3 |
| Freight logistics | Missing | Commuter transport and freight-depot geometry | Goods trips, vehicles, reservations, load/unload, delivery deadlines and inventory transfers | M3 |
| Construction and redevelopment | Partial | Manual shape/kind/floor edits | Automatic proposal, approval, project milestones, costs, ownership and redevelopment | M1–M3 |
| Electricity | Missing | Solar-farm geometry and visual lighting | Independent capacity-constrained power graph, loads, storage, grid connection and outages | M4 |
| Water and sewerage | Missing | Canal and river geometry | Sources, pumps, network, quality, treatment and drainage | M4, M7 |
| Waste and recycling | Missing | Road and industrial visual foundation | Waste generation, storage, collection routes, disposal/recycling throughput | M4 |
| Education and health | Missing | Architectural themes and commuter foundation | School/clinic functions, slots and service journeys, skills, health and age profiles | M5 |
| Police, fire and emergency response | Missing | Traffic routing and crossing control | Incidents, staffed dispatch, response routing, physical hazards and recovery | M5, M7 |
| Public transport coverage | Partial | Fixed metro, passenger queues, transfers and crossings | Configurable stops/lines, bus, fares, boarding choice, capacity and service access | M1, M4–M5 |
| Land value, desirability and amenities | Missing | Visual district specialization, plaza and parks | Spatial fields, location suitability, affordability, recreation and satisfaction | M5 |
| Pollution, weather and hazards | Partial | Visual day/night cycle, smoke and waterways | Emissions, exposure, noise, weather, flood risk and resulting economic/health effects | M5, M7 |
| Policies, rewards and progression | Missing | Sandbox/editor controls | Management mode, policy effects, milestone eligibility, goal/reward presentation and difficulty | M6 |
| City-wide data views | Partial | Traffic heatmap, lane queries and performance HUD | Map layers, area selection, directives, plan progress, citywide finance, population effects and causes | M0 onward |
| Multiple cities and planetary expansion | Missing | Planetary concept catalog and launch/space-themed geometry | City IDs, offscreen simulation, regional contracts, cargo and campaign progression | M8 |
| Performance and regression testing | Implemented foundation | Native, staged-Wasm and browser checks, 100k benchmark | Extend tests to persistence, money/goods conservation, shortages, recovery and multi-city scaling | All milestones |

The key dependency is state continuity. Building an economy on an operation that reconstructs residents would lose tenancy, employment, money, orders and transport reservations whenever the player edits the map.

## 4. Map interface and planning workflow

The detailed [Road and Zoning Toolset](MAP_ROAD_AND_ZONING_TOOLS.md) defines road classes, draw modes, zoning palette, area tools, automatic local layout, previews and execution phases for this workflow.

### 4.1. Interface hierarchy

- **Map canvas** — a seamless city view with natural pan/zoom, place labels, map markers, live construction and movement. A top-down planning presentation can be paired with the existing isometric detail view. Both share the world coordinates.
- **Global bar** — game calendar, play/pause/speeds, treasury, total population, active plan count and urgent alerts.
- **Layers control** — land use, housing, jobs, construction, transport/traffic, utilities, services, land value, environment and resident indicators. A layer provides color, legend, units, update period and relevant tooltips.
- **Area selection** — tap a visible place label, draw a polygon/rectangle, select blocks, trace a corridor, or capture the visible frame. Highlight the selected boundary.
- **Contextual side panel** — area conditions, relevant opportunities, available directives and all active plans intersecting the selected area. The map retains its current position.
- **Plan review** — proposed paths, land uses, sites and construction stages shown on the map. Display expected cost ranges, resource requirements, affected households, dependencies and uncertainty.
- **Development timeline** — selected project's sequence of milestones and progress. The map displays the approved plan, pending work, construction, completed buildings and blocked sites.
- **Impact inspector** — local changes, upstream/downstream regional effects and explanations. Selecting a figure highlights the relevant buildings, households, routes, utilities or active work.

The city overview shows which plans need a decision. Routine progress can be summarized in a notification feed and the side panel. Selecting another area updates the context immediately. Citywide objectives and budget remain visible.

### 4.2. Planning area, directive and project

The planning system needs three related entities.

| Entity | Fields | Purpose |
|---|---|---|
| Area | ID, name, polygon or corridor geometry, terrain intersection, optional district reference, revision | Persistent geographic scope |
| Directive | ID, area, objective, targets, constraints, priority, public budget ceiling, deadline or horizon, status, revision | Player's instruction about outcomes |
| Plan | Directive ID, assessment timestamp, estimated metrics, candidate layout, infrastructure dependencies, project list, cost and capacity estimates, version | Proposed or approved method of achieving the outcomes |
| Project | Stable ID, site/route, use, capacity, material and labor requirements, cost, milestones, dependencies, state | Work carried out in the simulated city |
| Effect observation | Area and affected area IDs, metric, baseline, current value, timestamp, contributing project or event IDs | Evidence of plan progress and consequences |

An objective can cover several areas or an entire city. A project can support multiple directives. For example, one completed station can contribute to the housing access and freight separation objectives without paying its construction cost twice. Keep shared resource reservations and project ownership in the city model.

### 4.3. Available directive types

| Directive | Example player parameters | Automatic planning and implementation |
|---|---|---|
| Residential growth | Affordable homes +300, medium density, preserve current homes | Assess capacity and demand, reserve sites, generate plots, identify utility and access requirements, enable private/public construction |
| Mixed-use regeneration | Add housing and retail near a station, minimum open space, retain listed landmarks | Identify underused parcels, stage redevelopment, resolve access and relocation, commission buildings |
| Commercial employment | Add 150 retail/office jobs, favor walkable access | Establish suitable employment sites, assess labor accessibility and demand, invite viable businesses |
| Industry/logistics | Increase warehouse throughput and reduce heavy trucks crossing residential streets | Select industrial sites, plan freight corridor, link terminal and warehouse, assess power and delivery capacity |
| Transport improvement | Reduce peak commuting delay, prioritize public transit | Trace candidate corridors or route changes, select stops and construction alternatives, model access and load |
| Utility reinforcement | Increase reserve power/water, target reliable coverage | Find overloaded segments, choose connection/source upgrades, sequence work and network cutovers |
| Public services | Improve education, healthcare, fire response or park access | Identify underserved households and capacity, site appropriate facilities, provision staff and transport |
| Conservation and environment | Protect waterfront, reduce pollution/heat exposure, maintain tree cover | Reserve protected land, update zoning constraints, propose green corridors and remediation |
| Renewal/repair | Address failing buildings, overdue maintenance, flood damage | Prioritize affected networks and buildings, dispatch crews, schedule repairs |
| Citywide policy | Budget, housing priority, transit incentives, emissions limits | Change the priorities and economic constraints that govern future proposals |

Targets should use observable units whenever practical: homes, jobs, average waiting minutes, people with access, unserved kW, cubic meters, tonnes or budget. The planner should accept qualitative goals such as preserving neighborhood character, translating them into visible constraints and explaining the assumed rules.

### 4.4. Plan lifecycle

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Proposed
  Proposed --> Draft: Adjust targets or boundary
  Proposed --> Approved: Authorize
  Approved --> Queued
  Queued --> InProgress: Dependencies ready
  InProgress --> Blocked: Resource or route shortage
  Blocked --> InProgress: Resolve dependency
  InProgress --> Completed
  Approved --> Revised
  Queued --> Revised
  InProgress --> Revised: Revise remaining work
  Revised --> Proposed
  Draft --> Canceled
  Proposed --> Canceled
  Approved --> Canceled: Release uncommitted reservations
  Queued --> Canceled: Release uncommitted reservations
  Completed --> Monitoring
  Monitoring --> Proposed: New follow-up plan
```

Draft assessment reads a city snapshot and computes a feasible proposal. Approval validates the current plan version against city state, commits resources according to spending rules and creates executable work orders. Completed construction remains in the city. Changing or cancelling a running directive revises remaining work and accounts for committed costs and partially completed sites.

An approved plan can adapt within its recorded authorization. For example, a delayed freight delivery can shift a project's start date. A conflicting land-use change, new displacement, or cost beyond the approved ceiling requires a revised proposal. A blocked project should identify the cause and surface a suggested remedy.

### 4.5. Planning algorithm

Start with deterministic rules and explainable scoring in Rust. Use the selected area, objective, world snapshot and existing building catalog.

1. **Assess** — query population, jobs, service access, demand, terrain, existing buildings, protected properties, utility capacity and accessible routes.
2. **Establish constraints** — exclude protected or unavailable land, reserve transport and utility rights-of-way, apply zoning and height requirements, and determine finance/resource limits.
3. **Generate candidates** — locate suitable parcels, buildings, upgrades and route alternatives in the area. Reuse existing cities and parcel patterns for the initial implementation.
4. **Score** — evaluate contribution to the directive, access, cost, utility demand, displaced occupants, ecological risk and compatibility with other plans.
5. **Compose** — assemble a feasible plan with building capacities and prerequisite infrastructure. Sequence projects within the citywide budget, work crews and material availability.
6. **Preview** — render the proposal on the map with per-metric estimates, dependencies, assumptions and costs. Allow changes to targets and constraints before commitment.
7. **Execute** — reserve resources, run construction and upgrade work orders, then commission new facilities. Let private development and households react according to demand and affordability.
8. **Monitor** — compare observed outcomes with the intended target and baseline. Provide a status, remaining gap, explanations and optional follow-up plans.

Proposed mathematical structure for candidate scoring:

```text
candidate_score =
    objective_benefit
    + accessibility_benefit
    + compatibility_with_approved_plans
    - construction_and_lifecycle_cost
    - displacement_penalty
    - environmental_risk_penalty

feasible(candidate) =
    permitted_land_use
    and valid_geometry
    and access_path_exists
    and protected_land_respected
    and sufficient_allocatable_resources
```

Normalize scores to a common scale. If additional infrastructure is required, treat it as part of the candidate plan and sequence it as a dependency. Keep the assumed costs, capacities, and score terms inspectable.

Example dispatch rules for citywide execution:

```text
available_budget = treasury - operating_reserve - committed_public_cost
remaining_budget = approved_directive_ceiling - spent - committed_cost

eligible_project =
    prerequisites_complete
    and cost <= available_budget
    and cost <= remaining_budget
    and land_and_crews_available
    and required_materials_reserved

project_priority = approved_priority + urgency + dependency_value
```

Allocate across approved plans using a citywide scheduler. Private projects need a viable investment and market demand. Public projects use municipal funds and operating/service capacity. The simulations and formulas in the [gameplay reference](SIMCITY4_GAMEPLAY_REFERENCE.md) evaluate these conditions.

## 5. Resident effects and feedback

### 5.1. Every directive has intended and unintended effects

| Metric family | What the map measures | Possible causal path |
|---|---|---|
| Population and housing | Households, affordable homes, occupancy, vacancy, rent, moves | New dwellings → vacancies → incoming households → growth |
| Employment and income | Job slots, employed/unemployed workers, real wages, commute cost | New business space → jobs → accessibility/skills matching → household income |
| Transport | Travel times, transit capacity, access, congestion, waiting, freight traffic | New housing/jobs → trips → network demand → delays or faster access |
| Services | Reachable facilities, demand served, waiting, school and clinic capacity | Population growth → service demand → crowding → changes in health and education |
| Utilities | Served/unserved load, reserves and interruption time | Building occupancy → power/water use → network stress → productivity or service loss |
| Environment | Local air/noise/water quality, trees, flood exposure | Traffic or industrial changes → exposure → well-being and location appeal |
| Well-being | Housing security, affordability, access, health and satisfaction | Rent, commute and service performance → household decisions and satisfaction |
| Economy | Tax receipts, household expenses, commercial demand, city investments | Jobs and consumption → revenue → budget available for new infrastructure |

Individual citizens, households, businesses and journeys provide the underlying evidence. The main interface rolls these into geographic summaries. A player can inspect a single resident or itinerary for a concrete explanation without having to manage their decisions.

### 5.2. Forecast and observation

Each approved plan stores a baseline date and metrics. Show these categories in its impact panel:

| Field | Meaning |
|---|---|
| Before plan | Measured area state at assessment or approval |
| Target | Desired outcome chosen by the player |
| Estimated at completion | Approximation based on candidate capacities, access, costs and known constraints |
| Current observed | Actual value produced by the running city simulation |
| Effect / change | Difference between observed value and stored baseline over the declared time window |
| Explanation | Major contributing events, changes in supply, demand, transport or service capacity |
| Remaining work | Projects, missing inputs and unmet target |

Forecasts can show a range and assumptions. When several projects or unrelated events affect the same statistic, describe their contributions and uncertainties. A before/after change establishes what happened in the area. Scenario comparisons can later help estimate the effect attributable to a particular directive by running the same baseline with and without it.

### 5.3. Illustrative South Bank plan

These figures are an example of how the interface could communicate outcomes. They require playtesting and calibration.

| Indicator | Before | Target or estimate at completion | Example observed after implementation |
|---|---:|---:|---:|
| Affordable dwellings | 1,200 | 1,500 | 1,480 commissioned |
| Local residents | 3,100 | Approx. 3,650–3,800 | 3,580 |
| Median one-way commute | 31 min | At or below 25 min | 28 min |
| Peak metro waiting time | 5 min | At or below 6 min | 9 min |
| School utilization | 80% | At or below 90% | 108% |
| Public cost | 0 | Within 120,000 budget | 106,000 spent |
| Completion | Draft | 300 target dwellings | 280 completed, 20 waiting on utilities |

The plan is approaching its housing target. The observed metro and school overloads identify new decisions. The player can review an additional transit service or school expansion proposal from the existing map context. The UI also identifies linked changes in Prism District trips and Old Town retail activity.

### 5.4. Area selection and statistics

A selected area must distinguish residence-based statistics from location-based statistics. For example, the map can show people living in South Bank, residents currently present in South Bank, and workers arriving there from other areas. A citizen temporarily traveling elsewhere retains their home membership.

Keep measures that can be summed distinct from ratios, medians and unique counts. Multiple overlapping area selections may include the same entity. Citywide rollups aggregate the actual world entities once. Compute ratios from the underlying counts and medians from their distribution, rather than averaging district medians.

This makes it possible to move or resize a map frame without changing the simulation. The selection updates the query and results. An approved plan keeps its original geographic scope until deliberately revised.

## 6. Continuous map and simulation architecture

### 6.1. Map navigation and rendering

Keep one coordinate system for planning polygons, tile loading, transport graphs, structures and spatial queries.

| Existing component | Map-oriented extension |
|---|---|
| `main.ts` camera, pan/zoom and editor | Add area selection, map navigation/zoom levels, persistent plan overlays and a contextual panel. Keep current terrain/building interaction for Sandbox. |
| `src/world.ts`, Rust generation and `city.ts` | Add stable geographic cells/lots, place labels, district polygons and functional building records. Use rendered geometry as confirmed city state. |
| `src/tiles.ts`, mesh workers and LOD | Stream visible geometry and render distant settlement summaries. Update changed areas when new projects are commissioned. |
| `src/road-editor.ts`, `src/transit.ts` | Reuse network selection and heatmap patterns for corridor proposals, route overlays and planned station locations. |
| `population.worker.ts`, `population.rs` and Wasm API | Hold the continuous resident and economic simulation, respond to area-statistic queries and return plan assessments and execution events. |
| New planning data | Stable Area, Directive, Plan and Project records. Store geographic bounds and lifecycle, and integrate them with world state, resources and scheduling. |

Use a spatial index or existing tile grid to find entities intersecting the selected area. Plan operations are geographic and persist when tiles unload. Main-map interaction can consume retained summaries and query detailed fields as the user pans or zooms. Detailed movement is streamed to the camera while the simulation still accounts for all residents.

The initial implementation supports the existing grid and can draw polygons and routes over it. Coordinate-independent plan areas and project commands should also support freeform Neon Bay parcels, coastlines and transport geometry when available.

### 6.2. Authoritative city state

Keep Rust authoritative for the simulation and planning results. The TypeScript UI presents confirmed states and sends explicit commands. Geometry workers stay independent.

| State | Key records |
|---|---|
| World | Map/city ID, coordinate system, generator version, cells, land use, parcels, footprints, entrances and places |
| Planning | Named or custom geographic areas, directives, candidate and approved plan versions, resource commitments, projects, baselines and outcomes |
| Time | Tick, date, scheduled events, simulation RNG streams, period-close flags |
| People and firms | Resident and household IDs, locations, leases, job slots, skills, health, personal and business accounts |
| Networks | Stable node/lane/route IDs and network versions, active journeys, queues, bookings, utility connectivity, capacity and allocations |
| Economy and work | Treasury, accounts, transaction IDs, stock, shipments, public/private projects, construction and maintenance crews |
| Progression | Citywide policies, goals, unlocks, difficulty, region or campaign state |

A map frame or an area query is a view of this state. Save approved areas by permanent IDs and geographic geometry. Persist every active plan, project, contract, cost commitment and result baseline. Persist the simulation needed to resume ongoing work and movement.

Keep JSON v1 import/export for original sandbox layouts. Introduce a managed-city save format with its own version and validation. Importing an old layout into management mode initializes a new persistent city. Future managed saves restore exact state.

### 6.3. Commands, approvals, and live edits

```mermaid
flowchart LR
  Map[Map and area selection] --> Draft[Draft directive]
  Draft --> Assessment[Rust assessment]
  Assessment --> Proposal[Map preview and impact estimates]
  Proposal --> Approval[Player approval]
  Approval --> Validation[Rust command validation]
  Validation -->|Approved| Commit[Commit resources and projects]
  Validation -->|Conflict| Review[Reassess proposal]
  Commit --> Scheduler[Execute citywide schedule]
  Scheduler --> Map
  Scheduler --> Outcome[Observed regional and resident effects]
  Outcome --> Map
```

Use commands such as DefineArea, AssessDirective, ApprovePlan, RevisePlan, PrioritizePlan and QueryArea. Approved project construction and network edits go through the same validated operations used by the existing lot and road tools.

Commands include IDs and the world/plan version they refer to. Process authoritative changes at a safe tick boundary, including while paused. A result identifies accepted changes or a rejection reason. The UI receives updates to relevant tiles, overlays and statistics.

While changing a road, drain lanes safely and reroute affected journeys. While redeveloping a lot, handle household or business relocation according to constraints and preserve their IDs. Preserve transaction IDs during retry or load. Undo in management mode can reverse feasible future or uncommitted work by issuing a new command. A completed project can require a new redevelopment or removal plan with explicit costs and consequences.

### 6.4. Shared resource model and time

Use one citywide treasury, construction capacity, labor market, material inventory, utility system, and transport network. Plans can reserve from these shared resources and influence project scheduling. Each area panel displays its relevant project expenditure and local outcomes while citywide accounts reconcile all work.

| Domain | Unit or operating model |
|---|---|
| Time | Integer simulation ticks, with day/month/year and scheduled events derived from one clock |
| Money | Integer minor currency units, checked arithmetic, ledger postings |
| Housing/jobs | Discrete units, households, and position reservations |
| Goods | Item quantity or fixed-precision mass, source-to-destination transfers |
| Power | kW capacity, kWh accumulated over time |
| Water | Cubic meters per interval and stored water |
| Capacity | Facility, vehicle, train, staff and construction slots |
| Impact | Explicit units, baseline date, geographic area and reporting window |

Retain the current transport target of 10 Hz and 3,600 ticks per day until a reason to change is measured. Schedule decisions, construction, production, service use and budget events at appropriate slower intervals. Fast-forward processes required events in order while the map displays summarized progress. Rendering and camera activity should have no effect on economic outcomes.

Use rule-based deterministic candidate generation initially. More advanced city design optimization can build on the same plan schema and constraints if later warranted. Persist both estimated and observed metrics, and evaluate results from the actual simulation rather than assigning arbitrary bonuses when a directive completes.

## 7. Revised implementation milestones

The first playable target is a single map on which the player selects an area, sets an objective, approves a proposed change, observes construction, and measures resident outcomes. Existing geometry and commuting simulation give a usable foundation for that loop.

```mermaid
flowchart TD
  M0[M0 Continuous planning map and persistence] --> M1[M1 Area directives and automatic spatial planning]
  M1 --> M2[M2 Executing plans and observing resident effects]
  M2 --> M3[M3 Private growth, production and freight]
  M3 --> M4[M4 Citywide infrastructure and maintenance]
  M4 --> M5[M5 Public services, quality of life and land value]
  M5 --> M6[M6 Citywide strategies, policies and progression]
  M1 --> M7[M7 Organic map, terrain and advanced risks]
  M4 --> M7
  M6 --> M8[M8 Regional and planetary planning]
  M7 --> M8
```

### M0. Continuous map and persistent simulation

Establish the primary user interaction and protect the existing simulation from map operations.

- Adapt the current canvas into a continuous planning view with city/area/street zoom presentation, place labels, pan/zoom continuity, layer control and a single contextual side panel.
- Support persistent selected/captured map frames, hand-drawn planning areas and place-label selection using the grid's world coordinates. Highlight area bounds, show selection results and inspect the same city across frames.
- Move from worker reset on layout edits to versioned simulation commands. Assign stable city, lot, building and person IDs.
- Implement snapshot save/load with current time, journeys, balances, queues and map selections. Support an undeveloped-world start with no commissioned buildings or resident population, and the existing generated city as a Sandbox layout. Preserve old layout imports.
- Implement safe live changes to the existing surface road topology following Road Editor V2 Phase 1.
- Build a simple map-planning UI prototype with existing world data. Start the functional map at 12×12 and validate on 32×32; include planned construction overlays without changing live state during draft previews.

**Acceptance:** Pan and zoom across two labeled areas and return to the first with the selection, current clock and residents intact. Capture an area, change the viewport, and confirm the original boundary persists. Close a busy road, change its direction, undo a permissible edit, save mid-trip and reload with no duplicate or lost agents and no reset of unrelated trips.

### M1. Area directives and automatic spatial planning

Make area-level instructions the primary way to direct development.

- Define persistent Area, Directive, Plan and Project records and versions. Add settlement survey and founding commands that establish an initial treasury, name and planning area on undeveloped terrain.
- Bind a subset of the 30 current lot kinds to functional housing, job, commercial and public capacities, valid footprints and entrances.
- Implement a deterministic planner for three directive families first: residential development, commercial/employment growth and transport access improvement.
- Derive proposals from actual vacant/buildable parcels, capacity, road access, preset costs, protected lots and area constraints. Automatically select eligible building types from the existing catalog.
- Render draft zoning, new building locations, street/corridor alternatives, expected capacity and project prerequisites as map layers.
- Provide area objectives, target values, constraints, budget ceiling and priority in the side panel. Allow revise, approve and inspect.
- Add a citywide project queue that receives approved proposed work. Apply approved changes through validated M0 commands.

**Acceptance:** Select a custom residential area and request additional housing without any individual house placements. Generate a feasible map proposal with a cost and expected capacity, revise the area, approve the result, and see the created project list. A protected lot or incompatible corridor causes an explained alternative or blocked proposal.

### M2. Executing plans and measuring effects on residents

Complete the first playable management loop.

- Add housing units, household memberships, jobs and capacity-constrained matching. Retain individual movement, wages and trips. Allow migration and vacancies to respond to available homes, employment and affordability.
- Replace fixed scripted balance changes with a basic bilateral ledger for wages, rent, purchases, taxes and municipal expenditure. Add one global treasury, plan commitments and limited construction capacity.
- Use declared, finite external supply and construction services in the first playable slice. Each costs money and can become constrained. This gives the first projects meaningful execution while local supply chains and utilities are built in M3/M4.
- Schedule approved projects, stage construction, commission buildings and update actual conditions only when work completes. Support the initial enabling road and utility projects and begin migration when commissioned dwellings and employment are available.
- Add area demand, accessible jobs, housing occupancy and transit accessibility. Record baseline and observed metrics for each directive.
- Follow residents into their new homes or work locations using existing movement and follow-worker interfaces. Introduce map impact layers and status markers for drafts, approval, construction, completion and blockers.
- Add a simulation-speed control for following plan development and a citywide alert when the current approved plan requires a decision.

**Acceptance:** From one map, direct a housing increase in Area A, approve the plan, fast-forward through visible construction, and measure new occupied homes, changed population, commuting demand and city budget. Navigate to Area B and direct employment growth while the first plan continues. Observe an effect shared by both areas without switching or restarting the simulation. Save/load while a project is under construction and preserve its timeline, expenditures and occupants.

### M3. Private growth, production, and supply chains

Extend execution to a living construction and goods economy.

- Introduce functional businesses, demand-driven private investment, affordable housing and sector-specific productivity/market gaps.
- Add commodity definitions, stocks, owners, orders, construction recipes, project materials and work crews.
- Implement real cargo reservations, pickup, transport, unloading and settlement. Connect the existing Harbor/depot, workshop, market and housing areas.
- Replace preset construction progression with actual materials, labor, budgets and feasible access. Model incomplete construction, deliveries, cancellations, private development, redevelopment and maintenance needs.
- Add logistics and industrial directives; automatically evaluate candidate corridors and terminal improvements. Preview the impact of competing plans on the same supply or road capacity.
- Show goods in transit, material shortages, investment demand, construction work and local retail activity on the map and plan records.

**Acceptance:** Approve a workshop/warehouse directive in one area and housing development elsewhere. Their shared demand for material, workers and access affects the project schedule. Follow a delivery from source to project. Close the route, observe construction delay, restore supply, and confirm quantities and payments reconcile.

### M4. Utilities, essential infrastructure, and maintenance

Make infrastructure limits a central planning problem.

- Implement connected electricity and water graphs, source capacity/availability, demand and storage, allocation, interruptions and operation costs.
- Add waste collection, transport and disposal, plus plant/building/network condition, work orders and repair capacity.
- Add directives to extend, reinforce or repair a utility network. Generate supporting infrastructure projects automatically when an urban development plan requires them.
- Add service-area coverage, spare capacity, areas affected by a failure and expected restoration. Allow the player to prioritize competing investments.
- Extend public transit plans with service frequency and first configurable stops or bus corridor when useful.
- Let the citywide planner sequence a network extension before dependent buildings and avoid committing inaccessible or unserved development.

**Acceptance:** A residential directive requires capacity unavailable in a connected network. The proposal includes a costed infrastructure dependency. Approve both, commission the utility work, then observe building completion and occupancies. Closing one power branch changes its affected buildings, stops dependent production and modifies plan progress; another connected district remains appropriately supplied.

### M5. Public services, desirability and quality of life

Make the effect on the population broader than occupancy and transport.

- Implement schools, clinics, employment skills, household health, age/cohort changes, safety and response services using functional capacities and access.
- Generate school/clinic/park/fire-station expansion plans based on service gaps and area targets. Include operating expenses, staffing, sites, links and population projections.
- Add land value, rent dynamics, noise, pollution, amenities, risk, health, satisfaction and relocation. Use the actual simulation to derive trends.
- Add citywide and local service coverage layers, well-being indicators, and resident impact explanations. The planner can reveal underserved areas and generate follow-up proposals.
- Expand configurable transit routes, service frequencies, transfer access and coverage. Retain actual boarding queues and journeys.
- Introduce conservation and environmental improvement directives linked to costs and effects.

**Acceptance:** One area experiences school overcrowding after approved population growth. The planner proposes a suitable expansion; commissioning it increases access and attendance, then demonstrably improves skills over time. A hospital accessibility change influences completed health visits. Reduced commute distance or noise changes measured resident satisfaction through the simulation.

### M6. Citywide strategy, policies and progression

Develop the long-term management gameplay fully around the map.

- Add high-level city strategy settings and investment priorities, taxes, policies, debt, treasury forecasts, budget allocation and financial alerts.
- Add progression from settlement to town, city, metropolitan region and advanced infrastructure. Unlock directive types, permissible building classes, policy options and planning capabilities through actual outcomes.
- Provide strategic goals such as attainable housing, improved access, reliable power, pollution reduction, budget balance and industrial competitiveness. Allow several complementary directives in different areas.
- Add timeline summaries for plan progress and citywide trends, before/after views, historical layers where supported and decision prompts for high-impact issues.
- Introduce scenario goals that can be completed through different combinations of plans, geographic layouts and investment priorities.
- Keep citizen/vehicle observation and Sandbox editing as optional ways to explore the same world.

**Acceptance:** Advance a settlement into a town entirely through geographic directives, automatically executed development, and citywide policy decisions. Solve a shortage, improve a resident outcome, complete a milestone and unlock a new planning capability. The player can understand local issues and global trade-offs from the continuous map.

### M7. Organic city geometry and advanced risks

Integrate the [Neon Bay](NEON_BAY_PLAN.md) organic map and [Road Editor V2](ROAD_EDITOR_V2.md) work with the area-planning model.

- Prototype a consistent 2D planning map showing seven recognizable districts, terrain, river, bridges and major corridors.
- Support organic lots, contours, curved and diagonal roads, elevation, bridge clearance, junctions, ramps and legal entrances.
- Generate candidate parcel layouts and transport networks from directives while preserving protected sites, terrain limits and existing infrastructure.
- Add advanced drainage, weather, hazards, damage and recovery plans; show affected footprints and emergency routes in map layers.
- Integrate the 3D voxel city and detail LOD with planning geometry. Keep view transformations and selections consistent.
- Compare large-city planning performance with the Classic Grid and test more extensive overlapping development directives.

**Acceptance:** Navigate across Neon Bay's distinct areas on the same map. Plan a waterfront improvement across two blocks and a bridge access corridor, preserving protected buildings. Inspect both newly constructed sites and cross-district effects. Trigger a flood or road closure, see downstream consequences and authorize a recovery plan from the same map.

### M8. Regional and planetary planning

Expand the same map interaction and planning semantics into the [Planetary 4X](PLANETARY_4X.md) design.

- Add map scales for regions, settlements and planetary terrain, stable location IDs and shared campaign time. Maintain continuity between local city and regional views.
- Track offscreen settlement state, regional production, shared trade, contracts, transit capacity and cargo shipments.
- Let the player select a regional area, designate a settlement site, plan a transport connection or establish specialization without creating parallel district management screens or disconnected city instances.
- Add research, spaceport, orbital shipment and survey planning based on real production, workers, cargo, budget and launch conditions.
- Add a second settlement with generated housing and infrastructure plans, shared strategic reporting and timed supply connections.
- Extend Planetary 4X P4–P6 (additional worlds/species, research, diplomacy and interstellar strategy) after the initial regional supply-chain loop is playable and verified.

**Acceptance:** Navigate from a city overview to a regional map, designate a second settlement and authorize its dependency chain. Return to the original city while both continue advancing. Track construction, cargo in transit and resident outcomes at the two locations. Save/load and verify that delivery, accounts and population are preserved.

## 8. First playable map-based prototype

Build M0–M2 as a vertical slice using the current grid. The prototype starts with an undeveloped map and demonstrates settlement founding, the first road and zone drawings, automatic layout, approval, construction and actual first occupancy. Use the existing populated city as a secondary scenario for testing live redevelopment and cross-area effects.

| Map area | Starting condition | Available decision |
|---|---|---|
| Residential area A | Several functioning housing blocks, population near occupancy limit, two accessible destinations | Increase housing capacity subject to a budget and protection constraint |
| Employment/market area B | Existing workplace and retail, open positions or unmet labor demand | Increase employment capacity or improve transport accessibility |
| Transport corridor | Existing stations and streets between the two places | Prioritize connection improvement or increase capacity |
| Whole city | Treasury, limited external construction resources and one current calendar | Approve and prioritize both directives and observe trade-offs |

Opening scenario:

1. Start with a continuous undeveloped terrain map and zero residents. Survey and designate a settlement site.
2. Establish a settlement with its own initial treasury and planning-area geometry.
3. Draw the principal access road, paint starter zones and generate local streets, parcels and proposed buildings. Review and approve the initial district.
4. Let the city commission enabling infrastructure and buildings. Observe initial occupancy/jobs and project expenditure.

Developed-city scenario:

1. Start at city overview with all areas visible and a common calendar.
2. Zoom to Area A and inspect its population, housing capacity and access.
3. Draw a development boundary and request a target increase in homes. Review the automatically proposed parcels, building capacity, cost and predicted effects.
4. Authorize the plan. Construction appears on the map and completes over simulated time.
5. Move directly to Area B and issue a complementary employment or transit instruction; Area A continues.
6. Return to Area A and compare actual occupancy, resident activity, commuting, expenditure and remaining progress.
7. Activate a transport or unmet-demand layer and inspect the effect of both plans across their connecting corridor.

Use the existing isometric view for close inspection and the map overview for planning. The initial implementation can use declared external inputs, limited construction capacity and simple households. M3–M5 deepen the same workflow through real resource deliveries, infrastructure and resident life outcomes.

## 9. Existing roadmap alignment

| Current design document | Role in this revised player experience |
|---|---|
| [City Master Plan](CITY_MASTER_PLAN.md) | The detailed systems become automatic simulation mechanics and outcomes. Its A–G phases are implemented through map-based directives and coordinated citywide projects. |
| [Road Editor V2](ROAD_EDITOR_V2.md) | Live safe topology edits remain foundational. Route drawing and editing support automatically generated or manually refined corridor plans. |
| [Neon Bay](NEON_BAY_PLAN.md) | Its seven named districts form a recognizable continuous map, with planning areas and project overlays spanning district boundaries. |
| [100 Architecture Concepts](KIENTRUC_100.md) | Supplies building types for planners, private development, strategic public facilities and Sandbox choices. |
| [Planetary 4X](PLANETARY_4X.md) | The map-driven directive model expands to regional transportation, new settlement plans, orbital infrastructure and later interstellar strategy. |
| [SimCity 4 Gameplay Reference](SIMCITY4_GAMEPLAY_REFERENCE.md) | Supplies simulation relationships, metrics and economic/service models used to assess proposals and measure outcomes. |

The revised plan changes the interaction model and delivery priority. The existing simulation research remains applicable to automatic citizen, business, utility and construction behavior.

## 10. Verification and performance targets

| Test | Acceptance |
|---|---|
| Continuous navigation | Pan, zoom and select many map frames; current city, time, active directives, projects and residents stay consistent. |
| Geographic frame persistence | Capture an area from the viewport, navigate away, save and reload; its stored geometry and plan remain identical. |
| Draft isolation | Open, edit or discard previews without constructing buildings, modifying residents, or spending official funds until approved. |
| Automatic planning | An area directive produces valid sites, capacities and infrastructure dependencies without individual lot placement. |
| Conflict handling | Two overlapping or competing plans share resources correctly, respect protected land, expose conflicts and avoid duplicate projects. |
| Construction execution | Approved plans use real committed resources, proceed over time, react to failures, and commission buildings exactly once. |
| Resident response | Increased accessible housing changes actual occupancy; employment changes job decisions; transport/service constraints influence journeys and outcomes. |
| Cross-area effects | A plan in one area causes measurable consequences elsewhere through shared transport, jobs, supplies or environment. |
| Measurement | Targets and forecasts are recorded separately from actual results; unique residents and totals reconcile across overlapping map areas. |
| Persistence | Save mid-construction and mid-trip, reload, replay a command safely, and compare balances, project progress and journeys. |
| Scale | Rendering depends on visible map tiles and overlay detail; authoritative projects, queries and simulation remain correct beyond the visible frame. |

Keep native/unit tests and existing Rust/Wasm/browser traffic benchmarks. Add area-geometry, deterministic plan scoring, approval and cancellation, project lifecycle, resource conservation and cross-area outcome tests as each capability appears. Test the map prototype at 12×12 and 32×32, and use 128×128 with 100,000 residents as the existing transport stress case.

Proposed initial performance criteria use the existing historical baseline as a point of comparison:

- Smooth map navigation and responsive area selection, with proposal assessment asynchronous if its work exceeds the frame budget.
- Vehicle simulation retains its target 10 Hz. Target p95 simulation tick below 20 ms as scheduled planning/economic work is introduced, measured on a comparable machine.
- Geographic summaries and impact calculations use indexed queries and incremental invalidation, avoiding full-world scans on every camera frame.
- Plan generation runs on request and at defined reassessment points rather than continuously per frame.
- Test repeated zooming, repeated area changes, overlapping plans, save/load, and 100,000-resident runtime with the map overlay active.

The source-audit baseline remains documented in Section 2. A fresh Rust build and native tests are pending availability of Cargo. No map implementation or new runtime feature is represented as completed by this proposal.

## 11. Delivery order

| Priority | First player-visible result |
|---|---|
| M0 | One continuous planning map, persistent areas and a live simulation that survives edits. |
| M1 | Define a geographic objective and receive a generated, previewable development plan. |
| M2 | Approve the plan, see automatic construction and measure actual effects on residents. |
| M3–M4 | See plans depend on the same economy, freight flows, utilities and maintenance. |
| M5–M6 | Manage quality of life and citywide progression through strategic map decisions. |
| M7–M8 | Expand the same experience into organic cities, regions and later planetary planning. |

**Immediate implementation target for approval: M0–M2.** The objective is one continuous map with automatic, directive-based development and real resident effects. The planner should give the player meaningful area-level decisions before introducing every advanced city-simulation subsystem.

## 12. Implementation handoff and concept mapping

Use this document as the primary roadmap. The [Road and Zoning Toolset](MAP_ROAD_AND_ZONING_TOOLS.md) details the editing mechanics. The [UI storyboard](MAP_PLANNING_UI_CONCEPTS.md) provides all 16 visual references. The [Gameplay Reference](SIMCITY4_GAMEPLAY_REFERENCE.md) supplies simulation relationships and formulas.

| Phase | UI concepts to use | Completion gate |
|---|---|---|
| M0 | [Undeveloped map](assets/map-planning-concepts/00a-establish-settlement.png), [Area selection](assets/map-planning-concepts/01-select-area.png) | Continuous map, persistent state and editable draft area without simulation reset |
| M1 | [Directive form](assets/map-planning-concepts/02-directive.png), [Roads](assets/map-planning-concepts/tool-01-draw-roads.png), [Zoning](assets/map-planning-concepts/tool-02-paint-zones.png), [Auto-layout](assets/map-planning-concepts/tool-03-auto-layout.png), [Starter proposal](assets/map-planning-concepts/00b-first-development-plan.png), [Review plan](assets/map-planning-concepts/03-review-plan.png) | Settlement founding, legal road/zone drafts, generated proposal, cost/dependency review and approval |
| M2 | [First construction](assets/map-planning-concepts/00c-first-district-construction.png), [Resident impact](assets/map-planning-concepts/04-resident-impact.png), [Simulation layers](assets/map-planning-concepts/tool-08-simulation-layers.png) | Approved construction and first residents, actual economy/travel/occupancy changes, exact save/resume |
| M3 | Existing plan and impact screens, with production/freight project details | Real material, labor, money and shipment transactions with construction dependencies |
| M4 | [Utility networks](assets/map-planning-concepts/tool-04-infrastructure.png), [Public transport](assets/map-planning-concepts/tool-05-public-transport.png) | Connected utilities and first configurable transit, capacity limitations and recovery |
| M5 | [Public services](assets/map-planning-concepts/tool-06-public-services.png), [Simulation layers](assets/map-planning-concepts/tool-08-simulation-layers.png) | Actual service/capacity/quality effects and explainable local outcomes |
| M6 | [City management](assets/map-planning-concepts/tool-09-city-management.png) | Global budget, complete plan portfolio, policies and earned progression |
| M7 | [Terrain](assets/map-planning-concepts/tool-07-terrain.png), organic layout and road tools | Organic geometry, live freeform infrastructure, elevation, accessible parcels and hazards |
| M8 | Extend the same map/tool interactions to the regional and planetary scales | Multiple connected settlements and conserved shipments/state across views |

A phase should advance verified working gameplay and retain the behavior required by earlier phases. Re-check the current worktree and actual runtime at the beginning of each phase because the source audit and test baseline may change.

**Start with M0.** Break M0 into persistent simulation state and live commands, continuous-map shell and area selection, then the empty-map start and save/resume integration. Verify M0 against its acceptance criteria before building approval and construction systems in M1–M2.
