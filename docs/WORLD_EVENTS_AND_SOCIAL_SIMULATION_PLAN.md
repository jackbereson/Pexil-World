# PixelCity / Pexil World · Natural Phenomena, Society and World Events

**Status:** E0–E1 event lifecycle, alerts, existing hazard integration and concept-based response panels are implemented. E2 has a playable seasonal weather and forecast slice. E3–E8 have initial event and panel integrations with existing simulation systems. The full catalog and later-phase acceptance criteria remain open. Numerical parameters for future mechanics are provisional gameplay tuning and prototyping targets.

## 1. Goals and scope

Turn a developing city into a changing world with seasons, weather, community life, economic opportunities and risks. Players understand causes, forecast effects, invest in prevention, respond to events and observe recovery. Regions and planets have their own calendars, environments and risks within the same campaign.

Three forms of simulation cooperate:

- **Continuous phenomena:** climate, temperature, water levels, public health, inequality, unemployment, trust, culture and prices. They change over time and influence event likelihood.
- **Discrete events:** festivals, races, fires, storms, blackouts, strikes and credit crises with locations, intensity, duration and resolution conditions.
- **Cascading situations:** systems interact through actual simulation results. For example, a storm closes a port, delays goods, exhausts stocks, reduces factory shifts and lowers tax revenue.

Include beneficial, neutral and adverse events. Resilient cities should enjoy the benefits of long-term investment. Crisis frequency reflects size, progression, environment and difficulty. New players receive understandable events with time to intervene and recover.

### 1.1. Existing foundations

| System | Existing implementation and progress | Extensions |
| --- | --- | --- |
| Environment | Terrain elevation, floodplains, rivers, protected land, parcel damage, road closures, utility disruption and funded flood recovery | Seasons, weather, hydrology, additional hazards, forecasting and mitigation |
| Emergency response | Services generates Fire/Safety incidents from condition and environment and dispatches responders on the actual road graph | Spread, prioritization, evacuation and concurrent incidents |
| Building condition and maintenance | Authoritative site condition, localized millennium-scale aging, direct incident/flood damage, condition-based production, visible wear bands, funded repairs, district-level PEXI recommendations and a Building Damage gameplay preference | Event-specific damage attribution, structural failure, physical debris, repair of failed components and reconstruction |
| Residents | Households, employment, health, skills, satisfaction, school/clinic visits, rent and relocation | Epidemiology, trust, community behavior, festivals, protests and long-term demographics |
| Economy | Treasury, taxes, jobs, materials, goods, projects, borrowing and policy | Business cycles, price shocks, insurance, event contracts, tourism and welfare |
| Campaign | Multiple cities on one clock, finite trade, cargo, orbital missions, licenses and life support | World-specific climate, space hazards, diplomacy and regional assistance |

See [City Simulation Progress](CITY_SIMULATION_PROGRESS.md), [Urban Layout Progress](URBAN_LAYOUT_PROGRESS.md), [management.rs](../crates/core/src/management.rs), [services.rs](../crates/core/src/services.rs), [population.rs](../crates/core/src/population.rs) and [campaign.rs](../crates/core/src/campaign.rs).

### 1.2. Current building damage and repair baseline

The following behavior was inspected in the working tree on December 21, 2026. Reuse these mechanics in E0/E1 as the baseline for adding physical destruction.

| Existing feature | Current behavior and implementation |
| --- | --- |
| Authoritative condition | Rust `Site.condition` is an integer percentage from 0 to 100. Commissioned sites begin at 100. When building damage is enabled, normal calendar aging affects at most one, two or three eligible commissioned sites every 1,000 elapsed city years according to the wear preference. Each selected site loses 25 points; the deterministic selection excludes sites already below 80%. This condition is already part of the city snapshot. [management.rs](../crates/core/src/management.rs), [services.rs](../crates/core/src/services.rs), [population.rs](../crates/core/src/population.rs) |
| Flood damage | A flood deducts 40 points from developed eligible floodplain sites while building damage is enabled. Flooded parcels, closed roads and damaged utility conduits are tracked independently; flood recovery restores affected site condition and infrastructure through existing work orders. [management.rs](../crates/core/src/management.rs) |
| Fire and safety incidents | A deterministic daily candidate is selected from sites below 80% condition with elevated pollution or noise. A waiting incident that exceeds 3,600 ticks deducts 10 condition points, while resolving an incident deducts one point when building damage is enabled. Existing dispatch, incident status and responder trip IDs provide the authoritative foundation for fire and rescue effects. [services.rs](../crates/core/src/services.rs), [population.rs](../crates/core/src/population.rs) |
| Actual operational consequences | Manufacturing output incorporates site condition as a percentage multiplier. Existing recycling staffing and space/launch readiness require condition of at least 50% along with other operational prerequisites. These rules remain the initial capacity consequences of wear and hazards. [logistics.rs](../crates/core/src/logistics.rs), [population.rs](../crates/core/src/population.rs), [management.rs](../crates/core/src/management.rs) |
| Current damaged appearance | Managed reports derive `Lot.visualCondition` only when condition is below 80%, quantized in 20-point steps. At 80–100% the ordinary appearance is used; 60–79% renders at visualCondition 60, 40–59% at 40, 20–39% at 20, and 0–19% at 0. The mesh pipeline desaturates and darkens vertex colors above ground level according to this value. The existing building geometry remains intact even at very low condition. [main.ts](../main.ts), [world.ts](../src/world.ts), [city.ts](../city.ts) |
| Efficient refresh | The lot presentation preserves its design, commissioned building identity, campus part/anchor, level and orientation. A change of wear band invalidates only the affected plot in the tile cache. Mesh generation, bounded uploads and disposal already use the normal tile pipeline. [main.ts](../main.ts), [tiles.ts](../src/tiles.ts) |
| Repair projects | `Family::Repair` selects sites below 100% condition that have no unfinished repair. The authoritative planner sorts by worst condition, then stable site ID; assessment cost is 50 municipal currency units per missing condition point and planned work duration is 3,600 ticks. Projects go through standard assessment, approval, funding and construction scheduling; completion restores condition to 100 while preserving building identity and levels. [management.rs](../crates/core/src/management.rs) |
| Repair advice | PEXI reports buildings below 80% and recommends the surveyed district with greatest accumulated missing condition. Its assessed repair batch covers affected buildings; the Rust planner chooses the worst eligible sites first. [advisor.ts](../src/advisor.ts), [overview.ts](../src/overview.ts), [PEXI Advisor Plan](PEXI_ADVISOR_PLAN.md) |
| Building Damage preference | Settings → Gameplay → Building Damage is enabled by default and remembered with `pexil-building-damage`. The worker applies it on reset or restore through `set_building_damage`. Disabling it restores all commissioned building conditions to 100 in active and offscreen cities, stops millennium-scale aging and direct condition deductions, and cancels eligible queued repair plans through the existing cancellation workflow. Repair controls are hidden and committed work continues normally. Re-enabling resumes deterioration. Flood closures and independent utility damage have their own state and require their existing recovery workflow. [game-settings.ts](../src/game-settings.ts), [game-menu.ts](../src/game-menu.ts), [population.worker.ts](../src/population.worker.ts), [lib.rs](../crates/core/src/lib.rs), [management.rs](../crates/core/src/management.rs) |

**Focused verification:** December 21, 2026, `node --test --test-name-pattern 'maintenance repairs buildings|building damage preference' bench/utilities.test.mjs` passed both tests against the existing staged Wasm. `node --test --test-name-pattern 'advisor batches damaged buildings' bench/advisor.test.mjs` passed. These tests cover repair improvement, worst-first selection, cancellation/released commitments on eligible unstarted repairs, disabled wear across time and restore, re-enabling damage, and PEXI district batching. No fresh Wasm build or rendered-frame comparison was run for this documentation review.

**Extension boundary:** the current system represents building deterioration by a scalar condition and a color-based appearance, and already has functional maintenance. Structural group failure, fractured geometry, physical rigid bodies, persistent rubble and partial structural reconstruction are new work. A low condition score alone must not be treated as proof that a building has physically collapsed: the existing commissioned site, its identity and footprint survive deterioration. Section 11 specifies how event-driven structural damage extends this baseline.

## 2. Gameplay loop and shared event system

### 2.1. Event lifecycle

```mermaid
flowchart TD
  A[Background conditions, calendar or scenario] --> B[Assess risks and opportunities]
  B --> C[Forecast or notification]
  C --> D[Preparation and choices]
  D --> E[Active event]
  E --> F[Effects on networks, residents and economy]
  F --> G[Containment, resolution and recovery]
  G --> H[Assess losses, benefits and lessons]
  H --> A
```

1. **Trigger:** periodic calendar, environmental/social conditions, risk thresholds, regional invitations or selected scenarios. Heavy rain is seasonal, a fair follows a calendar and outages arise from overload.
2. **Forecast:** expected timing, uncertainty, footprint, cause and preparedness. Sudden incidents can first be detected after they start.
3. **Prepare:** set objectives, select areas, assess options, reserve resources and approve spending through existing planning workflows.
4. **Develop:** risk builds toward a peak, declines and may spread. Revise responses within available time and resources.
5. **Resolve:** physical/social containment or completion objectives must be satisfied. Repair, rehousing and debt repayment can outlast the event.
6. **Review:** record causes, duration, severity, actual costs/benefits, recovery time, district effects and PEXI recommendations.

