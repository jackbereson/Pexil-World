import assert from "node:assert/strict";
import { test } from "node:test";
import { residents } from "../src/residents.ts";
import fs from "node:fs";
const area = (id, x, z, w, d) => ({
  id,
  name: id,
  polygon: [
    [x, z],
    [x + w, z],
    [x + w, z + d],
    [x, z + d],
  ],
});
const settings = {
  style: "diagonal_boulevards",
  seed: 1842,
  block_size: 2,
  rotation: 0,
  variants: 3,
};
function setup() {
  const size = 32,
    census = {
      size,
      count: 0,
      seed: 1842,
      kinds: new Int8Array(size * size).fill(-1),
    },
    run = residents(census);
  const district = area("Diagonal district", -350, -350, 700, 700);
  run.command({
    command: "initialize",
    id: "geometry",
    founded: false,
    levels: Array(size * size).fill(1),
    locks: Array(size * size).fill(false),
  });
  run.command({
    command: "found",
    name: "Geometry",
    budget: 2_000_000,
    area: district,
  });
  return { size, census, run, district };
}
function request(district, changes = {}) {
  return {
    area: district,
    family: "residential",
    target: 48,
    starter_jobs: 32,
    levels: 2,
    budget: 750000,
    priority: 3,
    reserve_service: false,
    zone: [],
    roads: [],
    road_mode: 0,
    ...changes,
  };
}
function select(run, directive, style = settings) {
  const candidates = run.command({
    command: "generate_layout",
    directive,
    settings: style,
  });
  const candidate = candidates.find((c) => c.proposal.blockers.length === 0);
  assert(candidate, JSON.stringify(candidates.map((c) => c.proposal.blockers)));
  return candidate;
}
test("U2: arbitrary junctions, access, utility flow and building projects commission and replay", () => {
  const { run, census, district } = setup(),
    directive = request(district);
  const old = run.snapshot();
  const candidate = select(run, directive);
  assert(candidate.geometry.nodes.length > 0);
  assert(
    candidate.geometry.streets.some(
      (s) =>
        s.points[0][0] !== s.points[2][0] && s.points[0][1] !== s.points[2][1],
    ),
  );
  assert(candidate.geometry.parcels.length > 5);
  assert.deepEqual(run.snapshot(), old);
  const approved = run.command({
    command: "approve_layout",
    directive,
    settings,
    candidate,
  });
  assert.equal(
    approved.urban.streets.length,
    candidate.geometry.streets.length,
  );
  const view = [44, 44, 500, 500];
  let report;
  for (let day = 0; day < 45; day++) report = run.advance(view, false, 3600);
  const city = run.command({ command: "state" });
  assert(city.urban.streets.every((s) => s.commissioned));
  assert(
    city.plans[0].projects.every((p) => p.status === "complete"),
    JSON.stringify(
      city.plans[0].projects.map((p) => [
        p.work,
        p.status,
        p.reason,
        p.material_delivered,
      ]),
    ),
  );
  assert(report.count > 0);
  assert(city.utilities.power.delivered > 0);
  const restored = residents(
    { ...census, count: report.count },
    run.snapshot(),
  );
  assert.deepEqual(restored.command({ command: "state" }), city);
  assert.deepEqual(
    restored.advance(view, false, 600),
    run.advance(view, false, 600),
  );
});
test("U2: supported v16–19 single-city binary schemas restore the existing manager fixture", () => {
  const fixture = JSON.parse(
    fs.readFileSync("bench/fixtures/urban-v19-management.json", "utf8"),
  );
  const original = fs.readFileSync("bench/fixtures/urban-v19-management.bin");
  assert.equal(original.readUInt32LE(0), 19);
  assert.equal(original.at(-1), 0);
  for (const version of [16, 17, 18, 19]) {
    // All three regional schemas encode None identically for a single city.
    // v16 has no trailing campaign option. The captured v19 population
    // payload is used unchanged for the older schema fixtures.
    const bytes = Buffer.from(
      version === 16 ? original.subarray(0, -1) : original,
    );
    bytes.writeUInt32LE(version, 0);
    const restored = residents(
      {
        size: fixture.size,
        count: fixture.count,
        seed: fixture.seed,
        kinds: Int8Array.from(fixture.management.sites.map((s) => s.kind)),
      },
      new Uint8Array(bytes),
    );
    const { urban, maintenance_radius, world_events, specializations, ...legacy } = restored.command({ command: "state" });
    const { specializations: previousSpecializations, ...expected } = fixture.management;
    const emptySpecializations = { deliveries: [], facilities: {}, transit_losses: 0 };
    assert.deepEqual(specializations ?? emptySpecializations, emptySpecializations);
    assert.deepEqual(previousSpecializations ?? emptySpecializations, emptySpecializations);
    assert.equal(urban.streets.length, 0);
    assert.equal(maintenance_radius, 6);
    assert.deepEqual(world_events.events, []);
    const grant = 1_000_000_000_000;
    assert.deepEqual(legacy, {
      ...expected,
      treasury: expected.treasury + grant,
      economy: { ...expected.economy, initial_total: expected.economy.initial_total + grant },
      strategy: { ...expected.strategy, forecast_30_days: expected.strategy.forecast_30_days + grant },
    }, `schema ${version}`);
  }
});

