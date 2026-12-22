import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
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
  const [empty] = run.command({ command: "campaign_footprints" });
  assert.deepEqual(empty.clearance, { plots: [], paths: [], grid: [] });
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
  assert.equal(campaign.cities.find(c => c.id === other).seed, empty.previews["prism-coast"].seed);
  const footprints = run.command({ command: "campaign_footprints" });
  assert.deepEqual(footprints.map(f => f.id).sort(), ["neon", other].sort());
  for (const preview of footprints) {
    assert.equal(preview.side, size);
    assert.equal(preview.cells.length, size ** 2);
    assert(preview.cells.some(cell => cell >>> 26 === 1));
  }
  assert.deepEqual(run.command({ command: "campaign_state" }), campaign);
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
  const developed = run.command({command: "campaign_footprints"}).find(c => c.id === other);
  assert(developed.clearance.plots.length && developed.clearance.grid.length);
  assert.deepEqual(developed.clearance, switched.city.clearance);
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
  assert.deepEqual(restored.command({command: "campaign_footprints"}), run.command({command: "campaign_footprints"}));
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
  assert.equal(run.command({ command: "treasury_report", days: 7 }).income["Regional exports"], 2700);
  assert.deepEqual(restored.command({ command: "treasury_report", days: 7 }), run.command({ command: "treasury_report", days: 7 }));
  run.command({ command: "campaign_switch", city: other });
  assert.equal(run.command({ command: "treasury_report", days: 7 }).expenses["Regional imports"], 2700);
  run.command({ command: "campaign_switch", city: "neon" });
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
  assert(!campaign.unlocked_worlds.includes("stone_ring"));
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
  // The replay branch collects real orbital cargo into the station warehouse.
  const orbitalOrder=(action)=>restored.command({command:"station_deck",request:{revision:restored.command({command:"station_deck"}).revision,action}});
  orbitalOrder({type:"launch"});
  restored.advance(view,false,40);
  orbitalOrder({type:"operate",order:{type:"fund",amount:1000}});
  orbitalOrder({type:"operate",order:{type:"collect",cargo:"material",quantity:20}});
  assert.equal(restored.command({command:"campaign_state"}).orbital_stock.earth_orbit,0);
  assert.equal(restored.command({command:"station_deck"}).operations.materials,0);
  restored.advance(view,false,240);
  assert.equal(restored.command({command:"station_deck"}).operations.materials,20);
  assert.equal(restored.command({command:"campaign_state"}).funds,campaign.initial_funds);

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
    assert(current.unlocked_worlds.includes(target), target);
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
  function writeStreetscapeFixture(location) {
    const body=campaign.world_locations[location.id]??"terra";
    const result=run.command({command:"campaign_switch",city:location.city});
    const city=result.city;
    const bytes=run.snapshot();
    const report=run.inspect(view,false);
    const built=city.sites.filter(s=>s.kind>=0).length;
    assert(built>0,`${body} must have commissioned buildings: ${JSON.stringify(city.plans.flatMap(p=>p.projects).map(p=>[p.work,p.status,p.reason,p.material_delivered]))}`);
    const lots=city.sites.map((s,i)=>({kind:s.kind,levels:s.levels,locked:s.locked,variant:0,finish:city.streetscape?.parcels[i]}));
    const planning={cityId:city.id,areas:city.areas,selected:city.areas[0]?.id??null,undeveloped:true};
    const seed=result.seed??bin.seed;
    writeFileSync(join(process.env.PEXIL_STREETSCAPE_WORLD_FIXTURES,`${body}.json`),JSON.stringify({
      version:2,mode:"planning",seed,density:86,limit:5,
      zoom:2,x:50,y:50,time:0,seconds:0,paused:true,
      lots,roads:city.road_modes,planning,
      campaignViews:{[city.id]:{planning,lots,seed,x:50,y:50,zoom:2,time:0}},mapScale:"city",regionSite:location.id,
      simulation:{count:report.count,data:Buffer.from(bytes).toString("base64"),hash:createHash("sha256").update(bytes).digest("hex")}
    }));
    console.log(`Streetscape fixture: ${body} ${city.strategy.stage}, ${built} commissioned parcels`);
  }
  if (process.env.PEXIL_STREETSCAPE_MARS_FIXTURE && process.env.PEXIL_STREETSCAPE_WORLD_FIXTURES) {
    // Separate real campaign branch: the regional reserve cannot found both
    // Mars and Stone Ring after the existing Moon and Tide Garden settlements.
    ship("mars", 100);
    ship("mars", 100, "life_support");
    campaign=run.command({command:"campaign_found",location:"mars-base",name:"Mars",budget:150000});
    for(let n=0;n<7;n++) ship("mars",100);
    ship("mars",100,"life_support");
    for(let day=0;day<12;day++) run.advance(view,false,3600);
    campaign=run.command({command:"campaign_state"});
    writeStreetscapeFixture(campaign.locations.find(l=>l.id==="mars-base"));
    return;
  }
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
  if (process.env.PEXIL_STREETSCAPE_WORLD_FIXTURES) {
    // Supply the actual surveyed and founded settlements before capturing them.
    for (const target of ["tide_garden", "stone_ring"]) {
      for (let n=0;n<7;n++) ship(target, 100);
      ship(target,100,"life_support");
    }
    for(let day=0;day<12;day++) run.advance(view,false,3600);
    campaign=run.command({command:"campaign_state"});
    for(const location of campaign.locations.filter(l=>l.city)) writeStreetscapeFixture(location);
  }
});

