# Pexil World · Dynamic City Territory and Planetary Settlement Plan

Status — Proposed implementation plan for review. The 128 × 128 maximum territory is approved. Progression thresholds, prices and operational safeguards below are proposed balancing values to verify in playtests.

## 1. Target gameplay

Every newly founded managed city begins with a 12 × 12 playable grid. The player selects its starting location directly on the surface of a settlement-compatible planet or moon. Each city receives a permanent, centered 128 × 128 maximum territory and unlocks successive rings of land through earned progression and funded expansion. Several cities may share a planet provided their complete reserved territories are disjoint.

The city remains one continuous settlement throughout its development. The player can return to the planet, select an existing city, or found another city at a different eligible location. PEXI Auto Play maintains the current city, anticipates land pressure, and funds expansion once the authoritative eligibility and budget checks pass. The player selects all new city locations.

At maximum size, a city contains 16,384 plots, equivalent to 16 existing 32 × 32 Neon Bay maps by area. It can continue densifying, replacing eligible structures, improving infrastructure, trading and maintaining services inside that territory.

## 2. Current implementation and dependencies

| Existing implementation | Change needed |
| --- | --- |
| `src/profiles.ts` offers Neon Bay at 32 × 32 and a new empty settlement at 12 × 12. `main.ts` initializes a fixed map size from the profile URL. | All new managed profiles start at 12 × 12. Terrain presets become survey or layout preferences. Active city dimensions must come from confirmed simulation state. |
| `Campaign::new` in `crates/core/src/campaign.rs` creates the fixed Neon Bay, Prism Coast, Iron Ridge and Sunreach locations. `campaign_found` selects a location ID and uses the active city's size. | Accept arbitrary validated surface coordinates, allocate persistent settlement IDs and found at 12 × 12 regardless of the active city's dimensions. |
| `Campaign::validate` currently requires the active and offscreen populations to have equal sizes. `campaign_switch` and the frontend are built around a shared size. | Independently validate each city's dimensions, state and reserved territory. Switch maps of different sizes on the same campaign clock. |
| `crates/core/src/strategy.rs` implements Settlement, Town, City and Metropolis. | Add Megacity and Capital progression, and store unlocked territory size independently of earned city rank. |
| Existing urban expansion surveys connect real districts inside the current survey boundary. | Reuse their planning, construction, assessment, cost and graph rules after additional land is unlocked. Add the separate territorial expansion transaction. |
| The core owns dense plot-indexed state, graph-indexed trips, seeded terrain and a versioned snapshot ABI. The browser workers and renderers also allocate by size. | Add a tested resize transition, a size-independent planetary terrain address, and revision-aware worker and renderer updates. |
| The universal map already uses body IDs, cube-sphere terrain tiles, local city footprints, and camera-relative transitions. | Add authoritative territory footprints, direct surface picking, founding previews and mixed-size settlement rendering. |
| `src/advisor-auto.ts` checks current confirmed funds, prioritizes emergencies, chooses eligible districts and defers failed unchanged placements. | Expose authoritative territorial expansion candidates to the advisor and make expansion a normal funded Auto action. |

Relevant established designs and constraints are documented in [City simulation progress](CITY_SIMULATION_PROGRESS.md), [City implementation plan](CITY_SIMULATION_IMPLEMENTATION_PLAN.md), [Urban layout progress](URBAN_LAYOUT_PROGRESS.md), [Urban expansion implementation plan](URBAN_LAYOUT_AND_EXPANSION_IMPLEMENTATION_PLAN.md), [Universal map plan](UNIVERSAL_MAP_IMPLEMENTATION_PLAN.md), [Planetary 4X](PLANETARY_4X.md), [PEXI Advisor](PEXI_ADVISOR_PLAN.md), [Map planning UI concepts](MAP_PLANNING_UI_CONCEPTS.md), and [City simulation reference](SIMCITY4_GAMEPLAY_REFERENCE.md).

### 2.1 Fixed-location code cutover

Fresh managed campaigns begin with a selectable planet surface and an empty settlement registry. Remove the compulsory fixed founding spots from the normal managed-player workflow. Names such as Neon Bay, Prism Coast, Iron Ridge and Sunreach may be selected as names or terrain/layout templates without defining preset coordinates, preset territory claims or automatic founding targets.

| Current hardcoded dependency | Replacement in the dynamic workflow |
| --- | --- |
| `Campaign::new` inserts `neon-bay`, `prism-coast`, `iron-ridge` and `sunreach` at four hardcoded positions. Campaign initialization currently requires a founded active city. | Initialize the pre-founding campaign/planet view with its world seed and body context, then establish the first real 12 × 12 city only when the player confirms a free surface location. Create location records through validated founding instead of inserting the four predefined sites. |
| `Campaign::discover` creates `moon-base`, `mars-base`, `tide-garden` and `stone-ring` at fixed landing positions. | Separate body discovery, landing-supply and licensing records from settlement records. A newly surveyed body exposes eligible surface selection. Keep existing orbital mission destinations and supply requirements. A city record is allocated only on successful founding at the chosen location. |
| `Campaign::found` takes a predefined location key, derives the child city ID from `locations[0]`, and adds specialized projects by matching the Prism Coast, Iron Ridge and Sunreach IDs. Campaign atlas selection and mission logic also depend on the first location. | Use explicit `campaign_id`, `home_city_id` and authoritative atlas seed/body metadata. Allocate city and location IDs independently of array order and name. Derive recommended specialization and starter projects from selected terrain, actual resources, player choices and approved funding. Preserve established source/target IDs for missions. |
| `src/profiles.ts`, `src/game-menu.ts` and `index.html` expose fixed-size city presets and the default Neon Bay name. `main.ts` falls back to `neon-bay`, selects `locations[0]`, and calls `campaign_found` using `regionSite`. | Offer terrain/layout preferences and an initial 12 × 12 managed city. The selected city or pending founding preview is explicit state, with a nullable selected location before the first city. Submit the validated surface address and quote. A default display name never implies a founding position. |
| `src/universal-map/map.ts` builds pins for every predefined location and resolves their coordinates through `location.position`. | Render pins and territory boundaries for actual founded cities from the territory registry. Render an on-demand founding preview at the picked unclaimed point. Remove undeveloped preset pins from new and migrated campaigns and replace the old predetermined-site selector with free surface selection. |
| `src/surface-materials.ts`, terrain workers and local renderers use settlement IDs such as `iron-ridge`, `prism-coast`, `tide-garden` or the `neon-bay` fallback when resolving surface materials and climate. | Derive actual biome, geology, resource characteristics, shoreline and local materials from the host body, surveyed geographic coordinates and versioned terrain record. Retain legacy lookups solely for decoding old saved terrain or explicit Sandbox fixtures during migration. |
| Campaign and browser regressions select fixed keys such as Prism Coast. | Keep the original fixtures as save-migration regressions. New founding, expansion, switching and trade tests choose arbitrary distinct surface addresses and use the returned persistent IDs. Include the first city and newly surveyed bodies with no predefined settlement pins. |

**Existing saves**

Preserve already founded cities at their original saved geographic positions with their existing IDs, names, current dimensions, progress, buildings, routes, residents, treasury, goods and history. Convert them into dynamic territory records and allow future ring purchases when eligible. Remove the unused fixed-location settlement placeholders from the list of selectable city locations. If an old mission or survey refers to an undeveloped placeholder, retain its address and reference as a surveyed delivery/landing record until the mission or establishment workflow finishes. It must not reserve a phantom 128 × 128 city territory or force the player to establish a city at that placeholder. Keep the original world IDs and mission semantics; preserve any legacy coordinate mapping needed for return navigation. A migrated already-founded Neon Bay remains Neon Bay, with the same location and current state.

The cutover is complete when a new managed campaign creates zero predefined city locations, the first and subsequent city placements work without a hardcoded location key, existing founded legacy cities restore at the correct geographical positions, and no empty legacy preset blocks otherwise valid founding. Remove the live fixed-position founding and biome-selection branches once equivalent behavior and migration fixtures pass. Keep legacy decoding isolated at the save boundary rather than duplicating the old and new normal gameplay workflows.

## 3. Territory geometry and progression

The founding coordinate is the center of a permanent city-local tangent frame on its host body. Use the existing 50-scene-unit plot pitch and the universal map's city-to-surface scale. The initial 12 × 12 grid is centered inside the final 128 × 128 reserved square. Subsequent unlocked squares grow symmetrically north, south, east and west, including the corners. The anchor and orientation stay fixed for the lifetime of the city.

