import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";
const size = 12;
const census = {
  size,
  seed: 1842,
  count: 0,
  kinds: new Int8Array(size * size).fill(-1),
};
const view = [44, 44, 500, 500];
function setup() {
  const run = residents(census);
  run.command({
    command: "initialize",
    id: "neon",
    founded: false,
    levels: Array(size * size).fill(1),
    locks: Array(size * size).fill(false),
  });
  const area = {
    id: "initial",
    name: "Neon Bay",
    polygon: rectangle(-100, -100, 200, 200),
  };
  run.command({ command: "found", name: "Neon Bay", budget: 1000000, area });
  const proposal = run.command({
    command: "assess",
    directive: {
      area,
      family: "residential",
      target: 18,
      starter_jobs: 24,
      levels: 1,
      budget: 150000,
      priority: 3,
      reserve_service: false,
      zone: [],
      roads: [],
      road_mode: 0,
    },
  });
  assert.deepEqual(proposal.blockers, []);
  run.command({ command: "approve", proposal });
  return run;
}
test("M8: independent city plans on a single clock, timed regional trade, conserved funds and exact replay", () => {
  const run = setup();
  let campaign = run.command({ command: "campaign_state" });
  const initial = campaign.initial_funds;
  const before = campaign.cities[0].treasury;
  campaign = run.command({
    command: "campaign_found",
    location: "prism-coast",
    name: "Prism Coast",
    budget: 250000,
  });
  assert.equal(campaign.cities.length, 2);
  const other = campaign.cities.find((c) => c.id !== "neon").id;
  assert.equal(
    campaign.cities.find((c) => c.id === "neon").treasury,
    before - 250000,
  );
  assert.equal(campaign.funds, initial);
  assert.throws(() =>
    run.command({
      command: "campaign_found",
      location: "prism-coast",
      name: "Duplicate",
      budget: 250000,
    }),
  );
  campaign = run.command({ command: "campaign_connect", city: other });
  assert.equal(campaign.routes[0].complete, false);
  assert.throws(() =>
    run.command({
      command: "campaign_trade",
      from: "neon",
      to: other,
      cargo: "material",
      quantity: 40,
    }),
  );
  for (let d = 0; d < 12; d++) run.advance(view, false, 3600);
  campaign = run.command({ command: "campaign_state" });
  assert(campaign.cities.every((c) => c.tick === campaign.tick));
  assert(
    campaign.cities.every((c) => c.complete === c.projects && c.residents > 0),
  );
  assert.equal(campaign.routes[0].complete, true);
  const switched = run.command({ command: "campaign_switch", city: other });
  assert.equal(switched.city.id, other);
  assert.equal(switched.campaign.tick, campaign.tick);
  assert.equal(
    run.inspect(view, false).count,
    campaign.cities.find((c) => c.id === other).residents,
  );
  campaign = run.command({ command: "campaign_switch", city: "neon" }).campaign;
  const source = campaign.cities.find((c) => c.id === "neon"),
    target = campaign.cities.find((c) => c.id === other);
  const shipment = run.command({
    command: "campaign_trade",
    from: "neon",
    to: other,
    cargo: "material",
    quantity: 60,
  });
  assert.equal(shipment.deliveries[0].delivered, false);
  assert.equal(shipment.escrow, 2700);
  assert.equal(shipment.funds, initial);
  assert.equal(
    shipment.cities.find((c) => c.id === other).treasury,
    target.treasury - 2700,
  );
  assert.equal(
    shipment.cities.find((c) => c.id === "neon").materials,
    source.materials - 60,
  );
  assert.throws(() =>
    run.command({
      command: "campaign_trade",
      from: "neon",
      to: other,
      cargo: "material",
      quantity: 120,
    }),
  );
  run.advance(view, false, 400);
  const restored = residents(
    { ...census, count: run.inspect(view, false).count },
    run.snapshot(),
  );
  for (let d = 0; d < 4; d++) {
    assert.deepEqual(
      run.advance(view, false, 1200),
      restored.advance(view, false, 1200),
    );
    assert.deepEqual(
      restored.command({ command: "campaign_state" }),
      run.command({ command: "campaign_state" }),
    );
  }
  campaign = run.command({ command: "campaign_state" });
  assert.equal(campaign.deliveries[0].delivered, true);
  assert.equal(campaign.escrow, 0);
  assert.equal(campaign.funds, initial);
  assert.equal(
    campaign.cities.find((c) => c.id === other).materials,
    target.materials + 60,
  );
  assert(campaign.cities.every((c) => c.tick === campaign.tick));
});

