import { clickTool } from "./planning-tools.mjs";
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
  await page.goto("http://localhost:5194/?mode=planning&size=12");
  await page.waitForSelector("#foundSettlement");
  await page.click("#planPause");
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
    "PASS M5 browser: actual school/clinic facilities, access layer and service details",
  );
} finally {
  await browser.close();
}
