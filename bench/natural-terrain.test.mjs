import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../src/engine.ts";

test("Terra cover is deterministic and responds to water, climate and rock", () => {
  const core = createEngine();
  for (const seed of [0, 1842, 19828, 0xffffffff]) {
    let dry = 0,
      wet = 0,
      stone = 0,
      rubble = 0;
    for (let x = -48; x < 48; x++) {
      for (let z = -48; z < 48; z++) {
        const sample = (zone) => core.natural_sample(seed, x, z, zone);
        const value = sample(0);
        assert.equal(value, sample(0));
        assert.equal(sample(4), 0);
        if ([2, 4].includes(value & 7)) rubble++;
        if ((value & 7) === 1) dry++;
        if ((sample(1) & 7) === 1) wet++;
        if ((sample(2) & 7) === 2) stone++;
      }
    }
    assert(
      dry > 0 && wet > dry * 2 && stone > 350 && stone < 580 && rubble < 270,
    );
  }
});
