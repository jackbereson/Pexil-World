## Language and Token Efficiency

- Accept user input in Vietnamese or English.
- Default to English for reasoning, progress updates, and technical explanations.
- Translate the final user-facing response in Codex into concise, clear Vietnamese unless the user explicitly requests another language.
- Write all project plans, implementation roadmaps, design specifications, and related planning artifacts entirely in English, including headings, tables, diagrams, examples, and acceptance criteria. Apply this rule when revising existing plans as well. Do not spend tokens drafting or duplicating plans in Vietnamese.
- Preserve the intended language of project content, translations, and localization files.
- Keep responses concise without sacrificing accuracy or completeness.

## Project Context

- PixelCity (Pexil World) is a browser-based isometric city editor and persistent city simulation, implemented with Rust/Wasm, TypeScript, Three.js, WebGL2 and Web Workers. Preserve its client-side architecture unless the task changes it.
- Read [README.md](README.md) for current entry points, architecture, controls, build commands and test scripts. Consult the latest implementation progress below before relying on an older design proposal.
- City simulation, construction, economy, utilities, services and campaign: read [CITY_SIMULATION_PROGRESS.md](docs/CITY_SIMULATION_PROGRESS.md) and the relevant section of [CITY_SIMULATION_IMPLEMENTATION_PLAN.md](docs/CITY_SIMULATION_IMPLEMENTATION_PLAN.md). Consult [SIMCITY4_GAMEPLAY_REFERENCE.md](docs/SIMCITY4_GAMEPLAY_REFERENCE.md) when designing new simulation mechanics.
- Street geometry, parcels, layout generation, expansion and master plans: read [URBAN_LAYOUT_PROGRESS.md](docs/URBAN_LAYOUT_PROGRESS.md) and [URBAN_LAYOUT_AND_EXPANSION_IMPLEMENTATION_PLAN.md](docs/URBAN_LAYOUT_AND_EXPANSION_IMPLEMENTATION_PLAN.md). For road and zoning tools, also read [MAP_ROAD_AND_ZONING_TOOLS.md](docs/MAP_ROAD_AND_ZONING_TOOLS.md) and [ROAD_EDITOR_V2.md](docs/ROAD_EDITOR_V2.md).
- Terrain and hazards: consult [NEON_BAY_PLAN.md](docs/NEON_BAY_PLAN.md). Regional/planetary design: consult [PLANETARY_4X.md](docs/PLANETARY_4X.md). Advisor or planning UX: consult [PEXI_ADVISOR_PLAN.md](docs/PEXI_ADVISOR_PLAN.md) and [MAP_PLANNING_UI_CONCEPTS.md](docs/MAP_PLANNING_UI_CONCEPTS.md).
- Art, buildings and urban identity: consult [PIXEL_CITY_PLAN.md](PIXEL_CITY_PLAN.md), [KIENTRUC_100.md](docs/KIENTRUC_100.md) and [CITY_MASTER_PLAN.md](docs/CITY_MASTER_PLAN.md). Treat unimplemented concepts as design proposals and verify current behavior in code and tests.

## Architecture and Simulation Invariants

- Rust (`crates/core/src/`) owns authoritative simulation, procedural world generation, road/parcel topology, routing, construction, economy and campaign state. TypeScript owns input, presentation, rendering, worker orchestration and Wasm integration. UI forecasts, visual motion and caches must derive from authoritative state.
- Keep the Wasm interface in `lib.rs` and `src/engine.ts` small. Use `src/residents.ts`, `src/population.ts` and `src/population.worker.ts` for simulation commands and reports. Update both sides of a changed ABI or message contract. Copy Rust-owned buffer views before calls that can invalidate them or transfer to another worker.
- Preserve the existing module ownership. Place domain rules in the responsible Rust module, shared geometry in the urban/terrain modules, and rendering or controls in the corresponding `src/` module. Keep `main.ts` focused on application composition and orchestration when extending it.
- Maintain one authoritative street graph and parcel model across generated previews, commissioned geometry, traffic, freight, transit, utilities and construction. Validate reachability, crossings, access, terrain constraints and protected land. Use stable IDs and deterministic seeded generation.
- In managed planning and campaign, previews are side-effect-free, and approved work follows real funding, reservation, material, crew and commissioning rules. Revalidate stale proposals and competing plans before mutation. Sandbox retains its direct-edit workflow and undo semantics.
- Live edits, expansion and city switching preserve the clock, existing residents, jobs, trips, balances, construction and commissioned infrastructure according to supported gameplay. Respect lane draining and dependency order. Validate changes before applying them, reject invalid commands atomically, and keep UI/history in sync with worker acknowledgements.
- Preserve save compatibility for existing version 1 layout files and version 2 full-state files. Inspect `snapshot_load` and supported legacy Rust schemas before changing serialized data. Version and migrate incompatible changes explicitly, validate before replacing active state, and test mid-trip, mid-project and multi-city restoration where affected. Preserve the existing bounded snapshot policy.

