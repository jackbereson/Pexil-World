import { test } from "node:test";
import assert from "node:assert/strict";
import { constructionMotion } from "../src/construction-motion.ts";

const crews = [
  { project: 101, site: 64 },
  { project: 102, site: 65 },
  { project: 103, site: 76 },
  { project: 104, site: 77 },
];
const sample = (tick, crew, road = false) =>
  constructionMotion(tick, crew.project, crew.site, road);

test("construction animation is repeatable from simulation time and actor identity", () => {
  for (const crew of crews) {
    const pose = sample(4320, crew);
    assert.deepEqual(sample(4320, crew), pose);
    assert.notDeepEqual(sample(4320, crew, true), pose);
    assert.notDeepEqual(sample(4320, { ...crew, site: crew.site + 50 }), pose);
  }
  const sameTime = crews.map((crew) => sample(4320, crew));
  assert.equal(new Set(sameTime.map((p) => p.crane.angle)).size, 4);
  assert(sameTime.some((p) => p.workers[0].distance !== p.workers[1].distance));
});

test("simultaneous crews independently move, wait, hoist and unload with smooth cycles", () => {
  const observed = {
    crane: false,
    truck: false,
    worker: false,
    excavator: false,
    roller: false,
  };
  let carrying = false,
    emptyHook = false,
    dumping = false,
    emptyTruck = false,
    walking = false,
    stopped = false;
  for (let tick = 0; tick < 15000; tick += 20) {
    const before = crews.map((crew) => sample(tick, crew));
    const after = crews.map((crew) => sample(tick + 1, crew));
    const varies = (key) => {
      const changed = before.map(
        (p, i) => Math.abs(key(p) - key(after[i])) > 1e-7,
      );
      return changed.includes(true) && changed.includes(false);
    };
    observed.crane ||= varies((p) => p.crane.angle);
    observed.truck ||= varies((p) => p.truck.travel);
    observed.worker ||= varies((p) => p.workers[0].distance);
    observed.excavator ||= varies((p) => p.excavator.lift);
    observed.roller ||= varies((p) => p.roller);
    for (let i = 0; i < crews.length; i++) {
      const a = before[i],
        b = after[i];
      carrying ||= a.crane.carrying;
      emptyHook ||= !a.crane.carrying;
      dumping ||= a.truck.unload > 0.9;
      emptyTruck ||= a.truck.load < 0.02;
      walking ||= Math.abs(a.workers[0].stride) > 0.1;
      stopped ||= a.workers[0].stride === 0 && a.workers[0].work === 0;
      assert(a.truck.travel >= 0 && a.truck.travel <= 1);
      assert(a.truck.load >= 0 && a.truck.load <= 1);
      assert(Math.abs(a.crane.angle - b.crane.angle) < 0.03);
      assert(Math.abs(a.truck.travel - b.truck.travel) < 0.02);
      assert(Math.abs(a.workers[0].distance - b.workers[0].distance) < 0.05);
    }
  }
  assert(Object.values(observed).every(Boolean), JSON.stringify(observed));
  assert(carrying && emptyHook && dumping && emptyTruck && walking && stopped);
});
