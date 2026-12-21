import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";

const size = 32;
const census = {
  size,
  count: 0,
  seed: 1842,
  kinds: new Int8Array(size * size).fill(-1),
};
function start() {
  const run = residents(census);
  run.command({
    command: "initialize",
    id: "organic-city",
    founded: false,
    locks: Array(size * size).fill(false),
    levels: Array(size * size).fill(1),
  });
  const state = run.command({ command: "survey_terrain", seed: census.seed });
  return { run, state };
}
function approve(run, area, changes) {
  const proposal = run.command({
    command: "assess",
    directive: {
      area,
      family: "residential",
      target: 12,
      starter_jobs: 16,
      levels: 1,
      budget: 400000,
      priority: 3,
      reserve_service: false,
      zone: [],
      roads: [],
      road_mode: 0,
      ...changes,
    },
  });
  assert.deepEqual(proposal.blockers, []);
  assert(proposal.projects.length > 0);
  return [proposal, run.command({ command: "approve", proposal })];
}
const complete = (run, id, max = 40) => {
  for (let i = 0; i < max; i++) {
    run.advance([44, 44, 1000, 1000], false, 3600);
    const city = run.command({ command: "state" });
    if (
      city.plans
        .find((p) => p.id === id)
        .projects.every((p) => p.status === "complete")
    )
      return city;
  }
  const city = run.command({ command: "state" });
  assert.fail(
    JSON.stringify(
      city.plans
        .find((p) => p.id === id)
        .projects.filter((p) => p.status !== "complete"),
    ),
  );
};
test("M7: actual organic bridge access, protected parcels, flood outage and funded recovery survive snapshot", () => {
  const { run, state } = start();
  assert.equal(state.areas.length, 7);
  const terrain = state.terrain;
  assert.equal(terrain.roads.filter((r) => r.bridge).length, 3);
  const bridge = terrain.roads.findIndex((r) => r.bridge);
  const [x, z] = terrain.roads[bridge].points[1];
  const area = {
    id: "bridge",
    name: "Two banks",
    polygon: rectangle(x - 150, z - 100, x + 150, z + 100),
  };
  run.command({ command: "found", name: "Neon Bay", budget: 1200000, area });
  const blocked = terrain.roads.findIndex(
    (r) =>
      !r.allowed &&
      Math.abs(r.points[1][0] - x) < 150 &&
      Math.abs(r.points[1][1] - z) < 100,
  );
  if (blocked >= 0) {
    const bad = run.command({
      command: "assess",
      directive: {
        area,
        family: "transport",
        target: 1,
        levels: 1,
        budget: 100000,
        priority: 3,
        reserve_service: false,
        zone: [],
        roads: [blocked],
        road_mode: 0,
      },
    });
    assert(bad.blockers.some((s) => s.includes("bridge")));
  }
  const [plan, approved] = approve(run, area, {});
  assert(plan.projects.some((p) => p.roads.includes(bridge)));
  assert(
    plan.projects
      .filter((p) => p.kind !== null)
      .every((p) => !terrain.cells[p.site].protected),
  );
  let city = complete(run, approved.plans.at(-1).id);
  assert(city.serviced.includes(bridge));
  assert(city.households.length > 0);
  const before = city.sites.map((s) => s.building);
  const scheduled = run.command({ command: "event_schedule_flood", area, delay: 60 });
  const forecast = scheduled.world_events.events.find((e) => e.kind === "flood");
  assert.equal(forecast.phase, "forecast");
  const preFlood = run.snapshot();
  assert.throws(() => run.command({ command: "event_schedule_flood", area, delay: 60 }), /already forecast/);
  assert.deepEqual(run.snapshot(), preFlood);
  const replay = residents({ ...census, count: city.households.flatMap((h) => h.members).length }, preFlood);
  const priorAlert = run.eventAlertRevision();
  run.advance([44, 44, 1000, 1000], false, 60);
  replay.advance([44, 44, 1000, 1000], false, 60);
  city = run.command({ command: "state" });
  assert.deepEqual(city, replay.command({ command: "state" }));
  const activeEvent = city.world_events.events.find((e) => e.id === forecast.id);
  assert.equal(activeEvent.phase, "active");
  assert.equal(run.eventAlertRevision(), priorAlert + 1);
  assert(activeEvent.condition_loss > 0);
  assert(city.terrain.flooded.length > 0);
  assert(city.terrain.closed.length > 0);
  assert(
    city.terrain.damaged_power.length || city.terrain.damaged_water.length,
  );
  assert(
    city.utilities.power.interruptions > 0 ||
      city.utilities.water.interruptions > 0 ||
      city.terrain.damaged_power.length > 0,
  );
  assert.deepEqual(
    city.sites.map((s) => s.building),
    before,
  );
  // A deliberate closure made during flood damage must survive its recovery.
  const damagedUtility = city.terrain.damaged_power.length ? "power" : "water";
  const branch = city.terrain[`damaged_${damagedUtility}`][0];
  city = run.command({ command: "utility_branch", utility: damagedUtility, segment: branch, open: false });
  const [recovery, queued] = approve(run, area, {
    family: "recovery",
    target: 100,
    starter_jobs: 0,
  });
  assert(recovery.cost > 0);
  const id = queued.plans.at(-1).id;
  const snapshot = run.snapshot();
  const restored = residents(
    { ...census, count: queued.households.flatMap((h) => h.members).length },
    snapshot,
  );
  city = complete(run, id);
  const resumed = complete(restored, id);
  assert.deepEqual(city, resumed);
  assert.equal(city.terrain.flooded.length, 0);
  assert.equal(city.terrain.closed.length, 0);
  assert.equal(city.terrain.water_level, 0);
  assert.equal(city.world_events.events.find((e) => e.id === forecast.id).phase, "resolved");
  assert.equal(city.utilities[damagedUtility].conduits[branch].condition, 100);
  assert.equal(city.utilities[damagedUtility].conduits[branch].open, false);
  assert.deepEqual(
    city.sites.map((s) => s.building),
    before,
  );
});

