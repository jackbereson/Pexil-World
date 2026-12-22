import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { residents } from "../src/residents.ts";
import { areaLots, rectangle } from "../src/planning.ts";
import { pitch } from "../src/world.ts";
import { presetRules, simulationRules } from "../src/profile-rules.ts";
import { cityAdvice } from "../src/advisor.ts";
import { planForAdvice, recommendedRepairDistrict } from "../src/overview.ts";
import { buildSpec } from "../src/build-templates.ts";
import { finishTier } from "../src/surface-materials.ts";
import { AutomaticDistrictFailures, automaticAction, automaticDistrict, automaticFundingPolicy, automaticPlacementState, automaticTerritory, canAutoApprove, constructionFunds, noAutomaticPlacement } from "../src/advisor-auto.ts";

const days = Number(process.argv[2] ?? 36_500);
const output = process.argv[3] ?? "bench/advisor-long-play-result.json";
const initialSize = Number(process.argv[4] ?? 12);
let size = initialSize;
const resumePath=process.env.PEXI_RESUME;
const resumeReport=resumePath ? JSON.parse(fs.readFileSync(process.env.PEXI_RESUME_REPORT,"utf8")) : undefined;
const resumeSample=resumeReport?.samples.at(-1);
if(resumeSample)size=resumeSample.size;
const expand = process.env.PEXI_EXPAND === "1";
const stopSize=Number(process.env.PEXI_STOP_SIZE??128);
const checkpointEvery=Number(process.env.PEXI_CHECKPOINT_EVERY??60);
const checkpointPath = process.env.PEXI_CHECKPOINT;
const nextCheckpoint = checkpointPath && `${checkpointPath}.next`;
const expansions = resumeReport?.expansions ?? [];
const territoryTiers = [12, 24, 48, 64, 96, 128];
function verifyExpansion(from, to) {
  const index = territoryTiers.indexOf(from);
  if (initialSize === 12 && expand) {
    assert(index >= 0 && territoryTiers[index + 1] === to, `Skipped expansion tier: ${from} to ${to}`);
  }
}
if (initialSize === 12 && expand) {
  let previous = initialSize;
  for (const ring of expansions) {
    assert.equal(ring.from, previous);
    verifyExpansion(ring.from, ring.to);
    previous = ring.to;
  }
  assert.equal(size, previous, "Checkpoint size does not match its recorded ring history");
}
const seed = resumeReport?.seed ?? Number(process.env.PEXI_SEED ?? 1842), view = [44, 44, 200, 150];
const terrainProfile = resumeReport?.terrainProfile ?? process.env.PEXI_TERRAIN ?? "default";
let foundingSurvey = resumeReport?.foundingSurvey;
const funds = 2_000_000_000;
const kinds = new Int8Array(size * size).fill(-1);
const census = { size, count: 0, seed, kinds };
const rules = presetRules();
const native = process.env.PEXI_NATIVE_PLAYTEST;
let bridge;
async function nativeRun(executable) {
  bridge = spawn(executable, [], { stdio: ["pipe", "pipe", "inherit"], windowsHide: true });
  const replies = createInterface({ input: bridge.stdout });
  const pending = [];
  replies.on("line", line => {
    const { resolve, reject } = pending.shift();
    const result = JSON.parse(line);
    if (result.error) reject(Error(result.error));
    else resolve(result);
  });
  bridge.on("exit", code => { for (const request of pending) request.reject(Error(`Native engine stopped (${code})`)); });
  const rpc = message => new Promise((resolve, reject) => {
    pending.push({ resolve, reject });
    bridge.stdin.write(JSON.stringify(message) + "\n");
  });
  await rpc({ op: "initialize", size, seed, rules: simulationRules(rules) });
  if(resumeSample)assert((await rpc({op:"load",path:resumePath,size,count:resumeSample.residents})).valid,"Resume snapshot rejected");
  return {
    command: async command => (await rpc({ op: "command", command: { ...command, view_only: true } })).value,
    inspect: () => rpc({ op: "inspect" }),
    advance: (_view, _heat, ticks) => rpc({ op: "advance", ticks }),
    verifySnapshot: () => rpc({ op: "snapshot", path: nextCheckpoint }),
  };
}
const engine = native ? await nativeRun(native) : residents(
  { ...census, count: resumeSample?.residents ?? 0 },
  resumePath ? new Uint8Array(fs.readFileSync(resumePath)) : undefined,
);
const run = { ...engine, command: command => engine.command({ ...command, view_only: true }) };
if (!native) run.setProfileRules(simulationRules(rules));
const survey = { id: "survey", name: "Survey area", polygon: rectangle(-100, -100, 200, 200) };
const cityArea = () => {const edge=(1-size/2)*pitch;return {id:"free-placement",name:"Entire city",polygon:rectangle(edge,edge,edge+size*pitch,edge+size*pitch)};};
let entireCity=cityArea();
if(!resumeSample){
await run.command({ command: "initialize", id: "long-play", founded: false, levels: Array(size * size).fill(1), locks: Array(size * size).fill(false) });
if (process.env.PEXI_FOUND_FREE === "1") {
  const candidates = [[.24,.42],[.18,.64],[.68,.22],[.05,.1],[1.8,.2],[-1,.4]];
  if (terrainProfile !== "default") {
    for (let y=-1.5;y<=2.5;y+=.2) for(let x=-4;x<=5;x+=.2) candidates.push([x,y]);
  }
  for (const position of candidates) {
    const preview=await run.command({command:"campaign_founding_preview",body:"terra",position,budget:funds});
    if(preview.blockers.length)continue;
    if(terrainProfile === "coastal" && !(preview.water >= 12 && preview.water <= 80))continue;
    if(terrainProfile === "highland" && !(preview.water === 0 && preview.elevation_range >= 4))continue;
    if(terrainProfile === "floodplain" && !(preview.water <= 15 && preview.floodplain >= 48))continue;
    if(terrainProfile === "inland" && !(preview.water === 0 && preview.floodplain < 12 && preview.elevation_range <= 2))continue;
    foundingSurvey=preview;
    await run.command({command:"campaign_found_at",body:"terra",position,name:"Autonomous city",budget:funds,species:"human"});
    console.log("FOUNDING",JSON.stringify({terrainProfile,seed,...preview}));
    break;
  }
  assert((await run.command({command:"ui_state"})).founded,"A free founding site must be eligible");
} else await run.command({ command: "found", name: "Autonomous city", budget: funds, area: survey });
}
let selected = survey;
let lastPolicyDay = -3;
const cooldown = new Map();
const placementFailures = new Map();
const districtFailures = new AutomaticDistrictFailures();
const outcomes = resumeReport?.samples ?? [];
const approvals = Object.assign(Object.create(null),resumeSample?.approvals), blockers = Object.assign(Object.create(null),resumeSample?.blockers), stalls = Object.assign(Object.create(null),resumeSample?.stalls), idleReasons = Object.assign(Object.create(null),resumeSample?.idleReasons);
let policyChanges = resumeSample?.policyChanges??0, promotions = resumeSample?.promotions??0, checks = resumeSample?.preflightChecks??0, minimumFunds = resumeSample?.minimumFunds??funds, annual = 0, peakResidents = resumeSample?.peakResidents??0;
let lastApprovalDay = resumeSample?resumeSample.day-resumeSample.daysSinceApproval:0, longestIdle = resumeSample?.longestIdle??0, cashFailures = resumeSample?.cashFailures??0, earlyFailures = resumeSample?.earlyFailures??0;
const start = performance.now()-(resumeSample?.elapsedSeconds??0)*1000;
const intent = plan => [plan.family, plan.family === "service" ? plan.service ?? "" : "", plan.family === "utility" ? plan.utility ?? "both" : ""].join("/");
const bump = (counter, key) => counter[key] = (counter[key] ?? 0) + 1;
const state = () => run.command({ command: "ui_state" });

