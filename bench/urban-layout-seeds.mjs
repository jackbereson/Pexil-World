import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fixture, settingsFor, styles } from "./urban-fixtures.mjs";
const count = 200,
  hash = createHash("sha256"),
  results = [];
const failures = [];
function assertConnected(pairs, label) {
  const adjacency = new Map();
  for (const [a, b] of pairs) {
    assert.notEqual(a, b, label);
    if (!adjacency.has(a)) adjacency.set(a, []);
    if (!adjacency.has(b)) adjacency.set(b, []);
    adjacency.get(a).push(b);
    adjacency.get(b).push(a);
  }
  const seen = new Set(),
    queue = [adjacency.keys().next().value];
  while (queue.length) {
    const n = queue.pop();
    if (seen.has(n)) continue;
    seen.add(n);
    queue.push(...adjacency.get(n));
  }
  assert.equal(seen.size, adjacency.size, label);
}
const n = 16,
  pairs = [];
for (let id = 0; id < n * n; id++) {
  if ((id % n) + 1 < n) pairs.push([id, id + 1]);
  if (id + n < n * n) pairs.push([id, id + n]);
}
for (const [index, style] of styles.entries()) {
  const { run, directive } = fixture(style),
    distinct = new Set();
  let accepted = 0;
  for (let seed = 0; seed < count; seed++) {
    const settings = settingsFor(style, seed);
    // All representative eligible fixture cases use the standard spacing.
    // Grid presets also receive alternate legal spacings and orientations.
    if (index < 9) {
      settings.block_size = 1 + (seed % 3);
      settings.rotation = seed % 2 ? 0 : 90;
    }
    try {
      const result = run.command({
          command: "generate_layout",
          directive,
          settings,
        }),
        c = result[0];
      assert.deepEqual(c.proposal.blockers, [], `${style}/${seed}`);
      const label = `${style}/${seed}`;
      if (c.geometry) {
        const { streets, parcels, reserved, blocks } = c.geometry;
        const endpoints = new Set(streets.flatMap((s) => s.endpoints));
        const ids = new Set(streets.map((s) => s.id));
        assert.equal(ids.size, streets.length, label);
        assertConnected(
          streets.map((s) => s.endpoints),
          label,
        );
        assert(
          streets.every((s) => s.points.flat().every(Number.isFinite)),
          label,
        );
        const protectedSites = new Set(reserved);
        for (const parcel of parcels) {
          assert(
            endpoints.has(parcel.entrance) &&
              ids.has(parcel.frontage) &&
              !protectedSites.has(parcel.site) &&
              parcel.polygon.length >= 3,
            label,
          );
        }
        assert(
          blocks.every(
            (b) =>
              b.polygon.length >= 3 && b.streets.every((id) => ids.has(id)),
          ),
          label,
        );
        distinct.add(JSON.stringify(streets.map((s) => s.points)));
      } else {
        assertConnected(
          c.roads.map((id) => pairs[id]),
          label,
        );
        distinct.add(c.roads.join(","));
      }
      hash.update(JSON.stringify(c));
      accepted++;
    } catch (error) {
      failures.push({ style, seed, message: String(error) });
    }
  }
  results.push({ style, seeds: count, accepted, distinct: distinct.size });
}
console.log(
  JSON.stringify({
    results,
    failures: failures.slice(0, 30),
    failureCount: failures.length,
    digest: hash.digest("hex"),
  }),
);
assert.equal(failures.length, 0);
