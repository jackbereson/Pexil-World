import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import { areaLots, contains, districts, rectangle } from "../src/planning.ts";

test("persistent geographic areas partition the same grid at 12 and 32", () => {
  for (const size of [12, 32]) {
    const areas = districts(size);
    const lots = areas.flatMap((area) => areaLots(area, size));
    assert.equal(lots.length, size * size);
    assert.equal(new Set(lots).size, size * size);
    const polygon = rectangle(-50, -100, 150, 100);
    assert(contains(polygon, 25, 25));
    assert(!contains(polygon, 250, 25));
    assert.deepEqual(
      areaLots({ id: "a", name: "Area", polygon }, size),
      areaLots(
        JSON.parse(JSON.stringify({ id: "a", name: "Area", polygon })),
        size,
      ),
    );
  }
});

test("close a busy street, reverse and undo live, resume the complete simulation", () => {
  const size = 12;
  const count = 2400;
  const kinds = new Int8Array(size * size).fill(-1);
  kinds[0] = 0;
  kinds[143] = 3;
  const census = { size, count, seed: 1842, kinds };
  const run = residents(census);
  const view = [44, 44, 1000, 1000];
  let before,
    index = -1;
  for (let i = 0; i < 1500; i++) {
    before = run(view, true);
    index = before.loads.findIndex((load, lane) => load > 0 && lane % 2 === 1);
    if (index >= 0 && before.onboard > 0) break;
  }
  assert(index >= 0 && before.onboard > 0);
  const roads = Array(size * (size / 2 - 1)).fill(0);
  roads[Math.floor(index / 2)] = 3;
  run.applyRoads(roads);
  const pending = run.inspect(view, true);
  assert(pending.draining);
  assert.equal(pending.tick, before.tick);
  assert.equal(pending.net, before.net);
  assert.equal(pending.onboard, before.onboard);
  assert.deepEqual(pending.cars, before.cars);
  const restored = residents(census, run.snapshot());
  assert.deepEqual(restored.inspect(view, true), pending);
  assert.deepEqual(restored.lotCounts(), run.lotCounts());
  for (let i = 0; i < 3600; i++) {
    if (i === 2 || i === 1200) {
      roads[Math.floor(index / 2)] = i === 2 ? 1 : 0;
      run.applyRoads(roads);
      restored.applyRoads(roads);
    }
    const a = run(view, true),
      b = restored(view, true);
    assert.deepEqual(a, b);
    assert.equal(a.home + a.work + a.moving, count);
    assert.equal(a.boarded - a.alighted, a.onboard);
    assert.equal(a.net - before.net, a.work * 4 - a.home - a.moving);
    before = a;
  }
  assert(!before.draining);
  assert(before.completed > 0 && before.railCompleted > 0);
  assert.throws(() => run.applyRoads(roads.map(() => 3)));
  assert.equal(run.inspect(view, false).tick, before.tick);
});

test("edit an occupied lot without resetting residents, time or active trips", () => {
  const size = 12,
    count = 800;
  const kinds = new Int8Array(144).fill(-1);
  kinds[0] = 0;
  kinds[12] = 0;
  kinds[143] = 3;
  const run = residents({ size, count, kinds, seed: 1842 });
  const view = [44, 44, 1000, 1000];
  let previous;
  for (let i = 0; i < 800; i++) previous = run(view, true);
  const before = run.lotCounts();
  assert(before[0] > 0);
  kinds[0] = -1;
  run.applyLots(kinds);
  assert.equal(run.lotCounts()[0], 0);
  assert.equal(run.lotCounts()[24], count);
  const edited = run.inspect(view, true);
  assert.equal(edited.tick, previous.tick);
  assert.equal(edited.net, previous.net);
  assert.deepEqual(edited.cars, previous.cars);
  assert.equal(edited.onboard, previous.onboard);
  for (let i = 0; i < 3600; i++) {
    const next = run(view, true);
    assert.equal(next.home + next.work + next.moving, count);
    assert.equal(
      next.net - previous.net,
      4 * next.work - next.home - next.moving,
    );
    previous = next;
  }
});
