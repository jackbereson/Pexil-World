import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";

function setup(size = 12, founded = false) {
  const kinds = new Int8Array(size * size).fill(-1);
  const census = { size, count: 0, seed: 1842, kinds };
  const run = residents(census);
  const locks = Array(size * size).fill(false);
  locks[0] = true;
  const area = {
    id: "survey",
    name: "South Bank",
    polygon: rectangle(-100, -100, 200, 200),
  };
  run.command({
    command: "initialize",
    id: "test-city",
    founded,
    locks,
    levels: Array(size * size).fill(1),
  });
  if (!founded)
    run.command({ command: "found", name: "Neon Bay", budget: 500000, area });
  return { run, census, area };
}
function directive(area, changes = {}) {
  return {
    area,
    family: "residential",
    target: 120,
    levels: 2,
    budget: 150000,
    priority: 3,
    reserve_service: true,
    zone: [],
    roads: [],
    road_mode: 0,
    ...changes,
  };
}

test("ambient movement advances independently of road construction and saved city state", () => {
  const { run, census } = setup();
  const view = [44, 44, 500, 500];
  const area = {
    id: "all",
    name: "City",
    polygon: rectangle(-250, -250, 350, 350),
  };
  const proposal = run.command({
    command: "assess",
    directive: directive(area, {
      family: "transport",
      target: 1,
      levels: 1,
      roads: [0],
    }),
  });
  assert.deepEqual(proposal.blockers, []);
  run.command({ command: "approve", proposal });
  const saved = run.snapshot();
  const layout = run.motionLayout();
  const motion = residents(census, run.motionSnapshot());
  assert.equal(motion.motionLayout(), layout);
  motion.advanceMotion(view, 3600 * 4);
  assert.deepEqual(run.snapshot(), saved);
  assert.equal(motion.command({ command: "state" }).serviced.length, 0);
  assert.equal(motion.motionLayout(), layout);
  run.advance(view, false, 3600 * 4);
  assert(run.command({ command: "state" }).serviced.includes(0));
  assert.notEqual(run.motionLayout(), layout);
});

