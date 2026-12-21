# Specialized architecture functions — implementation plan

## Scope and completion criteria

This plan covers the 69 partially implemented designs identified in the 187-entry architecture audit. Each design must preserve its catalog ID and its existing funded construction workflow. A specialized mechanic must have an authoritative state, prerequisites, meaningful inputs and effects, inspectable failures and testable results. The baseline catalog uses 15 constructible roles and two legacy Sandbox terrain entries.

## Implementation sequence

1. Establish a single catalog requirements matrix. Expose power, water, road access, staff, input stocks, visitors, geographical constraints and progression prerequisites, with runtime status for commissioned facilities.
2. Extend the authoritative city model with versioned specialized facility records. Preserve older saves and deterministic replay. Avoid adding per-tick full-catalog scans.
3. Implement shared operational systems in vertical slices:
   - Visitor services: reuse actual resident appointments and travel, schedules, capacity, payments and effects.
   - Industrial production: finite inputs, distinct output stock, production cycles, supply and delivery.
   - Utilities/communications: source capacity, storage, weather/flood coupling and connected service coverage.
   - Civic/finance: real requests, incidents, policies and balanced money transfers.
   - Transport: route endpoints, terrain/rights-of-way validation, capacity, actual passenger/cargo movement and network connectivity. Support passenger vehicle modes independently from visual assets.
   - Mixed-use and warehouse corrections: preserve role validation and capacity accounting.
4. Surface facility requirements, current blockers, measured outputs and state through the existing Buildings and city inspection UI.
5. Verify all 187 IDs (185 managed designs and two Sandbox terrain entries), individual specialized operations, placement/commissioning, stage gates, rejected inputs, save/replay and actual rendered browser workflows. Include comparable simulation performance measurements.

## Individual functional acceptance criteria and requirements

Power/water flags describe operational demand for the specialized feature; construction itself can precede network connection. Outside inputs and environmental conditions are explicit. A power/water source may require connectivity to distribute rather than consume the produced resource.