### 2.2. Calendar and risk model

- One campaign clock with existing simulation time (3,600 ticks/day), pause and 1×/2×/4×. Local calendars determine seasons and holidays and convert deadlines to campaign ticks.
- E0 uses the same 365-day year as the current city HUD. Configure seasons and week/month/year cycles per world in later phases. A 120-day accelerated seasonal prototype can expose all four seasons during playtesting if the shared calendar is adjusted consistently. Tune duration through playtests and save calendar state and cycle IDs.
- Evaluate probability at fixed intervals appropriate to each phenomenon, such as an hour/day. Define eligibility, trigger, risk and cooldown. Use independent seeds for event type, location and evaluation period so observer order and city switching do not change outcomes.
- With daily hazard rate `λ` and interval `Δt` measured in days, use `p = 1 - exp(-λ × Δt)`. Bound inputs, preserve units and test across seeds. Normalize exposure and mitigation factors to 0–1 and use reproducible calculations.
- Rank severity 1 (minor) to 5 (catastrophic) using actual footprint, essential service interruption and exposed population. Distinguish forecast and observed severity. Difficulty determines frequency, intensity, lead time, assistance and concurrent event limits.
- Optionally interrupt fast-forward at a critical tick. Routine weather, small festivals and trends appear in calendar/history/news. Group alerts sharing causes into event chains.

### 2.3. Applying effects

```text
damage = intensity × exposure × vulnerability × (1 - mitigation)
effective_capacity = commissioned_capacity × staffing × uptime × event_factor
net_change = actual_inflows - actual_outflows
```

Respect units and bounds (0–100 building condition; finite goods, people, money and capacity). Distinguish temporary capacity changes from accumulated physical damage. Combine overlapping effects within the owning domain using bounded rules and evaluate background effects once per period. Trigger downstream events from actual state changes with causal IDs to avoid unbounded feedback loops.

Apply event-related condition losses through the same Rust-owned `Site.condition` used by wear, production, repair and the current visual pipeline. Record the source, proposed loss, actual clamped loss and impact processing state in the event report. Millennium-scale aging is its own scheduled operation. An event-specific structural failure record may add actual component damage and resulting access/capacity changes, but must not independently subtract the same condition loss twice. Preserve the existing Building Damage preference semantics described in Section 1.2.

## 3. Phenomenon and event catalog

Each row has a stable tracking and testing ID. E1–E8 denote the first implementation phase for each playable loop. Types reuse the environment, lifecycle, ledger and response mechanics in Sections 4–6. Later phases deepen existing types after prerequisites are met.

### A. Weather, climate and ecology

| ID · Type | Trigger | Consequences and player decisions | Phase |
| --- | --- | --- | --- |
| A01 Clear weather | Season and climate region | More solar output and outdoor activity; manage loads | E2 |
| A02 Light rain | Humidity and season | Wet roads, minor speed reduction, water replenishment | E2 |
| A03 Prolonged heavy rainfall | Rainfront and season | Runoff to low terrain; pumps, warnings and rerouting | E2 |
| A04 Thunderstorm and lightning | Intense storm activity | Fire risk and local outages; lightning protection and backup power | E2 |
| A05 Fog | Humidity and suitable temperatures | Reduced visibility, port and traffic throughput; adjust schedules | E2 |
| A06 High winds | Weather front or coast | Variable wind output and crane/high-rise work restrictions; suspend unsafe work | E2 |
| A07 Heat wave | Prolonged sunshine and urban heat | Increased cooling load and health risks; trees, cooling shelters and reserves | E2 |
| A08 Cold spell | Cold season and air masses | Higher heating demand and reduced outdoor activity; reserve heat/power | E2 |
| A09 Snow and ice | Cold region and precipitation | Slippery roads, traffic and crop losses; maintain priority routes | E2 |
| A10 Drought | Low rainfall and high consumption | Depleted reserves, reduced output; conserve, recycle, import water | E2 |
| A11 Urban heat island | Density, surfaces and limited greenery | District heat, energy costs and exposure; parks and cool roofs | E2 |
| A12 Pollution and smog | Emissions, waste and weak winds | Lower health and appeal; adjust industry, transport and treatment | E2 |
| A13 Growing and harvest seasons | Calendar, soil and water | Food/raw output changes; storage and freight (requires farming) | E6 |
| A14 Ecological degradation | Extraction, pollution and limited green space | Lower ecology and water quality; habitat and protected areas | E8 |
| A15 Long-term climate change | Multi-year climate scenario | Changing extreme risks and baseline water levels; adaptation investment | E8 |

### B. Natural disasters and geological phenomena

| ID · Type | Trigger | Consequences and player decisions | Phase |
| --- | --- | --- | --- |
| B01 River flooding | Catchment, rainfall, level and elevation | Flooded sites/roads; levees, pumps, alternatives and repairs | E1 |
| B02 Urban flooding | Rain exceeds drainage capacity | Flooded low areas and reduced infrastructure capacity; drainage and permeable surfaces | E3 |
| B03 Storm tides and high tides | Coast and tidal cycle | Periodic flooding and port disruption; raised land, barriers and alternatives | E3 |
| B04 Tropical cyclone | Coastal climate and season | Wind, rain and surge; evacuation and closing vulnerable facilities | E3 |
| B05 Tornado | Severe storms and eligible locality | Narrow severe damage footprint; warning, shelter and household support | E3 |
| B06 Wildfire | Heat, dryness and vegetation | Fuel/wind-driven spread and smoke exposure; firebreaks and firefighting | E3 |
| B07 Earthquake | Eligible geological region | Damage to structures, bridges and pipes; reinforcement and recovery | E3 |
| B08 Aftershocks | Following B07, declining risk | Weakened structures remain vulnerable; safety zones and priority repair | E3 |
| B09 Tsunami | Eligible offshore seismic event | Flooded coast and damaged ports; evacuation to high ground within travel time | E3 |
| B10 Landslide | Slope, rain, earthquake or earthworks | Hillside sites/roads lose access; stabilization and alternative routes | E3 |
| B11 Subsidence and sinkholes | Weak geology, extraction or leaks | Foundation damage and closures; survey, reduce extraction and repair | E3 |
| B12 Volcanic eruption | Surveyed volcanic territory | Lava exclusion, ash and transport disruption; warning, evacuation and filtration | E8 |
| B13 Terrestrial dust storm | Drought, wind and suitable terrain | Reduced visibility, filtration and solar output; reserves and outdoor work limits | E3 |

### C. Infrastructure, safety and industrial incidents

| ID · Type | Trigger | Consequences and player decisions | Phase |
| --- | --- | --- | --- |
| C01 Building fire | Condition, environment and electrical stress | Damage and adjacent spread; dispatch firefighters, water, isolation and repair | E1 |
| C02 Local safety incident | Site risks, maintenance and access | Incident requiring response; dispatch and improve prevention | E1 |
| C03 Local blackout | Overload, damaged branch or insufficient generation | Pumps, services and production stop; rerouting, backup and repair | E1 |
| C04 Water outage or pipe burst | Branch damage, pressure or insufficient source | Service/construction interruption; isolate, priority supply, repair | E1 |
| C05 Waste overload | Insufficient collection or processing | Accumulated waste, pollution and poorer health; routes, shifts and capacity | E1 |
| C06 Traffic accident | Congestion, road condition and weather | Lost lane capacity and delays; rescue and reopen after clearance | E3 |
| C07 Train or metro breakdown | Wear, power or incident | Waiting passengers and rerouting; replacement, repair and transfers | E3 |
| C08 Bridge or structure collapse | Structural damage and poor maintenance | Lost connections; detours, inspection and reconstruction | E3 |
| C09 Chemical leak or oil spill | At-risk factory, warehouse or port | Contamination, water/production disruption; isolate, clean and treat | E3 |
| C10 Industrial fire or explosion | Maintenance, material and production conditions | Major disruption and rescue; reduce load, stop spread and inspect | E3 |
| C11 Food or water contamination | Contaminated source or storage | Treatment demand; recall, source treatment and inspection | E4 |
| C12 Control network failure | Insufficient redundancy or degradation | Restricted smart infrastructure; fallback mode and restoration | E8 |
| C13 Construction accident | Site, weather and equipment | Delay, treatment, inspection; improve safety and reassign crews | E3 |

### D. Demographics, health and social phenomena

