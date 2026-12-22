# Pexil World — Orbital Station Colony and Deck Construction Plan

**Status** — The first single-deck construction slice is playable. See the implementation record below. The complete catalog, progression and operating simulation remain design targets.

## 1. Intended player experience

Transform Earth orbit into a persistent, expandable orbital city. The player zooms from the star system to the station exterior, chooses a module, cuts away its roof, enters a deck, and builds compact facilities in an isometric deck editor. As in a surface city, residents live, work, travel, shop, use services and consume finite supplies. The critical difference in station development is that only commissioned hull modules create new buildable floor area. The player can grow multiple interconnected neighborhoods, decks, habitat wheels, industrial sections and logistics terminals, with the exterior reflecting the actual construction.

The reference city establishes the desired visual richness, depth and readable isometric streets. Interior architecture uses small room pods, furniture, equipment cabinets, tanks, ventilation ducts, glass partitions, pipes, handrails, floor striping and ceiling fixtures. Facilities must fit inside the station environment. Ordinary planetary skyscrapers, suburban buildings and outdoor roads are ineligible.

| Goal | Playable result |
|---|---|
| Continuous zoom | System → orbital exterior → module overview → deck cutaway → room editor and facility inspection. |
| Modular expansion | Attach a hull to a compatible socket, pay, assemble, seal, connect utilities and commission it. The certified floor cells then become available for building. |
| Compact construction | Build housing, stores, utility rooms, labs, workshops, clinics, indoor farms and cargo rooms sized for narrow station interiors. |
| Living station | One persistent census, clock, treasury, inventory, job market and construction portfolio across all decks. |
| Real constraints | Pressure, oxygen, water, energy, food, heat, waste, cargo, access, structure and emergency response. |
| Progression | Start with a crewed outpost and grow connected districts, multiple decks and complete habitat rings. |

Initial scope is one player-managed Earth-orbit station integrated with Terra's existing campaign. Later stations in other orbits can reuse the same model. No separate game or server is needed.

## 2. Current implementation and dependencies

| Current verified source | Extension |
|---|---|
| `src/universal-map/orbital-station.ts` contains a procedural detailed inspection model, simplified distant mesh and flashing lights. | Generate its exterior from commissioned module geometry and installed exterior equipment, reusing the existing art language. |
| `src/universal-map/map.ts`, `catalog.ts` have Earth orbit inspection and exclude planetary terrain. | Add stable module/deck addresses and continuous descent to an actual buildable interior. |
| `crates/core/src/campaign.rs` has `World::EarthOrbit`, first-survey progression and timed cargo deliveries. `discover` currently returns without founding an Earth-orbit location. | Add a persistent station settlement and explicit inbound station cargo address, preserving survey unlocks and existing missions. |
| `management.rs` has assessed plans, revision validation, reservations, funding, projects and commissioning. | Extend the lifecycle for hull/room/corridor/utility/decommission projects. |
| `population.rs`, `roads.rs`, `urban_geometry.rs` own residents, routing and live links. | Extend the shared simulation through station-local site IDs and a pressure-aware pedestrian and freight network. |
| `utilities.rs`, `services.rs`, `logistics.rs`, `specialized.rs` own operating utilities, services, stocks, freight and facility mechanics. | Station-compatible endpoints, actual compact room capacities and new habitability constraints. |
| `lib.rs` uses v24 for base saves, v25 for fleet orders and v26 for station campaigns (including frontier state), within the existing 128 MiB bound. | Preserve all three readers as station state evolves. |

References: [city simulation progress](CITY_SIMULATION_PROGRESS.md), [city simulation plan](CITY_SIMULATION_IMPLEMENTATION_PLAN.md), [urban layout progress](URBAN_LAYOUT_PROGRESS.md), [urban expansion plan](URBAN_LAYOUT_AND_EXPANSION_IMPLEMENTATION_PLAN.md), [universal map plan](UNIVERSAL_MAP_IMPLEMENTATION_PLAN.md), [planetary roadmap](PLANETARY_4X.md), [specialized architecture plan](SPECIALIZED_ARCHITECTURE_IMPLEMENTATION_PLAN.md), [SimCity 4 gameplay reference](SIMCITY4_GAMEPLAY_REFERENCE.md), [README](../README.md).

## 3. Navigation and deck views

```mermaid
flowchart TD
    S[Star system] --> O[Earth orbit / actual station exterior]
    O --> M[Module and attachment port overview]
    M --> D[Deck cutaway / neighborhood]
    D --> B[Interior room editor]
    B --> I[Facility, resident and project inspection]
    B --> D
    D --> O
    O --> H[Home city]
```

| Level | Geometry and interaction |
|---|---|
| System | Small station silhouette and accessible marker. Inspect mission state. |
| Exterior | Commissioned hulls, ports, truss, equipment, visitors and real construction. Attach new modules here. |
| Module | Transparent shell with real deck markers, circulation, pressure status and ports. Select a deck. |
| Deck | Isometric cutaway, connected floors, corridor grid, bulkheads, marked room bays, facility footprints, people and carts. Place buildings and manage capacity. |
| Close | Visible furniture, machinery, doors, pipes, signage, scheduled activity and construction. Inspect or upgrade individual rooms. |

- Use a stable `StationId`, `ModuleId`, `DeckId`, local focus and zoom address. Selecting a deck never resets the resident simulation or clock.
- Wheel/double-click descend into the pointer-selected module. Support orbit, pan, zoom, fit station/deck, search, breadcrumb, Back and explicit deck selection. A fixed pointer anchor protects against accidental retargeting during transitions.
- Roof cutaway follows exact pressure shell and deck geometry. Hide the selected roof, dim adjacent decks, and support full exterior or isolated compartment inspection. Show inaccessible cells, hatches and emergency paths.
- Entering an editor target is separate from choosing the active managed settlement. Switch only after worker acknowledgment, preserving the running home city.

## 4. Authoritative spatial construction model

### 4.1 Floors and corridors

Use a sparse multi-deck layout. Each hull has a rated floor mask, pressure-zone boundary, explicit passageways, socket transforms, access hatches and utility trunks. Each building occupies a compact footprint inside a commissioned mask. Proposed unit is a 2 m × 2 m cell and nominal 3 m deck height. A standard 6×12 corridor hull has 72 gross cells, a 2×12 continuous walkway reserves 24, leaving 48 candidate room cells before safety/service reservations. A standard 2×3 room is 24 m². Width, floor load and height restrict equipment placement.

```text
6 x 12 corridor deck (schematic row pattern)

 +--------------------+  sealed shell
 | H H | . . | L L    |  H = habitat bays
 | H H | . . | L L    |  L = lab bays
 | H H | . . | S S    |  S = service bays
 | U U | . . | U U    |  U = protected utilities
 | W W | . . | M M    |  W = workspace; M = medical
 | W W | . . | M M    |  . = unobstructed walking/freight path
 +--------------------+
    Dock / airlock
```

Use 12 rows in the actual mask. Every facility must face an accessible corridor with permitted clearance. Void, shell, hatch, maintenance reservations, lifts and corridors are not room-building cells. A corridor reroute requires an assessed change preserving access and emergency egress.

### 4.2 Canonical records

| Entity | Stable data |
|---|---|
| Station | Campaign location/owner city ID, station revision, seed, stage, topology. |
| Module | Hull design, stable instance, quantized 3D transform, phase, rated structure and pressure state. |
| Deck | Module/deck ID, floor polygon/mask, cell size, floor load, walkable/service reservations. |
| Site | Module/deck/parcel ID, exact cells, facility, entrance, occupancy and operating state. |
| Port | Socket size, transform/direction, paired peer, hatch, utility links, reservation, status. |
| Corridor edge | Stable node endpoints, traversal length, movement class, width, capacity, pressure access. |
| Pressure zone | Compartment adjacency, oxygen/CO₂ reserve, temperature, pressure, condition and isolation state. |
| Project | Accepted proposal, reserved volume/cells/ports/funds/material/crew, dependencies and commissioning. |

Module-local coordinates are authoritative. Use deterministic fixed-point transforms and predefined compatible socket orientations. Validate 3D overlap, docking approach clearance, structure, ring closure, deck masks and access. Do not allocate a huge flat grid of vacuum. Maintain one sparse access graph and explicit emergency-isolation compartments.

### 4.3 Hull → commissioned deck → building

1. Select a compatible free attachment socket or authorized external structural anchor.
2. Preview hull type, orientation, deck count, newly usable floor, structure, cost, clearance, utility needs, cargo and crew. Preview has no side effects.
3. Approve and reserve exact volume, socket, materials, budget and crews after revalidating source revision and competing work.
4. Fabricate/deliver parts → assemble/attach → secure hull → seal/test pressure compartment → connect utilities and corridors → commission.
5. Only commissioned deck cells appear as buildable floor. An unfinished module provides neither capacity nor routing shortcuts.
6. Place compact room facilities, fund projects, install equipment, inspect, and operate with available power, utilities, access, inventory and staff.
7. Decommission only after residents and stock relocate, contents are removed, utilities/corridors are safely rerouted and dependencies resolved.

Validation covers geometric collision, pressure and structure, finite stocks/budget, stale revision, protected circulation, floor load and height, utility and entrance compatibility, evacuation and competing reservations. Reject invalid requests atomically. Live additions preserve clock, people, homes, jobs, trips, inventory, existing projects and commissioned infrastructure.

