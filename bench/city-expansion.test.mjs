import assert from "node:assert/strict";
import { test } from "node:test";
import { residents } from "../src/residents.ts";
const size = 32,
  view = [44, 44, 700, 700];
const area = (id, x, z, width, depth) => ({
  id,
  name: id,
  polygon: [
    [x, z],
    [x + width, z],
    [x + width, z + depth],
    [x, z + depth],
  ],
});
const config = (style, extra = {}) => ({
  style,
  seed: 1842,
  block_size: 2,
  rotation: 0,
  variants: 3,
  ...extra,
});
const directive = (area, extra = {}) => ({
  area,
  family: "residential",
  target: 24,
  starter_jobs: 16,
  levels: 2,
  budget: 1_000_000,
  priority: 3,
  reserve_service: false,
  zone: [],
  roads: [],
  road_mode: 0,
  ...extra,
});
function setup(district = area("Bagua center", -360, -260, 520, 520)) {
  const census = {
      size,
      count: 0,
      seed: 1842,
      kinds: new Int8Array(size * size).fill(-1),
    },
    run = residents(census);
  run.command({
    command: "initialize",
    id: "expansion",
    founded: false,
    levels: Array(size * size).fill(1),
    locks: Array(size * size).fill(false),
  });
  run.command({
    command: "found",
    name: "Expansion",
    budget: 2_000_000,
    area: district,
  });
  return { run, census, district };
}
function generate(run, d, settings) {
  const result = run.command({
    command: "generate_layout",
    directive: d,
    settings,
  });
  const c = result.find((c) => c.proposal.blockers.length === 0);
  assert(c, JSON.stringify(result.map((c) => c.proposal.blockers)));
  return c;
}
function approve(run, d, settings, candidate = generate(run, d, settings)) {
  return run.command({
    command: "approve_layout",
    directive: d,
    settings,
    candidate,
  });
}
function finish(run, days = 100) {
  let report;
  for (let i = 0; i < days; i++) {
    report = run.advance(view, false, 3600);
    if (
      i % 5 === 0 &&
      run
        .command({ command: "state" })
        .plans.every((p) =>
          p.projects.every((p) => ["complete", "cancelled"].includes(p.status)),
        )
    )
      return report;
  }
  assert.fail(
    JSON.stringify(
      run
        .command({ command: "state" })
        .plans.map((p) => p.projects.map((p) => [p.work, p.status, p.reason])),
    ),
  );
}
function expansion(run, source, mode, direction, extent = 3) {
  return run.command({
    command: "survey_expansion",
    source,
    mode,
    direction,
    extent,
  });
}
function preserved(old, current) {
  const oldStreet = new Map(old.urban.streets.map((s) => [s.id, s]));
  for (const s of current.urban.streets)
    if (oldStreet.has(s.id)) assert.deepEqual(s, oldStreet.get(s.id));
  old.sites.forEach((site, id) => {
    if (site.kind >= 0) assert.equal(current.sites[id].building, site.building);
  });
}
function roadConnected(streets) {
  let seen = new Set([streets[0].endpoints[0]]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const s of streets) {
      const [a, b] = s.endpoints;
      if (seen.has(a) !== seen.has(b)) {
        seen.add(a);
        seen.add(b);
        changed = true;
      }
    }
  }
  return streets.every((s) => s.endpoints.every((n) => seen.has(n)));
}

