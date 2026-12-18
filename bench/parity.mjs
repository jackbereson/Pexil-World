import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { writeFile } from "node:fs/promises";
import * as world from "../src/world.ts";
import { plot } from "../city.ts";
// The archived Vite project omitted extensions in its relative imports.
const hooks = registerHooks({
  resolve(spec, ctx, next) {
    if (
      ctx.parentURL?.includes("/bench/reference-ts/") &&
      spec.startsWith(".") &&
      !spec.endsWith(".ts")
    )
      spec += ".ts";
    return next(spec, ctx);
  },
});
const old = await import("./reference-ts/src/world.ts");
const reference = await import("./reference-ts/city.ts");
hooks.deregister();
let lots = 0,
  meshes = 0;
for (const seed of [0, 999999999, 1842]) {
  for (const size of world.sizes) {
    for (let i = 0; i < size * size; i++) {
      const settings = { seed, limit: seed === 1842 ? 5 : 7, density: 86 };
      const lot = world.make(i, size, settings);
      assert.deepEqual(lot, old.make(i, size, settings));
      assert.equal(world.seedFor(i, seed), old.seedFor(i, seed));
      lots++;
    }
  }
}
for (const seed of [1842, 12345, 4294967295])
  for (let kind = -1; kind <= 10; kind++)
    for (const levels of [1, 3, 7])
      for (const step of [1, 2])
        for (const [x, y] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
          [-14, 7],
          [9, -13],
        ]) {
          const lot = {
            kind,
            levels,
            variant: levels === 3 ? 12 : 0,
            locked: false,
          };
          const a = reference.plot(lot, seed, x, y, step),
            b = plot(lot, seed, x, y, step);
          for (const key of Object.keys(a)) {
            assert.equal(a[key].constructor, b[key].constructor);
            if (
              !Buffer.from(a[key].buffer).equals(Buffer.from(b[key].buffer))
            ) {
              const at = a[key].findIndex((v, i) => v !== b[key][i]);
              throw Error(
                JSON.stringify({
                  seed,
                  kind,
                  levels,
                  x,
                  y,
                  step,
                  key,
                  at,
                  old: a[key][at],
                  actual: b[key][at],
                  lengths: [a[key].length, b[key].length],
                }),
              );
            }
          }
          meshes++;
        }
const result = { lots, meshes };
await writeFile("bench/traffic-parity.json", JSON.stringify(result, null, 2));
console.log(result);