async function approve(city, proposal, day) {
  checks++;
  assert(canAutoApprove(city, proposal), "Attempted invalid or unfunded automatic approval");
  const updated = await run.command({ command: "approve", proposal, view_only: true });
  assert.equal(updated.committed, city.committed + proposal.cost);
  assert.equal(updated.treasury, city.treasury);
  assert(updated.treasury >= updated.committed);
  bump(approvals, proposal.directive.family + (proposal.directive.service && proposal.directive.family === "service" ? `/${proposal.directive.service}` : ""));
  longestIdle = Math.max(longestIdle, day - lastApprovalDay);
  lastApprovalDay = day;
  selected = proposal.directive.area;
  return updated;
}

async function planProject(city, plan, day, starter = false) {
  const areas = city.areas.length ? city.areas : [survey];
  let area = plan.areaId === entireCity.id ? entireCity : plan.areaId ? areas.find(a => a.id === plan.areaId) : selected;
  let surveyed = false;
  let target = plan.target ?? buildSpec(plan.family, plan.service ?? "school", plan.utility ?? "both").presets[1];
  if (plan.family === "repair") {
    const repair = recommendedRepairDistrict(city, plan.areaId ? areas.filter(a => a.id === plan.areaId) : areas, size) ?? recommendedRepairDistrict(city, [entireCity], size);
    if (!repair) return false;
    area = repair.area;
    target = repair.target;
  } else if (plan.family === "recovery" && !plan.areaId) {
    area = city.world_events?.events.find(event => event.kind === "flood" && event.area)?.area ?? entireCity;
  } else if (plan.priority === 5 && (plan.service === "fire" || plan.service === "police")) {
    const incident = city.services.incidents.find(item => item.status === "waiting" && item.kind === (plan.service === "fire" ? "fire" : "safety"));
    if (incident) area = areas.find(a => areaLots(a, size).includes(incident.site)) ?? entireCity;
  } else if (!starter && !plan.areaId && ["residential", "employment", "industry", "logistics", "service", "waste", "utility"].includes(plan.family)) {
    const failed = districtFailures.areas(intent(plan), size, day);
    const selection = automaticDistrict(city, plan, target, [selected, ...areas], size, new Int32Array(0), entireCity, failed);
    if (!selection) {
      bump(blockers, `${intent(plan)}:no eligible land`);
      if (!failed.length) placementFailures.set(intent(plan), automaticPlacementState(city));
      return false;
    }
    area = selection.area;
    target = selection.target;
    surveyed = plan.family !== "utility";
  }
  if (!area) return false;
  let starterJobs = starter ? 32 : 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    city = await state();
    const available = constructionFunds(city);
    if (!available) { cashFailures++; return false; }
    const directive = { area, family: plan.family, target, starter_jobs: starterJobs,
      service: plan.service ?? "school", utility: plan.utility === "both" ? null : plan.utility,
      budget: available, levels: plan.family === "streetscape" ? finishTier(city.strategy.stage) + 1 : plan.levels??2,
      priority: plan.priority ?? 3, private_growth: false, reserve_service: false,
      zone: [], roads: [], road_mode: 0 };
    let proposal;
    try { proposal = await run.command({ command: "assess", directive }); }
    catch (error) { bump(blockers, `${intent(plan)}:${String(error)}`); return false; }
    const fresh = await state();
    if (canAutoApprove(fresh, proposal)) { await approve(fresh, proposal, day); return true; }
    for (const reason of proposal.blockers) bump(blockers, `${intent(plan)}:${reason.replace(/\s*\(.*\)$/, "")}`);
    if (noAutomaticPlacement(proposal)) {
      if (surveyed) districtFailures.record(intent(plan), area, size, day);
      else placementFailures.set(intent(plan), automaticPlacementState(fresh));
    }
    const policy = automaticFundingPolicy(fresh, proposal);
    if (policy) {
      await run.command({ command: "policy", revision: fresh.revision, policy });
      policyChanges++;
      continue;
    }
    if (target > 1 && (proposal.cost > available || (proposal.capacity > 0 && proposal.capacity < target))) {
      target = Math.max(1, Math.min(Math.floor(target / 2), proposal.capacity || target));
      starterJobs = Math.min(starterJobs, Math.floor(target * 2 / 3));
      continue;
    }
    return false;
  }
  return false;
}