const straightStyles = [
  "bagua",
  "hexagonal_honeycomb",
  "rotated_diamond_grid",
  "triangular_mesh",
  "herringbone",
  "octagon_square_lattice",
  "star_citadel",
  "rotational_pinwheel",
  "trident_avenues",
  "fishbone",
];
const curvedStyles = [
  "ring_radial",
  "garden_city",
  "radial_fan",
  "spiral_boulevard",
  "twin_rings",
  "crescent",
  "braided_corridors",
];
function assertBlueprint(candidate) {
  const { streets, parcels, reserved } = candidate.geometry;
  const junctions = new Map(),
    edges = new Set();
  for (const street of streets) {
    const [a, b] = street.endpoints;
    assert.notEqual(a, b);
    for (const [node, point] of [
      [a, street.points[0]],
      [b, street.points[2]],
    ]) {
      if (junctions.has(node)) assert.deepEqual(junctions.get(node), point);
      else junctions.set(node, point);
    }
    const key = [a, b].sort((a, b) => a - b).join(":");
    assert(!edges.has(key), `duplicate street ${key}`);
    edges.add(key);
  }
  for (const parcel of parcels) {
    assert(junctions.has(parcel.entrance));
    assert(
      streets.some(
        (s) =>
          s.id === parcel.frontage && s.endpoints.includes(parcel.entrance),
      ),
    );
    assert(!reserved.includes(parcel.site));
  }
  const connected = new Set([streets[0].endpoints[0]]);
  let added = true;
  while (added) {
    added = false;
    for (const [a, b] of streets.map((s) => s.endpoints)) {
      if (connected.has(a) !== connected.has(b)) {
        connected.add(a);
        connected.add(b);
        added = true;
      }
    }
  }
  assert.equal(connected.size, junctions.size);
}
for (const [milestone, styles] of [
  ["U3", straightStyles],
  ["U4", curvedStyles],
]) {
  for (const style of styles) {
    test(`${milestone}: ${style} builds its own real geometric district`, () => {
      const { run } = setup();
      const directive = request(area(style, -400, -400, 800, 800), {
        target: 24,
        starter_jobs: 16,
      });
      const options = { ...settings, style, seed: 1 };
      const first = select(run, directive, options);
      assertBlueprint(first);
      assert.deepEqual(select(run, directive, options), first);
      run.command({
        command: "approve_layout",
        directive,
        settings: options,
        candidate: first,
      });
      const view = [44, 44, 700, 700];
      let report;
      for (let day = 0; day < 65; day++)
        report = run.advance(view, false, 3600);
      const state = run.command({ command: "state" });
      assert(state.urban.streets.every((s) => s.commissioned));
      assert(
        state.plans[0].projects.every((p) => p.status === "complete"),
        JSON.stringify(
          state.plans[0].projects.map((p) => [p.work, p.status, p.reason]),
        ),
      );
      assert(report.count > 0);
      assert(state.utilities.power.delivered > 0);
      assert(state.sites.some((s) => s.kind === 1));
    });
  }
}

