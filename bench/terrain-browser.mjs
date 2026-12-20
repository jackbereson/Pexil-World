import { clickTool, clickControl } from "./planning-tools.mjs";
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
  await page.goto("http://localhost:5194/?mode=planning&map=organic&size=32");
  await page.waitForSelector("#terrainPanel");
  await page.click("#planPause");
  assert.equal(await page.locator("#areaPicker option").count(), 8);
  await page.selectOption("#areaPicker", "riverfront");
  assert.match(await page.locator("#areaTitle").textContent(), /Riverfront/);
  await page.selectOption("#areaPicker", "core");
  await page.screenshot({ path: "bench/m7-organic.png" });
  await clickControl(page, "#foundSettlement");
  await page.waitForSelector("#directiveForm");
  await page.selectOption("#areaPicker", "riverfront");
  await clickTool(page, "terrainTool");
  await page.waitForFunction(
    () => !document.querySelector("#terrainPanel").hidden,
  );
  await clickControl(page, "#floodEvent");
  await page.waitForFunction(() =>
    document
      .querySelector("#terrainSummary")
      .textContent.match(/Flooded plots[1-9]|[1-9][0-9]*Flooded plots/),
  );
  await clickControl(page, "#recoveryDirective");
  await clickControl(page, "#assessDirective");
  await page.waitForSelector("#proposalReview");
  assert.equal(await page.locator("#approveProposal").isEnabled(), true);
  await page.screenshot({ path: "bench/m7-flood-review.png" });
  await clickControl(page, "#approveProposal");
  await page.waitForSelector("#portfolio");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.click("#planSave"),
  ]);
  const save = JSON.parse(await fs.readFile(await download.path(), "utf8"));
  assert.equal(save.planning.areas.length, 7);
  assert.equal(save.planning.selected, "riverfront");
  assert.deepEqual(errors, []);
  console.log(
    "PASS M7 browser: seven organic districts, terrain survey, flood layer, recovery approval and snapshot",
  );
} finally {
  await browser.close();
}
