import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import { rectangle, areaLots } from "../src/planning.ts";
const view = [44, 44, 700, 700];
function directive(area, family, target, extra = {}) {
  return {
    area,
    family,
    target,
    levels: 2,
    budget: 300000,
    priority: 3,
    starter_jobs: 0,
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
  return run.command({ command: "approve", proposal }).plans.at(-1);
}
function advance(run, days) {
  let r;
  for (let day = 0; day < days; day++) r = run.advance(view, true, 3600);
  return r;
}
function setup(seed = 1842) {
  const size = 12,
    census = {
      size,
      count: 0,
      seed,
      kinds: new Int8Array(size * size).fill(-1),
    };
  const run = residents(census),
    area = {
      id: "a",
      name: "Service district",
      polygon: rectangle(-100, -100, 250, 250),
    };
  run.command({
    command: "initialize",
    id: "services",
    founded: false,
    levels: Array(144).fill(1),
    locks: Array(144).fill(false),
  });
  run.command({ command: "found", name: "Neon Bay", budget: 1500000, area });
  approve(run, directive(area, "residential", 72, { starter_jobs: 48 }));
  advance(run, 18);
  return { run, census, area };
}

test("M5: overcrowding, staffed school expansion, real attendance, clinical visits and observed skill", () => {
  const { run, census, area } = setup();
  const before = run.command({ command: "query", area });
  assert(before.students >= 30);
  assert.equal(before.school_capacity, 0);
  approve(run, directive(area, "service", 8, { service: "school", levels: 1 }));
  advance(run, 5);
  const small = run.command({ command: "query", area });
  assert.equal(small.school_capacity, 8);
  assert(small.students > small.school_capacity);
  assert(small.school_visits > 0);
  const city = run.command({ command: "state" });
  assert(city.services.school_bookings <= 8);
  approve(
    run,
    directive(area, "service", 48, { service: "school", levels: 1 }),
  );
  const withoutClinic = residents(
    { ...census, count: run.inspect(view, false).count },
    run.snapshot(),
  );
  approve(
    run,
    directive(area, "service", 32, { service: "clinic", levels: 1 }),
  );
  let report = advance(run, 9);
  advance(withoutClinic, 9);
  const after = run.command({ command: "query", area });
  const withoutTreatment = withoutClinic.command({ command: "query", area });
  assert(after.school_capacity > small.school_capacity);
  assert(after.school_visits > small.school_visits);
  assert(after.student_skill_tenths > small.student_skill_tenths);
  // Compare the two cities at the same time and with the same initial exposure.
  // Health can otherwise be affected by ordinary daily turnover and pollution.
  assert(after.average_health > withoutTreatment.average_health);
  assert(after.clinic_visits > 0);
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

test("M5: park access, lower exposure and service coverage alter actual resident quality of life", () => {
  const { run, area } = setup();
  const before = run.command({ command: "query", area });
  const original = run.command({ command: "state" });
  approve(run, directive(area, "service", 100, { service: "park", levels: 1 }));
  advance(run, 5);
  const after = run.command({ command: "query", area });
  const city = run.command({ command: "state" });
  assert(
    Object.values(city.services.facilities).some((f) => f.kind === "park"),
  );
  assert(
    city.services.fields.some(
      (f, id) => f.amenity > original.services.fields[id].amenity,
    ),
  );
  assert(
    after.satisfaction > before.satisfaction,
    `${before.satisfaction} → ${after.satisfaction}`,
  );
  assert(after.land_value > before.land_value);
});

test("M5: staffed safety dispatch uses actual road travel and records response outcomes", () => {
  const { run, area } = setup(19);
  const start = run.command({ command: "state" });
  const vacant = areaLots(area, 12).filter((id) => start.sites[id].kind < 0);
  const fire = vacant[0],
    police = vacant.at(-1);
  approve(
    run,
    directive(area, "service", 8, { service: "fire", levels: 1, zone: [fire] }),
  );
  approve(
    run,
    directive(area, "service", 8, {
      service: "police",
      levels: 1,
      zone: [police],
    }),
  );
  approve(run, directive(area, "industry", 24, { levels: 1 }));
  advance(run, 28);
  const city = run.command({ command: "state" });
  assert(
    Object.values(city.services.facilities).some(
      (f) => f.kind === "fire" && f.staff > 0,
    ),
  );
  assert(city.services.incidents.some((i) => i.status === "resolved"));
  assert(
    city.services.incidents.some(
      (i) => i.status === "resolved" && i.response_ticks > 0,
    ),
  );
  assert(city.services.safety_resolved > 0);
  const resolved = city.services.incidents.find((i) => i.status === "resolved");
  assert.equal(city.world_events.events.find(e => e.id === `incident-${resolved.id}`).phase, "resolved");
});
