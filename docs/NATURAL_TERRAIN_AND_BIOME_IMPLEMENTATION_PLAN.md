# Natural Terrain and Biome Implementation Plan

**Delivery decision, December 21, 2026.** The [integrated map and terrain plan](MAP_AND_TERRAIN_DELIVERY.md) schedules Terra NAT 0–3 alongside UMAP 2.0–2.6. The environment catalog, recipe IDs and natural terrain tests below remain in force.

**Status:** Proposed on December 21, 2026, revised against the local Universal Map implementation in progress and the approved zoom direction. This plan extends [Universal Map UMAP 0–8](UNIVERSAL_MAP_IMPLEMENTATION_PLAN.md). Its natural-terrain work remains proposed.

## Goal and pre-implementation baseline

Before founding a settlement, the city-scale map should look like a real undeveloped landscape appropriate to its geography. A humid river valley should have clustered forests, undergrowth, wet banks and open grassland. Arid and airless worlds should have their own geological features and vegetation limits. Settlement construction should visibly transform only the land it occupies.

- [Planetary 4X](PLANETARY_4X.md) defines world archetypes, including Terran, Tropical, Jungle, Mountain, Desert, Mars-like and Airless. [Universal Map UMAP 2](UNIVERSAL_MAP_IMPLEMENTATION_PLAN.md) proposes shared height, biome and coast data across zoom levels. Neither defines city-scale natural object generation, density, rendering or clearing.
- [Neon Bay terrain](NEON_BAY_PLAN.md) and [M7 progress](CITY_SIMULATION_PROGRESS.md#m7--organic-survey-live-corridors-and-flood-recovery) cover relief, water, floodplains, protected ground, roads and grading. The urban green corridors and parks in existing plans cover designed city spaces.
- The original default undeveloped view used a large flat plane and procedural desert shader in [lighting.ts](../src/lighting.ts). The visible dark patches are surface shading. The [Rust survey](../crates/core/src/terrain.rs) and [terrain renderer](../src/terrain.ts) support elevation, water, protected cells and floodplains when a survey is present. The city-scale survey schema has no biome, vegetation density or natural object state.
- The latest inspected local Universal Map source already defines seven levels in [catalog.ts](../src/universal-map/catalog.ts), Rust-generated cube-face relief/biome/variant cells at 24, 48 and 96 resolution in [universe.rs](../crates/core/src/universe.rs), a worker-generated voxel globe in [surface-mesh.worker.ts](../src/universal-map/surface-mesh.worker.ts), and region descent with construction-footprint queries in [map.ts](../src/universal-map/map.ts). The local work is in progress. The warm desert palette has already been introduced around Terra’s campaign sites to match their current city ground. That palette correction is a baseline for compatibility; a unified local landscape, surface-tile refinement and matching natural features across scales remain the work of this plan.

## Natural landscape types

| Landscape | Ground and relief | Natural features and distribution |
| --- | --- | --- |
| Terran temperate | Grassland, soil, gentle hill chains, stream banks | Mixed woodland clusters, glades, shrubs, grass, scattered boulders and river pebbles |
| Tropical and Jungle | Humid soil, lush valleys, river terraces | Dense multi-height canopy, broadleaf trees, palms where appropriate, undergrowth, fallen trunks, mossy rocks and clearings |
| Mountain and Canyon | Rocky ridges, cliffs, ravines, scree and slopes | Rock outcrops, boulders and sparse alpine vegetation below the local treeline |
| Coast, islands and wetlands | Sand, marsh, beach, river or tidal edge | Reeds and wetland vegetation, suitable coastal trees, pebbles, exposed rock and natural shoreline transitions |
| Dryland and Desert | Sand, dry soil, dunes, dry channels and mesas | Sparse hardy plants in viable locations, clustered stones, gravel, exposed sediment and occasional oasis vegetation |
| Tundra and Frozen | Permafrost, snow, ice and exposed stone | Low shrubs and moss in viable tundra, scattered rocks and ice formations |
| Mars-like, Airless and Volcanic | Regolith, craters, lava or mineral fields as appropriate | Impact debris, boulders, gravel and geological landmarks; terrestrial vegetation requires a separately supported habitat |

Landscape types are inputs to the generator, with local land-cover transitions derived from elevation, slope, moisture and proximity to water. Start with the existing warm arid Terra region and a suitable forested Terra region, followed by one additional geologically distinct world. Enable further types when their geographic and visual rules are supported.

## NAT 4 planetary environment catalog

Use the 20 established archetypes in [Planetary 4X, section 11](PLANETARY_4X.md#11--danh-mục-20-thế-giới) as compatible generator recipes. A body may contain several regional biomes, and high gravity, tidal locking, atmosphere and illumination constrain the underlying solid or liquid terrain recipe. Gas and ice giants require an atmospheric/orbital scene and compatible orbital sites. The following are proposed gameplay and art rules; physical parameters and settlement limits need calibration against the existing campaign and later 4X mechanics.

| Environment | Globe and regional terrain | Close-up natural features | Founding and survey constraints |
| --- | --- | --- | --- |
| 01 Terran | Varied continents, oceans, rivers, hills, forests and deserts by climate | Grasslands, trees, shrubs, stones, wetlands and shoreline detail | Existing dry land, slopes, floodplain and conservation rules |
| 02 Tropical | Wet lowlands, seasonal rivers, coastal wetlands and highland rain belts | Broadleaf canopy, palms, reeds, moist soils, mossy rocks | Flood exposure and stable ground, with elevated or protected construction where supported |
| 03 Archipelago | Large island chains, reefs, beaches, cliffs and channels | Coastal vegetation, exposed rock, pebbles, reef silhouettes in suitable water | Dry islands, legal bridge approaches and supported water connections |
| 04 Ocean World | Deep oceans, shelves, ridges, sparse islands and shallow reefs | Bathymetry, seabed vents, kelp-like habitat where supported, rocky shore | Survey coastal, floating or underwater sites according to implemented habitat capability |
| 05 Mountain | Broad ridgelines, glacial valleys, rocky cliffs and high-altitude snow | Outcrops, scree, alpine plants, conifers below compatible treelines and boulders | Slope, grade, ravine crossing and protection constraints |
| 06 Tundra | Permafrost plains, low hills, snow fields and thaw basins | Moss, low shrubs, exposed stones, patchy seasonal snow | Ground stability, thaw and freeze conditions where supported |
| 07 Jungle | Dense forest canopy over humid valleys and ridges, rivers and clearings | Layered tall trees, giant roots, understory, fallen trunks, moss and rocks | Significant forest cover and clearing, protected habitat, viable settlement clearings |
| 08 Desert | Dune seas, rocky mesas, salt flats, dry river channels and rare oasis areas | Sand ridges, scattered gravel/boulders, hardy shrubs and viable oasis flora | Stable ground, water access and rare protected oasis sites |
| 09 Mars-like | Rust-colored regolith, impact basins, canyons, highlands and polar deposits | Craters, rock fields, gravel, wind-shaped dunes and dust | Surveyed stable land, atmosphere/life-support requirements; terrestrial plants restricted to supported habitats |
| 10 Airless | Gray regolith, mare-like plains, craters and rugged ridges | Crater rims, impact ejecta, exposed rocks and ice deposits where appropriate | Stable surveyed pads and sealed habitats; no ambient terrestrial vegetation |
| 11 Frozen | Thick ice, ice ridges, fractures, exposed rock and candidate subsurface oceans | Frost, ice blocks, crevasses, snow drifts and rock islands | Stable ice or exposed foundations, supported thermal and habitat requirements |
| 12 Volcanic | Volcanoes, calderas, dark lava fields, ash plains and fissures | Basalt columns, cooled lava, volcanic rocks, ash and active vents where simulated | Active hazard footprints and unstable ground excluded; viable cooled sites available |
| 13 Toxic | Corrosive atmosphere, distinct mineral terrain, chemical pools and haze | Crystalline/mottled rock, corrosive deposits, barren or explicitly compatible native ecology | Sealed habitat and contamination requirements; separate incompatible liquids from usable water |
| 14 Venus-like | Dense cloud cover above extreme-pressure rocky plains, mountains and volcanic features | Hot rock and mineral plains for probe inspection; cloud-layer structure for settlement view | Surface survey/probe only until supported; compatible cloud or orbital habitats |
| 15 Tidally Locked | Illuminated hot hemisphere, frozen dark hemisphere and climate-transition band | Heat-baked rock and arid cover toward day, ice toward night, biome-compatible vegetation near the temperate band | Apply thermal eligibility and power rules per region; retain the terminator geography across scales |
| 16 High Gravity | Apply calibrated relief and terrain stability to the underlying body recipe | Low-growing vegetation where viable, dense rock fields and compact landforms | Authoritative gravity, grade and ground-load constraints; validate supported foundation types |
| 17 Gas Giant | Layered atmospheric bands, vortices and storms, with moons and rings if cataloged | Atmospheric detail and orbital stations rather than local solid-ground terrain | Survey compatible orbital and moon sites; no surface parcel generation |
| 18 Ice Giant | Cold atmospheric layers, cloud bands, storm fields and orbital objects | Cloud/haze detail and ring/moon sites where cataloged | Orbital or moon habitation; no accessible solid-ice street grid on the giant itself |
| 19 Methane World | Hydrocarbon lakes, channels, dune fields, icy uplands and haze | Ice-rock cliffs, liquid shorelines, dunes, gravel and frozen deposits | Distinguish hydrocarbon liquid from water, use stable surveyed banks and compatible sealed habitats |
| 20 Rogue Planet | Parent solid/icy terrain in darkness, local geothermal anomalies and optional subsurface liquid | Dark rocky or frozen terrain, geothermal vents and local compatible habitats | Local energy/heat, survey access and habitat support determine viable sites |

### Existing named destinations and release order

| Rollout | Body or environment | Acceptance |
| --- | --- | --- |
| NAT 4A | Existing Terra (warm arid and forested regional envelopes), Moon and Mars | Preserve current campaign IDs/sites, save compatibility and matching palette. A real round trip through each applicable solid body's globe → region → surveyed land renders the correct geology and habitat restrictions. |
| NAT 4B | Existing Tide Garden and Stone Ring | Extend their current catalog surfaces with distinct, compatible natural environments. Tide Garden is proposed as a wet/coastal landscape with lush native-compatible cover; Stone Ring as rocky/mineral terrain with sparse or explicitly compatible cover. Reconcile these proposals with existing species, resource, survey and colony rules before enabling generation. Preserve each established settlement and license. |
| NAT 4C | Additional solid-surface and ocean scenarios 01–13, 15–16, 19–20 | Deliver each compatible recipe as a seeded geography with ground/land-cover material, local objects, survey/buildability data, matching cross-zoom representation and at least one representative inspection/settlement test where founding is supported. Tide-locked, high-gravity and rogue scenarios compose the relevant body conditions with base terrain. |
| NAT 4D | Extreme Venus-like, Gas Giant, Ice Giant, and unsupported ocean/subsurface habitats | Complete supported atmospheric and orbital visual/inspection paths. Display authoritative prerequisites for proposed habitats; expose founding only after the necessary actual gameplay and command validations exist. |

The Rust [surface generator](../crates/core/src/universe.rs) supplies 48 worlds across seven systems, including 11 cloud decks. Earth orbit remains a separate destination. The [V2 atlas expansion](MAP_AND_TERRAIN_DELIVERY.md#v2-atlas-expansion) adds visual examples for the 20 archetypes and further material variants. The 43 new worlds support observation only. Track individual habitat and gameplay acceptance separately under NAT 4A-D. Set forest and other natural-object density from climate, geological/environment suitability and local land-cover rules. Record at least one fixed-seed reference for each archetype at Planet and Region, plus City/Street or the applicable orbital/atmospheric inspection scale. Preserve deterministic seams, body coloring, world access, saved settlements and real resource/hazard facts in those references.

## NAT 4 detailed natural terrain recipe catalog (100)

The 20 world archetypes control environmental compatibility and planetary appearance. This catalog adds 100 composable terrain and biome recipes for local regions within those environments. Each recipe needs a stable ID, seed-driven shape, surface material, characteristic natural objects, permitted environment conditions and an inspectable geographic signature. A recipe's terrain type describes a landform, a land-cover community or a combination. A single planet may have dozens of compatible recipes across its continents, coasts, mountains and climate bands. Settlements inherit the actual location's combination of relief, land cover, water and geology; they do not randomly receive one planetary preset.

### A. Grasslands, plains and rolling terrain (10)

| ID | Recipe | Generation and recognizable local features |
| --- | --- | --- |
| NT001 | Open prairie | Broad shallow relief with continuous grass, exposed soil tracks and scattered shrubs; easy-to-read open horizons. |
| NT002 | Flower meadow | Undulating meadow with grass-height variation and seasonal flower patches near damp soil. |
| NT003 | Temperate parkland | Broad clearings, irregular isolated groves, low stone clusters and grass. |
| NT004 | Rolling hills | Repeated rounded ridges and shallow hollows; grassy slopes, shrubs and rock at exposed crests. |
| NT005 | Steppe | Dry grass over staggered shallow hills, sparse low bushes and patches of exposed earth. |
| NT006 | Savanna | Warm open grassland with separated broad-canopy trees, dry stream beds and isolated outcrops. |
| NT007 | Heathland | Low heather-like and scrub patches on acidic-looking soil and gentle rocky rises. |
| NT008 | Chalk downs | Pale rounded slopes with grass and white rock outcrops, narrow dry valleys and clear ridgelines. |
| NT009 | Loess hills | Soft-looking fine-soil ridges with branching gullies, grassy slopes and bare eroded faces. |
| NT010 | Elevated plateau grassland | Flat or rolling upland surrounded by visible escarpments; grass, exposed rock and edge setbacks. |

### B. Forest and native vegetation communities (10)

| ID | Recipe | Generation and recognizable local features |
| --- | --- | --- |
| NT011 | Temperate deciduous forest | Broadleaf tree clusters with layered edge density, moss, leaf litter and natural glades. |
| NT012 | Conifer forest | Tall needle-canopy silhouettes, dark forest floor, understory and rocky pockets. |
| NT013 | Mixed woodland | Interleaved conifer and broadleaf groves with gradual species transitions and variable canopy heights. |
| NT014 | Rainforest canopy | Continuous high cover, emergent trees, several vegetation layers and damp soil. |
| NT015 | Giant jungle | Large-trunk canopy, buttress roots, vines, fallen timber, mossy boulders and narrow clearings. |
| NT016 | Bamboo or reed forest | Dense narrow-stem groupings around suitable moist valleys with low ground cover and rocks. |
| NT017 | Cloud forest | High-altitude wet woodland, mist-compatible lighting, moss-covered trunks and steep slopes. |
| NT018 | Dry woodland | Broken tree canopies, thorny shrubs, exposed warm soil and stones in drought-tolerant clusters. |
| NT019 | Mangrove forest | Tangled root silhouettes at suitable tidal-water and sediment transitions, with tidal channels. |
| NT020 | Alien native forest | Environment-compatible invented canopy/ground-life silhouettes, native color/density rules and no presumed Earth species. |

### C. Mountains and exposed bedrock (10)

| ID | Recipe | Generation and recognizable local features |
| --- | --- | --- |
| NT021 | Alpine range | Connected high peaks, jagged ridges, deep valleys, altitude-dependent bare rock and compatible snow cover. |
| NT022 | Folded mountains | Parallel elongated crest bands and layered foothills with repeated valley access. |
| NT023 | Foothill belt | Lower branched ridges with wide valley pockets, mixed ground cover and crest rocks. |
| NT024 | Escarpment | Continuous steep rock face bounding flatter terrain, talus apron and legal openings. |
| NT025 | Karst landscape | Connected limestone-like hills, rocky towers, sinkhole depressions and visible cave mouths where supported. |
| NT026 | Deep canyon | Incised, branching valley with sediment-colored walls, ledges and limited lawful crossings. |
| NT027 | Gorge and ravine | Narrow steep-sided cut with rockfall debris, a channel or dry floor and trail-scale margins. |
| NT028 | Mesa and butte field | Isolated flat-topped uplands, steep rock faces, arid or compatible vegetated base. |
| NT029 | Scree slope | Loose angular debris concentrated below exposed rock faces; finer gravel downslope. |
| NT030 | Boulder field | Clustered large rock formations with exposed bedrock and intervening smaller stones. |

### D. Rivers, freshwater and wetlands (10)

| ID | Recipe | Generation and recognizable local features |
| --- | --- | --- |
| NT031 | Meandering river valley | Connected curved river, cut banks, point bars, floodplain, trees/reeds along compatible banks. |
| NT032 | Braided river | Branching channels separated by sand/gravel bars, with unstable flood-prone islands. |
| NT033 | River delta | Branching distributaries, sediment flats, wetlands and levees merging into compatible coastal water. |
| NT034 | Alluvial fan | Fan-shaped deposit from a canyon outlet with graded gravel, sand and branching dry or wet channels. |
| NT035 | River terraces | Stepped former flood surfaces with distinct bank heights and sediment edges. |
| NT036 | Lake district | Linked or separate lakes within basins, shore pebble bands and viable bank vegetation. |
| NT037 | Marsh | Shallow freshwater cells, reed beds, saturated ground and open-water pockets. |
| NT038 | Swamp | Flooded woody cover, winding channels, mud and exposed root structures where compatible. |
| NT039 | Peat bog | Saturated organic-looking ground, moss, shallow pools and low shrubs with fragile foundations. |
| NT040 | Waterfall and cascades | Elevation-derived connected channel crossing steep steps; spray, wet rocks and downstream pools. |

### E. Coasts, islands and underwater geography (10)

| ID | Recipe | Generation and recognizable local features |
| --- | --- | --- |
| NT041 | Sandy beach | Graded coastal strip, sand ridges, wave/foam edge and compatible sparse coastal plants. |
| NT042 | Pebble beach | Rounded pebble and cobble bands along exposed shore with sediment gradation. |
| NT043 | Rocky coastline | Headlands, wave-cut shelves, boulders, tidal pools and broken rock textures. |
| NT044 | Sea cliffs | Steep coastal rock faces, narrow shore platforms and isolated rock stacks. |
| NT045 | Fjord | Deep narrow flooded valleys between steep ridges, with limited accessible banks. |
| NT046 | Volcanic island chain | Clusters of raised islands with dark rock, volcanic relief and coastal transition zones. |
| NT047 | Coral-like reef and atoll | Ring or branching reef structure in appropriate shallow liquid and ecology, lagoon and low islands. |
| NT048 | Tidal lagoon and mudflat | Shallow protected water, exposed mudflat zones and channels driven by supported tides. |
| NT049 | Continental shelf | Broad submerged slope with shallows, sediment, boulders and compatible marine cover. |
| NT050 | Deep-ocean trench | Deep elongated depression, steep seabed walls, sediments and vent candidates. |

### F. Arid and desert geology (10)

| ID | Recipe | Generation and recognizable local features |
| --- | --- | --- |
| NT051 | Sand dune sea | Wind-aligned repeating dune crests with interdune valleys and colored sand variants. |
| NT052 | Gravel desert | Dense angular surface pebbles with sparse larger rocks, nearly bare soil and occasional compatible plants. |
| NT053 | Rocky hamada | Broad exposed stone pavement, fractured slabs, scattered boulders and minimal soil cover. |
| NT054 | Badlands | Closely spaced eroded spurs and gullies, banded sediment and sparse hardy plants. |
| NT055 | Salt flat | Flat bright evaporite surface with polygonal crust patterns, shallow depressions and sharp margin. |
| NT056 | Dry lake bed | Enclosed basin, cracked sediment and transition from dusty floor to gravel banks. |
| NT057 | Oasis basin | Local viable water source with dense compatible vegetation surrounded by arid material and rocks. |
| NT058 | Wadi and dry channels | Branching incised dry channels, gravel along beds and erosion lines; flash-flood exposure where supported. |
| NT059 | Desert rock arch field | Erosion-shaped freestanding rock forms, exposed pillars, sand accumulations and scree. |
| NT060 | Mineral-stained desert | Patches and bands of contrasting mineral-bearing ground, gravel and compatible scrub in viable locations. |

### G. Frozen, permafrost and glacial terrain (10)

| ID | Recipe | Generation and recognizable local features |
| --- | --- | --- |
| NT061 | Ice cap | Wide continuous ice mass with elevation, windswept snow and exposed ice edges. |
| NT062 | Ice sheet margin | Lobed ice boundary with moraines, debris and compatible meltwater channels. |
| NT063 | Mountain glacier | Flow-shaped valley ice, crevasses, debris lines and adjoining rock slopes. |
| NT064 | Snowfield and drifts | Persistent or seasonal accumulations shaped by relief and wind; partly exposed ground and rocks. |
| NT065 | Frozen lake | Flat ice-covered basin, shoreline ice blocks, cracks and supported seasonal transitions. |
| NT066 | Pack ice | Irregular floating ice slabs, channels and pressure ridges in compatible liquids. |
| NT067 | Permafrost polygon plain | Ground patterned by frost polygons, sparse low cover and local thaw basins where supported. |
| NT068 | Tundra scrub | Low moss and shrubs with bare frost-affected ground and scattered stones. |
| NT069 | Cryogenic ice cliffs | Steep massive ice faces on cold bodies, fractured blocks, scarps and reflective material. |
| NT070 | Subglacial valley | Terrain beneath ice with dark stone, enclosed liquid basins and supported thermal/anomaly access. |

### H. Volcanic and geothermal terrain (10)

| ID | Recipe | Generation and recognizable local features |
| --- | --- | --- |
| NT071 | Shield volcano | Broad shallow raised slopes with radial channels and visible old flow textures. |
| NT072 | Stratovolcano | Steep cone with ridges, summit crater and loose volcanic debris. |
| NT073 | Caldera basin | Large collapsed volcanic depression, raised rim and compatible caldera lake or dry floor. |
| NT074 | Basalt column cliffs | Jointed rock columns and terraces with dark angular talus and fractured plateaus. |
| NT075 | Cooled lava field | Irregular folded ridges and dark solid crust, fissures and isolated exposed rock. |
| NT076 | Active lava channels | Geographically coherent flow paths in active hazardous zones; render activity from supported simulation state. |
| NT077 | Ash plain | Loose ash surface, erosion ridges, volcanic rock fragments and sparse compatible cover. |
| NT078 | Geothermal spring field | Mineral-colored deposits, warm pools, fissures and locally suitable ecology. |
| NT079 | Fumarole and sulfur field | Steam vents where compatible, contrasting sulfur-like crust, fractured ground and hazard boundaries. |
| NT080 | Lava tube landscape | Cooled lava fields with stable entrances/skylights and connected cavities where subsurface access is supported. |

### I. Impact, rocky and mineral terrain (10)

| ID | Recipe | Generation and recognizable local features |
| --- | --- | --- |
| NT081 | Small impact crater field | Overlapping bowls of varied ages, shallow rims, ejecta texture and local gravel. |
| NT082 | Large impact basin | Major circular depression with multi-ring relief, interior flats and radial deposits. |
| NT083 | Fresh ejecta apron | Sharp radial debris patterns, high stone density near a crater and declining density away from it. |
| NT084 | Regolith plain | Broad dusty/rocky plains with compact crater history, fine gravel and no incompatible vegetation. |
| NT085 | Smooth mare-like basin | Dark relatively smooth basaltic surface, scattered impact pits and ridges. |
| NT086 | Ancient rugged highlands | Dense eroded or impact-shaped ridges, crustal relief and large rock clusters. |
| NT087 | Faulted tectonic valley | Linear and branched scarps separating raised/lowered blocks, narrow passages and displaced ground. |
| NT088 | Crystal outcrop belt | Seeded clusters of environment-compatible crystalline geological forms emerging from rock. |
| NT089 | Metallic mineral ridge | Dark/reflective mineral-bearing strata and weathered rock with compatible sediment or dust. |
| NT090 | Rubble and fractured asteroid surface | Low-gravity-compatible irregular blocks, loose debris, boulders and craters on a stable small body. |

### J. Subsurface and exotic solid/liquid geography (10)

| ID | Recipe | Generation and recognizable local features |
| --- | --- | --- |
| NT091 | Limestone cavern network | Connected chamber and conduit geometry, cave entrances, mineral formations and supported access. |
| NT092 | Underground aquifer chamber | Bounded subsurface rock cavities with compatible groundwater and usable landing/access conditions. |
| NT093 | Ice cave | Ice-walled voids, frost formations, floor relief and connected surface entrances where supported. |
| NT094 | Methane lake shoreline | Hydrocarbon liquid basins, icy rock banks, sediment under compatible conditions and separate water availability. |
| NT095 | Hydrocarbon dune field | Dark or warm dust deposits shaped into coherent dunes under the body’s configured environment. |
| NT096 | Corrosive chemical basin | Distinct liquid/pool material, stained banks and exposed mineral deposits with chemical access limits. |
| NT097 | Toxic mineral swamp | Low wet depressions and chemical deposits; only explicitly compatible native organisms if the environment permits them. |
| NT098 | Tidally locked twilight belt | Transition across day-side arid/rocky and night-side frozen land with viable intermediate local cover and persistent lighting direction. |
| NT099 | Dark geothermal refuge | Local heat/anomaly fields on a rogue or cold body with surrounding darkness, rock and explicitly compatible life. |
| NT100 | Submarine hydrothermal vent field | Clustered seabed chimneys, rocky deposits and compatible local marine ecology tied to depth and thermal conditions. |

### Composition and planetary coverage

- Solid Earth-like worlds can combine A–G, H–I and relevant subsurface recipes, constrained by the region's environmental fields. Place forests in moisture/temperature-eligible ranges, deserts in appropriate arid belts, alpine terrain above elevation thresholds and wetlands near actual water. Avoid forcing all recipes onto one body.
- Mars-like and airless bodies emphasize compatible C, F, G, H and I recipes. Jungle/tropical worlds emphasize B, D and E with geographically appropriate C and H. Ocean worlds emphasize D/E/J, while frozen, volcanic, toxic and methane bodies select from matching G/H/I/J and compatible base geology. Environment compatibility is evaluated per region and feature, including liquid type, atmosphere, native life, temperature and pressure.
- Planet-scale fields establish continental topology, climate, geology, tectonic/impact regions and water. Regional generation refines these into coherent patches and traversable terrain around legal settlements. Local decoration derives density by substrate, slope, depth, humidity and biome, with nested deterministic feature placement. Blend adjacent recipes along real geographic transitions instead of arbitrary square borders; a river, coherent cliff or forest edge persists across tiles and camera levels.
- A single reusable landform generator may produce multiple recipes through validated parameters. Use relief patterns, materials, object catalog families and feature constraints to create distinct silhouettes and play consequences. A large boulder field must be represented in local terrain reports as relevant obstacles before it can affect clearance/cost. Purely decorative pebbles, grass and small variants remain bounded reproducible detail.
- Track non-solid scenes separately: atmospheric bands, vortices/storm eyes, high cloud layers, atmospheric haze, ring systems and orbital stations are additional body-presentation recipes, not buildable terrain. For gas/ice giants or extreme cloud layers, resolve compatible orbital/atmospheric inspection and habitat workflows before exposing any founding commands.
- NAT 4A–B prioritize variants for current campaign locations and Terra. NAT 4C expands the compatible solid, water, ice and exotic recipe families; NAT 4D covers specialized atmosphere, underwater and subsurface viewpoints as gameplay permits. Maintain a release checklist for NT001–NT100 with generator availability, native constraints, L3→L2→L1 or compatible inspection captures, deterministic placement, and actual save/buildability evidence. Declare a recipe implemented only after its representative seeded fixture is verified. The 100 recipes are a design target and can be extended without changing stable IDs.

## Generation and representation

1. Resolve world identity and stable geographic region/site address, then choose the compatible terrain and biome parameters. The profile's existing survey/Classic Grid selection still determines allowed layout workflows.
2. Use a versioned, seeded Rust generator to produce coherent macro relief, water and ground cover with patch-level moisture and slope. Preserve existing surveyed or commissioned ground. Use the shared Universal Map surface contract from the first implementation slice so a distant forest or river matches the descended view.
3. Derive patch-level forest density, quarry-like rock fields, open glades and shore vegetation. Use bounded deterministic placement with feature exclusions and variable spacing, silhouette, height and orientation. A dense forest must form contiguous groves with gaps and edges, not a uniformly random scatter. Keep trees out of open water and unsuitable steep slopes. Place exposed rock according to geology and slope; render small gravel and grass as ground details where practical.
4. Separate compact authoritative land-cover/clearance state from reproducible visual detail. Use stable world-space cells and feature keys so camera movement, chunk load order, zoom and renderer restart preserve the same scene. Store generator version and seed, material terrain edits and meaningful removed/protected features in the validated snapshot.
5. Ensure a newly created Terra settlement has visible land cover before the Found action. Select a viable initial district on the actual terrain, retaining natural features in its footprint until construction or clearing takes effect. Use deterministic bounded attempts and a valid fallback if the first candidate is unsuitable.

## Universal Map integration and terrain continuity

The approved experience uses continuous scroll/pinch zoom through seven semantic levels. Planet → Continent → Region → City → Street are progressively finer surface detail stops inside L3–L1. Natural terrain must be recognizable from the globe and remain geographically consistent all the way down to individual objects. Use the existing Universal Map controller, body/region addressing, campaign services and city renderer as dependencies.

| Universal Map level | Natural terrain and settlement information at that scale |
| --- | --- |
| L7 Galaxy | Aggregate discovered body/environment information on demand; visual galaxy density remains distinct from ground biomes. |
| L6 Sector Map | Sector-level discovered habitat and resource summaries where authoritative data exists. |
| L5 Current Sector | System and body discovery/environment indicators from the existing catalog. |
| L4 Star System | Body-specific low-LOD globe colors and supported terrain/environment types in their existing orbits; the focused body refines on descent. |
| L3 Planet | Continuous voxel cube-sphere surface; ocean/land, continent outlines, mountains, ice, desert, forest and jungle coverage, with finer climate tiles near the target continent. Actual regional modifications contribute at coarse scale. |
| L2 Region | Refined geographic tiles reveal mountain ridges, river valleys, shoreline, forests and rocky terrain, independent of whether any settlement exists. Show actual city footprints, roads, construction status and retained natural land from the same underlying data. |
| L1 City / Street | Continue descent into detailed local terrain. Reveal individual trees, shrubs, grass, gravel, rocks and local elevation, alongside the real roads, buildings, vehicles, residents and planning controls. |

### One geographical source

- Define a Rust-owned surface contract shared by [universe.rs](../crates/core/src/universe.rs) and [terrain.rs](../crates/core/src/terrain.rs). Inputs include body ID, world seed, generator version, cube-face tile key, geographic coordinates and a stable local settlement transform. Outputs include compatible environment and biome ID, elevation, water/shoreline, slope, moisture, ground material and cover densities. Authoritative edited ground and clearance revisions override procedural samples only where a change actually occurred.
- Upgrade the current whole-globe resolution samples incrementally to camera-local quadtree requests and parent/child fallback. Existing compact surface and footprint queries are the migration starting point. Use global coordinates and deterministic feature ownership to make borders, neighboring regions, poles and different request orders agree. Child tiles add detail within the parent geography; forest edges, rivers, coastlines and major rocks must remain anchored. At the L2↔L1 boundary, evaluate the exact same ground and object positions in the settlement tangent frame used by the city. Compare multiple control points, including opposite edges, across both renderers.
- Make the material/biome mapping shared by globe, regional and city render paths. The aggregate material of a region must match its close-up, including the warm orange ground of current arid Terra saves, blue water, humid green forest and pale rocky/ice environments. Derive far-view color from the real land-cover distribution, terrain materials and completed edits. Use the same environment palette and compatible lighting/color space; direct changes in illumination and LOD may change fine detail while preserving the underlying material identity. Avoid generic green/olive footprint overlays masking a region's native terrain, and avoid painting every Terra region green simply because Terra supports vegetation. An existing orange city should remain orange until an explicit supported land-cover change produces a different state. New forested settlements must begin in geographically suitable green regions.
- Maintain a versioned site envelope for legacy Classic Grid and preexisting surveyed saves. Preserve their existing plot IDs, exact built and approved footprints, roads, local elevations, water, vegetation clearance and economic state. For legacy saves with no natural feature data, keep visible terrain compatible with the recorded/current generator; initialize eligible unoccupied land deterministically under the agreed migration policy. Parent tiles must include these existing site facts so the overview matches the city. Never reconstruct a known settlement from a fresh generic surface seed.
- At L2, read compact terrain, cover and construction summaries for visible founded and undeveloped sites, using the existing Rust read-only campaign query path. Revisions distinguish surveyed, reserved, queued, active construction, blocked, completed and vacant land. Retain the real commissioned geometry and show approved/future work as previews or outlines. Use the same summaries for background cities and the active city; avoid city switching just to inspect a footprint.

### Wheel-only descent and contextual panels

1. From a globe or regional view, scroll/pinch toward land under the pointer. Refine and prefetch the matching terrain tiles before crossing a scale boundary; keep the parent tile while children load. Preserve shared geographic focus through camera interpolation, surface tilt and any renderer handoff. Zoom out retraces the same location and preserves the displayed terrain, construction state and climate palette. Reverse or pan to cancel a pending descent.
2. If the selected location is founded, show actual built and in-progress conditions as the region refines, then enter the correct active/background city through the existing acknowledged campaign-switch workflow. Enable its city-specific planning, construction and management panels only with the correct authority. No preliminary Settle or Enter click is required for an existing city.
3. If the location is eligible but undeveloped, continue to an L1-equivalent inspection of its real terrain and natural assets without creating a city. Show the existing Survey/Found controls and requirements, including the selected area and budget. Founding and construction remain explicit player actions. Unsurveyed or restricted terrain shows the appropriate discovery/restriction state; ordinary terrain outside designated sites has relevant inspection controls only. This prevents the zoom operation from spending funds, unlocking licenses or changing the campaign clock while paused.
4. Use a stable terrain/landmark anchor through L3 → L2 → the L1 terrain inspector or city view. If a data request or city switch fails, preserve the last valid display, show a recoverable status and discard outdated results. Render a complete coarse natural scene while waiting; loading must never expose a blank plane or replace the actual site with fictional sample trees, rocks or buildings.

### Cross-plan schedule and ownership

| Dependency | Shared deliverable and handoff |
| --- | --- |
| UMAP 0–2 + NAT 0–1 | Coordinate transform, world/biome/ground identifiers, tile queries, legacy-site envelope, matching materials and Terra surface generation. Both plans must use this contract before expanding their generators. |
| UMAP 1–2 + NAT 2 | Shared city, regional and planetary natural-detail hierarchy. Extend wheel descent and footprint streaming to display natural land at every appropriate level. |
| NAT 3 + urban layout/city simulation | Authoritative clearing, protection, grading and paid projects update land-cover revisions; L2/L3 reflect the same mutations as L1. |
| UMAP 3–5 + NAT 4 | Additional supported body/biome catalog, accurate body previews and access rules; outer astronomical levels consume summaries rather than ground meshes. |
| UMAP 7–8 + NAT 4–5 | Camera-local tile streaming, visual alignment and large-map benchmarking. Ecology/hazards use the same cover and terrain state. |

The first vertical slice must cover the complete round trip for two different Terra environments, one existing warm arid site and one suitable forested site. Expand the world catalog after these two cases agree across the globe, region and close-up.

## Art and rendering

- Maintain the current isometric voxel/pixel-art identity. Build a small coherent procedural mesh/material library for several trunk and canopy silhouettes, saplings, shrubs, grass tufts, gravel, boulders and exposed rock. Use local biome palettes, color/scale variants and contact shading. Trees and large rocks read as upright forms at street zoom.
- Use a ground surface for material variation, low relief and detail; place natural meshes on authoritative terrain elevation. Treat shoreline, hillsides and canopy edges as spatial transitions. Render distant coverage as coherent patches, medium-distance canopy clusters and close-range individual silhouettes, trunks, understory and stones.
- Use tile-local batched or instanced geometry, shared geometry/materials, viewport culling, bounded caches and LOD transitions. Avoid one scene object per grass blade or small stone. Keep natural geometry behind the planning selection and preserve plot outlines, picking, road edges, preview readability, daylight and night lighting.
- Render a fixed-seed landscape at whole-map, district and street views. Compare grassy clearing, densely wooded area, riverside, steep rock area and a dryland/crater environment. Use actual game-camera screenshots for approval before broadening the catalog.

## Founding, construction and ecosystem behavior

| Action or state | Target behavior |
| --- | --- |
| Survey district | Show land cover, slope, water and legal buildable/protected land with a readable overlay. Preview has no mutation. |
| Found settlement | Retain the surrounding wilderness and undeveloped parcels. Reserve the founding footprint through the normal workflow. |
| Road, building or utility project | Evaluate exact approved footprints. In managed mode, use existing project cost, reservation and commissioning rules. Clear intersecting eligible features at the supported work stage. Protected land and unsuitable geometry require the existing constraints and valid alternatives. |
| Grade or bridge | Consume authoritative terrain data. Rebuild affected terrain/feature tiles and preserve legal access. Clear only necessary ground. |
| Cancel, Undo or reload | Keep clearance consistent with committed work. Restore eligible state for supported Sandbox undo and preserve funded progress and completed clearing on managed reload. |
| Protected land and future ecology | Preserve forest corridors and wetlands. Later expose tree cover, shading, flood interactions and vegetation fuel to the existing environment and wildfire plans. Natural resource extraction and regrowth require explicit rules and tracked quantities. |

## Implementation milestones

| Phase | Deliverable | Acceptance |
| --- | --- | --- |
| NAT 0 | Inventory current Classic and surveyed maps, define biome and cell contracts and capture baseline screenshots/performance. Align geographic inputs with UMAP 2. | Confirm existing planet, regional, city and surveyed river/crater paths. Establish an exact shared surface/material contract, stable versioning, legacy address mapping and old-save policy against actual fixtures. |
| NAT 1 | Seeded Terra natural terrain and ground cover with elevations, meadow/forest patches, shoreline and rocky sites. | New suitable forested Terra regions display varied geography and existing arid sites retain the matching warm material. Equal seeds produce equal land cover and the globe, region and local ground agree. Founding eligibility remains valid. |
| NAT 2 | Natural object catalog, dense forest placement, rocks, grass, bushes, instanced rendering and distance LOD. | Planet/continent, region, city and street display the same woodland footprint with progressively detailed clearings, rocks and trees, aligned terrain heights and no tile seams. Wheeling into an undeveloped site shows its real terrain and Found panel. |
| NAT 3 | Connect survey, founding, planned clearance, paid construction, road and parcel footprint checks, legacy save compatibility and incremental tile rebuilding. | Player can found and commission a road/building through eligible forest and rock. Only affected features are cleared, with the actual changes visible from nearby region and globe views. Protected land, existing developments and save/load remain valid. |
| NAT 4 | Implement the 20-environment catalog and 100 composable terrain/biome recipes through NAT 4A–D, starting with existing solid bodies and compatible native destinations. Extend the shared surface contract, body previews and applicable UMAP 3–5 views; use habitat-compatible inspection for non-solid or extreme environments. | Each released recipe has a fixed-seed matching globe/region/local or atmospheric/orbital inspection fixture; terrain, natural features, founding eligibility and saved geography remain consistent with the body conditions. |
| NAT 5 | Add verified environment interactions, conservation and links to the [world events plan](WORLD_EVENTS_AND_SOCIAL_SIMULATION_PLAN.md), including vegetation fuel for E3 wildfire. | Effects derive from real land cover. A cleared area cannot contribute unremoved vegetation fuel. Record separate ecology simulation and performance evidence. |

## Verification and release conditions

- Seed sweeps across 12, 32, 64 and 128 sizes. Check deterministic reconstruction, founding district eligibility, connected buildable land where required, dense tree clusters, compatible placement, terrain alignment and chunk-boundary ownership.
- Native Rust and Wasm tests for survey, approved clearance, protected land, cancellation/retry, old and new snapshots and deterministic replay. Browser tests follow New game → undeveloped view → survey/found → approved construction → save/reopen; include Classic and supported surveyed maps.
- Inspect before/after screenshots at matching seed, camera, zoom and lighting. Capture a continuous wheel-only Galaxy → Sector Map → Current Sector → Star System → Planet → Region → City/Street round trip for an established orange site, a densely forested undeveloped site, and a developed city running in the background. Verify material identity and landmark/river/tree-cover alignment at matched geographical control points. Include no-city, queued, active, blocked and built states with correct contextual panels; verify the same view after save/reopen. Inspect fixed camera captures on each surface scale and record seam/position/color differences and actual performance. Pan and zoom across multiple tile boundaries; test rapid reversals and delayed tile responses. Verify a paused campaign clock, budget and city count survive inspection, and that only explicit founding and construction mutate state. No observed floating objects, selection mismatch, obsolete construction preview or new browser errors.
- Compare current release Wasm baseline at 32×32 and 128×128 with matched camera, seed and workload. Track p50/p95 frame and tick time, FPS, visible instances, draw calls, tile latency and memory. Target the project's existing roughly 60 FPS, p95 tick below 10 ms and comparable 15% regression budget; confirm actual results before acceptance.

The first useful release is NAT 0–3 integrated with UMAP 0–2, delivering a coherent natural surface from planet to street, compatible existing warm Terra regions, a forested undeveloped region, wheel-only descent with correct site panels and a complete founding-to-construction path. Broader world coverage follows in NAT 4.

## Shared zoom and terrain acceptance tests

Follow [Universal Map regional descent](UNIVERSAL_MAP_IMPLEMENTATION_PLAN.md#regional-descent-and-construction-visibility) and its [integration schedule](UNIVERSAL_MAP_IMPLEMENTATION_PLAN.md#natural-terrain-integration). These are proposed tests. The local controller already supports wheel targeting and contextual panels. Exact pointer-to-parcel continuity through the city crossfade and adaptive surface refinement still need verification and implementation where missing.

### How a location persists across zoom

Resolve the surface hit to a body, geographic point, site when present and local position before starting the transition. Carry that position through tilt, origin changes, detail refinement and city entry. Keep the site ID for navigation and use the hit position for framing. Center the site only for explicit marker navigation without a ground hit. On the return trip, project the current local focus back onto the globe. A delayed response must match the profile, body, site, navigation revision and terrain revision before it can change either the view or the panel.

For each recipe, record the seed, generator version, location, relevant NT IDs, terrain revision, access state, expected surface material and geographic control points. L3 shows area-weighted land cover and major relief. L2 resolves patch boundaries, waterways and real settlement footprints. Near L1 reads full local terrain and stable feature positions from the authoritative site. The bounded 32 × 32 campaign preview serves as an overview. Use detailed local queries for exact picking and clearance. Aggregate edits upward by affected area so a single missing tree does not recolor an entire globe tile. Preserve the same feature IDs when returning to street scale.

| Proposed fixture | Route and action | Pass condition |
| --- | --- | --- |
| Warm Terra, NT052 and NT058 | Start with a legacy orange site. Follow a dry channel at three off-center points from Planet through Region into City, then reverse. | The same bank and parcel remain targeted. Orange gravel stays recognizable in matched daylight. A legacy site without a channel uses its existing landmarks. |
| Forested Terra, NT013, NT015 and NT031 | Use separate temperate and humid sites. Scroll directly into an open riverside site, inspect it, reverse, then explicitly found it. | The same river bend, clearing and canopy edge remain visible. Survey and Found appear when eligible. Inspection preserves funds, city count and paused time. Founding retains trees outside committed work. |
| Background city, NT030 and NT011 | Inspect an eligible wooded road corridor with boulders while another city is active. Follow queued, blocked, building and commissioned states, then enter by wheel and reload. | Panels and geometry match the last acknowledged state. Only authorized clearance changes cover. The corridor appears in the regional aggregate when resolvable. Unrelated trees retain their IDs. |
| Moon and Mars, NT081, NT084 and NT051 | Descend from Star System to a surveyed crater on the Moon and a dune field on Mars. Reverse mid-load and change body. | Crater rim and dune crests remain anchored, with compatible materials and vegetation rules. Stale tiles and controls from the previous body never appear. |
| Restricted and orbital destinations | Zoom onto ordinary terrain, an unsurveyed site and a gas giant. | Show the appropriate inspection, survey or orbital controls. Suppress unavailable settlement actions and ground parcels. |

### Evidence required for acceptance

Extend [the map browser scenario](../bench/universal-map-browser.mjs) and [the campaign scenario](../bench/campaign-browser.mjs) with these fixtures. Capture both directions by wheel and pinch, including rapid reversal, delayed results, save/reopen and a 50-cycle resource check. Include one uninterrupted seven-level trip to a developed background city and back. Record the actual focus before and after handoff, with exact parcel ID equality for interior samples and consistent boundary ownership for edge samples. Check material IDs against source data and compare matched daylight frames with overlays hidden. Review a second pass with panels visible. Record any drift, visible seams, palette jumps, stale panels or resource growth as open failures.

For NT001–NT100, attach each recipe to a compatible fixture and identify its visible signature at every applicable scale. Recipes may share a fixture when each signature has an independent check. Use atmospheric, orbital or subsurface inspection for destinations with different access rules. Record unsupported paths as pending. A recipe passes only after the relevant terrain, interaction and persistence evidence is available.


## Terra implementation evidence

Local checks on December 21, 2026 cover greenfield Terra in planning and campaign. This is a partial sign-off against the wider acceptance matrix.

- [Rust cover version 1](../crates/core/src/nature.rs) addresses a feature by site seed and signed 12.5-unit sample coordinates. Its packed result carries feature kind, vegetation, relief and variation. The campaign home seed and site index identify an open site. Established cities keep their saved seeds. Classic Neon Bay retains warm ground, Prism Coast favors forest and Iron Ridge favors stone. Surveyed sites use their existing river, flood and elevation data.
- [The natural land worker](../src/nature.worker.ts) builds indexed ground and instanced cover. City chunks span eight plots. A moving window bounds large maps. The renderer requests up to three new chunks per layer per frame, skips unchanged revisions and hides grass, gravel and fine branches at distance. Regional summaries use at most 64 intervals per axis in the interior and retain the original sample spacing along the site perimeter. This limits work on 128 × 128 maps. A summary can omit a narrow clearing. It does not provide exact parcel picking.
- Construction uses the existing funded project ledger. Approved queued work leaves cover intact. Occupied lots, started works, graded plots and road corridors supply the clearance mask to both views. The terrain layer adds no new charges or serialized object list. The existing survey and construction rules still govern protected land. No changes to space navigation are required.

### Local verification

- [Wasm cover tests](../bench/natural-terrain.test.mjs) exercise four seeds, dry and humid cover, sparse rocks and water exclusion. [Campaign replay](../bench/campaign.test.mjs) checks the preview seed, queued clearance, completed footprints, switching and snapshot restoration. The local run passed 149 Wasm tests and 36 native tests with one native test ignored.
- [Chrome zoom scenario](../bench/natural-terrain-browser.mjs) on port 5194 uses seed 1842. The 12 × 12 run completed 50 City to Region returns with 41 trees and 44 stone or gravel clusters, down from 256 clusters in the first rendering pass. Seven cumulative natural worker starts stayed constant after warm-up. JS heap snapshots ranged from 58 to 64 MB in that run. Three returns also passed at 32, 64 and 128. The seven-level route, wheel and pinch reversal, Prism Coast founding, completed development, switching, save restoration and organic survey flood checks ran separately.
- In 1280 × 800 headless Chrome, 2.5-second stationary requestAnimationFrame samples after terrain initialization were about 60 Hz with 16.7 ms median and 16.8 ms p95 at 12, 32, 64 and 128. Before the terrain pass, 12, 32 and 128 showed the same cadence. JS heap samples in decimal MB went from 21.4 to 22.0, 23.2 to 27.1 and 56.1 to 65.4 respectively. Regional descent over 52 frames measured 16.8 ms p95. These are shared-machine samples, with concurrent project changes and no isolated GPU or full memory measurement. They do not establish a minimum frame rate. The separate 100,000-resident day completed 3,600 ticks at 4.01 ms mean and 5.45 ms p95. The separate populated-city workload recorded 44–56 FPS during zoom.
- Remaining checks include exact parcel identity at off-center and boundary hits, matched shore and river profiles at all scales, tile seams on every survey, forced late responses and a developed background-city trip through all seven levels. The new relief on Classic sites is visual. It does not change placement eligibility or create new grading costs. The full NT001–NT100 catalog remains future work.

### Zoom and perimeter verification, December 21, 2026

[City tile streaming](../src/tiles.ts) plans expansion against the destination, prioritizes cheaper central meshes, and limits geometry transfers per frame. Zoom reversals on maps of at least 64 plots per side reuse up to 96 MiB of coarse geometry for five seconds. Regeneration and edits invalidate cached plots. Shadow refreshes can lag by up to 160 ms during uploads, then refresh on completion.

[The wheel test](../bench/zoom-100k-browser.mjs) ran with ZOOM_CYCLES=50 in headless Chrome at 1360 � 820, 128 � 128 plots, seed 1842 and 100,000 residents. Across 100 transitions between the displayed 28% and 100% scales, completed city draws averaged approximately 59.8 FPS. The slowest transition was the first zoom-out at 51.7 FPS. The longest frame took 46.6 ms. The plot geometry counter fell from 124.3 to 42.8 MiB after eviction. A concurrent build affected this stress run.

The separate release Wasm comparison used [the workload route](../bench/workload.mjs) with the 100,000-resident case and frame instrumentation, Chrome 159.0.8154.108 and RTX 3060 via ANGLE. The final repeat ran after compilation. Camera changes are instantaneous in this benchmark and include GPU synchronization.

| Measurement | Before | After |
| --- | ---: | ---: |
| First zoom-out FPS | 50.0 | 56.2 |
| First zoom-out frame p50 / p95 in ms | 16.7 / 30.5 | 16.7 / 32.2 |
| First zoom-out settling time in ms | 408 | 504 |
| Repeated zoom-out FPS | 58.1 / 56.3 | 60.0 / 60.0 |
| Repeated zoom-out settling time in ms | 319 / 344 | 214 / 182 |
| Zoom-in settling time in ms | 87 / 65 | 160 / 165 |
| Simulation frequency and tick p95 | 10 Hz / 9.0 ms | 10 Hz / 5.8 ms |

Both runs reported 4,375 nodes, 17,228 lanes and 5,718,232 bytes in the population summary. The cache and smaller upload batches trade memory and initial settling time for steadier repeated zoom. Performance varies with other workloads. A loaded machine also recorded tick p95 above 10 ms. Five paused regeneration and undo cycles matched pixel for pixel after removing the dependency on previous motion for paused pedestrian poses.

[Terrain edge checks](../bench/terrain-edges-browser.mjs) compared the indexed city and regional cover meshes along four sides including corners at 12, 24, 32, 64 and 128. All 4,160 boundary vertices matched in location, height and color. The test also projects the perimeter to the globe and back. A second check used generated river surveys at those sizes and oriented each site to sample exact positions with the terrain worker. Across 148 edge and riverbank samples the largest elevation error was 0.00457 city units or less. This checks geometry and the river centerline. It does not establish identical lighting, every parcel pick, every arbitrary coastline or every flood and bridge state.