| ID · Type | Trigger | Consequences and player decisions | Phase |
| --- | --- | --- | --- |
| D01 Migration wave | Jobs, suitable housing and quality of life | Housing/school demand; growth within capacity | E4 |
| D02 Outmigration and brain drain | Rent, jobs, services and earnings | Reduced labor and taxes; housing, training and diversified jobs | E4 |
| D03 Disaster displacement | Damaged homes or unsafe areas | Shelter/rehousing demand; reserve beds, transport and housing aid | E3 |
| D04 Population aging | Long-term age structure | Labor ratio and care demand change; training and healthcare | E4 |
| D05 Births and household growth | Household composition and childcare capacity | School, housing and services grow by age; plan capacity | E4 |
| D06 Homelessness and rent crisis | Unaffordable rent and no suitable housing | Shelter/aid pressure; affordable homes, assistance and employment | E4 |
| D07 Long-term unemployment | Lack of suitable jobs or business decline | Lower income and consumption; training, investment and funded benefits | E4 |
| D08 District inequality | Differences in access and income | Uneven satisfaction/trust; invest in measurable service gaps | E4 |
| D09 Local epidemic | Simulated pathogen, contacts and initial cases | Treatment and absence from work; healthcare, exposure reduction and aid | E4 |
| D10 Regional pandemic | D09 spreads via contacts and intercity travel | Labor, medical and supply shortages; coordinated support | E7 |
| D11 Seasonal or heat illness | Seasonal or environmental conditions | More cases and absences; prevention, cool places and water | E4 |
| D12 Mental health crisis | Persistent adverse conditions and stress | Reduced satisfaction/participation; counseling and community spaces | E4 |
| D13 Crime and property theft | Situational opportunity, safety and site conditions | Property loss and safety concerns; prevention and accessible response | E4 |
| D14 Community movement | Shared needs or goals | Volunteers and project proposals; support space, resources and dialogue | E5 |
| D15 Skilled labor shortage | Demand for scarce skills | Reduced business/hospital capacity; train and recruit | E4 |

### E. Culture, calendar events, tourism and sports

| ID · Type | Trigger | Consequences and player decisions | Phase |
| --- | --- | --- | --- |
| E01 Public holiday | Local calendar and culture | Different shifts and leisure trips; adapt transport/services | E5 |
| E02 Street festival | Eligible plaza/streets and calendar | Crowds, revenue, waste and noise; capacity, routes and budget | E5 |
| E03 Weekly market or night market | Venue and vendors | Goods, customers and revenue; set hours, transport and sanitation | E5 |
| E04 Trade fair | Venue, businesses and calendar | Marketing, orders and warehouse use; logistics and space | E5 |
| E05 Concert | Venue and simulated artists | Peak arrivals/departures and noise; capacity, tickets and added trips | E5 |
| E06 Sports tournament | Venue, schedule and capacity | Peak traffic, ticket sales and activity; transport and safety | E5 |
| E07 Parade | Valid route and assembly area | Temporary closures and moving crowds; diversion and access | E5 |
| E08 Art or science exhibition | Suitable museum/facility | Visitors, learning, reputation and revenue; fund and manage capacity | E5 |
| E09 Opening ceremony | Commissioned building or station | Concentrated visitors and orders; budget and services | E5 |
| E10 Volunteer and tree-planting day | Community goals and parks | Local amenity gains from actual labor/materials; allocate supplies | E5 |
| E11 Peak tourism season | Calendar, appeal and visitor capacity | Visitor/revenue increase, housing and traffic pressure; expand reception | E6 |
| E12 International conference or major sporting event | Progression, bid and infrastructure | Regional visitors, contracts, expense and reputation; plan and host | E7 |
| E13 Commemorative event | Calendar or past event | Community assembly; space and routes | E5 |
| E14 Postponed or canceled event | Weather, access, safety or inadequate resources | Contractual refunds, revised trips and sunk cost; postpone or relocate | E5 |

### F. Policy, governance and labor relations

| ID · Type | Trigger | Consequences and player decisions | Phase |
| --- | --- | --- | --- |
| F01 Resident petition | Persistent housing, service, pollution or local issues | Time-bound goals; dialogue, commitments and measurable results | E6 |
| F02 Peaceful protest | Trust, policy disagreement and unmet needs | Crowds and route changes; dialogue and safe access | E6 |
| F03 Sector strike | Conditions, wages and failed negotiation | Reduced shifts among participants; negotiate and support essential services | E6 |
| F04 Unrest and crowd safety incident | Persistent tension and specific incident | Safety assistance and disruptions; de-escalate, protect and respond | E6 |
| F05 Policy or tax change | Scheduled decision | Transactions, prices and behavior change; forecast and adjust | E6 |
| F06 Election or confidence review | Term cycle in supported modes | Feedback on objectives and measured outcomes; new term priorities | E8 |
| F07 Participatory budgeting | Trust and approved fund | Competing resident projects; allocate finite resources and publish progress | E6 |
| F08 Administrative reform or audit | Operating costs or fiscal risk | Identify overspending and improve procedure; controls and recovery | E8 |

### G. Economy, markets and supply chains

| ID · Type | Trigger | Consequences and player decisions | Phase |
| --- | --- | --- | --- |
| G01 Economic boom | Demand, productivity and trade | Higher jobs/taxes, land and utility demand; phase capacity expansion | E6 |
| G02 Recession | Sustained fall in orders, income and investment | Unemployment, reduced revenue; reserves, training and new markets | E6 |
| G03 Inflation and price shock | Supply/demand imbalance and import costs | Higher material, goods and living costs; reserves, supply and targeted aid | E6 |
| G04 Fuel or essential goods shortage | Source or delivery disruption | Output/service reductions tied to stocks; prioritize, import and reroute | E6 |
| G05 Property boom | Housing demand and scarce eligible land/housing | Higher rent/asset prices; supply, planning and pricing policy | E6 |
| G06 Property downturn | Falling demand or oversupply | Vacant sites and weaker cash flow; reuse and limit risky investment | E6 |
| G07 Business failure or bankruptcy | Persistent losses and exhausted funds | Lost jobs/output at actual firms; reuse sites and retrain | E6 |
| G08 Fiscal or credit crisis | Debt obligations exceed municipal capacity | Higher loan costs, unfunded projects; reprioritize, conditional borrowing and revenue recovery | E6 |
| G09 Technology breakthrough | Completed research and skilled workers | Unlock productive upgrades; finance real implementation | E6 |
| G10 Investment opportunity or major contract | Reputation, resources and market access | Conditional orders and jobs; assess delivery and capital | E6 |
| G11 Insurance and reinsurance losses | Insured asset and valid incident | Payouts from finite fund/contract, risk-based premiums | E8 |
| G12 Regional gateway congestion | Insufficient port, road or regional capacity | Delays and costs; alternatives, buffers and shared loads | E7 |
| G13 Trade dispute or embargo | Regional relations/contracts or scenario | Restricted partners and supplies; diverse markets and negotiations | E7 |

### H. Space, planetary and multispecies events

| ID · Type | Trigger | Consequences and player decisions | Phase |
| --- | --- | --- | --- |
| H01 Martian dust storm | Season and landing region | Reduced solar output, filtration and transport; batteries, shelter and life support | E7 |
| H02 Thermal extremes and long nights | Local cycle and environment | Thermal/battery demand, reduced output; reserves and protection | E7 |
| H03 Gas leak and depressurization | Damaged compartment or unsafe sealed routes | Unavailable housing, shelter demand; isolate, repair and rescue | E7 |
| H04 Solar storm | Simulated space weather | Communication, power and outdoor interruption; reschedule, shelter and redundancy | E7 |
| H05 Meteorite and micrometeorite impact | World-specific risk | Local damage, potential gas leakage; shielding, warning if detectable and repair | E7 |
| H06 Launch and orbital transfer windows | Celestial calendar and spaceport capacity | Time-bounded delivery; book missions and stockpile before gaps | E7 |
| H07 Space resupply failure | Mission, launch pad or vehicle incident | Delayed/lost cargo in actual state; reroute, compensate and send aid | E7 |
| H08 Life-support shortage | Demand exceeds stocks and recycling | Health and immigration constraints; prioritize, resupply and recycle | E7 |
| H09 Tide Garden marine event | Local tides, waves and storms | Floating settlements, ports and habitat disrupted; anchor, shelter and transport | E7 |
| H10 Stone Ring geological event | Terrain and rocky regions | Damaged routes and mining; inspection, reinforcement and alternatives | E7 |
| H11 Native ecological event | Habitat, environment and extraction | Species-specific productivity/suitability changes; restore habitat and limit extraction | E8 |
| H12 Multispecies cultural exchange | Communities, licenses and venues | Knowledge, visitors and relations; accommodate actual species needs | E7 |
| H13 Native community negotiation | Licenses, extraction and environment | Settlement/extraction rights, fees and trust; conditional agreements and commitments | E7 |
| H14 Colony crisis | Lost connections, shortages or low trust | Emergency assistance, finance and autonomy according to progression | E7 |
| H15 Unsurveyed signal or exploration opportunity | Unknown location and surveying capacity | Unlock mission, location and research through funded surveys | E8 |

## 4. Detailed simulation mechanics

