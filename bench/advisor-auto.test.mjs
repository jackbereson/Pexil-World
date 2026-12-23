import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import { areaLots, rectangle } from "../src/planning.ts";
import { AutomaticDistrictFailures, automaticAction, automaticDevelopment, automaticDevelopmentPolicy, automaticDistrict, automaticFundingPolicy, automaticPlacementState, canAutoApprove } from "../src/advisor-auto.ts";
import { pitch } from "../src/world.ts";

function cityWithFunds(budget, size = 32) {
  const run = residents({ size, count: 0, seed: 1842, kinds: new Int8Array(size * size).fill(-1) });
  const area = { id: "survey", name: "Survey", polygon: rectangle(-100, -100, 250, 250) };
  run.command({ command: "initialize", id: "auto-budget", founded: false, levels: Array(size * size).fill(1), locks: Array(size * size).fill(false) });
  run.command({ command: "found", name: "Budget test", budget, area });
  const directive = { area, family: "residential", target: 120, starter_jobs: 0, levels: 2, budget: 2_000_000,
    priority: 3, private_growth: false, reserve_service: false, zone: [], roads: [], road_mode: 0 };
  return { run, directive };
}

test("Auto cannot approve an unfunded plan or spend already committed funds", () => {
  const { run, directive } = cityWithFunds(100_000);
  const city = run.command({ command: "state" });
  const proposal = run.command({ command: "assess", directive: { ...directive, target: 360 } });
  assert(proposal.cost > city.treasury);
  assert.equal(canAutoApprove(city, proposal), false);
  assert.equal(automaticFundingPolicy(city, proposal), undefined);
  assert.equal(run.command({ command: "state" }).committed, 0);
});

test("PEXI mutation responses omit the unbounded detailed ledger and preserve the commitment", () => {
  const { run, directive } = cityWithFunds(2_000_000);
  const proposal = run.command({ command: "assess", directive });
  const compact = run.command({ command: "approve", proposal, view_only: true });
  assert.equal(compact.committed, proposal.cost);
  assert.equal(compact.economy.ledger, undefined);
  const full = run.command({ command: "state" });
  assert.equal(full.committed, compact.committed);
  assert(Array.isArray(full.economy.ledger));
});

test("Auto reallocates actual funds through policy, reassesses and reserves the exact cost once", () => {
  const { run, directive } = cityWithFunds(2_000_000);
  let city = run.command({ command: "state" });
  city = run.command({ command: "policy", revision: city.revision, policy: { ...city.strategy.policy, allocation_enabled: true, allocations: [0, 100, 0, 0] } });
  const blocked = run.command({ command: "assess", directive });
  assert.equal(canAutoApprove(city, blocked), false);
  const policy = automaticFundingPolicy(city, blocked);
  assert(policy);
  assert.equal(policy.allocations.reduce((sum, share) => sum + share, 0), 100);
  city = run.command({ command: "policy", revision: city.revision, policy });
  const proposal = run.command({ command: "assess", directive });
  assert(canAutoApprove(city, proposal));
  const approved = run.command({ command: "approve", proposal });
  assert.equal(approved.committed, proposal.cost);
  assert.equal(approved.treasury, city.treasury);
  assert.equal(canAutoApprove(approved, proposal), false);
});

test("A recurring emergency does not prevent Auto from assessing repairs and available housing", () => {
  const { run } = cityWithFunds(2_000_000);
  const city = run.command({ command: "ui_state" });
  city.strategy.stage = "city";
  city.strategy.history.push({ residents: 350, employed: 175, housing: 384, occupied: 175, satisfaction: 80 });
  city.job_capacity = 175;
  city.services.incidents.push({ kind: "fire", status: "waiting", site: 0 });
  city.sites[0].kind = 0;
  city.sites[0].condition = 70;
  const advice = { title: "Check emergency coverage", target: "servicesTool" };
  assert.equal(automaticAction(city, advice, undefined, () => true, false).plan?.family, "repair");
  city.sites[0].condition = 100;
  city.utilities.waste.facilities[1] = { site: 1, capacity: 1000, stock: 0, processed: 0 };
  assert.equal(automaticDevelopment(city)?.family, "employment");
  for (const site of city.sites) site.kind = 0;
  assert.equal(automaticAction(city, advice, { family: "employment" }, () => true, false).plan, undefined);
});