## 5. Structural module catalog — 48 designs

Every module below is a structural shell or external mounting system, distinct from installed facilities. Dimensions are gross cell dimensions per deck; exact mask deductions determine usable floor. Proposed port classes: S personnel, M mixed corridor, L freight/dock, E external utility, T truss. Stage unlocks in Section 9. Instances may repeat in connected layouts subject to measured limits.

| ID | Hull module | Gross deck / decks | Stage | Purpose and connection |
|---|---|---|---|---|
| SM01 | Command core | 8×8 / 1 | S1 | Four M ports, initial control and utility junction. |
| SM02 | Standard corridor | 6×12 / 1 | S1 | Two M ports; narrow room bays at both sides. |
| SM03 | Short connector | 4×6 / 1 | S1 | Two M ports, link adjacent modules. |
| SM04 | Corner corridor | 6×6 / 1 | S1 | Two M ports at 90°, turn corridor. |
| SM05 | T junction | 8×8 / 1 | S1 | Three M ports, branch circulation. |
| SM06 | Cross junction | 10×10 / 1 | S2 | Four M ports, main interchange. |
| SM07 | Airlock gallery | 6×8 / 1 | S1 | Two M, one E, isolate pressure/EVA access. |
| SM08 | Emergency bulkhead | 4×6 / 1 | S1 | Two M, pressure separation and refuge. |
| SM09 | Crew habitat | 6×10 / 1 | S1 | Two M, compact housing and sanitation. |
| SM10 | Family habitat | 8×12 / 1 | S2 | Two M, apartments and community rooms. |
| SM11 | Residential block | 10×14 / 2 | S3 | Four M and lifts, dense connected neighborhood. |
| SM12 | Residential tower pod | 10×10 / 3 | S4 | Reinforced core and independent egress. |
| SM13 | Life-support core | 6×8 / 1 | S1 | Two M, two E, oxygen/water equipment. |
| SM14 | Utility service corridor | 6×12 / 1 | S1 | Two M, two E, cable/pipe trunks. |
| SM15 | Power distribution bay | 6×8 / 1 | S1 | Two M, two E, batteries/control. |
| SM16 | Waste recovery hall | 8×10 / 1 | S2 | Two M, one E, waste and water recovery. |
| SM17 | Medical and sanitation pod | 6×10 / 1 | S1 | Two M, clinic and hygiene. |
| SM18 | Civic concourse | 10×12 / 1 | S2 | Four M, civic services and safety. |
| SM19 | Market concourse | 8×14 / 1 | S2 | Two M, one L, retail freight. |
| SM20 | Recreation atrium | 10×12 / 2 | S3 | Two M and lift, recreation and greenery. |
| SM21 | Training hall | 8×10 / 1 | S2 | Two M, classrooms and crew training. |
| SM22 | Laboratory wing | 8×12 / 1 | S2 | Two M, one E, science. |
| SM23 | Cleanroom laboratory | 6×10 / 1 | S3 | Two M, contamination control. |
| SM24 | Observatory module | 8×10 / 1 | S2 | Two M, one E, astronomy/communications. |
| SM25 | Greenhouse | 8×12 / 1 | S2 | Two M, one E, hydroponics. |
| SM26 | Agricultural hall | 10×16 / 2 | S3 | Two M, two L, higher food capacity. |
| SM27 | Bioreactor module | 8×10 / 1 | S3 | Two M, two E, algae/gas recovery. |
| SM28 | Workshop | 8×12 / 1 | S2 | Two M, one L, repairs and fabrication. |
| SM29 | Fabrication hall | 12×16 / 1 | S3 | Two L, two M, industrial machinery. |
| SM30 | Heavy foundry shell | 12×12 / 1 | S4 | Two L, two E, heavy materials/exhaust. |
| SM31 | Warehouse shell | 8×14 / 1 | S1 | Two L, one M, inventory and staging. |
| SM32 | Cold-storage shell | 8×10 / 1 | S2 | Two L, one M, food/medicine cold chain. |
| SM33 | Cargo interchange | 12×12 / 1 | S3 | Four L, two M, freight transfer. |
| SM34 | Docking terminal | 8×10 / 1 | S1 | Two M, L berth, crew/cargo arrival. |
| SM35 | Passenger terminal | 10×14 / 1 | S2 | Two M, L berth, passenger processing. |
| SM36 | Shuttle hangar | 12×16 / 1 | S3 | Two L, E berth, craft maintenance. |
| SM37 | Multi-deck lift node | 6×6 / 3 | S3 | M per deck, real passenger/freight lifts. |
| SM38 | Ring segment 18° | 8×10 / 1 | S3 | Two tangential M, one radial S; twenty form a ring. |
| SM39 | Ring sector junction | 10×12 / 2 | S4 | Two tangential M, radial M, lift and egress. |
| SM40 | Ring hub and spoke | 10×10 / 2 | S4 | Four radial M, vertical shaft. |
| SM41 | Lattice truss | External | S1 | Two T, support and cable runs. |
| SM42 | Reinforced truss junction | External | S2 | Four T, high-rated support. |
| SM43 | Solar array wing | External | S1 | E mount, solar equipment. |
| SM44 | Radiator wing | External | S1 | E mount, heat rejection equipment. |
| SM45 | Tank rack | External | S2 | Two E, oxygen/water/propellant reserve. |
| SM46 | Antenna mast | External | S2 | E mount, relay and navigation. |
| SM47 | External cargo platform | External | S3 | Two T, two E, robotic handling. |
| SM48 | Structural docking arm | External | S3 | Two T, L/E berth, large craft clearance. |

External modules support compatible equipment only; they create no pressurized floor. Ring design uses compatible angular transforms and shared paths. An incomplete chain can operate if it has valid access; full ring benefits require true closure, sufficient utilities, safe egress and commissioned spokes. Rotation/gravity effects are a separate future verified phase.

## 6. Compact facility catalog — 84 designs

Facility footprints use local deck cells. P = electricity, W = treated water, A = breathable air, C = staff, F = freight inputs, D = data, H = heat rejection. All occupied rooms require safe egress and suitable air. Each catalog ID has a stable footprint, permitted module types, design stage, cost, mass, construction time, operation, mesh recipe, service capacity and upgrade rules. Capacities are initial design targets. Installations must use actual supplies, staff attendance and network delivery.

