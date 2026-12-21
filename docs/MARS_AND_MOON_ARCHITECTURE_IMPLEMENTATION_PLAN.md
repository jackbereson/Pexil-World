# Mars and Moon Architecture Packs — Implementation Plan

## 1. Goal and scope

Deliver two complete, planet-specific construction catalogs for Pexil World, using the approved concept images as the art direction. Mars receives a desert habitat architecture and the Moon receives a vacuum habitat architecture. Both support the same city-building functions and progression as the existing Terra catalog, from the initial settlement to a metropolis.

| Mars — desert habitat | Moon — vacuum habitat |
|---|---|
| ![Mars concept](../concepts/planet/mars-desert-city-concept.png) | ![Moon concept](../concepts/planet/airless-lunar-city-concept.png) |
| Angled, terraced regolith-concrete buildings, recessed windows, shade structures, protected greenhouse corridors and cooling infrastructure. | Rounded pressure vessels, reinforced domes, radial habitats, airlocks, connected pressure tubes, oxygen tanks and radiators. |

**Delivery target:** two complete packs, each containing 185 constructible counterparts and two environment-appropriate Sandbox terrain counterparts. That is 370 new building designs and four terrain designs, or 374 new catalog presentation entries. Each pack also covers the existing ordinary density/facility thumbnails and procedural variants. Keep the current 187 logical catalog identities and their actual functions, with a separate environmental presentation identity attached to each commissioned design. The combined target is 561 world-specific catalog presentations including Terra.

This is a proposed implementation. The two images are design references. Existing campaign settlements on Terra, Mars, Moon, Tide Garden and Stone Ring, and their current constraints, are the starting point. Expanding settlement eligibility to thousands of surveyed planets is outside this pack's delivery scope. The environment model should support that extension.

## 2. Current implementation and source of truth

The working-tree inventory in [architecture-catalog.json](../src/architecture-catalog.json) contains 187 entries (IDs 0–186). The paired [architecture-requirements.json](../src/architecture-requirements.json) has 116 shared-role entries, 69 specialized operations and two Sandbox terrain entries. Twelve ordinary designs per era already cover four development stages, and two additional utility designs are assigned to Settlement.

- [architecture.rs](../crates/core/src/architecture.rs) owns catalog-driven design validation, footprint, progression and voxel recipes. [urban_architecture.rs](../crates/core/src/urban_architecture.rs) and [buildings.rs](../crates/core/src/buildings.rs) select and build ordinary architecture.
- [management.rs](../crates/core/src/management.rs) validates funded placement, development and commissioning. [specialized.rs](../crates/core/src/specialized.rs) and its domain modules own operations. The [specialized architecture plan](SPECIALIZED_ARCHITECTURE_IMPLEMENTATION_PLAN.md) defines individual functional acceptance.
- [campaign.rs](../crates/core/src/campaign.rs) owns world identity and settlement founding, finite orbital stock, species licensing and aggregate colony life support. Mars and Moon already have crater terrain and distinct world identifiers. Existing city environmental identity is available through the managed city's event-world state. Detailed pressure and thermal network simulation is a proposed extension.
- [architectures.ts](../src/architectures.ts), [world.ts](../src/world.ts), [city.ts](../city.ts), [tiles.ts](../src/tiles.ts), geometry workers and [surface-materials.ts](../src/surface-materials.ts) own catalog presentation, local geometry and environment finish. The universal map's settlement footprint view derives from the active campaign.
- The [simulation progress](CITY_SIMULATION_PROGRESS.md), [urban layout progress](URBAN_LAYOUT_PROGRESS.md), [planetary design](PLANETARY_4X.md) and [urban layout implementation plan](URBAN_LAYOUT_AND_EXPANSION_IMPLEMENTATION_PLAN.md) provide current constraints and earlier implementation context.

### Catalog capacity by role

| Existing constructible role | Terra | Mars target | Moon target |
|---|---:|---:|---:|
| Residential | 35 | 35 | 35 |
| Employment / commerce / civic / transport | 51 | 51 | 51 |
| Industry | 15 | 15 | 15 |
| Logistics | 8 | 8 | 8 |
| Research | 4 | 4 | 4 |
| Spaceport | 2 | 2 | 2 |
| Life support | 2 | 2 | 2 |
| Power | 7 | 7 | 7 |
| Water | 3 | 3 | 3 |
| School | 7 | 7 | 7 |
| Clinic | 5 | 5 | 5 |
| Fire | 2 | 2 | 2 |
| Police | 2 | 2 | 2 |
| Park / visitor services | 40 | 40 | 40 |
| Waste | 2 | 2 | 2 |
| **Constructible total** | **185** | **185** | **185** |
| Sandbox terrain | 2 | 2 | 2 |
| **Catalog total** | **187** | **187** | **187** |

The full per-ID design brief in Appendix A is the production and QA checklist. Each counterpart retains a corresponding reference ID, family, capacity baseline, footprint, campus components, specialization and unlock tier. Environmental substitutions must preserve the corresponding player's service goal with an actual compatible mechanic.

## 3. Art direction and geometry rules

### Mars desert habitat

