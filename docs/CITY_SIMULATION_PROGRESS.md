# City simulation implementation

## M0 · Continuous map and persistent simulation

Implemented and tested December 20, 2026.

- The default entry opens an undeveloped survey map. Sandbox remains available at `?mode=sandbox`; the generated-city planning scenario is at `?mode=planning&scenario=city`.
- Both planning scenarios use the existing isometric renderer, persistent geographic areas, draft boundaries, a global simulation calendar, a layer control and an area inspector with counts from the census.
- The worker executes versioned live layout and surface-road commands. Existing journeys and balances survive road closure, reversal, undo and lot edits. Affected home and work assignments move to a valid alternative when available. The Sandbox still supports unrestricted editing, and full capacity-based relocation is scheduled for M2.
- Managed and full-state Sandbox saves use version 2 with the serialized Rust simulation, geographic areas and camera. Sandbox layout-only version 1 export/import remains supported.
- Current simulation identities use the city UUID, row-major stable plot indices, and census person indices. Building commissioning and its distinct identity will be introduced with the project records in M1.

Verification:

| Check | Result |
|---|---|
| Native Rust tests / Clippy | 9 passed / clean |
| Wasm unit tests | 14 passed, including live road edits, exact snapshot replay and occupied lot changes |
| TypeScript, lint and production build | Passed |
| Sandbox editor and road browser regressions | Passed |
| Planning browser survey, capture, pan, zoom, save/load | Passed at 12×12 and 32×32 |
| Populated planning area navigation | Passed |
| 128×128, 100,000 residents, 3,600 ticks | Passed; closure, direction change, undo and snapshot restoration; 6.01 ms p95 (Node/Wasm) |

See [live stress results](../bench/m0-live-100k.json), [fixed-lane day results](../bench/m0-lanes-day.json), [unit tests](../bench/planning.test.mjs), and [browser test](../bench/planning-browser.mjs).

The undeveloped preview uses the current procedural desert and grid coordinates. Organic terrain, resources, utility networks and the illustrated settlement funding controls belong to later milestones. The reported stress result measures simulation ticks without rendering.

## M1 · Area directives and automatic spatial planning

Implemented and tested December 20, 2026.

- Rust owns the founded city, starting treasury, functional site catalog, geographic directives, deterministic proposals, approved plan records, stable project IDs and resource commitments.
- Residential, employment and transport access directives assess actual vacant sites and grid road segments. Players can draft roads and zones, set target capacity, density, budget, priority, service reservations and lane direction.
- Previews isolate drafts from the running simulation. Approval reassesses against the current revision, refuses blocked or stale proposals, reserves protected service sites and queues distinct projects. Shared pending access and utility projects become dependencies.
- The map displays geographic draft zoning, road alignments, building previews and the approved portfolio. The proposal sidebar follows the approved founding and review concept images.

Verification: 9 native tests, 17 Wasm unit tests, Clippy, TypeScript, lint and production build passed. M0 regression browser tests and M1 founding, assessment, budget rejection, revision, approval and save/load passed at 12×12 and 32×32. See [management tests](../bench/management.test.mjs), [browser tests](../bench/management-browser.mjs).

M1 uses the current grid alignments and the original building catalog. Actual infrastructure commissioning and occupancy are M2 work; freeform geometry remains M7.

## M2 · Construction and resident effects

Implemented and tested December 20, 2026.

- A founding directive can include starter homes and employment. Connected greenfield road segments and external utility hookups commission before their dependent buildings. Four finite construction slots and 4,000 material units are shared citywide.
- Approval commits cash. Construction pays the external contractor once at commencement, consumes actual material units and commissions the chosen building recipe at completion. Blocked work retains its commitment and records the material or road conflict.
- Household migration fills commissioned dwelling units and actual accessible job slots. Each new household contains a worker and dependent. Existing person IDs, journeys and balances remain stable. Households with sustained unpaid rent can leave when all members are safely at home.
- Wages derive from attendance and transfer from a finite employer account. Rent, retail purchases and taxes post separate bilateral integer transactions. The treasury and all recipient accounts reconcile to the initial endowments.
- Plan impact reports baseline/current housing, occupancy, residents, employment, accessible jobs, completed commutes and measured average travel. Map layers expose actual residence and job counts. Construction sites show progress and cranes, and commissioned facilities use the original voxel recipes.
- The calendar supports 1×, 2×, 4× and a one-day advance. Managed saves include construction timelines, household IDs, resources and ledger along with the transport snapshot.

