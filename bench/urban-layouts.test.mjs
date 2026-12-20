import assert from "node:assert/strict";
import { test } from "node:test";
import { residents } from "../src/residents.ts";
import { layoutStyles as allStyles } from "../src/urban-layout.ts";
const layoutStyles = allStyles.slice(0, 9);

const area = (id, x, z, width, depth) => ({
  id,
  name: id,
  polygon: [
    [x, z],
    [x + width, z],
    [x + width, z + depth],
    [x, z + depth],
  ],
});
function setup(size = 32) {
  const census = {
    size,
    seed: 1842,
    count: 0,
    kinds: new Int8Array(size * size).fill(-1),
  };
  const run = residents(census);
  run.command({
    command: "initialize",
    id: "urban",
    founded: false,
    locks: Array(size * size).fill(false),
    levels: Array(size * size).fill(1),
  });
  const first = area("Founding", -200, -200, 400, 400);
  run.command({
    command: "found",
    name: "Urban",
    budget: 2_000_000,
    area: first,
  });
  return { census, run, first };
}
function generate(run, district, style, seed = 1842, changes = {}) {
  return run.command({
    command: "generate_layout",
    directive: {
      area: district,
      family: "residential",
      target: 48,
      starter_jobs: 0,
      private_growth: false,
      levels: 2,
      budget: 1_000_000,
      priority: 3,
      reserve_service: false,
      zone: [],
      roads: [],
      road_mode: 0,
      ...changes,
    },
    settings: { style, seed, block_size: 2, rotation: 0, variants: 3 },
  });
}
const roadEndpointPairs = (size) => {
  const n = size / 2,
    pairs = [];
  for (let node = 0; node < n * n; node++) {
    if ((node % n) + 1 < n) pairs.push([node, node + 1]);
    if (node + n < n * n) pairs.push([node, node + n]);
  }
  return pairs;
};
function assertConnected(roads, size) {
  const pairs = roadEndpointPairs(size),
    adjacency = new Map();
  for (const id of roads) {
    const [a, b] = pairs[id];
    adjacency.set(a, [...(adjacency.get(a) ?? []), b]);
    adjacency.set(b, [...(adjacency.get(b) ?? []), a]);
  }
  const seen = new Set(),
    pending = [adjacency.keys().next().value];
  while (pending.length) {
    const node = pending.pop();
    if (seen.has(node)) continue;
    seen.add(node);
    pending.push(...adjacency.get(node));
  }
  assert.equal(seen.size, adjacency.size);
}

test("U1: all nine grid styles are deterministic, distinct, connected and side-effect-free", () => {
  const { run } = setup();
  const district = area("Master", -500, -500, 1000, 1000);
  const baseline = run.snapshot(),
    signatures = new Set();
  for (const [style] of layoutStyles) {
    const candidates = generate(run, district, style);
    assert(candidates.length >= 1 && candidates.length <= 3, style);
    assert.deepEqual(generate(run, district, style), candidates);
    const candidate = candidates[0];
    assert.deepEqual(candidate.proposal.blockers, [], style);
    assert.equal(candidate.proposal.capacity, 48, style);
    assert.deepEqual(candidate.proposal.directive.roads, candidate.roads);
    assertConnected(candidate.roads, 32);
    signatures.add(candidate.roads.join(","));
  }
  assert.equal(signatures.size, layoutStyles.length);
  assert.deepEqual(run.snapshot(), baseline);
});

for (const [style] of layoutStyles) {
  test(`U1: ${style} approves and commissions actual roads and housing`, () => {
    const { run, first } = setup(12);
    const [candidate] = generate(run, first, style);
    assert.deepEqual(candidate.proposal.blockers, [], style);
    const approved = run.command({
      command: "approve",
      proposal: candidate.proposal,
    });
    assert.equal(approved.committed, candidate.proposal.cost);
    for (let day = 0; day < 24; day++)
      run.advance([44, 44, 500, 500], false, 3600);
    const state = run.command({ command: "state" });
    assert(
      candidate.roads.every((id) => state.serviced.includes(id)),
      style,
    );
    assert(
      state.plans[0].projects.some(
        (p) => p.work === "housing" && p.status === "complete",
      ),
      style,
    );
    assert(
      state.sites.some((site) => site.kind >= 0),
      style,
    );
  });
}

test("U1: directional expansion joins an existing city and preserves existing geometry and snapshot state", () => {
  const { run, census, first } = setup();
  const [core] = generate(run, first, "cross");
  run.command({ command: "approve", proposal: core.proposal });
  for (let day = 0; day < 22; day++)
    run.advance([44, 44, 500, 500], false, 3600);
  const old = run.command({ command: "state" });
  const east = area("East district", 200, -200, 400, 400);
  const [extension] = generate(run, east, "ladder_avenues");
  assert.deepEqual(extension.proposal.blockers, []);
  assert(!extension.roads.every((id) => old.serviced.includes(id)));
  const before = run.snapshot();
  assert.deepEqual(generate(run, east, "ladder_avenues")[0], extension);
  assert.deepEqual(run.snapshot(), before);
  run.command({ command: "approve", proposal: extension.proposal });
  assert.throws(
    () => run.command({ command: "approve", proposal: extension.proposal }),
    /changed/,
  );
  for (let day = 0; day < 22; day++)
    run.advance([44, 44, 500, 500], false, 3600);
  const now = run.command({ command: "state" });
  assert(old.serviced.every((id) => now.serviced.includes(id)));
  assert(extension.roads.every((id) => now.serviced.includes(id)));
  old.sites.forEach((site, id) => {
    if (site.kind >= 0) assert.equal(now.sites[id].building, site.building);
  });
  assertConnected(now.serviced, 32);
  const report = run.inspect([44, 44, 500, 500], false);
  const restored = residents(
    { ...census, count: report.count },
    run.snapshot(),
  );
  assert.deepEqual(restored.command({ command: "state" }), now);
  assert.deepEqual(
    restored.advance([44, 44, 500, 500], false, 300),
    run.advance([44, 44, 500, 500], false, 300),
  );
});
