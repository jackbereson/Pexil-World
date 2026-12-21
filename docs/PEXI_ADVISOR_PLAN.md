# PEXI · Contextual city advisor

PEXI uses the implemented simulation roadmap in [City simulation progress](CITY_SIMULATION_PROGRESS.md). The current recommendation is computed from the active city's confirmed simulation state and visible controls. It updates as the player takes actions and simulation time passes.

## Guidance by simulation phase

| Phase | Live evidence | Next player action |
| --- | --- | --- |
| M0 · Persistence and time | Paused clock or waiting development | Resume the simulation or accelerate time when appropriate |
| M1 · Survey and planning | Founding state, selected area, project proposal and its blockers | Found the city, review the starter district, revise or approve a plan |
| M2 · Construction and occupancy | Project status, crew progress and resident count | Continue construction, inspect blocked projects, allow households to move in |
| M3 · Production and freight | Actual project delivery requirements and shipment states | Open Goods and deliveries, follow incoming cargo or repair blocked street access |
| M4 · Utilities, maintenance and transit | Delivered versus demanded utility supply, accumulated waste, condition, interrupted routes | Inspect networks, plan reinforcement, waste facilities, repairs or transit access |
| M5 · Civic services | Patients, students, staffed facility capacity and waiting emergency incidents | Review civic services, staffing and new facility capacity |
| M6 · Finance and progression | Treasury, commitments, cash forecast, daily occupancy and employment | Review the budget and goals, add housing and jobs where the town requirements are unmet |
| M7 · Terrain | Flooded plots, closed corridors and project recovery blockers | Open flood recovery and approve the affected district's work |
| M8 · Regional and orbital campaign | Selected settlement, regional links, colony supply, landing cargo, research and staffed launch readiness | Found or visit a settlement, commission a corridor, authorize trade, develop the space program or arrange landing supplies |
| U1–U7 · Urban layout | Development type, supported survey, selected style and settings, actual candidate roads, capacity, costs and blockers | Choose a pattern, configure layout details, compare assessed variants, revise or approve the selected candidate |
| U6 · City expansion | Selected district, commissioned development, inherited pattern, growth mode and survey errors | Choose a direction and scale, survey an expansion, inspect its suggested layout and assess the proposed work |
| U6 · Master plan | Selected candidate, reservation option, saved area, reserved plot count and reassessment result | Save a future concept, reserve eligible land, review or revise the saved layout, approve funded construction or release the reservation |

## Interaction

- PEXI floats in the upper-right corner, with its name, contextual recommendation and direct action in a separate dialogue bubble. It updates automatically as city state changes and remains accessible independently of the city or regional controls. The regional panel and compact mobile panels leave space beneath the advisor.
- The Auto Play and Pause Auto icons sit side by side below the robot. Automation starts paused each session. A small flying PEXI android moves to each visible control and shows a click pulse before using it. PEXI waits at least two seconds after each completed action, including worker responses. Auto Play follows founding, starter and recommended development actions, approving its own valid assessments. It can resume or accelerate time until the player manually adjusts the clock, after which PEXI respects the selected speed and manual pauses. With Auto Play enabled, PEXI can resume an emergency interruption at the previous running speed for dispatch or construction. It waits for the player when a plan has blockers, a manual draft or proposal needs review, or a regional or financial decision is required. Pause Auto stops new automatic actions independently of the simulation clock.
- When buildings fall below 80% condition, PEXI selects the surveyed district with the greatest accumulated damage and assesses a batch covering its affected buildings. The authoritative repair planner prioritizes the worst condition instead of plot order, so recently repaired buildings cannot displace more urgent repairs.
- Settings → Gameplay includes Building Damage, enabled by default. Disabling it restores existing building condition, stops future wear and direct building condition loss, and removes repair recommendations. Unstarted repair plans are cancelled when the normal cancellation rules permit it; committed construction continues normally.
- Safety & maintenance offers a buildable Maintenance Center. Its staffed crews provide daily repairs to connected buildings within six plots, prioritizing the lowest condition. The placement preview shows the maximum radius; selecting a commissioned facility on the map or in the service report highlights its road-connected coverage inside that radius. PEXI recommends the center alongside urgent repair work; the service report displays staffing, capacity and completed repairs.
- The exclamation marker identifies the visible next control, including intermediary category navigation. Locate scrolls and focuses the control.
- During free placement, the dialogue explains the current map tool. Existing placement previews show eligible locations.
- The Layout gallery includes guidance for all 36 patterns and suggests a survey-compatible starting style. The advisor explains layout settings and compares actual assessed alternatives. It suggests a feasible alternative to a blocked candidate, or a cheaper feasible alternative with equal or greater assessed capacity.
- District guidance covers directional growth, pattern continuation, outer rings, corridors, satellites, infill, building and street redevelopment, and vacant housing clearance. It uses the selected direction and stored district pattern, suggests a direction with more surveyed map space where applicable, and displays actual survey failures. The Rust planner assesses terrain, access and other constraints.
- A master-plan reservation prompts saving the selected candidate for later reassessment. Saved plans can be located for review, revised, approved or released. Funding and feasibility continue to be validated by the existing planner.
- The overview exposes six Quick Build objectives, live civic and utility needs, and direct Plans, Budget and Layers actions. A recommended clinic, school, utility upgrade or other supported development opens a real worker assessment in one action. The returned cost, capacity, blockers and map preview appear in a compact review card with Approve and Revise. Approval still revalidates the Rust proposal. Advanced layout and construction controls remain available.
- Planning, region, road and sandbox panels use continuous scrolling, and their option grids show all available choices. Configuration and master-plan guidance takes precedence while the player is actively exploring those controls; the default overview prioritizes current simulation needs.
- The minimize preference persists locally. The advisor appears in managed planning and campaign views.

