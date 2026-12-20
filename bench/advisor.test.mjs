import { test } from "node:test";
import assert from "node:assert/strict";
import { cityAdvice } from "../src/advisor.ts";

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