test("UMAP 2 terrain queries preserve the campaign and share borders across cube faces", () => {
  const run = setup();
  const state = () => run.command({ command: "campaign_state" });
  const before = state();
  const tile = (face, x) => run.command({
    command: "campaign_surface_tile", body: "terra", face, depth: 2, x, y: 1,
  }).cells;
  const a = tile(4, 3), b = tile(0, 0);
  assert.equal(a.length, 27 * 27);
  for (let y = 1; y <= 25; y++)
    assert.equal(a[y * 27 + 25], b[y * 27 + 1]);
  assert.throws(() => tile(4, 4), /Invalid surface address/);
  assert.deepEqual(state(), before);
});

test("v23 cities receive one trillion each once, including offscreen settlements", () => {
  const run = setup();
  const before = run.command({
    command: "campaign_found", location: "prism-coast", name: "Prism Coast", budget: 250000,
  });
  const legacy = run.snapshot();
  // v23 and v24 share the same fixed-width bincode layout.
  new DataView(legacy.buffer, legacy.byteOffset).setUint32(0, 23, true);
  const migrated = residents(census, legacy);
  const after = migrated.command({ command: "campaign_state" });
  const grant = 1_000_000_000_000;
  assert.equal(after.cities.length, 2);
  for (const city of before.cities)
    assert.equal(after.cities.find(c => c.id === city.id).treasury, city.treasury + grant);
  assert.equal(after.initial_funds, before.initial_funds + 2 * grant);
  assert.equal(after.funds, after.initial_funds);
  const saved = migrated.snapshot();
  assert.deepEqual(residents(census, saved).snapshot(), saved);
});
test("Frontier scouting, racing for claims and replay across city switches", () => {
  const run = setup();
  const state = () => run.command({ command: "campaign_state" });
  const send = (fleet, sector, orders = 0) =>
    run.command({ command: "campaign_dispatch", fleet, sector, orders });
  const step = (n) => {
    for (let i = 0; i < n; i++) run(view);
  };
  const start = state();
  assert.equal(start.frontier.sectors[0].owner, "human");
  assert.equal(start.frontier.sectors[1].owner, "kharuun");
  assert.equal(start.frontier.sectors[8].state, "unknown");
  assert.equal(start.frontier.sectors[8].owner, null);
  const old = run.snapshot();
  assert.equal(old[0], 24);
  assert.throws(() => send(1, 8));
  assert.throws(() => send(1, 1));
  assert.throws(() => send(0, 64));
  assert.throws(() => send(2, 4));
  assert.deepEqual(run.snapshot(), old);
  const launch = send(0, 8);
  const duration = launch.frontier.fleets[0].arrival - start.tick;
  assert.equal(duration, start.frontier.sectors[8].eta[0]);
  assert.throws(() => send(0, 6, 1));
  step(duration - 1);
  assert.equal(state().frontier.sectors[8].state, "unknown");
  const saved = run.snapshot();
  assert.equal(saved[0], 25);
  const replay = residents(census, saved);
  replay(view);
  const expected = replay.command({ command: "campaign_state" });
  const restored = residents(census, saved);
  assert.deepEqual(restored.snapshot(), saved);
  const bad = saved.slice();
  bad.fill(0, bad.length - 4);
  assert.throws(() => residents(census, bad), /Invalid snapshot/);
  step(1);
  assert.deepEqual(state(), expected);
  assert.equal(expected.frontier.sectors[8].owner, "nymari");
  assert.equal(expected.frontier.sectors[8].state, "live");
  assert.throws(() => send(0, 63, 0));
  assert.throws(() => send(1, 8));
  const flight = send(0, 63, 1);
  assert.equal(flight.frontier.sectors[8].state, "memory");
  step(flight.frontier.fleets[0].arrival - flight.tick);
  assert.equal(state().frontier.sectors[63].state, "live");
  const claim = send(1, 63);
  const founded = run.command({
    command: "campaign_found",
    location: "prism-coast",
    name: "Prism Coast",
    budget: 150000,
  });
  run.command({
    command: "campaign_switch",
    city: founded.cities.find((c) => c.id !== start.active).id,
  });
  const mid = run.snapshot();
  const remaining = claim.frontier.fleets[1].arrival - claim.tick;
  step(remaining);
  const final = state();
  assert.equal(final.frontier.sectors[63].owner, "human");
  assert.equal(final.frontier.held, 2);
  assert.equal(final.funds, start.initial_funds);
  const resume = residents(census, mid);
  for (let i = 0; i < remaining; i++) resume(view);
  assert.deepEqual(resume.command({ command: "campaign_state" }), final);
});
test("Station construction reserves funds, validates bays and restores pending work", () => {
  const run = setup();
  const send = (revision, action) => run.command({command:"station_deck", request:action ? {revision,action}:null});
  const preview = send();
  assert.equal(preview.revision, 0);
  assert.equal(preview.hulls.length,34);
  assert.equal(preview.hulls.filter(h=>h.arm>=4&&h.arm<24).length,20);
  assert.equal(preview.positions.length,34);
  assert.equal(preview.aisleWidth,10);
  assert.equal(preview.free,2250);
  assert.equal(preview.rooms.length,109);
  const assess = run.command({command:"station_deck", request:{revision:0,action:{type:"launch"},assess:true,payer:preview.payer}});
  assert.equal(assess.cost,24000);
  assert.equal(assess.materials,120);
  assert.equal(assess.affordable,true);
  assert.equal(assess.forecast.capacity, 16);
  assert.equal(assess.forecast.limiting,"Water");
  assert.deepEqual(preview,send());
  assert.throws(()=>run.command({command:"station_deck",request:{revision:0,action:{type:"launch"},payer:"other-city"}}));
  const start = send(0,{type:"launch"});
  assert.equal(start.cash,preview.cash-24000);
  assert.equal(start.materials,preview.materials-120);
  const room={type:"install",hull:0,row:7,side:0,kind:0};
  assert.throws(()=>send(1,room));
  const saved=run.snapshot();
  const loaded=residents(census,saved);
  assert.deepEqual(loaded.snapshot(),saved);
  assert.deepEqual(loaded.command({command:"station_deck"}),start);
  run.advance(view,false,40);
  const open=send();
  assert.equal(open.beds,92);
  assert.equal(start.crew.length,0);
  assert.equal(open.crew.length,12);
  assert.equal(new Set(open.crew.map(c=>c.id)).size,12);
  for (const member of open.crew) {
    assert.equal(open.rooms[member.home].kind,1);
    assert.ok(open.rooms[member.target].ready<=open.tick);
    assert.ok(member.progress<member.duration);
  }
  const midShift = residents(census,run.snapshot());
  assert.deepEqual(midShift.command({command:"station_deck"}).crew,open.crew);
  const built=send(1,room);
  assert.equal(built.free,open.free-4);
  assert.throws(()=>send(1,room));
  assert.throws(()=>send(2,room));
  assert.throws(()=>send(2,{...room,hull:34}));
  assert.deepEqual(send(),built);
  const expanding=send(2,{type:"extend",arm:0,kind:0});
  assert.equal(expanding.free,built.free);
  assert.throws(()=>send(3,{...room,hull:34}));
  run.advance(view,false,30);
  assert.equal(send().free,built.free+48);
  assert.equal(send().beds,94);
  assert.notDeepEqual(send().crew,open.crew);
  midShift.advance(view,false,30);
  assert.deepEqual(midShift.command({command:"station_deck"}).crew,send().crew);
  assert.equal(send(3,{...room,hull:34}).revision,4);
  assert.throws(()=>send(4,{...room,hull:4,row:20}));
  assert.equal(send(4,{...room,hull:4,row:19}).revision,5);
  assert.equal(send(5,{...room,hull:33,row:20,kind:2}).revision,6);
  const batch = {type:"batch_install",district:2,kind:2,count:8};
  const beforeBatch = send();
  const batchQuote = run.command({command:"station_deck",request:{revision:6,assess:true,action:batch}});
  assert.equal(batchQuote.placements.length,8);
  assert.ok(batchQuote.placements.every(r=>beforeBatch.hulls[r.hull].arm>=4&&beforeBatch.hulls[r.hull].arm<24));
  assert.deepEqual(send(),beforeBatch);
  assert.throws(()=>send(6,{...batch,count:33}));
  assert.throws(()=>run.command({command:"station_deck",request:{revision:6,action:batch,expected_placements:[]}}));
  const afterBatch = run.command({command:"station_deck",request:{revision:6,action:batch,expected_placements:batchQuote.placements.map(p=>[p.hull,p.side,p.row,p.kind])}});
  assert.equal(afterBatch.rooms.length,beforeBatch.rooms.length+8);
  assert.equal(afterBatch.cash,beforeBatch.cash-batchQuote.cost);
  assert.equal(afterBatch.materials,beforeBatch.materials-batchQuote.materials);
  assert.throws(()=>send(6,batch));
  assert.throws(()=>send(7,{type:"extend",arm:4,kind:0}));
  const restored=residents(census,run.snapshot());
  assert.deepEqual(restored.command({command:"station_deck"}),send());
});

