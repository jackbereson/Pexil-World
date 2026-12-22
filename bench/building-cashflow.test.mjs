import assert from "node:assert/strict";
import { test } from "node:test";
import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";

test("building cash feedback uses actual reservations, payments and receipts without modifying snapshots", () => {
  const census = {
    size: 12,
    count: 0,
    seed: 1842,
    kinds: new Int8Array(144).fill(-1),
  };
  const run = residents(census);
  const area = {
    id: "town",
    name: "Town",
    polygon: rectangle(-100, -100, 250, 250),
  };
  const sites = Array.from({ length: 144 }, (_, i) => i);
  const cash = (run, visible = sites) =>
    run.command({ command: "building_cashflows", sites: visible }).effects;
  run.command({
    command: "initialize",
    id: "cashflow",
    founded: false,
    levels: Array(144).fill(1),
    locks: Array(144).fill(false),
  });
  run.command({ command: "found", name: "Neon Bay", budget: 500000, area });
  const proposal = run.command({
    command: "assess",
    directive: {
      area,
      family: "residential",
      target: 48,
      starter_jobs: 32,
      levels: 2,
      budget: 200000,
      priority: 3,
      reserve_service: false,
      zone: [],
      roads: [],
      road_mode: 0,
    },
  });
  assert.deepEqual(proposal.blockers, []);
  assert.deepEqual(cash(run), []);
  const approved = run.command({ command: "approve", proposal });
  assert.equal(approved.treasury, 500000);
  const snapshot = run.snapshot();
  assert.throws(() => cash(run, [144]));
  const reservations = cash(run);
  for (const effect of reservations) {
    assert.equal(
      effect.reserved,
      proposal.projects
        .filter((p) => p.site === effect.site)
        .reduce((sum, p) => sum + p.cost, 0),
    );
    assert.equal(effect.spent, 0);
    assert.equal(effect.received, 0);
  }
  assert.deepEqual(
    reservations.map((e) => e.site).sort((a, b) => a - b),
    [
      ...new Set(
        proposal.projects.filter((p) => p.site !== null).map((p) => p.site),
      ),
    ].sort((a, b) => a - b),
  );
  assert.deepEqual(cash(run), []);
  assert.deepEqual(run.snapshot(), snapshot);
  const restored = residents(census, snapshot);
  assert.deepEqual(cash(restored), []);
  let collected = 0;
  let receipts = 0;
  const view = [44, 44, 700, 700];
  for (let day = 0; day < 12; day++) {
    run.advance(view, true, 3600);
    const effects = cash(run);
    for (const effect of effects) {
      collected += effect.spent;
      receipts += effect.received;
    }
  }
  const state = run.command({ command: "state" });
  assert(collected > 0);
  assert(receipts > 0);
  assert(
    state.economy.ledger.some(
      (t) => t.from === "households/income tax" && t.to === "treasury",
    ),
  );
  assert.deepEqual(cash(run), []);
});