| ID | Design | System | Power | Water | Road | Staff | Additional requirement | Acceptance criterion |
|---:|---|---|:---:|:---:|:---:|:---:|---|---|
| 003 | Refinery | Industry | Yes | Yes | Yes | Yes | Raw feedstock | Consume raw feedstock and produce fuel stock for fuel distribution. |
| 007 | Relay tower | Networks | Yes | — | Yes | Yes | Connected service area | Provide communication coverage to nearby users and businesses. |
| 026 | Bastion | Civic | Yes | Yes | Yes | Yes | Incident response access | Dispatch and coordinate defensive emergency coverage. |
| 027 | Arc Bridge | Transport | — | — | Yes | — | Legal approach pair | Commission a usable road crossing with valid approaches. |
| 028 | Skyport | Transport | Yes | Yes | Yes | Yes | Compatible air endpoint | Handle scheduled air passengers and cargo. |
| 029 | Pulse Arena | Visitor services | Yes | Yes | Yes | Yes | Visitors and schedule | Host paid sporting events with completed visits. |
| 031 | Rain Column | Utilities | — | — | Yes | Yes | Rainfall and storage | Harvest rainfall and add water to the network. |
| 032 | Cloud Lighthouse | Networks | Yes | — | Yes | Yes | Nearby maritime or air service | Improve the reliability of compatible travel. |
| 039 | North Star Relay | Networks | Yes | — | Yes | Yes | Connected service area | Provide communication network capacity and coverage. |
| 042 | Deep Alley Library | Visitor services | Yes | Yes | Yes | Yes | Reader demand | Offer reader visits and lend/return books with skill benefit. |
| 043 | Wheel Fortress | Civic | Yes | Yes | Yes | Yes | Supply and emergency access | Supply and coordinate protective emergency response. |
| 044 | Council Hall | Civic | Yes | Yes | Yes | Yes | Civic requests | Process administrative permits and policy requests. |
| 045 | Suspended Crossroads | Transport | Yes | — | Yes | — | Legal pedestrian approaches | Connect actual pedestrian journeys across the elevated structure. |
| 051 | Shell Theatre | Visitor services | Yes | Yes | Yes | Yes | Performances and visitors | Operate scheduled theater performances with attendance. |
| 052 | Meteor Dome | Visitor services | Yes | Yes | Yes | Yes | Visitors | Operate astronomy sessions with education benefit. |
| 054 | Light Chapel | Visitor services | — | — | Yes | — | Visitors | Host community gatherings and wellbeing visits. |
| 055 | Tidal Gate | Utilities | Yes | Yes | Yes | Yes | Floodplain and waterway | Reduce actual flood exposure through gate operations. |
| 057 | Batwing Station | Transport | Yes | Yes | Yes | Yes | Connected rail terminals | Board and deliver passengers on the rail service. |
| 058 | Bronze Drum Dome | Visitor services | Yes | Yes | Yes | Yes | Festival schedule and visitors | Run timed cultural events and attendance. |
| 059 | Artificial Snow Roof | Visitor services | Yes | Yes | Yes | Yes | Water and visitors | Consume water and energy for snow recreation sessions. |
| 062 | Crescent Hotel | Visitor services | Yes | Yes | Yes | Yes | Overnight guests | Reserve rooms, host overnight journeys and collect accommodation payment. |
| 063 | Shuttle Dock | Transport | Yes | Yes | Yes | Yes | Compatible shuttle terminal | Dispatch scheduled shuttle cargo/passenger journeys. |
| 064 | Floating Monastery | Visitor services | — | — | Yes | — | Visitors | Offer retreat and community visits. |
| 065 | Zero Gravity Concert Hall | Visitor services | Yes | Yes | Yes | Yes | Performance schedule | Host paid concerts with completed visits. |
| 067 | Eye of the Storm | Networks | Yes | — | Yes | Yes | Forecast demand | Improve actual risk forecasts and weather observations. |
| 070 | Interchange Station | Transport | Yes | Yes | Yes | Yes | Multiple compatible routes | Transfer passengers between actual transport services. |
| 071 | Clock Station | Transport | Yes | Yes | Yes | Yes | Connected rail terminals | Operate station boarding and timetables. |
| 072 | Spiral Bus Terminal | Transport | Yes | Yes | Yes | Yes | Connected bus route | Board passengers onto the municipal shuttle network. |
| 073 | Three Branch Bridge | Transport | — | — | Yes | — | Three legal approaches | Provide actual three-way crossing connectivity. |
| 074 | Night Market Bridge | Transport | Yes | Yes | Yes | Yes | Two legal approaches and shops | Combine retail activity with a traversable crossing. |
| 075 | Cable Car Station | Transport | Yes | — | Yes | Yes | Compatible cable terminal | Move passengers via scheduled aerial cable cabins. |
| 076 | Vertical Street Lift | Transport | Yes | — | Yes | Yes | Distinct access levels | Move pedestrian passengers between accessible levels. |
| 077 | Airship Dock | Transport | Yes | Yes | Yes | Yes | Compatible air terminal | Process airship passengers and cargo. |
| 078 | Fin Charging Station | Utilities | Yes | — | Yes | Yes | Vehicles with charge demand | Serve actual vehicle charging demand with finite energy. |
| 079 | Cross River Tunnel | Transport | Yes | — | Yes | Yes | Legal opposite approaches | Open a traversable tunnel between permitted road nodes. |
| 084 | Lantern Inn | Visitor services | Yes | Yes | Yes | Yes | Overnight guests | Provide short lodging with payment and actual visitor stay. |
| 090 | Hologram Theatre | Visitor services | Yes | Yes | Yes | Yes | Visitors and schedule | Operate ticketed hologram show sessions. |
| 091 | Fragment Museum | Visitor services | Yes | Yes | Yes | Yes | Visitor demand | Offer museum visits and learning benefit. |
| 094 | Thermal Baths | Visitor services | Yes | Yes | Yes | Yes | Water and guests | Use water and energy to serve bathing visits and wellbeing. |
| 095 | Balance Court | Civic | Yes | Yes | Yes | Yes | Civil/legal cases | Resolve actual filed cases or service complaints. |
| 096 | Stacked Cinema | Visitor services | Yes | Yes | Yes | Yes | Audience schedule | Operate timed screenings and ticketed visits. |
| 097 | Rooftop Racetrack | Visitor services | Yes | Yes | Yes | Yes | Spectators and event time | Operate race events with attendees and paid activities. |
| 099 | Sound Wave Radio | Networks | Yes | — | Yes | Yes | Coverage and listeners | Deliver actual broadcasts to covered users. |
| 100 | Algae Institute | Industry | Yes | Yes | Yes | Yes | Water, nutrients and light | Cultivate algae biomass, consume nutrient inputs and harvest. |
| 102 | Spider Robot Works | Industry | Yes | Yes | Yes | Yes | Materials and electronics | Assemble distinct robot inventory used by industry. |
| 103 | Ice Data Centre | Networks | Yes | Yes | Yes | Yes | Network and electricity | Provide computing capacity for connected users. |
| 104 | Energy Coil Tower | Utilities | Yes | — | Yes | — | Available charging surplus | Store electrical surplus and discharge during shortage. |
| 105 | Deep Mine | Industry | Yes | Yes | Yes | Yes | Finite mineral deposit | Extract raw mineral stock and deplete a surveyed deposit. |
| 107 | Fuel Depot | Industry | Yes | — | Yes | Yes | Fuel delivery | Receive, store and dispatch specialized fuel. |
| 111 | Lotus Ferry Dock | Transport | Yes | Yes | Yes | Yes | Connected water corridor and compatible terminal | Carry real passengers on a water route. |
| 113 | Cascade Dam | Utilities | Yes | — | Yes | Yes | Upstream waterway and floodplain | Supply water and control actual flood risk. |
| 114 | Bridge Aquarium | Visitor services | Yes | Yes | Yes | Yes | Water, exhibits and visitors | Maintain exhibits and admit actual visitors. |
| 115 | Floating Farm | Industry | Yes | Yes | Yes | Yes | Water access and growing cycle | Produce food from a water-based growing cycle. |
| 119 | Island Temple | Visitor services | — | — | Yes | — | Community visits | Offer community gathering and wellbeing visits. |
| 125 | Multilevel Wayfinding | Transport | Yes | — | Yes | — | Reachable road/pedestrian destinations | Connect signage to actual route guidance. |
| 128 | Star Walkway | Transport | — | — | Yes | — | Legal pedestrian endpoints | Add usable pedestrian connectivity. |
| 143 | Roadside Diner | Industry | Yes | Yes | Yes | Yes | Food inventory and visitors | Prepare food and sell meals to visiting customers. |
| 144 | Family Farm | Industry | Yes | Yes | Yes | Yes | Cultivable terrain and growing cycle | Grow and harvest finite food output. |
| 146 | Trading Warehouse | Industry | Yes | — | Yes | Yes | Freight routes and goods | Operate as actual Warehouse rather than Workshop. |
| 154 | Merchant Hotel | Visitor services | Yes | Yes | Yes | Yes | Overnight guests | Serve visitor lodging with room bookings and payment. |
| 155 | Town Bank | Finance | Yes | — | Yes | Yes | Deposits and liquidity | Accept and return real household deposits and credit. |
| 157 | Distribution Warehouse | Industry | Yes | — | Yes | Yes | Freight routes and goods | Operate as actual regional distribution Warehouse. |
| 164 | Mixed-use Housing | Housing | Yes | Yes | Yes | Yes | Residents and workers | Provide actual housing and employment at the same commissioned site. |
| 168 | Electronics Factory | Industry | Yes | Yes | Yes | Yes | Raw materials and components | Produce electronics stock consumed by technology facilities. |
| 169 | Industrial Research Works | Industry | Yes | Yes | Yes | Yes | Staff and inputs | Generate applied research progress while producing industry. |
| 177 | Financial Center | Finance | Yes | — | Yes | Yes | Deposits, business credit and liquidity | Provide real local finance/credit transactions. |
| 180 | Vertical Technology Plant | Industry | Yes | Yes | Yes | Yes | Electronics and robotics input | Produce advanced technology equipment. |
| 181 | Biotech Greenhouses | Industry | Yes | Yes | Yes | Yes | Water, raw resources and growing cycles | Produce biotech output through cultivated inputs. |
| 182 | Metropolitan Civic Hall | Civic | Yes | Yes | Yes | Yes | Civic requests and staff | Process municipal administrative cases. |