- Shape language: trapezoid sections, buttressed corners, stacked terraces, thick inclined external shells, broad bases, recessed bands of windows and protected entry vestibules. High-density designs become layered arcologies.
- Materials: sintered regolith earth tones, sandstone ceramic, cream insulation, charcoal service panels, amber shading fins, cyan/teal pressure glazing. Dust accumulation is concentrated on horizontal ledges and windward surfaces.
- Environmental modules: airlocks, roof heat exchangers, dust filters, radiator fins, sealed atria, glazed hydroponic tunnels, water tanks and service ducts.
- City fabric: shaded enclosed walking routes, paved service streets for protected vehicles, greenhouse parks and shielded civic plazas. Use terrain relief and dust-safe industrial compounds.
- State visuals: normal operation shows restrained warm/cyan lights, dusty wear and service shutters. Cooling or oxygen shortages dim affected habitable buildings and activate visible emergency markers.

### Lunar vacuum habitat

- Shape language: ring-shaped complexes, polygonal domes, cylindrical pressure modules, thick ribbed shells, segmented glazing, regolith berms and radial clusters. Connect inhabited components via sealed vestibules and pressure tubes.
- Materials: white ceramic/titanium, graphite radiation shielding, gray native regolith, electric cyan glazing and yellow safety markings. Hard sunlight and deep shadow emphasize curvature and seams.
- Environmental modules: pressure-zone doors, oxygen tanks, electrolyzers, radiators, suit-locks, protected rover ports, buried habitat access, dust-control hardware and shielded solar power installations.
- City fabric: modular sealed pedestrian corridors and enclosed transit platforms, external robotic freight lanes and service tracks. Public space, water and plants exist inside protected volumes.
- State visuals: pressure doors and service status lamps reflect actual operation. Depleted or isolated habitats dim, seal affected doors and expose clearly marked service or emergency access.

Mars is a thin-atmosphere arid-world art style with dust, radiation and thermal extremes. It is also unbreathable without life support. The concept's warm palette represents the requested desert aesthetic and does not imply Earth-like breathable air. The vacuum pack models airless environments with the same survival systems and stricter separation between habitable interiors and exterior travel.

### Development-stage silhouettes

| Stage | Mars | Moon |
|---|---|---|
| Settlement | Small insulated shelters, single-room greenhouse modules, regolith workshops, starter school and clinic. | Compact pressure pods, simple airlocks, emergency clinic, rover garage and oxygen storage. |
| Town | Terraced apartment blocks, sheltered shopping streets, modular factories and municipal greenhouse facilities. | Linked cylindrical neighborhoods, small dome markets, sealed station hubs, pressure-protected public facilities. |
| City | Multi-level arcologies, shaded commercial complexes, dust-isolated production campus and civic courts. | Radial habitat clusters, stacked pressure rings, underground logistics and larger interconnected civic domes. |
| Metropolis | Monumental pyramid and canyon arcologies, layered transit corridors, enclosed botanical civic landmarks. | Mega-dome civic center, distributed ring neighborhoods, radiation-shielded high-capacity habitats and pressure transit interchanges. |

Maintain the current 1×1 through multi-parcel footprint constraints, roads and setbacks. Design distinctive silhouettes at both voxel LODs. Each ordinary counterpart needs at least four seeded visual variations, with meaningful differences in roofs, entrances, massing and equipment. Reuse existing voxel primitives for shells, rings, polygonal section, arch and roof generation. Introduce pack-specific geometry recipes and small reusable material/structural primitives. Normalize scale to existing parcel units and height budgets. Large campuses use deterministic component indices, matching entrances and continuous enclosed connections at component boundaries.

Every design must have a coherent daytime, nighttime, unoccupied, under-construction, damaged, repaired and commissioned appearance. Any smoke, dust, steam or light effect needs a corresponding valid world, building operation and state. No open-air foliage, fountains or building exhaust that implies combustion in vacuum. Indoor vegetation, water, recreation and manufacturing remain functional where their actual required resources are available.

## 4. Architecture and simulation integration

### Authoritative environmental selection

Add a compact Rust environment profile describing atmosphere, breathable air, habitat enclosure, dust/thermal exposure and surface water constraints. Map the campaign world (Mars or Moon) to the corresponding pack on founding. Terra uses its established catalog presentation. Tie the choice to the city identity so navigating a planet or switching the camera cannot unintentionally change the active city's building set. Derive the same profile for initial construction, terrain sandbox fixtures and future surveyed planet classifications. Keep body identity separate from species, UI theme and development era.

### Stable catalog and visual data

- Preserve IDs 0–186 as canonical function IDs. Add a complete environmental variant table keyed by pack plus canonical design ID, including display name, unique recipe, height, component mapping, material treatment and environment requirements. Validate both the base catalog and each pack against the same ID set.
- Persist the commissioned pack/variant where needed for historical rendering and migration. Derive defaults from the city environment for generated architecture. Keep a deliberate compatibility path for legacy commissioned colony buildings and approved/planned projects. Existing imported Sandbox layouts use Terra when no pack is stored.
- Use separate render identity fields or a validated recipe handle. Audit render-kind bounds, integer ABI widths, packed city footprint cells, thumbnail paths, cache keys and serialized lot representations before expanding recipe space. Include environment identity in geometry jobs and results, worker cache keys, previews, construction overlays and city/region footprint presentation. Reject stale acknowledgements after settlement switching.
- Maintain the current role/design prerequisites and stage unlocks through the existing Rust placement and assessment paths. Automatically select the correct counterpart for zoning, growth, generated cities, direct placement, district preferences, upgrades, inherited density levels and specialized campuses.
- Verify the complete variant table at launch/build time for missing entries, component counts, valid recipe bounds, compatible footprints and operations. A missing or unsupported managed counterpart is an error with an actionable message; QA should catch it before release.

