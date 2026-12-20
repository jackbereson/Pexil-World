import { residents } from "../src/residents.ts";
import { districtLot, placeDistricts } from "../src/world.ts";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const size = 128,
  seed = 1842,
  count = 100000;
const settings = { seed, density: 86, limit: 5 };
const lots = Array.from({ length: size * size }, (_, id) =>
  districtLot(id, size, settings),
);
placeDistricts(lots, size, settings);
const census = {
  size,
  seed,
  count,
  kinds: Int8Array.from(lots, (l) => l.kind),
};
const run = residents(census);
run.command({
  command: "initialize",
  id: "stress-capital",
  founded: true,
  levels: lots.map((l) => l.levels),
  locks: lots.map((l) => l.locked),
  view_only: true,
});
const view = [44, 44, 1200, 800];
function sample(label) {
  const times = [];
  let last;
  for (let i = 0; i < 600; i++) {
    const start = performance.now();
    last = run(view, false);
    times.push(performance.now() - start);
    assert.equal(last.count, count);
  }
  times.sort((a, b) => a - b);
  return {
    label,
    ticks: times.length,
    p95Ms: times[Math.ceil(times.length * 0.95) - 1],
    maxMs: times.at(-1),
    residents: last.count,
    tick: last.tick,
  };
}
const single = sample("managed single city");
const campaign = run.command({ command: "campaign_state" });
run.command({
  command: "campaign_found",
  location: "prism-coast",
  name: "Prism Coast",
  budget: 150000,
});
const multi = sample("managed city and offscreen settlement");
const state = run.command({ command: "campaign_state" });
assert(state.cities.every((c) => c.tick === state.tick));
assert.equal(state.funds, campaign.initial_funds);
const result = {
  size,
  count,
  scenarios: [single, multi],
  cities: state.cities.map((c) => ({
    id: c.id,
    tick: c.tick,
    residents: c.residents,
    projects: c.projects,
    complete: c.complete,
  })),
};
await fs.writeFile(
  "bench/m8-campaign-100k.json",
  JSON.stringify(result, null, 2) + "\n",
);
console.log(result);
