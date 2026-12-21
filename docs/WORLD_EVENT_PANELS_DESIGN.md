# World Event Panels and Alert Tray — Implementation Plan

This design extends the [World Events and Social Simulation Plan](WORLD_EVENTS_AND_SOCIAL_SIMULATION_PLAN.md) and uses the existing PixelCity HUD, reports, planning proposals, and building condition system. All 106 catalog event types have a defined presentation below. Each event instance has its own icon, even when several instances share a type.

## 1. Concept images

### E0–E1 · Six initial event panels

![River flood, building fire, safety incident, power shortage, water shortage, waste backlog](../concepts/world-events/e0-e1-event-panels.png)

### E2–E8 · Extended event panel families

![Storm warning, earthquake, epidemic, festival, petition, market shock, supply disruption and colony life support](../concepts/world-events/e2-e8-event-panels.png)

These are visual concepts. Illustrative numbers, response buttons, buildings, effects and forecasts require real authoritative data and eligible commands before appearing in gameplay. Use the selected header icon as the anchor for every future panel, including the larger family concepts.

## 2. Header alert tray and interaction

- Keep the Event Center bell as the entry point for overview, calendar, forecast configuration, and history. Its count reflects the number of unresolved event instances.
- Place one button per unresolved event type directly below the bell. Badge repeated incidents and show the highest severity in each group. Opening a group lists each incident with its own location and response actions. Keep the group until the last incident resolves or is cancelled.
- Initial glyphs are waves, flame, shield, lightning, water drop and waste bin. Future glyphs distinguish weather, geological hazard, health, crowds, policy, economy, transport, planetary environment and positive opportunity.
- Mark severity with border, label and icon, forecast with a distinct status, and selection with a gold outline. Critical onset highlights its exact icon, emits one accessible notification and follows the existing profile's critical-pause setting at the authoritative tick. Clicking an alert opens the response panel, and clicking it again closes it. Switching icons replaces the panel with the selected group only. Closing a panel does not cancel or resolve an event.
- Preserve stable icon order during live updates. New critical events may be inserted in the priority region without moving a focused button. Allow keyboard and touch horizontal scrolling for overflow; history and overview offer a complete searchable list. The overflow indicator may summarize hidden alerts but all unresolved events remain individually reachable.
- Anchor the popover beneath the actual selected icon, clamp within the viewport and recompute on resize, header wrap, tray scroll or layout change. At narrow widths use a width-clamped scrollable panel beneath the header. The selected glyph and panel remain associated visually. Close on city switch or terminal transition, then expose the outcome via history.
- Tooltips identify event name, area, phase and severity. Use native buttons, focus indicators, accessible expanded state and an Escape/Close path. Announce phase changes once. Respect reduced motion and support compact/all HUD themes. Use a textual severity label alongside color.

## 3. Shared panel anatomy, lifecycle and command flow

Every event panel inherits the same layout, with optional type-specific content slots. Each event has a location marker or footprint, city/region identity, event-specific icon, title, severity and current lifecycle state. The primary content shows the few most important confirmed or forecast metrics. A compact detail view exposes affected residents/sites/routes, trends and response capability. Inspect focuses the map and corresponding layer; the response action opens the existing relevant planner, services, economy or policy interface.

| State | Content and interaction |
| --- | --- |
| Forecast | Predicted footprint, expected start, uncertainty/range when simulated, preparation cost/availability and inspection. Show cancellation only for eligible player-scheduled forecasts. |
| Scheduled opportunity | Date, location/capacity, expected attendance/demand, dependencies and budget; evaluate, approve, reschedule or cancel where rules permit. |
| Active hazard | Observed damage, failures and duration, available responders and immediate safe actions; severity and critical pause follow Rust state. |
| Active social/economic | Observed demand, employment, service, price or trust changes and a decision deadline when applicable; open relevant planner/policy review. |
| Command pending | Keep selection and disable duplicate submission; wait for authoritative worker acknowledgment, then update metrics or display rejection reason. |
| Recovering | Remaining damage, outstanding work, approved projects and estimated completion when available; inspect existing repair/recovery portfolio. |
| Completed or cancelled | History card with start/end, measured impacts, funds and resources spent where recorded, outcomes and related events/projects. |

