import assert from "node:assert/strict";
import { test } from "node:test";
import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";
import { formatMoney } from "../src/money.ts";
import { normalizeRules, presetBudget, presetRules, simulationRules } from "../src/profile-rules.ts";
import { beforeMillennium, millennium } from "./condition-fixtures.mjs";

const view = [44, 44, 600, 600];
const size = 12;
const area = { id: "town", name: "Town", polygon: rectangle(-100, -100, 250, 250) };

function start(rules, built = false, seed = 1842) {
  const kinds = new Int8Array(size * size).fill(-1);
  if (built) kinds[65] = 3;
  const run = residents({ size, count: 0, seed, kinds });
  run.setProfileRules(simulationRules(rules));
  run.setBuildingDamage(rules.buildingDamage);
  run.command({ command: "initialize", id: "rules", founded: built, levels: Array(144).fill(1), locks: Array(144).fill(false) });
  return run;
}

test("difficulty presets and independently persisted options map to the real simulation rules", () => {
  assert.equal(presetBudget("Relaxed"), 4_000_000_000);
  assert.equal(presetBudget("Standard"), 2_000_000_000);
  assert.equal(presetBudget("Challenging"), 1_000_000_000);
  const relaxed = presetRules("Relaxed");
  const standard = presetRules();
  const challenging = presetRules("Challenging");
  const runs = [relaxed, standard, challenging].map(rules => start(rules, true));
  for (const run of runs) run.advance(view, false, 3600 * 4);
  assert.deepEqual(runs.map(run => run.command({ command: "state" }).sites[65].condition), [100, 100, 100]);
  // Same condition and clock survive snapshot replay when this profile's rules are reapplied.
  const original = runs[2];
  const kinds = new Int8Array(144).fill(-1);
  kinds[65] = 3;
  const restored = residents({ size, count: 0, seed: 1842, kinds }, original.snapshot());
  restored.setProfileRules(simulationRules(challenging));
  original.advance(view, false, 3600);
  restored.advance(view, false, 3600);
  assert.deepEqual(restored.snapshot(), original.snapshot());
  assert.equal(normalizeRules({ ...standard, events: { ...standard.events, weather: false } }).events.weather, false);
});

test("ordinary aging damages only one to three buildings per city millennium", () => {
  for (const [difficulty, expected] of [["Relaxed", 1], ["Standard", 2], ["Challenging", 3]]) {
    const kinds = new Int8Array(size * size).fill(12);
    const census = { size, count: 0, seed: 1842, kinds };
    const rules = presetRules(difficulty);
    for (const key of Object.keys(rules.events)) rules.events[key] = false;
    const initial = residents(census);
    initial.setProfileRules(simulationRules(rules));
    initial.command({ command: "initialize", id: "millennium", founded: true, levels: Array(144).fill(1), locks: Array(144).fill(false) });
    for (let day = 0; day < 120; day++) initial.advance(view, false, 3600);
    assert(initial.command({ command: "state" }).sites.every(site => site.condition === 100));
    const run = beforeMillennium(initial, census, view);
    run.setProfileRules(simulationRules(rules));
    const restored = residents(census, run.snapshot());
    restored.setProfileRules(simulationRules(rules));
    assert(run.command({ command: "state" }).sites.every(site => site.condition === 100));
    assert.equal(run.advance(view, false, 1).tick, millennium);
    restored.advance(view, false, 1);
    const conditions = run.command({ command: "state" }).sites.map(site => site.condition);
    assert.equal(conditions.filter(value => value === 75).length, expected);
    assert.equal(conditions.filter(value => value === 100).length, 144 - expected);
    assert.deepEqual(restored.snapshot(), run.snapshot());
    run.advance(view, false, 3600);
    assert.deepEqual(run.command({ command: "state" }).sites.map(site => site.condition), conditions);
    run.setBuildingDamage(false);
    const disabled = beforeMillennium(run, census, view, 2);
    disabled.setProfileRules(simulationRules(rules));
    disabled.setBuildingDamage(false);
    disabled.advance(view, false, 1);
    assert(disabled.command({ command: "state" }).sites.every(site => site.condition === 100));
  }
});

test("difficulty grants use existing finite grant funds and repeatable city progression", () => {
  const grants = [];
  for (const difficulty of ["Relaxed", "Standard", "Challenging"]) {
    const run = start(presetRules(difficulty));
    run.command({ command: "found", name: "Town", budget: 500000, area });
    const proposal = run.command({ command: "assess", directive: { area, family: "residential", target: 48, levels: 2, starter_jobs: 32, priority: 3, budget: 200000, private_growth: false, reserve_service: false, zone: [], roads: [], road_mode: 0 } });
    assert.deepEqual(proposal.blockers, []);
    run.command({ command: "approve", proposal });
    for (let day = 0; day < 12; day++) run.advance(view, false, 3600);
    const city = run.command({ command: "state" });
    const town = city.strategy.milestones.find(item => item.stage === "town");
    assert(town, difficulty);
    grants.push(town.grant);
    assert.equal(city.strategy.grant_fund + city.strategy.milestones.reduce((total, item) => total + item.grant, 0), 200000);
  }
  assert.deepEqual(grants, [37500, 25000, 12500]);
});

test("disabling natural disaster and incident groups blocks new hazards without affecting other profiles", () => {
  const enabled = presetRules("Challenging");
  const disabled = normalizeRules({ ...enabled, events: { ...enabled.events, incidents: false, disasters: false } });
  // Seed 19 has a real industrial explosion on day one. It no longer
  // takes artificial daily deterioration to produce a damage incident.
  const active = start(enabled, true, 19);
  const peaceful = start(disabled, true, 19);
  for (const run of [active, peaceful]) {
    run.advance(view, false, 3601);
  }
  assert.equal(peaceful.command({ command: "state" }).services.incidents.length, 0);
  // A separate engine retains its own rules on the same scenario and seed.
  assert(active.command({ command: "state" }).services.incidents.length > 0);
  assert.throws(() => peaceful.command({ command: "flood", area }), /disabled|enabled disasters/i);
});

test("money abbreviates billions only", () => {
  assert.equal(formatMoney(999_999_999), (999_999_999).toLocaleString());
  assert.equal(formatMoney(1_000_000_000), "1 B");
  assert.equal(formatMoney(2_000_000_000), "2 B");
  assert.equal(formatMoney(-2_750_000_000), (-2.75).toLocaleString() + " B");
});

test("founding validates the cap and preserves the full treasury above 32 bits", () => {
  const run = start(presetRules());
  const found = budget => run.command({ command: "found", name: "Town", budget, area });
  assert.throws(() => found(10_000_000_001));
  assert.equal(run.command({ command: "state" }).treasury, 0);
  found(10_000_000_000);
  assert.equal(run.command({ command: "state" }).treasury, 10_000_000_000);
});
