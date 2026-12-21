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
const area = (id, x, z) => ({
  id,
  name: id,
  polygon: rectangle(x, z, x + 300, z + 300),
});
const core = area("core", -100, -100),
  view = [44, 44, 500, 500];
run.command({
  command: "initialize",
  id: "orbital-browser",
  founded: false,
  levels: Array(size * size).fill(1),
  locks: Array(size * size).fill(false),
});
run.command({
  command: "found",
  name: "Neon Bay",
  budget: 1500000,
  area: core,
});
run.command({ command: "campaign_state" });
function approve(area, family, target, extra = {}) {
  const proposal = run.command({
    command: "assess",
    directive: {
      area,
      family,
      target,
      levels: 1,
      budget: 250000,
      priority: 3,
      reserve_service: false,
      zone: [],
      roads: [],
      road_mode: 0,
      ...extra,
    },
  });
  assert.deepEqual(proposal.blockers, []);
  run.command({ command: "approve", proposal });
}
approve(core, "residential", 48, { levels: 2, starter_jobs: 32 });
for (let day = 0; day < 18; day++) run.advance(view, false, 3600);
approve(area("research", -400, -100), "research", 40);
approve(area("spaceport", -100, 200), "spaceport", 12);
approve(area("industry", 200, -100), "industry", 24);
approve(area("homes", 200, 200), "residential", 84, { levels: 2 });
for (let day = 0; day < 45; day++) run.advance(view, false, 3600);
let campaign = run.command({ command: "campaign_state" });
for (
  let i = 0;
  i < 70 && campaign.programs["orbital-browser"].pad_staff < 2;
  i++
) {
  run.advance(view, false, 60);
  campaign = run.command({ command: "campaign_state" });
}
assert(campaign.programs["orbital-browser"].pad_staff >= 2);
const city = run.command({ command: "state" }),
  bytes = run.snapshot();
const save = {
  version: 2,
  mode: "planning",
  seed,
  density: 86,
  limit: 5,
  zoom: 2,
  x: 44,
  y: 44,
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
    selected: "spaceport",
    undeveloped: true,
  },
  campaignViews: {},
  mapScale: "city",
  regionSite: "neon-bay",
  simulation: {
    count: run.inspect(view, false).count,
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
    viewport: { width: 1440, height: 980 },
  });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://localhost:5194/?mode=planning&size=32");
  await page.waitForSelector("#foundSettlement");
  await page.setInputFiles("#file", {
    name: "orbital-city.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(save)),
  });
  await page.waitForFunction(
    () => document.querySelector("#cityTitle").textContent === "NEON BAY",
  );
  await page.click("#regionTool");
  await page.waitForSelector("#regionalPanel");
  await page.click("#planetScale");
  await page.waitForFunction(
    () => !document.querySelector("#launchMission").disabled,
  );
  await page.click("#spaceProgram summary");
  await page.click("#launchMission");
  await page.waitForFunction(() =>
    document.querySelector("#missionList").textContent.includes("assembly"),
  );
  const advance = async () => {
    const before = await page.locator("#calendar").textContent();
    await page.click("#nextDay");
    await page.waitForFunction(
      (text) => document.querySelector("#calendar").textContent !== text,
      before,
    );
    await page.waitForFunction(
      () =>
        !document.querySelector("#nextDay").disabled &&
        document.querySelector("#nextDayText").textContent.trim() === "Skip day",
    );
  };
  for (let i = 0; i < 10; i++) {
    if (
      (await page.locator("#missionList").textContent()).includes("delivered")
    )
      break;
    await advance();
  }
  await page.waitForFunction(() =>
    document.querySelector("#missionList").textContent.includes("delivered"),
  );
  await page.locator("#spaceProgram").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "bench/m8-orbital.png" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS M8 orbital browser: loaded staffed lab and pad, approved actual assembly and completed orbital shipment",
  );
} finally {
  await browser.close();
}
