import { residents } from "../src/residents.ts";
import { districtLot, placeDistricts } from "../src/world.ts";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const size = 128,
  count = 100000,
  seed = 1842;
const settings = { seed, density: 86, limit: 5 };
const lots = Array.from({ length: size * size }, (_, id) =>
  districtLot(id, size, settings),
);
placeDistricts(lots, size, settings);
const census = {
  size,
  count,
  seed,
  kinds: Int8Array.from(lots, (l) => l.kind),
};
let run = residents(census);
const view = [44, 44, 1200, 800];
const roads = Array(size * (size / 2 - 1)).fill(0);
const times = [];
let previous,
  segment = -1;
const commands = [];
for (let tick = 1; tick <= 3600; tick++) {
  if ([600, 1200, 1800].includes(tick)) {
    if (segment < 0)
      segment = Math.floor(previous.loads.findIndex((value) => value > 0) / 2);
    assert(segment >= 0);
    roads[segment] = tick === 600 ? 3 : tick === 1200 ? 1 : 0;
    run.applyRoads(roads);
    assert.equal(run.inspect(view, true).tick, tick - 1);
    commands.push({
      tick,
      segment,
      mode: roads[segment],
      draining: run.inspect(view, true).draining,
    });
  }
  if (tick === 1201) {
    const snapshot = run.snapshot();
    const restored = residents(census, snapshot);
    assert.deepEqual(restored.inspect(view, true), run.inspect(view, true));
    run = restored;
  }
  const start = performance.now();
  const report = run(view, true);
  times.push(performance.now() - start);
  assert.equal(report.tick, tick);
  assert.equal(report.count, count);
  assert.equal(report.home + report.work + report.moving, count);
  assert.equal(report.boarded - report.alighted, report.onboard);
  assert.equal(
    report.net - (previous?.net ?? 0),
    4 * report.work - report.home - report.moving,
  );
  previous = report;
}
times.sort((a, b) => a - b);
const result = {
  size,
  count,
  commands,
  p95Ms: times[Math.ceil(times.length * 0.95) - 1],
  maxMs: times.at(-1),
  tick: previous.tick,
  completed: previous.completed,
  railCompleted: previous.railCompleted,
  draining: previous.draining,
};
assert(!result.draining);
await fs.writeFile(
  process.argv[2] ?? "bench/m0-live-100k.json",
  JSON.stringify(result, null, 2) + "\n",
);
console.log(result);