| ID | Facility | Footprint | Stage | Operating purpose |
|---|---|---|---|---|
| SF01 | Crew bunk pod | 1×2 | S1 | 2 resident beds; P/A. |
| SF02 | Compact dormitory | 2×3 | S1 | 8 beds; P/A/W. |
| SF03 | Private sleep capsule | 1×1 | S1 | 1 bed; P/A. |
| SF04 | Shared apartment | 2×3 | S2 | 4 residents; sanitation and utility capacity. |
| SF05 | Family apartment | 2×4 | S2 | 4–6 residents; kitchen and sanitation. |
| SF06 | Habitat suite | 2×3 | S3 | 2 residents; comfort with service coverage. |
| SF07 | Crew shower room | 1×2 | S1 | Hygiene appointments; W/P. |
| SF08 | Sanitation station | 1×2 | S1 | Toilet/wash capacity, wastewater. |
| SF09 | Laundry cabinet | 1×2 | S2 | Laundry service; W/P. |
| SF10 | Mess hall | 2×3 | S1 | 12 diners/cycle; F/P/W/C. |
| SF11 | Self-service food kiosk | 1×1 | S1 | Limited meals and payments. |
| SF12 | Community lounge | 2×2 | S2 | Actual visits and wellbeing. |
| SF13 | Supply shop | 1×2 | S1 | Retail essentials from finite goods. |
| SF14 | Food counter | 1×2 | S1 | Meals and customer queue. |
| SF15 | General store | 2×2 | S2 | Goods distribution and sales. |
| SF16 | Equipment outfitter | 2×2 | S2 | Tool and suit supply using parts. |
| SF17 | Pharmacy counter | 1×2 | S2 | Medicine retail and clinic supply. |
| SF18 | Recycling exchange | 1×2 | S2 | Recover usable components from goods. |
| SF19 | Station café | 2×2 | S2 | Meals, social visits and income. |
| SF20 | Indoor market stalls | 2×3 | S3 | Vendor slots and actual turnover. |
| SF21 | Compact gym | 2×3 | S2 | Booked exercise visits and health. |
| SF22 | Hologram theatre | 2×3 | S3 | Scheduled attended entertainment. |
| SF23 | Viewing lounge | 2×2 | S2 | Observation visits; window-compatible bay. |
| SF24 | Indoor pocket garden | 2×2 | S2 | Plants and wellbeing; P/W. |
| SF25 | Oxygen generator | 2×2 | S1 | P/W/C; rated oxygen production. |
| SF26 | CO₂ scrubber | 1×2 | S1 | P/filter/F; removes finite CO₂ load. |
| SF27 | Water purifier | 2×2 | S1 | Wastewater to treated water with loss. |
| SF28 | Water storage tank | 1×2 | S1 | Finite treated-water storage. |
| SF29 | Air reserve tank | 1×2 | S1 | Finite emergency air reserve. |
| SF30 | Ventilation fan bank | 1×1 | S1 | Powered air circulation across compartments. |
| SF31 | Electrical distribution cabinet | 1×1 | S1 | Power distribution throughput. |
| SF32 | Battery cabinet | 1×2 | S1 | Finite energy capacity and charge rate. |
| SF33 | Heat exchanger | 1×2 | S1 | P/H; connects load to radiator loop. |
| SF34 | Waste sorter | 1×2 | S1 | Separates solid waste. |
| SF35 | Organic composter | 2×2 | S2 | Biomass waste into nutrients. |
| SF36 | Utility control room | 2×2 | S2 | Staffed monitoring and priority management. |
| SF37 | Hydroponic rack | 1×2 | S2 | P/W/nutrients to vegetables. |
| SF38 | Vertical herb rack | 1×1 | S2 | Compact food ingredients. |
| SF39 | Algae bioreactor | 2×2 | S2 | P/W/CO₂/nutrients; algae/gas recovery. |
| SF40 | Mushroom cabinet | 1×2 | S2 | Biomass/nutrients to mushrooms. |
| SF41 | Seed vault | 1×1 | S2 | Finite seeds and reserves. |
| SF42 | Nursery bench | 2×2 | S2 | Seedling production for agriculture. |
| SF43 | Food processing counter | 2×2 | S2 | Ingredients into shelf-stable food. |
| SF44 | Protein culture tank | 2×2 | S3 | Cultured protein from sterile inputs. |
| SF45 | Nutrient mixer | 1×2 | S2 | Recovered waste into nutrient solution. |
| SF46 | Cold pantry | 1×2 | S1 | Refrigerated inventory. |
| SF47 | Industrial kitchen | 2×3 | S3 | Higher-capacity meal production. |
| SF48 | Biosecurity lab | 2×2 | S3 | Crop/contamination inspections. |
| SF49 | Maintenance workbench | 1×2 | S1 | C/parts; actual repair work orders. |
| SF50 | Electronics bench | 1×2 | S2 | Raw components to equipment. |
| SF51 | Additive printer | 2×2 | S2 | Feedstock/P/H to parts. |
| SF52 | Precision machining cell | 2×2 | S3 | Parts and tools; freight/P/H. |
| SF53 | Composite fabrication cell | 2×3 | S3 | Feedstock to lightweight hull panels. |
| SF54 | Hull plate workshop | 2×3 | S3 | Materials for further modules. |
| SF55 | Component assembly cell | 2×2 | S2 | Subassemblies and service electronics. |
| SF56 | Material recovery furnace | 2×3 | S4 | Scrap to material; dedicated H/P. |
| SF57 | Research console | 1×2 | S1 | Staffed research points, electricity. |
| SF58 | Microgravity laboratory | 2×3 | S2 | Research cycles with finite inputs. |
| SF59 | Materials test chamber | 2×3 | S3 | Consume samples and unlock designs. |
| SF60 | Communications control room | 2×2 | S2 | Network links and coordinated missions. |
| SF61 | Administration desk | 1×2 | S1 | Process permits and civic requests. |
| SF62 | Command control room | 2×2 | S1 | Staffed station operations. |
| SF63 | Security checkpoint | 1×2 | S1 | Safety coverage without obstructing corridors. |
| SF64 | Emergency response cabinet | 1×1 | S1 | Finite extinguishers and medical kits. |
| SF65 | Fire response room | 2×2 | S2 | Staffed incident response. |
| SF66 | First-aid pod | 1×2 | S1 | Resident medical appointments. |
| SF67 | Clinic | 2×3 | S2 | Treatment capacity and finite medicine. |
| SF68 | Isolation chamber | 2×2 | S2 | Separate pressure zone and quarantine. |
| SF69 | Emergency shelter | 2×3 | S1 | Refuge occupancy and reserve air. |
| SF70 | Classroom pod | 2×2 | S2 | Training and skill gain. |
| SF71 | Vocational simulator | 2×2 | S3 | Technical and logistics certification. |
| SF72 | Childcare room | 2×3 | S3 | Family services and finite capacity. |
| SF73 | Cargo rack | 1×2 | S1 | Finite stock by cargo type. |
| SF74 | Pallet loading bay | 2×2 | S1 | Crew/cart loading and transfers. |
| SF75 | Freight lift | 2×2 | S3 | Goods travel between actual connected decks. |
| SF76 | Passenger lift | 1×2 | S3 | Person trips and queues across decks. |
| SF77 | Dock operations desk | 1×2 | S1 | Allocate berths and handle manifests. |
| SF78 | Arrival airlock checkpoint | 2×2 | S1 | Passenger processing and pressure cycling. |
| SF79 | Shuttle maintenance cell | 2×3 | S3 | Parts and staff repair docked craft. |
| SF80 | Cart charger | 1×1 | S2 | Finite electricity to cargo carts. |
| SF81 | Solar panel bank | E mount | S1 | Sunlight into rated power supply. |
| SF82 | External radiator bank | E mount | S1 | Reject actual thermal load. |
| SF83 | Communications dish | E mount | S2 | Operational link/survey capacity. |
| SF84 | External reserve tank | E mount | S2 | Rated and finite gas/liquid storage. |

Release targets all 84 designs. The starter vertical slice needs 24 essential designs spanning beds, food, sanitation, power/air/water, emergency shelter, repair, storage, dock and basic commerce. The rest enter by function in later milestones. A skin variant may share an established mechanic; a functional design must have testable operating state and requirements.

## 7. Simulation and operating rules

### 7.1 Resident movement and freight

One shared station population is assigned to actual housing, workplaces and services. Reuse existing resident identity and household/workplace logic through a station-local entrance and routing contract. Create actual corridor and lift endpoints, stable edges, walking clearance, hatch state, pressure access, queue capacity and freight class. People follow graph routes; cargo carts move on permitted routes with actual capacity and energy. A station has no path through vacuum except later expressly supported suited maintenance. Closing a pressure hatch changes reachability and safely drains or reroutes affected journeys. Live expansion preserves all existing trips and IDs.

A mission docks at a commissioned compatible berth, queues if occupied, unloads to finite inventory and transfers cargo along freight paths. Materials, food, utilities, equipment and retail goods become available after delivery. Freight paths require sufficient clearance and service access. Inbound station shipments must be distinct from existing Earth-return missions from offworld colonies. Prevent double credit in staging, in transit and on-hand stores. A blocked berth delays cargo instead of remotely placing it in a room.

### 7.2 Resource systems

| Resource | Authoritative state | Failure and recovery |
|---|---|---|
| Power | Production, throughput, charge, battery capacity, demand and priority. | Load-shed industry before emergency equipment. Restore supply through repairs, batteries and solar. |
| Air | Oxygen reserve, CO₂ load, support capacity, pressure zone connectivity and ventilation. | Stop unsafe occupancy and immigration, isolate breaches, dispatch repair, restore atmosphere before reentry. |
| Water | Clean/wastewater inventory, recycling rate and delivery. | Reduce hygiene/food/process service; recycle or import finite supply. |
| Food | Rations, ingredients, harvest, processing and actual consumption. | Pantry reserves, imports and staffed agriculture determine availability and migration. |
| Heat | People/equipment heat, loop throughput and radiator rejection. | Throttle or shut down overheated equipment before severe damage. |
| Waste | Finite separated waste, recovery and export. | Backlog affects hygiene and usable capacity; recovery consumes labor/energy. |
| Data | Relay/link capacity and actual facility demand. | Research and advanced logistics depend on available connected bandwidth. |

Use deterministic integer/fixed-point quantities with explicit conversion intervals. Each production cycle consumes documented inputs and produces bounded outputs with loss. Keep capacity separate from reserve. Existing offworld life-support kits remain a finite delivered inventory and convert to finer resources only by explicit accounted rules. No double counting. The station can tolerate temporary import interruption only while working reserves and recycling last. The 10 Hz simulation scheduling remains; economic and utility systems run at appropriate deterministic existing cadences, with priority for emergency loads.

### 7.3 Events and repair

Station-specific incidents include power or cooling failure, hull leak, pressure loss, contamination, fire, dock blockage, supply delay, waste backlog, wear and structural stress. They use real affected compartment/room/route/project IDs, seeded bounded occurrence, risk profile and difficulty. Emergency response dispatches staffed crews and supplies, isolates affected zones, directs residents to reachable refuge, and repairs through the funded project workflow. A facility resumes only after its requirements are met. PEXI identifies the causal shortage, affected population and actual remediation. Existing surface floods, terrain and weather retain their current behavior. Cosmetic particles and navigation lights do not independently cause simulation incidents.

## 8. Shared city HUD and station management

**Design decision.** Keep the approved voxel map, room models, cutaway and isometric camera. Replace the current standalone deck controls in a subsequent implementation. A station is a settlement in the same campaign. The player uses the city tools to set priorities, approve investment and inspect outcomes. Switching between an orbital overview, a district and a room changes the selected area and level of detail. It never changes the rules, advances a second clock or opens a second game.

### 8.1 One interface from settlement to room