Verification: 10 native tests, 20 Wasm tests, Clippy, TypeScript and lint passed. The M0/M1 browser scenarios and M2 construction, impact, save/load and resumed occupancy passed at both 12×12 and 32×32. A pair of nonoverlapping directives produced actual cross-area commutes. A constrained external supply blocked development without spending the commitment twice. The 100,000-resident live-edit day completed at 3.76 ms p95 tick time in Node/Wasm ([results](../bench/m2-live-100k.json)).

The first playable slice intentionally uses finite external material and operating accounts and a contracted utility connection. Local production, freight dispatch and capacity-constrained utility systems remain later milestones.

## M3 · Private growth, production and freight

Implemented and tested December 20, 2026.

- Industry and warehouse directives commission actual workshops and storage facilities. Staff attendance converts finite raw inputs into construction materials and consumer goods. Warehouses, markets, projects and workshop inputs reserve inventory and send orders.
- Cargo trucks run through existing A*, lane queues and live road edits with independent IDs. The supplier receives money only when a shipment arrives. Material delivery is a real prerequisite for construction. Firm purchases reserve cash in escrow, and production and construction share staffed crews.
- Private infill is opt-in on an approved directive, responds to actual housing or employment demand and uses a firm's own funds. Privately owned housing transfers rent to the investor. Unstarted plans can be cancelled when no irreversible delivery or dependent work prevents safe cancellation.
- The Goods panel shows inventory, business staffing, condition and cash, production and sales, delivery states and cargo observation. Freight vehicles have distinct voxel truck geometry.
- Condition degrades with age and lowers workshop efficiency. Repair directives and connected utility reliability are M4 work.

Verification: 22 Wasm unit tests, native Rust/Clippy, TypeScript and lint passed. The freight regression closed a corridor between producing and consuming districts, observed blocked reservations, restored the roads, replayed from a snapshot and verified material, raw input, goods and cash conservation. A separate test verified privately funded construction and released commitments on cancellation. The M3 browser workflow and all M0–M2 browser regressions passed.

## M4 · Utilities, waste, maintenance and transit

Implemented and tested December 20, 2026.

- Independent electricity and water conduit networks allocate source capacity and stored reserves along connected branches. Both branches and individual buildings have actual supply and demand. Redundant paths can compensate for an interruption; exhausted source and conduit capacity can limit delivery.
- Proposal assessment includes pending development and a 20% utility reserve, estimates reinforcement and network extensions, and places source facilities within the planned area. Construction dependent on unavailable service waits; active crews pause when their service is interrupted. Unpowered workshops cease production.
- Household and business waste accumulates at the originating site. Cargo trucks collect it into capacity-limited facilities, which process and recycle it at municipal operating cost. Maintenance plans repair actual degraded building condition.
- The transport planner commissions a two-stop surface shuttle with configurable headway and 24 passenger seats. The automatic route selects a useful residential/job stop pair; explicit corridor sketches can choose their own stops. Buses use actual road trips and passenger queues.
- The map has separate utility layers, branch interruption/restoration controls, reinforcement and maintenance directives, waste measurements and a transit route inspector.

Verification: 11 native tests, 25 Wasm tests, Clippy, TypeScript, lint, the production build, and M0–M4 browser scenarios passed. Integration tests demonstrated source/branch limits, a district outage that stops production while another area remains served, capacity expansion and recovery, waste conservation, building maintenance, and shuttle passengers surviving save/resume. A 128×128 planning-map browser sample with 100,000 residents, the utility overlay and active freight reported 60.1 FPS and 4.40 ms p95 simulation ticks.

The first shuttle has two configurable stops and an exact-stop catchment. Broader service planning and walking catchments continue in M5.

## M5 · Civic services and resident quality of life

Implemented and tested December 20, 2026.

- School, clinic, fire, police and park directives commission distinct civic facilities. Actual adult employment assignments must staff them, and power/water and route access constrain their capacity.
- Residents have age, health, skill and satisfaction records. School bookings and clinic appointments take real trips and time at their facilities; completed visits increase student skills or health. Children age into employment, and elderly residents retire. Emergency responders use the live road graph to reach incidents and record response duration.
- Measured industrial activity, waste, traffic noise, utilities, parks and accessible services create daily geographic pollution, amenity, safety, land-value and rent fields. Resident satisfaction responds to measured commute lengths and those conditions. Households can relocate to affordable connected vacant homes or leave when their rent remains unpaid.
- Surface shuttle capacity and service frequency are configurable. Residents walk to adjacent stops, queue for real vehicles, transfer at shared stops and walk to their final destinations.
- The service planner, facility inspector, impact metrics and geographic data layers expose these actual outcomes.

