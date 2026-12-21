import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { residents } from "../src/residents.ts";
import { areaLots, rectangle } from "../src/planning.ts";
import { presetRules, simulationRules } from "../src/profile-rules.ts";
import { exportBackup } from "./planning-tools.mjs";

const size = 12,
  count = 72,
  seed = 1842;
const baseUrl = process.env.PIXELCITY_BASE_URL ?? "http://localhost:5194";
const area = {
  id: "fire-area",
  name: "Industrial district",
  polygon: rectangle(-250, -250, 250, 250),
};
const kinds = new Int8Array(size * size).fill(-1);
const sites = areaLots(area, size);
for (const id of sites.slice(0, 12)) kinds[id] = 0;
for (const id of sites.slice(12, 24)) kinds[id] = 3;
const run = residents({ size, count, seed, kinds });
run.command({
  command: "initialize",
  id: "fire-fixture",
  founded: true,
  levels: Array(size * size).fill(2),
  locks: Array(size * size).fill(false),
});
const view = [44, 44, 900, 900];
// Capture a real deterministic city one tick before the hazardous industrial day.
run.advance(view, false, 21 * 3600 - 1);
assert.equal(
  run
    .command({ command: "event_state" })
    .events.filter((e) => e.kind === "fire" && e.phase === "active").length,
  0,
);
const snapshot = Buffer.from(run.snapshot());
const fixture = Buffer.from(
  JSON.stringify({
    version: 2,
    mode: "planning",
    speed: 1,
    paused: true,
    roads: [],
    seed,
    density: 86,
    limit: 5,
    zoom: 3,
    x: -100,
    y: -100,
    time: 0,
    seconds: 0,
    lots: Array.from(kinds, (kind) => ({
      kind,
      levels: 2,
      variant: 0,
      locked: false,
    })),
    planning: {
      cityId: "fire-fixture",
      areas: [area],
      selected: area.id,
      undeveloped: false,
    },
    campaignViews: {},
    mapScale: "city",
    regionSite: "neon-bay",
    profileRules: presetRules(),
    simulation: {
      count: run.inspect(view, false).count,
      data: snapshot.toString("base64"),
      hash: createHash("sha256").update(snapshot).digest("hex"),
    },
  }),
);

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  // Exercise simultaneous incidents independently of the seeded fire schedule.
  const grouped = await browser.newPage();
  await grouped.route("**/grouped-alerts", route => route.fulfill({
    contentType: "text/html",
    body: '<link rel="stylesheet" href="/style.css"><div id="planningBar"><div class="hud-status-group"></div></div>',
  }));
  await grouped.goto(`${baseUrl}/grouped-alerts`);
  const result = await grouped.evaluate(async () => {
    const { EventCenter } = await import("/src/world-events.ts");
    let inspected;
    const center = new EventCenter({ inspect: event => { inspected = event.id; } });
    const events = [1, 2, 3].map(site => ({
      kind: "fire", phase: "active", severity: site, sites: [site],
      id: `incident-${site}`, starts: 0, amount: 10,
    }));
    const city = { id: "test", founded: true, name: "Test",
      services: { incidents: [] }, world_events: { events } };
    const refresh = () => center.update(city, undefined, 1, true);
    refresh();
    const buttons = document.querySelectorAll("#worldEventTray button");
    const icon = buttons[0];
    const badge = icon.querySelector(".world-event-count");
    const count = badge.textContent;
    const severity = icon.dataset.severity;
    icon.click();
    const cards = document.querySelectorAll("#worldEventsList article");
    cards[1].querySelector(".event-inspect").click();
    icon.click();
    events.splice(1);
    refresh();
    const single = badge.hidden && document.querySelectorAll("#worldEventsList article").length === 1;
    events.pop();
    refresh();
    return [buttons.length, count, severity, cards.length, inspected, single,
      document.querySelector("#worldEventTray").hidden, document.querySelector("#worldEventsPanel").hidden];
  });
  assert.deepEqual(result, [1, "3", "3", 3, "incident-2", true, true, true]);
  await grouped.close();

  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${baseUrl}/?mode=planning&size=12`);
  await page.locator("#foundSettlement").waitFor();
  await page.setInputFiles("#file", {
    name: "event-fire.json",
    mimeType: "application/json",
    buffer: fixture,
  });
  await page.waitForFunction(
    () => document.querySelector("#areaPicker").value === "fire-area",
  );
  await page.locator("#planPause").click();
  const fireIcon = page
    .locator('#worldEventTray [data-event-kind="fire"][data-phase="active"]')
    .first();
  await fireIcon.waitFor();
  await page.waitForFunction(
    () => document.querySelector("#planPause").dataset.rate === "0",
  );
  const headerAlert = page.locator("#planningBar #worldEventsButton");
  assert(await headerAlert.isVisible());
  assert.equal(
    await headerAlert.locator("img").getAttribute("src"),
    "/ui-icons/events.png",
  );
  assert(
    Number(await headerAlert.locator(".world-event-count").textContent()) >= 1,
  );
  assert.equal(await page.locator("#worldEventsPanel").isVisible(), false);
  const tray = await page.locator("#worldEventTray").boundingBox();
  const bar = await page.locator("#planningBar").boundingBox();
  assert(tray.y >= bar.y + bar.height);
  await page.waitForFunction(() => {
    const row = document.querySelector("#worldEventTray").getBoundingClientRect();
    const button = document.querySelector("#worldEventsButton").getBoundingClientRect();
    return Math.abs(row.left + 4 - button.left) < 2 &&
      document.querySelector("#pexiAdvisor").getBoundingClientRect().top >= row.bottom;
  });
  await headerAlert.click();
  await page
    .getByRole("searchbox", { name: "Filter events" })
    .fill("building fire");
  assert.equal(await page.locator("#worldEventsList article").count(), 1);
  await page.getByRole("searchbox", { name: "Filter events" }).clear();
  await page.locator("#worldEventsPanel button", { hasText: "Close" }).click();
  await fireIcon.click();
  const fire = page.locator(
    '#worldEventsList [data-event-kind="fire"][data-phase="active"]',
  );
  await fire.waitFor();
  assert.equal(await page.locator("#worldEventsList article").count(), 1);
  assert.equal(
    await fireIcon.getAttribute("data-event-id"),
    await fire.getAttribute("data-event-id"),
  );
  const anchor = await fireIcon.boundingBox(),
    panel = await page.locator("#worldEventsPanel").boundingBox();
  assert(
    panel.y >= anchor.y + anchor.height &&
      panel.x <= anchor.x &&
      panel.x + panel.width >= anchor.x + anchor.width,
  );
  const other = page
    .locator('#worldEventTray .world-event-icon:not([data-event-kind="fire"])')
    .first();
  await other.waitFor();
  await other.click();
  assert.equal(await page.locator("#worldEventsList article").count(), 1);
  assert.equal(
    await page
      .locator("#worldEventsList article")
      .getAttribute("data-event-id"),
    await other.getAttribute("data-event-id"),
  );
  await fireIcon.click();
  await fire.getByRole("button", { name: "Inspect" }).click();
  await page.waitForFunction(
    () => {
      const { fireFlames, fireSmoke, fireSparks, fireIgnition } = document.querySelector("#world").dataset;
      return Number(fireFlames) > 0 && Number(fireSmoke) > 0 && Number(fireSparks) > 0 && Number(fireIgnition) > 0;
    },
  );
  await page.keyboard.press("h");
  await page.evaluate(() => {
    document.getElementById("in").click();
    document.getElementById("in").click();
  });
  await page.waitForSelector('#world[data-pending="0"]');
  await page.screenshot({ path: "bench/vfx-fire-close.png" });
  await page.keyboard.press("h");
  await fireIcon.click();
  await page.screenshot({ path: "bench/e1-fire-alert.png" });
  await page.locator("#worldEventsPanel button", { hasText: "Close" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => {
    const rect = document
      .querySelector('#worldEventTray [data-event-kind="fire"]')
      .getBoundingClientRect();
    const bar = document.querySelector("#planningBar").getBoundingClientRect();
    return (
      rect.width > 0 &&
      rect.left >= 0 &&
      rect.right <= innerWidth &&
      rect.top >= bar.bottom
    );
  });
  await fireIcon.click();
  assert.equal(await page.locator("#worldEventsList article").count(), 1);
  await page.screenshot({ path: "bench/e1-event-header-mobile.png" });
  await page.locator("#worldEventsPanel button", { hasText: "Close" }).click();
  await page.setViewportSize({ width: 1440, height: 960 });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportBackup(page),
  ]);
  const saved = JSON.parse(await fs.readFile(await download.path(), "utf8"));
  const restored = residents(
    {
      size,
      count: saved.simulation.count,
      seed,
      kinds: Int8Array.from(saved.lots.map((l) => l.kind)),
    },
    new Uint8Array(Buffer.from(saved.simulation.data, "base64")),
  );
  assert.equal(restored.inspect(view, false).tick, 21 * 3600);
  assert(
    restored
      .command({ command: "event_state" })
      .events.some((e) => e.kind === "fire" && e.phase === "active"),
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS E1 browser: actual seeded fire, worker pause at event tick, map focus, fire VFX and active save",
  );

  await page.locator("#pexiAutoPlay").click();
  const station = page.locator('#queueTiles [data-work="fire"]');
  await station.waitFor();
  await page.locator('#queueTiles [data-work="fire"][data-status="building"]').waitFor();
  await page.locator("#pexiAutoPause").click();
  const initial = await station.innerText();
  await page.waitForFunction(before =>
    document.querySelector('#queueTiles [data-work="fire"]')?.innerText !== before, initial);
  await station.click();
  assert.equal(await page.locator("#projectPin").getAttribute("data-project"), await station.getAttribute("data-project"));
  await page.screenshot({ path: "bench/pexi-fire-queue.png" });
  for (let day = 0; day < 3 && await station.getAttribute("data-status") !== "complete"; day++) {
    await page.locator("#nextDay").click();
    await page.waitForFunction(() => !document.querySelector("#nextDay").disabled);
    await page.waitForTimeout(400);
  }
  assert.equal(await station.count(), 1);
  assert.equal(await station.innerText(), "Done");
  assert.match(await page.locator("#queueNotice").textContent(), /Fire .* complete/);
  assert.deepEqual(errors, []);
  console.log("PASS PEXI fire station auto approval, countdown, selection and completion");

  // A second real snapshot has an active snow front already in the event registry.
  const weatherRules = presetRules();
  for (const key of Object.keys(weatherRules.events))
    weatherRules.events[key] = false;
  weatherRules.events.weather = true;
  weatherRules.buildingDamage = false;
  const weatherSeed = 1843;
  const weather = residents({ size, count, seed: weatherSeed, kinds });
  weather.setProfileRules(simulationRules(weatherRules));
  weather.setBuildingDamage(false);
  weather.command({
    command: "initialize",
    id: "weather-fixture",
    founded: true,
    levels: Array(size * size).fill(2),
    locks: Array(size * size).fill(false),
  });
  weather.advance(view, false, 1);
  assert(
    weather
      .command({ command: "event_state" })
      .events.some(
        (event) => event.kind === "snow_ice" && event.phase === "active",
      ),
  );
  const weatherSnapshot = Buffer.from(weather.snapshot());
  const weatherSave = JSON.parse(fixture.toString());
  weatherSave.seed = weatherSeed;
  weatherSave.planning.cityId = "weather-fixture";
  weatherSave.profileRules = weatherRules;
  weatherSave.simulation = {
    count: weather.inspect(view, false).count,
    data: weatherSnapshot.toString("base64"),
    hash: createHash("sha256").update(weatherSnapshot).digest("hex"),
  };
  const weatherPage = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  const weatherErrors = [];
  weatherPage.on("pageerror", (error) => weatherErrors.push(error.message));
  await weatherPage.goto(`${baseUrl}/?mode=planning&size=12`);
  await weatherPage.locator("#foundSettlement").waitFor();
  await weatherPage.setInputFiles("#file", {
    name: "event-weather.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(weatherSave)),
  });
  const snowIcon = weatherPage.locator(
    '#worldEventTray [data-event-kind="snow_ice"][data-phase="active"]',
  );
  await snowIcon.waitFor();
  await snowIcon.click();
  assert.match(
    await weatherPage.locator("#worldEventsList article").textContent(),
    /Snowfall/,
  );
  assert.match(
    await weatherPage.locator("#worldEventsList article").textContent(),
    /Road movement/,
  );
  await weatherPage.waitForFunction(
    () => Number(document.querySelector("canvas").dataset.weatherParticles) > 0,
  );
  await weatherPage.screenshot({ path: "bench/e2-snow-event-panel.png" });
  assert.deepEqual(weatherErrors, []);
  console.log(
    "PASS E2 browser: authoritative snow alert, weather metrics, selected panel and local snowfall",
  );
} finally {
  await browser.close();
}