| Existing city surface | Station behavior | Remove from the standalone deck |
|---|---|---|
| Location menu, calendar, population, treasury, speed, Worlds | Show Earth Orbit and the selected station name. Keep the same calendar, speed controls, save menu and return history. Population counts actual residents. Visitors and crew on duty are separate details. Show the station balance only when it has a ledger. Until then label the paying city. | Separate Orbit, clock, crew, money and Pause strip |
| District & map, Found, Plan, Build, Live | Use the same founding form, area selection, overview, map layers and progression guidance. A district may include connected modules on several decks. Selecting an individual hull narrows the inspector. | Launch outpost purchase screen |
| Bottom tool rail and left planning panel | Keep the category order, icons, keyboard behavior, collapse state, search and selection feedback. Filter designs by location. Display an explicit prerequisite for unavailable station actions. | Facility and Extend dropdowns, bottom action bar |
| PEXI and event tray | Use the same advice priorities, minimize state, alerts and locate action. Explain one constraint, its impact, and the next available tool. Never issue an automatic purchase by changing the camera. | Independent hint and warning systems |
| Review, portfolio, priority and cancellation | Carry the same proposal ID, payer, quantities, dependencies, blockers, progress and project status through every view. Show scheduled construction on the map using the shared construction overlay. | Click-to-charge installs, instant deletion and independent countdowns |
| Map selection, fit, labels and follow | Use standard pan, zoom, picking, location breadcrumb and resident inspector. Put deck selection and roof visibility under Map. Preserve the selected room when zooming out and back. | Separate Fit and Shift cycling buttons |

Keep the top bar as compact as the surface bar. Show only an actionable warning there through existing status mechanisms. Place capacity and reserve details inside the overview and relevant management panels. Preserve the playable center on narrow screens by reusing the city panel collapse behavior. Escape cancels the current preview, then closes the inspector. Worlds returns to the station exterior and retains the prior city camera.

### 8.2 Reuse the build and planning tools

| City tool | Orbital content | Rules shared with the surface |
|---|---|---|
| Map | Select station, district, deck, module or room. Overlay pressure, walkable routes, utility load or usable floor. | Inspect, locate, draw selection, name and save area |
| Zoning templates | Housing, service, research, greenhouse or fabrication district targets. Rust proposes a layout inside eligible bays and lists required hulls separately. | Target population or jobs, budget, alternatives, review |
| Buildings | Compact room catalog with rendered voxel thumbnails, function, size, cost, staff, consumption and eligible hulls. Retain individual placement. | Search, category, footprint, blocker reason, exact assessment |
| Transport | Corridors, junctions, lifts, trusses, docking and passenger or cargo links. Show compatible sockets only while placing. | Connection preview, reachability, route capacity, staged work |
| Utilities | Electrical supply, storage, air, water, thermal rejection, waste and recycling. | Supply and demand, coverage, maintenance, outages |
| Public services and safety | Clinics, food, sanitation, recreation, shelters, isolation valves and repair teams. | Service catchments, queues, staffing, incident response |
| Management | Plans, budget, workforce, trade, reserves, shipping schedules and policies. | Portfolio, ledger, priorities, forecasts and drill-down |

**Common construction path.** Select a tool, preview a site, assess, review, approve, reserve, deliver, assign a crew, build, inspect and commission. The station contributes placement rules and commissioning tests to this path. A module needs a free compatible socket, structural clearance and a connection to the station. A room needs commissioned floor, an accessible door, a clear aisle and enough service capacity. Retiring a link must preserve evacuation and service paths.

An unbuilt hull may support a dependent room in a draft. Its future cells are tied to the approved hull ID and remain unavailable to unrelated proposals. A failed pressure test holds dependent work. Reassessment shows the changed forecast before spending additional money. Cancelling the hull resolves dependent reservations under the city's existing cancellation rules. No buildable floor appears from zooming or from a preview.

### 8.3 Decisions at three scales

| Scope | Player decision | What the map shows | Drill down |
|---|---|---|---|
| Planet and orbit | Decide the station's role, fund its capital program and reserve transport capacity between settlements. | Source and destination, route capacity, outstanding orders, arrival windows and delivery risk | Select a shipment to inspect its berth and receiving store |
| Entire station | Set growth, specialization, workforce, reserve and emergency priorities for all districts. | Actual population, safe additional residents, limiting system, time to shortage, dock backlog, operating balance and projects | Select a constraint to highlight the affected districts and candidate actions |
| District, module and room | Decide where to expand, what to build manually and which local bottleneck to repair. | Cutaway, commissioned floor, paths, equipment, actual staffing and service usage | Inspect a door, resident, machine, work order or delivery |

A large station must remain manageable without placing every bed. A player can request a district target, compare compact infill with a new wing, edit individual rooms and approve one dependency graph. Manually placed rooms remain fixed unless the player explicitly includes their relocation. A station-wide policy proposes or prioritizes work within its scope. It cannot silently replace a room, create stock or bypass approval.

### 8.4 Station-wide operating decisions

| Policy | Player control | Simulation consequence and feedback |
|---|---|---|
| Growth and admissions | Set a population target, maximum intake per arrival and minimum emergency reserve. | Accept only passengers with reachable accommodation, services and return or shelter capacity. Show accepted, deferred and blocked counts with reasons. |
| Economic specialization | Choose a logistics hub, research center, industrial yard, residential habitat or a mixed allocation. | Change job targets and investment priorities. Actual production still consumes labor, stock, electricity and heat capacity. Compare net revenue and dependence on imports. |
| Supply security | Set reserve days by commodity, preferred sources and a replenishment budget. | Generate bounded purchase proposals against real stock, cargo mass, route windows and available money. Show on-hand, reserved, in transit and usable after unloading separately. |
| Berths and routes | Allocate windows to essential freight, passengers, exports and maintenance. | Long unloading queues can delay food even when ships arrive on time. Show the first usable delivery and competing slots. |
| Power and thermal control | Rank critical life support, housing, industry and discretionary loads. | Shed lower priorities first. Show which districts lose service and the effect on output before applying changes. |
| Maintenance and resilience | Set spare-part reserves, inspection priority and isolation policy. | An isolated compartment stops contributing capacity. Route repair crews, relocate affected residents and forecast recovery. Never erase displaced residents. |
| Capital and operations | Set recurring maintenance limits, expansion envelopes and transfers from the sponsoring city. | Separate one-time construction, recurring payroll, imports, exports and transfers. Both sides of each transfer must balance exactly once. |

The initial policy mode is advisory. A player may later opt into bounded recurring procurement with explicit commodity, source, price ceiling, period, expiry and cancellation. No unattended capital construction is implied.

### 8.5 Forecast rules and a worked decision

Calculate safe growth from the connected, staffed and commissioned part of each service network. Start with usable beds, then constrain incremental occupancy by spare air, water, food, electricity, heat rejection, shelter and transport. Reserve capacity for existing residents and confirmed arrivals first. Shared generators and berths must be allocated once across districts. A disconnected surplus cannot cover a deficit. Report both the binding constraint and the next constraint after a proposed change.

For a consumable with positive daily depletion, divide usable unreserved stock by net daily depletion. Show a stable balance when depletion is zero or negative. Compare reserve exhaustion with the first confirmed **unloading completion**, including any berth queue. Use a dated flow forecast when rates change during the forecast window. Show current, committed and proposed values separately.

**Illustrative review fixture.** A station with 120 residents requests 40 more. These are test values, separate from the current starter balance.

| Incremental limit | Current | After water upgrade | After water and air upgrades |
|---|---:|---:|---:|
| Available beds | 48 | 48 | 48 |
| Water-supported residents | 16 | 48 | 48 |
| Air-supported residents | 24 | 24 | 48 |
| Other connected essential systems | 44 | 44 | 44 |
| Safe admissions before scheduling ships | 16 | 24 | 44 |

The review proposes admitting 16 now, staging 8 after water commissioning and admitting the final 16 after air commissioning. A single 20-seat passenger window cannot carry all 40. If the 16 immediate arrivals use the first window, only four seats remain there. Book subsequent passengers against actual readiness and available windows. The review never recommends another dormitory while water is limiting.

A second fixture has 60 usable food units, a 12-unit daily deficit and a two-day reserve policy. The reserve threshold is reached after three days and stock runs out after five. Cargo arriving on day four but unloading on day six is too late. PEXI offers berth reprioritization, a substitute route or a temporary intake hold. Selecting the alert opens the existing logistics view with the affected shipment selected.

### 8.6 Integration and delivery gates

1. **HUD parity.** Route Earth orbit into the shared settlement shell. Reuse the real planning bar, rail, catalog, advisor, camera controls and review components in `main.ts` and `index.html`. Retire the deck dialog and duplicated handlers once both entry paths pass. Keep the approved voxel geometry. Test the same tool sequence in Terra and orbit, including switching back with a pending proposal.
2. **Construction parity.** Give management proposals a city parcel or station site address. Share reservation, material delivery, construction slots, crew assignment, portfolio, completion and cancellation. Keep connectivity and pressure checks in the station domain. A room built in orbit must appear in the same portfolio workflow as a ground building. Verify competing plans cannot spend the same stock.
3. **Station overview.** Provide an authoritative campaign report for capacity, projected demand, funding and connected districts. Use it in Map, Budget and PEXI. Validate the 120-resident fixture, an isolated district and two districts competing for one generator. Keep unknown quantities visibly unavailable until modeled.
4. **Inter-settlement operations.** Connect actual dock queues, deliveries, passenger manifests and transfers. Verify the food fixture, delayed unloading, rerouting, cancelled reservations and no duplicate credits after a save or city switch.
5. **Scale and recovery.** Exercise bulk district plans, emergencies and multi-deck routing at 100, 300 and 512 modules. Run offscreen simulation on the shared clock. Restore mid-trip, mid-project and mid-unloading, then compare balances, route assignments and active projects with uninterrupted play.

