import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";
import {
  architectures,
  architectureRole,
  architectureLevels,
  architectureFootprint,
  architectureParcelCount,
  commissionedArchitectureDetails,
  requiredArchitectureStage,
  commissionedArchitectures,
} from "../src/architectures.ts";

const size = 12;
const view = [44, 44, 700, 700];
function setup() {
  const census = {
    size,
    count: 0,
    seed: 1842,
    kinds: new Int8Array(size * size).fill(-1),
  };
  const run = residents(census);
  const polygon = rectangle(-250, -250, 350, 350);
  run.command({
    command: "initialize",
    id: "catalog-city",
    founded: false,
    levels: Array(size * size).fill(1),
    locks: Array(size * size).fill(false),
  });
  run.command({
    command: "found",
    name: "Catalog City",
    budget: 900000,
    area: { id: "survey", name: "Survey", polygon },
  });
  return { run, census, polygon };
}
function directive(design, polygon, site) {
  const role = architectureRole(design);
  return {
    area: {
      id: "free-placement/design/" + design.id,
      name: design.name,
      polygon,
    },
    family: role.family,
    service: role.service,
    utility: role.utility,
    target: role.target,
    levels: architectureLevels(design),
    budget: 100000,
    priority: 3,
    starter_jobs: 0,
    private_growth: false,
    reserve_service: false,
    zone: architectureFootprint(site, size, design),
    roads: [],
    road_mode: 0,
  };
}

test("all 187 catalog entries have stable IDs and each constructible design reaches its Rust role", () => {
  const { run, polygon } = setup();
  assert.equal(architectures.length, 187);
  assert.equal(new Set(architectures.map((d) => d.name)).size, 187);
  assert.equal(architectures.filter((d) => d.concept).length, 100);
  for (const design of architectures) {
    assert.equal(design, architectures[design.id]);
    const role = architectureRole(design);
    if (!role) {
      assert.equal(design.role, "terrain");
      continue;
    }
    const d = directive(design, polygon, 30);
    if (requiredArchitectureStage(design) !== "settlement") {
      assert.throws(
        () =>
          run.command({ command: "assess", directive: { ...d, levels: 1 } }),
        /Architecture requires .* progression|Reach Town progression/,
      );
      continue;
    }
    if (["research", "spaceport"].includes(role.family)) {
      assert.throws(
        () => run.command({ command: "assess", directive: d }),
        /Town progression/,
      );
      continue;
    }
    const quote = run.command({ command: "assess", directive: d });
    assert.deepEqual(quote.blockers, [], design.name);
    assert.equal(
      quote.projects.length,
      architectureParcelCount(design),
      design.name,
    );
    assert.deepEqual(
      quote.projects.map((p) => p.site).sort((a, b) => a - b),
      d.zone,
      design.name,
    );
    assert.equal(quote.projects[0].kind, design.base, design.name);
    assert.equal(
      quote.projects.reduce((sum, project) => sum + project.capacity, 0),
      role.target,
      design.name,
    );
  }
  assert.throws(
    () =>
      run.command({
        command: "assess",
        directive: {
          ...directive(architectures[137], polygon, 30),
          family: "employment",
        },
      }),
    /matching function/,
  );
  assert.throws(
    () =>
      run.command({
        command: "assess",
        directive: {
          ...directive(architectures[137], polygon, 30),
          zone: [30, 31],
        },
      }),
    /one exact vacant parcel/,
  );
  assert.equal(run.command({ command: "state" }).plans.length, 0);
});