test("Orbital operations conserve transfers, cargo in flight, dock unloading, supplies and construction", () => {
  const run=setup();
  const deck=()=>run.command({command:"station_deck"});
  const send=(action,assess=false)=>run.command({command:"station_deck",request:{revision:deck().revision,payer:deck().payer,action,assess}});
  const order=(order,assess=false)=>send({type:"operate",order},assess);
  const region=()=>run.command({command:"campaign_state"});
  send({type:"launch"});
  run.advance(view,false,40);
  const before=deck();
  const total=region().funds;
  const funding=order({type:"fund",amount:50000},true);
  assert.equal(funding.affordable,true);
  assert.equal(deck().cash,before.cash);
  assert.equal(order({type:"fund",amount:50000}).operations.balance,50000);
  assert.equal(deck().operations.sourceFunding,before.cash-50000);
  assert.equal(region().funds,total);
  assert.equal(deck().crew.length,0);
  const start=deck();
  assert.throws(()=>order({type:"charter",cargo:"material",quantity:101}));
  assert.deepEqual(deck(),start);
  const supply=order({type:"charter",cargo:"support",quantity:48},true);
  assert.equal(supply.cost,2440);
  assert.equal(supply.affordable,true);
  order({type:"charter",cargo:"support",quantity:48});
  order({type:"charter",cargo:"material",quantity:40});
  let transit=deck();
  assert.equal(transit.operations.sourceSupplies,start.operations.sourceSupplies-48);
  assert.equal(transit.operations.sourceMaterials,start.operations.sourceMaterials-40);
  assert.equal(transit.operations.supplies,0);
  assert.equal(transit.operations.materials,0);
  assert.equal(transit.operations.ships.length,2);
  assert.equal(transit.operations.ships[0].status,"flight");
  assert.throws(()=>send({type:"install",hull:4,side:0,row:10,kind:0}));
  assert.equal(region().funds,total);
  const saved=run.snapshot();
  const replay=residents(census,saved);
  assert.deepEqual(replay.command({command:"station_deck"}),transit);
  assert.deepEqual(replay.snapshot(),saved);
  const switched=residents(census,saved);
  const other=switched.command({command:"campaign_found",location:"prism-coast",name:"Prism Coast",budget:250000}).cities.find(c=>c.id!=="neon");
  switched.command({command:"campaign_switch",city:other.id});
  assert.equal(switched.command({command:"station_deck"}).operations.ships.length,2);
  switched.advance(view,false,transit.operations.ships[0].arrival-transit.tick+180);
  assert.equal(switched.command({command:"station_deck"}).operations.supplies,48);
  switched.command({command:"campaign_switch",city:"neon"});
  assert.equal(switched.command({command:"station_deck"}).operations.materials,40);
  assert.equal(switched.command({command:"campaign_state"}).funds,total);
  const until=transit.operations.ships[0].arrival-transit.tick+180;
  for(const sim of [run,replay]) sim.advance(view,false,until);
  const arrived=deck();
  assert.deepEqual(replay.command({command:"station_deck"}),arrived);
  assert.equal(arrived.operations.ships.length,0);
  assert.equal(arrived.operations.supplies,48);
  assert.equal(arrived.operations.materials,40);
  assert.equal(arrived.crew.length,12);
  assert.equal(region().funds,total);
  const installed=send({type:"install",hull:4,side:0,row:10,kind:0});
  assert.equal(installed.operations.materials,38);
  assert.equal(installed.operations.balance,arrived.operations.balance-600);
  assert.equal(installed.operations.construction,600);
  assert.equal(region().funds,total);
  const beforeDay=deck();
  run.advance(view,false,3600-beforeDay.tick%3600);
  const afterDay=deck();
  const labs=beforeDay.crew.filter(c=>beforeDay.rooms[c.work].kind===12).length;
  assert(labs>0,"starter station assigns crew to research consoles");
  assert.equal(afterDay.operations.researchData,labs);
  assert.equal(afterDay.operations.materials,beforeDay.operations.materials-labs);
  assert.equal(afterDay.operations.supplies,36);
  assert.equal(afterDay.operations.wages,120);
  assert.equal(afterDay.operations.balance,beforeDay.operations.balance-120);
  assert.equal(region().funds,total);
  const scienceBefore=region().programs.neon?.research_ticks ?? 0;
  const sale=order({type:"export_data",quantity:labs},true);
  assert.equal(sale.cost,labs*250);
  assert.equal(sale.affordable,true);
  assert.equal(deck().operations.researchData,labs);
  const sold=order({type:"export_data",quantity:labs});
  assert.equal(sold.operations.researchData,0);
  assert.equal(sold.operations.revenue,labs*250);
  assert.equal(sold.operations.balance,afterDay.operations.balance+labs*250);
  assert.equal(region().programs.neon.research_ticks,scienceBefore+labs*180);
  assert.equal(region().funds,total);
  assert.throws(()=>order({type:"export_data",quantity:1}));
  const restored=residents(census,run.snapshot());
  assert.deepEqual(restored.command({command:"station_deck"}),sold);
  assert.throws(()=>order({type:"set_crew_target",target:65}));
  const growth=order({type:"set_crew_target",target:24});
  assert.equal(growth.operations.crewTarget,24);
  assert.equal(growth.operations.demand,16);
  assert.equal(growth.crew.length,16);
  run.advance(view,false,3*3600);
  assert.equal(deck().operations.supplies,0);
  assert.equal(deck().crew.length,0);
  assert.equal(region().funds,total);
});

