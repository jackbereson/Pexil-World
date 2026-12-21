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
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.setDefaultTimeout(30000);
  await page.goto("http://localhost:5194/?mode=planning&size=12");
  await page.waitForSelector("#foundSettlement");
  await toggleSimulation(page);
  await page.click("#foundSettlement");
  await page.waitForSelector("#directiveForm");
  const approve = async (family, target, starterJobs) => {
    await clickTool(
      page,
      {
        residential: "buildHomes",
        industry: "buildIndustry",
        logistics: "paletteWarehouse",
      }[family],
    );
    if (family === "logistics") await page.click("#planDistrictInstead");
    await page.fill("#directiveTarget", String(target));
    if (starterJobs !== undefined)
      await page.fill("#starterJobs", String(starterJobs));
    await page.click("#assessDirective");
    await page.waitForSelector("#proposalReview");
    assert(await page.locator("#approveProposal").isEnabled());
    await page.click("#approveProposal");
    await page.waitForSelector("#portfolio");
  };
  const day = async () => {
    await page.click("#nextDay");
    await page.waitForFunction(
      () =>
        !document.querySelector("#nextDay").disabled &&
        document.querySelector("#nextDayText").textContent.trim() ===
          "Skip day",
    );
  };
  await approve("residential", 48, 16);
  for (let i = 0; i < 12; i++) await day();
  await clickTool(page, "planPortfolio");
  await approve("industry", 24);
  await clickTool(page, "planPortfolio");
  await approve("logistics", 24);
  for (let i = 0; i < 10; i++) await day();
  await clickTool(page, "logisticsTool");
  await page.waitForSelector("#logisticsPanel");
  assert.match(await page.locator("#businessList").textContent(), /workshop/);
  assert.match(await page.locator("#businessList").textContent(), /warehouse/);
  assert.match(await page.locator("#shipmentList").textContent(), /delivered/);
  await page.locator("#shipmentList button").first().click();
  await page.screenshot({ path: "bench/m3-freight.png" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS M3 map: workshop, warehouse, active goods inventory and shipment inspection",
  );
} finally {
  await browser.close();
}