| Earned rank required | Unlocked size | Total plots | New plots | Ring width on each side | Area relative to Neon Bay |
| --- | ---: | ---: | ---: | ---: | ---: |
| Settlement | 12 × 12 | 144 | 144 initial | — | 0.14 × |
| Town | 24 × 24 | 576 | 432 | 6 plots | 0.56 × |
| City | 48 × 48 | 2,304 | 1,728 | 12 plots | 2.25 × |
| Metropolis | 64 × 64 | 4,096 | 1,792 | 8 plots | 4 × |
| Megacity | 96 × 96 | 9,216 | 5,120 | 16 plots | 9 × |
| Capital | 128 × 128 | 16,384 | 7,168 | 16 plots | 16 × |

```
┌──────────────────── 128 × 128 reserved territory ────────────────────┐
│                 ┌────────── 96 × 96 ──────────┐                     │
│                 │       ┌── 64 × 64 ──┐        │                     │
│                 │       │ ┌─ 48 × 48 ┐│        │                     │
│                 │       │ │ 24 × 24  ││        │                     │
│                 │       │ │ [12 × 12]││        │                     │
│                 │       │ └──────────┘│        │                     │
│                 │       └─────────────┘        │                     │
│                 └──────────────────────────────┘                     │
└───────────────────────────────────────────────────────────────────────┘
```

Each ring unlocks as one funded transaction. New parcels retain natural terrain, surveyed elevation, water, forests and protected zones. Actual roads, utilities, facilities and buildings in the ring become separate normal construction projects. Existing streets, districts and parcels keep their geometry and identity. The next outer ring is visible as a survey preview but unavailable to construction until expansion commissions.

The player's earned rank and unlocked land size remain separate. Rank rewards and building unlocks can be earned before the player purchases a corresponding ring. Even if several ranks have been earned, ring transactions must proceed in order. A temporary population decline cannot revoke earned rank or already commissioned territory.

### 3.1 Territorial separation

- On founding, reserve the complete 128 × 128 footprint immediately. Display the 12 × 12 playable area and the reserved maximum boundary on the surface map.
- A candidate settlement is eligible when its complete reserved footprint has no interior overlap with the reserved footprint of any other settlement on the same body. Checking only the candidate center or the current unlocked grid is insufficient. Adjacent territories may share a boundary edge. On a flat aligned frame, two maximum territories normally need at least 128 plot widths between centers along one axis.
- Use the authoritative body-local spherical footprints and a spatial index across cube faces. A conservative bounding cap provides a broad-phase check; exact projected polygon intersection decides ownership. Validate face seams, poles and the antimeridian. Different bodies have independent territory registries.
- All cities use their original territory throughout their lifetime. Further founding cannot reduce an existing city's future expansion potential. Roads and cargo connections between territories use the regional transport workflow and do not transfer parcel ownership.
- A settlement can occupy a mixed land-and-water territory. Natural water and protected terrain remain part of its geographic claim and do not count as developable plots.

## 4. Progression and expansion conditions

The following proposed Standard-profile thresholds build on the implemented Town, City and Metropolis population gates. A rolling consecutive-day stability check governs territorial expansion rather than altering the historical stage grant behavior. The two new ranks use the same Rust-owned daily reporting and milestone mechanism.

| Next size | Population | Occupied homes | Employed residents | Minimum power and water delivery | Satisfaction | Stable for |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 24 × 24 | 64 | 32 | 16 | 90% | 35 | 7 game days |
| 48 × 48 | 200 | 100 | 100 | 90% | 45 | 14 game days |
| 64 × 64 | 750 | 375 | 375 | 95% | 55 | 30 game days |
| 96 × 96 | 2,500 | 1,250 | 1,125 | 95% | 60 | 60 game days |
| 128 × 128 | 6,000 | 3,000 | 2,700 | 97% | 65 | 90 game days |

Additional rules apply at every ring:

- The required earned rank must be present. City rank retains the existing requirement for completed school and clinic visits. Megacity and Capital also require an operating school and clinic, adequate waste-treatment capacity, and an accessible job base. Measure supplied capacity and actual operation, including available staff.
- Use confirmed daily simulation samples. Utility delivery is the lower of delivered/demand for power and water. A measured zero demand counts as fully supplied only when the corresponding network is operational for the occupied city. Missing history or unfinished requirements produce an explicit progress state.
- Require waste-treatment capacity at least sufficient for current projected occupied housing and operating firms, plus the existing advisor's 15% forward capacity margin. Waste storage must be stable or declining over the most recent seven days. Persistent unmet healthcare or emergency-service coverage blocks higher ranks until the service plan has an operational resolution.
- Require one valid connected road and utility expansion approach into the next surveyed ring, with a priced starter infrastructure plan. Use the existing terrain-aware assessor and account for water, bridges, slope, closures and genuinely protected land.
- Block expansion during an unresolved critical disaster or territory-changing transaction that prevents safe execution. Routine construction, freight, passenger trips and occupied buildings elsewhere continue. Restore critical infrastructure before adding dependent development.
- Require a valid funded proposal and the protected operating reserve in §5. A negative operating cash flow alone does not block a wealthy city; the actual available funds and debt obligations determine affordability.

Progress is visible as exact requirement values, including sustained-day count, current residents, jobs, utility delivery, service readiness and available versus required credits. Manual expansion is available once these conditions pass. PEXI additionally requires demonstrated land pressure (§8).

For difficult terrain, the founding preview must verify that the initial 12 × 12 can accommodate a feasible starter district, Town housing and jobs, essential utility sources and at least one exit into the next ring. Survey the reserved territory for future connected developable corridors. Show coastal, mountainous and protected sites honestly and offer another point when the initial city cannot feasibly progress. Preserve terrain diversity and existing bridge/earthworks rules.

## 5. Budget, approval and commissioning

Expansion is a first-class management transaction, using the same authoritative treasury and commitment invariants as construction. The proposed Standard land-survey and expansion fee is 250 credits per newly unlocked plot. A ring's price includes its footprint, including protected land; the preview separately reports buildable plots. Infrastructure costs depend on the assessed real road and utility work.

| Expansion | New plots | Base expansion fee | Proposed minimum operating reserve |
| --- | ---: | ---: | ---: |
| 12 → 24 | 432 | 108,000 | 50,000 |
| 24 → 48 | 1,728 | 432,000 | 100,000 |
| 48 → 64 | 1,792 | 448,000 | 150,000 |
| 64 → 96 | 5,120 | 1,280,000 | 300,000 |
| 96 → 128 | 7,168 | 1,792,000 | 500,000 |
| Total | 16,240 | 4,060,000 | Tier-specific reserve |

Calculate affordability using actual credits. `available = treasury - committed`. The protected reserve is the greater of the tier minimum or projected next 30 days of essential operating expenses plus debt due in those days. Estimate operating expenses using actual recent daily expense categories and the assessed starter infrastructure's operating costs. The required amount equals the expansion fee, assessed starter road/utility/construction cost and protected reserve. Existing commitments are already excluded from available funds. Honor enabled investment allocations. Rates, reserves and stability periods remain configurable in the authoritative balancing rules and must be validated against lower-budget profiles, regional funding transfers and the Standard 2 billion credit profile.

**Assessment → approval → commissioning**

1. Rust previews the next ring as immutable data, including exact territory bounds, current/target size, requirements, land availability, infrastructure assessment, fee, commitments, reserve and relevant revisions. The preview changes no treasury, parcels or simulation state.
2. Manual approval or PEXI submits the proposal ID and expected city, territory, plan and financial revisions. Rust revalidates actual affordability, rank, ownership, eligibility and infrastructure. Concurrent acquisition, policy changes, construction spending or stale reviews require a fresh assessment.
3. Approval reserves the fee and agreed infrastructure cost exactly once, assigns a stable expansion ID, and requests the bounded resize transaction at a simulation tick boundary. A duplicate command returns the existing transaction state.
4. Build and validate the expanded candidate state and graph. Commission the ring atomically, settle the expansion fee to a conserved survey/development account and queue the existing paid infrastructure projects. Standard construction uses actual materials, crews, travel and dependencies. Keep all previously approved commitments and existing work valid.
5. Retry a recoverable failure using the same transaction ID. If validation or candidate construction fails, release unspent reservations through the normal cancellation rules and retain the previous city. After successful commission the boundary is permanent. Update UI, save metadata, PEXI and map footprints only from the accepted worker acknowledgement.

The treasury can fund an expansion even if the operating cash flow is currently negative, when the protected reserve and real proposal are fully covered. PEXI may adjust policies or investment allocations through the normal policy workflow to fund a legitimate proposal and reassess afterward. It postpones unaffordable work and displays the exact shortfall. Regional transfers, available credit and grants follow the established economy and player-approved financing rules.

## 6. Planetary founding and multi-city experience

### 6.1 Start a new game

