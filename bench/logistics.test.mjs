import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import { createEngine } from "../src/engine.ts";
import { rectangle } from "../src/planning.ts";

const view = [44, 44, 900, 900];
function directive(area, family, target, extra = {}) {
  return {
    area,
    family,
    target,
    levels: 2,
    budget: 180000,
    priority: 3,
    starter_jobs: 0,
    reserve_service: false,
    zone: [],
    roads: [],
    road_mode: 0,
    ...extra,
  };
}
function approve(run, directive) {
  const proposal = run.command({ command: "assess", directive });
  assert.deepEqual(proposal.blockers, [], JSON.stringify(proposal.blockers));
  const city = run.command({ command: "approve", proposal });
  return city.plans.at(-1).id;
}
function conserve(city, report) {
  const firms = Object.values(city.logistics.businesses);
  assert.equal(
    city.treasury +
      city.economy.employers +
      city.economy.landlords +
      city.economy.shops +
      city.economy.contractors +
      city.economy.departed +
      city.strategy.bank +
      city.strategy.grant_fund +
      city.logistics.external_cash +
      city.logistics.escrow +
      city.logistics.private_escrow +
      firms.reduce((sum, f) => sum + f.balance, 0) +
      report.net,
    city.economy.initial_total,
  );
  const materialInTransit = city.logistics.shipments
    .filter(
      (s) =>
        s.commodity === "material" &&
        !["delivered", "cancelled"].includes(s.state),
    )
    .reduce((sum, s) => sum + s.quantity, 0);
  const goodsInTransit = city.logistics.shipments
    .filter(
      (s) =>
        s.commodity === "goods" &&
        !["delivered", "cancelled"].includes(s.state),
    )
    .reduce((sum, s) => sum + s.quantity, 0);
  const stockedProjects = city.plans
    .flatMap((p) => p.projects)
    .filter((p) => ["queued", "blocked"].includes(p.status))
    .reduce((sum, p) => sum + p.material_delivered, 0);
  assert.equal(
    city.economy.materials +
      firms.reduce((sum, f) => sum + f.material, 0) +
      materialInTransit +
      stockedProjects +
      city.logistics.material_consumed,
    4000 + city.logistics.material_produced + city.logistics.material_recycled,
  );
  assert.equal(
    city.logistics.external_goods +
      firms.reduce((sum, f) => sum + f.goods, 0) +
      goodsInTransit +
      city.logistics.goods_sold,
    50000 + city.logistics.goods_produced,
  );
  const rawInTransit = city.logistics.shipments
    .filter(
      (s) =>
        s.commodity === "raw" && !["delivered", "cancelled"].includes(s.state),
    )
    .reduce((sum, s) => sum + s.quantity, 0);
  assert.equal(
    city.logistics.raw +
      city.logistics.raw_consumed +
      firms.reduce((sum, f) => sum + f.raw, 0) +
      rawInTransit,
    100000,
  );
}

test("construction shortfall counts stock and materials in transit in both reports", () => {
  const run = residents({ size: 12, count: 0, seed: 1842, kinds: new Int8Array(144).fill(-1) });
  const area = { id: "west", name: "West", polygon: rectangle(-250, -150, 0, 200) };
  run.command({ command: "initialize", id: "stock", founded: false,
    levels: Array(144).fill(1), locks: Array(144).fill(false) });
  run.command({ command: "found", name: "Stock", budget: 1500000, area });
  approve(run, directive(area, "residential", 60, { starter_jobs: 16 }));
  for (let day = 0; day < 12; day++) run.advance(view, true, 3600);
  const before = run.command({ command: "state" });
  approve(run, directive(area, "utility", 10000, { budget: 500000 }));
  const city = run.command({ command: "state" });
  const deficit = Math.ceil(city.plans.at(-1).cost / 100) - before.economy.materials;
  assert(deficit > 0);
  assert.equal(city.construction_shortfall, deficit);
  run.advance(view, false, 60);
  const report = run.command({ command: "ui_state" });
  assert(report.economy.materials < before.economy.materials);
  assert.equal(report.construction_shortfall, deficit);
});

