import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { residents } from "../src/residents.ts";
import { areaLots, rectangle } from "../src/planning.ts";

const size = 12;
const west = { id: "west", name: "West", polygon: rectangle(-250, -150, 0, 200) };
const east = { id: "east", name: "East", polygon: rectangle(100, -150, 350, 200) };
const kinds = new Int8Array(size * size).fill(-1);
kinds[areaLots(west, size)[0]] = 12;
for (const id of areaLots(east, size).slice(0, 10)) kinds[id] = 12;
const run = residents({ size, count: 0, seed: 1842, kinds });
run.command({
  command: "initialize",
  id: "repair-browser",
  founded: true,
  levels: Array(size * size).fill(1),
  locks: Array(size * size).fill(false),
});
for (let day = 0; day < 24; day++) run.advance([44, 44, 900, 900], true, 3600);
assert.equal(run.command({ command: "state" }).sites.filter((site) =>
  site.kind >= 0 && site.condition < 80).length, 11);
const snapshot = Buffer.from(run.snapshot());
const fixture = Buffer.from(JSON.stringify({
  version: 2, mode: "planning", speed: 1, paused: true,
  roads: [], seed: 1842, density: 86, limit: 5, zoom: 3, x: 12, y: 12, time: 0, seconds: 0,
  lots: Array.from(kinds, (kind) => ({ kind, levels: 1, variant: 0, locked: false })),
  planning: { cityId: "repair-browser", areas: [west, east], selected: west.id, undeveloped: false },
  campaignViews: {}, mapScale: "city", regionSite: "neon-bay",
  simulation: { count: 0, data: snapshot.toString("base64"), hash: createHash("sha256").update(snapshot).digest("hex") },
}));

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const loadDamagedCity = async () => {
    await page.goto("http://localhost:5194/?mode=planning&size=12&population=0");
    await page.locator("#foundSettlement").waitFor();
    await page.setInputFiles("#file", { name: "repair-test.json", mimeType: "application/json", buffer: fixture });
    await page.waitForFunction(() => document.querySelector("#areaPicker").value === "west");
  };
  const gameplaySettings = async () => {
    await page.click("#locationMenu");
    await page.click('[data-menu-action="settings"]');
    await page.click("#settings-tab-gameplay");
  };
  await loadDamagedCity();
  await page.waitForFunction(() => document.querySelector("#pexiTitle").textContent === "Repair damaged buildings");
  await page.click("#pexiAutoPlay");
  await page.locator("#proposalReview").waitFor();
  await page.click("#pexiAutoPause");
  assert.equal(await page.locator("#areaPicker").inputValue(), "east");
  assert.equal(await page.locator("#reviewTitle").textContent(), "Building repairs");
  assert.match(await page.locator("#proposalNumbers").textContent(), /10\s*Repairs/);
  await gameplaySettings();
  const damage = page.locator("#settingsBuildingDamage");
  assert(await damage.isChecked());
  await damage.uncheck();
  await page.waitForFunction(() => !document.querySelector("#settingsBuildingDamage").disabled);
  assert.equal(await page.evaluate(() => localStorage.getItem("pexil-building-damage")), "false");
  await page.screenshot({ path: "bench/gameplay-building-damage.png" });
  await page.click('[data-menu-screen="settings"] [data-menu-action="home"]');
  await page.click('[data-menu-action="resume"]');
  await page.locator("#proposalReview").waitFor({ state: "hidden" });
  await page.waitForFunction(() => document.querySelector("#pexiTitle").textContent !== "Repair damaged buildings");
  assert(await page.locator("#paletteRepair").isHidden());
  await loadDamagedCity();
  await page.waitForFunction(() => document.querySelector("#pexiTitle").textContent !== "Repair damaged buildings");
  await gameplaySettings();
  assert(!(await damage.isChecked()));
  assert.deepEqual(errors, []);
  console.log("PASS PEXI assesses all 10 damaged buildings in the correct district; Gameplay option clears repairs and persists across snapshot reload");
} finally {
  await browser.close();
}
