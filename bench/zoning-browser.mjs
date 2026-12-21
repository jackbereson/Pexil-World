import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { clickTool, exportBackup, toggleSimulation } from "./planning-tools.mjs";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 820 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://localhost:5194/?mode=planning&size=12");
  await page.waitForSelector("#foundSettlement");
  await toggleSimulation(page);
  await page.click("#foundSettlement");
  await page.waitForSelector("#directiveForm");
  await page.click("#categoryBack");
  assert.equal(await page.locator("#zone-residential-1").isVisible(), true);
  assert.equal(await page.locator("#zone-residential-2").isVisible(), true);
  assert.equal(await page.locator("#zone-residential-4").isVisible(), true);
  await page.screenshot({ path: "bench/zoning-palette.png" });
  await page.click("#zone-residential-1");
  await page.waitForSelector("#mapBrushStatus");
  const shift =
    150 + ((await page.locator("#planningPanel").boundingBox()).width + 14) / 2;
  await page.mouse.move(550, 120);
  await page.waitForSelector("#placementCursor[data-valid='false']");
  assert.match(
    await page.locator("#placementCursorTitle").textContent(),
    /Outside city map/,
  );
  await page.screenshot({ path: "bench/zoning-blocked-preview.png" });
  await page.mouse.move(900, 160);
  await page.waitForSelector("#placementCursor[data-valid='true']");
  await page.mouse.move(407 + shift, 410);
  await page.waitForSelector("#placementCursor[data-valid='true']");
  await page.screenshot({ path: "bench/zoning-valid-preview.png" });
  await page.click("#buildToolGroupToggle");
  assert.equal(await page.locator("#planningPanel").isVisible(), false);
  assert.equal(await page.locator("#placementLegend").isVisible(), false);
  await page.mouse.click(680, 460);
  await page.click("#buildToolGroupToggle");
  assert.equal(await page.locator("#zoneBrushPanel").isVisible(), true);
  await page.mouse.move(407 + shift, 410);
  await page.waitForSelector("#placementCursor[data-valid='true']");
  await page.mouse.down();
  await page.mouse.move(475 + shift, 453, { steps: 8 });
  await page.screenshot({ path: "bench/zoning-drag.png" });
  assert.match(
    await page.locator("#brushFeedback").textContent(),
    /[1-9][0-9]* available plots/,
  );
  await page.mouse.up();
  await page.waitForFunction(() =>
    document
      .querySelector("#brushFeedback")
      .textContent.includes("Approved for"),
  );
  await page.mouse.move(407 + shift, 410);
  await page.waitForSelector("#placementCursor[data-valid='false']");
  assert.match(
    await page.locator("#placementCursorTitle").textContent(),
    /Construction already planned/,
  );
  await page.screenshot({ path: "bench/zoning-approved.png" });
  await page.click("#cancelBrush");
  await clickTool(page, "zone-employment-2");
  await page.mouse.move(622 + shift, 448);
  await page.mouse.down();
  await page.mouse.move(679 + shift, 490, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(() =>
    document
      .querySelector("#brushFeedback")
      .textContent.includes("Approved for"),
  );
  await page.click("#cancelBrush");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportBackup(page),
  ]);
  const save = JSON.parse(await fs.readFile(await download.path(), "utf8"));
  assert(save.simulation.count === 0);
  await clickTool(page, "planPortfolio");
  const plans = await page.locator("#planList").textContent();
  assert.match(plans, /Residential|residential/i);
  assert.match(plans, /Employment|employment/i);
  assert.deepEqual(errors, []);
  console.log(
    "PASS density palette, rectangular drag zoning, direct approvals and persisted plans",
  );
} finally {
  await browser.close();
}