## Requirements matrix for the complete catalog

The maintained machine-readable matrix is [architecture-requirements.json](../src/architecture-requirements.json). The four primary requirement flags describe the specialized operation where one exists, or the corresponding baseline building role. Existing simulation coverage, permitted road access, actual assigned staff/attendance, finite goods, and geographical/route conditions determine availability. Progression and colony constraints remain authoritative catalog prerequisites.

## Verification and risk

- Audit each of the 69 designs against its specific acceptance criterion and record implemented, partial, or pending status with observed evidence.
- Reuse native geometry and topology checks, Wasm command-level construction tests, per-role commissioning tests, and multiple browser scenarios. Do not treat a successful role lookup or a rendered icon as proof of a specialized feature.
- Ensure old snapshot versions restore and new state is deterministic, bounded and conserved under retry, cancellation, outage, demolition and city switching.
- Ensure transport services never silently create illegal roads or teleport residents. Model required links and travel explicitly. Report measured workloads and unverified cases.

## Implemented operation and verification map

All 69 specialized catalog entries are wired to authoritative simulation mechanics. All 116 baseline designs enter their existing shared domain operations, and the two terrain-only entries use the Sandbox rendering and persistence workflow.

The transport implementation creates capacity-limited local timetables from compatible commissioned facilities. Rail aligns with approved street rights-of-way, ferry follows connected surveyed water, cable requires differing terrain levels, bridge facilities use an existing commissioned legal crossing, and the tunnel provides scheduled passenger and cargo access across a surveyed waterway. The transport report displays the actual routes, progress, and moving vehicles. Passenger trips and freight are timed and persisted. Aircraft and ferries draw fuel from refinery/depot inventory, while charging stations reserve electricity delivered by the utility grid. The current systems model local routes and trips; independently editable rail alignments, intercity airlines, and general car tunnels are separate extensions.