test("Capital preparation prioritizes funded larger blocks at the earned high density",()=>{
  const {run}=cityWithFunds(2_000_000_000);
  const city=run.command({command:"ui_state"});
  city.size=96;
  city.strategy.stage="megacity";
  city.expansion={target:128,required_residents:6000,required_satisfaction:65};
  city.strategy.history.push({residents:5200,employed:2600,housing:2600,occupied:2600,satisfaction:75});
  city.utilities.waste.facilities[1]={site:1,capacity:10000,stock:0,processed:0};
  city.services.facilities[0]={kind:"school",staffed_capacity:100};
  city.services.facilities[1]={kind:"clinic",staffed_capacity:100};
  const decision=automaticAction(city,{title:"Provide education",target:"servicesTool"},{family:"service",service:"school",target:100},()=>true,false);
  assert.equal(decision.plan.family,"residential");
  assert.equal(decision.plan.levels,4);
  assert.equal(decision.plan.target,192);
});

test("Auto reserves waste treatment headroom before households fill commissioned homes", () => {
  const { run } = cityWithFunds(2_000_000);
  const city = run.command({ command: "ui_state" });
  city.strategy.stage = "city";
  city.strategy.history.push({ residents: 96, employed: 48, housing: 144, occupied: 48, satisfaction: 80 });
  city.utilities.waste.facilities[1] = { site: 1, capacity: 120, stock: 0, processed: 0 };
  const decision = automaticAction(city, { title: "Build additional homes", target: "buildHomes" },
    { family: "residential" }, () => true, false);
  assert.equal(decision.plan?.family, "waste");
  assert(decision.plan.target >= Math.ceil(288 * 1.15) - 120);
});

test("Auto targets the district with actual utility shortages instead of the last selected area", () => {
  const { run, directive } = cityWithFunds(2_000_000);
  const city = run.command({ command: "ui_state" }), size = 32;
  const deficit = 27 * size + 25;
  const edge = (1 - size / 2) * pitch;
  const whole = { id: "free-placement", name: "Entire city", polygon: rectangle(edge, edge, edge + size * pitch, edge + size * pitch) };
  city.utilities.coverage[deficit] = { power: 0, power_demand: 200, water: 20, water_demand: 20 };
  assert(!areaLots(directive.area, size).includes(deficit));
  const selection = automaticDistrict(city, { family: "utility", utility: "power" }, 200, [directive.area], size, new Int32Array(0), whole);
  assert(selection);
  assert(areaLots(selection.area, size).includes(deficit));
  assert(selection.target >= 230);
});

test("Auto recovers a blocked building with no live utility demand and waits for the funded reinforcement", () => {
  const { run, directive } = cityWithFunds(2_000_000);
  const city = run.command({ command: "ui_state" });
  const size = 32, site = 27 * size + 25, edge = (1 - size / 2) * pitch;
  const whole = { id: "free-placement", name: "Entire city", polygon: rectangle(edge, edge, edge + size * pitch, edge + size * pitch) };
  const blocked = { site, work: "school", status: "blocked", reason: "Power or water service unavailable" };
  city.plans.push({ directive, projects: [blocked] });
  assert.equal(city.utilities.coverage[site].power_demand, 0);
  const advice = { title: "Check the blocked site", target: "planPortfolio" };
  const action = automaticAction(city, advice, undefined, () => true, false);
  assert.equal(action.plan.family, "utility");
  const selection = automaticDistrict(city, action.plan, 100, [directive.area], size, new Int32Array(0), whole);
  assert(areaLots(selection.area, size).includes(site));
  city.plans.push({ directive, projects: [{ site, work: "utilities", status: "queued", reason: null }] });
  assert.equal(automaticAction(city, advice, action.plan, () => true, false).plan, undefined);
});

test("Auto responds to a sustained annual operating deficit before the city runs out of funds", () => {
  const { run } = cityWithFunds(2_000_000);
  const city = run.command({ command: "ui_state" });
  city.strategy.history = Array.from({ length: 365 }, () => ({ residents: 96, housing: 48, occupied: 48,
    employed: 48, satisfaction: 80, income: 100, expenses: 1000 }));
  city.strategy.forecast_30_days = 1_900_000;
  assert.equal(automaticDevelopmentPolicy(city)?.tax_rate, city.strategy.policy.tax_rate + 2);
});