| Domain | Proposed data and algorithms | Measurable results |
| --- | --- | --- |
| Climate/weather | Regional temperature, precipitation, wind and humidity, season, elevation and subregion; coarse fields on a schedule and render interpolation | Rainfall, hot/cold hours, generation/load and traffic effects |
| Hydrology | Catchment storage from rain × area, flows, absorption and pumps with volume conservation. Existing floodplain/elevation first, then reservoirs, channels, tides and drainage | Water level/volume/duration, affected people, roads and sites |
| Damage/propagation | Coarse intensity fields influenced by wind, fuel, terrain or real connections. Bound cell work and resolve actual parcel/road IDs | Condition, new incidents, lost capacity and reopening times |
| Public health | Susceptible, infectious and recovered cohorts by district and age. Cases from contacts, trips and actual care. Update personal health/demographics on existing schedule | Cases, treatment demand, visits, lost workdays and overload days |
| Society/demographics | Household/district satisfaction, housing, jobs, health and trust. Trust responds slowly to outcomes and commitments; gaps accumulate pressure. Migration has origin, destination and eligibility | Moves, arrivals/departures, shelter use, gaps, trust and causes |
| Labor/governance | Petition, negotiation and commitment state; sector/job conditions; participation consumes resident time | Lost hours, fulfilled commitments, needs and affected-group satisfaction |
| Public events | Venue capacity, tickets, schedule, accessibility, staff, expense, suppliers and trips. Participants travel from valid locations; visitors limited by transport and lodging | Ticket sales/refunds, attendance, revenue, waste, queues and dispersal |
| Economy | Prices and output respond to demand, supply and stock. Keep orders, costs, transactions and debt in real ledger; bound prices and speed of change | Price index, active firms, jobs, debt, shortages and income/expense |
| Colonies | Environment/species, stocks/recycling, sealed compartments and compatible routes when supported. Exposure follows habitat/protection | Reserve days, compatible homes, supplies, downtime and recovery |

Epidemiology, social behavior and climate are simplified game models. Crime risk derives from situational conditions and prevention, not an intrinsic association with income or species. Apply support, capacity and safety rules consistently across populations. Displaced or stranded residents remain in the census. Should a later phase introduce mortality, record its cause and reconcile population explicitly.

## 5. Prevention, response and recovery

### 5.1. Player tools

| Intervention | Examples | Requirements |
| --- | --- | --- |
| Long-term mitigation | Levees, drainage, parks, reinforcement, emergency facilities, hospitals, affordable housing and backup resources | Approved, staffed, supplied, maintained and commissioned projects |
| Preparation | Warnings, reserve shifts, funding, stockpiles, bookings and venue inspections | Actual vehicles, services, money, inventory and preparation time |
| Emergency | Close routes, transfer load, dispatch engines, evacuate, restrict activity, provide care/assistance | Valid rerouting, shelter and essential service capacity, authorized spending |
| Recovery | Repair roads/pipes/homes, rehouse, clear backlog, compensate and reopen | Damage-based work orders consuming material, funds, access and crews |
| Opportunities/community | Schedule fairs, negotiate, fund community projects and business support | Calendar, venue, staff, participants, supplies and contracts |

Evacuation states: warned → preparing → traveling → sheltered → returning/rehoused. Shelters have beds, power, water, access and operating hours. Reserve places before departure, release on leaving/reassignment and identify residents without safe routes for rescue. Closures preserve active trips under lane-draining rules, except confirmed physical damage requiring a stop at a modeled safe location.

All assistance, reserve spending, tickets, subsidies, loans and compensation use valid funds. Relief cargo records sender, source, transit, recipient and status. External monetary aid comes from a finite fund or explicitly recorded ledger source. Emergency orders prioritize freight and crews with opportunity costs. PEXI explains resource competition and priorities during concurrent events.

### 5.2. Cascading scenarios for verification

1. **Neon Bay flood:** heavy rain → flooded sites and roads → utility outage → shelter intake → diverted freight → actual recovery. Compare the same seed with commissioned levees and pumping capacity.
2. **Central festival:** offer 1,000 places in a suitably sized city → assess venue, transport and funds → real paid tickets/arrivals → congestion, sales, noise and waste → dispersal and cleanup. Compare added bus trips. Postpone or cancel when a storm arrives and honor refunds.
3. **Housing unrest:** persistent rent increases → households cannot pay → petitions → build affordable housing, provide temporary aid or negotiate → pressure changes according to actual households and outcomes. Any crowd uses normal trip/safety procedures.
4. **Regional shock:** port capacity loss → cargo waits at source/in transit → inventories run out → output, wages and taxes fall → alternative routes and deliveries restore supply.
5. **Martian dust storm:** reduced generation forecast → charge batteries and stock life support → prioritize housing/recycling in storm → compare prepared/unprepared colonies → finite aid → restore normal operation.

## 6. Interface, campaign and visual design

### 6.1. Event Center

The [World Event Panels and Alert Tray design](WORLD_EVENT_PANELS_DESIGN.md) defines the complete per-instance notification and response interface, E0–E8 delivery phases, all 106 catalog assignments, and illustrated panel concepts.

- **Overview:** active events, risks and opportunities sorted by intervention deadline/impact. Focus the affected area, including background cities and planetary locations.
- **Calendar:** day/season view, scheduled events, weather forecast, recovery deadlines, shipments and relative times. Convey uncertainty through ranges/probability.
- **Event detail:** cause, time, place, confidence, severity, actual affected residents, structures and links, response capability, funds and assessable options. Label predictions and observed outcomes distinctly.
- **Risk and resilience layers:** flood, weather, heat, environment, evacuation/shelter, health, social pressure, crowds, infrastructure routes and colony reserves.
- **History:** before/during/after metrics, decision log, costs/benefits, recovery duration and connected incidents. Group by event ID with type, city and severity filters.
- **Alert panel:** show affected city, severity, cause, countdown/intervention time, PEXI action and map focus. Keep the Event Center bell for overview and history, with one icon per unresolved event type below the bell. Clicking an icon opens an anchored panel with separate response cards for all incidents of that type. Consolidate routine building wear into the existing below-80% district repair recommendation; separately identify actual fire, structural failure, blocked access and their pending repair or recovery orders. Configured critical alerts pause fast-forward once at the appropriate tick.

PEXI uses authoritative reports to recommend feasible actions and open the relevant layer, inspector or actual planning assessment. Existing Auto Play follows the approved emergency policies and spending limits. Major costs, long-term consequences and policy changes require appropriate approval. Preserve selection, camera and alert state on city switching.

### 6.2. Game modes and configuration

- **Managed Planning/Campaign:** shared event rules, costs and actual triggers using the campaign clock. Background cities process events and resources on schedule.
- **Sandbox:** toggle, seed, time, intensity and select eligible areas for scenarios; respect reset/undo workflows. Scenario testing is separate from campaign progress. Disable visuals independently.
- **Challenges:** coastal storm, major tournament, housing crisis, polluted industry and colony rescue. Define seed, starting conditions, goal, deadline and finite resources; support multiple viable strategies.
- **Settings:** Relaxed/Standard/Challenging, event groups at profile creation, alerts and critical pause, visual quality and reduced motion/flashing. Preserve the existing Building Damage toggle as the per-simulation control for condition deterioration and structural building damage. Weather, social and network events have independent eligibility and lifecycle settings. Active events resolve normally if event-family settings change during play. A Building Damage preference change follows its immediate restore/cancellation semantics in Sections 1.2 and 11.5.

#### Profile rules and event-group activation

The profile creation form stores Relaxed, Standard, Challenging or Custom with independent frequency, severity, funding support, wear, building damage, PEXI visibility, critical pause and initial speed. Profiles also store the following stable event-group switches, including groups whose simulation has yet to be implemented. A supplied rule must be applied when a new world is initialized, an existing snapshot is restored or a full-state backup is imported. The saved selections follow that campaign across cities. A planned switch does not create an event until its owning phase supplies an authoritative eligibility rule, lifecycle, response and verification.

| Profile group | Current integration | Implementation work still required |
| --- | --- | --- |
| `weather` | Seasonal fronts, forecasts, local traffic, utility demand and exposure; smog, heat-island risk and persistent pollution observations | Spatial climate and hydrology, E6 farming cycles and E8 ecology |
| `disasters` | Gates flood, seeded earthquake/landslide events and structural-risk alerts on eligible terrain; difficulty scales condition loss | Full E3 disaster propagation, physical collapse, shelters and other geological hazards; E8 volcanic events |
| `incidents` | Gates new fire, safety and transit-disruption notifications; ongoing incidents continue to resolve | E3 transport, industrial, construction and structural incidents, plus event-specific network effects. Utility shortages continue to arise from real network capacity and load. |
| `health` | Healthcare and housing capacity alerts | Demographics, migration shocks, illness and epidemics; E7 regional spread |
| `culture` | Commissioned festival, concert and sports venue sessions with forecast and active alerts | E5 remaining holidays, markets and other attendance events; E6 tourism, E7 regional events |
| `governance` | Service-access concern alerts | E6 petitions, protests and strikes; E8 elections and other long-term governance |
| `economy` | Budget forecast pressure and blocked freight alerts | E6 market and business cycles; E7 trade disruptions; E8 long-term balance |
| `planetary` | World-specific weather and actual colony supply gap, blocked freight alerts | Remaining E7 habitat, orbital, interstellar and cross-city alerts; safeguards and resilience in E8 |