Actions first read the existing Rust report and eligible capabilities. Funded or irreversible interventions go through assessment, explicit approval, validated worker command and acknowledgment. Reject stale proposals and show the reason without changing state on the client. Use `Site.condition` as the source of building damage, existing damage preference semantics, existing emergency dispatch and actual closure/utility branch state. The renderer consumes damage and collapse state for VFX only. Restore capacity through commissioned work or actual service restoration. Distinguish forecast estimates from observed metrics. Unknown, unavailable or disabled mechanics are omitted or labelled unavailable.

## 4. Concrete E0–E1 panels

| Catalog ID · icon | Key data | Primary response and map action | Resolution |
| --- | --- | --- | --- |
| B01 River flood · waves | Area, forecast countdown, potentially affected sites, actual flooded sites, blocked roads and lost condition points | Inspect flood layer; assess funded recovery when active; cancel eligible scheduled forecast | Flood and closures cleared according to existing recovery; repair remaining condition |
| C01 Building fire · flame | Incident site, active severity, building condition, response state and existing service ability when reported | Inspect damaged site and flames; open fire/emergency services; assess repair after containment | Existing service incident contained; damaged site remains available for repair |
| C02 Safety incident · shield | Site, severity, incident duration, service response and access when reported | Inspect, open civic safety service report and relevant response options | Existing incident resolution |
| C03 Power shortage · lightning | Area, affected sites, units unmet, source/branch availability when reported | Inspect power layer and utility services; review network capacity or branch restoration | Actual deficit cleared |
| C04 Water shortage · droplet | Area, affected sites, units unmet, water network and availability when reported | Inspect water network; review treatment, storage and existing branch restoration | Actual deficit cleared |
| C05 Waste backlog · waste bin | Affected sites, outstanding waste units, processing and collection capacity when reported | Inspect waste layer; review collection route and processing capacity | Actual backlog clears |

The E0/E1 response card uses the measured fields already present in `WorldEvent`. Additional metrics in the concepts require their existing source reports to be joined or extended through validated contracts. The general overview retains flood forecast and automatic flood controls, active list and history. No new damage algorithm is needed for these panels.

## 5. Complete panel family assignment

Each catalog ID from the parent plan maps to one primary panel template and can surface related event links. Every listed type uses its own glyph, localized title, relevant metrics and tailored response labels. Individual instances continue to use their own icons and IDs.

| Panel template | Catalog IDs | Distinct metrics and available response flow | First phase |
| --- | --- | --- | --- |
| Atmospheric forecast and condition | A01–A09, A11–A12 | Temperature, wind, rainfall, visibility, air quality, load and forecast confidence; inspect weather/heat/air overlays, prepare reserves, adjust schedules | E2 |
| Water and agricultural stress | A10, A13 | Reservoirs, consumption, crop capacity and harvest dates; conserve, import, assess infrastructure | E2/E6 |
| Ecological trend | A14–A15, H11 | Habitat loss, trend, water and risk projection; environment policy, restoration and adaptation assessment | E8 |
| Flood and coastal hazard | B01–B03, B04, B09 | Predicted/observed inundation, travel time, people, roads and structures; barriers, shelter, detours, recovery | E1/E3 |
| Fire and severe weather disaster | B05–B06, B13, C01, C10 | Wind/path/fuel, fire frontier or explosion footprint, actual damage, responders, evacuation availability; isolation, firefighting and recovery | E1/E3 |
| Geological and structural disaster | B07–B08, B10–B12, C08, H10 | Intensity, structure condition, closures, displaced residents, repair portfolio; inspect, mobilize repair, reconstruct | E3/E7/E8 |
| Civic incident and transport interruption | C02, C06–C07, C13, D13 | Site/route, response time, affected trips or properties; dispatch, detour, service and incident clearance | E1/E3/E4 |
| Utility or service capacity shortage | C03–C05, C12 | Deficit, capacity, affected sites and branch/route; inspect, prioritize and restore network/services | E1/E8 |
| Contamination and health outbreak | C09, C11, D09–D12 | Exposure, cases, active treatment capacity, spread and source; isolate source, medical care and public health support | E3/E4/E7 |
| Population and district pressure | D01–D08, D14–D15 | Housing, displacement, age, labor, service gaps and community needs; shelter, housing, jobs, training, investment or grants | E3/E4/E5 |
| Scheduled public event | E01–E10, E13–E14 | Schedule, venue, visitors, transport capacity, costs, closures, cancellation/refunds; review, approve, relocate or reschedule | E5 |
| Tourism and major event | E11–E12 | Regional visitors, venue and gateway capacity, costs and contracts; assess bid/host plan and transport | E6/E7 |
| Civic decision and labor negotiation | F01–F04, F07, H12–H13 | Participants, requested outcomes, service disruption, trust and deadline; open dialogue, protect access and evaluate commitments | E6/E7 |
| Governance and policy review | F05–F06, F08 | Change date, goals, fiscal effects and measured outcomes; assess and approve eligible policies | E6/E8 |
| Market and municipal finance | G01–G03, G05–G11 | Orders, prices, employment, municipal budget and credit, estimated risk; trade, reserves, training, funding or contracts | E6/E8 |
| Freight and regional supply disruption | G04, G12–G13, H07 | Actual stocks, days of cover, delayed shipments, corridor capacity; reroute, source alternatives and review contracts | E6/E7 |
| Planetary weather and environment | H01–H02, H04–H05, H09 | Local forecast, radiation/thermal exposure, shielding, affected solar output, reserve demand; prepare and activate protection | E7 |
| Colony life support and crisis | H03, H08, H14 | Oxygen/water/energy, population in affected compartments, remaining reserves, aid; isolate, prioritize and restore supply | E7 |
| Orbital window and exploration | H06, H15 | Departure/arrival window, mission capacity, location and costs; book, survey and assess missions | E7/E8 |