1. The managed profile selects difficulty, initial budget and compatible home planet. Enter that planet's surface view.
2. Pan and zoom continuously and click an unclaimed point on the actual surface. The cursor is converted to an authoritative body address. Display a proposed 128 × 128 territory outline, its centered 12 × 12 starter area and terrain survey summary.
3. Move the preview freely before confirming. Apply stable snapping to the geographic founding grid and show the precise selected position. Indicate overlap, protected terrain, lack of access, environmental constraints and funding conditions with their specific reasons.
4. Name the city, review the starter district, available capital, terrain and existing species/life-support conditions. Confirm founding. Rust creates the city, registers the whole territory and opens its 12 × 12 playable area in one transaction. City identity derives from an allocated persistent ID, never its display name or preset label.
5. Start the existing construction and PEXI onboarding workflow. The preset maps remain available as terrain/layout styles rather than prescribed geographical city locations. Sandbox keeps its current creative size and editing tools.

### 6.2 Return to the planet and found another city

- The planet map displays all established cities with their current unlocked outline and maximum reserved outline, rank, name, and selected construction/finance status. Undeveloped land remains selectable on the surface. Existing city markers lead back to the same city and saved view.
- A second city can be founded at any eligible unoccupied point whose entire reserve fits outside all existing reserves. It starts at 12 × 12 even when the player leaves a 128 × 128 capital. Its treasury, commitments, labor, construction, services and earned rank are independent.
- Use the current campaign's actual funding source and verify transferred founding capital, regional stocks and authorization before creation. The normal campaign clock and offscreen settlement simulation continue. Preserve transport routes, cargo, research, orbital missions and licenses by persistent IDs.
- Offworld founding keeps existing landing, life-support, native polity and mission requirements, with free eligible placement on the surveyed compatible body. Orbital facilities and gas-giant destinations retain their existing applicable non-surface workflows.
- Expanding a city never creates an additional settlement. PEXI cannot select a new city anchor or reserve a second territory on the player's behalf.

### 6.3 UI changes

| Surface | Required behavior |
| --- | --- |
| Planet and Region | Click terrain to inspect a founding point; show valid/blocked territory preview, existing reserved outlines, physical separation, natural survey and cost. Offer Found Settlement Here or Enter City according to ownership. |
| City | Show current unlocked size and maximum size in the city header or overview. Render the locked next ring with a subtle outline and surveyed natural land. Retain current camera position and scale while a ring opens. |
| Growth and expansion panel | Show the six ranks, unlocked ring, next-ring map preview, current eligibility metrics, exact price and protected reserve, current and projected cash, and approval controls. Cities at 128 × 128 show the maximum territory with densification and service improvement actions. |
| PEXI and construction queue | Show what condition is missing, what plan will be assessed when ready, expansion reservations, commissioning progress and subsequent connected development. Successful approvals, cash transfers and cancellations appear in the existing plan and treasury reports. |
| City switch and save | Show individual city size and position in the campaign list. Restore selected body, city, camera, planning areas and local tools against the correct dimensions. |

## 7. Implementation architecture and state preservation

### 7.1 Planetary territory registry

Rust owns a campaign-level territory registry keyed by city ID and host body ID. Each record stores a canonical surface address (body ID, cube face and validated surface coordinates), persistent local tangent frame, generator version, maximum dimensions, unlocked dimensions, territory revision and optional pending expansion ID. Retain the existing display location metadata and stable city IDs for campaign routes.

Surface hit-testing uses the existing universal map coordinate transforms, with a single authoritative city-to-surface conversion for footprints, picking, terrain sampling and ownership validation. Quantize input deterministically in Rust. Fresh profiles contain no predefined settlement coordinates. Existing founded locations remain at their saved positions. The pending and committed footprint indices include the full reserved area, including proposed founding reservations, so simultaneous requests cannot create overlap.

Use the terrain generator's body seed and canonical geographic position. Generate local terrain from the same spatial source as neighboring planetary tiles. Some current terrain formulas normalize coordinates using the current map span; replace those size-dependent inputs with a stable territory frame for new cities. Existing commissioned terrain, earthworks, channels, flood history and protected land are preserved. Adjacent generated rings meet existing boundaries seamlessly. Water, coastlines, heights, road grades and buildability remain deterministic when the same coordinates are surveyed again or the city is reopened.

### 7.2 Size-independent identities and safe simulation expansion

Use a permanent 128-wide territory coordinate grid for externally persistent parcel addresses. For unlocked side `S`, the centered active territory spans `[64 − S/2, 64 + S/2)` on both axes. If a dense array retains current local row-major indexing, an existing local cell `(x,z)` becomes `(x + (newS − oldS)/2, z + (newS − oldS)/2)` during resize. Its geographic territory address and building identity remain unchanged.

Keep current dense Rust arrays for active gameplay, allocating the new active size only when commissioned. Use a single resize transition with validated old-to-new index maps for existing parcel, junction, street and graph-link references. Continue using stable building IDs, project IDs, household/person IDs, shipment IDs, bus route IDs, visitor IDs and regional IDs. Explicitly enumerate and migrate every legacy dense plot or network index reference before integrating a save-format update.

| State group | Required post-expansion invariant |
| --- | --- |
| City parcels, buildings and development areas | All existing lots remain at their original geographical position with the same building ID, kind, density, condition, ownership and reservation. Existing area polygons and surveyed master plans remain valid. |
| Street graph and roads | Keep commissioned centerlines, endpoints, graph link identities, directions, capacities, crossings and closures. Extend through legal new junctions and connect new links. Existing formerly peripheral roads remain as real infrastructure when they become internal streets. |
| Residents, job assignments and travel | Preserve identity, employment, home/work, attendance, balances, active trips, positions along links and queued route or transit state. Explicitly remap any internal node/plot index. Do not drop passengers or reset clocks to recover from a bad transition. |
| Utilities, safety and terrain | Preserve commissioned sources, branches, capacities, stored resources, supply status, outages, maintenance, incidents, surveyed modifications and hazards. New ring cells start with surveyed environmental state and uncommissioned services. |
| Freight, construction and economy | Preserve goods, materials, raw inputs, reserved cargo, vehicle IDs, project status, paid materials, start/finish ticks, dependencies, cash ledger, commitments and operating accounts. Expansion fees and infrastructure spending appear once in the conserved accounts. |
| Campaign and orbital state | Preserve each city's independent clock-aligned population, trade and mission references, body, licenses, regional funds, and saved views. Other cities do not change size when one expands. |

Implement a transactional runtime resize module in the Rust core, with tests for candidate validation and rollback. Keep the authoritative graph installed across the transition wherever possible. If the network representation must be rebuilt, construct a validated exact mapping for existing operational edges and vehicle occupancy before the swap. Use the current live-lane transition mechanism when a real road must change. A resize cannot silently discard the active transport graph or reconstruct residents from census counts.

### 7.3 Mixed-size cities and worker contracts

- Replace shared city-size assumptions in `Campaign::found`, `Campaign::validate`, city switching, founding terrain generation, regional footprints, orbital source lookups and all applicable snapshot restoration paths. Each city is authoritative for its own dimensions.
- Define a small ABI/message contract for territory assessment, expansion approval/cancellation, confirmed expansion state, dynamic founding, city switching and rendering metadata. Extend existing `management` and `campaign` messages. Include city ID, active dimensions, immutable geometry revision and transaction ID. Worker acknowledgements drive the frontend.
- `src/population.ts`, `src/population.worker.ts`, `src/residents.ts` and `src/engine.ts` must retain an authoritative engine instance across resize. Copies of Wasm buffers must be made before memory can grow. Rebind views when sizes or buffer ownership change. Keep 10 Hz scheduling and bounded accelerated work.
- Replace `main.ts`'s profile-fixed active size with confirmed city metadata. Keep city-specific camera, zoom, input, lot selection, plans and render caches. Update `city.ts`, terrain, tiles, street and layer renderers using the established worker pipeline. Discard stale geometry and assessment responses tagged with previous city ID or size revision. Dispose of old GPU buffers without flickering or replacing the visible built city with a blank map.
- Regional and planet rendering use the confirmed active-size outline and full reserve outline. When the city expands, the footprint grows on the globe at its true relative scale. Preserve the landing point and camera location.

### 7.4 Save migration and persistence

Introduce the next compatible binary snapshot schema with explicit territory registry, independent city dimensions, expansion transaction history, stable parcel mapping and saved per-city Auto preferences. Version 2 full-state saves retain their existing outer layout, with worker-approved metadata as required. Existing version 1 Sandbox layout files remain supported.

For legacy managed saves, infer the current unlocked dimensions from authoritative state and create a territory centered at the saved planetary location. Preserve their current sizes, cities, buildings and progress. A legacy size between two new tiers may expand to the next larger tier once its requirements pass; it must never shrink. Existing city ranks and grants remain earned. Check maximum footprints for overlaps during migration. Preserve any overlapping legacy settlements and flag the specific contested future land for a player-resolved migration; do not relocate, delete or duplicate cities or grant contested land. All newly founded territories must pass the normal disjoint-reserve check.