Standard uses normal milestone grants, eligible daily incident risk, and ordinary incident damage. Founding funds default to two billion credits on Standard, four billion on Relaxed, and one billion on Challenging. Low, normal, and high wear affect up to one, two, or three buildings at each 1,000-year calendar boundary, respectively. Low incident frequency evaluates every third day; high frequency admits eligible sites at a higher condition threshold. Automatic river-flood forecasts use the independent frequency setting with the natural-disaster group enabled. Severity scales existing direct condition damage by 0.5, 1 or 1.5, and milestone grants use the same multipliers subject to the existing conserved grant fund. Future event phases must consume the relevant saved switches and use frequency, severity, lead time, capped concurrent events and assistance consistently. The critical-pause profile switch routes into the worker's event-alert revision check for critical floods and incidents in the active city. Extend precise alerts to future families and background cities as those systems are implemented. Test disabled families, independent profile restoration, configuration in backups, active-event recovery, deterministic seed sweeps and the defaults in every event phase.

### 6.3. Visuals and sound

| Group | Map presentation |
| --- | --- |
| Weather | Clouds, rain/snow, fog and wind; wet surfaces, lighting and visibility reflect confirmed conditions |
| Disasters | Flood surfaces, voxel fire/smoke, ash, damaged buildings, rescue and road closures; readable map overlays |
| Culture | Lit plazas and signage, pedestrians, queues, temporary decorations and actual added transit trips |
| Society | Community gathering spaces, markets, notices and capacity controls using confirmed activity reports |
| Space | Sky, dust, shielding, lower power, sealed areas and colony alerts corresponding to local conditions |

Preserve isometric voxel art, current themes and matching terrain/streets. Use instances, shader, LOD and camera/quality-based particle limits. Provide static colors, icons and labels when motion is disabled. Avoid color-only communication. Optional audio signals important changes without modifying the simulation. Section 11 specifies fire, explosions, destruction, physical collapse and rescue effects.

## 7. Technical architecture and data

### 7.1. Module ownership

| Component | Proposed owner |
| --- | --- |
| Calendar, registry and lifecycle | New Rust `events.rs` module owns trigger evaluation, IDs, lifecycle and reporting. City/Campaign coordinate scope |
| Weather/hazard fields and terrain | `terrain.rs`, adding climate/hazard modules when warranted. Coarse cells and existing site/road IDs |
| Trips, residents, evacuation, shelter and epidemiology | `population.rs`, `services.rs` and relevant routing/service modules |
| Utilities, waste, freight and economy | `utilities.rs`, `logistics.rs`, `management.rs`, `strategy.rs` and existing capacity/stock/ledger/project owners |
| Interregional and space events | `campaign.rs`, shared schedule, resources and missions |
| ABI and worker | `lib.rs`, `src/engine.ts`, `src/residents.ts`, `src/population.ts`, `src/population.worker.ts` with synchronized contracts |
| Presentation | Compact TypeScript Event Center, layers, calendar and effects; keep `main.ts` as composition, reuse panels, planning, themes and PEXI |

Reuse City::flood and Fire/Safety workflows in E1. Domains own effects and validation while the lifecycle reads results. Use typed definitions, validated settings and bounded rules. Rendering consumes worker reports. The same graph and utility model support travel, closures, supply and restoration. Track each independent closure reason by ID and remove it only when that reason resolves.

### 7.2. Proposed data contracts

| Type | Fields and invariants |
| --- | --- |
| EventDefinition | Stable type ID, family, phase, trigger, geography/progression, valid duration/intensity, cooldown, costs and policies |
| EventInstance | Save/campaign ID, type, city/region/world scope, parent cause, seed, lifecycle phase, forecast, start/peak/end ticks, footprint and intensity. Valid IDs/state and stable ordering |
| EventImpact | Real target ID (site, resident/cohort, road, utility, facility, cargo), type, value/unit, processed value and tick/revision. Bounded one-time application |
| EventResponse | Event ID, command, target, assessment revision, reserved/actual cost and resources, action/project/trip ID, outcome/rejection reason |
| LocalRiskState | Coarse fields, local calendar, next evaluation, risks, mitigation capacity and actual social measures |
| EventReport | Tick, ID, state, severity, observed impacts, distribution, responses, forecast annotations and compact on-demand spatial layers |

Proposed commands include `event_state`, `event_assess_response`, `event_approve_response`, `event_schedule`, `event_cancel` and `event_sandbox_trigger`. Reads/assessments are side-effect-free. Mutation validates ID, scope, mode, tick/revision, funds, target and capacity in the worker. Commit atomically and deduplicate retries by request ID. ACK ID/revision before UI state changes, reject stale proposals with a reason, reassess, and validate Sandbox triggers per type.

Reuse the current `repair` directive and existing site/project IDs. Extend authoritative site data only when a new event genuinely requires persistent structural failure information, such as failed component masks, rubble and retained structure ID. `Site.condition` remains the aggregate health measure, while geometry wear and damage-stage views are derived presentation. Migrate existing sites with no structural failure mask and their saved condition intact, including sites already at 0%.

### 7.3. Save, clock and continuity

- Preserve JSON layout v1 and full-state v2. Inspect `snapshot_load`, supported legacy schemas and actual size limits in `lib.rs` before schema changes. Explicitly version incompatible Rust schemas. Migrate defaults and reconstruct legacy active floods/incidents without duplicate damage.
- Save active/scheduled events, risks, calendar/cooldown, seed streams, processed effects, responses, cause IDs, evacuation, escrow, projects and cargo. Bound summarized history by count/time. Restore mid-storm, evacuation, festival and recovery states exactly.
- Use one authoritative clock and deterministic order for switching, offscreen progress and 4×. Process deadlines once, retain work progress across interruptions. Paused simulation does not accumulate wall-clock time.
- Validate snapshots completely before replacing live state. Bound events, footprints, history, requests, strings and arrays and validate targets, ticks, seeds and resources. Test malformed saves, duplicate IDs, stale proposals, resource failures and truncated snapshots.

### 7.4. Performance

Preserve 10 Hz simulation worker scheduling and separate render interpolation. Process due events and coarse environmental/social fields by schedule. Some effects update daily, weather more frequently and incidents/closures on change. Rebuild only changed networks/meshes and request diagnostics on demand. Bound accelerated work and avoid 100k-person per-tick scans for weather. Test 12×12 and 32×32 each phase, 64×64 and 128×128 for scale and 100,000 residents × 3,600 ticks for simulation/routing. Compact camera-local snapshots. Exercise offscreen cities, overlapping events, pause/2×/4×, memory and save time.

Project targets: approximately 60 FPS on baseline machine, p95 tick below 10 ms and provisional 15% comparable hybrid tick-regression budget. Benchmark fresh release Wasm with same seed/map/workload/browser/GPU on an idle machine. Report p50/p95 tick/frame time, scheduling, network size, RAM, snapshots and processing volume. Establish limits by measurement; start by testing four major and 16 minor events per city and 180 days of history.


## 8. Implementation roadmap

E0–E8 are distinct from M city and U urban layout milestones. Each phase delivers a playable vertical slice through Rust, UI, saves and verification. Expand the catalog after the preceding loop passes acceptance. Implement types in dependency order within phases.

| Phase | Scope and order | Dependencies | Acceptance criteria |
| --- | --- | --- | --- |
| E0 · Foundation | Event definitions/instances, lifecycle, calendar, seeds/IDs, validation, reports, minimal Event Center, migration and test triggers. Baseline and existing flood/incident fixtures | M0–M8 | Same seed/commands produce same calendar and state. Pause/4×, mid-lifecycle save/load, duplicate triggers and invalid inputs pass. Preserve people, trips and funds |
| E1 · Incidents and recovery | B01, C01–C05. Integrate flood, incidents and shortages into lifecycle. Cause, footprint, response, repair, alerts, PEXI and basic fire VFX. Complete Neon Bay loop | E0, M4–M7 | Alert, inspect and approve actual recovery. Restore access, utilities, sites and households with real costs. A route with two closures remains closed until both resolve |
| E2 · Weather and seasons | A01–A12. Calendar, spatial fields, forecasts, effects on traffic, utilities and health, protective decisions and weather LOD | E0–E1 | Complete year with measurable rain/heat/drought effects. Pause, zoom and disabled VFX preserve outcomes |
| E3 · Diverse disasters | B02–B11, B13, C06–C10, C13, D03. Hydrology, geological and fuel risk, damage/spread, separate closures, shelters, evacuation, crews, mitigation and physical destruction | E1–E2, U5 | Reinforced buildings suffer less under comparable intensity. Shelter reservations conserve population; physical route damage handled correctly. Invalid geography rejects triggers. All types have impact/recovery scenarios |
| E4 · Residents and health | C11, D01–D02, D04–D09, D11–D13, D15. Cohort epidemiology, demographics, housing aid, healthcare/community capacity and trust causes | E1, M5–M6; E3 for displacement | Disease changes with contacts/care capacity; reconcile cases and residents. Housing/services improve measured access. Relocation/job loss preserves census |
| E5 · Community life and calendar | D14, E01–E10, E13–E14. Venues, reservations, resident schedules, ticketing, expense, freight, transport, cancellations, crowds, fireworks, history | E0, M3–M5, E2 | Actual festival/market/sports arrivals and departures, tickets, revenue/refunds, waste and traffic. Reject overlapping attendee reservations and enforce shared capacity |
| E6 · Economy and governance | A13, E11, F01–F05, F07, G01–G10. Long-term supply/demand, prices, firms, unemployment, investment, petitions, negotiation and participatory funds. Required food/tourism markets | E4–E5, M2–M6 | Cycles affect jobs, taxes, goods and prices through balanced transactions. Petitions reflect measurable gaps, with multiple policy choices and later outcomes |
| E7 · Regional and Planetary Events | D10, E12, G12–G13, H01–H10, H12–H14. Trade, aid, species needs, regional journeys, planetary weather and life support. Implement compartment/shielding foundations before H03/H05 | E2–E6, M8, [Planetary 4X](PLANETARY_4X.md) | Background city events progress on time. Conserve cargo, funds, people and life support across switching and aid. Compare worlds and restore mid-mission/hazard saves |
| E8 · Long-term depth and balance | A14–A15, B12, C12, F06, F08, G11, H11, H15. Ecology, multi-year climate, insurance, terms, exploration, habitat, difficulty, scenarios, Sandbox options, accessibility and soak tests | E0–E7 and appropriate assets/fund/diplomacy models | Multi-year campaigns contain calm periods, opportunities and crises. Effective mitigation across seeds and bounded cascades. City switching, save/load and scale remain within targets |

