import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";
import { presetRules, simulationRules } from "../src/profile-rules.ts";
import { exportBackup } from "./planning-tools.mjs";

const size = 12,
  seed = 19,
  count = 72,
  origin = 53,
  tick = 3600;
const area = {
  id: "blast-area",
  name: "Industrial district",
  polygon: rectangle(-100, -150, 150, 100),
};
const kinds = new Int8Array(size * size).fill(-1);
for (const site of [
  40, 41, 42, 52, 53, 54, 64, 65, 66, 55, 56, 67, 68, 76, 77, 90, 91,
])
  kinds[site] = site === origin ? 3 : site % 2;
const rules = presetRules();
for (const key of Object.keys(rules.events)) rules.events[key] = false;
rules.events.incidents = true;
const census = { size, seed, count, kinds };
const view = [44, 44, 600, 600];
const run = residents(census);
run.setProfileRules(simulationRules(rules));
run.command({
  command: "initialize",
  id: "blast-fixture",
  founded: true,
  levels: Array(size * size).fill(2),
  locks: Array(size * size).fill(false),
});
run.advance(view, false, tick - 1);
const before = run.snapshot();
assert(
  !run
    .command({ command: "event_state" })
    .events.some((e) => e.kind === "industrial_explosion"),
);
function fixture(simulation, seconds = 0) {
  const bytes = Buffer.from(simulation.snapshot());
  const state = simulation.inspect(view, false);
  const fixtureArea = { ...area, id: `${area.id}-${state.tick}` };
  return {
    version: 2,
    mode: "planning",
    speed: 1,
    paused: true,
    roads: [],
    seed,
    density: 86,
    limit: 5,
    zoom: 6,
    x: 25,
    y: -25,
    time: 0,
    seconds,
    lots: Array.from(kinds, (kind) => ({
      kind,
      levels: 2,
      variant: 0,
      locked: false,
    })),
    planning: {
      cityId: "blast-fixture",
      areas: [fixtureArea],
      selected: fixtureArea.id,
      undeveloped: false,
    },
    campaignViews: {},
    mapScale: "city",
    regionSite: "neon-bay",
    profileRules: rules,
    simulation: {
      count: state.count,
      data: bytes.toString("base64"),
      hash: createHash("sha256").update(bytes).digest("hex"),
    },
  };
}
const beforeFixture = fixture(run);
run.advance(view, false, 2);
const report = run.command({ command: "event_state" });
const blast = report.events.find((e) => e.kind === "industrial_explosion");
assert(
  blast &&
    blast.phase === "active" &&
    blast.sites[0] === origin &&
    blast.condition_loss > 55 &&
    blast.affected === 9,
);
assert(
  report.events.some(
    (e) =>
      e.kind === "fire" && e.starts === blast.starts && e.sites[0] === origin,
  ),
);
const restored = residents(
  { ...census, count: beforeFixture.simulation.count },
  before,
);
restored.setProfileRules(simulationRules(rules));
restored.advance(view, false, 2);
assert.deepEqual(restored.command({ command: "event_state" }), report);
assert.deepEqual(restored.snapshot(), run.snapshot());
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  const base = process.env.PIXELCITY_BASE_URL ?? "http://localhost:5194";
  await page.goto(`${base}/?mode=planning&size=12`);
  await page.locator("#foundSettlement").waitFor();
  async function load(save) {
    await page.setInputFiles("#file", {
      name: "industrial-explosion.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(save)),
    });
    await page.waitForFunction(
      (selected) => document.querySelector("#areaPicker").value === selected,
      save.planning.selected,
    );
  }
  await load(beforeFixture);
  await page.locator("#planPause").click();
  const icon = page
    .locator(
      '#worldEventTray [data-event-kind="industrial_explosion"][data-phase="active"]',
    )
    .first();
  await icon.waitFor();
  await page.waitForFunction(
    () => document.querySelector("#planPause").dataset.rate === "0",
  );
  await icon.click();
  const panel = page.locator(
    '#worldEventsList [data-event-kind="industrial_explosion"]',
  );
  assert.match(
    await page.locator("#worldEventsPanel").textContent(),
    /Industrial explosion/i,
  );
  assert.match(await panel.textContent(), /Affected buildings/);
  assert.match(await panel.textContent(), /Condition lost/);
  assert.match(await panel.textContent(), /Secondary fire/);
  await panel.getByRole("button", { name: "Fire services" }).click();
  await page.locator("#servicesPanel").waitFor();
  await icon.click();
  await panel.getByRole("button", { name: "Inspect" }).click();
  await page.waitForFunction(() => {
    const d = document.querySelector("#world").dataset;
    return (
      Number(d.explosionFireball) > 0 &&
      Number(d.explosionSmoke) > 0 &&
      Number(d.explosionSparks) > 0 &&
      Number(d.explosionDebris) > 0 &&
      Number(d.destroyedBuildings) > 0 &&
      d.destructionPhysics === "ready" &&
      d.explosionShockwave === "true"
    );
  });
  await page.keyboard.press("h");
  await page.evaluate(() => {
    document.getElementById("in").click();
    document.getElementById("in").click();
  });
  await page.waitForSelector('#world[data-pending="0"]');
  await page.mouse.move(1590, 55);
  await page.waitForTimeout(400);
  await page.screenshot({ path: "bench/industrial-explosion-impact.png" });
  await page.keyboard.press("h");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportBackup(page),
  ]);
  const saved = JSON.parse(await fs.readFile(await download.path(), "utf8"));
  const replay = residents(
    {
      size,
      seed,
      count: saved.simulation.count,
      kinds: Int8Array.from(saved.lots.map((l) => l.kind)),
    },
    new Uint8Array(Buffer.from(saved.simulation.data, "base64")),
  );
  assert.equal(
    replay
      .command({ command: "event_state" })
      .events.filter((e) => e.kind === "industrial_explosion").length,
    1,
  );
  assert.equal(
    replay
      .command({ command: "event_state" })
      .events.find((e) => e.kind === "industrial_explosion").condition_loss,
    blast.condition_loss,
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await page.waitForFunction(() => {
    const d = document.querySelector("#world").dataset;
    return (
      d.explosionFireball === "0" &&
      d.explosionDebris === "0" &&
      Number(d.explosionRubble) > 0 &&
      d.explosionShockwave === "false"
    );
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await page.waitForFunction(
    () =>
      Number(document.querySelector("#world").dataset.explosionFireball) > 0,
  );
  run.advance(view, false, 4);
  await load(fixture(run, 0.5));
  await page.waitForFunction(
    () =>
      Number(document.querySelector("#world").dataset.explosionFireball) > 0,
  );
  await page.keyboard.press("h");
  await page.waitForSelector('#world[data-pending="0"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: "bench/industrial-explosion-fireball.png" });
  await page.keyboard.press("h");
  run.advance(view, false, 16);
  await load(fixture(run, 2.1));
  await page.waitForFunction(() => {
    const d = document.querySelector("#world").dataset;
    return (
      d.explosionFireball === "0" &&
      d.explosionShockwave === "false" &&
      Number(d.explosionSmoke) > 0 &&
      d.destructionPhysics === "ready" &&
      Number(d.explosionDebris) > 0
    );
  });
  await page.keyboard.press("h");
  await page.waitForSelector('#world[data-pending="0"]');
  await page.waitForTimeout(250);
  await page.screenshot({ path: "bench/industrial-explosion-smoke.png" });
  await page.keyboard.press("h");
  run.advance(view, false, 65);
  await load(fixture(run, 7));
  await page.waitForFunction(() => {
    const d = document.querySelector("#world").dataset;
    return (
      d.explosionFireball === "0" &&
      d.explosionShockwave === "false" &&
      Number(d.fireFlames) > 0 &&
      d.destructionPhysics === "ready" &&
      Number(d.destroyedBuildings) > 0 &&
      d.explosionDebris === "0" &&
      Number(d.explosionRubble) > 0
    );
  });
  await page.keyboard.press("h");
  await page.waitForSelector('#world[data-pending="0"]');
  await page.waitForTimeout(250);
  await page.screenshot({ path: "bench/industrial-explosion-aftermath.png" });
  await page.keyboard.press("h");
  // The normal damage preference restores authoritative condition; importing
  // that state must replace the damaged mesh and discard all settled bodies.
  run.setBuildingDamage(false);
  rules.buildingDamage = false;
  run.advance(view, false, 1);
  await load(fixture(run, 7.1));
  await page.waitForSelector('#world[data-pending="0"]');
  await page.waitForFunction(() => {
    const d = document.querySelector("#world").dataset;
    return (
      d.destroyedBuildings === "0" &&
      d.explosionRubble === "0" &&
      d.explosionDebris === "0"
    );
  });
  assert.deepEqual(errors, []);
  console.log(
    `PASS industrial explosion: ${blast.affected} parcels, ${blast.condition_loss} actual condition points, critical pause, fireball/shockwave/smoke/debris, fractured buildings, rigid-body debris and persistent rubble across saves`,
  );
} finally {
  await browser.close();
}
