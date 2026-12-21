import { test } from "node:test";
import assert from "node:assert/strict";
import { cityAdvice } from "../src/advisor.ts";
import { layoutStyles } from "../src/urban-layout.ts";
import { planForAdvice, recommendedRepairDistrict } from "../src/overview.ts";
import { areaLots, rectangle } from "../src/planning.ts";

function context() {
  return {
    city: {
      founded: false,
      greenfield: true,
      treasury: 500000,
      committed: 0,
      plans: [],
      sites: [],
      economy: { materials: 3000, construction_slots: 4 },
      logistics: { shipments: [] },
      utilities: {
        power: { demand: 0, delivered: 0 },
        water: { demand: 0, delivered: 0 },
        waste: { stored: [] },
      },
      buses: { routes: [] },
      services: { facilities: {}, incidents: [], patients: 0, students: 0 },
      strategy: { stage: "settlement", forecast_30_days: 0, history: [] },
    },
    residents: 0,
    paused: false,
    speed: 1,
    hasArea: true,
    editing: false,
    logisticsOpen: false,
    portfolioOpen: false,
    financeOpen: false,
    utilityOpen: false,
    followingShipment: null,
    scale: "city",
    location: "survey",
  };
}

test("advisor batches damaged buildings in the district with greatest repair need", () => {
  const ctx = context();
  ctx.city.founded = true;
  ctx.city.greenfield = false;
  const west = { id: "west", name: "West", polygon: rectangle(-250, -150, 0, 200) };
  const east = { id: "east", name: "East", polygon: rectangle(100, -150, 350, 200) };
  ctx.city.sites = Array.from({ length: 144 }, () => ({ kind: -1, condition: 100 }));
  const westLots = areaLots(west, 12);
  const eastLots = areaLots(east, 12);
  ctx.city.sites[westLots[0]] = { kind: 0, condition: 75 };
  for (const id of eastLots.slice(0, 9))
    ctx.city.sites[id] = { kind: 0, condition: 50 };
  ctx.city.sites[eastLots[9]] = { kind: 0, condition: 98 };
  const advice = cityAdvice(ctx);
  assert.equal(advice.target, "paletteRepair");
  assert.equal(planForAdvice(advice, ctx.city).target, 10);
  assert.deepEqual(recommendedRepairDistrict(ctx.city, [west, east], 12), {
    area: east,
    target: 9,
  });
});

test("advisor follows survey, founding, starter plan, approval and residency", () => {
  const ctx = context();
  assert.equal(cityAdvice(ctx).target, "foundSettlement");
  ctx.city.founded = true;
  assert.equal(cityAdvice(ctx).target, "guideStarter");
  ctx.proposal = { projects: [{ id: 1 }], blockers: [], cost: 200 };
  assert.equal(cityAdvice(ctx).target, "approveProposal");
  ctx.proposal.blockers = ["Insufficient funding"];
  assert.equal(cityAdvice(ctx).target, "reviseProposal");
  delete ctx.proposal;
  ctx.city.plans = [
    { projects: [{ id: 1, work: "housing", status: "building" }] },
  ];
  ctx.paused = true;
  assert.equal(cityAdvice(ctx).target, "planPause");
  ctx.city.plans[0].projects[0].status = "complete";
  assert.equal(cityAdvice(ctx).title, "Welcome the first residents");
});

test("event alerts prioritize flood recovery over founding a starter district", () => {
  const ctx = context();
  ctx.city.founded = true;
  ctx.city.world_events = { events: [{ id: "event-1", kind: "flood", phase: "active", affected: 12 }] };
  assert.equal(cityAdvice(ctx).target, "paletteRecovery");
  assert.equal(planForAdvice(cityAdvice(ctx), ctx.city).family, "recovery");
  ctx.city.world_events.events[0] = { id: "incident-12", kind: "fire", phase: "active" };
  assert.equal(cityAdvice(ctx).target, "worldEvent-incident-12");
});

test("PEXI hands a waiting fire to station planning, construction and dispatch", () => {
  const ctx = context();
  ctx.city.founded = true;
  ctx.paused = true;
  ctx.city.world_events = { events: [{ id: "incident-12", kind: "fire", phase: "active" }] };
  const fire = { id: 12, kind: "fire", status: "waiting" };
  ctx.city.services.incidents.push(fire);
  assert.equal(planForAdvice(cityAdvice(ctx), ctx.city)?.service, "fire");
  const station = { work: "fire", status: "building" };
  ctx.city.plans.push({ projects: [station] });
  assert.equal(cityAdvice(ctx).target, "planPause");
  ctx.paused = false;
  assert.equal(cityAdvice(ctx).target, "speed4");
  station.status = "cancelled";
  assert.equal(cityAdvice(ctx).target, "paletteFire");
  station.status = "complete";
  ctx.city.services.facilities[1] = { kind: "fire", staffed_capacity: 12 };
  assert.equal(cityAdvice(ctx).target, "servicesTool");
  fire.status = "responding";
  ctx.paused = true;
  assert.equal(cityAdvice(ctx).target, "planPause");
});