### Environmental operation

First preserve the aggregate existing colony life-support loop during the first vertical slice. Introduce a staged, authoritative habitat network only after the geometry and catalog integration is verified.

- Mars settlement resources: delivered oxygen/life-support kits, power, water and actual recycling. Additional pressure-compatible shelter, cooling, dust-filter upkeep and safe mobility handle arid and thermal extremes.
- Moon settlement resources: the same finite supply loop plus commissioned pressure corridors and oxygen management, safe airlock access, thermal control and power reliability. Habitable interior paths must work before residents enter or receive service in a district.
- Distinguish construction and operation requirements. Exterior infrastructure, depots and unoccupied equipment can be built in raw terrain. Occupancy, staffing, visitor services and indoor pedestrian trips require a viable connected habitat and actual available life support.
- Represent pressure connectivity with commissioned network links and bounded district/structure nodes. Reuse the street graph, route endpoints and explicit service reachability. Use existing electricity/water allocation and stocks. Compute network changes on commissioning, demolition, damage, repair or relevant connection changes. Aggregate resource demand by connected district and capacity, avoiding per-resident fluid simulation.
- Ensure facilities can be commissioned in bootstrap order: landing supplies, power, water storage, oxygen/life support, shelter and linked access, followed by residents/jobs and full municipal services. Provide initial funded construction and finite delivered supplies through the existing campaign founding workflow. Demonstrate a viable 12×12 settlement without a circular dependency.
- Report real oxygen production/consumption/storage, pressure connectivity and thermal protection status to the HUD and Buildings requirements panel. A shortage restricts actual supported residents, facility staffing or visits as appropriate, and uses the existing event and repair workflows. Reserve stock and power deterministically. Preserve conservation, shared campaign clock and offscreen city simulation.

### Environmental substitutions for geographical operations

The current specialized operation set requires some conditions absent from Mars and Moon. Each counterpart must retain an equivalent service, transport or production outcome through actual state and finite resource flows. Keep the original operation identifiers for Terra. Add a validated environmental operation selection within existing specialized domain modules where a counterpart needs different requirements.

| Base IDs or functions | Mars implementation | Moon implementation |
|---|---|---|
| 028 Skyport, 063 Shuttle Dock, 077 Airship Dock | Protected ground shuttle or rocket-assisted terminal with real compatible routes and fuel/power allocation. | Pressurized rover or vacuum-compatible shuttle terminal with compatible endpoints, real passengers/cargo and finite energy. |
| 032 Cloud Lighthouse | Dust-navigation beacon supporting actual surface or shuttle routes. | Surface navigation and landing beacon supporting actual vacuum-compatible routes. |
| 031 Rain Column | Extract surveyed ice or atmospheric moisture when available, with finite source and power demand. | Surveyed ice extraction and recovery, with finite stock, power demand and water delivery. |
| 055 Tidal Gate | Dust/flow containment barrier protecting eligible terrain or enclosed industrial water loop. | Pressure-isolation barrier protecting a commissioned pressure zone. |
| 075 Cable Car, 076 Street Lift, 128 Walkway | Enclosed cable cabins and pressure-compatible pedestrian links; endpoints and clearance validated. | Sealed lift/cable cabins and pressure-compatible tube connections, with legal access levels and endpoints. |
| 079 Cross River Tunnel, 027/073/074 crossings | Sealed grade-separated canyon or service-corridor crossings. | Shielded trench/tube crossings with real reconnection and pressure continuity. |
| 111 Ferry Dock | Sealed surface shuttle over dry terrain using the existing timed transport model. | Pressurized rover shuttle with actual compatible terminals and timed route. |
| 113 Cascade Dam | Reservoir and closed-loop water buffering supplied by actual delivered/extracted water. | Shielded cistern and water reclamation distribution with finite replenishment. |
| 115 Floating Farm, 144 Family Farm, 181 Biotech | Enclosed hydroponic or protected regolith growing cycle. | Pressurized hydroponic growing modules. |
| 059 Snow Resort, 094 Baths, 114 Aquarium | Sealed conditioned recreation, finite water and energy, real visits. | Sealed pressure-controlled recreation with finite water/energy and real visits. |
| 067 Weather Observatory | Dust and thermal risk observations from actual environmental state. | Radiation/thermal and micrometeorite risk observations from actual modeled telemetry. |
| 105 Deep Mine | Surveyed mineral extraction with finite deposits. | Shielded mining or robotic excavation with finite deposits. |
| 106 Turbine Garden, solar facilities | Solar or appropriate closed-loop thermal generation, finite actual output. | Solar or appropriate stored/thermal generation, including power shortfalls. |
| All other specialized facilities | Retain validated economic, civic, service, industrial and transit outcomes with protected access and resource prerequisites. | Same functional outcome with vacuum-compatible access, staff and equipment prerequisites. |

If a substitute requires an unfinished mechanic, track it as pending until a complete operational test passes. A valid visual model alone cannot satisfy functional parity. Use the [existing specialized architecture acceptance criteria](SPECIALIZED_ARCHITECTURE_IMPLEMENTATION_PLAN.md) for all 69 specialized counterparts per pack.