Validate ownership, size bounds, stable IDs, funds, references, pending reservations, graph and all city snapshots before replacing the running campaign. Support save/reopen during preview, while expansion funds are reserved, immediately after commission, during active infrastructure construction and after switching between different-sized cities. Preserve the existing bounded snapshot policy and measure worst-case multi-city saves; use explicit versioned retention/compaction for retired simulation history where necessary.

## 8. PEXI automatic territorial expansion

The existing Auto Play control also authorizes territorial expansion for the established city. Persist its per-city enabled state so a player can leave a city for the planet or another city and return to find its development continued. Auto Pause disables new automatic actions. The active city and offscreen cities run through one acknowledged expansion workflow; schedule bounded background decisions fairly on the confirmed campaign clock. Never use frame-rate-dependent approvals. The player exclusively selects founding locations.

### 8.1 Decision policy

PEXI checks land pressure once per simulated day after confirmed daily reports, and reevaluates immediately when a relevant funded project, policy or infrastructure repair completes.

1. Handle actual critical recovery, emergency dispatch, damaged buildings and blocked construction prerequisites. Preserve operating utility and waste headroom before increasing planned occupancy.
2. Use actual housing, job, service and industrial demand. Check the existing survey for eligible serviced or connectable vacant plots, including infrastructure reservations and approved construction. Continue useful infill and valid funded work while the city can accommodate the next development batch.
3. Consider the next ring if at least 65% of currently developable land is developed or validly reserved and measured growth demand remains unmet, or the assessor confirms that a needed funded housing/job/service project cannot fit within existing land. Exclude permanently protected terrain, water and inaccessible land from the developable denominator. A simple count of all painted tiles is inadequate.
4. Ask Rust for the next-ring assessment. Display the next rank/size and actual missing conditions if blocked. Prioritize feasible services, access, jobs or housing that satisfy an unmet requirement. Likewise defer if there is no eligible expansion approach. Retain normal construction and policy activity.
5. If the authoritative assessment is eligible, compare the total price plus protected reserve with fresh available funds and allocations. Apply a valid policy adjustment through the existing workflow if appropriate and reassess. Approve through the same validated transaction used by the manual player. When the funds are insufficient, wait for available capital and reevaluate after a relevant finance change.
6. After commissioning and worker acknowledgement, use the actual newly unlocked ring to choose a connected district. Assess road and utility work, then add the needed employment, housing, waste, industry and civic projects gradually. Avoid commissioning the whole ring as vacant housing at once. Upgrade schools, clinics, safety, utility capacity and waste treatment alongside new residents.
7. Continue the sequence through 128 × 128, with no skipped rings or parallel expansion of the same city. At the maximum size select funded in-place density upgrades, repairs, transport and economic development according to demand. Use existing safe redevelopment rules and respect occupied buildings and protected parcels.

### 8.2 Retry, budget and offscreen invariants

- Maintain an expansion intent keyed by city ID and target ring. Avoid a second proposal or reservation while an intent is pending. Reassess changed inputs before approval and perform exact cash checks at the point of mutation. Rejected, unchanged attempts do not repeat every frame or day; key retries to relevant rank, land, infrastructure, event or financial changes.
- City-specific expansion approvals and ordinary construction share one commitment ledger and spendable balance, preventing duplicate authorizations or overcommitment. Scheduled background actions remain subject to the player's enabled Auto preference. An offscreen decision must use the correct city's latest authoritative state and budget; cap work per campaign tick and integrate with the existing offscreen scheduling.
- If an expansion is blocked, show actionable feedback in the advisor and growth panel. Continue other eligible projects and ordinary simulation without losing existing reservations or pausing the city indefinitely.

## 9. Delivery roadmap

| Phase | Implementation scope | Acceptance gate |
| --- | --- | --- |
| E1 · Territory contracts and baselines | Define size tiers, rank requirements, costs, stable body/parcel addresses, reserve geometry, state invariants and save migration fixtures. Capture existing 12, 32, 64 and 128 workloads. | Deterministic exact tier geometry, independent city metadata and documented migration/overlap behavior. |
| E2 · Free founding on the planetary surface | Rust territory registry and overlap validator, arbitrary body-coordinate founding, preview UI, new 12 × 12 managed profiles, fixed-location cutover in §2.1, existing legacy and offworld gates. | New campaigns have no predefined city locations. Found two distinct cities at arbitrary valid locations, reject overlapping reserves, preserve existing city anchors through save/reload, and migrate empty legacy markers into non-settlement survey records where required. |
| E3 · First live ring and mixed-size switching | Transactional core resize 12→24, index and road remapping, terrain continuity, dynamic worker size, renderer/camera rebind, cost and reserve accounting. Update switching for mixed dimensions. | Existing city expands with residents, live journeys, paid freight and active construction preserved; switch 12/24 cities repeatedly and restore mixed-size save. |
| E4 · Full progression to 128 | Complete ring tiers, Megacity and Capital, utility and service readiness, growth panel, regional outline changes, all five expansion costs. | Each tier is earned and commissioned in order, all rings grow symmetrically, no overlap or rank-based shrinkage, final 16,384 possible parcels. |
| E5 · PEXI expansion automation | Shared forecast/assessment, live Auto approval and follow-up build plans, blocked condition display, funding-policy reassessment, per-city Auto preferences and bounded offscreen decision path. | No manual approval needed during an authorized Auto expansion. Funds are conserved, undersized district and emergency blockers recover, and multiple cities can develop independently. |
| E6 · Long-play and regression | Native/release Wasm long-play test, browser surface/founding/resize/switch tests, mixed-size snapshots, scale/performance and failure injection. Tune thresholds, affordability and land pressure using observed gameplay. | Complete the release gates in §10 including the new automatic 100-year run. Record actual results and any terrain/profile-specific balancing limitations. |

Dependency order matters. E3 is the first complete paid live resize slice. E4 repeats the verified transaction rather than introducing separate resize implementations for each ring. E5 initially exercises the normal active-city player workflow and then verifies the background campaign path before completion.

## 10. Test plan and definition of done

### Functional and persistence verification

- Native geometry/simulation tests: all transition dimensions and center offsets; exact plot and link mapping; territory non-overlap at sides, corners, globe seams and poles; same seed and coordinate sampling consistency; invalid coordinates and terrain; quoted fees and reserve arithmetic across all rings.
- Native/Wasm command tests: propose with no side effects; reject insufficient uncommitted funds, insufficient allocation, rank, stability history, utility and infrastructure blockers; reject stale financial and city revisions and simultaneous overlaps; idempotent approvals and cancellation/rollback. Assert conserved cash and materials, no duplicate fees, no lost households, trips or project reservations. Save and reopen each transition with pending expansion, mid-construction, mid-journey, incident, freight and transit state.
- Mixed-size campaign tests: founding at arbitrary far-separated coordinates; 12 × 12 new city founded from a 64 × 64 and a 128 × 128 city; differently sized cities in the same save; independent budgets, arrival of regional and orbital cargo, shared clock, offscreen advancement, and switching without data loss. Test existing fixed-location saves and old Sandbox layouts with the legacy migration fixtures.
- Browser tests on port 5194: choose surface positions on opposite sides of the globe, display nested outlines, reject overlap, found new city, view a paid ring preview, manually approve, expand in all directions around the original camera anchor, switch cities and return from Planet. Verify no invalid geometry, workers or console errors, selected-area continuity and a visible change in planet-scale footprint. Review fixed-seed screenshots at several scales.
- Auto browser tests: start authorized Auto Play with eligible rank, land pressure and sufficient funds, observe fresh worker approval and exact commitment; repeat with insufficient cash and emergency/utility interruptions, verify no unauthorized transaction, fund the city or solve the actual blocker and observe automatic retry. Pause Auto and require no new automatic actions. Run one active and one offscreen city with independently enabled Auto.

### Long-duration simulation and balancing

Add a reproducible extension of `bench/advisor-long-play.mjs` and the existing native bridge that records territory size, ring assessments/commissions, rank, denied reasons, actual treasury and committed cash, population, employment, aggregate developable land, operating services, waste, construction queue, snapshots and offscreen settlements. Use the same scenario engine and decisions as live Auto. Keep annual save/reload and daily cash invariants.

| Scenario | Requirement |
| --- | --- |
| Seed 1842, Standard profile, 2 billion credits, initial 12 × 12 | Run Auto for 100 simulated years sequentially (36,500 days). Show actual progression through the funded ring gates, with no unresolved avoidable land-capacity approval loop. Reach 128 × 128 in the balanced ample-capital reference scenario. Record precise expansion years and measured population, available treasury, commitments, projects and waste. |
| Lower starting capital and an initially unaffordable ring | Demonstrate a legitimate wait, spendable balance protection, valid income/funding or policy recovery and automatic expansion when the complete quote and reserve become affordable. |
| Coastal, mountainous and offworld viable founding sites | Verify determinism, retained environmental restrictions and connected growth. Diagnose genuinely unsupported founding sites before city creation. |
| Multiple independent starting locations, new 12 × 12 city beside an established city | Stress competing proposal revisions and offscreen decisions, then switch, restore snapshots and continue expansion without cross-city interference. Settlement reserves must remain disjoint for the entire run. |
| Capital at 128 × 128 | Exercise density upgrades, maintenance, infrastructure improvement and actual regional trade. Confirm healthy operation within the territorial limit and no attempts to unlock a larger surface. |

