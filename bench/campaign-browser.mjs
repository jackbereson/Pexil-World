import { clickControl } from "./planning-tools.mjs";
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
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://localhost:5194/?mode=planning&size=12");
  await page.waitForSelector("#foundSettlement");
  await page.click("#pexiMinimize");
  await page.click("#planPause");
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
    page.click("#planSave"),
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
  assert.deepEqual(errors, []);
  console.log(
    "PASS M8 browser: founded second settlement, connected, shipped, switched live cities, planetary map and resumed campaign",
  );
} finally {
  await browser.close();
}
