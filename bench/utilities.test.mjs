import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";

const view = [44, 44, 900, 900];
function directive(area, family, target, extra = {}) {
  return {
    area,
    family,
    target,
    levels: 2,
    starter_jobs: 0,
    budget: 300000,
    priority: 3,
    private_growth: false,
    reserve_service: false,
    zone: [],
    roads: [],
    road_mode: 0,
    ...extra,
  };
}
function approve(run, d) {
  const proposal = run.command({ command: "assess", directive: d });
  assert.deepEqual(proposal.blockers, [], JSON.stringify(proposal.blockers));
  return {
    proposal,
    plan: run.command({ command: "approve", proposal }).plans.at(-1),
  };
}
function setup() {
  const size = 12,
    kinds = new Int8Array(144).fill(-1),
    census = { size, count: 0, seed: 1842, kinds };
  const run = residents(census);
  const west = {
    id: "a",
    name: "West",
    polygon: rectangle(-250, -150, 0, 200),
  };
  const east = {
    id: "b",
    name: "East",
    polygon: rectangle(100, -150, 350, 200),
  };
  run.command({
    command: "initialize",
    id: "utilities",
    founded: false,
    levels: Array(144).fill(1),
    locks: Array(144).fill(false),
  });
  run.command({
    command: "found",
    name: "Utility town",
    budget: 1500000,
    area: west,
  });
  return { run, census, west, east };
}
function advance(run, days) {
  let r;
  for (let i = 0; i < days; i++) r = run.advance(view, true, 3600);
  return r;
}
test("M4: independent network extension, branch interruption stops local production, reinforcement and recovery", () => {
  const { run, census, west, east } = setup();
  approve(run, directive(west, "residential", 60, { starter_jobs: 16 }));
  advance(run, 12);
  const { proposal } = approve(run, directive(east, "industry", 24));
  assert(
    proposal.projects.some(
      (p) => p.work === "utilities" && p.power_capacity === 0,
    ),
  );
  advance(run, 10);
  let city = run.command({ command: "state" });
  const workshop = Object.values(city.logistics.businesses).find(
    (b) => b.kind === "workshop",
  );
  assert(workshop && workshop.produced > 0);
  const market = Object.values(city.logistics.businesses).find(
    (b) => b.kind === "market",
  );
  assert(city.utilities.coverage[workshop.site].power > 0);
  assert(city.utilities.coverage[market.site].power > 0);
  // Find a real branch whose loss isolates the workshop but leaves the
  // separate market supplied. Test each candidate against authoritative flow.
  const side = 6,
    edges = [];
  for (let i = 0; i < side * side; i++) {
    if ((i % side) + 1 < side) edges.push([i, i + 1]);
    if (i + side < side * side) edges.push([i, i + side]);
  }
  const branches = Object.values(city.utilities.power.conduits)
    .filter((link) => {
      const [a, b] = edges[link.segment];
      return a % side === 2 && b % side === 3;
    })
    .map((link) => link.segment);
  assert(branches.length > 0);
  for (const segment of branches)
    city = run.command({
      command: "utility_branch",
      utility: "power",
      segment,
      open: false,
    });
  assert.equal(
    city.utilities.coverage[workshop.site].power,
    0,
    "the final redundant power branch disconnects the industry district",
  );
  assert(city.utilities.coverage[market.site].power > 0);
  assert(city.utilities.coverage[workshop.site].water > 0);
  const production = city.logistics.material_produced;
  const report = advance(run, 1);
  assert.equal(
    run.command({ command: "state" }).logistics.material_produced,
    production,
  );
  const restored = residents(
    { ...census, count: report.count },
    run.snapshot(),
  );
  for (const segment of branches) {
    run.command({
      command: "utility_branch",
      utility: "power",
      segment,
      open: true,
    });
    restored.command({
      command: "utility_branch",
      utility: "power",
      segment,
      open: true,
    });
  }
  const a = advance(run, 2),
    b = advance(restored, 2);
  assert.deepEqual(a, b);
  city = run.command({ command: "state" });
  assert(city.logistics.material_produced > production);
  assert.deepEqual(restored.command({ command: "state" }), city);
  const plan = run.command({
    command: "assess",
    directive: directive(east, "residential", 180, {
      levels: 2,
      budget: 350000,
    }),
  });
  assert(
    plan.projects.some(
      (p) =>
        p.work === "utilities" && p.power_capacity > 0 && p.water_capacity > 0,
    ),
  );
  assert.deepEqual(plan.blockers, []);
  run.command({ command: "approve", proposal: plan });
  advance(run, 18);
  city = run.command({ command: "state" });
  if (!city.plans.at(-1).projects.every((p) => p.status === "complete"))
    console.log(
      city.plans
        .at(-1)
        .projects.map((p) => [
          p.id,
          p.work,
          p.site,
          p.status,
          p.reason,
          p.material_delivered,
        ]),
      {
        power: city.utilities.power.capacity,
        demand: city.utilities.power.demand,
        water: city.utilities.water.capacity,
        waterDemand: city.utilities.water.demand,
        sources: city.utilities.power.sources,
      },
    );
  assert(city.plans.at(-1).projects.every((p) => p.status === "complete"));
  assert(city.utilities.power.capacity > 400);
  if (city.utilities.power.interruptions || city.utilities.water.interruptions)
    console.log({
      coverage: city.utilities.coverage
        .map((c, id) => ({ ...c, id }))
        .filter((c) => c.power < c.power_demand || c.water < c.water_demand),
      power: city.utilities.power.sources,
      water: city.utilities.water.sources,
      links: Object.values(city.utilities.power.conduits).filter(
        (l) => l.load > (l.capacity * l.condition) / 100 - 2,
      ),
    });
  assert.equal(city.utilities.power.interruptions, 0);
  assert.equal(city.utilities.water.interruptions, 0);
});