test("M3: staffed production, warehouse shipments, route closure, delivery recovery and conserved goods", () => {
  const size = 12,
    kinds = new Int8Array(size * size).fill(-1);
  const census = { size, count: 0, seed: 1842, kinds };
  const run = residents(census);
  run.command({
    command: "initialize",
    id: "supply",
    founded: false,
    levels: Array(size * size).fill(1),
    locks: Array(size * size).fill(false),
  });
  const west = {
    id: "west",
    name: "West",
    polygon: rectangle(-250, -150, 0, 200),
  };
  const east = {
    id: "east",
    name: "East",
    polygon: rectangle(100, -150, 350, 200),
  };
  run.command({
    command: "found",
    name: "Supply town",
    budget: 1500000,
    area: west,
  });
  approve(run, directive(west, "residential", 60, { starter_jobs: 16 }));
  let report;
  for (let day = 0; day < 12; day++) report = run.advance(view, true, 3600);
  approve(run, directive(east, "industry", 24));
  approve(run, directive(east, "logistics", 24));
  for (let day = 0; day < 14; day++) report = run.advance(view, true, 3600);
  let city = run.command({ command: "state" });
  assert(
    Object.values(city.logistics.businesses).some(
      (f) => f.kind === "workshop" && f.produced > 0,
    ),
  );
  assert(
    Object.values(city.logistics.businesses).some(
      (f) => f.kind === "warehouse",
    ),
  );
  assert(
    city.logistics.shipments.some(
      (s) =>
        s.commodity === "goods" &&
        s.seller !== null &&
        s.buyer !== null &&
        s.state === "delivered",
    ),
  );
  conserve(city, report);
  const housingPlan = approve(run, directive(west, "residential", 24));
  city = run.command({ command: "state" });
  const engine = createEngine();
  const ptr = engine.street_layout(size);
  const layout = new Int32Array(
    engine.memory.buffer,
    ptr,
    size * (size / 2 - 1) * 5,
  );
  const cut = city.serviced.filter((id) => {
    const [a, , b] = layout.subarray(id * 5, id * 5 + 3);
    return (a < 100 && b > 100) || (a > 100 && b < 100);
  });
  assert(cut.length > 0, "expected an east-west access corridor");
  const modes = city.road_modes.slice();
  const closed = modes.slice();
  for (const id of cut) closed[id] = 3;
  run.applyRoads(closed);
  report = run.advance(view, true, 1000);
  city = run.command({ command: "state" });
  const ids = new Set(
    city.plans.find((p) => p.id === housingPlan).projects.map((p) => p.id),
  );
  const stalled = city.logistics.shipments.find(
    (s) => ids.has(s.project) && s.seller !== null && s.state === "blocked",
  );
  assert(
    stalled,
    "material reservation should wait at supplier when the connector is closed",
  );
  conserve(city, report);
  const restored = residents(
    { ...census, count: report.count },
    run.snapshot(),
  );
  run.applyRoads(modes);
  restored.applyRoads(modes);
  for (let day = 0; day < 8; day++) {
    report = run.advance(view, true, 3600);
    assert.deepEqual(restored.advance(view, true, 3600), report);
  }
  city = run.command({ command: "state" });
  assert.equal(
    city.logistics.shipments.find((s) => s.id === stalled.id).state,
    "delivered",
  );
  assert(
    city.plans
      .find((p) => p.id === housingPlan)
      .projects.every((p) => p.status === "complete"),
  );
  conserve(city, report);
  assert.deepEqual(restored.command({ command: "state" }), city);
  const limited=residents({...census,count:report.count},run.snapshot());
  limited.command({command:"policy",revision:city.revision,policy:{...city.strategy.policy,emission_limit:5}});
  const normalProduction=run.advance(view,true,3600);
  const limitedProduction=limited.advance(view,true,3600);
  const unrestricted=run.command({command:"state"});
  const restricted=limited.command({command:"state"});
  assert(restricted.logistics.material_produced<unrestricted.logistics.material_produced);
  conserve(unrestricted,normalProduction);conserve(restricted,limitedProduction);
});

test("M3: zoned private infill spends firm cash, preserves the public budget, and cancellation releases commitments", () => {
  const size = 12,
    census = { size, count: 0, seed: 1842, kinds: new Int8Array(144).fill(-1) };
  const run = residents(census);
  const area = {
    id: "private",
    name: "Infill district",
    polygon: rectangle(-100, -100, 200, 200),
  };
  run.command({
    command: "initialize",
    id: "invest",
    founded: false,
    levels: Array(144).fill(1),
    locks: Array(144).fill(false),
  });
  run.command({ command: "found", name: "Infill", budget: 500000, area });
  const cancelled = approve(run, directive(area, "residential", 12));
  const canceledCity = run.command({ command: "cancel", plan_id: cancelled });
  assert.equal(canceledCity.committed, 0);
  assert.equal(canceledCity.treasury, 500000);
  assert(canceledCity.plans[0].projects.every((p) => p.status === "cancelled"));
  const id = approve(
    run,
    directive(area, "residential", 12, {
      starter_jobs: 32,
      private_growth: true,
    }),
  );
  let report;
  for (let day = 0; day < 17; day++) report = run.advance(view, true, 3600);
  const city = run.command({ command: "state" });
  const plan = city.plans.find((p) => p.id === id);
  assert(
    plan.projects.some(
      (p) => p.private_payer !== null && p.status === "complete",
    ),
  );
  assert(city.sites.some((s) => s.owner !== null && s.kind === 0));
  assert(city.logistics.private_spent > 0);
  assert.equal(city.spent, plan.cost);
  conserve(city, report);
});