## 5. Player workflow and UI

1. Found Mars or Moon through the normal campaign survey, orbital supply and funded founding flow. Show the assigned architecture pack and its environmental prerequisites in the founding summary.
2. Buildings opens with that world's 187-entry presentation catalog, preserving existing categories, name and concept-ID search, stage filters, facility requirements and locked-state explanations. Show native world-specific names, actual thumbnails and service-equivalent roles. In managed play, expose buildable variants appropriate for the current world.
3. The initial district assistant proposes a viable habitat bootstrap using the pack's facilities. Follow ordinary zoning and district workflows to create the corresponding residential, commercial and industrial buildings automatically.
4. Direct placement, preview, rotation, campus reservation, commissioning, replacement, upgrades, repairs and demolition use the same pack. All views identify actual operational blockers and preserve the family's existing capacity/role accounting.
5. Make the two concept images available as the Mars and Moon background art in relevant world/founding selection and architecture-pack preview contexts. Keep generated thumbnails sourced from the actual runtime meshes.
6. Add an explicit environment choice to Sandbox for independent catalog previews, density generators, saving/loading and placement reviews. Retain ordinary Terra as the existing default.
7. Preserve clock, construction progress, residents, inventory, shipments and existing camera navigation while switching between Terra, Mars and Moon.

## 6. Implementation roadmap

| Phase | Work | Exit criterion |
|---|---|---|
| P0 — Inventory and contracts | Freeze the 187-ID reference matrix, requirements, geometry constraints, environmental rules and save migration policy. Audit render ABI and cache keys. | Complete two-pack mapping and checked role/operation/footprint parity. |
| P1 — Vertical slice | Implement authoritative pack selection and twelve representative counterparts per world: housing, market, workshop, freight, power, water, life support, school, clinic, emergency response, enclosed park and research. Hook founding, zoning, direct placement, display, construction and thumbnails. | Found Mars and Moon in normal campaign, commission starter buildings, reach viable occupancy and restore a snapshot. |
| P2 — Ordinary eras and core utilities | Produce the 50 IDs 137–186 for each pack plus remaining legacy municipal facilities and 26 density/facility preview slots per pack. Complete seeded tier selection, variants and district preferences. | All four eras render correctly in both worlds. Ordinary growth produces the correct geometry automatically. |
| P3 — Full building catalog | Produce all remaining reference IDs, campuses, iconic landmarks, recreation, commerce, industrial, research and transport designs. Implement planet-specific palettes, animated details and Sandbox terrain substitutes. | 187 distinct valid designs per pack, including the two terrain entries, rendered thumbnails and fixed-seed gallery. |
| P4 — Life support and service parity | Commission habitat links and safe transport, integrate resource allocation, environmental operation substitutions, specialized domain behavior, outages and emergency response. Deliver every specialized operation with real tests. | A viable colony reaches each stage, all applicable base roles work, and all 69 specialized counterpart outcomes per pack are verified. |
| P5 — Integration and release QA | Validate legacy save migration, cross-city continuity, campaign logistics, full catalog coverage, scope-safe construction rejection, browser visual/performance checks and documentation. | Acceptance gates below pass with evidence. |

Phases are dependency-ordered. P2 and P3 geometry production can follow the established recipe pattern while P4 domain implementation proceeds after the P1 contract is stable. Art production completes only when every row in Appendix A has an actual usable recipe and thumbnail.

## 7. Technical acceptance and verification

| Area | Required evidence |
|---|---|
| Complete inventory | Automated catalog validation proves exact IDs 0–186 in Terra, Mars and Moon, all 15 constructible roles, 69 specialized counterparts per pack, two terrain entries per pack, all footprints and stage requirements. No duplicate or missing recipe/thumbnail identity where uniqueness is required. |
| Geometry | Render every counterpart through the real voxel mesh at both LODs. Validate deterministic meshes, index/vertex bounds, parcel limits, all multi-parcel component maps, four seeded variants of ordinary designs, day/night and construction/condition appearance. Capture contact sheets and representative close-ups at fixed camera/seed. |
| Gameplay | Found both worlds using normal campaign commands and delivered resources. On each world test a zoning-generated city and direct placement of each role, stage gates, all specialized operations, invalid/blocked placement and atomic rejection, campus construction and rollback/cancel. |
| Environmental conditions | Mars dust/thermal response and finite life support; Moon pressure connectivity and no exterior pedestrian path; both show actual power/water/oxygen shortages, isolated facilities, safe travel, recovery and repaired operations. Test disconnected routes and resource exhaustion, then restore supply. |
| Persistence | Load supported v1 Sandbox layouts and v2 full-state snapshots, including existing colonies. Test mid-construction, mid-trip, mid-delivery, outage and multiple-city replay. Compare authoritative state, stable IDs, balances and stocks before/after. |
| Browser | Use existing architecture, architecture-era, planetary, orbital, campaign, construction and specialized mobility browser scenarios plus dedicated planet-pack scenarios on port 5194. Inspect fixed-seed rendered screenshots for both packs and log runtime errors. |
| Performance | Fresh release Wasm baseline and comparable 12×12/32×32 scenes, 64×64/128×128 scaling and 100,000 residents over 3,600 ticks where routing/simulation changes apply. Measure p50/p95 tick, FPS, memory, mesh/cache size and snapshot size. Maintain 10 Hz scheduling, viewport culling/LOD, bounded worker/GPU batches and roughly 60 FPS baseline, with p95 road-editor tick target below 10 ms and documented provisional 15% comparable hybrid tick budget. |
| Build and docs | Run cargo test, cargo clippy --all-targets -- -D warnings, npm run unit, npm run lint and npm run build; run relevant browser scenarios. Update README, simulation progress, planetary and architecture progress with observed results. Review diff and graph index. |