for (const size of [12, 32]) {
  test(`M1: establish, assess, revise and approve at ${size}×${size}`, () => {
    const { run, census, area } = setup(size);
    const baseline = run.command({ command: "state" });
    const first = run.command({
      command: "assess",
      directive: directive(area),
    });
    assert.equal(first.blockers.length, 0);
    assert.equal(first.capacity, 120);
    assert(first.projects.some((p) => p.work === "access"));
    assert(first.projects.some((p) => p.work === "utilities"));
    assert(
      first.projects
        .filter((p) => p.work === "housing")
        .every((p) => p.dependencies.length > 0),
    );
    assert.equal(first.reserve !== null, true);
    assert.deepEqual(run.command({ command: "state" }), baseline);
    const blocked = run.command({
      command: "assess",
      directive: directive(area, { budget: 1 }),
    });
    assert(blocked.blockers.some((b) => b.includes(`${blocked.cost} required, 1 limit`)));
    assert.throws(() => run.command({ command: "approve", proposal: blocked }));
    const second = run.command({
      command: "assess",
      directive: directive(area, { target: 48 }),
    });
    assert.equal(second.capacity, 48);
    assert.deepEqual(
      second,
      run.command({ command: "assess", directive: second.directive }),
    );
    const approved = run.command({ command: "approve", proposal: second });
    assert.equal(approved.plans.length, 1);
    assert.equal(approved.committed, second.cost);
    assert.equal(approved.treasury, baseline.treasury);
    assert.equal(approved.sites[second.reserve].locked, true);
    assert(approved.sites.every((site) => site.kind === -1));
    assert.throws(() => run.command({ command: "approve", proposal: second }));
    const employment = run.command({
      command: "assess",
      directive: directive(area, { family: "employment", target: 64 }),
    });
    assert.equal(employment.blockers.length, 0);
    const firstSites = new Set(
      approved.plans[0].projects.map((p) => p.site).filter((x) => x !== null),
    );
    assert(
      employment.projects.every(
        (p) => p.site === null || !firstSites.has(p.site),
      ),
    );
    assert(!employment.projects.some((p) => p.work === "utilities"));
    const restored = residents(census, run.snapshot());
    assert.deepEqual(restored.command({ command: "state" }), approved);
  });
}
test("funding diagnostics distinguish available cash from the requested project ceiling", () => {
  const { run, area } = setup(32);
  const initial = run.command({ command: "state" });
  const starter = run.command({ command: "assess", directive: directive(area, { target: 48 }) });
  assert.deepEqual(starter.blockers, []);
  run.command({ command: "approve", proposal: starter });
  const city = run.command({ command: "state" });
  assert.equal(city.treasury, initial.treasury);
  assert.equal(city.committed, starter.cost);
  const large = run.command({ command: "assess", directive: directive({
    id: "large", name: "Large district", polygon: rectangle(-600, -600, 600, 600),
  }, { target: 600, levels: 1, budget: 2_000_000, reserve_service: false }) });
  assert(large.cost > city.treasury - city.committed);
  assert(large.blockers.some(reason => reason.includes(`${large.cost} required, ${city.treasury - city.committed} available, ${city.committed} committed`)));
  assert(!large.blockers.some(reason => reason.includes("budget ceiling")));
  assert.throws(() => run.command({ command: "approve", proposal: large }), /Insufficient uncommitted treasury/);
  assert.deepEqual(run.command({ command: "state" }), city);
});
test("M1: reject protected zones, illegal corridors and stale approvals", () => {
  const { run, area } = setup(12, true);
  const all = {
    id: "all",
    name: "City",
    polygon: rectangle(-250, -250, 350, 350),
  };
  const blocked = run.command({
    command: "assess",
    directive: directive(all, { zone: [0], target: 6, reserve_service: false }),
  });
  assert(blocked.blockers.some((b) => b.includes("protected")));
  assert.throws(() =>
    run.command({
      command: "assess",
      directive: directive(area, { roads: [1000] }),
    }),
  );
  const transport = run.command({
    command: "assess",
    directive: directive(area, {
      family: "transport",
      target: 1,
      road_mode: 1,
    }),
  });
  assert.equal(transport.blockers.length, 0);
  assert.equal(transport.projects[0].work, "transport");
  run.command({ command: "approve", proposal: transport });
  const conflict = run.command({
    command: "assess",
    directive: directive(area, {
      family: "transport",
      target: 1,
      roads: transport.projects[0].roads,
      road_mode: 2,
    }),
  });
  assert(conflict.blockers.some((b) => b.includes("incompatible")));
});

test("M2: construction, actual residents and jobs, treasury conservation and exact mid-project resume", () => {
  const { run, census, area } = setup();
  const proposal = run.command({
    command: "assess",
    directive: directive(area, {
      target: 48,
      starter_jobs: 32,
      reserve_service: false,
      budget: 150000,
    }),
  });
  assert.deepEqual(proposal.blockers, []);
  const approved = run.command({ command: "approve", proposal });
  assert.equal(approved.committed, proposal.cost);
  assert.equal(approved.economy.materials, 4000);
  const view = [44, 44, 500, 500];
  let report = run.advance(view, true, 4000);
  const mid = run.command({ command: "state" });
  assert(mid.plans[0].projects.some((p) => p.status === "building"));
  assert(mid.sites.every((site) => site.kind < 0));
  assert.equal(report.count, 0);
  const restored = residents(
    { ...census, count: report.count },
    run.snapshot(),
  );
  for (let day = 0; day < 16; day++) {
    report = run.advance(view, true, 3600);
    const replay = restored.advance(view, true, 3600);
    assert.deepEqual(replay, report);
    const city = run.command({ command: "state" });
    assert.deepEqual(restored.command({ command: "state" }), city);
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
        Object.values(city.logistics.businesses).reduce(
          (sum, firm) => sum + firm.balance,
          0,
        ) +
        report.net,
      city.economy.initial_total,
    );
    assert.equal(report.home + report.work + report.moving, report.count);
    assert(
      city.plans[0].projects.filter((p) => p.status === "building").length <=
        city.economy.construction_slots,
    );
  }
  const city = run.command({ command: "state" });
  const impact = run.command({ command: "query", area });
  assert(city.plans[0].projects.every((p) => p.status === "complete"));
  assert.equal(city.committed, 0);
  assert.equal(city.spent, proposal.cost);
  assert.equal(impact.housing, 48);
  assert.equal(impact.jobs, 32);
  assert.equal(impact.residents, 64);
  assert.equal(impact.occupied, 32);
  assert.equal(impact.filled_jobs, 32);
  assert(impact.trips > 0);
  assert(
    city.economy.ledger.some(
      (tx) =>
        (tx.from === "employers" || tx.from.startsWith("business/")) &&
        tx.to === "households" &&
        tx.amount > 0,
    ),
  );
  assert(
    city.economy.ledger.some(
      (tx) => tx.from === "households/income tax" && tx.to === "treasury" && tx.amount > 0,
    ),
  );
  const late = residents({ ...census, count: report.count }, run.snapshot());
  assert.deepEqual(late.command({ command: "query", area }), impact);
});

