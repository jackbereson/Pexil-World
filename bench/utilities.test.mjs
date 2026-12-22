import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import { areaLots, rectangle } from "../src/planning.ts";
import { beforeMillennium } from "./condition-fixtures.mjs";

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
  const outage = city.world_events.events.find(event => event.kind === "power_shortage" && event.phase === "active");
  assert(outage && outage.affected > 0 && outage.amount > 0);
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
  if (city.utilities.power.delivered === city.utilities.power.demand) {
    assert.equal(city.world_events.events.find(event => event.id === outage.id).phase, "resolved");
  }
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
  let { run, west, census } = setup();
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
  run = beforeMillennium(run, census, view);
  run.advance(view, false, 1);
  city = run.command({ command: "state" });
  const { plan } = approve(run, directive(west, "repair", 1));
  const site = plan.projects[0].site;
  const before = city.sites[site].condition;
  const reserved = run.command({ command: "building_cashflows", sites: [site] }).effects[0];
  assert.equal(reserved.reserved, plan.projects[0].cost);
  let repairSpent = 0;
  for (let day = 0; day < 3; day++) {
    advance(run, 1);
    repairSpent += run.command({ command: "building_cashflows", sites: [site] }).effects[0]?.spent ?? 0;
  }
  assert(repairSpent >= plan.projects[0].cost);
  city = run.command({ command: "state" });
  assert(city.sites[site].condition > before);
  const nextRepair = run.command({
    command: "assess",
    directive: directive(west, "repair", 1),
  });
  assert.deepEqual(nextRepair.blockers, []);
  const damaged = areaLots(west, census.size)
    .map((id) => city.sites[id])
    .filter((building) => building.kind >= 0 && building.condition < 100);
  const worst = Math.min(...damaged.map((building) => building.condition));
  assert(city.sites[site].condition > worst, "The first repaired building is now healthier than another building");
  assert.equal(city.sites[nextRepair.projects[0].site].condition, worst,
    "A follow-up repair must prioritize the most damaged building instead of re-repairing the first parcel");
});

test("building damage preference restores condition and stops future wear", () => {
  const size = 12;
  const area = {
    id: "repair",
    name: "Repair district",
    polygon: rectangle(-250, -150, 0, 200),
  };
  const kinds = new Int8Array(size * size).fill(-1);
  for (const id of areaLots(area, size).slice(0, 10)) kinds[id] = 12;
  const census = { size, count: 0, seed: 1842, kinds };
  let run = residents(census);
  run.command({
    command: "initialize",
    id: "damage-preference",
    founded: true,
    levels: Array(size * size).fill(1),
    locks: Array(size * size).fill(false),
  });
  run = beforeMillennium(run, census, view);
  run.advance(view, false, 1);
  let city = run.command({ command: "state" });
  assert(city.sites.some((site) => site.kind >= 0 && site.condition < 80));
  const { plan } = approve(run, directive(area, "repair", 10));
  run.setBuildingDamage(false);
  city = run.command({ command: "state" });
  assert(city.sites.every((site) => site.kind < 0 || site.condition === 100));
  assert(city.plans.find((item) => item.id === plan.id).projects.every((project) => project.status === "cancelled"));
  assert.equal(city.committed, 0);
  advance(run, 25);
  city = run.command({ command: "state" });
  assert(city.sites.every((site) => site.kind < 0 || site.condition === 100));
  const restored = residents(census, run.snapshot());
  restored.setBuildingDamage(false);
  advance(restored, 3);
  assert(restored.command({ command: "state" }).sites.every((site) => site.kind < 0 || site.condition === 100));
  restored.setBuildingDamage(true);
  advance(restored, 2);
  assert(restored.command({ command: "state" }).sites.every((site) => site.kind < 0 || site.condition === 100));
  const next = beforeMillennium(restored, census, view, 2);
  next.advance(view, false, 1);
  assert(next.command({ command: "state" }).sites.some((site) => site.kind >= 0 && site.condition < 80));
});

test("staffed maintenance center repairs worn homes on connected streets and survives replay", () => {
  let { run, census, west } = setup();
  approve(run, directive(west, "residential", 48, { starter_jobs: 32 }));
  advance(run, 25);
  run = beforeMillennium(run, census, view);
  run.advance(view, false, 1);
  const before = run.command({ command: "state" });
  assert(before.sites.some((site) => site.kind === 0 && site.condition < 90));
  const { plan } = approve(run, directive(west, "service", 12, {
    service: "maintenance",
    levels: 1,
  }));
  const project = plan.projects.find((item) => item.work === "maintenance");
  assert(project);
  advance(run, 10);
  const city = run.command({ command: "state" });
  const facility = city.services.facilities[project.site];
  assert.equal(facility.kind, "maintenance");
  assert(facility.staff > 0);
  assert(facility.staffed_capacity > 0);
  assert(facility.visits > 0, "Actual attending workers complete repairs");
  const coverage = run.command({ command: "maintenance_coverage", site: project.site });
  assert(coverage.length > 0 && coverage.length <= 85);
  assert(coverage.every((id) =>
    Math.abs(id % census.size - project.site % census.size) +
    Math.abs(Math.floor(id / census.size) - Math.floor(project.site / census.size)) <= 6));
  assert(city.sites.some((site, id) => site.kind === 0 &&
    before.sites[id].kind === 0 && site.condition > before.sites[id].condition));
  assert.equal(city.logistics.businesses[project.site], undefined);
  const restored = residents({ ...census, count: run.inspect(view, false).count }, run.snapshot());
  advance(restored, 2);
  advance(run, 2);
  assert.deepEqual(restored.command({ command: "state" }), run.command({ command: "state" }));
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
  // Fork at full crew occupancy. A utility job must be able to break the
  // deadlock without cancelling, restarting or charging the homes twice.
  assert.equal(active.length, city.economy.construction_slots);
  const fork = residents({ size: 12, count: run.inspect(view, false).count,
    seed: 1842, kinds: new Int8Array(144).fill(-1) }, run.snapshot());
  approve(fork, directive(west, "utility", 100, { priority: 5 }));
  advance(fork, 1);
  const working = fork.command({ command: "state" });
  assert.equal(working.plans.at(-1).projects[0].status, "building");
  advance(fork, 8);
  const recovered = fork.command({ command: "state" });
  assert.equal(recovered.plans.at(-1).projects[0].status, "complete");
  for (const original of active) {
    const home = recovered.plans[0].projects.find(p => p.id === original.id);
    assert.equal(home.start, original.start);
    assert.equal(home.status, "complete");
    assert.equal(home.reason, null);
  }
  assert.equal(recovered.spent, recovered.plans.reduce((sum, plan) => sum + plan.cost, 0));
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