Verification: 13 native tests, 28 Wasm tests, Clippy, TypeScript, lint, production build and all M0–M5 browser scenarios passed. Tests demonstrated overcrowding followed by staffed school expansion and improved student skills, actual completed clinic visits and improved health, park-driven changes to land value and satisfaction, emergency response trips, shorter trips improving satisfaction, and actual shuttle transfers. The 100,000-resident full-day live-edit replay continued to conserve agents and completed at 4.29 ms p95 in Node/Wasm ([results](../bench/m5-live-100k.json)).

## M6 · Finance, policy and progression

Implemented and tested December 20, 2026.

- Municipal finance exposes cash, commitments, category allocations, daily history, forecasts and net income. Loans and interest transfer through the finite regional bank, with grant funds paid on earned progression milestones.
- Tax rates, rent ceilings, bus/rail fares and emissions restrictions change actual ledger transactions and production. Budget shares constrain approval, and policy priorities affect the allocation of crew and cargo capacity. Previously approved projects may be reprioritized.
- Progression from settlement through town, city and metropolis uses measured residents, housing, employment and civic capacity. The town milestone unlocks denser development and financing. Goals and actual progress appear in the finance panel.

Verification: 13 native tests, 30 Wasm tests, Clippy, TypeScript, lint, production build, sandbox/editor regressions and all M0–M6 browser scenarios passed. Tests verified earned town progression, tax/rent/emissions effects, borrowing, interest, repayment, exact snapshot replay, category budgets and plan reprioritization. The 100,000-resident live-edit replay completed at 3.72 ms p95 ([results](../bench/m6-live-100k.json)).

## M7 · Organic survey, live corridors and flood recovery

Implemented and tested December 20, 2026.

- The Neon Bay entry opens a seeded organic survey on the continuous map with all seven named districts, a meandering waterway, three surveyed bridge alignments, elevation contours, protected land and floodplain analysis. The Classic Grid remains available.
- The same survey defines which street segments may commission, real curved lane profiles, bridge deck height and reserved land. The diagonal-corridor directive adds new two-way graph links between commissioned junctions and protects the full crossing footprint against overlapping construction. Existing vehicle IDs and trips survive commissioning.
- Grading directives assess safe vacant parcels, target elevation, earthwork volume, a maximum four-metre change and finite construction cost. Flood events damage real parcels, close lowland road links, interrupt utility conduits and reduce affected household wellbeing. Flood-recovery projects use limited materials and paid crews to restore the affected locations and network.
- The organic map uses the same isometric viewpoint, selection, commissioned voxel rendering and planning queue. It retains grid-based parcel IDs and street junction anchors, with surveyed curvature and diagonal corridors; fully arbitrary parcel subdivision, multi-level organic ramp interchanges and environmental hydrology remain extensions to this prototype.

Verification: 15 native tests, 33 Wasm tests, Clippy, TypeScript, lint, production build and all M0–M7 browser scenarios passed. The seed sweep validated three crossings, usable land and road reachability across 200 distinct deterministic 32×32 surveys. Tests commissioned a waterfront bridge, kept protected sites intact, restored a real flood outage through paid construction, replayed the recovery exactly, graded terrain and observed a new diagonal commute alongside an existing journey. The M7 128×128 browser survey recorded about 60 FPS for both organic and Classic Grid; the latest survey comparison is recorded in the final verification below. The separate Classic Grid 100,000-resident live-edit day completed at 4.35 ms p95 ([results](../bench/m7-live-100k.json)).

## M8 · Regional campaign and orbital survey

Initial regional and orbital loops implemented and tested December 20, 2026.

- One Rust campaign retains the active city and all offscreen city populations, plans and journeys on a shared clock. Regional planning selects settlement sites, transfers a finite founding budget, authorizes a starter development chain and returns to either local map with its previous selection and camera.
- Paid regional corridors consume actual materials and take time to commission. Supply orders reserve finite stock and buyer cash, enforce route capacity, and transfer payment and inventory only upon arrival. The campaign reconciles funds including its regional founding reserve and trade escrow.
- Research laboratories and launch pads are commissioned through the same local directive queue. Town progression unlocks construction; qualified residents attending staffed, supplied labs produce funded research. An orbital mission requires measured local material production, research and a staffed operational pad. Assembly receives actual local freight, consumes construction resources and launches a tracked payload. Earth orbit, Moon and Mars surveys use timed travel and prerequisite survey data.