async function decide(day, city, residentCount) {
  const pending=city.territory_progress?.pending;
  if(expand && pending){
    try{
      const next=await run.command({command:"commission_territory",id:pending.id});
      assert.equal(next.size,pending.target);
      verifyExpansion(size,next.size);
      assert.equal(next.treasury,city.treasury-pending.fee);
      expansions.push({day,from:size,to:next.size,residents:residentCount,treasury:next.treasury,fee:pending.fee,starterCost:pending.starter_budget,committedAfter:next.committed});
      size=next.size;entireCity=cityArea();cooldown.clear();placementFailures.clear();districtFailures.clear();
      console.log("EXPANSION",JSON.stringify(expansions.at(-1)));
      return;
    }catch(error){
      if(error instanceof assert.AssertionError)throw error;
      bump(blockers,`territory:${String(error)}`);
      city=await state();
    }
  }
  if(expand && automaticTerritory(city)) {
    const quote=await run.command({command:"assess_territory"});
    if(quote&&!quote.blockers.length&&quote.available>=quote.fee+quote.reserve+quote.starter_budget){
      try {
        const reserved=await run.command({command:"reserve_territory",revision:quote.revision,target:quote.target});
        assert.equal(reserved.committed,city.committed+quote.fee+quote.starter_budget);
        assert.equal(reserved.treasury,city.treasury);
        const next=await run.command({command:"commission_territory",id:reserved.territory_progress.pending.id});
        assert.equal(next.size,quote.target); assert.equal(next.treasury,city.treasury-quote.fee);
        verifyExpansion(size,next.size);
        if(quote.starter_assessed)assert.equal(next.committed,city.committed+quote.starter_budget);
        size=next.size; entireCity=cityArea(); cooldown.clear();placementFailures.clear();districtFailures.clear();
        expansions.push({day,from:quote.current,to:size,residents:residentCount,treasury:next.treasury,fee:quote.fee,starterCost:quote.starter_assessed?quote.starter_budget:undefined,committedAfter:next.committed});
        console.log("EXPANSION",JSON.stringify(expansions.at(-1)));
        return;
      } catch(error) {
        if(error instanceof assert.AssertionError)throw error;
        bump(blockers,`territory:${String(error)}`);
        city=await state();
      }
    }
  }
  const advice = cityAdvice({ city, residents: residentCount, paused: false, speed: 4,
    hasArea: true, logisticsOpen: false, portfolioOpen: false, financeOpen: false, utilityOpen: false,
    followingShipment: null, editing: false, scale: "city", location: "neon-bay" });
  if (advice.promote !== undefined) {
    await run.command({ command: "prioritize", plan_id: advice.promote, priority: 5, revision: city.revision });
    promotions++;
    return;
  }
  if (advice.target === "guideStarter") {
    if (await planProject(city, { family: "residential", target: 48 }, day, true)) return;
    earlyFailures++;
    return;
  }
  const decision = automaticAction(city, advice, planForAdvice(advice, city), plan => {
    const key = intent(plan), failed = placementFailures.get(key);
    return (cooldown.get(key) ?? 0) <= day && (failed === undefined || failed !== automaticPlacementState(city));
  }, day >= lastPolicyDay + 3);
  if (decision.policy) {
    await run.command({ command: "policy", revision: city.revision, policy: decision.policy });
    policyChanges++;
    lastPolicyDay = day;
  } else if (decision.plan) {
    if (!(await planProject(city, decision.plan, day))) cooldown.set(intent(decision.plan), day + 2);
  } else if (city.plans.some(plan => plan.projects.some(project => project.status === "blocked"))) {
    for (const plan of city.plans) for (const project of plan.projects)
      if (project.status === "blocked") bump(stalls, project.reason ?? "unknown");
  } else {
    bump(idleReasons, advice.title);
  }
}