test("Auto reviews tax relief monthly after sustained affordable operations", () => {
  const { run } = cityWithFunds(2_000_000);
  const city = run.command({ command: "ui_state" });
  city.strategy.policy.tax_rate = 30;
  city.strategy.forecast_30_days = 2_000_000;
  city.strategy.history = Array.from({ length: 365 }, (_, i) => ({ tick: (i + 26) * 3600,
    residents: 96, housing: 48, occupied: 48, employed: 48, satisfaction: 80,
    service_percent: 100, debt: 0, income: 1000, expenses: 950 }));
  assert.equal(automaticDevelopmentPolicy(city)?.tax_rate, 29);
  city.strategy.history.at(-1).tick += 3600;
  assert.equal(automaticDevelopmentPolicy(city)?.tax_rate, 30);
  city.strategy.history.at(-1).tick -= 3600;
  city.treasury = 300_000;
  assert.equal(automaticDevelopmentPolicy(city)?.tax_rate, 30);
});

test("Auto responds to an emerging quarterly deficit before the annual history turns negative", () => {
  const { run } = cityWithFunds(2_000_000);
  const city = run.command({ command: "ui_state" });
  city.strategy.policy.tax_rate = 20;
  city.strategy.forecast_30_days = 1_900_000;
  city.strategy.history = Array.from({ length: 365 }, (_, i) => ({ tick: (i + 26) * 3600,
    residents: 96, housing: 48, occupied: 48, employed: 48, satisfaction: 80,
    service_percent: 100, debt: 0, income: 1000, expenses: i < 275 ? 600 : 1500 }));
  assert.equal(automaticDevelopmentPolicy(city)?.tax_rate, 21);
  city.strategy.history.at(-1).tick += 3600;
  assert.notEqual(automaticDevelopmentPolicy(city)?.tax_rate, 21);
});

test("Auto surveys a different district when the selected area cannot fit building and utility work", () => {
  const { run } = cityWithFunds(2_000_000);
  const city = run.command({ command: "ui_state" }), size = 32, edge = (1 - size / 2) * pitch;
  const single = { id: "single", name: "Single plot", polygon: rectangle(edge, edge, edge + pitch, edge + pitch) };
  const whole = { id: "free-placement", name: "Entire city", polygon: rectangle(edge, edge, edge + size * pitch, edge + size * pitch) };
  const selection = automaticDistrict(city, { family: "waste" }, 150, [single], size, new Int32Array(0), whole);
  assert(selection);
  assert.notEqual(selection.area.id, single.id);
  const previous = automaticPlacementState(city);
  city.revision++;
  assert.equal(automaticPlacementState(city), previous);
  city.sites[0].kind = 10;
  assert.notEqual(automaticPlacementState(city), previous);
});

test("Auto surveys new waste treatment around the actual growing refuse backlog", () => {
  const { run, directive } = cityWithFunds(2_000_000);
  const city = run.command({ command: "ui_state" }), size = 32, edge = (1 - size / 2) * pitch;
  const hotspot = 26 * size + 25;
  city.sites[hotspot].kind = 0;
  city.utilities.waste.stored[hotspot] = 2400;
  const whole = { id: "free-placement", name: "Entire city", polygon: rectangle(edge, edge, edge + size * pitch, edge + size * pitch) };
  const selection = automaticDistrict(city, { family: "waste" }, 300, [directive.area], size, new Int32Array(0), whole);
  assert(selection);
  assert(areaLots(selection.area, size).includes(hotspot));
  assert.notEqual(selection.area.id, directive.area.id);
});

