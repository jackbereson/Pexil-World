import { clickTool, clickControl, exportBackup, toggleSimulation } from "./planning-tools.mjs";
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
  await toggleSimulation(page);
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
  if (!(await page.locator("#worldEventsPanel").isVisible())) await page.click("#worldEventsButton");
  await page.click("#scheduleWorldFlood");
  const forecast = page.locator('#worldEventsList [data-event-kind="flood"][data-phase="forecast"]');
  await forecast.waitFor();
  await forecast.getByRole("button", { name: "Cancel forecast" }).click();
  await forecast.waitFor({ state: "detached" });
  await clickControl(page, "#floodEvent");
  await page.waitForFunction(() =>
    document
      .querySelector("#terrainSummary")
      .textContent.match(/Flooded plots[1-9]|[1-9][0-9]*Flooded plots/),
  );
  const floodIcon = page.locator('#worldEventTray [data-event-kind="flood"][data-phase="active"]');
  await floodIcon.waitFor();
  await floodIcon.click();
  const flood = page.locator('#worldEventsList [data-event-kind="flood"][data-phase="active"]');
  await flood.waitFor();
  await page.screenshot({ path: "bench/m7-event-alert.png" });
  await flood.getByRole("button", { name: "Plan recovery" }).click();
  await clickControl(page, "#assessDirective");
  await page.waitForSelector("#proposalReview");
  assert.equal(await page.locator("#approveProposal").isEnabled(), true);
  await page.screenshot({ path: "bench/m7-flood-review.png" });
  await clickControl(page, "#approveProposal");
  try {
    await page.waitForSelector("#portfolio");
  } catch (error) {
    console.log("Recovery approval UI:", (await page.locator("body").innerText()).slice(0, 1500), errors);
    await page.screenshot({ path: "bench/m7-flood-debug.png" });
    throw error;
  }
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportBackup(page),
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