async function result(day, city, householdFunds, accounts) {
  const latest = city.strategy.history.at(-1);
  const finances = await run.command({ command: "treasury_report", days: 30 });
  const projects = city.plans.flatMap(plan => plan.projects);
  const businesses = Object.values(city.logistics.businesses);
  const totalFunds = accounts.total_funds;
  assert.equal(totalFunds, accounts.initial_total, `Unbalanced economy on day ${day}`);
  const businessFunds = businesses.reduce((sum, business) => sum + business.balance, 0);
  assert.equal(city.treasury + householdFunds + businessFunds + accounts.employers + accounts.landlords +
    accounts.shops + accounts.contractors + accounts.departed + accounts.external_suppliers +
    accounts.cargo_escrow + accounts.private_escrow + accounts.bank + accounts.grant_fund, totalFunds,
    `Incomplete cash account breakdown on day ${day}`);
  const approved = Object.values(approvals).reduce((a, b) => a + b, 0);
  return { day, size, expansion:city.expansion, year: day / 365, elapsedSeconds: Math.round((performance.now() - start) / 1000), stage: city.strategy.stage,
    residents: latest?.residents ?? 0, housing: latest?.housing ?? 0, occupied: latest?.occupied ?? 0, employed: latest?.employed ?? 0,
    fundedJobCapacity: city.job_capacity, unfundedPrivateJobs: city.unfunded_private_jobs,
    satisfaction: latest?.satisfaction ?? 0, treasury: city.treasury, committed: city.committed, available: constructionFunds(city),
    minimumFunds, peakResidents, totalFunds, approved, approvals: { ...approvals }, policyChanges, promotions, preflightChecks: checks,
    completed: projects.filter(p => p.status === "complete").length,
    pending: projects.filter(p => p.status !== "complete" && p.status !== "cancelled").length,
    blocked: projects.filter(p => p.status === "blocked").map(p => ({ work: p.work, reason: p.reason })),
    buildings: city.sites.filter(site => site.kind >= 0).length, damaged: city.sites.filter(site => site.kind >= 0 && site.condition < 80).length,
    materials: city.economy.materials, raw: city.logistics.raw, externalGoods: city.logistics.external_goods,
    businessCount: businesses.length, businessesBelowPayroll: businesses.filter(business => business.balance < 120).length,
    privateBalances: { employers: accounts.employers, landlords: accounts.landlords,
      shops: accounts.shops, contractors: accounts.contractors, departed: accounts.departed,
      businesses: businessFunds, households: householdFunds },
    otherBalances: { externalSuppliers: accounts.external_suppliers, cargoEscrow: accounts.cargo_escrow,
      privateEscrow: accounts.private_escrow, bank: accounts.bank, grantFund: accounts.grant_fund },
    waste: { stored: city.utilities.waste.stored.reduce((sum, amount) => sum + amount, 0),
      generated: city.utilities.waste.generated, disposed: city.utilities.waste.disposed, plants: Object.keys(city.utilities.waste.facilities).length },
    power: { capacity: city.utilities.power.capacity, demand: city.utilities.power.demand, delivered: city.utilities.power.delivered },
    water: { capacity: city.utilities.water.capacity, demand: city.utilities.water.demand, delivered: city.utilities.water.delivered },
    policy: city.strategy.policy, income: latest?.income ?? 0, expenses: latest?.expenses ?? 0,
    monthlyIncome: finances.income, monthlyExpenses: finances.expenses,
    shipmentRecords: accounts.shipment_records, ledgerRecords: accounts.ledger_records,
    activeCargo: accounts.active_cargo, delayedCargo: accounts.delayed_cargo?.slice(0, 3), tripSlots: accounts.trip_slots,
    householdRecords: accounts.household_records, householdBudget: accounts.household_budget, commute: accounts.commute,
    daysSinceApproval: day - lastApprovalDay, longestIdle: Math.max(longestIdle, day - lastApprovalDay),
    cashFailures, earlyFailures, blockers: { ...blockers }, stalls: { ...stalls }, idleReasons: { ...idleReasons },
    waitingIncidents: city.services.incidents.filter(incident => incident.status === "waiting" || incident.status === "responding").length,
    lastAdvice: cityAdvice({ city, residents: latest?.residents ?? 0, paused: false, speed: 4, hasArea: true,
      logisticsOpen: false, portfolioOpen: false, financeOpen: false, utilityOpen: false, followingShipment: null,
      editing: false, scale: "city", location: "neon-bay" }).title };
}

