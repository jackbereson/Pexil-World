import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";
import { buildingIssues } from "../src/building-status.ts";

test("direct construction can operate as an independent project and status icons clear when connections arrive", () => {
  const size = 12;
  const view = [44, 44, 900, 900];
  const run = residents({
    size,
    count: 0,
    seed: 1842,
    kinds: new Int8Array(size * size).fill(-1),
  });
  run.command({
    command: "initialize",
    id: "free-build",
    founded: false,
    levels: Array(size * size).fill(1),
    locks: Array(size * size).fill(false),
  });
  const district = {
    id: "survey",
    name: "Survey",
    polygon: rectangle(-100, -100, 200, 200),
  };
  run.command({
    command: "found",
    name: "Free city",
    budget: 500000,
    area: district,
  });
  const area = {
    id: "free-placement",
    name: "Entire city",
    polygon: rectangle(-250, -250, 350, 350),
  };
  const site = 0;
  const approve = (family, target, extras = {}) => {
    const proposal = run.command({
      command: "assess",
      directive: {
        area,
        family,
        target,
        levels: 1,
        budget: 150000,
        priority: 3,
        reserve_service: false,
        zone: [],
        roads: [],
        road_mode: 0,
        ...extras,
      },
    });
    assert.deepEqual(proposal.blockers, []);
    run.command({ command: "approve", proposal });
    return proposal;
  };
  const advance = (days) => {
    for (let i = 0; i < days; i++) run.advance(view, false, 3600);
    return run.command({ command: "state" });
  };
  const plan = approve("residential", 6, { zone: [site] });
  assert.deepEqual(
    plan.projects.map((p) => p.work),
    ["housing"],
  );
  let city = advance(4);
  assert.equal(city.sites[site].kind, 0);
  assert.equal(city.serviced.length, 0);
  assert.equal(run.inspect(view, false).count, 0);
  assert.deepEqual(
    buildingIssues(city, size)
      .get(site)
      .map((issue) => issue.kind)
      .sort(),
    ["power", "road", "water"],
  );
  approve("transport", 1, { roads: [0] });
  city = advance(3);
  assert(city.serviced.includes(0));
  assert(
    !buildingIssues(city, size)
      .get(site)
      .some((issue) => issue.kind === "road"),
  );
  approve("utility", 400, { roads: [0] });
  city = advance(4);
  assert(city.utilities.coverage[site].power > 0);
  assert(city.utilities.coverage[site].water > 0);
  assert(!buildingIssues(city, size).has(site));
  const restored = residents(
    {
      size,
      count: run.inspect(view, false).count,
      seed: 1842,
      kinds: new Int8Array(size * size).fill(-1),
    },
    run.snapshot(),
  );
  assert.deepEqual(restored.command({ command: "state" }), city);
});