Council reviews approved project permits and validated policy applications; civic hall and court process real resident complaints and finite relief payments. Banks hold household deposits, issue and collect finite credit, and financial centers supply business credit. Visitor stays, retail, the specialized production inputs/outputs, network coverage, flood mitigation, utilities, and regional warehouse operations all affect the owning city simulation.

| ID | Design | Verified operational behavior |
|---:|---|---|
| 003 | Refinery | Actual raw input, refinery fuel stock and delivery to depot. |
| 007 | Relay tower | Connected service coverage; outage removes coverage; productivity benefit. |
| 026 | Bastion | Staffed incident response drives an actual emergency vehicle. |
| 027 | Arc Bridge | Commissioned legal bridge approach; resident journey and mid-trip replay. |
| 028 | Skyport | Fueled scheduled passenger service; reserved air cargo delivered. |
| 029 | Pulse Arena | Funded arena and completed resident attendance. |
| 031 | Rain Column | Observed rain input and real network water source. |
| 032 | Cloud Lighthouse | Navigation beacon on active air and ferry routes; actual completed guided journeys. |
| 039 | North Star Relay | Connected service coverage and utility interruption. |
| 042 | Deep Alley Library | Resident visit; actual book loan, return, education and outage gate. |
| 043 | Wheel Fortress | Staffed incident response drives an actual emergency vehicle. |
| 044 | Council Hall | Approved-project permit review, actual policy review and municipal requests. |
| 045 | Suspended Crossroads | Actual elevated pedestrian crossing trip and replay. |
| 051 | Shell Theatre | Funded theater and completed resident performance visit. |
| 052 | Meteor Dome | Funded planetarium and completed education visit. |
| 054 | Light Chapel | Funded chapel and completed visitor wellbeing visit. |
| 055 | Tidal Gate | Protected plots avoid real flood damage. |
| 057 | Batwing Station | Funded rail route; resident boarding, arrival and snapshot replay. |
| 058 | Bronze Drum Dome | Real festival calendar and completed resident visit. |
| 059 | Artificial Snow Roof | Resource-supported snow resort and real visitor stay. |
| 062 | Crescent Hotel | Timed overnight visit, accommodation payment and goods inputs. |
| 063 | Shuttle Dock | Fueled shuttle passengers and cargo capacity. |
| 064 | Floating Monastery | Timed retreat with actual resident visit. |
| 065 | Zero Gravity Concert Hall | Timed concert with actual resident attendance. |
| 067 | Eye of the Storm | Seeded flood warning arrives two days earlier for the same forecast. |
| 070 | Interchange Station | Actual rail-to-bus and bus-to-bus transfer workflow. |
| 071 | Clock Station | Funded rail endpoint; actual boarding and arrival. |
| 072 | Spiral Bus Terminal | Commissioned shuttle, staffing and passenger capacity. |
| 073 | Three Branch Bridge | Three legal connected arms and actual passenger journeys. |
| 074 | Night Market Bridge | Bridge travel and actual retail inventory sale. |
| 075 | Cable Car Station | Validated unequal-elevation cable route, scheduled rider and replay. |
| 076 | Vertical Street Lift | Validated access levels, timed lift ride and replay. |
| 077 | Airship Dock | Fueled airship passenger and freight service. |
| 078 | Fin Charging Station | Finite grid charge, actual electric-car departure and arrival. |
| 079 | Cross River Tunnel | Surveyed opposite-bank tunnel journey and replay. |
| 084 | Lantern Inn | Timed lodging, actual resident visit and payment. |
| 090 | Hologram Theatre | Timed hologram show and completed resident visit. |
| 091 | Fragment Museum | Museum admission and completed education visit. |
| 094 | Thermal Baths | Actual bathing visit with power/water and wellbeing. |
| 095 | Balance Court | Actual filed complaint, adjudication and conserved relief payment. |
| 096 | Stacked Cinema | Timed movie screening and real resident attendance. |
| 097 | Rooftop Racetrack | Timed race spectator attendance and ticket payment. |
| 099 | Sound Wave Radio | Connected broadcast coverage; outage removes effect. |
| 100 | Algae Institute | Growing cycle, nutrient input and algae harvest. |
| 102 | Spider Robot Works | Electronics input and produced robot inventory. |
| 103 | Ice Data Centre | Electronics-backed computing research and connected coverage. |
| 104 | Energy Coil Tower | Surplus power stored and finite discharge tested. |
| 105 | Deep Mine | Finite mineral deposit and raw output. |
| 107 | Fuel Depot | Actual received fuel shipment and distribution to services. |
| 111 | Lotus Ferry Dock | Surveyed connected water route; fueled rider trip and replay. |
| 113 | Cascade Dam | Real water supply and flood protection. |
| 114 | Bridge Aquarium | Actual aquarium visitor and education effect. |
| 115 | Floating Farm | Waterfront growing cycle and actual harvested food. |
| 119 | Island Temple | Community visit and wellbeing effect. |
| 125 | Multilevel Wayfinding | Actual shuttle itinerary uses local wayfinding. |
| 128 | Star Walkway | Usable pedestrian transit route and completed journey. |
| 143 | Roadside Diner | Actual diner visit, inventory consumption and receipt. |
| 144 | Family Farm | Cultivable terrain, actual growing cycle and harvested food. |
| 146 | Trading Warehouse | Actual warehouse goods truck delivered to market. |
| 154 | Merchant Hotel | Timed overnight lodging and actual payment. |
| 155 | Town Bank | Household deposit/withdrawal and finite credit repayment. |
| 157 | Distribution Warehouse | Actual local distribution truck and regional freight receipt/export. |
| 164 | Mixed-use Housing | Actual commissioned housing and employment in the same site. |
| 168 | Electronics Factory | Raw input and electronics output. |
| 169 | Industrial Research Works | Actual input, research stock and funded campaign research integration. |
| 177 | Financial Center | Actual finite household credit and business credit workflow. |
| 180 | Vertical Technology Plant | Actual raw, electronic and robotic inputs and advanced output. |
| 181 | Biotech Greenhouses | Growing cycle, algae inputs and biotech output. |
| 182 | Metropolitan Civic Hall | Actual damaged-home complaint is filed; municipal case workflow. |