These gates refine OS1 through OS6. They take precedence over earlier standalone editor or command proposals. The existing single-deck implementation remains the migration source. Preserve its station layout, paid work and completion times. Never charge an established station for founding again. Keep v1 layouts, v2 full saves and the v26 station reader. Version any new authoritative records explicitly.


## 9. Progression, growth and balance

| Stage | Proposed population band | Required capabilities |
|---|---:|---|
| S0 Surveyed orbit | 0 | Existing first-orbit survey and launch milestone, delivered stocks and available plan. |
| S1 Crewed outpost | 12–64 | Command/dock/habitat/life support, safe connected path, reserve energy/water/air, verified crew arrival. |
| S2 Habitat neighborhood | 65–300 | Connected housing, reliable support and storage, clinic/fire, shops, agriculture and workshops. |
| S3 Station district | 301–2,000 | Multi-deck routes, independent pressure zones, cargo queue, manufacturing, advanced services and ring segments. |
| S4 Orbital city | 2,001–10,000 | Multiple neighborhoods/rings, industrial zones, dock redundancy, reliable local logistics and utility redundancy. |
| S5 Megastation | 10,001+ | Repeatable connected districts, independent supply compartments and high-capacity freight. Complexity limits established by measurement. |

Stages require actual support, safety, income/finances, construction and connected transport. Population alone is insufficient. Plan the starting station around existing campaign resources rather than arbitrary free credits: survey, deliver reserves, fund starter command core and berth, attach a standard corridor, habitat and life-support shell, mount solar/radiator equipment, install housing/air/water/food/storage/refuge. Admit the initial 12 crew only when 12 beds and safe support with a two-day target reserve are available. This capacity must be verified against actual demand and initial freight. A second accepted module then creates more floor; place the next rooms only after its commissioning. Expand into a market wing, then manufacturing, greenhouse and a 20-segment ring.

Cost modules by shell volume, deck area, port class, pressure rating, structural support, fabrication and project duration. Cost rooms by machinery, footprint, mass, staffing and inputs. Local manufacturing consumes actual feedstock to produce parts or materials for expansion. Tuning must demonstrate viable growth on the current Normal profile, real consequences for inefficient layouts and recoverable shortages. No free materials or crew arise from camera navigation or shell preview.

## 10. Engineering architecture and persistence

### 10.1 Rust authority and locality contract

Propose `crates/core/src/station.rs` or a station module directory owning the exact hull/socket topology, masks, compartment state, validation and station project lifecycle. Reuse the existing shared resident, job, economy, service, inventory, freight and project rules. Extract the smallest locality contract needed by the common simulation: site lookup, entrance ID, route endpoints, valid build pad, utility anchors, revisioned geometry and safe topology update. Surface cities keep their street model; stations supply sparse typed corridor/deck edges. A stable station site maps to append-only dense runtime indices where necessary. A module must never become a separate simulated city with duplicate residents or money. Maintain one settlement runtime per station in campaign active/offscreen switching and the existing common clock.

The current `Population` and `City` have layout and grid-dependent logic. Audit these before changing schemas; make the first vertical slice a single actual station with a few hulls and one deck, then expand topology rather than introducing a second copy of the surface simulation. Reuse station building recipes through the architecture catalog where appropriate and retain stable facility IDs and capabilities. External fixtures, placement requirements and module masks have one authoritative source consumed by TypeScript.

### 10.2 Proposed worker command contract

| Command | Purpose |
|---|---|
| `station_state` | Station summary, topology and revision, projects and compartment status. |
| `station_found` | Validate survey, station identity, starter design, finite delivered stock and founding budget. |
| `station_decks` | Query module/deck mask, room footprints, local connectivity and geometry revision. |
| `station_assess_module` | Validate orientation, socket, hull, clear volume, resources, supported floor and project dependencies. |
| `station_assess_facility` | Validate compatible cell footprint, entrance, load, operation prerequisites and costs. |
| `station_assess_corridor` | Propose safe circulation/utility network changes without live mutation. |
| `station_approve` | Recheck exact proposal and reservations against live state; enqueue funded work. |
| `station_decommission` | Assess retirement and dependencies; process through normal approval. |
| `station_inspect` | Request on-demand local facilities, resident moves, ports, pressure and connected utilities. |
| `station_berths` | Query real berth state, reservations, manifests, unloading and queue. |

Command names are provisional. Reuse existing management and campaign entry points wherever contracts match. Rust owns mutations and reports; UI sends typed requests and waits for acknowledgment. Read-only drafts are revisioned; approved geometry and costs are persisted exactly. Validate all IDs, extents, counts, rotations, revisions and allocations. Keep the Wasm interface compact and use bounded transferable buffers for mesh data. Existing population workers own simulation ticks and query scheduling; no costly geometry or simulation loops on the renderer thread.

### 10.3 Campaign delivery and migration

Existing Earth-orbit survey, stocks and first-mission gate must remain valid. Add the new station location with a stable campaign address. A pre-station save should have an empty uncommissioned station plus its original survey and cargo records; it receives no free commissioned rooms, residents or additional stock. Transfer existing orbital stock to station inventory once during funding/commissioning. Explicitly distinguish future station-bound missions from existing Earth-return delivery behavior. Preserve mission IDs, assembly, cargo type, departure and arrival, financial ledger and cancellation semantics. Payloads already in flight retain their original routing. Docking or station closure queues or stages deliveries in an explicit state until accepted.

Use a new explicit binary snapshot schema or versioned station sidecar, with exact prior bincode decoders and conversions as required. Existing v1 surface layouts and supported v2 full-state snapshots must restore. Persist station module/deck/site/socket topology, exact approved geometry, pressure zones, capacity, project dependencies, reservation/material accounting, resident and freight journeys, clock, research and active/remote settlement state. Validate IDs, bounds, paired sockets, connection graph, occupancy, finite stocks, treasury, projects and supported environment before replacing live state. Preserve the current snapshot allocation bound. Version camera/selection metadata separately. Cache meshes and transient drafts outside saves. Include mid-attachment, mid-construction, mid-dock delivery, emergency and multi-settlement replay fixtures.

## 11. Exterior, interior and performance requirements

Generate actual hull topology and facility meshes from authoritative commissioned state with procedural voxel/pixel geometry. Exterior shell placement, doors, external equipment and deck room placement share the same transforms. Use instancing and common geometry for module recipes. A module that is empty should visibly be empty inside; a new build physically adds its facility when commissioned. Construction scaffolding and fixtures reflect actual phases. Spacecraft exterior rendering derives from mission or berth status; lamps and harmless visual motion may animate independently with reduced-motion support.

| View | Geometry strategy |
|---|---|
| System | Small symbolic atlas silhouette rebuilt from actual hull topology, accessible marker and single low-detail geometry batch. |
| Exterior | Shared shell/truss/array recipes and instance transforms, real docking status and incremental changed sections. |
| Deck | Camera-local cutaway tiles, corridor floors, labels, pressure boundaries and live facility footprints. |
| Detail | Camera-local furniture, room geometry, equipment animations, residents/carts and selected overlays. |

Use bounded worker batches and GPU uploads, viewport culling, tile LOD/cache, geometry disposal and compact local snapshots. Only rebuild on topology, room or relevant visual revision. Retain renderer interpolation and normal 10 Hz simulation scheduling. Establish fresh release-Wasm baselines on the same seed, machine/browser/GPU and workload. Normal tiers: starter 5–10 modules, 34+ district, 100-module station, 300-module multi-deck city. Stress target 512 modules; progressively test 100,000 residents across active/offscreen surface and orbital settlements. Measure safe limits before promising them. Target approximately 60 FPS in normal play, p95 tick below 10 ms and existing 15% provisional comparable regression budget. Record frame/tick p50/p95, FPS, simulation scheduling, topology nodes/edges, snapshot size, memory and worker/GPU costs.

## 12. Phased implementation roadmap

| Phase | Scope | Exit gate |
|---|---|---|
| OS0 Baseline and contracts | Audit current snapshot, world mission codes, geometry/render paths, city-locality interface. Define stable IDs, module and room schemas, exact floor masks and deterministic starter fixture. | Existing survey and campaign remain intact; pure Rust placement accepts eligible sockets and rejects overlap/out-of-bounds; compare baseline. |
| OS1 Playable hulls | Station founding, core/dock/corridor/habitat/utility shell, funded assembly, authoritative floor creation and exterior-to-deck zoom. | Deliver cargo, approve hull, see exact floor become usable only upon commission, reject building in vacuum, restore mid-assembly. |
| OS2 Functional starter outpost | 24 essential compact designs, room placement, residents, walking, actual jobs, power/air/water, finite stores, refuge and occupancy. | Found 12-person crew, resident uses bed/work/food/clinic, shortage blocks unsafe growth and repairs recover. Preserve balances and supplies. |
| OS3 Expansion and operation | Additional modules, lifts, multi-deck paths, manufacturing, agriculture, commerce and docking/freight queues; shared offscreen simulation. | Add a deck with running trips/projects; exact new floor only on commission; cargo unloads and is consumed once; close and reopen route. |
| OS4 Rings and full catalogs | Closed 20-sector ring, independent hub/spokes and district paths, industrial and external equipment, remaining hulls/facilities and master plans. | Commission actual ring, no geometric overlap or gaps, preserved access/egress, validate all 48 module and 84 facility IDs through realistic workflows. |
| OS5 Safety and lifecycle | Station hazards, compartment isolation, repairs, rescue/shelters, maintenance and decommissioning; PEXI actions. | Real leak/fire/cooling incident triggers affected compartments and projects; removal cannot strand occupants or sever essential service. |
| OS6 Scale and release | 100/300/512-module profiles, 100k-resident hybrid workload, visual polish, save migration and regression suite. | Verified performance, conservation, restore and real browser gameplay; document measured limits and remaining gaps. |

