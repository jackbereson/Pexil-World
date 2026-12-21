import { clickTool, toggleSimulation } from "./planning-tools.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";

const size = 32,
  seed = 1842;
const run = residents({
  size,
  seed,
  count: 0,
  kinds: new Int8Array(size * size).fill(-1),
});
run.command({
  command: "initialize",
  id: "bridge-visual",
  founded: false,
  levels: Array(size * size).fill(1),
  locks: Array(size * size).fill(false),
});
const surveyed = run.command({ command: "survey_terrain", seed });
const road = surveyed.terrain.roads.findIndex((r) => r.bridge);
const [x, z] = surveyed.terrain.roads[road].points[1];
const area = {
  id: "bridge-work",
  name: "Bridge works",
  polygon: rectangle(x - 150, z - 100, x + 150, z + 100),
};
run.command({ command: "found", name: "Neon Bay", budget: 1200000, area });
const proposal = run.command({
  command: "assess",
  directive: {
    area,
    family: "transport",
    target: 1,
    levels: 1,
    budget: 100000,
    priority: 3,
    reserve_service: false,
    zone: [],
    roads: [road],
    road_mode: 0,
  },
});
assert.deepEqual(proposal.blockers, []);
run.command({ command: "approve", proposal });
const view = [x, z, 500, 500];
let city;
for (let step = 0; step < 200; step++) {
  run.advance(view, false, 60);
  city = run.command({ command: "state" });
  if (city.plans.at(-1).projects.some((p) => p.status === "building")) break;
}
assert(city.plans.at(-1).projects.some((p) => p.status === "building"));
const active = city.plans.at(-1).projects.find((p) => p.status === "building");
run.advance(view, false, Math.floor(active.duration * 0.55));
city = run.command({ command: "state" });
assert(!city.serviced.includes(road));
const bytes = run.snapshot();
const save = {
  version: 2,
  mode: "planning",
  seed,
  density: 86,
  limit: 5,
  zoom: 5,
  x,
  y: z,
  time: 0,
  seconds: 0,
  paused: true,
  lots: city.sites.map((s) => ({
    kind: s.kind,
    levels: s.levels,
    locked: s.locked,
    variant: 0,
  })),
  roads: city.road_modes,
  planning: {
    cityId: city.id,
    areas: city.areas,
    selected: area.id,
    undeveloped: true,
  },
  campaignViews: {},
  mapScale: "city",
  regionSite: "neon-bay",
  simulation: {
    count: 0,
    data: Buffer.from(bytes).toString("base64"),
    hash: createHash("sha256").update(bytes).digest("hex"),
  },
};
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 860 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://localhost:5194/?mode=planning&map=organic&size=32");
  await page.waitForSelector("#foundSettlement");
  await page.setInputFiles("#file", {
    name: "bridge-works.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(save)),
  });
  await page.waitForFunction(
    () =>
      Number(
        document.querySelector("canvas[data-pending]")?.dataset.roadCrews,
      ) > 0,
  );
  const canvas = page.locator("canvas[data-pending]");
  assert(Number(await canvas.getAttribute("data-construction-parts")) > 100);
  await clickTool(page, "planningLayers");
  await page.uncheck("#showLabels");
  await page.screenshot({ path: "bench/construction-bridge-close.png" });
  await toggleSimulation(page);
  await page.waitForFunction(
    () =>
      Number(
        document.querySelector("canvas[data-pending]")?.dataset.roadCrews,
      ) === 0,
  );
  assert.equal(await canvas.getAttribute("data-construction-parts"), "0");
  await toggleSimulation(page);
  await page.screenshot({ path: "bench/construction-bridge-complete.png" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS active bridge construction, site equipment and construction cleanup on commissioning",
  );
} finally {
  await browser.close();
}