test("Auto surveys a different neighborhood after a rejected park proposal", () => {
  const { run, directive } = cityWithFunds(2_000_000);
  const city = run.command({ command: "ui_state" }), size = 32, edge = (1 - size / 2) * pitch;
  const hotspot = 26 * size + 25;
  city.sites[hotspot].kind = 0;
  city.sites[hotspot].levels = 4;
  city.residents_by_site[hotspot] = 24;
  city.services.fields[hotspot].satisfaction = 40;
  city.services.fields[hotspot].amenity = 80;
  const vacant = 5 * size + 5;
  city.sites[vacant].kind = 0;
  city.sites[vacant].levels = 7;
  assert.equal(city.residents_by_site[vacant], 0);
  const whole = { id: "free-placement", name: "Entire city", polygon: rectangle(edge, edge, edge + size * pitch, edge + size * pitch) };
  const plan = { family: "service", service: "park" };
  const first = automaticDistrict(city, plan, 100, [directive.area], size, new Int32Array(0), whole);
  assert(first);
  assert(areaLots(first.area, size).includes(hotspot));
  assert(!areaLots(first.area, size).includes(vacant));
  const failures = new AutomaticDistrictFailures();
  failures.record("park", first.area, size, 10);
  const second = automaticDistrict(city, plan, 100, [directive.area], size, new Int32Array(0), whole, failures.areas("park", size, 12));
  assert(second);
  assert.notEqual(second.area.id, first.area.id);
  const secondCenter = Number(second.area.id.split("-").at(-1));
  assert(!areaLots(first.area, size).includes(secondCenter));
  assert.deepEqual(failures.areas("park", size, 40), []);
});

test("Mature-city optional amenities use real commissioned parcel entrances", () => {
  const size = 128, edge = (1 - size / 2) * pitch;
  const { run, directive } = cityWithFunds(2_000_000, size);
  const starter = run.command({ command: "assess", directive: { ...directive, target: 48, starter_jobs: 32 } });
  assert.deepEqual(starter.blockers, []);
  run.command({ command: "approve", proposal: starter });
  for (let day = 0; day < 12; day++) run.advance([44, 44, 240, 145], false, 3600);
  const city = run.command({ command: "ui_state" });
  assert.equal(city.road_access.length, size * size);
  assert(city.road_access.some(Boolean));
  assert(city.road_access.some(access => !access));
  const whole = { id: "free-placement", name: "Entire city", polygon: rectangle(edge, edge, edge + size * pitch, edge + size * pitch) };
  // Stress the survey with high demand near a disconnected vacant parcel.
  const disconnected = 20 * size + 20;
  assert.equal(city.road_access[disconnected], false);
  city.residents_by_site[disconnected] = 1000;
  city.services.fields[disconnected].satisfaction = 0;
  const plan = { family: "service", service: "park", priority: 4 };
  const selection = automaticDistrict(city, plan, 100, [], size, new Int32Array(0), whole);
  assert(selection);
  const center = Number(selection.area.id.split("-").at(-1));
  assert.equal(city.road_access[center], true);
  const proposal = run.command({ command: "assess", directive: { ...directive, area: selection.area, family: "service", service: "park", target: 100, starter_jobs: 0, priority: 4 } });
  assert(canAutoApprove(city, proposal), proposal.blockers.join(" · "));
});

test("Auto places employment near occupied districts with unmet funded job capacity", () => {
  const { run, directive } = cityWithFunds(2_000_000);
  const city = run.command({ command: "ui_state" }), size = 32, edge = (1 - size / 2) * pitch;
  // Existing homes in a remote district have genuine job demand.
  const home = 26 * size + 25;
  city.sites[home].kind = 0;
  city.residents_by_site[home] = 96;
  city.strategy.history.push({ residents: 96, employed: 32, housing: 48, occupied: 48, satisfaction: 55 });
  const whole = { id: "free-placement", name: "Entire city", polygon: rectangle(edge, edge, edge + size * pitch, edge + size * pitch) };
  const plan = { family: "employment", levels: 2 };
  const selection = automaticDistrict(city, plan, 64, [directive.area], size, new Int32Array(0), whole);
  assert(selection);
  assert(areaLots(selection.area, size).some(id => Math.abs(id % size - home % size) + Math.abs(Math.floor(id / size) - Math.floor(home / size)) <= 4));
  assert.notEqual(selection.area.id, directive.area.id);
});

