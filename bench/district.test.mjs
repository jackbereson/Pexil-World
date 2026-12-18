import { test } from "node:test";
import assert from "node:assert/strict";
import {
  coords,
  sizes,
  districtLot,
  placeDistricts,
  footprint,
  intact,
} from "../src/world.ts";
import { verticalGreen } from "../src/streets.ts";

test("four completed simulation steps per signal phase, offset by junction", () => {
  for (let tick = 1; tick <= 32; tick++) {
    assert.equal(verticalGreen(tick, 0), (tick - 1) % 8 >= 4);
    assert.notEqual(verticalGreen(tick, 0), verticalGreen(tick, 1));
  }
});

test("skyline scales with city size while preserving the canal, plaza and interchange", () => {
  let previous = 0;
  for (const size of sizes) {
    const kinds = [];
    const settings = { seed: 1842, density: 86, limit: 5 };
    const lots = Array.from({ length: size ** 2 }, (_, i) =>
      districtLot(i, size, settings),
    );
    placeDistricts(lots, size, settings);
    assert.ok(intact(lots, size));
    for (let id = 0; id < size ** 2; id++) {
      const { kind } = lots[id];
      if (kind >= 26) {
        const ids = footprint(id, size, kind);
        assert.ok(ids.includes(id));
        assert.equal(ids.length, kind === 26 || kind === 29 ? 4 : 2);
        for (const j of ids) assert.deepEqual(footprint(j, size, kind), ids);
      }
      assert.equal(kind === 11, coords(id, size)[1] === -2);
      const [x, z] = coords(id, size);
      if (x >= -2 && x <= 0 && (z === 4 || z === 5))
        assert.ok([6, 9].includes(kind));
      kinds.push(kind);
    }
    assert.equal(kinds.filter((k) => k === 12).length, 2);
    for (const kind of [14, 15, 16])
      assert.equal(kinds.filter((k) => k === kind).length, 1);
    for (const kind of [13, 17, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29])
      assert.ok(kinds.includes(kind));
    const towers = kinds.filter((k) => k >= 13 && k !== 18).length;
    if (size === 12) assert.equal(towers, 40);
    assert.ok(towers > previous);
    previous = towers;
  }
});

test("locked plots veto the whole footprint and incomplete groups fail validation", () => {
  const settings = { seed: 1842, density: 86, limit: 5 };
  const lots = Array.from({ length: 144 }, (_, i) =>
    districtLot(i, 12, settings),
  );
  lots[48].locked = true;
  placeDistricts(lots, 12, settings);
  assert.ok(!lots.some((l) => l.kind === 26));
  assert.ok(intact(lots, 12));
  lots.find((l) => l.kind === 29).kind = 0;
  assert.ok(!intact(lots, 12));
});