Capture matched release Wasm before/after measurements on an idle machine at 12 × 12, 32 × 32, 64 × 64 and 128 × 128. Exercise the existing 100,000-resident 3,600-tick workload and comparable mid-trip growth transitions. Report p50/p95 tick times, frame time/FPS, visible uploads, snapshot size, graph nodes/links, memory and worker scheduling. Target the established 10 Hz simulation, roughly 60 FPS, sub-10 ms p95 road-editor target, and provisional 15% comparable hybrid tick-regression budget. Measure resize latency separately from normal ticks and keep expensive terrain/geometry work off the renderer main thread. Multi-city save sizes must fit the existing bounded snapshot policy or undergo an explicitly validated compatibility change.

Run `cargo test`, `cargo clippy --all-targets -- -D warnings`, `npm run unit`, `npm run lint`, `npm run build`, and the relevant campaign, planetary, road, large-map, advisor, service, management and save/load browser scenarios. Update city simulation and urban layout progress with actual verified results. Refresh Graphify and remove temporary test outputs for the individual runs.

## 11. Release decision

The feature is complete when a fresh managed game can be founded freely at an eligible planet-surface coordinate, start at 12 × 12, expand symmetrically through every earned and paid ring to 128 × 128, remain attached to its fixed reserved territory, and coexist with other independently growing cities. PEXI must perform the approved automatic expansion and follow-up development without manual intervention, while honoring the current finances, emergency priorities and authoritative ownership. Existing saved cities, buildings, residents, transport, finance and operational state must survive expansion and mixed-size campaign navigation.

Balancing must be reviewed against the 100-year Auto results before release. This plan deliberately gives explicit initial values so that progression can be tuned from actual demand, capacity, income and infrastructure performance.

## 12. Implementation and verification notes

The current implementation adds Rust-owned territory metadata and centered ring transactions, geographic terrain sampling, migration of founded legacy locations, planetary surface picking, independent 12 × 12 founding, mixed-size full-state persistence, and per-settlement PEXI Auto. The UI recreates its size-dependent renderer from the committed simulation snapshot on a map-size change.

The reference run uses the actual daily simulation ticks and the shared Auto policy, construction and expansion decision functions. A native bridge records the same engine commands and checks cash conservation and snapshot reload at checkpoints. During balancing, the first run exposed insufficient satisfaction at 96 × 96. A subsequent free-founding run exposed a park assessment whose initial single-lot scope excluded street access. The neighborhood park survey now includes surrounding road junctions and selects areas near underserved homes. The resumed city reached satisfaction 65 at day 780.

| Verified flow | Observation |
| --- | --- |
| Legacy migration | The founded city retains its saved position and ID. Empty preset locations are removed. |
| Browser founding | Two independent settlements founded at selected surface coordinates. |
| Live browser Auto | Actual ready 12 × 12 settlement automatically approved its first ring and reopened at 24 × 24. |
| Offscreen Auto | Rust advanced a ready offscreen city to 24 × 24 while the selected settlement remained 12 × 12. |
| Funding recovery | An actual regional founding transfer left positive but insufficient credits for a ring. Rust rejected the purchase atomically, municipal finance restored the shortfall, and the enabled offscreen city then expanded. The operating reserve excludes one-time founding and land purchases. |
| Mixed-size backup | Browser imported real 24 × 24 and 128 × 128 simulations and navigated 24 → 12 → 24 and 128 → 12 → 128. The exported Capital save restored over 7,000 residents with PEXI Auto running. |
| Mature-city simulation | Before and after eliminating redundant job and staffing searches, the same 96 × 96 native checkpoint produced byte-identical snapshots after 10,800 ticks. Median day-averaged tick time was approximately 0.361 ms before and 0.283 ms afterward. |
| Native 100,000-resident benchmark | 3,600 motion ticks before and after a live hybrid graph expansion, p95 3.603 ms and 4.138 ms respectively (14.82% change). The test passed its 15% provisional budget. |
| Browser 128 × 128 stress | The 100,000-resident scenario passed layout editing, stale jobs, zoom and backup round-trip checks. The sampled close-view HUD reported 60.1 FPS and 5.40 ms p95 simulation tick. |

The free-founding release-Wasm reference run purchased these five rings with assessed and reserved starter construction. The ledger and snapshot checks were successful at every transition.

| Expansion | Game day | Residents before purchase | Land fee | Assessed starter work |
| --- | ---: | ---: | ---: | ---: |
| 12 → 24 | 16 | 96 | 108,000 | 33,900 |
| 24 → 48 | 58 | 312 | 432,000 | 58,900 |
| 48 → 64 | 199 | 930 | 448,000 | 101,400 |
| 64 → 96 | 606 | 2,850 | 1,280,000 | 28,900 |
| 96 → 128 | 1,087 | 7,310 | 1,792,000 | 11,400 |

The release-Wasm run reached Capital at 128 × 128 and recorded 7,328 residents, 3,664 employed residents, satisfaction 71, 652 commissioned buildings, 1,896,458,349 treasury credits and no blocked construction at day 1,088. All 262 ordinary Auto approvals passed their funding preflight. Every ring reserved its quoted starter construction cost exactly, and cash conservation and full-state reload checks passed. The playtest resumed from real saved checkpoints during advisor and reserve corrections; its simulation clock, citizens and purchased territory were preserved throughout.

The separate native run purchased its 128 × 128 ring on day 1,082, then continued through day 1,090 with the latest core. It finished at 7,066 residents, satisfaction 70, 656 buildings, and 1,898,737,295 treasury credits, with a further funded project approved at maximum territory and zero cash approval failures.

The territorial fee and operating reserve are enforced by Rust. Before a ring qualifies, the UI displays a provisional 100,000-credit allowance. Once eligible, Rust assesses terrain-aware approaches from existing serviced streets and selects funded starter road and utility work. Manual players reserve the land fee and exact starter cost, then commission or cancel. The reservation shares the construction commitment ledger, survives v31 full-state saves, and releases its funds when cancelled or when revalidation fails. Auto performs the same reservation and commission automatically. Live resizing can wait for active road transitions to drain.

Expansion also requires seven consecutive daily waste measurements. The measured backlog (cumulative generation less disposal) must remain within one average day's generation of the first measurement, allowing for refuse in transit. The existing 15% projected treatment margin and higher-rank school and clinic requirements remain in force. Auto can request additional waste facilities when the measured backlog grows beyond that tolerance. Legacy saves begin collecting the seven-day window on their next simulated day.

The 100-year runner supports separate native scenarios at full simulation fidelity, with 36,500 days and 3,600 ticks per day per scenario. It records measured site conditions, daily approval affordability, conservation of account balances, ring transactions and periodic snapshot reloads. `PEXI_STOP_SIZE=0` continues simulation at maximum territory. The seed-1842 founding surveys identified these viable 12 × 12 starting locations before the extended runs:

| Terrain | Surface coordinates | Buildable parcels | Water parcels | Floodplain parcels | Elevation range |
| --- | --- | ---: | ---: | ---: | ---: |
| Inland | (0.24, 0.42) | 144 | 0 | 0 | 2 |
| Coastal | (-2.4, -1.1) | 89 | 55 | 79 | 2 |
| Highland | (0.05, 0.1) | 144 | 0 | 5 | 4 |
| Floodplain | (-4, -1.5) | 144 | 0 | 144 | 0 |

The initial extended runs exposed a repeatable utility-placement failure. At day 730, inland demand was 5,864 power units with 5,742 delivered, despite 22,401 units of total generation capacity. Six buildings lacked supply while Auto repeatedly funded the same unrelated district. Utility proposals now survey the actual underserved site and surrounding street connections across active-city, offscreen and native Auto pathways. The simulations resumed from their full checkpoints, and all four reached 96 × 96 with zero cash approval failures by their latest confirmed checkpoints (days 780–1,080). Their latest populations were 3,580–3,824. Auto-generated district identifiers include the map size to preserve the intended location after a ring unlocks.

Native tests and the full 185-test Wasm integration suite passed after the staged transaction and waste-history changes. Focused Auto and territory regression tests passed after the utility placement correction. The local browser confirmed manual reserve/cancel, automatic first-ring commission, two independent founding sites, and mixed-size round-trip switching. The four full-length scenarios are running with persistent checkpoints and reports. The full 100-year multi-terrain balancing gate requires completed simulations and remains open until all requested runs finish.

### Extended run continuation (December 22, 2026)