test("material delivery guidance distinguishes paused, waiting, moving and blocked shipments", () => {
  const ctx = context();
  ctx.city.founded = true;
  ctx.city.plans = [
    {
      projects: [
        {
          id: 7,
          work: "housing",
          status: "blocked",
          reason: "Awaiting material delivery · 0/44 units",
        },
      ],
    },
  ];
  ctx.paused = true;
  assert.equal(cityAdvice(ctx).target, "planPause");
  ctx.paused = false;
  assert.equal(cityAdvice(ctx).target, "logisticsTool");
  ctx.logisticsOpen = true;
  const shipment = {
    id: 100003,
    commodity: "material",
    project: 7,
    quantity: 44,
    state: "in_transit",
  };
  ctx.city.logistics.shipments.push(shipment);
  assert.equal(cityAdvice(ctx).target, "advisor-shipment-100003");
  ctx.followingShipment = shipment.id;
  assert.equal(cityAdvice(ctx).target, "speed4");
  shipment.state = "blocked";
  assert.equal(cityAdvice(ctx).target, "paletteStreets");
  ctx.city.plans[0].projects[0].reason = "Power or water service interrupted";
  assert.equal(cityAdvice(ctx).target, "utilityTool");
  ctx.city.plans[0].projects[0].reason =
    "Committed construction cash unavailable";
  assert.equal(cityAdvice(ctx).target, "financeTool");
});

test("PEXI prioritizes a district prerequisite once and returns to the original build", () => {
  const ctx = context();
  ctx.city.founded = true;
  const area = { id: "west", name: "West" };
  const home = { id: 1, work: "housing", status: "blocked", reason: "Power or water service unavailable" };
  ctx.city.plans.push({ id: 2, directive: { area, priority: 3 }, projects: [home] });
  const plan = planForAdvice(cityAdvice(ctx), ctx.city);
  assert.equal(plan.areaId, "west");
  assert.equal(plan.priority, 5);
  assert.equal(plan.family, "utility");
  const prerequisite = { id: 3, work: "utilities", status: "queued" };
  const existing = { id: 4, directive: { area, family: "utility", priority: 2 }, projects: [prerequisite] };
  ctx.city.plans.push(existing);
  assert.equal(cityAdvice(ctx).promote, existing.id);
  existing.directive.priority = 5;
  ctx.paused = true;
  assert.equal(cityAdvice(ctx).target, "planPause");
  ctx.paused = false;
  assert.equal(cityAdvice(ctx).target, "speed4");
  prerequisite.status = "complete";
  assert.equal(planForAdvice(cityAdvice(ctx), ctx.city), undefined);
  home.reason = null;
  home.status = "building";
  assert.equal(cityAdvice(ctx).title, "Construction is underway");
  home.reason = "Flood recovery required";
  assert.equal(planForAdvice(cityAdvice(ctx), ctx.city).family, "recovery");
  prerequisite.work = "recovery";
  prerequisite.status = "building";
  existing.directive.family = "recovery";
  assert.equal(cityAdvice(ctx).target, "speed4");
});

test("only a confirmed material deficit can trigger a workshop", () => {
  const ctx = context();
  ctx.city.founded = true;
  ctx.residents = 60;
  ctx.city.logistics.raw = 100;
  ctx.city.logistics.businesses = {};
  const area = { id: "east", name: "East" };
  const home = { id: 1, work: "housing", status: "blocked", reason: "Awaiting material delivery" };
  ctx.city.plans.push({ id: 2, directive: { area, priority: 3 }, projects: [home] });
  ctx.city.construction_shortfall = 0;
  assert.equal(cityAdvice(ctx).target, "logisticsTool");
  ctx.city.construction_shortfall = 100;
  assert.deepEqual(planForAdvice(cityAdvice(ctx), ctx.city),
    { family: "industry", areaId: "east", priority: 5, target: 24 });
  ctx.city.economy.materials = 0;
  assert.equal(cityAdvice(ctx).title, "Materials exhausted");
  ctx.city.logistics.businesses[3] = { kind: "workshop" };
  assert.equal(planForAdvice(cityAdvice(ctx), ctx.city), undefined);
});

test("advisor uses city service failures and real regional landing readiness", () => {
  const ctx = context();
  ctx.city.founded = true;
  ctx.residents = 100;
  ctx.city.utilities.power.demand = 10;
  assert.equal(cityAdvice(ctx).target, "utilityTool");
  ctx.city.utilities.power.delivered = 10;
  ctx.city.services.patients = 3;
  assert.equal(cityAdvice(ctx).target, "paletteClinic");
  ctx.scale = "planet";
  ctx.location = "moon";
  ctx.campaign = {
    active: "city",
    locations: [{ id: "moon", city: null }],
    cities: [],
    routes: [],
    colonies: {},
    licenses: [],
    world_locations: { moon: "moon" },
    orbital_stock: {},
    orbital_support: {},
  };
  assert.equal(cityAdvice(ctx).target, "launchTarget");
  ctx.launchTarget = "moon";
  assert.equal(cityAdvice(ctx).target, "launchCargo");
  ctx.campaign.orbital_stock.moon = 100;
  ctx.campaign.orbital_support.moon = 40;
  assert.equal(cityAdvice(ctx).target, "regionFound");
});

