import { clickControl, revealControl, exportBackup, toggleSimulation } from "./planning-tools.mjs";
import { prismRoundTrip } from "./prism-round-trip.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  page.setDefaultTimeout(30000);
  await page.routeWebSocket("**/*", () => {});
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", message => {
    if (message.type() === "error" && /GL_|WebGL|shader|THREE/i.test(message.text())) errors.push(message.text());
  });
  await page.goto("http://localhost:5194/?mode=planning&size=12");
  await page.waitForSelector("#foundSettlement");
  await page.click("#pexiMinimize");
  await toggleSimulation(page);
  await page.click("#foundSettlement");
  await page.waitForSelector("#directiveForm");
  await page.fill("#directiveTarget", "18");
  await page.fill("#starterJobs", "24");
  await page.click("#assessDirective");
  await page.waitForSelector("#proposalReview");
  await page.click("#approveProposal");
  await page.waitForSelector("#portfolio");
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
        document.querySelector("#nextDayText").textContent.trim() ===
          "Skip day",
    );
  };
  await page.click("#regionTool");
  await page.waitForSelector("#regionalPanel");
  await page.selectOption("#regionLocation", "prism-coast");
  await page.waitForSelector("#regionFounding");
  const name = await revealControl(page, "#regionName");
  const originalName = await name.inputValue();
  await page.locator("#regionFounding .random-name-button").click();
  assert.notEqual(await name.inputValue(), originalName);
  await name.fill(originalName);
  const budget = await revealControl(page, "#regionBudget");
  const defaultBudget = await budget.inputValue();
  await budget.press("End");
  const maximum = Number(await budget.getAttribute("max"));
  assert.equal(Number(await budget.inputValue()), maximum);
  await budget.press("ArrowRight");
  assert.equal(Number(await budget.inputValue()), maximum);
  await budget.fill(defaultBudget);
  await clickControl(page, "#regionFound");
  await page.waitForSelector("#regionCity");
  await clickControl(page, "#regionConnect");
  await page.waitForFunction(() =>
    document
      .querySelector("#regionRouteStatus")
      .textContent.includes("construction"),
  );
  for (
    let day = 0;
    day < 8 && !(await page.locator("#regionTrade").isVisible());
    day++
  )
    await advance();
  await page.waitForSelector("#regionTrade");
  await clickControl(page, "#regionShip");
  await page.waitForFunction(() =>
    document
      .querySelector("#regionDeliveries")
      .textContent.includes("in transit"),
  );
  await page.screenshot({ path: "bench/m8-regional.png" });
  await clickControl(page, "#planetScale");
  await page.screenshot({ path: "bench/m8-planet.png" });
  await clickControl(page, "#regionEnter");
  await page.waitForFunction(() =>
    document.querySelector("#cityTitle").textContent.includes("PRISM COAST"),
  );
  assert.equal(await page.locator("#planningPanel").isVisible(), true);
  const dayBefore = await page.locator("#calendar").textContent();
  for (let day = 0; day < 12; day++) await advance();
  assert.notEqual(await page.locator("#calendar").textContent(), dayBefore);
  await page.click("#regionTool");
  await page.waitForSelector("#regionalPanel");
  await page.selectOption("#regionLocation", "neon-bay");
  await page.waitForFunction(() =>
    document
      .querySelector("#regionDeliveries")
      .textContent.includes("Delivered"),
  );
  assert.match(
    await page.locator("#regionSummary").textContent(),
    /[1-9][0-9]*Residents/,
  );
  await clickControl(page, "#regionEnter");
  await page.waitForFunction(() =>
    document.querySelector("#cityTitle").textContent.includes("NEON BAY"),
  );
  await page.click("#regionTool");
  await page.waitForSelector("#regionalPanel");
  await page.selectOption("#regionLocation", "prism-coast");
  await page.waitForFunction(() =>
    document
      .querySelector("#regionSummary")
      .textContent.match(/[1-9][0-9]*Residents/),
  );
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportBackup(page),
  ]);
  const filepath = await download.path();
  const saved = JSON.parse(await fs.readFile(filepath, "utf8"));
  assert.equal(saved.mapScale, "region");
  assert.equal(saved.regionSite, "prism-coast");
  assert.equal(Object.keys(saved.campaignViews).length, 2);
  await page.setInputFiles("#file", {
    name: "campaign.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(saved)),
  });
  await page.waitForSelector("#regionalPanel");
  await page.waitForFunction(() =>
    document
      .querySelector("#regionDeliveries")
      .textContent.includes("Delivered"),
  );
  assert.equal(
    await page.locator("#regionLocation").inputValue(),
    "prism-coast",
  );
  await page.waitForFunction(() => {
    const map = document.querySelector("#regionalCanvas");
    return map.dataset.mapStable === "true" && map.dataset.footprints?.split(",").length === 2;
  });
  assert.match(await page.locator("#regionStatus").textContent(), /[1-9]\d* buildings/);
  await page.screenshot({path: "bench/umap-developed.png"});
  await page.locator('#universalLabels [data-map-target="prism-coast"]').hover();
  await page.mouse.wheel(0, -250);
  await page.waitForFunction(() => {
    const canvas = document.querySelector("#regionalCanvas");
    return Number(canvas.dataset.mapZoom) < 0.45 && canvas.dataset.mapStable === "true";
  });
  const stats = (await page.locator("#regionalCanvas").getAttribute("data-terrain-tiles")).split(",").map(Number);
  assert(stats[0] <= 240 && stats[1] === 0 && stats[2] > 6);
  assert.equal(await page.locator("#regionContext").innerText(), "INSPECTING SETTLEMENT");
  assert.equal(await page.locator("#regionTrade").isVisible(), false);
  await page.click("#regionDetails");
  await page.waitForSelector("#regionTrade");
  await page.click("#regionDetails");
  await page.screenshot({path: "bench/umap-developed-close.png"});
  await page.mouse.move(490, 485);
  await page.mouse.wheel(0, -100);
  await page.waitForSelector("#regionalPanel", {state: "hidden"});
  assert.match(await page.locator("#cityTitle").textContent(), /PRISM COAST/);
  await page.waitForTimeout(850);
  await page.mouse.move(650,300);
  await page.mouse.down();
  await page.mouse.move(710,310,{steps:6});
  await page.mouse.up();
  await prismRoundTrip(page,process.env.PRISM_CAPTURE,true);
  assert.deepEqual(errors, []);
  console.log(
    "PASS M8 browser: founded second settlement, connected, shipped, switched live cities, planetary map and resumed campaign",
  );
} finally {
  await browser.close();
}
