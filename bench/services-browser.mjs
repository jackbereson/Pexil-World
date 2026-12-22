import { clickTool, toggleSimulation } from "./planning-tools.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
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
  const base = process.env.PIXELCITY_TEST_URL ?? "http://localhost:5194";
  await page.goto(base + "/?mode=planning&size=12");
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
        document.querySelector("#nextDayText").textContent.trim() === "Skip day",
    );
  };
  for (let i = 0; i < 12; i++) await day();
  await clickTool(page, "servicesTool");
  await page.waitForSelector("#servicesPanel");
  assert.match(await page.locator("#serviceSummary").textContent(), /Students/);
  const facility = async (kind, target) => {
    await page.click("#serviceDirective");
    await page.waitForSelector("#directiveForm");
    await page.selectOption("#directiveService", kind);
    await page.fill("#directiveTarget", String(target));
    await page.click("#assessDirective");
    await page.waitForSelector("#proposalReview");
    assert(await page.locator("#approveProposal").isEnabled());
    await page.click("#approveProposal");
    await page.waitForSelector("#portfolio");
  };
  await facility("school", 8);
  for (let i = 0; i < 5; i++) await day();
  await clickTool(page, "servicesTool");
  assert.match(await page.locator("#facilityList").textContent(), /school/);
  await facility("school", 32);
  await clickTool(page, "servicesTool");
  await facility("clinic", 24);
  for (let i = 0; i < 7; i++) await day();
  await clickTool(page, "servicesTool");
  assert.match(await page.locator("#facilityList").textContent(), /clinic/);
  await clickTool(page, "paletteMaintenance");
  assert.equal(await page.locator("#buildTitle").textContent(), "Maintenance center");
  for (const [x, y] of [[900, 160], [1000, 250], [1100, 340], [1200, 430], [1050, 550]]) {
    await page.mouse.move(x, y);
    if (await page.locator('canvas[data-maintenance-range="preview"]').count()) break;
  }
  await page.locator('canvas[data-maintenance-range="preview"]').waitFor();
  const previewPlots = Number(await page.locator('canvas[data-maintenance-range="preview"]').getAttribute("data-maintenance-range-plots"));
  assert(previewPlots > 0 && previewPlots <= 85);
  await page.screenshot({ path: "bench/maintenance-placement-range.png" });
  await page.click("#planDistrictInstead");
  assert.equal(await page.locator("#directiveService").inputValue(), "maintenance");
  await page.fill("#directiveTarget", "12");
  await page.click("#assessDirective");
  await page.locator("#proposalReview").waitFor();
  assert(await page.locator("#approveProposal").isEnabled());
  await page.click("#approveProposal");
  await page.locator("#portfolio").waitFor();
  for (let i = 0; i < 7; i++) await day();
  await clickTool(page, "servicesTool");
  assert.match(await page.locator("#facilityList").textContent(), /Maintenance center/);
  // A healthy young city does not need artificial repair work. The Wasm
  // maintenance scenario exercises actual damage at a millennium boundary.
  assert.match(await page.locator("#facilityList").textContent(), /0 completed repairs/);
  assert.match(await page.locator("#serviceSummary").textContent(), /Maintenance capacity/);
  await page.locator("#facilityList article", { hasText: "Maintenance center" }).click();
  await page.locator('canvas[data-maintenance-range="selected"]').waitFor();
  await page.waitForFunction(() => Number(document.querySelector('canvas[data-maintenance-range="selected"]')?.dataset.maintenanceConnectedPlots) > 0);
  assert(await page.locator("#maintenanceRangeLegend").isVisible());
  assert.match(await page.locator("#maintenanceRangeTitle").textContent(), /6-plot radius/);
  await page.screenshot({ path: "bench/maintenance-center.png" });
  await page.screenshot({ path: "bench/m5-services.png" });
  await clickTool(page, "planningLayers");
  await page.selectOption("#dataLayer", "school_access");
  await page.waitForFunction(() =>
    document.querySelector("#dataLegend").textContent.includes("school access"),
  );
  assert.match(
    await page.locator("#dataLegend").textContent(),
    /school access/,
  );
  await page.screenshot({ path: "bench/m5-coverage.png" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS M5 browser: actual school, clinic and staffed maintenance center, access layer and service details",
  );
} finally {
  await browser.close();
}
