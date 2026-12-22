import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import { automaticDistrict, automaticTerritory } from "../src/advisor-auto.ts";
import { rectangle } from "../src/planning.ts";

const census = {
  size: 12,
  count: 0,
  seed: 1842,
  kinds: new Int8Array(144).fill(-1),
};
const positions = [
  [0.24, 0.42],
  [0.18, 0.64],
  [0.68, 0.22],
  [0.05, 0.1],
  [1.8, 0.2],
  [-1, 0.4],
  [3, 0.4],
  [-2, 0.5],
  [0.7, -0.6],
  [2, 1.7],
];

test("legacy migration retains a founded city's saved location and removes empty fixed sites", () => {
  const run = residents(census);
  run.command({
    command: "initialize",
    id: "legacy-city",
    founded: false,
    levels: Array(144).fill(1),
    locks: Array(144).fill(false),
  });
  const area = {
    id: "survey",
    name: "Survey",
    polygon: rectangle(-100, -100, 200, 200),
  };
  run.command({
    command: "found",
    name: "Legacy Neon Bay",
    budget: 2_000_000,
    area,
  });
  const legacy = run.command({ command: "campaign_state" });
  assert(legacy.locations.length > 1);
  const location = legacy.locations.find((item) => item.city === legacy.active);
  const migrated = run.command({ command: "campaign_migrate_territories" });
  assert.deepEqual(migrated.locations, [location]);
  const city = run.command({ command: "ui_state" });
  assert.deepEqual(city.territory.position, location.position);
  assert.equal(city.id, legacy.active);
  const restored = residents(census, run.snapshot());
  assert.deepEqual(restored.command({ command: "campaign_state" }).locations, [
    location,
  ]);
});

test("free founding reserves the maximum territory and preserves mixed campaign identities", () => {
  const run = residents(census);
  run.command({
    command: "initialize",
    id: "territorial-home",
    founded: false,
    levels: Array(144).fill(1),
    locks: Array(144).fill(false),
  });
  const empty = run.command({ command: "campaign_state" });
  assert.equal(empty.locations.length, 0);
  const candidate = positions.find(
    (position) =>
      !run.command({
        command: "campaign_founding_preview",
        body: "terra",
        position,
        budget: 2_000_000_000,
      }).blockers.length,
  );
  assert(candidate, "Seed must provide an eligible initial settlement");
  const first = run.command({
    command: "campaign_found_at",
    body: "terra",
    position: candidate,
    name: "Home",
    budget: 2_000_000_000,
    species: "human",
  });
  assert.equal(first.locations.length, 1);
  assert.deepEqual(
    first.locations[0].position.map((x) => Math.round(x * 1e5)),
    candidate.map((x) => Math.round(x * 1e5)),
  );
  assert.equal(first.cities[0].size, 12);
  const before = run.command({ command: "campaign_state" });
  assert.throws(
    () =>
      run.command({
        command: "campaign_found_at",
        body: "terra",
        position: candidate,
        name: "Overlap",
        budget: 500000,
        species: "human",
      }),
    /overlap/i,
  );
  assert.equal(run.command({ command: "campaign_state" }).funds, before.funds);
  let second;
  for (const position of positions) {
    if (
      run.command({
        command: "campaign_founding_preview",
        body: "terra",
        position,
        budget: 500000,
      }).blockers.length
    )
      continue;
    try {
      second = run.command({
        command: "campaign_found_at",
        body: "terra",
        position,
        name: "Independent settlement",
        budget: 500000,
        species: "human",
      });
      break;
    } catch {
      /* Try the next surveyed district. */
    }
  }
  assert(second, "Find a legal disconnected territory");
  assert.equal(second.cities.length, 2);
  assert.equal(second.locations.length, 2);
  assert.equal(second.funds, before.funds);
  const other = second.cities.find((city) => city.id !== first.active);
  assert(other && other.size === 12);
  const next = run.command({ command: "campaign_switch", city: other.id });
  assert.equal(next.city.id, other.id);
  assert.equal(next.city.size, 12);
  assert.equal(automaticTerritory(next.city), undefined);
  const restored = residents(
    { ...census, count: run.inspect([0, 0, 200, 200], false).count },
    run.snapshot(),
  );
  const state = restored.command({ command: "campaign_state" });
  assert.equal(state.locations.length, 2);
  assert.equal(state.active, other.id);
  assert.equal(state.funds, second.funds);
});

test("Auto's neighborhood park survey includes an accessible street and funded construction", () => {
  const run = residents(census);
  run.command({
    command: "initialize",
    id: "neighborhood",
    founded: false,
    levels: Array(144).fill(1),
    locks: Array(144).fill(false),
  });
  const budget = 2_000_000_000;
  const position = positions.find(
    (point) =>
      !run.command({
        command: "campaign_founding_preview",
        body: "terra",
        position: point,
        budget,
      }).blockers.length,
  );
  assert(position);
  run.command({
    command: "campaign_found_at",
    body: "terra",
    position,
    name: "Neighborhood",
    budget,
    species: "human",
  });
  const starter = run.command({ command: "ui_state" });
  const template = {
    area: starter.areas[0],
    family: "residential",
    target: 48,
    starter_jobs: 32,
    priority: 3,
    levels: 2,
    budget,
    private_growth: false,
    reserve_service: false,
    zone: [],
    roads: [],
    road_mode: 0,
  };
  const proposal = run.command({ command: "assess", directive: template });
  assert.deepEqual(proposal.blockers, []);
  run.command({ command: "approve", proposal });
  for (let day = 0; day < 12; day++)
    run.advance([44, 44, 200, 200], false, 3600);
  const city = run.command({ command: "ui_state" });
  const entire = {
    id: "free-placement",
    name: "Entire city",
    polygon: rectangle(-250, -250, 350, 350),
  };
  const plan = { family: "service", service: "park", target: 100 };
  const district = automaticDistrict(
    city,
    plan,
    100,
    city.areas,
    12,
    new Int32Array(0),
    entire,
  );
  assert(district);
  const park = run.command({
    command: "assess",
    directive: {
      ...template,
      area: district.area,
      family: "service",
      service: "park",
      target: 100,
      starter_jobs: 0,
    },
  });
  assert.deepEqual(park.blockers, []);
  assert(park.projects.some((project) => project.work === "park"));
});