## Coding and Design

- Use clear, domain-specific names and the vocabulary already established in code and docs. Follow the existing TypeScript strict configuration, Rust conventions, and lint/formatting style in touched code.
- Prefer deep modules with a compact interface that owns its invariants and hides internal complexity. Keep related decisions together, reuse working domain logic, and extract modules when they give callers a simpler interface or concentrate behavior in one place.
- Before adding an abstraction, consider whether deleting it would spread meaningful complexity to callers. Introduce adapters only for real variation, and use composition with explicit dependencies where needed for testing.
- Implement the smallest complete vertical slice of requested behavior through the normal player workflow. Add typed messages or domain types when they protect important contracts. Avoid speculative features, duplicated simulation rules, trivial wrappers and broad unrelated refactors.
- Make failure paths explicit. Validate untrusted save data, command parameters, identifiers and array bounds at their entry points. Bound allocations and work, handle stale asynchronous results and preserve consistency on rejection or retry.
- Use comments to explain invariants, coordinate systems, units, buffer ownership and non-obvious algorithms. Keep generated catalog assets reproducible through existing scripts and preserve dependency lockfiles.

## Performance and Visual Quality

- Keep simulation and expensive mesh/plan generation off the renderer's main thread using existing workers. Maintain the normal 10 Hz simulation scheduling and bounded accelerated work. Keep render interpolation separate from simulation time.
- Preserve viewport culling, tile LOD/cache, bounded worker batches and GPU uploads, geometry disposal, and instanced rendering. Rebuild only affected geometry, transfer compact camera-local snapshots and request expensive diagnostics only when needed.
- Keep procedural isometric pixel-art rendering consistent across zoom and lighting. Check silhouettes, road/parcel alignment, selection overlays, text readability and visual regressions using actual rendered frames with fixed seeds and camera when changing visuals.
- Measure performance-sensitive changes against a fresh comparable baseline using release Wasm and an idle machine. Read the benchmarks in `README.md`, `bench/` and the performance sections of the latest progress docs. Treat `PERFORMANCE.md` and older reports as historical measurements.
- Use 12×12 and 32×32 for normal play and 64×64 plus 128×128 for scale changes. Exercise the 100,000-resident, 3,600-tick workload for simulation or routing changes. Aim to preserve roughly 60 FPS on the baseline machine, p95 tick time below the existing 10 ms road-editor target, and the documented provisional 15% comparable hybrid tick-regression budget. Explain and measure justified deviations.
- Report relevant p50/p95 timings, frame rates, tick scheduling, memory, graph size and snapshot size using the same workload, seed, browser/GPU and build before and after. Keep historical reference implementations in `bench/reference-*` out of runtime imports.

## Testing and Completion