test("E0: flood forecasts validate, cancel, and do not alter buildings when damage is disabled", () => {
  const { run, state } = start();
  const area = state.areas.find(a => a.id === "riverfront");
  run.command({ command: "found", name: "Flood test", budget: 1000000, area });
  const initial = run.snapshot();
  assert.throws(() => run.command({ command: "event_schedule_flood", area, delay: 0 }), /delay/);
  assert.deepEqual(run.snapshot(), initial);
  run.command({ command: "event_schedule_flood", area, delay: 60 });
  const cancelled = run.command({ command: "event_cancel_forecast" });
  assert.equal(cancelled.world_events.events.find(e => e.kind === "flood").phase, "cancelled");
  run.setBuildingDamage(false);
  run.command({ command: "event_schedule_flood", area, delay: 60 });
  run.advance([44, 44, 900, 900], false, 60);
  const flooded = run.command({ command: "state" });
  const active = flooded.world_events.events.find(e => e.kind === "flood" && e.phase === "active");
  assert(active.affected > 0);
  assert.equal(active.condition_loss, 0);
  assert(flooded.sites.every(site => site.kind < 0 || site.condition === 100));
  assert.throws(() => run.command({ command: "flood", area }), /recovery/);
});
test("M7: grading is assessed as funded earthworks, preserves surveyed drainage, and changes safe land only", () => {
  const { run, state } = start();
  const area = {
    id: "grade",
    name: "Old Town grading",
    polygon: rectangle(-650, -650, -450, -450),
  };
  run.command({ command: "found", name: "Neon Bay", budget: 1000000, area });
  const [plan, approved] = approve(run, area, {
    family: "grade",
    target: 6,
    starter_jobs: 0,
  });
  assert(plan.notes.some((s) => s.includes("m³")));
  const city = complete(run, approved.plans.at(-1).id, 90);
  for (const project of plan.projects) {
    assert.equal(city.terrain.cells[project.site].elevation, 6);
    assert(!state.terrain.cells[project.site].protected);
    assert(!state.terrain.cells[project.site].floodplain);
  }
  assert(
    city.terrain.cells.every(
      (c, id) =>
        !c.protected || c.elevation === state.terrain.cells[id].elevation,
    ),
  );
});

test("M7: commissioned diagonal corridor reserves parcels and appends live directed lanes", () => {
  const { run, state } = start();
  const area = {
    id: "diagonal",
    name: "Old Town diagonal",
    polygon: rectangle(-620, -620, -300, -300),
  };
  run.command({ command: "found", name: "Neon Bay", budget: 1000000, area });
  const [, approved] = approve(run, area, {
    family: "transport",
    target: 100,
    starter_jobs: 0,
  });
  complete(run, approved.plans.at(-1).id);
  const lanes = run.inspect([44, 44, 1200, 1200], true).lanes;
  const [proposal, queued] = approve(run, area, {
    family: "corridor",
    target: 1,
    starter_jobs: 0,
  });
  const corridor = proposal.projects[0].corridor;
  assert(corridor);
  assert(corridor.reserved.every((id) => !state.terrain.cells[id].protected));
  const city = complete(run, queued.plans.at(-1).id);
  assert.equal(city.terrain.corridors.length, 1);
  assert(
    corridor.reserved.every(
      (id) => city.sites[id].locked && city.sites[id].kind === -1,
    ),
  );
  assert.equal(run.inspect([44, 44, 1200, 1200], true).lanes, lanes + 2);
  const restored = residents(census, run.snapshot());
  assert.deepEqual(restored.command({ command: "state" }), city);
});