test("PEXI guides all 36 patterns and recommends a supported survey-specific layout", () => {
  const ctx = context();
  ctx.city.founded = true;
  ctx.urban = {
    phase: "configure",
    page: "layout",
    style: "",
    family: "residential",
    available: layoutStyles.map(([style]) => style),
  };
  assert.match(cityAdvice(ctx).message, /Classic grid/);
  ctx.city.terrain = {};
  ctx.city.urban = { survey: "canyon" };
  assert.match(cityAdvice(ctx).message, /Canyon settlements/);
  ctx.urban.available = ctx.urban.available.filter(
    (style) => style !== "canyon",
  );
  assert.match(cityAdvice(ctx).message, /Classic grid/);
  ctx.urban.available.push("canyon");
  const messages = new Set();
  for (const [style, title] of layoutStyles) {
    ctx.urban.style = style;
    const next = cityAdvice(ctx);
    assert.equal(next.title, title);
    assert.equal(next.target, "layoutDetailsTab");
    messages.add(next.message);
  }
  assert.equal(messages.size, 36);
  ctx.urban.style = "hybrid";
  ctx.urban.page = "layout-details";
  assert.match(cityAdvice(ctx).message, /two component patterns/);
  assert.equal(cityAdvice(ctx).target, "assessDirective");
});

test("PEXI compares assessed costs and capacity, honors blockers and guides reservations", () => {
  const ctx = context();
  ctx.city.founded = true;
  const candidate = (cost, capacity, blockers = []) => ({
    new_roads: 5,
    proposal: { cost, capacity, blockers },
  });
  ctx.urban = {
    phase: "review",
    selected: 0,
    reserve: false,
    candidates: [
      candidate(200, 48, ["Insufficient funding"]),
      candidate(150, 48),
      candidate(100, 24),
    ],
  };
  ctx.proposal = ctx.urban.candidates[0].proposal;
  assert.equal(cityAdvice(ctx).target, "layout-variant-1");
  ctx.urban.selected = 1;
  assert.equal(cityAdvice(ctx).target, "approveProposal");
  assert.match(cityAdvice(ctx).message, /capacity 48/);
  ctx.urban.reserve = true;
  assert.equal(cityAdvice(ctx).target, "saveMasterPlan");
  ctx.urban.master = 12;
  assert.match(cityAdvice(ctx).phase, /Master plan/);
  assert.match(cityAdvice(ctx).message, /Save again to revise/);
  ctx.urban.candidates = [candidate(200, 48, ["Protected land"])];
  ctx.urban.selected = 0;
  assert.equal(cityAdvice(ctx).target, "reviseProposal");
  assert.match(cityAdvice(ctx).message, /Protected land/);
});

test("PEXI explains all expansion modes, inherited patterns and saved master plans", () => {
  const ctx = context();
  ctx.city.founded = true;
  ctx.city.serviced = [0];
  ctx.city.urban = {
    future: [],
    streets: [],
    districts: [{ area: { id: "core" }, style: "bagua" }],
  };
  ctx.urban = {
    phase: "district",
    area: {
      id: "core",
      name: "Core",
      polygon: [
        [100, -100],
        [300, -100],
        [300, 100],
        [100, 100],
      ],
    },
    size: 12,
    mode: "directional",
    direction: "north_east",
    showMaster: true,
  };
  assert.match(cityAdvice(ctx).message, /north-east/);
  assert.match(
    cityAdvice(ctx).message,
    /West has more room within the survey boundary/,
  );
  assert.match(cityAdvice(ctx).message, /Outer ring/);
  const messages = new Set();
  for (const mode of [
    "directional",
    "continuation",
    "ring",
    "corridor",
    "satellite",
    "infill",
    "redevelopment",
    "road_redevelopment",
    "demolition",
  ]) {
    ctx.urban.mode = mode;
    const next = cityAdvice(ctx);
    assert.equal(next.target, "surveyExpansion");
    messages.add(next.message);
  }
  assert.equal(messages.size, 9);
  ctx.urban.mode = "directional";
  ctx.urban.error = "The survey boundary has no room";
  assert.match(cityAdvice(ctx).message, /survey boundary has no room/);
  delete ctx.urban.error;
  ctx.city.urban.future = [
    { id: 7, area: { id: "core", name: "Second ring" }, reserved: [1, 2] },
  ];
  assert.equal(cityAdvice(ctx).target, "master-review-7");
  assert.match(cityAdvice(ctx).message, /2 reserved plots/);
  assert.match(cityAdvice(ctx).message, /Release the plan/);
  ctx.urban.mode = "satellite";
  assert.equal(cityAdvice(ctx).target, "master-review-7");
});