fs.mkdirSync(path.dirname(output), { recursive: true });
let city = await state();
let residentCount = resumeSample?.residents ?? 0;
try { for (let day = resumeSample?.day ?? 0; day < days; day++) {
  await decide(day, city, residentCount);
  const report = await run.advance(view, false, 3600);
  assert.equal(report.tick, (day + 1) * 3600);
  residentCount = report.count;
  city = await state();
  assert(city.treasury >= city.committed, `Treasury shortfall on day ${day + 1}`);
  const accounts = await run.command({ command: "audit_state" });
  assert.equal(accounts.total_funds, accounts.initial_total, `Unbalanced economy on day ${day + 1}`);
  minimumFunds = Math.min(minimumFunds, constructionFunds(city));
  peakResidents = Math.max(peakResidents, report.count);
  if(expand&&(day+1)%60===0)console.log("PROGRESS",JSON.stringify({day:day+1,size,residents:report.count,satisfaction:city.strategy.history.at(-1)?.satisfaction,blockers:city.expansion?.blockers}));
  if ((day + 1) % 365 === 0 || day + 1 === days || day === 29 || expansions.at(-1)?.day===day || (day+1)%checkpointEvery===0 || (expand && size===stopSize)) {
    const sample = await result(day + 1, city, report.net, accounts);
    // Save and reload checks use the exact snapshot format at year boundaries.
    if (native) {
      const saved = await run.verifySnapshot();
      sample.snapshotBytes = saved.bytes;
      assert(saved.valid, `Snapshot rejected on day ${day + 1}`);
      assert.equal((await state()).treasury, city.treasury);
    } else {
      const snapshot = run.snapshot();
      if(nextCheckpoint)fs.writeFileSync(nextCheckpoint,snapshot);
      sample.snapshotBytes = snapshot.byteLength;
      const restored = residents({ ...census, size, kinds:new Int8Array(size*size), count: report.count }, snapshot);
      assert.equal(restored.command({ command: "ui_state" }).treasury, city.treasury);
    }
    outcomes.push(sample);
    console.log(JSON.stringify(sample));
    if (day + 1 >= 365) annual++;
    const serializedReport = JSON.stringify({ engine: native ? "native engine" : "release Wasm", initialSize, size, seed, terrainProfile, foundingSurvey, daysRequested: days, elapsedYears: (day + 1) / 365, expansions, samples: outcomes }, null, 2);
    fs.writeFileSync(`${output}.next`, serializedReport);
    if (checkpointPath && fs.existsSync(checkpointPath) && fs.existsSync(output)) {
      // Keep the last validated pair if the process stops between publishing the
      // new checkpoint and its report. The simulation never resumes from a
      // partially written snapshot.
      fs.copyFileSync(checkpointPath, `${checkpointPath}.previous`);
      fs.copyFileSync(output, `${output}.previous`);
    }
    if (nextCheckpoint) fs.renameSync(nextCheckpoint, checkpointPath);
    fs.renameSync(`${output}.next`, output);
  }
  if(expand && size===stopSize) break;
} } finally { bridge?.stdin.end(); }
if (expand && stopSize === 0 && initialSize === 12 && days >= 36_500) {
  assert.equal(outcomes.at(-1)?.day, days);
  assert.equal(size, 128, "The city did not qualify for every ring during the complete run");
  assert.deepEqual(expansions.map(ring => ring.to), territoryTiers.slice(1));
}
console.log(`Completed ${outcomes.at(-1)?.day ?? 0} simulated days (${annual} checkpoints), ${checks} valid automatic approval preflights; final size ${size}.`);