test("U6: Bagua core with directional grid growth, actual connected streets and snapshot continuity", () => {
  const { run, census, district } = setup();
  approve(run, directive(district), config("bagua"));
  finish(run);
  const old = run.command({ command: "state" });
  assert(old.urban.districts.some((d) => d.style === "bagua"));
  const next = expansion(run, district, "directional", "east", 4);
  const settings = { ...next.settings, style: "classic_grid" };
  const d = directive(next.area, { starter_jobs: 0 });
  const c = generate(run, d, settings);
  assert(
    c.geometry.streets.some((s) =>
      s.endpoints.some((n) =>
        old.urban.streets.some((o) => o.endpoints.includes(n)),
      ),
    ),
  );
  approve(run, d, settings, c);
  const report = finish(run);
  const now = run.command({ command: "state" });
  preserved(old, now);
  assert(roadConnected(now.urban.streets.filter((s) => s.commissioned)));
  assert(now.urban.districts.some((d) => d.style === "classic_grid"));
  const restored = residents(
    { ...census, count: report.count },
    run.snapshot(),
  );
  assert.deepEqual(restored.command({ command: "state" }), now);
  assert.deepEqual(
    restored.advance(view, false, 300),
    run.advance(view, false, 300),
  );
});

test("U6: editable master plans reserve real land, reject stale proposals and release reservations on approval", () => {
  const { run, district } = setup();
  const d = directive(district),
    settings = config("bagua"),
    c = generate(run, d, settings);
  const initial = run.command({ command: "state" });
  const saved = run.command({
    command: "save_master_plan",
    directive: d,
    settings,
    candidate: c,
    reserve: true,
  });
  assert(saved.urban.future[0].reserved.length > 0);
  assert.equal(saved.committed, initial.committed);
  assert.equal(saved.treasury, initial.treasury);
  assert.throws(() => approve(run, d, settings, c), /changed/);
  const reserved = saved.urban.future[0].reserved[0];
  const free = {
    id: "free-placement",
    name: "Entire city",
    polygon: [
      [-750, -750],
      [850, -750],
      [850, 850],
      [-750, 850],
    ],
  };
  const blocked = run.command({
    command: "assess",
    directive: directive(free, {
      starter_jobs: 0,
      target: 12,
      zone: [reserved],
    }),
  });
  assert(blocked.blockers.length > 0);
  const future = saved.urban.future[0];
  const revised = generate(run, d, future.settings);
  assert.equal(revised.seed, c.seed);
  assert.deepEqual(revised.geometry.streets, c.geometry.streets);
  const accepted = approve(run, d, future.settings, revised);
  assert.equal(accepted.urban.future.length, 0);
  assert(accepted.urban.streets.length > 0);
  const plan = accepted.plans[0];
  const cancelled = run.command({ command: "cancel", plan_id: plan.id });
  assert.equal(cancelled.committed, 0);
  assert.equal(cancelled.urban.districts.length, 0);
  assert.equal(Object.keys(cancelled.urban.parcels).length, 0);
});

test("U6: ring continuation and satellite/corridor suggestions preserve the founding district", () => {
  const { run, district } = setup();
  approve(run, directive(district), config("bagua"));
  finish(run);
  const old = run.command({ command: "state" });
  const ring = expansion(run, district, "continuation", "east", 2);
  assert.equal(ring.settings.style, "bagua");
  assert(ring.settings.inner);
  const d = directive(ring.area, { target: 12, starter_jobs: 0 });
  const c = generate(run, d, ring.settings);
  assert(c.geometry.streets.length > 0);
  approve(run, d, ring.settings, c);
  finish(run);
  const now = run.command({ command: "state" });
  preserved(old, now);
  assert(roadConnected(now.urban.streets.filter((s) => s.commissioned)));
  for (const mode of ["corridor", "satellite", "ring"]) {
    const proposal = expansion(run, district, mode, "south", 2);
    assert.equal(proposal.settings.expansion, mode);
    assert(proposal.area.polygon.length >= 4);
  }
});

