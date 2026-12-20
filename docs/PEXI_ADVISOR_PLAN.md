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

## Interaction

- PEXI's portrait hovers beside a short dialogue bubble. The advisor updates automatically when the city state changes.
- The exclamation marker identifies the visible next control, including intermediary category navigation. Locate scrolls and focuses the control.
- During free placement, the dialogue explains the current map tool. Existing placement previews show eligible locations.
- Recommendations respect the actual plan review and approval workflow. PEXI uses the existing controls and leaves decisions to the player.
- The minimize preference persists locally. The advisor appears in managed planning and campaign views.

## Verification

- Decision tests cover founding, construction approval, paused development, freight states, utility and budget blockers, civic capacity and orbital landing requirements.
- The browser scenario exercises the live path from founding through freight navigation and first occupancy, including marker relocation and minimization.
- Additional late-game playtests can exercise specific service, finance, flood and interplanetary scenarios with PEXI enabled.