### Concept panel implementation and initial extensions

The [panel implementation record](WORLD_EVENT_PANELS_DESIGN.md#8-implementation-progress) documents the initial playable features, event sources and open acceptance work for each phase. Forecasts, environmental conditions, geological damage, commissioned venue sessions and confirmed service/economic pressures now have dedicated event records and response cards. The current event kinds extend the existing snapshot enum and reuse the existing per-city event sidecar. Planetary weather identity is restored from the campaign colony's world. Actual model expansion and additional catalog types remain tracked by the roadmap.

### E0–E1 · Initial implementation backlog

- [ ] Capture comparable isolated 32×32 and 128×128/100k performance baselines. Existing binary fixtures and the active-flood migration/replay tests cover compatibility. A fresh comparable pre-change baseline was not available in the concurrently edited workspace.
- [x] Define stable event IDs, lifecycle and deterministic seeded evaluation, forecast scheduling, cancellation, automatic flood opportunities and input validation. The existing direct flood command remains available for scenario testing.
- [x] Connect Fire/Safety, river flooding, power/water shortfalls and waste backlogs to the common report, retaining existing target and responder trip identities, condition damage, construction/repair and entry points.
- [x] Preserve condition, wear appearance, funding, repair assessment/cancellation and the Building Damage preference. Integrate fire/recovery advice with PEXI and cover disabled-building-damage flooding and outage recovery.
- [x] Connect Event Center to the report, attention badge, forecasts/history, location focus, automatic critical pause and current recovery assessment. Derive basic fire, smoke and suppression visuals from incident state.
- [x] Track a manual utility closure independently of flood damage and preserve street direction/closure rules through the existing graph. Verify that a deliberately closed damaged utility branch stays closed after funded flood recovery, until restored by the user.
- [x] Store per-city event records, forecast deadlines, causal closure state and settings in Rust snapshot schema 21, retaining schema 16–20 load support. Test migration of active v20 flood and exact forecast/mid-recovery replay without applying damage twice.
- [x] Run a seeded automatic flood forecast sweep and real browser recovery and critical-fire scenarios. Newly founded surveyed profile cities enable automatic floods if their natural-disaster group is on; scenarios and existing profiles can toggle them individually. Advanced preventive infrastructure and comparative mitigation depth remain E2/E3 work.

See the verified implementation record in [City Simulation Progress](CITY_SIMULATION_PROGRESS.md#world-events-e0e1--lifecycle-alerts-and-existing-hazards). E0/E1 use the existing assessed `repair`, `recovery`, utility and service commands, rather than requiring a duplicate event-specific spending interface for the same actions. The current event report tracks recent source incidents (64) and a bounded 64-record terminal history for other events. Campaign background cities retain their per-city scheduled and active state; critical automatic pause presently applies to the active city. The implementation record also covers weather presentation and the industrial explosion vertical slice. Evacuation, structural support graphs and additional event families remain in their assigned later phases.

## 9. Verification and completion criteria

Record new results in [City Simulation Progress](CITY_SIMULATION_PROGRESS.md) or a dedicated event progress record once milestone count warrants it. An event type is complete when it has eligible conditions, lifecycle, actual impact, meaningful decisions, observable UI, save/load and positive/negative verification. Compare actual frames at matched seed, camera and zoom for visual changes. Track implementation state and test mapping per catalog ID.

| Category | Minimum scenarios |
| --- | --- |
| Rust native | Probability/cooldown, seed replay, geography, thresholds, transitions, overlapping closure reasons, water/resource conservation, bounds and footprint limits |
| Wasm integration | Existing ABI via bench/*.test.mjs: trigger, assess/approve, stale request, insufficient funds, inaccessible routes, capacity, duplicate IDs, cancel, save replay, legacy fixtures and observer-order independence |
| Browser | Local 5194 calendar, Event Center, PEXI, layers, planner, confirm, alerts, onboarding/settings, speed, profile reload, mobile layout, browser errors and matched screenshots |
| System effects | Road/utility closure and restoration, evacuation, emergency trips, cargo, residents/jobs, ledger, queue. Check conservation and changes between assessment/approval |
| Stress and saves | Same fresh comparable seeds/workloads; 12/32/64/128 grids, 100k × 3,600 ticks, concurrent offscreen cities and events, long history, memory, snapshot size, p50/p95 and FPS at pause/1×/2×/4× |
| Balance | Geographic/difficulty seed sweeps, calm days, frequency/severity, intervention time, impact distribution, opportunities, mitigation and recovery costs and replayability |

For Rust/runtime phases run `cargo test`, `cargo clippy --all-targets -- -D warnings`, `npm run unit`, `npm run lint`, `npm run build` and applicable browser scenarios from README on port 5194, plus comparable benchmarks for performance-sensitive changes. Extend existing tests where appropriate and add specific tests for uncovered features/regressions. Update Graphify after changes.

## 10. Related project plans

- [City Simulation Implementation Plan](CITY_SIMULATION_IMPLEMENTATION_PLAN.md) — city management M0–M8.
- [SimCity 4 Gameplay Reference](SIMCITY4_GAMEPLAY_REFERENCE.md) — environmental, quality of life, emergency response, utilities, economy and disasters.
- [Neon Bay Plan](NEON_BAY_PLAN.md) — layout and river/coastal risks.
- [City Master Plan](CITY_MASTER_PLAN.md) — buildings, public venues, evacuation, culture and major events.
- [Urban Layout and Expansion Implementation Plan](URBAN_LAYOUT_AND_EXPANSION_IMPLEMENTATION_PLAN.md) — graph, footprint, traffic and terrain-aware development.
- [PEXI Advisor Plan](PEXI_ADVISOR_PLAN.md) — contextual advice, assessments and approvals.
- [Planetary 4X](PLANETARY_4X.md) — planetary environments, multispecies housing, trade and expansion.

## 11. Physical destruction, fires, explosions and rescue VFX

Extend Section 6.3 with local, physically simulated destruction readable at city scale and convincing when zoomed in. Show fire escalation, material failure, explosions, falling floors and walls, dust, physical debris, rubble removal and reconstruction in the isometric voxel style. Destruction is part of the event lifecycle and city simulation.

### 11.1. Effect catalog

| VFX ID | Event or situation | Isometric physical/visual effects | Associated simulation state | Phase |
| --- | --- | --- | --- | --- |
| V01 | House or shop fire (C01) | Small ignition, yellow/orange/red voxel flame at windows and roofs, sparks, ash and directional dark smoke; local night light | Ignition, intensity, condition and habitability | E1 |
| V02 | Large or spreading fire (C01, C10) | Multiple actual burning footprints, dense rolling smoke, embers, charred and weakened components | Per-building intensity, new ignitions and spread direction | E3 |
| V03 | Electrical fault or transformer explosion (A04, C03) | Blue/white arc, short flash, small flying pieces, sparks, smoke; actual branch lighting failure | Device/branch outage and confirmed fire risk | E3 |
| V04 | Industrial pipe/equipment explosion (C10) | Flash, expanding voxel fireball, ground-plane pressure ring, rolling smoke, physically propelled fragments | Position, intensity, footprint, damage and downstream incidents | E3 |
| V05 | Tank or warehouse explosion (C10) | Fire column above roof, dark rolling smoke, pressure ring, radiating debris; each successive explosion has a distinct pulse ID | Multi-target damage, closures, capacity interruption and inventory losses | E3 |
| V06 | Wildfire (B06) | Low flames across vegetation, wind-driven front, charred trees/terrain and district smoke | Fuel-driven spread, smoke footprint and containment | E3 |
| V07 | Vehicle accident (C06, C07) | Sparks/smoke when appropriate, damaged vehicle, physical debris, lane markings and emergency lights | Actual vehicle ID, lane capacity and responder routes | E3 |
| V08 | Building/bridge/construction collapse (B07, C08, C13) | Falling floor sections, rotating walls and beams, broken supports, gravity-driven debris, contact dust, persistent rubble and barricades | Confirmed component, site or bridge damage, obstruction and lost capacity | E3 |
| V09 | Lightning and storm (A04) | Branching strike at measured location, brief reflective light; V03/V01 if a real incident follows | Strike position, weather and related incident tick | E2 |
| V10 | Earthquake and aftershocks (B07, B08) | Local shake, facade cracking, physical falling cladding, glass/masonry fragments, collapse when damage warrants | Spatial severity, site condition and network damage | E3 |
| V11 | Landslide or sinkhole (B10, B11) | Rocks/earth chunks slide and roll on terrain, dust, cracks and falling structures | Footprint, closure reasons and affected sites | E3 |
| V12 | Volcano (B12) | Rising ash, hot material discharge, simulated lava, rock impacts and terrain color changes | Intensity, lava/ash footprint, danger zone and closures | E8 |
| V13 | Chemical leak or oil spill (C09) | Identifiable vapor/spill, hazard barriers and cleanup teams; ignition only on a confirmed fire event | Exposure, contamination, access and cleanup | E3 |
| V14 | Festival fireworks (E02, E05, E06) | Scheduled illuminated rockets, colorful bursts, reflections and optional audio | Approved time, venue and budget | E5 |
| V15 | Meteorite/micrometeorite impact (H05) | Visible approach where appropriate, impact flash, physical ejecta and surface impact marks; smoke depends on environment | Actual impact footprint, damage to compartments, equipment and roads | E7 |
| V16 | Leak/depressurization (H03) | Vapor or escaping dust as appropriate, status lights and actual sealed-door closure | Affected compartment, life support and safe routes | E7 |
| V17 | Colony or space resupply explosion (H03, H07) | Flash, physical chunks, escaping gas and combustion according to atmosphere/oxygen; hot ejecta in vacuum | Damaged equipment, cargo losses, mission and crew state | E7 |
| V18 | Suppression, clearance and restoration (C01, C10, B06) | Vehicle lights, directed water jets, steam, declining smoke, cleanup equipment, scaffolding and construction | Arrived responders, allocated water, controlled fire and actual crew/material consumption | E1 basic; E3 advanced rubble and rescue |

### 11.2. Fire and explosion sequence

| Stage | Visuals, physics and audio | Synchronization |
| --- | --- | --- |
| Risk/detection | Local alert, faint smoke and equipment warnings | EventInstance detection/risk. Sudden explosion can begin at impact |
| Initial fire | Small flame, heated material, smoke and local fire audio | Confirmed fire with intensity > 0 |
| Explosion pulse | Single 80–150 ms flash, fireball 0.3–0.8 s, pressure ring 0.5–1.5 s and short low-frequency sound. Apply local impulse to confirmed detached chunks | Unique event/pulse ID and tick. Prototype presentation durations scale with time controls and never restart on re-entry |
| Physical debris/dust | Chunks tumble under gravity, bounce, collide and settle. Sparks, rolling smoke and local dust persist roughly 2–8 s near camera | Confirmed failed components and geometry identify chunks. Cosmetic particles carry no gameplay collision |
| Fire spread | Emitters at actual burning sites, hot smoke shaped by wind. Aggregate distant plume and danger footprint | New ignition, intensity and affected targets derive from Rust |
| Rescue/containment | Actual vehicles arrive; lights, water jets and steam; flames diminish. People travel to shelters when instructed | Responders at destination, allocated water, capacity and confirmed suppression |
| Persistent damage | Charred facades, damaged windows, missing roof/equipment, broken structure, rubble and barriers; residual smoke while fire persists | Condition, damage stages, failed components, real closures and save state |
| Reconstruction | Physical rubble clearance, scaffolding and restored structure | Funded repair, delivered material, crew and confirmed progress |

Durations are prototype presentation parameters to tune with matched actual frames at near, middle and far zoom. Severity 1–2 has local effects, 3–4 larger debris/smoke, and 5 multiple confirmed clusters across a district. Damage intensity/progression follows simulation ticks.

### 11.3. Structural failure and rigid-body destruction

Implemented initial slice: industrial blasts remove actual voxel groups from affected plots using incident-specific condition thresholds, preserve the surviving geometry, and send bounded fragments to a Rapier worker for local collision, tumbling and persistent settled rubble. The authoritative event and site condition determine reconstruction of these visuals across saves. The staged support graph, detached whole floors and gameplay obstruction consequences below remain proposed extensions.

The proposed architecture combines deterministic structural failure in the city simulation and real rigid-body dynamics in a dedicated local physics system. It delivers falling, rotating, shattering and settling chunks while preserving authoritative city state, reproducibility, routing and performance.

- **Structural representation.** Derive reusable low-detail fracture groups from procedural voxel recipes and architecture IDs: foundations, cores, columns, walls, floor slabs, roofs, equipment and glass. Each group has a stable local ID, transform, geometry, approximate volume/mass, material and support connections. Generate seeded groups per geometry variant and reuse them. Preserve original geometry/material identity.
- **Condition integration.** Structural failure is an extension of existing `Site.condition` and `Lot.visualCondition`, not a second aggregate health score. An old site with low condition can have an intact mesh and ordinary wear, while a particular event can explicitly fail a component. Preserve the commissioned building identity and architecture/campus metadata. Each campus component has its own site, damage footprint and repair work; other parts remain operational subject to their actual dependencies.
- **Support model.** Compact support graph rooted at the foundation. Rust updates integrity and connections through event damage and vulnerability. Mark disconnected or overloaded groups for staged collapse. This is a bounded gameplay representation with calibrated reinforcement, not an engineering-grade building analysis.
- **Fracture.** Start with prefractured voxel/cuboid groups for walls, floors and roofs. Add deterministic splits or Voronoi fractures for selected concrete, facade and glass. Precompute costly geometry off the main thread; verify bounded triangles, valid colliders and positive volume. Test compatibility with watertight voxel groups prior to dynamic arbitrary-mesh fracture.
- **Dynamics.** Detached pieces become rigid bodies with mass from approximate volume/density, gravity, angular inertia, friction and restitution. At confirmed explosion/impact points apply bounded outward impulses and torque. Contact with terrain, structures and other chunks causes real fall, rotation, bounce and resting debris. Use CCD for fast/large pieces and sleeping for settled ones.
- **Progressive collapse.** Loss of a roof releases roof sections first. Failure of vertical supports releases affected floors, enabling visible floor-by-floor collapse. A partially supported tower may tip about remaining support before release, while central failure can lead to downward collapse. Deterministic failure plan determines released components/timing and persistent damage; the physics worker can use temporary constraints/joints for visual movement within that plan.
- **Secondary effects.** Actual solver contact positions and impulse bands trigger bounded dust, impact sounds, sparks and optional visual fragmentation. New gameplay damage to another building or network requires a domain impact evaluated by Rust. Local physical debris cannot create unaccounted gameplay obstacles or population losses.
- **Settlement.** Keep large chunks as physical or baked static rubble within the affected area and consolidate settled/expired bodies into compact instanced rubble. Persist authoritative damage, failed group masks, closure reasons and rubble footprints. Restore rubble from saved seed and stage for offscreen/reloaded cities. Clear rubble as actual funded works progress.
- **World compatibility.** Gravity and atmospheric presentation follow world profiles. Moon impacts produce lower-gravity ejecta than Earth. Vacuum has no atmospheric shockwave/smoke unless local gas/combustion conditions justify it. Mars dust can propagate through environmental fields. Convert explicitly between simulation meters and renderer coordinates.


### 11.4. GitHub and technical reference review

The following projects were reviewed on December 21, 2026. They are implementation and prototyping references. No physics engine or fracture library has been integrated or benchmarked in PixelCity yet.

| Repository / reference | Relevant capability | Proposed use and limitations |
| --- | --- | --- |
| [Rapier](https://github.com/dimforge/rapier) and [JavaScript bindings](https://github.com/dimforge/rapier/tree/master/bindings/typescript) | Rust physics engine with JavaScript/Wasm bindings, collision, forces/impulses, joints, continuous collision detection and sleeping | First candidate for local rigid-body debris and collapse in a browser worker. Apache-2.0. The historical [rapier.js](https://github.com/dimforge/rapier.js) repository is archived; the current main repository lists the TypeScript bindings under bindings/typescript |
| [three-pinata](https://github.com/dgreenheck/three-pinata) | Three.js Voronoi and impact-based mesh fracturing, slicing, inner/outer materials and custom seed points | Candidate for selective fracture geometry with Rapier. MIT. Requires suitable watertight meshes and a separate physics integration. [Interactive demo](https://three-pinata-demo.vercel.app/) |
| [Three.js Ammo breaking example](https://github.com/mrdoob/three.js/blob/dev/examples/physics_ammo_break.html) and [ConvexObjectBreaker](https://threejs.org/docs/pages/ConvexObjectBreaker.html) | Convex object subdivision above impact threshold, then physical fragments with inherited motion | Study the impact-to-fracture pipeline. Convex geometry is a limitation for direct application to arbitrary voxel meshes. [Live example](https://threejs.org/examples/physics_ammo_break.html) |
| [Ammo.js](https://github.com/kripken/ammo.js) | Emscripten port of Bullet, including a browser worker example | Alternate physics engine and reference for the Three.js breaking demo. zlib license; assess integration and resource cleanup |
| [JoltPhysics.js](https://github.com/jrouwe/JoltPhysics.js) | JavaScript/Wasm port of Jolt with rigid bodies and constraints, including optional multithreaded builds | Alternate benchmark candidate for many bodies. MIT; check bundle size, memory lifecycle and worker integration |
| [cannon-es](https://github.com/pmndrs/cannon-es) | Lightweight typed JavaScript rigid-body engine with shapes, impulses and sleeping | Comparison baseline for small debris counts and browser integration. MIT; measure under the same workload |
| [Three.js Voronoi Fracture](https://github.com/glowleaf/voronoifracture) | Small example of 3D Voronoi shattering and fragment geometry | Secondary reference for glass/fragments, verify physical collision separately. CC0-1.0 |

Rapier is the proposed first prototype because its Rust/Wasm ecosystem and JS API fit the required rigid-body features. Confirm this choice with an apples-to-apples test. Reference [Rapier rigid bodies](https://rapier.rs/docs/user_guides/javascript/rigid_bodies/), [forces and impulses](https://www.rapier.rs/docs/user_guides/javascript/rigid_body_forces_and_impulses/) and relevant examples before implementation.

Keep Three.js rendering, existing architecture and worker separation. Run an isolated comparison between Rapier and one alternative with identical fragment layouts, colliders, gravity, fixed timestep, seed and browser. Verify applicable licenses and pin selected dependencies when implementing.

### 11.5. Damage stages and presentation

- Keep the existing condition-based tint bands (undamaged appearance at 80% and above; 60, 40, 20 and 0 below that) for ordinary aging and event-related condition loss. Damage Stage 0 is intact geometry, with any baseline condition-based wear; Stage 1 adds confirmed localized scorching or surface damage. Stages 2–4 represent actual partial component loss, severe structural failure and collapsed rubble, respectively, requiring an explicit event/structural failure result. A 0% condition site with no confirmed component failure remains an intact worn building. Rubble footprints respect the parcel and network.
- Reuse the existing vertex-color wear treatment for aging. Add event-specific material/overlay damage for minor confirmed impacts, physical bodies for acute detached components and mesh variants/baked rubble for persistent structural failure. Preserve architecture ID, position, elevation, campus part and recognizable silhouette. Reuse the current per-site tile invalidation, mesh workers and bounded cache.
- Continue using funded repair for intact but degraded buildings and minor surface damage. For failed structural components, extend repair assessment to account for damage masks, clearing actual debris, restoration materials, access and capacity. A reconstruction work order restores the original commissioned identity and levels unless the player approves a separate redevelopment. Shared construction scheduling remains the only source of crews, material consumption and completion. Clearing a visual effect or merely resetting a derived tint does not complete a gameplay reconstruction.
- Keep the existing Building Damage preference authoritative. When disabled, new event-related building damage, structural failure and attributable building rubble generation are suppressed, while alerts, weather, independent road/utility damage and other non-building consequences still follow their own rules. If disabled with a previously collapsed structure present in a future implementation, extend the existing restore operation to reconcile its condition, failure mask, commissioned geometry and capacity together and release only the building-damage restrictions and eligible repair commitments that have actually resolved. Preserve unrelated flood hazards, road/utility damage, reservations and committed projects. Re-enabling damage resumes normal risk and wear without replaying past impacts. Visual-effects quality and reduced flash settings remain independent of this gameplay preference.
- Near zoom shows individual chunks, collision dust, flames, local lighting, water and rescue. Mid zoom groups smaller fragments and emitters. Far zoom preserves collapse silhouette, plumes and affected zones. Use pooled instances, shared materials, bounded bodies/particles, camera-local uploads and disposal.
- Local fire, explosions, glass impacts, emergency sirens and fireworks use audio attenuation and effect volume controls. Optional subtle camera shake never changes selection or overlay coordinates.
- Reduced motion, reduced flash, lower debris detail and disabled particles retain event icons, footprints, damaged silhouettes and readable HUD. Avoid fullscreen flashing. Themes and day/night lighting must preserve readability.

### 11.6. Runtime architecture and physics/render budget

- Rust owns event activation, intensity, structural damage, fire spread, network closures and utility capacity. Physics worker detaches pieces from approved targets. Gameplay obstacles and loss of access originate in authoritative damage footprints and recover through existing work orders.
- Extend EventReport with compact local VFX data: eventId, pulseId, kind, siteId/segmentId, tick, position, footprint, intensity, damageStage, failed group IDs, material/seed, wind, gravity and response state. Validate ID, revision and city scope before spawning. Presentation chooses quality and asset by distance and intensity.
- A dedicated TypeScript physics worker initializes selected Wasm engine on demand. Maintain a bounded local world with fixed terrain and simplified neighboring-building colliders, fixed timestep (prototype 30 Hz) and packed position/quaternion buffers for Three.js interpolation. Bound catch-up, enable sleeping, apply CCD selectively, collision groups, body/collider removal and pooling. Heavy fracture generation runs off the main thread.
- Pause freezes physics. 2×/4× advances within bounded substep limits, respecting confirmed stage. On loading or re-entering a city, restore current damage/rubble rather than replay expired flash/sound. Retain pulse IDs and progress for resumable active effects. Presentation physics leaves deterministic gameplay replay unchanged.
- Benchmark starting budgets: 32–64 bodies for a small house, 64–128 for mid-rise, 128–256 for a close tower collapse, and at most 512 active local bodies across visible events. Additional small fragments use pooled particles/aggregated chunks. Try 32 detailed emitters, 256 particles per nearby emitter and four dynamic local lights. Tune via measurements and lower quality settings.
- Pack transforms in reusable typed arrays. Transfer only camera-local changes, aggregate sleeping rubble and dispose obsolete bodies/colliders/meshes. Reduce alpha overdraw and shadow cost, rebuild only damaged tiles. Benchmark fracture latency, physics p50/p95 step, worker memory, draw calls, GPU resources, frame p95 and simulation ticks in 32×32 and 128×128/100k with one and multiple destructions.

### 11.7. Destruction delivery and acceptance

| Phase | VFX delivery | Verification |
| --- | --- | --- |
| E1 | V01, basic V18: reuse current wear bands and repair planner. Add voxel flames, light, smoke, Stage 0–1 overlays, firefighting and existing-funded repair integration | Actual detection, dispatch, arrival and containment. Smoke declines with control; condition and damaged appearance persist through save/load; funded repair restores both. Verify Building Damage off/on and worst-first repair |
| E2 | V09, wind-driven effects and wet reflections | Lightning at confirmed position/time. No event created by animation. Wind/rain affect VFX via actual reports |
| E3a · Physics prototype | Compare Rapier and one alternate for prefractured house, mid-rise and tower, terrain collisions and fixed timestep; test Three.js fracture reference on suitable geometry | Record repeatable near/mid/far screenshots, solver/worker measurements, CPU/GPU memory, fragment limits and browser errors. Select engine based on evidence |
| E3b · Building and bridge collapse | V02–V08, V10–V11, V13 and advanced V18: seeded chunks, structural masks, actual gravity/contact/impulse, fracture, settling, Stages 2–4, closures, rescue and funded rubble clearance/reconstruction | Record explosion from before flash through settled rubble and cleanup, plus floor-by-floor and partial tower tip. Chunks collide, retain materials and settle without falling through terrain. Damage/closures agree with map and repair queue. Legacy low-condition buildings retain geometry, campus components retain identity, and disabling building damage reconciles structural state without clearing unrelated hazards. Exercise two concurrent events |
| E5 | V14: fireworks, scheduled visuals/audio | Effects match event calendar and actual approved cost. Decorative effects never damage sites. Accessible alerts remain when flashes are disabled |
| E7 | V15–V17: impact, decompression, planetary explosions and colony aid | Earth/Moon/Mars gravity and atmosphere are distinct. Restore damage/pressure without repeating old explosions |
| E8 | V12 and comprehensive VFX balance | Lava/ash align with actual footprints, stable LOD transitions, multi-event stress and reduced motion meet Sections 7.4/9 |

For every visual scenario capture matched seed/camera/zoom in day and night and a sequence from before the incident to recovery. Exercise pause mid-collapse, 1×/2×/4×, pan out/in, save during fire and immediately after an explosion, and repeated collapse/repair. Verify resource disposal, browser errors and no duplicate pulses. Compare damage, ledger and trips for the same command stream in high and disabled visual-physics modes. Acceptance requires physically credible deformation, gravity-driven debris, clear damage/alert overlays, recognizable architecture and identical authoritative outcomes across presentation quality settings.
