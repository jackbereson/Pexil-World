import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";

const total = (values) =>
  Object.values(values).reduce((sum, amount) => sum + amount, 0);

test("Treasury reports real cashflow, committed funds, period totals and paginated transactions", () => {
  const census = {
    size: 12,
    count: 0,
    seed: 1842,
    kinds: new Int8Array(144).fill(-1),
  };
  const run = residents(census);
  const area = {
    id: "town",
    name: "District",
    polygon: rectangle(-100, -100, 250, 250),
  };
  run.command({
    command: "initialize",
    id: "treasury",
    founded: false,
    levels: Array(144).fill(1),
    locks: Array(144).fill(false),
  });
  run.command({
    command: "found",
    name: "Treasury City",
    budget: 500000,
    area,
  });
  const command = (days, before = null) =>
    run.command({ command: "treasury_report", days, before });
  const empty = command(30);
  assert.equal(empty.available, 500000);
  assert.equal(total(empty.income), 0);
  assert.equal(total(empty.expenses), 0);
  assert.throws(() => command(2));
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
  run.command({ command: "approve", proposal });
  const reserved = command(30);
  assert.equal(reserved.committed, proposal.cost);
  assert.equal(reserved.available, 500000 - proposal.cost);
  assert.equal(
    total(reserved.expenses),
    0,
    "reservation is not a cash payment",
  );
  let report;
  for (let i = 0; i < 32; i++)
    report = run.advance([44, 44, 700, 700], true, 3600);
  run.command({ command: "borrow", amount: 10000 });
  run.command({ command: "repay", amount: 2000 });
  const city = run.command({ command: "state" });
  const ledger = city.economy.ledger.filter(
    (tx) => tx.from === "treasury" || tx.to === "treasury",
  );
  for (const days of [1, 7, 30]) {
    const result = command(days);
    const currentDay = Math.floor(result.tick / 3600);
    const period = ledger.filter(
      (tx) => Math.floor(tx.tick / 3600) >= Math.max(0, currentDay - days + 1),
    );
    const income = period
      .filter((tx) => tx.to === "treasury")
      .reduce((n, tx) => n + tx.amount, 0);
    const expenses = period
      .filter((tx) => tx.from === "treasury")
      .reduce((n, tx) => n + tx.amount, 0);
    assert.equal(total(result.income), income);
    assert.equal(total(result.expenses), expenses);
    assert.equal(result.income["Loan proceeds"], 10000);
    assert.equal(result.expenses["Loan principal"], 2000);
    assert.equal(result.available, city.treasury - city.committed);
    assert.equal(result.debt, 8000);
    assert.equal(result.forecast, city.strategy.forecast_30_days);
    const ids = [];
    let page = result;
    while (true) {
      assert(page.transactions.length <= 50);
      ids.push(...page.transactions.map((tx) => tx.id));
      if (page.next_before === null) break;
      page = command(days, page.next_before);
    }
    assert.deepEqual(ids, period.map((tx) => tx.id).reverse());
    for (const day of result.chart) {
      const daily = ledger.filter(
        (tx) => Math.floor(tx.tick / 3600) === day.day,
      );
      assert.equal(
        day.income,
        daily
          .filter((tx) => tx.to === "treasury")
          .reduce((n, tx) => n + tx.amount, 0),
      );
      assert.equal(
        day.expenses,
        daily
          .filter((tx) => tx.from === "treasury")
          .reduce((n, tx) => n + tx.amount, 0),
      );
    }
  }
  const restored = residents(
    { ...census, count: report.count },
    run.snapshot(),
  );
  assert.deepEqual(
    restored.command({ command: "treasury_report", days: 30 }),
    command(30),
  );
});