test("M4: waste is collected by actual trucks, treated, recycled, and maintenance repairs buildings", () => {
  const { run, west } = setup();
  approve(run, directive(west, "residential", 48, { starter_jobs: 32 }));
  advance(run, 10);
  let city = run.command({ command: "state" });
  assert(city.utilities.waste.generated > 0);
  assert(city.utilities.waste.stored.some((v) => v > 0));
  approve(run, directive(west, "waste", 120));
  advance(run, 10);
  city = run.command({ command: "state" });
  assert(city.utilities.waste.collected > 0);
  assert(city.utilities.waste.disposed > 0);
  assert(city.utilities.waste.recycled > 0);
  const pending = city.logistics.shipments
    .filter(
      (s) =>
        s.commodity === "waste" &&
        !["delivered", "cancelled"].includes(s.state),
    )
    .reduce((sum, s) => sum + s.quantity, 0);
  const stored = city.utilities.waste.stored.reduce((sum, v) => sum + v, 0);
  const facility = Object.values(city.utilities.waste.facilities).reduce(
    (sum, f) => sum + f.stock,
    0,
  );
  assert.equal(
    stored + pending + facility + city.utilities.waste.disposed,
    city.utilities.waste.generated,
  );
  const { plan } = approve(run, directive(west, "repair", 1));
  const site = plan.projects[0].site;
  const before = city.sites[site].condition;
  advance(run, 3);
  city = run.command({ command: "state" });
  assert(city.sites[site].condition > before);
});

test("M4: configurable two-stop shuttle carries actual residents and resumes passenger queues", () => {
  const { run, census, west } = setup();
  approve(run, directive(west, "residential", 60, { starter_jobs: 16 }));
  advance(run, 12);
  const city = run.command({ command: "state" });
  const size = 12,
    side = size / 2;
  const node = (id) =>
    Math.floor(Math.floor(id / size) / 2) * side + Math.floor((id % size) / 2);
  const market = Object.values(city.logistics.businesses).find(
    (b) => b.kind === "market",
  );
  const destination = node(market.site);
  const household = city.households.find(
    (h) => h.active && node(h.home) !== destination,
  );
  assert(household);
  const source = node(household.home);
  const edges = [];
  for (let i = 0; i < side * side; i++) {
    if ((i % side) + 1 < side) edges.push([i, i + 1]);
    if (i + side < side * side) edges.push([i, i + side]);
  }
  const adjacency = Array.from({ length: side * side }, () => []);
  for (const road of city.serviced) {
    const [a, b] = edges[road];
    adjacency[a].push([b, road]);
    adjacency[b].push([a, road]);
  }
  const queue = [source],
    parents = new Map([[source, null]]);
  for (const current of queue) {
    for (const [next, road] of adjacency[current])
      if (!parents.has(next)) {
        parents.set(next, [current, road]);
        queue.push(next);
      }
  }
  assert(parents.has(destination));
  const roads = [];
  for (let current = destination; current !== source;) {
    const [prior, road] = parents.get(current);
    roads.push(road);
    current = prior;
  }
  const { plan } = approve(run, directive(west, "transit", 80, { roads }));
  let report = advance(run, 5);
  const after = run.command({ command: "state" });
  assert(
    after.plans
      .find((p) => p.id === plan.id)
      .projects.every((p) => p.status === "complete"),
  );
  assert.equal(after.buses.routes.length, 1);
  assert(after.buses.routes[0].completed > 0);
  const restored = residents(
    { ...census, count: report.count },
    run.snapshot(),
  );
  report = advance(run, 2);
  assert.deepEqual(advance(restored, 2), report);
  assert.deepEqual(
    restored.command({ command: "state" }),
    run.command({ command: "state" }),
  );
});

test("active construction publishes service interruptions and resumes its remaining schedule", () => {
  const { run, west } = setup();
  approve(run, directive(west, "residential", 60, { starter_jobs: 16 }));
  let city;
  for (let i = 0; i < 8; i++) {
    advance(run, 1);
    city = run.command({ command: "state" });
    if (
      city.plans[0].projects.some(
        (p) => p.status === "building" && p.work === "housing",
      )
    )
      break;
  }
  const active = city.plans[0].projects.filter(
    (p) => p.status === "building" && p.work === "housing",
  );
  assert(active.length > 0);
  const branches = Object.values(city.utilities.power.conduits)
    .filter((b) => b.open)
    .map((b) => b.segment);
  assert(branches.length > 0);
  for (const segment of branches)
    city = run.command({
      command: "utility_branch",
      utility: "power",
      segment,
      open: false,
    });
  const revision = city.revision;
  run.advance(view, false, 60);
  city = run.command({ command: "state" });
  const interrupted = city.plans[0].projects.find(
    (p) =>
      active.some((a) => a.id === p.id) &&
      p.reason === "Power or water service interrupted",
  );
  assert(interrupted);
  assert(city.revision > revision);
  assert(
    interrupted.finish > active.find((p) => p.id === interrupted.id).finish,
  );
  for (const segment of branches)
    city = run.command({
      command: "utility_branch",
      utility: "power",
      segment,
      open: true,
    });
  const restoredRevision = city.revision;
  run.advance(view, false, 60);
  city = run.command({ command: "state" });
  const resumed = city.plans[0].projects.find((p) => p.id === interrupted.id);
  assert.equal(resumed.status, "building");
  assert.equal(resumed.reason, null);
  assert.equal(resumed.finish, interrupted.finish);
  assert(city.revision > restoredRevision);
});