test("U6: connected infill and in-place redevelopment use existing real parcels and utilities", () => {
  const { run, district } = setup();
  approve(run, directive(district), config("bagua"));
  finish(run);
  const before = run.command({ command: "state" });
  const infill = expansion(run, district, "infill", "east", 2);
  const d = directive(district, { target: 12, starter_jobs: 0 });
  const c = generate(run, d, infill.settings);
  assert.equal(c.new_roads, 0);
  approve(run, d, infill.settings, c);
  finish(run);
  const middle = run.command({ command: "state" });
  preserved(before, middle);
  assert.equal(middle.urban.streets.length, before.urban.streets.length);
  const redevelopment = expansion(run, district, "redevelopment", "east", 2);
  const upgrade = directive(district, {
    target: 6,
    starter_jobs: 0,
    levels: 3,
  });
  const r = generate(run, upgrade, redevelopment.settings);
  assert.equal(r.new_roads, 0);
  approve(run, upgrade, redevelopment.settings, r);
  finish(run);
  const after = run.command({ command: "state" });
  preserved(middle, after);
  assert(
    after.sites.some(
      (site, id) =>
        site.levels > middle.sites[id].levels &&
        site.building === middle.sites[id].building,
    ),
  );
});

test("U6: selectable hybrid composes Bagua and grid blocks as a working district", () => {
  const { run } = setup();
  const d = directive(area("Hybrid", -400, -350, 850, 700));
  const settings = config("hybrid", { hybrid: ["bagua", "classic_grid"] });
  const c = generate(run, d, settings);
  assert(c.geometry.blocks.length > 0);
  assert(roadConnected(c.geometry.streets));
  assert(
    c.geometry.streets.some(
      (s) =>
        s.points[0][0] !== s.points[2][0] && s.points[0][1] !== s.points[2][1],
    ),
  );
  approve(run, d, settings, c);
  finish(run);
  assert(
    run
      .command({ command: "state" })
      .urban.streets.every((s) => s.commissioned),
  );
});

test("U6: a planned satellite or corridor depends on the earlier approved access, including cancellation protection", () => {
  const { run, district } = setup(area("Core", -450, -200, 400, 400));
  const initial = approve(
    run,
    directive(district, { starter_jobs: 0, target: 12 }),
    config("bagua"),
  );
  const selected = expansion(run, district, "satellite", "east", 4);
  const d = directive(selected.area, { target: 12, starter_jobs: 0 });
  const candidate = generate(run, d, selected.settings);
  const access = initial.plans[0].projects[0].id;
  assert(candidate.proposal.projects[0].dependencies.includes(access));
  approve(run, d, selected.settings, candidate);
  assert.throws(
    () => run.command({ command: "cancel", plan_id: initial.plans[0].id }),
    /dependent/,
  );
  finish(run, 120);
  const after = run.command({ command: "state" });
  assert(roadConnected(after.urban.streets.filter((s) => s.commissioned)));
});

test("U7: generated districts and master plans persist while the city is offscreen in a campaign", () => {
  const { run, census, district } = setup();
  approve(run, directive(district), config("bagua"));
  finish(run);
  const old = run.command({ command: "state" });
  const future = expansion(run, district, "directional", "east", 3);
  const d = directive(future.area, { target: 12, starter_jobs: 0 });
  const candidate = generate(run, d, future.settings);
  const saved = run.command({
    command: "save_master_plan",
    directive: d,
    settings: future.settings,
    candidate,
    reserve: false,
  });
  const campaign = run.command({
    command: "campaign_found",
    location: "prism-coast",
    name: "Prism Coast",
    budget: 250000,
  });
  const other = campaign.cities.find((c) => c.id !== "expansion").id;
  run.command({ command: "campaign_switch", city: other });
  const report = run.inspect(view, false);
  const restored = residents(
    { ...census, count: report.count },
    run.snapshot(),
  );
  restored.command({ command: "campaign_switch", city: "expansion" });
  const recovered = restored.command({ command: "state" });
  assert.deepEqual(recovered.urban.streets, old.urban.streets);
  assert.deepEqual(recovered.urban.future, saved.urban.future);
});