The checkpoint sequence below records the actual long-running scenarios after the first two cities commissioned the final territory. Every ring used the existing stability, population, service, land-pressure and funding gates. The other two cities continue to develop within their unlocked territory while working toward the remaining satisfaction requirement.

| Terrain | Latest sampled day | Unlocked size | Residents | Satisfaction | Available credits | Cash approval failures |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Inland | 3,300 | 128 | 11,878 | 65 | 1,503,389,207 | 0 |
| Coastal | 1,920 | 96 | 9,626 | 60 | 1,771,547,645 | 0 |
| Highland | 3,420 | 128 | 8,070 | 69 | 1,584,050,323 | 0 |
| Floodplain | 3,960 | 96 | 9,320 | 49 | 1,437,861,382 | 0 |

Inland commissioned its last ring on day 2,296, and Highland on day 2,902. The extended tests also identified utility shortages at reserved buildings, waste collection congestion, historical freight slot growth and long-term operating deficits. Version 32 retained shipment IDs while compacting the physical vehicle slots. Version 33 preserves the recent journey average independently of lifetime travel totals, and reuses the measured historical average when loading earlier versions. A native parity regression verified byte-identical simulation state and final render samples after 7,200 ordinary and presentation-sparse ticks. The headless runner executes all 3,600 simulation ticks per day and samples the final presentation only once per batch.

Further Auto placement surveys target the actual waste backlog and available amenity around homes. Daily private-sector job matching can move a resident at home to a funded, reachable vacancy with a substantially shorter journey. Working-capital transfers from the municipal treasury are limited by the measured operating surplus, with ordinary private reinvestment retained. The runner records monthly treasury income and expenditure categories alongside daily cash conservation. These changes are being exercised on the resumed checkpoints. The four 36,500-day acceptance runs are still in progress.

A coastal checkpoint at day 2,130 showed repeated park proposals on vacant but isolated parcels. A rejected survey now temporarily excludes that district and its immediate neighborhood from subsequent automatic surveys. The active advisor, background advisor and native runner share this rule. Coastal commissioned five more park projects by day 2,160, with satisfaction rising from 62 to 63. The authoritative Capital satisfaction and stability gates are unchanged.

Schools and clinics now allocate staff against measured daily demand and supplied facility capacity, including 15% headroom. Staff reassignment occurs at home outside active appointments. Emergency capacity, physical buildings and normal payroll remain in the simulation. The four runs resumed from actual verified day 3,630 (Inland), 2,130 (Coastal), 3,600 (Highland) and 4,500 (Floodplain) snapshots. The native suite reported 77 passed and one ignored, and all 190 Wasm tests passed, including the new survey retry and staffing regressions. Cash conservation is checked daily. The full-length results remain pending.

The coastal day-2,370 checkpoint exposed a circular trade between ordinary workshops buying recycled material. Workshops now retain their actual one-day production buffer when selling surplus material, and scarce private working capital is allocated proportionally to identified business deficits. A three-day replay from that checkpoint reduced newly allocated shipment IDs from 4,359 to 2,646, raised the number of payroll-funded businesses from 37 to 106, and conserved the 2,003,200,000-credit total.

Floodplain's day-5,550 snapshot exposed road congestion holding waste trucks at a fully occupied exit for up to 88 days. New vehicles wait at their source when a junction's departure queue is full, and aged curb queues can access available exits and release blocked road cycles. The real day-5,880 checkpoint contained 67 waste shipments in transit. After three days the prior engine still had 68 in transit, while the corrected engine delivered every in-transit waste shipment and retained one new blocked reservation. Satisfaction was 56 in the prior replay and 61 in the corrected replay. Both conserved the original 2,003,200,000-credit total.

The native before/after tests of the derived active-resident and lane indices advanced 10,800 ticks from each of the four actual archived checkpoints, yielding byte-identical snapshots and matching city state. Timings varied under simultaneous tests. The existing release-mode 100,000-commuter benchmark passed with p95 tick times of 4.293 ms before its geometric extension and 3.920 ms afterward. These are concurrent-machine results, not an idle-machine Wasm comparison.

The Auto advisor now surveys parks using the real resident count and remaining local amenity benefit, and uses the same funded operating job capacity as the Rust migration and matching logic. Consumer demand scales with current household membership and is limited by real goods and household balances. Recovered-material workshops can use stock beyond outstanding construction commitments. The long-run resident allocator reuses a departed slot only when approaching the existing 100,000 resident-slot limit, retaining active resident IDs and any slots referenced by financial, civic or transport state. The harness verifies every recorded ring transition and will report a failed acceptance condition if a full 36,500-day run does not earn all five rings.

The day-2,940 Coastal and day-4,440 Highland snapshots showed substantial private cash held in profitable workshops while retail employers could not cover payroll. Ordinary firms now distribute part of surplus above their actual operating buffer into the private investment account, and the operating job capacity is bounded by fundable daily wages. In three-day replay, Highland's payroll-funded firms rose from 95 at the checkpoint to 157 under the corrected rules (99 under the prior rules). Its retail balances increased to 1,932,415 credits while workshop balances declined to 5,061,267 credits. Both runs conserved cash. The native and Wasm save formats now normalize 32-bit and older 64-bit path sentinels. Release Wasm loaded all four archived native city snapshots and verified their original clocks, balances and territory. The browser also restored a real 128 × 128 checkpoint and successfully switched 128 → 12 → 128.

Floodplain subsequently showed occupied source departure queues and hundreds of blocked freight reservations. Cargo routes now check actual directed connectivity, preserve temporarily blocked construction shipments at their source, and reassess unlaunched reservations after sustained route loss. Waste reservations may be redirected to reachable operating treatment without recreating their cargo. Road routing accounts for downstream queue delay, and scheduled service vehicles have reserved admission space at congested source curbs. From day 7,200 to 7,530 the actual Floodplain run reduced blocked goods shipments from 372 to 26 and blocked waste shipments from eight to one while continuing funded construction.

PEXI also surveys employment using measured occupied homes and funded job capacity within neighborhoods, and places education and clinics near observed service demand. Relocation searches now evaluate homes in exact rent and site order and cache reachable nodes within the pass. A complete day from the archived Highland day-4,500 checkpoint produced byte-identical snapshots before and after, with 6,050 residents and conserved balances. The full four-terrain acceptance test remains open.

At Floodplain day 7,620, resident-weighted amenity had reached 98.7, while 1,690 of 8,840 residents lacked local clinic access and average safety was 0.3. Repeated park approvals had little remaining amenity benefit. Auto now evaluates geographically underserved healthcare and education, and can fund neighborhood safety when the remaining park benefit is below one average satisfaction point and the operating forecast supports additional payroll. These are ordinary assessed facilities with actual staffing and service effects.

Inland day 6,420 and Coastal day 3,420 exposed many unfunded commercial workplaces despite accumulated household savings. Ordinary supplied commercial businesses now sell labor-based services against actual staff attendance and household payments after rent. Each sale has finite attended capacity and a matching ledger transfer. PEXI defers additional employment construction when existing unfunded private posts already meet its proposed batch target. A seven-day Coastal checkpoint replay raised funded firms from 119 to 156, operating job capacity from 2,885 to 4,339, and employed residents from 5,531 to 5,760 compared with the prior engine. Both replays conserved 2,003,200,000 credits. The four terrain runs resumed at days 6,420, 3,420, 4,620 and 8,310 respectively. Native tests passed 92 (one ignored), Clippy passed and all 194 Wasm tests passed.

Floodplain earned its fifth paid ring at day 8,415 with 11,516 residents, available treasury after purchase 1,284,686,124 credits, and 40,940 credits committed for assessed starter work. Inland, Highland and Floodplain continue at the 128 × 128 limit. Coastal day 3,630 still had many physically available jobs without sufficient payroll. Households with discretionary savings can now purchase additional finite attended commercial services, retaining a month's rent for the additional purchases and spending at most one percent of the remaining savings each day on them. A matched 14-day Coastal checkpoint replay increased funded job capacity from 5,402 to 8,909, residents from 8,368 to 8,606 and employed residents from 6,153 to 6,275. Both simulations conserved exactly 2,003,200,000 credits. The four runs resumed at days 6,750, 3,690, 4,770 and 8,730.

All four terrains have now commissioned the five sequential paid rings. Coastal commissioned Capital on day 3,785 with 10,002 residents, a 1,792,000-credit land fee and 131,400 credits committed for assessed starter construction. The full 36,500-day simulations continue at maximum territory.

| Terrain | 12 → 24 | 24 → 48 | 48 → 64 | 64 → 96 | 96 → 128 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Inland | 19 | 59 | 195 | 1052 | 2296 |
| Coastal | 19 | 63 | 181 | 699 | 3785 |
| Highland | 19 | 59 | 195 | 1044 | 2902 |
| Floodplain | 19 | 59 | 195 | 894 | 8415 |