## Construction queue

Approved projects appear below the recommendation button, including plans the player approves manually. The queue uses the current city's confirmed plans. It shows active crews first, waiting or blocked work next, and the eight most recent completions last. Each page holds eight projects. On small screens, scroll the grid to see its second row.

A tile counts down in city time only after construction starts. The progress bar follows the reported start and finish ticks. A project awaiting commissioning stays marked as finishing until the simulation confirms completion. Select a tile to inspect its status or blocker and focus its plot, road or corridor. Completion messages appear in the queue or as a notification when PEXI is minimized.

When an incident needs a missing fire or police station, PEXI prefers a surveyed district containing the incident. Auto Play assesses and approves valid proposals. An existing station or pending station project prevents a duplicate request. Construction still takes time and an incident may cause damage before the station opens.

### Automatic construction priorities

With Auto Play enabled, PEXI first checks whether a blocked project already has matching work in its district. It promotes that plan to priority 5 or assesses the missing work at priority 5. The worker still checks funding, placement and project dependencies. An interrupted project keeps its ID, paid materials and original start tick. The simulation retries it when service returns.

| Blocker | Response |
| --- | --- |
| Power or water interruption | Reinforce the affected district. A suspended crew can take the restoration job when all slots are occupied. |
| Flooded construction | Prioritize recovery in the affected district. |
| Damaged or unpowered launch pad | Prioritize repairs or utility work. Staffing still requires eligible workers. |
| Material delivery | Wait for reserved freight. When confirmed demand exceeds stock and cargo, prioritize a workshop if residents, raw inputs and starter materials are available and no workshop is operating or already planned. |
| Cash, incompatible road directions or blocked freight route | Explain the constraint. Auto Play leaves borrowing, road changes and other manual decisions to the player. |

After an unsuccessful priority intervention, PEXI requests inspection before funding the same work again. Priority is assigned per plan. City policy weights and available crews still govern dispatch.

## Verification

- `node bench/advisor-blocked-browser.mjs` loads four interrupted homes with a different district selected and checks both new construction and promotion of existing work. It verifies a single priority command or approval and automatic resumption.

- Decision tests cover founding, construction approval, paused development, freight states, utility and budget blockers, civic capacity and orbital landing requirements.
- Urban decision tests cover all 36 pattern descriptions, survey-compatible recommendations, all nine growth controls, direction hints, candidate feasibility and cost comparisons, reservations and saved-plan review. The urban browser scenario exercises the gallery, layout details, actual preview, a rejected expansion survey, reservation, master-plan review and approval, and a successful expansion survey with PEXI enabled.
- The browser scenarios exercise founding, Quick Build, assessed clinic recommendations, confirmation, finance and regional navigation, alongside the existing freight and occupancy guidance. The compact-panel scenario checks continuous scrolling at desktop and mobile viewport sizes.
- `node bench/advisor-auto-browser.mjs` checks the default paused state, cancellation during cursor movement, the cursor's click target, the two-second delay after a delayed worker assessment, manual clock ownership, starter plan approval, and horizontal mobile control placement.
- `node bench/advisor-repair-browser.mjs` loads a worn city, verifies the repair batch and district selection, and exercises the Building Damage setting across snapshot reload.
- Additional late-game playtests can exercise specific service, finance, flood and interplanetary scenarios with PEXI enabled.
