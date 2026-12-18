import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";

test("commuting, wages and congestion are reproducible over two days", () => {
  const kinds = new Int8Array(144).fill(-1);
  kinds[0] = 0;
  kinds[143] = 3;
  const census = { seed: 1842, count: 800, kinds, size: 12 };
  const a = residents(census),
    b = residents(census);
  let lastNet = 0,
    peak = 0;
  for (let i = 1; i <= 7200; i++) {
    const s = a();
    assert.deepEqual(s, b());
    assert.equal(s.tick, i);
    assert.equal(s.home + s.moving + s.work, census.count);
    assert.equal(s.net - lastNet, s.work * 4 - s.home - s.moving);
    assert.ok(s.waiting + s.stopped <= s.moving);
    assert.equal(s.cars.length, s.visible * 5);
    assert.ok(s.visible <= 128);
    const ids = new Set();
    for (let k = 0; k < s.cars.length; k += 5) {
      ids.add(s.cars[k]);
      assert.ok(Math.abs(Math.hypot(s.cars[k + 3], s.cars[k + 4]) - 1) < 1e-5);
    }
    assert.equal(ids.size, s.visible);
    if (i === 7200) assert.ok(s.completed > 0);
    lastNet = s.net;
    peak = Math.max(peak, s.peak);
  }
  // The longest uninterrupted link is the new 21-slot express span.
  assert.ok(peak > 0 && peak <= 21);
});

test("100k residents fit typed buffers and keep the population constant", () => {
  const kinds = new Int8Array(128 ** 2).fill(-1);
  const run = residents({ seed: 0, size: 128, kinds, count: 100000 });
  const sample = run();
  assert.equal(sample.moving, 0);
  assert.equal(sample.home + sample.work, 100000);
  assert.equal(sample.searches, 0);
  assert.equal(sample.nodes, 4371 + 4);
  assert.equal(sample.lanes, 17180 + 16 * 2 + 16);
});

test("a worker walks, queues, rides, alights and reaches the job before earning wages", () => {
  const kinds = new Int8Array(144).fill(-1);
  kinds[7 * 12 + 2] = 0;
  kinds[7 * 12 + 6] = 3;
  const count = 1400;
  const run = residents({ size: 12, seed: 1842, count, kinds });
  const stages = [];
  let tracked = -1,
    previousNet = 0,
    peakLoad = 0;
  for (let i = 0; i < 3600; i++) {
    const s = run([44, 144, 600, 600]);
    assert.equal(s.work + s.home + s.moving, count);
    assert.equal(s.net - previousNet, 4 * s.work - s.home - s.moving);
    previousNet = s.net;
    assert.equal(s.boarded - s.alighted, s.onboard);
    assert.ok(s.railWaiting + s.onboard <= s.railActive);
    assert.ok(s.railCompleted <= s.alighted);
    let load = 0;
    for (let j = 0; j < s.trains.length; j += 5) {
      assert.ok(s.trains[j + 3] <= 36);
      peakLoad = Math.max(peakLoad, s.trains[j + 3]);
      load += s.trains[j + 3];
    }
    assert.equal(load, s.onboard);
    if (s.rider < 0) continue;
    if (tracked === -1) tracked = s.rider;
    if (s.rider === tracked && stages.at(-1) !== s.stage) {
      stages.push(s.stage);
      if (s.stage === 1) assert.equal(s.ry, 28);
      if (s.stage === 3) assert.ok(s.onboard > 0);
      if (s.stage === 6) assert.ok(s.railJobs > 0 && s.work > 0);
    }
  }
  assert.deepEqual(stages, [0, 8, 0, 1, 2, 3, 4, 5, 8, 5, 6]);
  assert.equal(peakLoad, 36);
});

test("both express decks carry commuters at their own heights", () => {
  const kinds = new Int8Array(144).fill(-1);
  const runFor = (a, b) => {
    kinds.fill(-1);
    kinds[a] = 0;
    kinds[b] = 3;
    const run = residents({ size: 12, seed: 1842, count: 400, kinds });
    const heights = new Set();
    for (let i = 0; i < 500; i++) {
      const s = run([44, 44, 600, 600]);
      assert.equal(s.heights.length, s.visible);
      for (const y of s.heights) heights.add(y);
    }
    return heights;
  };
  // Road nodes are shared by two-by-two blocks of plots.
  const east = runFor(8 * 12, 8 * 12 + 8);
  const north = runFor(2 * 12 + 2, 10 * 12 + 2);
  assert.equal(Math.max(...east), 18);
  assert.equal(Math.max(...north), 49);
  assert.ok(east.size > 3 && north.size > 3);
});

test("a worker changes A to C to B and reaches work after two transfers", () => {
  const kinds = new Int8Array(144).fill(-1);
  kinds[7 * 12 + 2] = 0;
  kinds[2 * 12 + 2] = 3;
  const run = residents({ size: 12, seed: 1842, count: 50, kinds });
  const boardings = [];
  let rider = -1,
    stage = -1,
    changes = 0;
  for (let i = 0; i < 3600; i++) {
    const s = run();
    assert.equal(s.boarded - s.alighted, s.onboard);
    assert.equal(s.work + s.home + s.moving, 50);
    if (s.rider < 0) continue;
    if (rider === -1) rider = s.rider;
    assert.equal(s.rider, rider);
    if (stage === s.stage) continue;
    stage = s.stage;
    if (stage === 2) boardings.push(s.line);
    if (stage === 7) changes++;
    if (stage === 6) {
      assert.deepEqual(boardings, [0, 2, 1]);
      assert.equal(changes, 2);
      assert.ok(s.throughJobs > 0 && s.transfers >= 2);
      return;
    }
  }
  assert.fail("worker never reached the job");
});

test("surface lane controls reject disconnected grids and sample only on demand", () => {
  const kinds = new Int8Array(144).fill(0);
  const census = { size: 12, count: 1000, kinds, seed: 1842 };
  assert.throws(() => residents({ ...census, roads: [1] }), /Invalid roads/);
  assert.throws(
    () => residents({ ...census, roads: Array(60).fill(3) }),
    /Disconnected/,
  );
  const roads = Array(60).fill(0);
  roads[7] = 3;
  roads[15] = 4;
  roads[42] = 5;
  const run = residents({ ...census, roads });
  assert.equal(run().loads, undefined);
  let occupied = false;
  for (let i = 0; i < 500; i++) {
    const s = run(undefined, true);
    assert.equal(s.lanes, 260);
    assert.equal(s.loads.length, 120);
    assert.equal(s.loads[14] + s.loads[15] + s.loads[31] + s.loads[84], 0);
    occupied ||= s.loads.some(Boolean);
    assert.equal(s.unreachable, 0);
    assert.equal(s.home + s.work + s.moving, 1000);
  }
  assert.ok(occupied);
});