## 6. Implementation phases and acceptance tests

| Phase | Panel delivery | Acceptance |
| --- | --- | --- |
| E0–E1 | Per-instance tray, overview, forecast/history, selected-anchor popover, six event patterns, map focus, existing service/recovery actions and critical pause | Distinct simultaneous events have independent buttons; selected card matches its ID, resolves or cancels without stale UI, mobile stays bounded; legacy save and exact pause work |
| E2 | Weather forecast, climate and environmental panel with uncertainty and time progression | Display forecast vs observation correctly; map overlay and weather changes follow authoritative report |
| E3 | Disaster, transport, industrial incident and structural recovery patterns; evacuation and emergency readiness | Actual vulnerable sites/routes are inspectable; no duplicate condition damage; collapse VFX and closures follow confirmed transition; funded repairs survive save/reload |
| E4 | Population, illness, epidemic, service and district pressure templates | Report observed demand/cases correctly, show real capacity and costs, verify action acknowledgment and resource conservation |
| E5 | Culture, holiday and scheduled public event panels, calendar integration and venue/route preparation | Scheduling, capacity, crowds, restrictions, rescheduling and cancellation are consistent with venue and city state |
| E6 | Governance, negotiation, market, economic and tourism panels | Decision deadlines, budgets, outcomes and approvals derive from real simulation and cannot be applied twice |
| E7 | Regional and planetary alerts, trade/cargo, life support, orbital windows, colony switch | Cross-city alerts route to correct city; no stale anchor or event identity after switching; actual inventory and transfer state match |
| E8 | Long-term ecology, policy review, insurance, exploration, combined event links and accessibility/scale polish | Bounded event/report/history counts, stable overflow and prioritization, archive decision/outcome consistency, full profile/legacy save and browser regression checks |

Run deterministic native/Wasm fixtures and real browser interactions for each new family. Check the 390 × 844 and desktop HUD, keyboard and touch navigation, opening/closing and switching event IDs, phase transitions, duplicate triggers, same-type concurrent instances, clipping and scrolling with many alerts, profile switches, `Building Damage` on/off, snapshot reload, error reporting and command acknowledgment. Check that all panels continue to show accurate source data during pause, acceleration, city switching and recovery.

## 7. Supplementary specialized panel concepts

![Drought, ecological decline, evacuation, traffic incident, population pressure, major tournament, policy review and orbital window](../concepts/world-events/specialized-event-panels.png)

## 8. Implementation progress

Implemented on December 21, 2026 as scoped event-family slices. The detailed source-of-truth contract and acceptance criteria in Sections 3–6 still apply. The following table separates delivered mechanics from remaining catalog work.

