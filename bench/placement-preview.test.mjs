import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import { createEngine } from "../src/engine.ts";
import { areaLots, rectangle } from "../src/planning.ts";
import { maintenanceRangePlots, placementRules } from "../src/placement-preview.ts";

test("maintenance preview radius is bounded and clipped at the map edge", () => {
  const size = 32, radius = 6, center = 16 * size + 16;
  const influence = maintenanceRangePlots(center, size, radius);
  assert.equal(influence.length, 85);
  assert(influence.includes(center + 6));
  assert(!influence.includes(center + 7));
  assert(!influence.includes(center + 4 * size + 3));
  assert.equal(maintenanceRangePlots(0, size, radius).length, 28);
});

function cityFixture(size, organic = false) {
  const run = residents({
    size,
    count: 0,
    seed: 1842,
    kinds: new Int8Array(size * size).fill(-1),
  });
  run.command({
    command: "initialize",
    id: "placement-test",
    founded: false,
    levels: Array(size * size).fill(1),
    locks: Array(size * size).fill(false),
  });
  const surveyed = organic
    ? run.command({ command: "survey_terrain", seed: 1842 })
    : null;
  const area = organic
    ? {
        id: "full",
        name: "Full survey",
        polygon: rectangle(
          (1 - size / 2) * 50,
          (1 - size / 2) * 50,
          (1 + size / 2) * 50,
          (1 + size / 2) * 50,
        ),
      }
    : {
        id: "center",
        name: "Central",
        polygon: rectangle(-100, -100, 200, 200),
      };
  const city = run.command({
    command: "found",
    name: "Placement",
    budget: 1200000,
    area,
  });
  const engine = createEngine();
  const pointer = engine.street_layout(size);
  const streets = new Int32Array(
    engine.memory.buffer,
    pointer,
    size * (size / 2 - 1) * 5,
  ).slice();
  return { run, city, area, streets, surveyed };
}

test("plot preview distinguishes eligible, outside, occupied, locked and committed parcels", () => {
  const size = 12;
  const { run, city, area, streets } = cityFixture(size);
  const candidates = areaLots(area, size);
  const rule = placementRules(city, area, size, streets, "residential", 6, 0);
  assert.equal(rule.plotReason(candidates[0]), null);
  assert.equal(rule.plotReason(0), "Outside selected district");
  const plan = run.command({
    command: "assess",
    directive: {
      area,
      family: "residential",
      target: 6,
      levels: 1,
      budget: 150000,
      priority: 3,
      reserve_service: false,
      zone: [candidates[0]],
      roads: [],
      road_mode: 0,
    },
  });
  assert.deepEqual(plan.blockers, []);
  const approved = run.command({ command: "approve", proposal: plan });
  const reserved = plan.projects.find((p) => p.work === "housing").site;
  assert.equal(
    placementRules(
      approved,
      area,
      size,
      streets,
      "residential",
      6,
      0,
    ).plotReason(reserved),
    "Construction already planned",
  );
  approved.sites[candidates[1]].locked = true;
  approved.sites[candidates[2]].kind = 0;
  const next = placementRules(
    approved,
    area,
    size,
    streets,
    "residential",
    6,
    0,
  );
  assert.equal(next.plotReason(candidates[1]), "Reserved or protected land");
  assert.equal(next.plotReason(candidates[2]), "Plot already occupied");
});

test("road and terrain preview respect reserved construction and surveyed water crossings", () => {
  const size = 12;
  const { run, city, area, streets } = cityFixture(size);
  const rule = placementRules(city, area, size, streets, "transport", 1, 0);
  const id = Array.from({ length: streets.length / 5 }, (_, i) => i).find((i) =>
    rule.roadInside(i),
  );
  assert.equal(rule.roadReason(id), null);
  const proposal = run.command({
    command: "assess",
    directive: {
      area,
      family: "transport",
      target: 1,
      levels: 1,
      budget: 150000,
      priority: 3,
      reserve_service: false,
      zone: [],
      roads: [id],
      road_mode: 0,
    },
  });
  assert.deepEqual(proposal.blockers, []);
  const approved = run.command({ command: "approve", proposal });
  assert.equal(
    placementRules(approved, area, size, streets, "transport", 1, 0).roadReason(
      id,
    ),
    "Street already planned",
  );

  const organic = cityFixture(32, true);
  const terrain = organic.surveyed.terrain;
  const wet = terrain.cells.findIndex((c) => c.water);
  const blockedRoad = terrain.roads.findIndex((r) => !r.allowed);
  const bridge = terrain.roads.findIndex((r) => r.bridge);
  assert(wet >= 0 && blockedRoad >= 0 && bridge >= 0);
  assert.equal(
    placementRules(
      organic.city,
      organic.area,
      32,
      organic.streets,
      "residential",
      24,
      0,
    ).plotReason(wet),
    "Water",
  );
  const roads = placementRules(
    organic.city,
    organic.area,
    32,
    organic.streets,
    "transport",
    1,
    0,
  );
  assert.equal(
    roads.roadReason(blockedRoad),
    "Water crossing or protected alignment",
  );
  assert.equal(roads.roadReason(bridge), null);
});
