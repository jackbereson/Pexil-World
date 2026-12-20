import assert from "node:assert/strict";
import { test } from "node:test";
import { residents } from "../src/residents.ts";
import { layoutStyles } from "../src/urban-layout.ts";
const size = 32,
  count = 240,
  seed = 1842,
  view = [44, 44, 800, 800];
const kinds = Array.from({ length: size * size }, (_, id) =>
  id % 3 === 0 ? 1 : 0,
);
const census = { size, count, seed, kinds: Int8Array.from(kinds) };
for (const [style] of layoutStyles) {
  test(`Sandbox: ${style} preview, direct application and snapshot`, () => {
    const run = residents(census);
    const request = {
      command: "sandbox_layout",
      settings: { style, seed, block_size: 2, rotation: 0, variants: 3 },
      kinds,
      levels: Array(size * size).fill(2),
      locks: Array(size * size).fill(false),
    };
    const before = run.snapshot();
    const preview = run.command(request);
    assert.deepEqual(run.snapshot(), before);
    const candidate = preview.find((c) => !c.proposal.blockers.length);
    assert(candidate, JSON.stringify(preview.map((c) => c.proposal.blockers)));
    const city = run.command({ ...request, candidate });
    assert(city.urban.sandbox);
    assert(city.urban.streets.length > 0);
    assert(city.urban.streets.every((s) => s.commissioned));
    assert(city.sites.some((s) => s.kind === 0));
    assert(city.sites.some((s) => s.kind === 1));
    assert.deepEqual(
      city.urban.streets.map((s) => s.points),
      candidate.geometry.streets.map((s) => s.points),
    );
    const report = run.advance(view, false, 600);
    assert.equal(report.count, count);
    assert.equal(report.home + report.work + report.moving, count);
    const restored = residents(
      { ...census, kinds: Int8Array.from(city.sites.map((s) => s.kind)) },
      run.snapshot(),
    );
    assert.deepEqual(
      restored.command({ command: "ui_state" }),
      run.command({ command: "ui_state" }),
    );
    assert.deepEqual(
      restored.advance(view, false, 60),
      run.advance(view, false, 60),
    );
  });
}

test("Sandbox: locked buildings survive direct regeneration and preview never mutates the original city", () => {
  const run = residents(census);
  const locks = Array(size * size).fill(false);
  locks[0] = true;
  const request = {
    command: "sandbox_layout",
    settings: { style: "bagua", seed, block_size: 2, rotation: 0, variants: 3 },
    kinds,
    levels: Array(size * size).fill(4),
    locks,
  };
  const old = run.snapshot();
  const candidate = run
    .command(request)
    .find((c) => !c.proposal.blockers.length);
  assert(candidate);
  assert.deepEqual(run.snapshot(), old);
  const city = run.command({ ...request, candidate });
  assert.equal(city.sites[0].kind, kinds[0]);
  assert.equal(city.sites[0].levels, 4);
  assert(city.sites[0].locked);
});