test("Station vertical construction shares the campaign, account, utilities and crew across commissioned decks",()=>{
  const run=setup();
  const deck=(level=0)=>run.command({command:"station_deck",deck:level});
  const send=(action,level=0,assess=false)=>run.command({command:"station_deck",deck:level,request:{revision:deck(level).revision,action,assess}});
  send({type:"launch"});
  run.advance(view,false,40);
  const base=deck();
  assert.equal(base.deckCount,1);
  const quote=send({type:"add_deck"},0,true);
  assert.equal(quote.cost,18000);
  assert.equal(quote.materials,108);
  assert.deepEqual(deck(),base);
  const upper=send({type:"add_deck"});
  assert.equal(upper.deckIndex,1);
  assert.equal(upper.deckCount,2);
  assert.equal(upper.hulls.length,4);
  assert.equal(upper.free,0);
  assert.equal(upper.cash,base.cash-18000);
  assert.throws(()=>send({type:"install",hull:0,side:0,row:0,kind:0},1));
  assert.throws(()=>send({type:"add_deck"},0));
  run.advance(view,false,40);
  assert.equal(deck(1).free,128);
  assert.equal(deck(1).stationFree,base.free+128);
  assert.equal(deck(1).power,base.power-8);
  assert.equal(deck(1).beds,base.beds);
  const room={type:"install",hull:0,side:0,row:0,kind:0};
  send(room,1);
  run.advance(view,false,10);
  const housing=deck(1);
  assert.equal(housing.rooms.length,1);
  assert.equal(housing.beds,base.beds+2);
  assert.equal(housing.assignedCrew,2);
  assert.equal(housing.stationCrew,12);
  assert.equal(deck().assignedCrew,10);
  assert.equal(deck().rooms.length,base.rooms.length);
  assert.equal(new Set([...deck().crew,...housing.crew].map(c=>c.id)).size,12);
  const save=run.snapshot();
  const replay=residents(census,save);
  assert.deepEqual(replay.command({command:"station_deck",deck:1}),housing);
  assert.deepEqual(replay.snapshot(),save);
  send({type:"operate",order:{type:"fund",amount:50000}});
  assert.equal(deck(1).cash,50000);
  assert.throws(()=>send({...room,row:3},1));
  send({type:"operate",order:{type:"charter",cargo:"material",quantity:20}},1);
  send({type:"operate",order:{type:"charter",cargo:"support",quantity:48}},0);
  run.advance(view,false,3780);
  const balance=deck().cash;
  const after=send({...room,row:3},1);
  assert.equal(after.cash,balance-600);
  assert.equal(after.materials,18);
  assert.equal(deck().cash,after.cash);
  assert.equal(deck().materials,after.materials);
  assert.equal(deck().operations.supplies,48);
  const restored=residents(census,run.snapshot());
  assert.deepEqual(restored.command({command:"station_deck",deck:1}),after);
  assert.throws(()=>run.command({command:"station_deck",deck:3}));
});