Cargo, population, utility, construction and budget results remain under long-duration verification. The release suite passed 93 native tests (one ignored), Clippy, all 194 Wasm tests, lint, build and the updated real-founding building cashflow browser scenario.

A separate release-Wasm replay loaded the archived Floodplain day-8,730 Capital checkpoint, founded an eligible independent 12 × 12 settlement, approved its starter infrastructure and commissioned a regional corridor. A real ten-unit material shipment charged 450 credits through escrow. Shipment delivery and the full campaign state matched after a mid-shipment snapshot restore, with 2,013,200,000 total campaign credits conserved. This replay did not modify the ongoing long-play checkpoints.

Coastal day 4,110 had fully occupied housing (5,892 of 5,892) and 12,225 funded jobs for 8,416 employed residents. The local waste survey rejected every requested unit. A second assessment enlarged the same collection catchment, found a feasible 130-unit proposal for 7,200 credits and reserved precisely that amount with all 2,003,200,000 credits conserved. PEXI now retries a wider collection catchment on large maps when the first neighborhood fails, and prioritizes housing over optional amenity improvement at a well-served, almost-full Capital with funded vacancies. All four running scenarios resumed with the updated Auto logic at days 7,200, 4,110, 4,980 and 9,330.

Native mature-city profiling identified substantial time in power and water allocation. Each allocation pass now uses dense transient segment capacity and flow arrays and publishes the actual loads to the authoritative grid. The same 10,800 ticks replayed from each of the four archived checkpoints produced byte-identical full snapshots and conserved 2,003,200,000 credits. Median measured day times (milliseconds, concurrent runs) were Inland 1,329 to 1,264, Coastal 1,877 to 957, Highland 2,267 to 1,526 and Floodplain 1,437 to 1,415. The four full tests resumed at days 7,650, 4,320, 5,160 and 9,855.

The Coastal day-4,320 Capital browser import uncovered a legacy layout validation limit. Its independently founded 12 × 12 settlement had the valid unsigned 32-bit seed 3,563,704,533. Project restore now accepts the complete Rust seed range, while preserving the existing manual profile input limits. The original browser scenario subsequently passed the 128 → 12 → 128 round trip with that exact seed and two independent settlements.

Traffic now omits junction work when every incoming exit and the curb queue are empty, and avoids computing queue delay for an empty queue. Another 10,800-tick replay from each actual terrain checkpoint produced byte-identical full snapshots and conserved the same balances. Median day times in the concurrent native replay (milliseconds) were Inland 1,281 to 1,282, Coastal 1,196 to 1,056, Highland 1,583 to 1,216 and Floodplain 1,601 to 1,453. The latest release 100,000-resident benchmark measured 4.498 ms p95 for the legacy core and 4.787 ms after the hybrid extension (6.42% increase). An earlier benchmark during concurrent compilation measured 5.566 and 7.010 ms (25.94%); these are concurrent-machine timings. The four full tests resumed at days 7,800, 4,470, 5,280 and 9,990. Native tests (93 passed, one ignored), Clippy, 196 Wasm tests, lint and build passed.

Floodplain day 10,290 showed 30,274 stored waste units, including 20,001 units generated at that settlement boundary. The environmental update now measures outstanding refuse before adding the new day's waste, allowing one real collection window. Actual daily generation, truck dispatch, treatment, inventory and operating payments are unchanged. In a matched one-day replay, both engines generated a cumulative 95,615,120 units, disposed of 95,571,912 units, held 30,189 units on sites and retained 1,223,970,605 treasury credits. The resident-weighted pollution measurement was 44.9 before and 4.9 after. The seven-day replay retained actual waste generation, disposal and health changes with 2,003,200,000 credits conserved in both engines. The four continuing tests had already earned maximum territory and resumed at days 8,220, 4,950, 5,760 and 10,320. The ring gates, tax limits, construction and utility requirements are unchanged.

The clinical-health integration test now compares equal-duration snapshot branches with and without a commissioned clinic, isolating the benefit of actual treatment from naturally changing baseline exposure. The real-founding services browser scenario also passed school, clinic, maintenance, and access layer checks.

Long-duration saves now retain every active household and a bounded recent retired-household history. At the existing monthly retention boundary, older inactive records can be discarded without renumbering live household or resident identities. New household IDs increase from the last preserved ID. The existing binary schema and account balances are unchanged. The four matched 30-day native replays produced equal city UI state, simulation reports and cash/cargo audits except for the expected retired record counts. Inland retained 12,810 of 83,088 household records (snapshot 47,218,517 to 44,528,359 bytes); Coastal 11,609 of 38,777 (39,744,662 to 38,522,102); Highland 10,853 of 38,477 (37,124,135 to 35,881,055); Floodplain 12,316 of 58,644 (39,299,291 to 37,301,187). All eight snapshots reloaded and conserved 2,003,200,000 credits per city. The actual tests resumed at days 8,580, 5,400, 6,150 and 10,620.

At Coastal day 5,820, the city had recovered to positive annual cash flow but was still taxing wages at 30%, while 2,228 private jobs lacked funded payroll. Auto now reviews a one-point tax reduction at a monthly boundary after a full year of non-deficit operations, at least 97% utility delivery and a conservative post-cut forecast that retains one year's expenses and the existing 100-year deficit runway. Auto reduces the rate toward the existing 10% default within the 30% legal cap and reductions use the normal policy command. From day 5,880, a matched 14-day replay with 29% tax produced 4,057,651 municipal income and 3,970,685 expenses, compared with 4,202,838 and 4,001,750 at 30%. Neither branch created or destroyed funds; the total remained 2,003,200,000 credits. The four live scenarios resumed at days 8,970, 5,910, 6,570 and 10,950.

Coastal day 6,180 had 1,150 private assignments exceeding locally fundable payroll across 186 businesses, alongside 107 funded vacancies. Daily job matching now lets an employee at an underfunded private workplace accept a genuinely funded, reachable alternative even when its commute is longer. Workers with adequately funded assignments retain the existing shorter-commute rule; active trips and civic staff are preserved. The matched day-6,240 to day-6,254 replay reduced assignments beyond funded payroll from 1,030 to 742 (198 to 157 firms) and conserved 2,003,200,000 credits in both branches. Population continued declining in both branches during the two-week replay (9,126 versus 9,042). The four ongoing tests resumed at days 9,270, 6,330, 6,840 and 11,190.

The household budget audit now records unpaid households, households with employment but unpaid rent, households below a three-day rent reserve, households without employment and retired residents. Coastal day 6,540 had 41 unpaid households, all with employed members. Consumer purchases now preserve the three-day rent payment window already used for arrears enforcement. In a matched 30-day replay from Coastal day 6,570, households below that reserve decreased from 436 to 94, unpaid households from 63 to 56, and funded job capacity increased from 6,092 to 6,110. Population was 7,622 compared with 7,640; the total of 2,003,200,000 credits was conserved. The separate household cash buffer is retained private savings, with no change to the actual rent, wages, prices or treasury. The runs resumed at days 9,420, 6,660, 7,020 and 11,370.

At Floodplain day 12,060, the last 365 days showed a deficit of 10,774,945 credits, while the preceding 90 days lost 4,605,804. A monthly review now checks the annualized 90-day deficit against the existing 100-year fiscal reserve and can raise the tax rate by one point even before the annual trend reaches the threshold. In a matched 14-day replay, the normal policy increase from 23% to 24% reduced the actual deficit from 293,419 to 67,768 credits. Treasury and commitments were unchanged at the instant of approval and total city funds remained 2,003,200,000 in both branches. The four actual tests resumed at days 10,140, 8,370, 8,100 and 12,090.

The mature-city audit now reports actual observed recent journey samples among employed residents and the largest home/work junction groups with long journeys. At Inland day 10,290 the observed average was 197 ticks among 19,867 workers. The largest long-journey group contained 38 workers at junctions 1,123 and 1,641, with an average of 421 ticks. A separate matched checkpoint replay assessed the two commissioned road alignments and reserved a real 23,800-credit, 60-seat shuttle. It carried 4,422 completed passenger journeys over 14 days. The citywide observed recent journey average was 156 ticks with the shuttle and 158 in the control, while the targeted 38-worker group's average was 445 versus 273 ticks. The observed group does not establish a transportation benefit for an automatic purchase; PEXI keeps its existing construction rules and the new report records the measured transport demand. Both city balances conserved all 2,003,200,000 credits. The four long-play runners resumed at days 10,350, 8,970, 8,490 and 12,300.