const terrainFixtures = [
  ["waterfront", "river", [-650, -500, 550, 500]],
  ["organic", "river", [-650, -500, 550, 500]],
  ["canal_city", "canals", [-350, -350, 500, 500]],
  ["archipelago", "archipelago", [-350, -350, 500, 500]],
  ["hillside_terraces", "hillside", [-400, -400, 400, 400]],
  ["canyon", "canyon", [-350, -350, 500, 500]],
  ["crater_habitat", "crater", [-400, -400, 500, 500]],
  ["spaceport_industrial_spine", null, [-400, -400, 400, 400]],
];
for (const [style, kind, [x, z, X, Z]] of terrainFixtures) {
  test(`U5: ${style} surveys, approves and commissions a terrain-adapted district`, () => {
    const size = 32,
      census = {
        size,
        count: 0,
        seed: 1842,
        kinds: new Int8Array(size * size).fill(-1),
      },
      run = residents(census);
    const district = area(style, x, z, X - x, Z - z);
    run.command({
      command: "initialize",
      id: style,
      founded: false,
      levels: Array(size * size).fill(1),
      locks: Array(size * size).fill(false),
    });
    if (kind) run.command({ command: "survey_terrain", seed: 1842, kind });
    run.command({
      command: "found",
      name: style,
      budget: 2_000_000,
      area: district,
    });
    const baseline = run.command({ command: "state" });
    const directive = request(district, {
      target: 24,
      starter_jobs: 16,
      budget: 1_500_000,
    });
    const options = { ...settings, style };
    const candidate = select(run, directive, options);
    assertBlueprint(candidate);
    if (
      ["waterfront", "organic", "canal_city", "archipelago", "canyon"].includes(
        style,
      )
    )
      assert(candidate.geometry.streets.some((s) => s.clearance >= 12));
    for (const parcel of candidate.geometry.parcels)
      if (kind)
        assert(
          !baseline.terrain.cells[parcel.site].protected &&
            !baseline.terrain.cells[parcel.site].water,
        );
    run.command({
      command: "approve_layout",
      directive,
      settings: options,
      candidate,
    });
    let report;
    for (let day = 0; day < 100; day++) {
      report = run.advance([44, 44, 750, 750], false, 3600);
      if (
        day % 5 === 0 &&
        run
          .command({ command: "state" })
          .plans[0].projects.every((p) => p.status === "complete")
      )
        break;
    }
    const result = run.command({ command: "state" });
    assert(
      result.urban.streets.every((s) => s.commissioned),
      JSON.stringify(
        result.plans[0].projects.map((p) => [p.work, p.status, p.reason]),
      ),
    );
    assert(
      result.plans[0].projects.every((p) => p.status === "complete"),
      JSON.stringify(
        result.plans[0].projects.map((p) => [p.work, p.status, p.reason]),
      ),
    );
    assert(report.count > 0);
    const restored = residents(
      { ...census, count: report.count },
      run.snapshot(),
    );
    assert.deepEqual(restored.command({ command: "state" }), result);
    if (style === "waterfront") {
      const recoveryArea = area("Flood recovery", -730, -730, 1500, 1500);
      let floodRun, flooded;
      const bytes = run.snapshot();
      for (let id = 0; id < result.terrain.cells.length; id++) {
        if (!result.terrain.cells[id].floodplain) continue;
        const x = ((id % size) - size / 2 + 1.5) * 50;
        const z = (Math.floor(id / size) - size / 2 + 1.5) * 50;
        const trial = residents({ ...census, count: report.count }, bytes);
        const state = trial.command({
          command: "flood",
          area: area("Local flood", x - 20, z - 20, 40, 40),
        });
        if (state.urban.closed.length > 0 && state.urban.closed.length <= 2) {
          floodRun = trial;
          flooded = state;
          break;
        }
      }
      assert(flooded && floodRun);
      assert(
        flooded.urban.closed.every((id) =>
          result.urban.streets.some((s) => s.id === id && s.clearance === 0),
        ),
      );
      const recovery = floodRun.command({
        command: "assess",
        directive: request(recoveryArea, {
          family: "recovery",
          target: 100,
          starter_jobs: 0,
          budget: 1_000_000,
        }),
      });
      assert.deepEqual(recovery.blockers, []);
      assert(
        flooded.urban.closed.every((id) =>
          recovery.projects.some((p) => p.roads.includes(id)),
        ),
      );
      floodRun.command({ command: "approve", proposal: recovery });
      for (let day = 0; day < 80; day++) {
        floodRun.advance([44, 44, 750, 750], false, 3600);
        if (
          day % 5 === 0 &&
          floodRun.command({ command: "state" }).urban.closed.length === 0
        )
          break;
      }
      const repaired = floodRun.command({ command: "state" });
      assert.deepEqual(
        repaired.urban.closed,
        [],
        JSON.stringify(
          repaired.plans
            .at(-1)
            .projects.map((p) => [
              p.work,
              p.status,
              p.reason,
              p.material_delivered,
              p.cost,
            ]),
        ),
      );
      assert.deepEqual(repaired.urban.streets, result.urban.streets);
    }
  });
}
