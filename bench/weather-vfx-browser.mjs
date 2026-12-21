import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { residents } from "../src/residents.ts";
import { areaLots, rectangle } from "../src/planning.ts";
import { presetRules, simulationRules } from "../src/profile-rules.ts";
const size = 12,
  count = 72;
const area = {
  id: "vfx-area",
  name: "Weather district",
  polygon: rectangle(-250, -250, 250, 250),
};
const kinds = new Int8Array(size * size).fill(-1);
for (const [i, id] of areaLots(area, size).entries())
  if (i % 3 !== 0) kinds[id] = i % 3 === 1 ? 0 : 1;
const view = [44, 44, 900, 900];
function weatherFixture(seed, day, expected, zoom = 6) {
  const run = residents({ size, count, seed, kinds });
  const rules = presetRules();
  for (const k of Object.keys(rules.events)) rules.events[k] = false;
  rules.events.weather = expected !== "";
  rules.buildingDamage = false;
  run.setProfileRules(simulationRules(rules));
  run.setBuildingDamage(false);
  run.command({
    command: "initialize",
    id: "vfx-fixture",
    founded: true,
    levels: Array(size * size).fill(2),
    locks: Array(size * size).fill(false),
  });
  run.advance(view, false, day * 3600 + 1);
  const active = run
    .command({ command: "event_state" })
    .events.filter((e) => e.phase === "active");
  if (expected)
    assert(
      active.some((e) => e.kind === expected),
      `Expected ${expected}`,
    );
  if (expected === "clear_weather")
    assert(
      active.some((e) => e.kind === "smog"),
      "Clear-weather fixture has observed smog",
    );
  const snapshot = Buffer.from(run.snapshot());
  return {
    version: 2,
    mode: "planning",
    speed: 1,
    paused: true,
    roads: [],
    seed,
    density: 86,
    limit: 5,
    zoom,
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
      cityId: "vfx-fixture",
      areas: [area],
      selected: area.id,
      undeveloped: false,
    },
    campaignViews: {},
    mapScale: "city",
    regionSite: "neon-bay",
    profileRules: rules,
    simulation: {
      count: run.inspect(view, false).count,
      data: snapshot.toString("base64"),
      hash: createHash("sha256").update(snapshot).digest("hex"),
    },
  };
}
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
  const baseUrl = process.env.PIXELCITY_BASE_URL ?? "http://localhost:5194";
  await page.goto(`${baseUrl}/?mode=planning&size=12`);
  await page.locator("#foundSettlement").waitFor();
  const fixture = weatherFixture(2, 0, "light_rain");
  async function load(fixture, kind, expectedParticles = true) {
    await page.setInputFiles("#file", {
      name: `${kind}.json`,
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(fixture)),
    });
    await page.waitForFunction(
      ({ kind, expectedParticles }) =>
        document.querySelector("#world")?.dataset.weather === kind &&
        Number(document.querySelector("#world").dataset.weatherParticles) >
          0 ===
          expectedParticles,
      { kind, expectedParticles },
    );
    await page.waitForSelector('#world[data-pending="0"]');
    await page.waitForTimeout(500);
  }
  await load(fixture, "light_rain");
  await page.keyboard.press("h");
  await page.waitForTimeout(200);
  await page.screenshot({ path: "bench/vfx-rain-close.png" });
  const closeCount = Number(
    await page.locator("#world").getAttribute("data-weather-particles"),
  );
  assert(closeCount > 100 && closeCount < 1000, `Rain count ${closeCount}`);
  const pausedTime = await page
    .locator("#world")
    .getAttribute("data-weather-motion-time");
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  assert.equal(
    await page.locator("#world").getAttribute("data-weather-motion-time"),
    pausedTime,
    "Paused rain must remain still",
  );
  await page.keyboard.press("h");
  await load({ ...fixture, zoom: 2 }, "light_rain");
  await page.keyboard.press("h");
  await page.waitForTimeout(150);
  await page.screenshot({ path: "bench/vfx-rain-wide.png" });
  const wideCount = Number(
    await page.locator("#world").getAttribute("data-weather-particles"),
  );
  assert(
    Math.abs(wideCount - closeCount) <= 40,
    `Rain density changed across zoom: ${closeCount}/${wideCount}`,
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await page.waitForFunction(
    () => document.querySelector("#world").dataset.weatherParticles === "0",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await page.waitForFunction(
    () => Number(document.querySelector("#world").dataset.weatherParticles) > 0,
  );
  await page.keyboard.press("h");
  const cases = [
    [2, 70, "heavy_rain"],
    [2, 100, "thunderstorm"],
    [8, 0, "fog"],
    [12, 0, "high_winds"],
    [1, 0, "snow_ice"],
    [3, 0, "cold_spell"],
    [1, 182, "heat_wave"],
    [4, 182, "drought"],
    [4, 70, "clear_weather"],
    [2, 0, ""],
  ];
  for (const [seed, day, kind] of cases) {
    const save = weatherFixture(seed, day, kind);
    if (kind === "thunderstorm") save.seconds = 7.52;
    await load(save, kind, kind !== "");
    if (kind === "thunderstorm")
      assert.equal(
        await page.locator("#world").getAttribute("data-weather-lightning"),
        "true",
      );
    await page.keyboard.press("h");
    await page.waitForTimeout(150);
    await page.screenshot({
      path: `bench/vfx-${kind || "weather-disabled"}.png`,
    });
    await page.keyboard.press("h");
    const particles = Number(
      await page.locator("#world").getAttribute("data-weather-particles"),
    );
    assert.equal(
      await page.locator("#world").getAttribute("data-weather"),
      kind,
    );
    if (kind) assert(particles > 0);
    if (kind === "heavy_rain")
      assert(
        particles > closeCount * 1.5,
        "Heavy rain should have greater density",
      );
    if (!kind) assert.equal(particles, 0);
    console.log("PASS", kind || "weather-disabled", particles);
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS active rain, two zooms, reduced motion",
    closeCount,
    wideCount,
  );
} finally {
  await browser.close();
}
