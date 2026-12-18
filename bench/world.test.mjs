import { test } from "node:test";
import assert from "node:assert/strict";
import {
  make,
  coords,
  sizes,
  seedFor,
  types,
  cameraBounds,
} from "../src/world.ts";
const settings = { seed: 1842, density: 86, limit: 5 };
test("every size has unique plot coordinates, stable seeds and valid lots", () => {
  for (const size of sizes) {
    const seen = new Set();
    const bounds = cameraBounds(size);
    for (let i = 0; i < size * size; i++) {
      const xy = coords(i, size);
      seen.add(xy.join(","));
      const lot = make(i, size, settings);
      assert.deepEqual(lot, make(i, size, settings));
      assert.ok(
        lot.kind >= -1 &&
          lot.kind < types.length &&
          lot.levels <= settings.limit,
      );
      assert.notEqual(seedFor(i, settings.seed), seedFor(i, settings.seed + 1));
    }
    assert.equal(seen.size, size * size);
    assert.ok(bounds.min < 44 && bounds.max > 44);
  }
});
test("v1 center and seed remain stable", () => {
  assert.deepEqual(coords(65, 12), [0, 0]);
  assert.equal(make(65, 12, settings).kind, 7);
  assert.equal(make(78, 12, settings).kind, 9);
  assert.deepEqual(cameraBounds(12), { min: -200, max: 280 });
});
