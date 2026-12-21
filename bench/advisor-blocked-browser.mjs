import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";
import { presetRules } from "../src/profile-rules.ts";

const size = 12, seed = 1842, kinds = new Int8Array(144).fill(-1);
const view = [44, 44, 900, 900];
const west = { id: "west", name: "West", polygon: rectangle(-250, -150, 0, 200) };
const east = { id: "east", name: "East", polygon: rectangle(100, -150, 350, 200) };
const run = residents({ size, count: 0, seed, kinds });
run.command({ command: "initialize", id: "stalled", founded: false,
  levels: Array(144).fill(1), locks: Array(144).fill(false) });
run.command({ command: "found", name: "Stalled", budget: 1500000, area: west });
function approve(family, target, starter_jobs) {
  const proposal = run.command({ command: "assess", directive: {
    area: west, family, target, starter_jobs, levels: 2, budget: 300000,
    priority: 3, private_growth: false, reserve_service: false, zone: [], roads: [], road_mode: 0,
  } });
  assert.deepEqual(proposal.blockers, []);
  return run.command({ command: "approve", proposal });
}
let city = approve("residential", 60, 16);
for (let day = 0; day < 8 && !city.plans[0].projects.some(p =>
  p.work === "housing" && p.status === "building"); day++) {
  run.advance(view, true, 3600);
  city = run.command({ command: "state" });
}
for (const link of Object.values(city.utilities.power.conduits))
  run.command({ command: "utility_branch", utility: "power", segment: link.segment, open: false });
run.advance(view, false, 60);
city = run.command({ command: "state" });
const homes = city.plans[0].projects.filter(p => p.reason === "Power or water service interrupted");
assert.equal(homes.length, 4);
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
try {
  for (const existing of [false, true]) {
    if (existing) approve("utility", 100, 0);
    const snapshot = Buffer.from(run.snapshot());
    const buffer = Buffer.from(JSON.stringify({
      version: 2, mode: "planning", speed: 1, paused: true, roads: [], seed, density: 86,
      limit: 5, zoom: 3, x: 0, y: 0, time: 0, seconds: 0,
      lots: Array.from(kinds, kind => ({ kind, levels: 1, variant: 0, locked: false })),
      planning: { cityId: "stalled", areas: [west, east], selected: east.id, undeveloped: true },
      campaignViews: {}, mapScale: "city", regionSite: "neon-bay", profileRules: presetRules(),
      simulation: { count: run.inspect(view, false).count, data: snapshot.toString("base64"),
        hash: createHash("sha256").update(snapshot).digest("hex") },
    }));
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(() => {
      window.workOrders = [];
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (msg, ...rest) {
        if (["approve", "prioritize"].includes(msg?.management?.command))
          window.workOrders.push(msg.management);
        return post.call(this, msg, ...rest);
      };
    });
    await page.goto("http://localhost:5194/?mode=planning&size=12");
    await page.locator("#foundSettlement").waitFor();
    await page.setInputFiles("#file", { name: "stalled.json", mimeType: "application/json", buffer });
    await page.locator('#queueTiles [data-work="housing"][data-status="blocked"]').first().waitFor();
    await page.locator("#pexiAutoPlay").click();
    try {
      await page.waitForFunction(() => {
        const first = document.querySelector("#queueTiles button");
        return first?.dataset.work === "utilities" && first.dataset.status === "building";
      });
      await page.screenshot({ path: "bench/pexi-priority.png" });
      const orders = await page.evaluate(() => window.workOrders);
      assert.equal(orders.length, 1);
      assert.equal(orders[0].command, existing ? "prioritize" : "approve");
      const directive = orders[0].proposal?.directive;
      assert.equal(existing ? orders[0].priority : directive.priority, 5);
      if (!existing) assert.equal(directive.area.id, "west");
      await page.waitForFunction(ids => ids.some(id =>
        document.querySelector('[data-project="' + id + '"][data-status="building"]')), homes.map(p => p.id));
      assert.equal(await page.evaluate(() => window.workOrders.length), 1);
      assert.deepEqual(errors, []);
    } catch (error) {
      console.log(errors, await page.locator("#pexiAdvisor").innerText(),
        await page.evaluate(() => window.workOrders), await page.locator("#notice").textContent());
      throw error;
    }
    await page.close();
    console.log("PASS priority utility", existing ? "promotion" : "construction", "and automatic resumption");
  }
} finally {
  await browser.close();
}
