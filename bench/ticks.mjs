import { residents as wasm } from "./reference-rust/src/residents.ts";
import { residents as js } from "./reference-ts/src/residents.ts";
import { make } from "../src/world.ts";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const size = 128,
  seed = 1842,
  count = 100000;
const kinds = Int8Array.from(
  { length: size * size },
  (_, i) => make(i, size, { seed, limit: 5, density: 86 }).kind,
);
const ts = js({ seed, size, count, kinds }),
  rust = wasm({ seed, size, count, kinds });
const samples = { typescript: [], rust: [] };
for (let i = 0; i < 1080; i++) {
  const run = (k, fn) => {
    const t = performance.now();
    const report = fn();
    if (i >= 360) samples[k].push(performance.now() - t);
    return report;
  };
  if (i % 2) assert.deepEqual(run("typescript", ts), run("rust", rust));
  else assert.deepEqual(run("rust", rust), run("typescript", ts));
}
const result = { node: process.version, count };
for (const [key, arr] of Object.entries(samples)) {
  arr.sort((a, b) => a - b);
  result[key] = {
    ticks: arr.length,
    medianMs: arr[359],
    avgMs: arr.reduce((a, b) => a + b, 0) / arr.length,
    p95Ms: arr[683],
  };
}
console.log(result);
await writeFile("bench/ticks.json", JSON.stringify(result, null, 2));