- After each test run, pass or fail, review the results and automatically delete temporary files that run created in `.scratch/`, including test scripts, screenshots, recordings, logs and build outputs. Prefer a separate directory per run and verify cleanup before finishing. Preserve user-requested artifacts, pre-existing files and other runs' outputs. Never clear the entire shared directory.
- For behavior changes and bugs, exercise the public interface or player workflow. Reproduce a reported bug with a focused failing test or deterministic harness, then fix it and rerun the original scenario. Use small test-first vertical slices for new behavior when useful.
- Test outcomes and invariants through the real Rust/Wasm commands and worker/UI flows. Use independent expected results, fixed seeds, legacy fixtures, and meaningful failure cases. Use native Rust tests for geometry and core algorithms, `bench/*.test.mjs` for Wasm integration, and existing Playwright scenarios for browser behavior.
- For Rust/Wasm changes, run `cargo test`, `cargo clippy --all-targets -- -D warnings` and `npm run unit` (which builds fresh Wasm). For runtime TypeScript or Rust changes, run `npm run lint` and `npm run build`. Keep formatting scoped to touched code.
- For changes to UI, controls, editing, save/load or visible simulation behavior, run the relevant browser tests against the local server on port 5194. Use `npm test`, `npm run test:roads`, `npm run test:large` or the relevant `bench/*-browser.mjs` scenario as coverage requires. Inspect screenshots for visual changes and check browser errors.
- For procedural layout changes, cover deterministic seed sweeps, eligible/blocked terrain, graph connectivity and actual placement or construction. For simulation changes, cover live edits, conservation of citizens/cash/materials, rejected requests and snapshot replay as applicable. Run comparable benchmarks for performance-sensitive work.
- Before finishing, review the diff for the requested behavior, architecture, unintended changes and regressions. Report actual commands and results, distinct from historical measurements, and any unverified behavior or pre-existing failure. Documentation-only changes require a diff and reference check.

## Git and Delivery

- Start by checking `git status --short --branch`, the current diff and relevant history. The repository currently uses `master` as its default branch. Respect the user's selected branch and existing changes in shared workspaces.
- Use a focused `codex/<topic>` branch for independent implementation work when appropriate. Keep task changes scoped, and use an isolated worktree when concurrent work would otherwise conflict.
- Preserve existing uncommitted and unrelated changes. Obtain explicit authorization before destructive Git operations, force-pushing, rewriting published history, or discarding someone else's work.
- Review the staged diff before committing, and make focused commits with descriptive messages. Commit, push, open a PR or merge when the user authorizes that delivery step. Default newly requested PRs to draft unless the user directs otherwise.
- Follow `.gitignore` and track source, required lockfiles, intended public assets and maintained test fixtures. Keep generated Wasm, build output, local baselines, logs and incidental captures out of commits.
- When adding or changing behavior, update the relevant existing documentation and progress records if their claims would otherwise become stale. Record verified results and limitations. Follow the requested delivery scope.

## Engineering Guidance

Applied principles from [Matt Pocock's skills](https://github.com/mattpocock/skills): `codebase-design` for module depth and locality, `tdd` for behavior-focused testing, `diagnosing-bugs` for reproducible feedback loops, `code-review` for checking requirements and standards, and `writing-for-agents` for concise, actionable project instructions. These rules are tailored to PixelCity's existing architecture and workflows.

## Graphify Knowledge Graph

- Use the local `graphify-out/graph.json` before searching source for architecture, dependency, impact or codebase questions. Run `graphify explain NAME` for a definition and its connections, `graphify affected NAME --relation calls --depth 1` for callers, `graphify query "<question>" --seed FILE` for file-specific context, or `graphify affected NAME` and `graphify query "<question>"` for broader impact and exploration. Use the node ID if a name is ambiguous. Use `graphify path` and `graphify explain` to explore connections, and `GRAPH_REPORT.md` for broad architecture review. Verify relevant claims in the owning source and tests, especially when graph results are stale or inferred.
- If the graph is missing, run `graphify update .` for an initial local code graph, then use the installed Graphify skill for a full code and document index. If Graphify is unavailable, install `graphifyy` and its Codex skill (`graphify install --platform codex`) or report the specific blocker and continue with source inspection.
- Run `graphify update .` after code changes, including deletions and renames, before completing the task. Confirm the command succeeds and the graph reflects the changes. Use `graphify update . --force` only for an intentional shrink that the normal update refuses. Run the Graphify skill's incremental semantic extraction when project docs change so their concepts stay current.
- Local Git hooks installed by `graphify hook install` refresh the code graph on commits, checkouts, merges and rewrites. Install those hooks when setting up a new clone if they are missing. For continuous updates while editing, run `graphify watch .` from the project root.
- Respect `.graphifyignore`: index active code, test scripts, configuration and project documents. Generated visuals, historical implementations and benchmark result data are excluded. Treat `graphify-out/` as a local generated index; it is ignored by Git.