test("Station pressure bulkheads, lift journeys, repair, exterior topology and snapshot replay",()=>{
  const run=setup();
  const deck=(level=0)=>run.command({command:"station_deck",deck:level});
  const exterior=()=>run.command({command:"campaign_state"}).station_exterior;
  const send=(action,level=0,assess=false)=>run.command({command:"station_deck",deck:level,request:{revision:deck(level).revision,action,assess}});
  const safe=(order,level=1,assess=false)=>send({type:"safety",order},level,assess);
  const preview = exterior();
  // The first campaign query initializes the campaign; repeated preview queries are read-only.
  const savedPreview = run.snapshot();
  assert.deepEqual(exterior(),preview);
  assert.equal(preview.preview,true);
  assert.equal(preview.moduleCount,34);
  assert.equal(preview.levels.length,1);
  const interior = deck();
  const half = interior.aisleWidth/2+2;
  const rects = interior.hulls.map((h,id)=>{
    const [x,y,dir]=interior.positions[id];
    const len=h.kind===3?interior.sectorLength:interior.shells[h.kind][1];
    return dir===0?[x,y-half,len,2*half]:dir===1?[x-half,y,2*half,len]:dir===2?[x-len,y-half,len,2*half]:[x-half,y-len,2*half,len];
  });
  assert.deepEqual(preview.levels[0].hulls.map(h=>h.rect),rects);
  assert.deepEqual(preview.levels[0].passages,interior.passages.map(([[x,y],[u,v]])=>[Math.min(x,u)-half,Math.min(y,v)-half,Math.abs(x-u)+2*half,Math.abs(y-v)+2*half]));
  assert.deepEqual(run.snapshot(),savedPreview);
  send({type:"launch"});
  assert.equal(exterior().preview,false);
  assert.deepEqual(exterior().levels[0].hulls.map(h=>h.rect),rects);
  assert.deepEqual(exterior().levels[0].passages,preview.levels[0].passages);
  assert.equal(exterior().moduleCount,34);
  assert.equal(exterior().levels[0].ready,false);
  run.advance(view,false,40);
  assert.equal(exterior().levels[0].ready,true);
  send({type:"add_deck"});
  assert.equal(exterior().moduleCount,38);
  assert.equal(exterior().levels[1].ready,false);
  run.advance(view,false,40);
  assert.equal(exterior().levels[1].ready,true);
  send({type:"install",hull:0,side:0,row:0,kind:0},1);
  run.advance(view,false,10);
  const first=deck(1);
  assert.equal(first.assignedCrew,2);
  assert.equal(first.stationCrew,12);
  const seen=new Set();
  let lift=false, cross=false;
  const travel=residents(census,run.snapshot());
  for(let i=0;i<200;i++){
    const roster=[...travel.command({command:"station_deck",deck:0}).crew,...travel.command({command:"station_deck",deck:1}).crew];
    assert.equal(new Set(roster.map(c=>c.id)).size,12);
    const locations=travel.command({command:"station_deck",deck:0}).crewLocations;
    assert.equal(locations.length,12);
    for(const member of roster)assert.equal(locations.find(c=>c.id===member.id).deck,member.deck);
    for(const c of roster) {
      cross ||= c.homeDeck!==c.workDeck;
      if(c.liftTo!==null){lift=true;seen.add(c.deck);}
    }
    if(lift&&cross&&seen.size===2)break;
    travel.advance(view,false,10);
  }
  assert(cross,"crew must be assigned across floors");
  assert(lift&&seen.size===2,"lift route must traverse both directions");
  const before=deck(1);
  const drill=safe("drill",1,true);
  assert.equal(drill.cost,0);
  assert.deepEqual(deck(1),before);
  safe("drill");
  assert.equal(deck(1).safety.current.leak,true);
  run.advance(view,false,240);
  const isolated=deck(1);
  assert.equal(isolated.safety.current.isolated,true);
  assert.equal(isolated.safety.current.safe,false);
  assert.equal(isolated.safety.blockedBeds,2);
  assert.equal(isolated.free,0);
  assert.equal(isolated.crew.length,0);
  assert.equal(deck(0).crew.length,12);
  assert.equal(exterior().levels[1].safe,false);
  assert.throws(()=>safe("reopen"));
  assert.throws(()=>send({type:"install",hull:0,side:0,row:3,kind:0},1));
  const repair=safe("repair",1,true);
  assert.equal(repair.cost,1200);
  assert.equal(repair.materials,4);
  const repairing=safe("repair");
  assert.equal(repairing.cash,isolated.cash-1200);
  assert.equal(repairing.materials,isolated.materials-4);
  const saved=run.snapshot();
  const replay=residents(census,saved);
  assert.deepEqual(replay.command({command:"station_deck",deck:1}),repairing);
  assert.deepEqual(replay.snapshot(),saved);
  for(const sim of [run,replay])sim.advance(view,false,1200);
  const tested=deck(1);
  assert.deepEqual(replay.command({command:"station_deck",deck:1}),tested);
  assert.equal(tested.safety.current.leak,false);
  assert.equal(tested.safety.current.canReopen,true);
  assert.equal(tested.safety.current.isolated,true);
  const reopened=safe("reopen");
  assert.equal(reopened.safety.current.safe,true);
  assert.equal(reopened.safety.current.pressure,100);
  assert.equal(reopened.assignedCrew,2);
  assert.equal(reopened.free,124);
  assert.equal(exterior().levels[1].safe,true);
  send({type:"extend",arm:0,kind:0},1);
  assert.equal(exterior().moduleCount,39);
  assert.equal(exterior().levels[1].hulls.at(-1).ready,false);
  run.advance(view,false,30);
  assert.equal(exterior().levels[1].hulls.at(-1).ready,true);
});