## 8. Decision log and dependencies

- Per-design counterpart coverage is stricter than role-only coverage, ensuring Mars and Moon players have the full breadth of the current city catalog. Functional parity remains measurable even when a geographical operation needs an alternate implementation.
- A common logical catalog with distinct presentation and environmental operation data avoids duplicating city economy, construction, role validation and requirements. Unique variants, names and silhouettes satisfy the approved concepts.
- Existing world founding and species requirements remain the gameplay entry point for this work. Future landable planet classes can opt into the appropriate profile using their authoritative atmosphere/habitability properties.
- The plan proposes pressure connectivity and bounded district-level thermal/life-support extensions because the imagery implies protected living spaces. Exact balancing coefficients and stage-specific environmental costs must be set through deterministic gameplay tuning. Freeze those values with the P1/P4 acceptance fixtures.
- The current implementation and worktree evolve concurrently. Recheck catalog counts and test status at kickoff and reconcile any new base IDs into both packs before declaring delivery complete.

## Appendix A — Complete counterpart production checklist

The following table assigns a distinct initial design brief for each catalog ID. Names are proposed English player-facing titles. The base role and specialization are copied from the current catalog; the original footprint, tier and capacity remain reference contracts. Environmental substitutions in Section 4 govern incompatible operation prerequisites. All entries are planned.

