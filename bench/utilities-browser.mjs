import { clickTool, exportBackup, toggleSimulation } from "./planning-tools.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import * as T from "three";
import { residents } from "../src/residents.ts";
import { createEngine } from "../src/engine.ts";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 900 },
  });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("http://localhost:5194/?mode=planning&size=12");
  await page.waitForSelector("#foundSettlement");
  await toggleSimulation(page);
  await page.click("#foundSettlement");
  await page.waitForSelector("#directiveForm");
  await page.fill("#directiveTarget", "48");
  await page.fill("#starterJobs", "32");
  await page.click("#assessDirective");
  await page.waitForSelector("#proposalReview");
  await page.click("#approveProposal");
  const day = async () => {
    await page.click("#nextDay");
    await page.waitForFunction(
      () =>
        !document.querySelector("#nextDay").disabled &&
        document.querySelector("#nextDay").textContent === "Skip day",
    );
  };
  for (let i = 0; i < 11; i++) await day();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportBackup(page),
  ]);
  const saved = JSON.parse(await fs.readFile(await download.path(), "utf8"));
  const sim = residents(
    {
      size: 12,
      seed: saved.seed,
      count: saved.simulation.count,
      kinds: Int8Array.from(saved.lots, (l) => l.kind),
    },
    Uint8Array.from(Buffer.from(saved.simulation.data, "base64")),
  );
  const city = sim.command({ command: "state" });
  await clickTool(page, "utilityTool");
  await page.waitForSelector("#utilityPanel");
  assert.match(await page.locator("#utilitySummary").textContent(), /Supplied/);
  const engine = createEngine(),
    ptr = engine.street_layout(12);
  const streets = new Int32Array(engine.memory.buffer, ptr, 60 * 5);
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 2500);
  const panel = await page.locator("#planningPanel").boundingBox();
  const unit = 1.5 * Math.SQRT2,
    w = 1360 / unit / 2,
    h = 900 / unit / 2,
    shift = -(panel.width + 14) / (2 * unit);
  Object.assign(camera, {
    left: -w + shift,
    right: w + shift,
    top: h,
    bottom: -h,
  });
  camera.position.set(saved.x + 600, 490, saved.y + 600);
  camera.lookAt(saved.x, 0, saved.y);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  const candidate = Object.values(city.utilities.power.conduits).find(
    (link) => {
      const [a, b, c, d] = streets.subarray(
        link.segment * 5,
        link.segment * 5 + 4,
      );
      const p = new T.Vector3((a + c) / 2, 1.17, (b + d) / 2).project(camera);
      const x = (p.x + 1) * 680,
        y = (1 - p.y) * 450;
      return (
        x > panel.x + panel.width + 30 &&
        x < 1300 &&
        y > 180 &&
        y < 740 &&
        Math.hypot(x - (680 - shift * unit), y - 485) > 100
      );
    },
  );
  assert(candidate);
  const [a, b, c, d] = streets.subarray(
    candidate.segment * 5,
    candidate.segment * 5 + 4,
  );
  const point = new T.Vector3((a + c) / 2, 1.17, (b + d) / 2).project(camera);
  await page.mouse.click((point.x + 1) * 680, (1 - point.y) * 450);
  await page.waitForFunction(
    () => !document.querySelector("#switchBranch").disabled,
  );
  await page.click("#switchBranch");
  await page.waitForFunction(() =>
    document.querySelector("#branchStatus").textContent.includes("Interrupted"),
  );
  await page.click("#switchBranch");
  await page.waitForFunction(() =>
    document.querySelector("#branchStatus").textContent.includes("Connected"),
  );
  await page.screenshot({ path: "bench/m4-utilities.png" });
  await page.click("#wasteDirective");
  await page.waitForSelector("#directiveForm");
  await page.click("#assessDirective");
  await page.waitForSelector("#proposalReview");
  assert(await page.locator("#approveProposal").isEnabled());
  await page.click("#approveProposal");
  for (let i = 0; i < 5; i++) await day();
  await clickTool(page, "transitTool");
  await page.waitForSelector("#transitPanel");
  await page.click("#transitDirective");
  await page.click("#assessDirective");
  await page.waitForSelector("#proposalReview");
  assert(await page.locator("#approveProposal").isEnabled());
  await page.click("#approveProposal");
  for (let i = 0; i < 3; i++) await day();
  await clickTool(page, "transitTool");
  assert.match(await page.locator("#transitRoutes").textContent(), /Shuttle 1/);
  await page.screenshot({ path: "bench/m4-transit.png" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS M4 browser: branch inspection, interruption/restoration, waste directive and commissioned shuttle",
  );
} finally {
  await browser.close();
}