| Phase | Current playable panels and authoritative mechanics | Remaining work for full phase acceptance |
| --- | --- | --- |
| E0–E1 | Gold-framed, selected-icon-anchored cards, distinct type pictograms, readable severity badges, location, measured metric rows, elapsed/forecast countdown, colored Inspect and response actions, overview filtering and history, command-pending state and accessible alerts. Flood, building fire, safety incident, power, water and waste use existing reports. Power/water actions select the correct utility network. | Full responsive stress verification across every theme and many simultaneous same-type events; flood preparation and richer response telemetry as prevention systems mature. |
| E2 | Deterministic three-day seasonal fronts, one-day change forecasts, stable forecast-to-active event IDs, clear weather, rain, heavy rain, thunderstorm, fog, wind, heat, cold, snow/ice, drought demand pressure, actual smog and heat-island risk observations. Heat/cold/drought change utility demand and wellbeing exposure; adverse weather slows actual road lane movement without changing the road graph. Camera-local rain/snow, fog and dust follow authoritative weather and pause. | Spatial climate fields, real precipitation/runoff/reservoir balances, drought storage and hydrology, solar/wind generation variation, confidence ranges and advanced early warnings, protective funded decisions and comparable scale measurements. |
| E3 | Seeded surveyed-terrain earthquake and rainfall/steep-slope landslide events apply difficulty-scaled condition loss once to a bounded affected footprint. Critical pause, active/recovering/resolved stages, damage preference and funded repair remain authoritative. Condition-risk and blocked transit alerts reflect existing condition and route reports. Bounded ballistic fragments visualize geological damage. Industrial explosions apply actual condition loss, start a secondary fire and fracture the voxel mesh; a Rapier worker simulates detached debris and rubble during recovery. | Support-graph failure and progressive structural collapse, persistent evacuation/shelters and relocation, crossing/utility closure reasons beyond flood, earthquake reinforcement, wildfire spreading, cyclone, urban/coastal floods, aftershocks, tsunami, subsidence, dust incidents, chemical leaks and other transport/construction hazards. |
| E4 | Healthcare capacity-gap and high housing occupancy alerts from actual service and daily city reports, routing to existing services and housing assessment. | Cohort infection and treatment, disease transmission, demographics, relocation, homelessness, unemployment, skills, inequality, community and crime models for the remaining entries. |
| E5 | Commissioned festival, concert/theater and sports/racing venue sessions use the existing visit schedule, capacity and real bookings. Upcoming eligible sessions share scheduled alerts by type, retain their IDs at activation, and resolve or cancel when their actual session ends/unavailability occurs. | Public holidays, market/parade routing, exhibition-specific options, explicit player event approval/rescheduling/refunds and crowd-specific safety, tourism and fireworks. |
| E6 | Service-access concern, negative 30-day budget forecast and blocked freight shipment alerts use actual daily service, finance and logistics state. Their actions open current services, budget and logistics reports. | Negotiable petitions/strikes, policy deadline/approval chains, market price cycles and investments, agricultural markets, tourism, business failure and fiscal rescue models. |
| E7 | World-aware seasonal/planetary weather, Mars dust and thermal conditions, Tide Garden marine storms, utility/road effects and real colony reserve gaps at life-support accounting. Freight disruptions use actual active blocked shipments. Planetary weather respects colony world during founding and snapshot restoration. | Background-city critical aggregation/navigation, all remaining space/geological risks, radiation and compartment models, orbital-window planning, regional supply contingencies, multispecies diplomacy and native ecological events. |
| E8 | Persistent pollution warning uses seven consecutive elevated daily pollution reports and opens the existing policy review. Bounded event histories, per-event notifications, reduced-motion rendering and search are shared across all phases. | Ecology and climate trends beyond current pollution reports, insurance and elections, volcanic and control-network events, exploration, scenario depth and long-term balance/scale acceptance. |

The event records remain small and use the existing `Site.condition`, utility, physical capacity, service, finance and specialized facility state. New warnings represent observed conditions or seeded forecasts. They do not introduce synthetic epidemic, petition, bankruptcy or collapse outcomes. Complete the remaining owning-domain mechanisms before unlocking their corresponding event definitions and panel actions.
