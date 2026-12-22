import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";
import { presetRules, simulationRules } from "../src/profile-rules.ts";

const size = 32, seed = 1842, view = [44, 44, 900, 900];
const kinds = new Int8Array(size * size).fill(-1);
const area = { id: "survey", name: "Survey area", polygon: rectangle(-100, -100, 250, 250) };
const rules = presetRules();
for (const group of Object.keys(rules.events)) rules.events[group] = false;
const run = residents({ size, count: 0, seed, kinds });
run.setProfileRules(simulationRules(rules));
run.command({ command: "initialize", id: "auto-growth", founded: false, levels: Array(size * size).fill(1), locks: Array(size * size).fill(false) });
run.command({ command: "found", name: "Growth test", budget: 5_000_000, area });
function approve(family, target, service, starter_jobs = 0) {
  const proposal = run.command({ command: "assess", directive: { area, family, target, service, starter_jobs, levels: 2,
    priority: 3, budget: 5_000_000, private_growth: false, reserve_service: false, zone: [], roads: [], road_mode: 0 } });
  assert.deepEqual(proposal.blockers, []);
  run.command({ command: "approve", proposal });
}
approve("residential", 48, undefined, 32);
for (let day = 0; day < 12; day++) run.advance(view, false, 3600);
approve("service", 64, "clinic");
approve("service", 64, "school");
approve("waste", 120);
approve("service", 100, "park");
for (let day = 0; day < 18; day++) run.advance(view, false, 3600);
const initial = run.command({ command: "state" });
assert.equal(initial.strategy.stage, "town");
const snapshot = Buffer.from(run.snapshot());
const buffer = Buffer.from(JSON.stringify({
  version: 2, mode: "planning", speed: 4, paused: true, roads: [], seed, density: 86,
  limit: 5, zoom: 3, x: 0, y: 0, time: 0, seconds: 0,
  lots: Array.from(kinds, kind => ({ kind, levels: 1, variant: 0, locked: false })),
  planning: { cityId: initial.id, areas: [area], selected: area.id, undeveloped: true },
  campaignViews: {}, mapScale: "city", regionSite: "neon-bay", profileRules: rules,
  simulation: { count: run.inspect(view, false).count, data: snapshot.toString("base64"), hash: createHash("sha256").update(snapshot).digest("hex") },
}));

const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    const workers = new WeakMap();
    window.autoAudit = { approved: [], policies: [] };
    Worker.prototype.postMessage = function (message, ...rest) {
      if (message?.management) {
        if (!workers.has(this)) {
          const state = { requests: new Map(), states: new Map(), latestStateId: undefined };
          workers.set(this, state);
          this.addEventListener("message", ({ data }) => {
            const entry = state.requests.get(data.id);
            if (!entry) return;
            state.requests.delete(data.id);
            if (entry.command === "ui_state") state.states.set(data.id, data.value);
            if (entry.command === "approve" && !data.error) window.autoAudit.approved.push({ ...entry, before: state.states.get(entry.beforeId), after: data.value });
            if (entry.command === "policy" && !data.error) window.autoAudit.policies.push(data.value.strategy.policy);
          });
        }
        const state = workers.get(this);
        if (message.management.command === "ui_state") state.latestStateId = message.id;
        state.requests.set(message.id, { ...message.management, beforeId: state.latestStateId });
      }
      return post.call(this, message, ...rest);
    };
  });
  await page.goto("http://localhost:5194/?mode=planning&size=32");
  await page.locator("#foundSettlement").waitFor();
  await page.setInputFiles("#file", { name: "auto-growth.json", mimeType: "application/json", buffer });
  await page.waitForFunction(() => document.querySelector("#cityTitle").textContent === "GROWTH TEST");
  await page.locator("#pexiAutoPlay").click();
  try {
    await page.waitForFunction(() => window.autoAudit.policies.length > 0 && window.autoAudit.approved.length >= 2, null, { timeout: 90000 });
    await page.locator("#pexiAutoPause").click();
    const audit = await page.evaluate(() => window.autoAudit);
    assert(audit.approved.some(order => order.proposal.directive.family === "residential"));
    for (const order of audit.approved) {
      assert(order.before, "Auto approval must read the authoritative city before submitting");
      assert.equal(order.before.revision, order.proposal.revision);
      assert(order.proposal.cost <= order.before.treasury - order.before.committed);
      assert.equal(order.after.committed, order.before.committed + order.proposal.cost);
    }
    assert.deepEqual(errors, []);
    console.log("PASS Auto development policies, consecutive funded growth approvals, exact commitments and no manual approval");
  } catch (error) {
    console.log(await page.locator("#pexiAdvisor").innerText(), await page.locator("#notice").textContent(), errors);
    throw error;
  }
} finally {
  await browser.close();
}
