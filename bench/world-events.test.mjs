import assert from "node:assert/strict";
import { test } from "node:test";
import { residents } from "../src/residents.ts";
import { presetRules, simulationRules } from "../src/profile-rules.ts";

const view = [44, 44, 600, 600];
const size = 12;
const kinds = new Int8Array(size * size).fill(-1);
kinds[44] = 0;
const census = { size, count: 0, seed: 3, kinds };
const ruleSet = (weather) => {
  const rules = presetRules();
  for (const key of Object.keys(rules.events)) rules.events[key] = false;
  rules.events.weather = weather;
  rules.buildingDamage = false;
  return rules;
};
function start(weather) {
  const run = residents(census);
  const rules = ruleSet(weather);
  run.setProfileRules(simulationRules(rules));
  run.setBuildingDamage(false);
  run.command({
    command: "initialize",
    id: "weather-city",
    founded: true,
    levels: Array(144).fill(2),
    locks: Array(144).fill(false),
  });
  run.advance(view, false, 1);
  return run;
}

test("E2 cold weather uses actual network demand, respects its profile gate and replays daily forecasts", () => {
  const weather = start(true),
    control = start(false);
  const live = weather.command({ command: "state" }),
    dry = control.command({ command: "state" });
  assert(
    live.world_events.events.some(
      (event) => event.kind === "cold_spell" && event.phase === "active",
    ),
  );
  assert(!dry.world_events.events.some((event) => event.kind === "cold_spell"));
  assert.equal(
    live.utilities.power.demand,
    Math.ceil(dry.utilities.power.demand * 1.2),
  );
  assert.equal(live.utilities.water.demand, dry.utilities.water.demand);
  assert.equal(live.sites[44].condition, 100);
  const restored = residents(census, weather.snapshot());
  restored.setProfileRules(simulationRules(ruleSet(true)));
  restored.setBuildingDamage(false);
  weather.advance(view, false, 3600 * 4);
  restored.advance(view, false, 3600 * 4);
  assert.deepEqual(
    restored.command({ command: "event_state" }),
    weather.command({ command: "event_state" }),
  );
  assert.deepEqual(restored.snapshot(), weather.snapshot());
});
