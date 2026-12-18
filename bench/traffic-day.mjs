import { make, districtLot, placeDistricts } from "../src/world.ts";
import { writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const stress = process.argv.includes("--stress");
const { residents } = await import(
  stress ? "../target/stress/residents.ts" : "../src/residents.ts"
);
const size = 128,
  count = 100000,
  seed = 1842;
const edited = process.argv.includes("--lanes");
const settings = { seed, density: 86, limit: 5 };
const lots = Array.from({ length: size * size }, (_, i) =>
  districtLot(i, size, settings),
);
placeDistricts(lots, size, settings);
const roads = Array(8064).fill(0);
roads[4001] = 1;
roads[4003] = 3;
roads[4128] = 2;
const kinds = edited
  ? Int8Array.from(lots, (l) => l.kind)
  : Int8Array.from(
      { length: size * size },
      (_, i) => make(i, size, { seed, density: 86, limit: 5 }).kind,
    );
const run = residents({ size, count, seed, kinds, roads: edited ? roads : [] });
const samples = [],
  durations = [];
let dayTicks,
  peakMoving = 0,
  peakWaiting = 0;
do {
  const t = performance.now();
  const {
    loads,
    cars,
    trains: _trains,
    people: _people,
    heights: _heights,
    grades: _grades,
    crossings: _crossings,
    ...s
  } = run(undefined, edited);
  durations.push(performance.now() - t);
  if (edited) {
    assert.equal(s.lanes, 17226);
    assert.equal(loads.length, 16128);
    assert.equal(loads[8006] + loads[8007], 0);
    s.exampleLoads = [loads[8002], loads[8003], loads[8256], loads[8257]];
  }
  dayTicks = s.dayTicks;
  assert.equal(s.home + s.work + s.moving, count);
  assert.equal(s.unreachable, 0);
  assert.ok(s.stopped + s.waiting <= s.moving);
  assert.ok(s.searches - s.reroutes >= s.completed + s.moving - s.railActive);
  assert.equal(s.boarded - s.alighted, s.onboard);
  assert.equal(cars.length, 5 * s.visible);
  assert.ok(cars.every(Number.isFinite));
  peakMoving = Math.max(peakMoving, s.moving);
  peakWaiting = Math.max(peakWaiting, s.waiting);
  if (s.tick % 300 === 0 || s.tick === dayTicks) {
    samples.push(s);
    console.log(
      s.tick,
      s.searches,
      s.completed,
      s.moving,
      s.waiting,
      s.stopped,
      s.reroutes,
    );
  }
} while (durations.length < dayTicks);
durations.sort((a, b) => a - b);
const result = {
  size,
  count,
  seed,
  peakMoving,
  peakWaiting,
  avg: durations.reduce((a, b) => a + b, 0) / dayTicks,
  p95: durations[Math.ceil(dayTicks * 0.95) - 1],
  max: durations.at(-1),
  samples,
};
console.log(result.avg, result.p95, result.max);
await writeFile(
  edited
    ? "bench/lanes-day.json"
    : stress
      ? "bench/random-jobs-stress.json"
      : "bench/traffic-day.json",
  JSON.stringify(result, null, 2),
);