test("an enabled offscreen city expands while a second city keeps its own dimensions", () => {
  const run = residents(census);
  run.command({
    command: "initialize",
    id: "offscreen-home",
    founded: false,
    levels: Array(144).fill(1),
    locks: Array(144).fill(false),
  });
  const budget = 2_000_000_000;
  const point = positions.find(
    (position) =>
      !run.command({
        command: "campaign_founding_preview",
        body: "terra",
        position,
        budget,
      }).blockers.length,
  );
  const home = run.command({
    command: "campaign_found_at",
    body: "terra",
    position: point,
    name: "Growing home",
    budget,
    species: "human",
  });
  const area = run.command({ command: "ui_state" }).areas[0];
  const directive = {
    area,
    family: "residential",
    target: 48,
    starter_jobs: 32,
    levels: 2,
    budget,
    priority: 3,
    private_growth: false,
    reserve_service: false,
    zone: [],
    roads: [],
    road_mode: 0,
  };
  const approve = (change) => {
    const proposal = run.command({
      command: "assess",
      directive: { ...directive, ...change },
    });
    assert.deepEqual(proposal.blockers, []);
    run.command({ command: "approve", proposal });
  };
  const advance = (days) => {
    for (let day = 0; day < days; day++)
      run.advance([44, 44, 200, 150], false, 3600);
  };
  approve({});
  advance(8);
  approve({ family: "waste", target: 180, starter_jobs: 0 });
  advance(16);
  const ready = run.command({ command: "ui_state" });
  assert(automaticTerritory(ready), ready.expansion.blockers.join(" · "));
  assert(ready.expansion.starter_assessed);
  assert.equal(ready.territory_progress.waste.length, 7);
  const reserved = run.command({
    command: "reserve_territory", target: 24, revision: ready.expansion.revision,
  });
  const id = reserved.territory_progress.pending.id;
  assert.equal(reserved.size, 12);
  assert.equal(reserved.treasury, ready.treasury);
  assert.equal(reserved.committed, ready.committed + ready.expansion.fee + ready.expansion.starter_budget);
  const pendingRestore = residents({ ...census, count: run.inspect([0, 0, 200, 200], false).count }, run.snapshot());
  assert.equal(pendingRestore.command({ command: "ui_state" }).territory_progress.pending.id, id);
  const commissioned = pendingRestore.command({ command: "commission_territory", id });
  assert.equal(commissioned.size, 24);
  assert.equal(commissioned.treasury, ready.treasury - ready.expansion.fee);
  assert.equal(pendingRestore.command({ command: "commission_territory", id }).treasury, commissioned.treasury);
  const cancelled = run.command({ command: "cancel_territory", id });
  assert.equal(cancelled.committed, ready.committed);
  assert.equal(cancelled.treasury, ready.treasury);
  assert.equal(run.command({ command: "cancel_territory", id }).revision, cancelled.revision);
  assert.throws(() => run.command({ command: "commission_territory", id }));
  const required =
    ready.expansion.fee +
    ready.expansion.reserve +
    ready.expansion.starter_budget;
  const colonyBudget = ready.treasury - ready.committed - required + 1;
  const otherPoint = positions.find(
    (position) =>
      !run.command({
        command: "campaign_founding_preview",
        body: "terra",
        position,
        budget: colonyBudget,
      }).blockers.length,
  );
  assert(otherPoint);
  const campaign = run.command({
    command: "campaign_found_at",
    body: "terra",
    position: otherPoint,
    name: "Second city",
    budget: colonyBudget,
    species: "human",
  });
  const unfunded = run.command({ command: "ui_state" });
  assert(unfunded.treasury > 0 && unfunded.expansion.blockers.length > 0);
  assert.equal(automaticTerritory(unfunded), undefined);
  assert.throws(() =>
    run.command({
      command: "approve_territory",
      target: 24,
      revision: unfunded.expansion.revision,
    }),
  );
  const rejected = run.command({ command: "ui_state" });
  assert.equal(rejected.treasury, unfunded.treasury);
  assert.equal(rejected.committed, unfunded.committed);
  assert.equal(rejected.size, 12);
  run.command({ command: "borrow", amount: 200000 });
  const funded = run.command({ command: "ui_state" });
  assert(automaticTerritory(funded), funded.expansion.blockers.join(" · "));
  run.command({ command: "territory_auto", enabled: true });
  const other = campaign.cities.find((city) => city.id !== home.active);
  run.command({ command: "campaign_switch", city: other.id });
  advance(1);
  const expanded = run.command({ command: "campaign_state" });
  assert.equal(
    expanded.cities.find((city) => city.id === home.active).size,
    24,
    JSON.stringify(
      run
        .command({ command: "campaign_auto_states" })
        .find((city) => city.id === home.active)?.expansion,
    ),
  );
  assert.equal(expanded.cities.find((city) => city.id === other.id).size, 12);
  assert.equal(expanded.funds, campaign.funds);
  const restored = residents(
    { ...census, count: run.inspect([0, 0, 200, 200], false).count },
    run.snapshot(),
  );
  assert.equal(
    restored.command({ command: "campaign_switch", city: home.active }).city
      .size,
    24,
  );
});