Implement minimal vertical slices. OS1–OS2 must deliver a complete playable outpost before claiming the full design is complete. Every subsequent phase delivers actual simulation behavior through the normal UI and funded construction, including negative cases.

## 13. Tests and acceptance matrix

Native Rust tests cover topology, exact floor masks, corridor paths, pressure and placement; Wasm integration covers public commands, accounting and snapshot replay. Browser tests use the real worker, station view and normal project controls. Use fixed seeds, independent expected results, invalid inputs, actual before/after screenshots, comparable workload and no fake capacity counters.

| Scenario | Acceptance |
|---|---|
| Legacy and founding | Existing survey, world unlocks, stocks and active missions preserved. Duplicate founding fails atomically. |
| Hull construction | Pending module has zero usable floor. Commission only after real funding, materials, crews, structure, seal, access and utility gates. New cells appear once. |
| Room placement | Place legitimate compact room via actual proposal. Reject vacuum, overlap, protected corridor, disconnected entrance, inadequate load, unsupported module or stale revision. |
| Expansion | Build branch, corner, junction, multi-deck node, ring; preserve existing resident/route/project IDs, balances, cargo and clock. |
| Ring | Twenty 18° sector transforms close exactly, no overlaps or open gaps, legal connected paths and egress. |
| Habitability | Isolate leak, reroute people, preserve unaffected zones, use finite reserves, restore safely. Verify no impossible supply generation. |
| Docking/freight | Two deliveries competing for limited berth, queue, unload, transfer and consume exactly once. Restore during flight/unloading. |
| Residents and service | Actual resident trips to housing, jobs, meals, sanitation and clinic; staffing and service capacity govern operation and occupancy. |
| Retirement | Refuse removal that strands occupants, disconnects cargo/utility or leaves unsafe structure; after dependency resolution retire without stale state. |
| Navigation | Zoom from Earth orbit to exact selected deck, place room, reverse and restore home city. Correct exterior/deck continuity; no planet terrain requested. |
| Save/replay | Legacy v1/v2 and new station cases restore with exact IDs, topology, money, stocks, clock, journeys, projects and mission state. Corrupt/malformed IDs, masks and port pairs reject before replacing live state. |
| Visual | Inspect actual rendered layouts with fixed seed/camera, zoom, small viewport, roof cutaway, multi-deck, moving people, cargo, alerts and affected geometry. |
| Performance | 12×12 and 32×32 normal surface, 64×64/128×128 large, station 5/34/100/300/512 modules and 100k residents/3,600 ticks. Fresh comparable p50/p95, FPS, memory, graph and save sizes. |

Run the applicable repo completion checks for code delivery: `cargo test`, `cargo clippy --all-targets -- -D warnings`, `npm run unit`, `npm run lint`, `npm run build`; relevant browser tests against port 5194 including station, orbital, campaign, planetary, universal map, roads, profiles and large scenarios. Add dedicated station module/deck construction, safety, cargo, snapshot and performance suites. Record verified results and limitations in progress reports.

## 14. Design decisions and invariants

- Each orbital station is one continuously simulated campaign settlement; decks and modules are local physical areas.
- A hull module grants buildable floor only after commissioning. External hardware, ghosted previews and unbuilt structures grant zero habitable cells.
- The exact same authoritative topology drives exterior shell, cutaway deck editor, access, utility links, construction, residents and persisted state.
- Maintain separate catalogs for structural modules and facilities. All rooms have compact authored footprints, actual operating requirements and meaningful functional effect.
- Importing, recycling and manufacturing use finite, conserved inventories. Preserve existing orbital survey and other campaign mechanics.
- Follow-on designs include other orbital colonies, rotating-gravity dynamics, fleet interaction and complex orbital economics through the wider planetary roadmap.

**First playable milestone:** zoom from space into a real habitat deck, attach an additional funded module, see the new floor created on commissioning, construct a compact room, watch a resident use it, and save/resume exactly. Full delivery covers 48 module designs and 84 facility designs, with modular neighborhoods and multi-deck orbital construction.


## Implementation record — single-deck construction

From a founded planning settlement, open the regional map, browse Earth orbit, then choose **Enter deck** or scroll inward past exterior detail. Drag to pan, scroll to zoom, and use **Fit** to recenter. **Orbit** or Escape returns to the exterior.

**Launch outpost** opens an assessment before purchasing the command plaza, 34 modules and 109 fitted rooms from the active city's available budget and materials. Resume the simulation if paused. Select a facility and click a free bay alongside an aisle. Review the authoritative cost, materials, assembly time and projected capacity, then approve or cancel. A single-depth installation reserves its rear service strip. **Remove** clears a commissioned room without a refund. Select a hull and click a lettered port to extend that wing. The new cells remain locked until assembly finishes.

Use **All modules** for the full layout or jump to **Command core**, **Habitat ring** or **Cargo terminal**. The four original wings connect to two research modules, eight cargo modules and a rectangular ring of 20 sectors with four spokes. All aisles and transfer passages have ten clear cells between two service strips. The two-cell strips on transfer passages carry perimeter walls and lights and are reserved for circulation. The north and south routes cross these strips to reach attached extensions. Each of the 30 fixed sectors has 21 rows with two buildable cells on either side of the aisle and three installed facilities. The initial deck has 2,250 free construction cells. Existing room addresses remain valid as the sectors grow from six rows to 21. The ring approximates the exterior on a square grid. The orbital model remains fixed when the player extends the deck.

- `crates/core/src/station_floor.rs` supplies module origins, construction ports, connecting passages and crew routes for the cutaway.
- Rust owns costs, placement, completion ticks and capacity totals in `crates/core/src/station.rs`. The station deck command uses the campaign worker. Binary snapshot v26 includes rooms and unfinished projects. Pre-station saves start with a preview. Existing four-wing stations keep their rooms and extensions. **Connect 30 sectors** adds the missing modules once for $18,000 and 90 materials. North and south extensions move to the new outer ports with their contents intact.
- `src/universal-map/station-deck.ts` handles the deck controls and `deck-art.ts` renders the isometric cutaway. The catalog offers 24 room layouts and three extension types. Up to 28 player extensions fit beyond the 34 initial modules.
- Capacity readings describe installed equipment. The first shift uses scheduled trips. Persistent resident needs, survey gating and branching hull topology remain outstanding. The operations account described below adds finite supplies and independent funding. The current build charges the active settlement directly and uses timed assembly. It does not yet meet all OS1 or OS2 acceptance criteria.
- Regression coverage lives in `bench/campaign.test.mjs` and `bench/orbital-station-browser.mjs`.

### Crew schedules and compartment art

The station report assigns up to 12 crew members to commissioned beds, workplaces, meal stops and periodic clinic visits. Available beds, air and water limit the shift. A power deficit suspends the shift. The Rust timetable derives positions from the campaign tick and routes people through the central aisles around the hologram. A layout change may reassign routes. The crew has no separate city census. An activated operations account covers the scheduled shift with finite supplies and payroll.

Select **Shift** repeatedly to highlight each person and inspect their current destination. Escape leaves inspection before closing the deck. The renderer interpolates reported segments and draws instanced crew geometry. The voxel cutaway uses `crates/core/src/deck_voxel.rs`, the shared grid and mesh generator, `city.ts`, mesh workers, `TileCache` and the shared city camera and lighting helpers. A single floor plane samples an RGBA mask generated from passage and hull rectangles. Its transparent cells expose the starfield and remain outside the construction bays. Only changes to the hull layout or assembly state refresh this mask. Walls, room furnishings and crew remain 3D geometry. `src/universal-map/deck-corridors.ts` draws exposed transfer walls and end caps in one instanced mesh, leaving the junctions open. Related designs share recipe families. The deck runs in a dialog and WebGL context. It mounts the existing planning bar inside the dialog and restores it upon exit. The shared calendar, speed, menu, treasury and save controls remain live. The header identifies Earth Orbit. The Overview panel identifies the paying settlement, reports the modeled occupancy limit and its binding constraint from beds, air, water and power, and lists the pending assembly count and final completion time. Its population count is the scheduled crew on duty. Sponsored construction retains a 12-crew shift. An active operations account supports a reviewed crew target from zero to 64, constrained by facilities, stock and payroll. It shares regional infrastructure funding and contractor accounting, while station orders still use immediate payment and timed assembly. Assessment is read-only, tied to the station revision and paying city, and revalidated on approval. The forecast includes already scheduled installations that will commission by the quoted completion tick. Full portfolio integration and shared tool-rail integration remain open.

### District construction review

