import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";

const view = [44, 44, 700, 700];
function setup() {
  const size = 12,
    census = { size, count: 0, seed: 1842, kinds: new Int8Array(144).fill(-1) };
  const run = residents(census);
  const area = {
    id: "town",
    name: "Town",
    polygon: rectangle(-100, -100, 250, 250),
  };
  run.command({
    command: "initialize",
    id: "strategy",
    founded: false,
    levels: Array(144).fill(1),
    locks: Array(144).fill(false),
  });
  run.command({ command: "found", name: "Neon Bay", budget: 500000, area });
  return { run, census, area };
}
function directive(area, target, extra = {}) {
  return {
    area,
    family: "residential",
    target,
    levels: 2,
    starter_jobs: 0,
    priority: 3,
    budget: 200000,
    private_growth: false,
    reserve_service: false,
    zone: [],
    roads: [],
    road_mode: 0,
    ...extra,
  };
}
function advance(run, days) {
  let report;
  for (let i = 0; i < days; i++) report = run.advance(view, true, 3600);
  return report;
}
function approve(run, d) {
  const quote = run.command({ command: "assess", directive: d });
  assert.deepEqual(quote.blockers, []);
  return run.command({ command: "approve", proposal: quote });
}
test("M6: earn town progression, unlock dense development and financing, and advance actual policies", () => {
  const { run, census, area } = setup();
  assert.throws(() => run.command({ command: "borrow", amount: 1000 }));
  assert.throws(() =>
    run.command({
      command: "assess",
      directive: directive(area, 36, { levels: 6 }),
    }),
  );
  approve(run, directive(area, 48, { starter_jobs: 32 }));
  let report = advance(run, 12);
  let city = run.command({ command: "state" });
  assert.equal(city.strategy.stage, "town");
  assert.equal(
    city.strategy.milestones.filter((m) => m.stage === "town").length,
    1,
  );
  assert(city.strategy.history.length >= 12);
  assert.equal(
    run.command({
      command: "assess",
      directive: directive(area, 36, { levels: 6 }),
    }).blockers.length,
    0,
  );
  const treasury = city.treasury,
    bank = city.strategy.bank;
  city = run.command({ command: "borrow", amount: 25000 });
  assert.equal(city.treasury, treasury + 25000);
  assert.equal(city.strategy.bank, bank - 25000);
  city = run.command({ command: "repay", amount: 10000 });
  assert.equal(city.strategy.principal, 15000);
  assert.equal(city.treasury, treasury + 15000);
  const control = residents({ ...census, count: report.count }, run.snapshot());
  const baseLedger = city.economy.next_transaction;
  const policy = { ...city.strategy.policy, tax_rate: 20, rent_cap: 10 };
  run.command({ command: "policy", revision: city.revision, policy });
  report = advance(run, 4);
  advance(control, 4);
  city = run.command({ command: "state" });
  const baseline = control.command({ command: "state" });
  const taxes = (state) =>
    state.economy.ledger
      .filter(
        (tx) =>
          tx.id >= baseLedger &&
          tx.from === "households/income tax" &&
          tx.to === "treasury",
      )
      .reduce((sum, t) => sum + t.amount, 0);
  const rent = (state) =>
    state.economy.ledger
      .filter(
        (tx) =>
          tx.id >= baseLedger &&
          tx.from === "households" &&
          tx.to === "landlords",
      )
      .reduce((sum, t) => sum + t.amount, 0);
  assert(taxes(city) > taxes(baseline));
  assert(rent(city) < rent(baseline));
  assert(city.services.fields.every((field) => field.rent <= 10));
  const funds =
    city.treasury +
    city.economy.employers +
    city.economy.landlords +
    city.economy.shops +
    city.economy.contractors +
    city.economy.departed +
    city.logistics.external_cash +
    city.logistics.escrow +
    city.logistics.private_escrow +
    Object.values(city.logistics.businesses).reduce(
      (sum, f) => sum + f.balance,
      0,
    ) +
    city.strategy.bank +
    city.strategy.grant_fund +
    report.net;
  assert.equal(funds, city.economy.initial_total);
  const restored = residents(
    { ...census, count: report.count },
    run.snapshot(),
  );
  advance(run, 18);
  advance(restored, 18);
  assert.deepEqual(
    restored.command({ command: "state" }),
    run.command({ command: "state" }),
  );
  const after = run.command({ command: "state" });
  assert(
    after.economy.ledger.some(
      (tx) =>
        tx.from === "treasury" &&
        tx.to === "regional bank/interest" &&
        tx.amount === 150,
    ),
  );
  assert.equal(
    after.strategy.milestones.filter((m) => m.stage === "town").length,
    1,
  );
});

test("M6: category allocations constrain approval and plans can be reprioritized", () => {
  const { run, area } = setup();
  let city = run.command({ command: "state" });
  run.command({
    command: "policy",
    revision: city.revision,
    policy: {
      ...city.strategy.policy,
      allocation_enabled: true,
      allocations: [0, 100, 0, 0],
    },
  });
  const blocked = run.command({
    command: "assess",
    directive: directive(area, 24),
  });
  assert(blocked.blockers.some((b) => b.includes("allocation")));
  assert(blocked.blockers.some((b) => b.includes(`${blocked.cost} required, 0 available`)));
  city = run.command({ command: "state" });
  run.command({
    command: "policy",
    revision: city.revision,
    policy: { ...city.strategy.policy, allocations: [70, 10, 10, 10] },
  });
  city = approve(run, directive(area, 24));
  const plan = city.plans.at(-1);
  assert.equal(city.strategy.allocation_used[0], plan.cost);
  city = run.command({
    command: "prioritize",
    plan_id: plan.id,
    priority: 5,
    revision: city.revision,
  });
  assert.equal(city.plans.at(-1).directive.priority, 5);
  city = run.command({ command: "cancel", plan_id: plan.id });
  assert.equal(city.strategy.allocation_used[0], 0);
  assert.equal(city.committed, 0);
});
