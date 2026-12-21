import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { residents } from "../src/residents.ts";
import { presetRules, simulationRules } from "../src/profile-rules.ts";
import { validPlanning } from "../src/planning.ts";
import fs from "node:fs/promises";
import { clickControl, exportBackup } from "./planning-tools.mjs";
const size = 32,
  seed = 66,
  view = [44, 44, 1000, 1000];
const kinds = new Int8Array(size * size).fill(-1);
const rules = presetRules();
for (const key of Object.keys(rules.events)) rules.events[key] = false;
rules.events.disasters = true;
const run = residents({ size, count: 0, seed, kinds });
run.setProfileRules(simulationRules(rules));
run.command({
  command: "initialize",
  id: "quake-fixture",
  founded: false,
  levels: Array(size * size).fill(1),
  locks: Array(size * size).fill(false),
});
const survey = run.command({ command: "survey_terrain", seed });
const area = survey.areas.find((area) => area.id === "core");
run.command({ command: "found", name: "Quake fixture", budget: 1200000, area });
const proposal = run.command({
  command: "assess",
  directive: {
    area,
    family: "residential",
    target: 12,
    starter_jobs: 16,
    levels: 2,
    budget: 400000,
    priority: 3,
    reserve_service: false,
    zone: [],
    roads: [],
    road_mode: 0,
  },
});
assert.deepEqual(proposal.blockers, []);
run.command({ command: "approve", proposal });
run.advance(view, false, 16 * 3600 + 1);
const city = run.command({ command: "state" });
const quake = city.world_events.events.find(
  (event) => event.kind === "earthquake" && event.phase === "active",
);
assert(
  quake?.condition_loss > 0,
  "Seeded geological disaster must damage commissioned buildings",
);
const snapshot = Buffer.from(run.snapshot());
const planning = {
  cityId: city.id,
  areas: survey.areas,
  selected: area.id,
  undeveloped: false,
};
assert(validPlanning(planning, size));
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
    lots: city.sites.map((site) => ({
      kind: site.kind,
      levels: Math.max(1, site.levels),
      variant: 0,
      locked: site.locked,
    })),
    planning,
    campaignViews: {},
    mapScale: "city",
    regionSite: "neon-bay",
    profileRules: rules,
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
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const baseUrl = process.env.PIXELCITY_BASE_URL ?? "http://localhost:5194";
  await page.goto(`${baseUrl}/?mode=planning&map=organic&size=32`);
  await page.locator("#foundSettlement").waitFor();
  await page.setInputFiles("#file", {
    name: "geological-event.json",
    mimeType: "application/json",
    buffer: fixture,
  });
  const icon = page.locator(
    '#worldEventTray [data-event-kind="earthquake"][data-phase="active"]',
  );
  try {
    await icon.waitFor();
  } catch (error) {
    console.log(
      "Geological fixture UI:",
      (await page.locator("body").innerText()).slice(0, 1500),
      await page.locator("#notice").textContent(),
      errors,
    );
    await page.screenshot({ path: "bench/e3-earthquake-debug.png" });
    throw error;
  }
  await icon.click();
  const card = page.locator('#worldEventsList [data-event-kind="earthquake"]');
  await card.waitFor();
  assert.match(await card.textContent(), /Condition lost/);
  await card.getByRole("button", { name: "Inspect" }).click();
  await page.waitForFunction(
    () => Number(document.querySelector("canvas").dataset.disasterDebris) > 0 && Number(document.querySelector("canvas").dataset.damageBursts) > 0,
  );
  await icon.click();
  await page.screenshot({ path: "bench/e3-earthquake-panel.png" });
  await page.getByRole("button", { name: "Mobilize repair" }).click();
  await clickControl(page, "#assessDirective");
  await page.waitForSelector("#proposalReview");
  assert(await page.locator("#approveProposal").isEnabled());
  await clickControl(page, "#approveProposal");
  await page.waitForSelector("#portfolio");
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
      kinds: Int8Array.from(saved.lots.map((lot) => lot.kind)),
    },
    new Uint8Array(Buffer.from(saved.simulation.data, "base64")),
  );
  assert(
    restored
      .command({ command: "state" })
      .plans.some((plan) => plan.directive.family === "repair"),
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS E3 browser: actual earthquake damage, event-specific panel, camera-local debris and funded repair approval/save",
  );
} finally {
  await browser.close();
}