test("M8 orbital program: staffed labs, industrial cargo, launch conditions and timed orbital delivery", () => {
  const size = 32;
  const bin = {
    size,
    seed: 1842,
    count: 0,
    kinds: new Int8Array(size * size).fill(-1),
  };
  const run = residents(bin);
  const area = (id, x, z) => ({
    id,
    name: id,
    polygon: rectangle(x, z, x + 300, z + 300),
  });
  const core = area("core", -100, -100);
  run.command({
    command: "initialize",
    id: "orbital-city",
    founded: false,
    levels: Array(size * size).fill(1),
    locks: Array(size * size).fill(false),
  });
  run.command({
    command: "found",
    name: "Neon Bay",
    budget: 1500000,
    area: core,
  });
  run.command({ command: "campaign_state" });
  assert.throws(
    () =>
      run.command({
        command: "campaign_launch",
        target: "earth_orbit",
        payload: 20,
      }),
    /research/,
  );
  function approve(area, family, target, extra = {}) {
    const p = run.command({
      command: "assess",
      directive: {
        area,
        family,
        target,
        levels: 1,
        budget: 250000,
        priority: 3,
        reserve_service: false,
        zone: [],
        roads: [],
        road_mode: 0,
        ...extra,
      },
    });
    assert.deepEqual(p.blockers, []);
    return run.command({ command: "approve", proposal: p }).plans.at(-1).id;
  }
  approve(core, "residential", 48, { levels: 2, starter_jobs: 32 });
  for (let day = 0; day < 18; day++) run.advance(view, false, 3600);
  assert.equal(run.command({ command: "state" }).strategy.stage, "town");
  const lab = approve(area("research", -400, -100), "research", 40);
  const pad = approve(area("spaceport", -100, 200), "spaceport", 12);
  const factory = approve(area("industry", 200, -100), "industry", 24);
  const housing = approve(area("homes", 200, 200), "residential", 84, {
    levels: 2,
  });
  let campaign;
  for (let day = 0; day < 45; day++) run.advance(view, false, 3600);
  const city = run.command({ command: "state" });
  for (const id of [lab, pad, factory, housing])
    assert(
      city.plans
        .find((p) => p.id === id)
        .projects.every((p) => p.status === "complete"),
      `unfinished plan ${id}`,
    );
  assert(city.logistics.material_produced > 0);
  campaign = run.command({ command: "campaign_state" });
  assert(campaign.programs["orbital-city"].research_ticks >= 8 * 1800);
  for (
    let i = 0;
    i < 70 && campaign.programs["orbital-city"].pad_staff < 2;
    i++
  ) {
    run.advance(view, false, 60);
    campaign = run.command({ command: "campaign_state" });
  }
  assert(campaign.programs["orbital-city"].pad_staff >= 2);
  assert.throws(
    () =>
      run.command({ command: "campaign_launch", target: "mars", payload: 20 }),
    /Earth orbital/,
  );
  campaign = run.command({
    command: "campaign_launch",
    target: "earth_orbit",
    payload: 20,
  });
  assert.equal(campaign.missions[0].status, "assembly");
  const project = campaign.missions[0].project;
  const startCity = run.command({ command: "state" });
  assert(
    startCity.plans
      .flatMap((p) => p.projects)
      .some((p) => p.id === project && p.work === "launch"),
  );
  for (let i = 0; i < 50; i++) {
    run.advance(view, false, 600);
    campaign = run.command({ command: "campaign_state" });
    if (campaign.missions[0].status === "flight") break;
  }
  assert.equal(campaign.missions[0].status, "flight");
  const launchCity = run.command({ command: "state" });
  assert(
    launchCity.logistics.shipments.some(
      (s) => s.project === project && s.state === "delivered",
    ),
  );
  const restored = residents(
    { ...bin, count: run.inspect(view, false).count },
    run.snapshot(),
  );
  for (let i = 0; i < 8; i++) {
    run.advance(view, false, 600);
    restored.advance(view, false, 600);
    assert.deepEqual(
      restored.command({ command: "campaign_state" }),
      run.command({ command: "campaign_state" }),
    );
  }
  campaign = run.command({ command: "campaign_state" });
  assert.equal(campaign.missions[0].status, "delivered");
  assert.deepEqual(campaign.surveyed, ["earth_orbit"]);
  assert.equal(campaign.orbital_stock.earth_orbit, 20);
  assert.equal(campaign.funds, campaign.initial_funds);
  // The orbital cargo loop unlocks surveyed outposts and later interstellar routes.
  function maintain() {
    const city = run.command({ command: "state" });
    const relevant = [
      area("research", -400, -100),
      area("spaceport", -100, 200),
      area("industry", 200, -100),
    ];
    for (const region of relevant) {
      const old = city.plans.find(
        (p) =>
          p.directive.area.id === region.id &&
          ["research", "spaceport", "industry"].includes(p.directive.family),
      );
      if (
        old?.projects.some(
          (p) => p.kind !== null && city.sites[p.site].condition < 65,
        )
      ) {
        const repair = approve(region, "repair", 100);
        for (let day = 0; day < 15; day++) {
          run.advance(view, false, 3600);
          if (
            run
              .command({ command: "state" })
              .plans.find((p) => p.id === repair)
              .projects.every((p) => p.status === "complete")
          )
            break;
        }
      }
    }
  }
  function ship(target, payload, cargo = "material") {
    maintain();
    let current = run.command({ command: "campaign_state" });
    for (
      let i = 0;
      i < 100 && current.programs["orbital-city"].pad_staff < 2;
      i++
    ) {
      run.advance(view, false, 60);
      current = run.command({ command: "campaign_state" });
    }
    assert(
      current.programs["orbital-city"].pad_staff >= 2,
      `staffed launch pad for ${target}`,
    );
    const dispatched = run.command({
      command: "campaign_launch",
      target,
      payload,
      cargo,
    });
    const id = dispatched.missions.at(-1).id;
    for (let day = 0; day < 36; day++) {
      run.advance(view, false, 3600);
      current = run.command({ command: "campaign_state" });
      if (current.missions.find((m) => m.id === id).status === "delivered")
        return current;
    }
    assert.fail(JSON.stringify(current.missions.find((m) => m.id === id)));
  }
  campaign = ship("moon", 100);
  assert(campaign.surveyed.includes("moon"));
  assert(campaign.locations.some((l) => l.id === "moon-base"));
  assert.throws(
    () =>
      run.command({
        command: "campaign_found",
        location: "moon-base",
        name: "Luna",
        budget: 150000,
      }),
    /life-support/,
  );
  campaign = ship("moon", 60, "life_support");
  assert.equal(campaign.orbital_support.moon, 60);
  campaign = run.command({
    command: "campaign_found",
    location: "moon-base",
    name: "Luna",
    budget: 150000,
  });
  const luna = campaign.locations.find((l) => l.id === "moon-base").city;
  assert.equal(campaign.colonies[luna].supply, 60);
  assert.equal(campaign.cities.find((c) => c.id === luna).materials, 100);
  assert.equal(campaign.cities.find((c) => c.id === luna).residents, 0);
  assert.throws(
    () => run.command({ command: "campaign_connect", city: luna }),
    /orbital/,
  );
  for (let i = 0; i < 6; i++) campaign = ship("moon", 100);
  for (let day = 0; day < 10; day++) run.advance(view, false, 3600);
  campaign = run.command({ command: "campaign_state" });
  assert(campaign.cities.find((c) => c.id === luna).residents > 0);
  assert(campaign.colonies[luna].consumed > 0);
  assert.equal(campaign.funds, campaign.initial_funds);
  for (let day = 0; day < 20 && campaign.colonies[luna].operating; day++) {
    run.advance(view, false, 3600);
    campaign = run.command({ command: "campaign_state" });
  }
  assert.equal(campaign.colonies[luna].operating, false);

  const moonCity = run.command({ command: "campaign_switch", city: luna }).city;
  assert.equal(moonCity.id, luna);
  assert(
    moonCity.plans.some((p) =>
      p.projects.every((p) => p.status === "complete"),
    ),
  );
  run.command({ command: "campaign_switch", city: "orbital-city" });
  campaign = ship("moon", 60, "life_support");
  assert(campaign.colonies[luna].supply > 0);
  assert(campaign.colonies[luna].operating);
  campaign = ship("moon", 100);
  campaign = ship("moon", 100);
  campaign = ship("moon", 100, "life_support");
  run.command({ command: "campaign_switch", city: luna });
  const recycling = approve(core, "life_support", 12);
  const newHomes = approve(core, "residential", 12, { levels: 2 });
  for (let day = 0; day < 20; day++) run.advance(view, false, 3600);
  let recovered = run.command({ command: "state" });
  assert(
    recovered.plans
      .find((p) => p.id === recycling)
      .projects.every((p) => p.status === "complete"),
  );
  assert(
    recovered.plans
      .find((p) => p.id === newHomes)
      .projects.every((p) => p.status === "complete"),
  );
  campaign = run.command({ command: "campaign_state" });
  assert(campaign.colonies[luna].recycled > 0);
  run.command({ command: "campaign_switch", city: "orbital-city" });

  campaign = ship("mars", 20);
  assert(campaign.surveyed.includes("mars"));
  campaign = ship("tide_garden", 100);
  assert(campaign.surveyed.includes("tide_garden"));
  assert.throws(() =>
    run.command({ command: "campaign_license", world: "stone_ring" }),
  );
  campaign = run.command({ command: "campaign_license", world: "tide_garden" });
  assert(campaign.licenses.includes("tide_garden"));
  assert.equal(campaign.diplomatic_funds, 20000);
  campaign = ship("tide_garden", 60, "life_support");
  campaign = run.command({
    command: "campaign_found",
    location: "tide-garden",
    name: "Tide Garden",
    budget: 150000,
    species: "nymari",
  });
  const tide = campaign.locations.find((l) => l.id === "tide-garden").city;
  assert.equal(campaign.colonies[tide].species, "nymari");
  assert.equal(campaign.funds, campaign.initial_funds);
  campaign = ship("stone_ring", 100);
  assert(campaign.surveyed.includes("stone_ring"));
  campaign = ship("stone_ring", 40, "life_support");
  if (process.env.PEXIL_PLANETARY_FIXTURE) {
    const city = run.command({ command: "state" });
    const bytes = run.snapshot();
    writeFileSync(
      process.env.PEXIL_PLANETARY_FIXTURE,
      JSON.stringify({
        version: 2,
        mode: "planning",
        seed: bin.seed,
        density: 86,
        limit: 5,
        zoom: 2,
        x: 44,
        y: 44,
        time: 0,
        seconds: 0,
        paused: true,
        lots: city.sites.map((s) => ({
          kind: s.kind,
          levels: s.levels,
          locked: s.locked,
          variant: 0,
        })),
        roads: city.road_modes,
        planning: {
          cityId: city.id,
          areas: city.areas,
          selected: "core",
          undeveloped: true,
        },
        campaignViews: {},
        mapScale: "planet",
        regionSite: "stone-ring",
        simulation: {
          count: run.inspect(view, false).count,
          data: Buffer.from(bytes).toString("base64"),
          hash: createHash("sha256").update(bytes).digest("hex"),
        },
      }),
    );
  }
  campaign = run.command({ command: "campaign_license", world: "stone_ring" });
  campaign = run.command({
    command: "campaign_found",
    location: "stone-ring",
    name: "Stone Ring",
    budget: 150000,
    species: "kharuun",
  });
  const stone = campaign.locations.find((l) => l.id === "stone-ring").city;
  assert.equal(campaign.colonies[stone].species, "kharuun");
  assert.equal(campaign.diplomatic_funds, 40000);
  assert.equal(campaign.funds, campaign.initial_funds);

  const finalSnapshot = residents(
    { ...bin, count: run.inspect(view, false).count },
    run.snapshot(),
  );
  assert.deepEqual(
    finalSnapshot.command({ command: "campaign_state" }),
    campaign,
  );
});