test("U6: explicit street widening preserves the existing right-of-way and graph identities", () => {
  const { run, district } = setup();
  const d = directive(district, { target: 12, starter_jobs: 16 });
  approve(run, d, config("bagua"));
  finish(run);
  const old = run.command({ command: "state" });
  const selected = expansion(run, district, "redevelopment", "east");
  const roadPlan = directive(selected.area, {
    family: "transport",
    target: 1,
    starter_jobs: 0,
  });
  const candidate = generate(run, roadPlan, selected.settings);
  assert.equal(candidate.proposal.projects[0].work, "urban_upgrade");
  const id = candidate.proposal.projects[0].roads[0];
  const before = old.urban.streets.find((s) => s.id === id);
  approve(run, roadPlan, selected.settings, candidate);
  finish(run);
  const now = run.command({ command: "state" });
  const widened = now.urban.streets.find((s) => s.id === id);
  assert.equal(widened.class, "arterial");
  assert.deepEqual({ ...widened, class: before.class }, before);
  old.sites.forEach((s, index) =>
    assert.equal(now.sites[index].building, s.building),
  );
});

test("U6: deliberate demolition charges for vacant housing while occupied homes remain protected", () => {
  const { run, district } = setup();
  approve(
    run,
    directive(district, { target: 48, starter_jobs: 4 }),
    config("bagua"),
  );
  finish(run);
  const old = run.command({ command: "state" });
  const occupied = new Set(
    old.households.filter((h) => h.active).map((h) => h.home),
  );
  assert(occupied.size > 0);
  const vacant = old.sites.findIndex(
    (s, id) => s.kind === 0 && !occupied.has(id),
  );
  assert(vacant >= 0);
  const selected = expansion(run, district, "demolition", "east");
  const d = directive(selected.area, {
    target: 1,
    starter_jobs: 0,
    zone: [vacant],
  });
  const c = generate(run, d, selected.settings);
  assert(c.proposal.cost > 0);
  assert.equal(c.proposal.projects[0].work, "demolition");
  const protectedProposal = run.command({
    command: "generate_layout",
    directive: { ...d, zone: [...occupied] },
    settings: selected.settings,
  });
  assert(protectedProposal[0].proposal.blockers.length > 0);
  approve(run, d, selected.settings, c);
  finish(run);
  const state = run.command({ command: "state" });
  assert.equal(state.sites[vacant].kind, -1);
  assert.equal(state.sites[vacant].building, null);
  for (const id of occupied)
    assert.equal(state.sites[id].building, old.sites[id].building);
  assert.deepEqual(state.urban.streets, old.urban.streets);
  const infill = expansion(run, district, "infill", "east");
  const rebuild = directive(infill.area, {
    target: 6,
    starter_jobs: 0,
    levels: 1,
    zone: [vacant],
  });
  const replan = generate(run, rebuild, infill.settings);
  assert(replan.proposal.projects.some((p) => p.site === vacant));
  approve(run, rebuild, infill.settings, replan);
  finish(run);
  assert.equal(run.command({ command: "state" }).sites[vacant].kind, 0);
});

test("U6: grid master plans reserve actual future buildings and permit their selected plan to be reviewed", () => {
  const { run, district } = setup();
  const d = directive(district);
  const settings = config("cross");
  const candidate = generate(run, d, settings);
  const saved = run.command({
    command: "save_master_plan",
    directive: d,
    settings,
    candidate,
    reserve: true,
  });
  const future = saved.urban.future[0];
  assert(future.reserved.length > 0);
  assert(
    candidate.proposal.projects
      .filter((p) => p.site !== null)
      .some((p) => future.reserved.includes(p.site)),
  );
  const revised = generate(run, d, future.settings);
  assert.equal(revised.seed, candidate.seed);
  assert.deepEqual(revised.roads, candidate.roads);
  const approved = approve(run, d, future.settings, revised);
  assert.deepEqual(approved.urban.future, []);
  finish(run);
  assert(run.command({ command: "state" }).sites.some((s) => s.kind === 0));
});