test("M2: housing and employment plans in two areas share access, jobs and residents", () => {
  const { run } = setup(12);
  const housing = {
    id: "a",
    name: "Area A",
    polygon: rectangle(-150, -100, 0, 200),
  };
  const employment = {
    id: "b",
    name: "Area B",
    polygon: rectangle(100, -100, 300, 200),
  };
  const view = [44, 44, 500, 500];
  const a = run.command({
    command: "assess",
    directive: directive(housing, { target: 24, reserve_service: false }),
  });
  assert.deepEqual(a.blockers, []);
  run.command({ command: "approve", proposal: a });
  run.advance(view, true, 3600);
  const b = run.command({
    command: "assess",
    directive: directive(employment, {
      family: "employment",
      target: 16,
      reserve_service: false,
    }),
  });
  assert.deepEqual(b.blockers, []);
  assert(b.projects.some((p) => p.work === "access"));
  assert(
    b.projects.some((p) => p.work === "utilities" && p.power_capacity === 0),
    "M4 shares the existing source and extends its network",
  );
  run.command({ command: "approve", proposal: b });
  let report;
  for (let day = 0; day < 15; day++) report = run.advance(view, true, 3600);
  const homes = run.command({ command: "query", area: housing });
  const jobs = run.command({ command: "query", area: employment });
  assert.equal(homes.housing, 24);
  assert.equal(homes.residents, 32);
  assert.equal(homes.occupied, 16);
  assert.equal(jobs.jobs, 16);
  assert.equal(jobs.filled_jobs, 16);
  assert.equal(homes.accessible_jobs, 16);
  assert.equal(report.count, 32);
  assert(homes.trips > 0 && homes.travel_ticks > 0);
  const city = run.command({ command: "state" });
  assert(
    city.plans.every((p) => p.projects.every((p) => p.status === "complete")),
  );
});

test("M2: finite external materials block construction without spending committed cash twice", () => {
  const size = 32;
  const run = residents({
    size,
    seed: 1842,
    count: 0,
    kinds: new Int8Array(size * size).fill(-1),
  });
  const area = {
    id: "large",
    name: "Large district",
    polygon: rectangle(-500, -500, 500, 500),
  };
  run.command({
    command: "initialize",
    id: "finite",
    founded: false,
    levels: Array(size * size).fill(1),
    locks: Array(size * size).fill(false),
  });
  run.command({ command: "found", name: "Neon Bay", budget: 2000000, area });
  const proposal = run.command({
    command: "assess",
    directive: directive(area, {
      target: 1200,
      levels: 4,
      budget: 1800000,
      reserve_service: false,
    }),
  });
  assert.deepEqual(proposal.blockers, []);
  run.command({ command: "approve", proposal });
  for (let day = 0; day < 10; day++)
    run.advance([44, 44, 500, 500], false, 3600);
  const stalled = run.command({ command: "state" });
  assert(stalled.plans[0].projects.some((p) => p.status === "blocked"));
  assert.equal(stalled.spent + stalled.committed, proposal.cost);
  assert.equal(stalled.treasury + stalled.spent, 2000000);
  assert(stalled.economy.materials >= 0);
  run.advance([44, 44, 500, 500], false, 3600);
  const later = run.command({ command: "state" });
  assert.equal(later.spent, stalled.spent);
  assert.equal(later.committed, stalled.committed);
});