test("catalog architecture identity, civic and utility functions survive funded commissioning and replay", () => {
  const { run, census, polygon } = setup();
  // Frontier Cottage, Fan Row Houses, Cross Hospital, Solar Furnace
  const designs = [137, 80, 93, 101];
  const sites = [44, 45, 46, 47];
  for (let i = 0; i < designs.length; i++) {
    const d = directive(architectures[designs[i]], polygon, sites[i]);
    const quote = run.command({ command: "assess", directive: d });
    assert.deepEqual(quote.blockers, []);
    run.command({ command: "approve", proposal: quote });
    assert.throws(() => run.command({ command: "approve", proposal: quote }));
  }
  const pending = run.snapshot();
  const restored = residents(census, pending);
  for (let i = 0; i < 10; i++) {
    run.advance(view, false, 3600);
    restored.advance(view, false, 3600);
  }
  const city = run.command({ command: "state" });
  assert.deepEqual(restored.command({ command: "state" }), city);
  assert.deepEqual(
    [...commissionedArchitectures(city).entries()],
    sites.map((site, i) => [site, designs[i]]),
  );
  for (let i = 0; i < designs.length; i++)
    assert.equal(city.sites[sites[i]].kind, architectures[designs[i]].base);
  assert(city.services.facilities[sites[2]]);
  assert(
    city.utilities.power.sources.some(
      (source) => source.site === sites[3] && source.capacity === 100,
    ),
  );
  assert(city.spent > 0);
  assert.equal(city.committed, 0);
  assert.equal(city.areas.filter((a) => a.id === "free-placement").length, 1);
  const quote = run.command({
    command: "assess",
    directive: directive(architectures[137], polygon, sites[0]),
  });
  assert(quote.blockers.length > 0);
});

test("a multi-parcel architecture reserves, commissions and restores its complete campus", () => {
  const { run, census, polygon } = setup();
  const design = architectures[144];
  const d = directive(design, polygon, 30);
  assert.deepEqual(d.zone, [30, 31, 42, 43]);
  assert.throws(
    () =>
      run.command({
        command: "assess",
        directive: { ...d, zone: [30, 31, 42, 44] },
      }),
    /complete rectangular footprint/,
  );
  assert.throws(
    () => run.command({ command: "assess", directive: { ...d, target: 24 } }),
    /every required parcel/,
  );
  const quote = run.command({ command: "assess", directive: d });
  assert.deepEqual(quote.blockers, []);
  assert.deepEqual(
    quote.projects.map((p) => p.site).sort((a, b) => a - b),
    d.zone,
  );
  run.command({ command: "approve", proposal: quote });
  assert(run.command({ command: "assess", directive: d }).blockers.length);
  for (let i = 0; i < 12; i++) run.advance(view, false, 3600);
  const state = run.command({ command: "state" });
  const restored = residents(census, run.snapshot()).command({
    command: "state",
  });
  assert.deepEqual(restored, state);
  const parts = commissionedArchitectureDetails(state);
  for (const [part, site] of d.zone.entries()) {
    assert.equal(state.sites[site].kind, 3);
    assert.deepEqual(parts.get(site), {
      design: 144,
      campusPart: part,
      campusAnchor: 30,
    });
  }
});

test("an earned Town unlock permits the next ordinary architecture and retains the landmark gate", () => {
  const { run, polygon } = setup();
  const starter = {
    ...directive(architectures[137], polygon, 30),
    area: { id: "starter", name: "Starter", polygon },
    zone: [],
    target: 48,
    levels: 2,
    starter_jobs: 32,
    budget: 400000,
  };
  const quote = run.command({ command: "assess", directive: starter });
  assert.deepEqual(quote.blockers, []);
  run.command({ command: "approve", proposal: quote });
  for (let day = 0; day < 14; day++) run.advance(view, true, 3600);
  const city = run.command({ command: "state" });
  assert.equal(city.strategy.stage, "town");
  const vacant = city.sites.findIndex(
    (site, i) =>
      site.kind < 0 &&
      !site.locked &&
      !city.plans.some((plan) => plan.projects.some((p) => p.site === i)),
  );
  assert(vacant >= 0);
  const town = run.command({
    command: "assess",
    directive: directive(architectures[149], polygon, vacant),
  });
  assert.deepEqual(town.blockers, []);
  assert.equal(town.projects[0].capacity, 18);
  assert.throws(
    () =>
      run.command({
        command: "assess",
        directive: directive(architectures[30], polygon, vacant),
      }),
    /Metropolis progression/,
  );
});