### Test scope

- The funded commissioning sweep covers all 185 constructible design IDs, and two Sandbox layouts exercise rendered placement, save and reload of all 187. Metropolis was granted in the independent construction fixtures to permit each era's designs.
- The baseline functional sweep exercises all 116 baseline designs individually with role-specific outcomes, and the visitor-service sweep observes actual resident arrivals at 22 specialized venues.
- Native tests exercise each new transport model and the actual resident trip lifecycle, including a version-23 mid-journey replay. Separate fixtures exercise waterway access, electrical charging, logistics input consumption, finite finance, administrative complaints, and transfer routing.
- The Wasm/browser rail fixture commissions both stations via actual game commands and observes a completed route, then tests full-state replay and actual report rendering.
- The maintained requirement matrix carries all 187 design IDs. See the accompanying per-design verification report for exact evidence and limitations.

### Verified regression results

- Native Rust: 54 passing, one ignored, zero failures; Clippy passed with warnings denied.
- Release Wasm integration: 151 passing, zero failures; TypeScript validation, ESLint and production build passed.
- Browser: the 187-design catalog, construction, visual gallery and managed/Sandbox save/load passed. The funded Batwing–Clock station browser scenario reported 15 completed specialized journeys and restored the route through a full-state save.
- Ordinary 128×128 traffic workload: 100,000 residents, 3,600 ticks, three live road edits and snapshot restore; p95 tick time 4.82 ms, maximum 11.56 ms, 181,532 completed journeys and 3,116 rail journeys. This workload measures ordinary traffic performance rather than a city populated exclusively with specialized facilities.