The continuing population decline in the mature Inland and Highland runs exposed a local material settlement error. Shipments from the city's staging inventory, which includes material recovered from actual waste treatment, had credited the external suppliers account. The receiving transaction now pays the local material depot operators for these shipments. Actual imported raw inputs and goods retain external settlement. Shipment quantities, prices, reservations, construction payments and historical balances are preserved. In matched 14-day replays from Inland day 11,580 and Highland day 11,340, the old engine transferred 906,970 and 253,260 credits respectively into external supplier balances after external goods and raw stock were exhausted. The corrected replays avoided further external transfers, raised funded jobs from 17,030 to 17,487 in Inland and from 5,279 to 5,425 in Highland, and ended with 23,341 and 6,683 residents versus 23,225 and 6,613. All four replay branches conserved 2,003,200,000 credits each. The harness now records funded and unfunded jobs, external supplier balances, escrows and regional reserve accounts, and reconciles the complete account breakdown at each checkpoint. The four acceptance runs resumed from days 11,680, 13,020, 11,490 and 13,590 respectively. The full 100-year balancing gate remains open.

Inland day 13,500 still had 7,154 unfunded private jobs and 113,749,071 household credits. Its 8,668 attended commercial workers could supply at least 130,020 service units per day, while the former ordinary-plus-discretionary limit allowed at most 74,532 units for its 18,633 residents. Ordinary service purchases now receive a separate first pass. Additional demand draws at most one percent of actual household savings above a month's rent and remains limited by the available attended capacity and the existing service price. Rent and the three-day housing reserve retain priority. The paired 30-day checkpoint replays produced the following results.

| Terrain | Starting day | Residents, previous → corrected | Funded jobs, previous → corrected | Unpaid households, previous → corrected |
| --- | ---: | ---: | ---: | ---: |
| Inland | 13,500 | 18,512 → 19,116 | 14,151 → 21,419 | 104 → 73 |
| Coastal | 16,950 | 7,836 → 8,530 | 6,112 → 11,824 | 10 → 25 |
| Highland | 14,280 | 11,472 → 12,082 | 8,659 → 11,439 | 51 → 54 |
| Floodplain | 14,610 | 31,316 → 31,316 | 24,013 → 24,013 | 58 → 58 |

Every replay conserved 2,003,200,000 credits, and actual external supplier balances remained constant. All four corrected replays retained fewer households below the three-day rent reserve than their controls. The existing migration limits and actual wage funding rules remain in effect. The four acceptance runs resumed at days 13,590, 17,155, 14,400 and 14,700 respectively. The full 100-year gate remains open.

Profiling a complete simulated day from the Highland day-18,250 checkpoint measured about 1,188 ms in periodic utility operations and 2,003 ms in resident updates. A Floodplain day-17,760 replay measured about 168 ms and 2,128 ms respectively. Residual utility searches now use a dense source-node lookup, a tracked total remaining source reserve, and reusable temporary parent, queue and path storage. Source order, breadth-first traversal, physical capacities, delivered supplies and storage accounting are preserved. Matching 10,800-tick replays on all four archived Capital checkpoints produced identical SHA-256 hashes of the complete validated snapshots and conserved 2,003,200,000 credits each. Median simulated day times (milliseconds, measured while the four long-play acceptance processes were running) were Inland 2,306 → 2,171, Coastal 1,057 → 947, Highland 5,024 → 4,097 and Floodplain 4,334 → 4,020. These are concurrent checkpoint measurements. The full runs resumed at days 17,820, 23,490, 18,300 and 17,820 respectively, with all authoritative ticks retained.

Inland day 17,885 revealed a persistent 16-unit power shortfall during normal weather and repeated rejected local utility assessments. The Auto survey proposed 170 units and the existing preflight raised this to 208, which could not restore the assessed network. A 654-unit adaptive proposal costing 32,160 credits passed the assessment but a 14-day commissioned replay displaced shortages to other parcels. Larger generation proposals at 680, 900 and 1,461 units had the same long-run problem. Auto reinforcement now first assesses paid restoration of the existing commissioned corridors using existing generation. Where that cannot restore the local shortage and improve overall delivery, the assessment increases and narrows the source sizing range while retaining the existing funding and utility feasibility checks. Manual corridor assessments retain their existing behavior. The actual Inland repair reserved and paid 6,000 credits for four corridors, delivered 60 materials, and commissioned on day 17,887. All 29 remaining days of the 30-day replay supplied the full 111,528 power demand, while the matched control remained at 111,512. The affected parcel received 64/64 power instead of 48/64. Every replay conserved 2,003,200,000 credits. The acceptance runs resumed at days 18,120, 23,850, 18,480 and 18,090 respectively. At Inland day 18,150 the continuing acceptance run had restored full power and water delivery and increased verified construction approvals from 2,147 to 2,158.

The Highland day-18,980 checkpoint reached 92,513,576 bytes with 1,128,840 detailed account transactions. Mature full-state snapshots now use schema 34 when the combined active and offscreen city ledger count reaches 500,000. A fixed four-byte version header precedes losslessly variable-width encoded fields from the complete prior schema. The 128 MiB encoded limit and supported older schemas remain. Matched native replays preserved the complete validated initial city and audit state and produced identical full snapshot hashes after 3,600 actual ticks. Release Wasm loaded and re-saved each compact checkpoint byte-for-byte.

| Terrain | Checkpoint day | Transactions | Prior bytes | Compact bytes |
| --- | ---: | ---: | ---: | ---: |
| Inland | 18,840 | 909,118 | 75,658,526 | 49,872,426 |
| Coastal | 24,870 | 754,914 | 64,683,048 | 42,874,092 |
| Highland | 18,980 | 1,128,840 | 92,513,576 | 61,156,035 |
| Floodplain | 18,840 | 897,311 | 76,271,824 | 50,051,682 |

Every native replay conserved 2,003,200,000 credits. The mixed-city replay funded a new 12 × 12 settlement from the mature Coastal city's treasury through the normal founding command, saved while that settlement was active, restored and switched back to the 128 × 128 city with its original clock and residents. The 500,000-credit founding transfer is reflected in the restored treasury, and total campaign funds remained 2,013,200,000 credits. Native tests passed (102 passed, one ignored), Clippy, 198 release-Wasm tests, lint, the production build and the Auto browser test passed. The continuing tests resumed at days 18,990, 25,050, 19,050 and 18,990 respectively. The 100-year gate remains open.

Floodplain day 19,560 had a 20-unit construction material shipment waiting for 93 days at a supplier with a 571-vehicle departure queue. The directed route to the project remained reachable. Construction material sourcing now considers available freight admission at the supplier. After seven days, an unlaunched blocked construction reservation may change suppliers if another reachable source has the entire reserved quantity and can admit freight. The original inventory is returned, the new source reserves exactly the same quantity and payment, and the existing shipment and project identities are retained. Trucks already traveling retain their original journeys. The matched 14-day replay of the actual day-19,560 checkpoint delivered the missing material on day 19,561 and completed project 6746 on day 19,563. Its control waited until day 19,570 for delivery and completed on day 19,572. Both paid 440 credits for the complete 44-unit material requirement and conserved 2,003,200,000 credits throughout. The full acceptance runs resumed from days 19,590, 25,950, 19,440 and 19,680.

Verification passed 103 native tests (one ignored), Clippy, 198 release-Wasm tests, lint, the production build and the maintained free-founding building cashflow browser scenario. The older fixed-size construction browser scenario timed out waiting for its hidden legacy founding button. The release-Wasm 100,000-resident, 3,600-tick road workload measured 4.64 ms mean and 6.63 ms p95 during the continuing acceptance runs. The browser workload measured 55.7 FPS during the 100,000-resident day scenario on the same shared machine. These concurrent measurements are smoke results.

Coastal day 26,790 had stable seven-day waste inventory (76,626 to 76,724 outstanding units) with 45,174 units of powered treatment capacity and about 33,000 units generated per day. Its next actual development need was neighborhood amenity. Eight alternative park surveys returned zero capacity. In the first district, all five otherwise eligible parcels lacked a commissioned or proposed road entrance. Widening that survey to 17 × 17 still returned zero capacity. The mature-city UI report now derives actual parcel entrances from the authoritative surface network. Auto's optional park and police district selection uses those entrances and invalidates failed placement state when road modes change. The release-Wasm checkpoint assessment found a valid 100-capacity park on parcel 3,880 for 12,000 credits with no additional road work.

A matched 14-day Auto replay from day 26,790 approved one power project in the control and four plans in the corrected branch. The corrected branch completed three 100-capacity parks, two supporting infrastructure projects and the same power project, with available treasury 1,418,765,002 credits versus 1,418,797,391 in the control. Resident-weighted amenity rose from 79.73 in the control to 79.92 in the corrected branch. Both branches retained 29,035 residents, satisfaction 68 and conserved 2,003,200,000 credits. The ten measured native UI-state requests on the actual checkpoint had p50/p95 of 309/359 ms before and 318/346 ms after on the shared machine. All 103 native tests (one ignored), Clippy, 199 release-Wasm tests, lint, production build and the Auto browser scenario passed. The acceptance runs resumed from days 20,250, 27,010, 19,860 and 20,460.