Use **District plan** with a selected facility design, area and quantity from 1 to 32. Rust finds free commissioned bays in the selected district, rejects infeasible quantities atomically and reports cost, commissioning time and projected modeled occupancy capacity. Proposed bays are highlighted on the deck. Approving the quote checks both the station revision and the exact ordered placements before spending. A district plan uses the existing immediate funding and timed assembly rules. Pending placements are included in snapshot v26 through the existing room records. District demand targets, phased dependency scheduling and the shared city portfolio are still open.


### Independent station account and orbital logistics

After the starter hull commissions, open **Logistics** and assess a capital transfer from the active city. Approval moves funds into the station account and activates independent operations. Existing v26 stations can continue sponsored construction until activation. Once activated, construction consumes only the station balance and delivered material stock. Payroll starts on the campaign day boundary and consumes one life-support supply and ten credits per scheduled crew member per day. The roster is limited by the approved crew target (0–64), beds, water, air, power, stock and available payroll. It remains a scheduled crew rather than a separate persistent census.

Select materials or life-support supplies and charter 1–100 units from the active settlement. The order removes the real city stock, transfers the cargo and freight payment from the station account to the supplier, and schedules the existing campaign flight duration for the origin world. Cargo previously launched into Earth orbital stock can also be collected with a 60-tick transfer. Each commissioned powered dock desk provides one berth. Arrived ships wait for a berth and unload over two 60-tick steps. The campaign advances this process even while the deck is closed. Cargo is deposited once, and the queue is capped at 16 pending shipments. Available source stock, accepted shipments, received and consumed stock, daily demand and the account's operating costs are reported in Logistics.

Snapshot v27 appends the operations ledger and queue to the station record. Version 26 remains the layout-only station format. Transfers, source stock, spending, delivery, consumption and replay are covered by the station Wasm and native regression tests. The operational model uses combined life-support packages, and charter flights use direct payment and existing flight times. Staffed launch-pad projects still support the original campaign missions. Staffed research consoles convert one delivered material per assigned researcher per day into one data unit while payroll and life support are available. Sell data into the active city research program for 250 credits per unit and 180 research ticks, subject to the remaining campaign research demand and city funds. The sale conserves campaign funds and consumes the data once. Detailed resource networks, physical passenger manifests, cargo routing within the station, other staffed production, and full station construction portfolio integration remain open.


### Vertical construction

Use **Add deck** after the current starter level commissions. The assessed lift and four gallery wings cost 18,000 credits and 108 material units. Up to three stacked decks are available in this implementation. New wings remain locked until the 40-tick assembly completes, then provide 128 free construction cells. The deck selector and the core lift buttons navigate between actual floor layouts, including each floor's independently placed facilities and extensions. All floors use the station's single revision, clock, account, commissioned service capacity, powered berth pool and crew target. The initial power allowance is counted once across the station. Crew slots are distributed round-robin among commissioned beds on each deck, and local shift routes and research staffing use that allocation. Arbitrary branching hull topology remains open. The implementation below adds cross-deck trips, deck pressure isolation and an exterior driven by commissioned hulls.

Snapshot v28 appends the extra deck layouts while preserving v26 single-deck saves and v27 operations-account saves. Tests exercise commissioning, phase gating, shared funding and utility limits, crew allocation, navigation and restoration. The lift has a matching voxel footprint on each floor. The renderer switches its sparse floor mask and furniture geometry to the selected deck.

### Lift routing, pressure safety and orbital continuity

The shared crew roster assigns homes across commissioned safe decks and chooses destinations from the station-wide workplace, meal and clinic catalogs. A trip to another floor follows the existing aisle graph to a common lift landing, spends 20 ticks per floor in the sealed shaft, then follows the destination deck's aisle graph. The render report includes the current floor, exact movement segment and home/work/destination floor and facility names. Each crew member appears on a single floor at a time. Shift inspection follows the selected crew ID to its current floor. Research production uses those same workplace assignments.

Each deck forms one independently isolatable pressure zone. Its bulkheads connect to a sealed lift shaft. Pressure starts at 100 kPa and a leaking zone loses 12 kPa per 60-tick interval. Automatic isolation occurs below 70 kPa. Isolated rooms, beds, electrical equipment, water and air capacity and powered berths stop contributing to station operations. Crew duty assignments are recomputed across safe beds and show the resulting unavailable capacity. The shift is a scheduled roster, with no persistent injury or evacuation census. A repair costs 1,200 credits and four construction materials and takes 120 ticks. After the seal passes, powered emergency service restores 10 kPa per interval; the player can reopen bulkheads at 90 kPa. The pressure panel offers an emergency drill using the same simulation and funding rules as deterministic natural incidents after 30 days of station operation.

Snapshot v29 appends the pressure record while retaining v26–v28 loading. The orbital map uses the authoritative hull origins, directions, lengths, passage bounds, floor indices, commissioning and pressure states. The original detailed station remains the pre-launch exterior preview; after launch, the visible exterior is generated from the actual station topology, including newly commissioned hulls, stacked decks, solar hardware and warning lights. No rebuild occurs solely for a change in the campaign clock. Per-hull pressure valves, fully persistent residents and emergency rescue crews, exterior room-level damage, and multi-station transport queues remain follow-on work.

The route search uses integer adjacency and contiguous predecessor storage while preserving ordered breadth-first traversal. A fixed seed 1842 release-Wasm fixture with 38 modules, two decks and 40 report requests per staffing target is available in `bench/station-routing-bench.mjs`. Sequential local Node measurements after the other test jobs stopped compared the same feature build before and after the route-search change. At 12 crew, p50/p95 report time fell from 6.50/8.48 ms to 1.25/1.56 ms. At 64 crew, it fell from 41.34/42.63 ms to 2.81/3.20 ms. These are complete station report timings, including route generation and decoding, rather than frame-rate or population-tick measurements. The 100/300/512-module and 100,000-resident stress profiles remain unmeasured for the station changes.

## Proposed cleanup of duplicate station models

### Current implementation audit

| View | Current source | Finding |
| --- | --- | --- |
| Pre-launch orbital map and inspection | `src/universal-map/orbital-station.ts`, fixed geometry branches | The authored circular ring, tubes and solar arrays exist independently of the deck layout. The atlas also has a separate simplified version of this fixed geometry. |
| Launched orbital map and inspection | `Station::exterior` in `crates/core/src/station.rs`, layout-driven branch in `orbital-station.ts` | The hull rectangles, passages, floors, commissioning and pressure state are read from the actual station. |
| Construction view | `Station::starter`, `Floor::outline` and `src/universal-map/station-deck.ts` | Before launch, the build view already uses the 34-module starter layout. After launch, it uses the saved hulls, rooms and floor layout. |

`Campaign` contains one persisted `Station`. The visible duplication occurs because `Station::exterior` returns `None` before launch and the orbital renderer substitutes an unrelated authored model. Launch therefore changes the station's shape even though the construction preview already describes the intended hulls. The current orbital renderer has two topology sources, and the HUD and render diagnostics also infer missing preview data from hardcoded defaults.

### Unified model and implementation sequence

1. Make the existing construction layout the canonical station topology. Return its read-only starter exterior from `Station::exterior` before launch using the same `Station::starter(0)` and `Floor::outline` used by the deck preview. Return the actual saved topology after launch. Include an explicit preview flag, module count, floor indices, hull rectangles, passage rectangles, commissioning flags and pressure state. Keep the query free of simulation mutations, crew activation and funding changes.
2. Require the topology report in `orbitalStation`. Remove the fixed circular-ring inspection and atlas geometry branches, along with their exclusively used builders. Both orbital zoom levels will derive their geometry from the same module and passage rectangles, coordinate conversion and exterior hardware attachment rules. Retain the voxel cutaway and its real facility footprints for deck construction.
3. Use the actual report to create or refresh the station mesh in `src/universal-map/map.ts`, including first-load readiness. Preserve the station's world position, orientation, camera transitions and hit target. Replace the hardcoded module and floor diagnostics with reported values. In `main.ts`, label the starter as a launch preview and use the existing construction entry action. Display actual commissioning and isolation status once launched.
4. Keep the current detailed modular exterior art and refine its hull panels, structural braces, airlocks, solar hardware and navigation lights where necessary to retain the visual quality of the original model. Every pressurized structure must correspond to a real deck or connecting passage. Solar panels and external trusses remain visible exterior hardware outside the buildable floor. Reuse the merged geometry, floor mask, shared voxel renderer and existing camera-local furnishing cache. The large station's openings must remain vacuum.
5. Preserve the current launch cost, assembly timing, crew roster, station account, logistics, research, deck navigation, pressure isolation and expansion commands. Existing saves with older four-wing layouts or later ring extensions continue to render their own topology. The cleanup requires no new snapshot schema. Older player-built layouts must never be replaced with the current starter during loading.

### Acceptance and verification

| Scenario | Expected result |
| --- | --- |
| New game, atlas, orbital inspection and construction preview | All views describe the same 34-module starter and the same ring openings, hull arrangement and passage footprint. Previewing is free and creates no commissioned station. |
| Launch and assembly | The footprint stays identical across the launch boundary. Commissioning changes the visual construction state and building access at the existing authoritative tick. Funds and materials are charged once. |
| Build facility, extend hull, add deck | The voxel editor retains its wide corridors and construction bays. Module counts, hull extents and deck stacks agree with the exterior, including after closing and reopening the editor. |
| Emergency and repair | The exterior and shared station HUD reflect the actual affected deck, isolation and restoration. |
| Load old and current saves | Original hull IDs, geometry, rooms, balances, crews and projects restore without adding free modules or losing player-built structures. |
| Zoom performance | Compare the same seed, station, camera and release build before and after. Check atlas and detailed geometry counts, frame p50/p95, memory and mesh rebuilds. Navigation-lamp animation and unchanged campaign reports must not rebuild the static hull mesh. |