test("Auto surveys clinical care near actual occupied homes with poor health", () => {
  const { run, directive } = cityWithFunds(2_000_000);
  const city = run.command({ command: "ui_state" }), size = 32, edge = (1 - size / 2) * pitch;
  const home = 26 * size + 25;
  city.sites[home].kind = 0;
  city.residents_by_site[home] = 48;
  city.services.fields[home].health = 30;
  city.services.fields[home].clinic_access = false;
  const whole = { id: "free-placement", name: "Entire city", polygon: rectangle(edge, edge, edge + size * pitch, edge + size * pitch) };
  const selection = automaticDistrict(city, { family: "service", service: "clinic" }, 60, [directive.area], size, new Int32Array(0), whole);
  assert(selection);
  assert(areaLots(selection.area, size).includes(home));
});

test("Auto addresses local safety when useful park amenity is already saturated", () => {
  const { run } = cityWithFunds(2_000_000);
  const city = run.command({ command: "ui_state" });
  city.size = 96;
  city.strategy.stage = "megacity";
  city.expansion = { target: 128, required_residents: 6000, required_satisfaction: 65 };
  city.strategy.history.push({ residents: 6400, employed: 3200, housing: 3500, occupied: 3200, satisfaction: 60, expenses: 100, income: 100 });
  city.residents_by_site[0] = 6400;
  Object.assign(city.services.fields[0], { amenity: 100, safety: 0, satisfaction: 60, health: 90, clinic_access: true, school_access: true });
  city.utilities.waste.facilities[1] = { site: 1, capacity: 10000, stock: 0, processed: 0 };
  const plan = automaticDevelopment(city);
  assert.equal(plan?.service, "police");
  assert.equal(plan?.target, 24);
});

test("Auto waits for existing unfunded commercial posts before purchasing more", () => {
  const { run } = cityWithFunds(2_000_000);
  const city = run.command({ command: "ui_state" });
  city.strategy.stage = "town";
  city.strategy.history.push({ residents: 96, employed: 48, housing: 100, occupied: 48, satisfaction: 80 });
  city.job_capacity = 48;
  city.unfunded_private_jobs = 64;
  city.utilities.waste.facilities[1] = { site: 1, capacity: 1000, stock: 0, processed: 0 };
  const decision = automaticAction(city, { title: "Build jobs", target: "buildJobs" },
    { family: "employment" }, () => true, false);
  assert.notEqual(decision.plan?.family, "employment");
  assert.notEqual(automaticDevelopment(city)?.family, "employment");
});

test("A fully occupied Capital with funded vacancies builds homes before optional amenity surveys", () => {
  const { run } = cityWithFunds(2_000_000, 128);
  const city = run.command({ command: "ui_state" });
  city.strategy.stage = "capital";
  city.strategy.history.push({ residents: 10000, employed: 7000, housing: 5000, occupied: 5000, satisfaction: 66 });
  city.job_capacity = 8000;
  city.utilities.waste.facilities[1] = { site: 1, capacity: 20000, stock: 0, processed: 0 };
  city.residents_by_site[10] = 10000;
  city.services.fields[10].satisfaction = 66;
  city.services.fields[10].amenity = 55;
  city.services.fields[10].health = 90;
  assert.equal(automaticDevelopment(city)?.family, "residential");
  city.job_capacity = 7000;
  assert.equal(automaticDevelopment(city)?.service, "park");
});

test("A failed large-city waste survey widens its catchment before choosing a distant site", () => {
  const size = 128, { run, directive } = cityWithFunds(2_000_000, size);
  const city = run.command({ command: "ui_state" }), edge = (1 - size / 2) * pitch;
  const hotspot = 64 * size + 64;
  city.sites[hotspot].kind = 0;
  city.utilities.waste.stored[hotspot] = 1000;
  const whole = { id: "free-placement", name: "Entire city", polygon: rectangle(edge, edge, edge + size * pitch, edge + size * pitch) };
  const plan = { family: "waste" };
  const first = automaticDistrict(city, plan, 130, [directive.area], size, new Int32Array(0), whole);
  const retry = automaticDistrict(city, plan, 130, [directive.area], size, new Int32Array(0), whole, [first.area]);
  assert(retry.area.id.startsWith("auto-waste-wide-"));
  assert(areaLots(retry.area, size).length > areaLots(first.area, size).length);
  assert(areaLots(retry.area, size).includes(hotspot));
});