Initial verification: regional and orbital Wasm integration tests and both complete browser scenarios passed, including live switching, shared-clock construction, escrow conservation, actual launch-pad material delivery and exact snapshot replay. Regional and planetary views use the same time controls and local city state. Subsequent planetary extensions build on this verified loop.

### Planetary 4X P4–P6 prototype extension

- Orbital assembly advances to Moon, Mars, Tide Garden and Stone Ring through survey prerequisites and the finite research program. Cargo missions carry material, life-support kits or raw inputs to their destination; an established offworld settlement receives the landed supplies in its actual local inventory. Return missions can deliver inventory to the original Earth settlement.
- A surveyed landing location requires delivered founding material and life-support reserves before authorizing its settlement plan. Unlike terrestrial founding, an offworld settlement starts with the material and raw supplies previously landed there. Daily actual resident demand consumes life-support reserves, constrains migration, and impacts residents during shortages. Staffed biospheres recycle supplies using operational utility networks.
- Surveying the Nymari and Kharuun homeworlds unlocks funded settlement-license agreements. Licensed offworld settlements can select the Human, Nymari or Kharuun resident profile, affecting demand, utility requirements and recycling. Funds paid to native polities remain in the conserved campaign ledger. This is the first playable interstellar expansion loop with existing voxel architecture and an aggregate life-support model; additional species-specific architectural sets, detailed atmosphere/thermal networks, advanced diplomacy, competing factions and victory conditions need further content and simulation work.
- The planetary map separates the Earth region, Moon, Mars and the two interstellar destinations. It displays actual surveyed sites, settlements and orbital cargo progress and preserves local camera/selection state when entering and leaving a location.

Verification: the integrated 200-day-plus Wasm campaign scenario completed terrestrial development, the first Earth orbital survey, Moon founding with supplies, a life-support shortage, resupply and staffed recycling, Mars and interstellar surveys, funded native agreements, Nymari and Kharuun founding, conserved funds and exact campaign save/load. The browser verified the regional loop, staffed orbital assembly and the native-license Kharuun settlement workflow. Final regressions include the original Sandbox editor as well as the full planning suite.

## Final verification and playtest handoff

Completed December 20, 2026.

- All M0–M8 core acceptance workflows passed. The current orbital and interstellar prototypes were also exercised through the browser and the extended campaign simulation.
- 15 native Rust tests, 35 Wasm tests, Clippy, TypeScript, lint and the production build passed. All planning milestone browser scenarios, the orbital and planetary browser scenarios, the original Sandbox interaction suite and live-road tests passed.
- The final 128×128 editor regression exposed and then verified the fix for regenerate/undo restoring the original paused worker snapshot. The paused construction-loading indicator was corrected and the M1–M2, planning and large-map browser tests passed again. The large browser run displayed 100,000 residents at 60.1 FPS.
- The final 100,000-resident full-day replay preserved the population, completed 181,532 road trips and 3,116 rail trips, and measured 4.00 ms p95 per tick ([results](../bench/m8-live-100k.json)). The managed-city stress scenario measured 4.01 ms p95 alone and 4.93 ms p95 while a second offscreen settlement was planning and constructing on the same clock ([results](../bench/m8-campaign-100k.json)). The latter was a 600-tick sample per scenario with 100,000 residents in the primary city and no residents yet in the newly founded city.
- The final 128×128 survey comparison measured 60.25 FPS on Classic Grid and 60.27 FPS on the organic map ([results](../bench/m7-map-performance.json)). All performance measurements are local and workload-specific.
- Version 1 Sandbox layouts remain supported. Managed simulation snapshots use versioned schemas, with a compatibility window covering versions 16–19. The latest managed and campaign save/reload paths passed. Earlier pre-release managed snapshots may require a new game.

Playtest entries: [Planning](http://localhost:5194/), [Organic Neon Bay](http://localhost:5194/?mode=planning&map=organic&size=32) and [Sandbox](http://localhost:5194/?mode=sandbox). The M7 and M8 prototype limitations recorded above remain the scope for future development. This implementation is ready for the player's current playtest.