Update `bench/orbital-station.test.mjs` to test the single topology-driven renderer at atlas and inspection scales. Update `bench/campaign.test.mjs` to compare the preview and launched exterior to `station_deck`, verify preview queries have no side effects, and retain the commissioning, multi-deck and pressure replay assertions. Extend the existing `bench/orbital-station-browser.mjs` workflow to inspect and capture the same station across preview, launch, construction, expansion and save restoration. Use the local server on port 5194 and inspect the rendered views. Run the applicable Rust, Wasm, lint and build checks before delivery.

Status: source and call-site review based on `29f9921`. The unified model and camera changes described below are implemented and verified.

### Bidirectional zoom and camera continuity

The existing wheel path traverses the system view, orbital inspection and deck editor. It uses the shared atlas interpolation between zoom 3 and 2, an inspection floor of 1.55, and a separate deck dialog entered on another inward wheel event. The deck uses its own cursor-centered zoom between 0.05 and 5 and closes on an outward wheel event at its minimum. The following findings expand the cleanup scope.

| Current behavior | Required correction |
| --- | --- |
| System and inspection instantiate their own geometry at scales 0.045 and 1. The fixed-model preview has separate shapes, and the launched model switches to the actual rectangular ring. | Use one station topology and stable hull IDs at every scale. Select geometric detail by projected size, retain the same hull bounds and connection points, and remove the fixed preview geometry. |
| `UniversalMap.update` replaces a changed mesh without copying its `userData.body`. `renderDescent` relies on that metadata to hide the parent station while drawing the detailed child. This can leave overlapping station meshes during fractional zoom after construction. | Assign station identity on every creation or replacement and explicitly hide the parent station by its scene reference. Render exactly one visible station during the inspection-to-system handoff, including rapid reversals, commissioning and mesh replacement. Preserve orbital anchor, orientation and parent ownership. |
| Inspection camera distance uses the geometry's bounding-sphere radius, then looks at the origin. Larger or asymmetric extensions can move the actual bounds away from that origin. | Calculate a shared stable core anchor and topology-derived visual bounds, including all decks and exterior equipment. Frame the complete station at overview zoom within the usable viewport. Preserve the selected local target while zoomed closely and adjust framing smoothly when bounds change. |
| The deck dialog opens at a fresh fit and resets `desiredDeck` to zero each time. Exiting by wheel closes the dialog without passing a deck focus or return transform to the orbital camera. The fitting minimum (0.045) differs from the wheel minimum (0.05). | Pass a station-local focus, selected deck and camera return state through the handoff. Map the focused exterior hull to its corresponding cutaway footprint. On outward scrolling, restore the exterior focus and continue through system zoom. Re-enter the same valid floor and location. Make the deck's overview fit and zoom-out threshold agree. |
| The orbital map handles wheel `deltaMode`, whereas the deck wheel handler uses raw deltas. Fast or reversed gestures can reach the entry threshold before the camera settles; scroll events during loading have no explicit shared handoff state. | Normalize wheel input in both views. Use a single reversible transition state with bounded input accumulation, one entry/exit per crossing, readiness checks and cancellation on direction reversal. Retain button, keyboard, drag, wheel and touchpad navigation. |

#### Intended zoom sequence

| View | Visual detail and behavior |
| --- | --- |
| Galaxy and sector | Existing system markers and navigation. |
| Star system and Terra approach | One small station at its real orbital position and consistent planet-relative scale. Low-detail hulls, ring openings and solar arrays remain recognizable. The station can be targeted by wheel, label or direct selection. |
| Station overview | The same station fills the available view, with complete connected hulls, decks, exterior structures and lights. Rotate around the station and zoom toward an individual module. |
| Hull inspection | Higher detail for the chosen module and adjacent passages. Preserve hull position throughout the camera transition. When the user crosses into build view, reveal the matching voxel cutaway around that module. |
| Deck construction | The existing isometric building map, wide corridors, furniture, crews and build controls. Zoom from the whole station to individual build cells and facilities. Fit remains available on demand. |
| Return to orbit | Scroll outward across the deck overview boundary, restore the corresponding exterior camera, and continue outward to Terra and the star system. Each reverse crossing preserves the selected station, deck focus and simulation state. |

#### Zoom regression coverage

Extend the existing browser workflow with fractional samples between system and inspection (2.25, 2.50 and 2.75), each stable endpoint, the inspection-to-cutaway threshold, deck-to-inspection wheel exit and re-entry. Instrument the actual number of visible station instances, topology signature, renderer detail tier, target hull/deck, camera focus and mesh generation count. Assert continuity in both directions, including after launch, hull expansion, adding a deck, pressure changes and profile restoration. Capture intermediate rendered frames and inspect the station's silhouette, focus, overlapping hulls, clipping, solar hardware and floor-mask transparency. Exercise rapid inward/outward wheel reversals, small touchpad deltas, large wheel steps, pointer over a moving label, several viewport sizes and a second-floor return. Check that opening and closing the deck repeatedly disposes only obsolete geometry and does not reset the simulation or rebuild static terrain on every scroll. Record comparable frame measurements in the same release-build workload.

#### Current browser verification

Before implementation, the existing `node bench/orbital-station-browser.mjs` scenario passed on the local Vite server (port 5194) using the staged Wasm, seed 1842 and a 1440×980 Chrome viewport. It exercised inspection, rotation, entry into the deck, construction, two-deck operations, return to orbit, zoom reversal between inspection and system, and selection of the station near Terra. Captured frames confirmed the circular exterior before launch, the rectangular 34-module cutaway, the live 41-module two-deck exterior, and its small silhouette beside Terra. At that point the functional test lacked drawn-instance counts during fractional transitions and camera continuity checks across the cutaway. Source inspection identified the metadata loss and deck focus reset. The expanded regression coverage below supersedes that baseline.

#### Implemented model and verification

The exterior report now derives from the same starter and floor outline as the construction preview, with a read-only preview flag. The single layout-driven mesh builder replaces both fixed exterior geometry branches. Construction-state colors, bulkheads, structural braces, service pipes, solar arrays and lamps use the real hull and passage bounds. The preview and launch assembly occupy the same pressurized footprint. The atlas and inspection meshes are cached at their respective scales, and the transition temporarily borrows the atlas geometry when the projected size is below 115 pixels. The parent station is explicitly hidden while the selected child is drawn. The shared station renderer reports the visible instance count, triangle count, level of detail, module count and mesh generation count for browser verification.

Inspection frames the current station bounds and targets a selected deck-local hull or passage. An inward wheel crossing opens the actual voxel cutaway at that location, after reaching the inspection threshold. The deck restores its last valid level and camera focus on entry, normalizes wheel deltas, fits the entire current deck at its outward boundary, and returns the selected deck-local focus to orbital inspection. Reversing while entry is pending or the report is loading cancels it. The modal fades in after the report, with reduced-motion support. Optional validated camera focus is included in existing profile view metadata. No binary snapshot schema change was required.

Verification passed on the local source and release Wasm:

- `cargo test --locked`: 68 passed, one ignored benchmark. `cargo clippy --all-targets -- -D warnings` passed.
- `npm run unit`: 171 passed, including authoritative preview rectangle correspondence, side-effect-free repeated preview reads, launch accounting, multi-deck pressure and snapshot replay, and camera metadata validation.
- `npm run lint` and `npm run build` passed. Vite reported its existing large-chunk warning.
- `node bench/orbital-station-browser.mjs` passed against port 5194 at 1440×980 and 1024×768. The workflow verified one visible station and the correct layout before launch, constructed 41 modules across two decks, checked LOD at fractional zoom 2.25, 2.50 and 2.75, reversed zoom without rebuilding the warm geometry, selected the station directly near Terra, entered and exited construction using the wheel, retained the upper deck on re-entry, and restored it after profile autosave and reload. Rendered capture frames were inspected at the exterior, orbital, transitional and construction scales.

An isolated Chrome WebGL comparison used the same real 34-module seed-1842 layout and 1440×980 viewport for the old and new exterior renderers, with 60 measured frames per case after five warm-up frames. At distant fractional zoom, the old overlapping atlas and inspection geometry submitted 33,720 triangles in 11 draws, and the new atlas-only handoff submitted 1,116 triangles in one draw. Synchronous render p50/p95 was 0.30/1.10 ms before and 0.20/0.70 ms after. Inspection geometry increased from 32,604 to 34,236 triangles for the additional bulkhead details, retaining ten draws. Its synchronous render p50/p95 was 0.20/1.20 ms before and 0.20/0.60 ms after. Frame interval p50/p95 was 16.7/16.8 ms for all four cases. These are isolated exterior measurements on the local Chrome renderer, rather than whole-game station simulation or a large-station GPU stress benchmark. The larger station and 100,000-resident stress workloads remain outside this cleanup's measured coverage.