| ID | Existing design | Role or specialized operation | Mars counterpart | Moon counterpart |
|---:|---|---|---|---|
| 000 | Habitat | residential | Regolith Habitat | Pressure Pod Habitat |
| 001 | Market | employment | Dust-Shielded Market | Dome Market |
| 002 | Biosphere | life support | Desert Biosphere | Oxygen Biosphere |
| 003 | Refinery | refinery | Ceramic Refinery | Vacuum Refinery |
| 004 | Observatory | research | Canyon Observatory | Crater Observatory |
| 005 | Terraces | residential | Shielded Terrace Homes | Ring Terrace Homes |
| 006 | Solar farm | power | Desert Solar Field | Lunar Solar Array |
| 007 | Relay tower | telecom relay | Dust Relay Mast | Vacuum Relay Mast |
| 008 | Launch pad | spaceport | Regolith Launch Complex | Lunar Landing Complex |
| 009 | Oasis | park | Enclosed Oasis | Garden Dome |
| 010 | Freight depot | logistics | Dustproof Freight Depot | Airlock Freight Depot |
| 011 | Canal & bridge | terrain | Dry Canal Trench and Bridge | Regolith Service Trench and Catwalk |
| 012 | Civic plaza | park | Shaded Civic Atrium | Pressurized Civic Plaza |
| 013 | Skyspire | employment | Canyon Skyspire | Radiation-Shielded Spire |
| 014 | Zenith Needle | employment | Thermal Needle | Oxygen Needle |
| 015 | Cloud Gardens | park | Terrace Conservatory | Elevated Garden Capsule |
| 016 | Titan Gate | park | Monumental Dust Gate | Titan Airlock Gate |
| 017 | Prism Tower | employment | Solar Prism Office | Pressure Prism Office |
| 018 | River branch | terrain | Dry River Branch | Dry Crater Service Branch |
| 019 | Cascade Arcology | residential | Cascade Desert Arcology | Linked Ring Arcology |
| 020 | Halo Exchange | employment | Sunshade Exchange | Halo Pressure Exchange |
| 021 | Vector Twins | employment | Twin Buttress Offices | Twin Capsule Offices |
| 022 | Lotus Crown | employment | Lotus Shade Crown | Lotus Pressure Crown |
| 023 | Helix Labs | research | Dust-Sealed Helix Labs | Vacuum Helix Labs |
| 024 | Solar Sail | power | Reflector Solar Canopy | Tracking Lunar Solar Sail |
| 025 | Capsule Heights | residential | Terraced Capsule Heights | Stacked Pressure Capsules |
| 026 | Bastion | civil defense | Dust Defense Bastion | Radiation Shield Bastion |
| 027 | Arc Bridge | bridge | Enclosed Arc Crossing | Pressure Tube Arc Crossing |
| 028 | Skyport | skyport | Shielded Surface Shuttleport | Vacuum Shuttleport |
| 029 | Pulse Arena | arena | Desert Arena Dome | Pressurized Sports Dome |
| 030 | Eclipse Tower | employment | Eclipse Shade Tower | Eclipse Ring Tower |
| 031 | Rain Column | rain harvesting | Ice Recovery Column | Lunar Ice Extraction Column |
| 032 | Cloud Lighthouse | lighthouse | Dust Navigation Beacon | Landing Navigation Beacon |
| 033 | Strata Tower | employment | Layered Regolith Office | Strata Pressure Office |
| 034 | Fan Office | employment | Fan-Shade Offices | Fan Radiator Offices |
| 035 | Silk Ribbon Tower | employment | Ribbon Canopy Office | Ribbon Tube Office |
| 036 | Balance Block | employment | Balanced Buttress Block | Counterbalanced Pod Block |
| 037 | Piano Keys Tower | employment | Stepped Key Offices | Segmented Capsule Offices |
| 038 | Hollow Diamond Tower | employment | Hollow Desert Diamond | Reinforced Diamond Ring |
| 039 | North Star Relay | telecom relay | Frontier Signal Relay | Crater Signal Relay |
| 040 | Walled City | residential | Walled Desert District | Closed Habitat District |
| 041 | Inverted Pyramid | employment | Inverted Shade Pyramid | Inverted Shielded Dome |
| 042 | Deep Alley Library | library | Canyon Reading Archive | Pressure Archive Library |
| 043 | Wheel Fortress | civil defense | Dust Ring Fortress | Airlock Ring Fortress |
| 044 | Council Hall | council | Terraced Council Hall | Radial Council Dome |
| 045 | Suspended Crossroads | elevated crossing | Sealed Suspended Junction | Elevated Pressure Junction |
| 046 | Vertical Factory | industry | Vertical Regolith Works | Stacked Vacuum Factory |
| 047 | Terraced City | residential | Terraced Desert City | Interlinked Lunar City |
| 048 | Honeycomb Block | residential | Honeycomb Shelter Block | Honeycomb Pressure Block |
| 049 | Sky Rift Garden | park | Rift Conservatory | Rift Garden Dome |
| 050 | Jellyfish Dome | employment | Shade Canopy Exchange | Jellyfish Pressure Exchange |
| 051 | Shell Theatre | theatre | Sandstone Shell Theatre | Shell Theatre Dome |
| 052 | Meteor Dome | planetarium | Meteor Observatory Hall | Meteor Planetarium Dome |
| 053 | Seven Arch Market | employment | Seven Shade Arch Market | Seven Airlock Market |
| 054 | Light Chapel | chapel | Sunbeam Chapel | Starlight Chapel |
| 055 | Tidal Gate | tidal gate | Dust Containment Gate | Pressure Isolation Gate |
| 056 | Triple Bubble Garden | park | Triple Greenhouse Garden | Triple Bubble Conservatory |
| 057 | Batwing Station | rail station | Dustproof Rail Station | Pressure Rail Station |
| 058 | Bronze Drum Dome | festival | Sintered Festival Hall | Bronze Ring Festival Hall |
| 059 | Artificial Snow Roof | snow resort | Desert Snow Pavilion | Cryogenic Recreation Dome |
| 060 | Inverted Island | park | Raised Courtyard Garden | Raised Sealed Garden |
| 061 | Sky Lantern Market | employment | Lantern Canopy Market | Lantern Pod Market |
| 062 | Crescent Hotel | hotel | Crescent Desert Hotel | Crescent Pressure Hotel |
| 063 | Shuttle Dock | shuttle dock | Covered Cargo Shuttle Dock | Airlock Shuttle Dock |
| 064 | Floating Monastery | monastery | Shielded Retreat | Quiet Habitat Retreat |
| 065 | Zero Gravity Concert Hall | concert hall | Low-Gravity Concert Atrium | Low-Gravity Concert Dome |
| 066 | Cloud Filter Station | water | Dust Filter and Water Plant | Water Recovery Plant |
| 067 | Eye of the Storm | weather observatory | Dust Storm Observatory | Radiation and Thermal Observatory |
| 068 | Flock Houses | residential | Clustered Adobe Homes | Clustered Pressure Pods |
| 069 | Zenith Anchor | park | Sunshade Memorial | Orbital Anchor Memorial |
| 070 | Interchange Station | interchange | Enclosed Transit Interchange | Pressurized Transit Interchange |
| 071 | Clock Station | rail station | Desert Clock Station | Lunar Clock Station |
| 072 | Spiral Bus Terminal | bus terminal | Dustproof Shuttle Terminal | Rover Shuttle Terminal |
| 073 | Three Branch Bridge | y bridge | Three-Way Canyon Crossing | Three-Way Pressure Junction |
| 074 | Night Market Bridge | market bridge | Canopy Market Bridge | Tube Market Crossing |
| 075 | Cable Car Station | cable car | Sealed Canyon Cable Station | Pressurized Cable Cabin Station |
| 076 | Vertical Street Lift | vertical lift | Cliff Access Lift | Airlock Access Lift |
| 077 | Airship Dock | airship dock | Shielded Surface Cargo Dock | Vacuum Cargo Shuttle Dock |
| 078 | Fin Charging Station | charging station | Fin-Shaded Charging Station | Radiator Charging Station |
| 079 | Cross River Tunnel | tunnel | Dry Canyon Service Tunnel | Shielded Crater Tunnel |
| 080 | Fan Row Houses | residential | Fan-Shade Row Houses | Fan Pod Row Homes |
| 081 | Lightwell Apartments | residential | Protected Lightwell Apartments | Pressure Lightwell Apartments |
| 082 | Container Street | residential | Regolith Container Street | Modular Capsule Street |
| 083 | Urban Tree House | residential | Indoor Tree Habitat | Tree Conservatory Home |
| 084 | Lantern Inn | inn | Dust Lantern Inn | Airlock Lantern Inn |
| 085 | Courtyard Homes | residential | Enclosed Courtyard Homes | Linked Court Habitat |
| 086 | Dormitory Tower | residential | Insulated Dormitory Tower | Pressure Dormitory Stack |
| 087 | Railcar Apartments | residential | Sheltered Railcar Apartments | Linked Rail Pod Apartments |
| 088 | Dust Shelter | residential | Dust Shelter Residence | Emergency Pressure Shelter |
| 089 | Suspended Pool Villa | residential | Sealed Pool Villa | Shielded Pool Habitat |
| 090 | Hologram Theatre | hologram theater | Hologram Atrium | Hologram Dome |
| 091 | Fragment Museum | museum | Regolith Museum | Lunar Sample Museum |
| 092 | Circuit University | school | Desert Circuit University | Habitat Circuit University |
| 093 | Cross Hospital | clinic | Canyon Cross Hospital | Pressure Cross Hospital |
| 094 | Thermal Baths | thermal baths | Shielded Thermal Baths | Closed-Loop Bath Dome |
| 095 | Balance Court | court | Sandstone Balance Court | Pressure Balance Court |
| 096 | Stacked Cinema | cinema | Stacked Desert Cinema | Stacked Capsule Cinema |
| 097 | Rooftop Racetrack | racetrack | Enclosed Racetrack | Pressurized Track Dome |
| 098 | Hourglass Market | employment | Hourglass Shade Market | Hourglass Pod Market |
| 099 | Sound Wave Radio | broadcast | Desert Broadcast Mast | Lunar Broadcast Mast |
| 100 | Algae Institute | algae | Sealed Algae Works | Algae Oxygen Works |
| 101 | Solar Furnace | power | Desert Solar Furnace | Lunar Solar Concentrator |
| 102 | Spider Robot Works | robot factory | Dustproof Robotics Works | Vacuum Robotics Works |
| 103 | Ice Data Centre | data center | Buried Thermal Data Centre | Shielded Cryogenic Data Centre |
| 104 | Energy Coil Tower | battery | Thermal Battery Tower | Shielded Energy Storage |
| 105 | Deep Mine | mine | Regolith Deep Mine | Crater Deep Mine |
| 106 | Turbine Garden | power | Thermal Turbine Campus | Solar Thermal Campus |
| 107 | Fuel Depot | fuel depot | Shielded Fuel Depot | Pressurized Fuel Depot |
| 108 | Closed Loop Recycling | waste | Desert Reclamation Works | Lunar Closed-Loop Recycling |
| 109 | Magnetic Launch Tower | spaceport | Desert Magnetic Launch Tower | Vacuum Mass Driver |
| 110 | Floating Boathouse | residential | Reservoir Habitat House | Water Storage Habitat House |
| 111 | Lotus Ferry Dock | ferry | Dry Route Shuttle Terminal | Rover Transfer Terminal |
| 112 | Wetland Park | park | Enclosed Wetland Conservatory | Wetland Biodome |
| 113 | Cascade Dam | dam | Shielded Reservoir and Reclaimer | Shielded Water Cistern |
| 114 | Bridge Aquarium | aquarium | Aquatic Conservatory Bridge | Aquarium Pressure Tube |
| 115 | Floating Farm | floating farm | Desert Hydroponic Farm | Lunar Hydroponic Farm |
| 116 | Vertical Garden | park | Sealed Vertical Garden | Vertical Garden Capsule |
| 117 | Artificial Hill | park | Regolith Hill Conservatory | Shielded Hill Dome |
| 118 | Coral Research Station | research | Desert Aquatic Research Lab | Pressurized Aquatic Research Lab |
| 119 | Island Temple | temple | Protected Desert Temple | Lunar Assembly Temple |
| 120 | Time Tree | park | Indoor Time Tree Pavilion | Time Tree Dome |
| 121 | Barcode Gate | park | Striped Shade Gate | Striped Airlock Gate |
| 122 | Fire Keeper | park | Thermal Beacon Monument | Electric Beacon Monument |
| 123 | Torus Fountain | park | Enclosed Torus Fountain | Closed-Loop Torus Water Pavilion |
| 124 | Mirror Garden | park | Mirror Shade Garden | Mirror Garden Dome |
| 125 | Multilevel Wayfinding | wayfinding | Sealed Wayfinding Pavilion | Airlock Wayfinding Hub |
| 126 | Wind Chime Tower | park | Dust Chime Pavilion | Resonance Pavilion |
| 127 | Chessboard Square | park | Covered Chessboard Square | Pressure Chessboard Square |
| 128 | Star Walkway | walkway | Enclosed Star Walkway | Star Pressure Tube |
| 129 | Dawn Gate | park | Dawn Dust Gate | Dawn Habitat Gate |
| 130 | Primary School | school | Primary Habitat School | Primary Dome School |
| 131 | Clinic | clinic | Desert Clinic | Pressure Clinic |
| 132 | Fire Station | fire | Dust Emergency Station | Pressure Emergency Station |
| 133 | Police Station | police | Desert Police Station | Habitat Security Station |
| 134 | Municipal Park | park | Municipal Conservatory | Municipal Garden Dome |
| 135 | Waste Collection Facility | waste | Dust Waste Collection | Vacuum Waste Collection |
| 136 | Life-support Facility | life support | Atmosphere Support Plant | Oxygen and Pressure Plant |
| 137 | Frontier Cottage | residential | Frontier Regolith Cottage | Starter Pressure Pod |
| 138 | Worker Duplex | residential | Insulated Worker Duplex | Twin Worker Capsules |
| 139 | Gabled Farmhouse | residential | Sealed Farm Cottage | Hydroponic Habitat House |
| 140 | Garden Bungalow | residential | Garden Shelter Bungalow | Greenhouse Pod Home |
| 141 | Corner Grocer | employment | Corner Shelter Grocer | Corner Pod Grocer |
| 142 | Brick General Store | employment | Regolith General Store | Capsule General Store |
| 143 | Roadside Diner | diner | Covered Frontier Diner | Airlock Frontier Diner |
| 144 | Family Farm | farm | Settlement Greenhouse Farm | Settlement Hydroponic Farm |
| 145 | Brick Workshop | industry | Regolith Workshop | Vacuum Workshop |
| 146 | Trading Warehouse | trading warehouse | Covered Trading Warehouse | Sealed Trading Warehouse |
| 147 | Village School | school | Frontier Habitat School | Settlement Capsule School |
| 148 | Village Clinic | clinic | Frontier Dust Clinic | Settlement Aid Pod |
| 149 | Brick Row Homes | residential | Terraced Row Shelters | Linked Row Capsules |
| 150 | Town Apartments | residential | Insulated Town Apartments | Ring Town Apartments |
| 151 | Courtyard Apartments | residential | Sealed Court Apartments | Pressure Court Apartments |
| 152 | Terrace Apartments | residential | Desert Terrace Apartments | Stacked Capsule Apartments |
| 153 | Neighborhood Supermarket | employment | Covered Neighborhood Market | Neighborhood Dome Supermarket |
| 154 | Merchant Hotel | hotel | Sheltered Merchant Hotel | Merchant Habitat Hotel |
| 155 | Town Bank | bank | Regolith Town Bank | Pressure Town Bank |
| 156 | Sawtooth Factory | industry | Dust-Sealed Sawtooth Factory | Modular Pressure Factory |
| 157 | Distribution Warehouse | distribution warehouse | Protected Distribution Warehouse | Airlock Distribution Warehouse |
| 158 | Machine Works | industry | Regolith Machine Works | Lunar Machine Works |
| 159 | Municipal School | school | Municipal Habitat School | Linked Municipal School |
| 160 | Town Fire Station | fire | Town Dust Rescue Station | Town Pressure Rescue Station |
| 161 | Urban Apartment Block | residential | Urban Regolith Apartments | Urban Pressure Apartments |
| 162 | Twin Apartment Blocks | residential | Twin Terraced Blocks | Twin Ring Blocks |
| 163 | Deco Residences | residential | Deco Desert Residences | Ribbed Pressure Residences |
| 164 | Mixed-use Housing | mixed use | Mixed-Use Desert Arcology | Mixed-Use Lunar Habitat |
| 165 | Deco Office Building | employment | Shaded Civic Offices | Ribbed Capsule Offices |
| 166 | Glass Office Tower | employment | Insulated Commercial Tower | Shielded Commercial Tower |
| 167 | Retail and Office Center | employment | Atrium Retail and Office Center | Dome Retail and Office Center |
| 168 | Electronics Factory | electronics factory | Dustproof Electronics Factory | Vacuum Electronics Factory |
| 169 | Industrial Research Works | industrial research | Sealed Industrial Research Works | Pressure Industrial Research Works |
| 170 | City Hospital | clinic | Desert General Hospital | Lunar General Hospital |
| 171 | Police Headquarters | police | Dust City Security Headquarters | Pressure City Security Headquarters |
| 172 | City University | school | Desert University Campus | Lunar University Campus |
| 173 | Glass Residential Tower | residential | Layered Residential Arcology | Stacked Ring Residence |
| 174 | Terraced Eco Residences | residential | Terraced Biosphere Residences | Linked Biosphere Residences |
| 175 | Skyline Residence | residential | Canyon Skyline Residence | Shielded Skyline Habitat |
| 176 | Twin Sky Apartments | residential | Twin Desert Arcologies | Twin Lunar Ring Habitats |
| 177 | Financial Center | financial center | Desert Financial Center | Lunar Financial Center |
| 178 | Future Trade Tower | employment | Frontier Trade Arcology | Frontier Trade Dome |
| 179 | Metropolitan Sky Office | employment | Metropolitan Shade Offices | Metropolitan Capsule Offices |
| 180 | Vertical Technology Plant | technology plant | Vertical Desert Technology Plant | Lunar Technology Campus |
| 181 | Biotech Greenhouses | biotech | Desert Biotech Conservatories | Lunar Biotech Domes |
| 182 | Metropolitan Civic Hall | civic hall | Metropolitan Desert Civic Hall | Metropolitan Lunar Civic Dome |
| 183 | Advanced Medical Center | clinic | Advanced Desert Medical Center | Advanced Pressure Medical Center |
| 184 | Metropolitan Institute | school | Metropolitan Regolith Institute | Metropolitan Lunar Institute |
| 185 | Neighborhood Substation | power | Dust-Shielded Substation | Shielded Lunar Substation |
| 186 | Municipal Water Tower | water | Insulated Municipal Water Tower | Sealed Municipal Water Storage |
