import { clickTool, setSimulationRate, toggleSimulation } from "./planning-tools.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 820 },
  });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://localhost:5194/?mode=planning&size=12");
  await page.waitForSelector("#foundSettlement");
  assert.equal(
    await page.locator("#guideTitle").textContent(),
    "Found your city",
  );
  assert.equal(await page.locator("#buildToolGroup").isVisible(), false);
  await page.screenshot({ path: "bench/onboarding-found.png" });
  await toggleSimulation(page);
  await page.click("#foundSettlement");
  await page.waitForSelector("#directiveForm");
  assert.equal(
    await page.locator("#guideTitle").textContent(),
    "Plan your first neighborhood",
  );
  assert.equal(await page.locator("#directiveTarget").inputValue(), "48");
  assert.equal(await page.locator("#starterJobs").inputValue(), "32");
  assert.equal(
    await page.locator("#advancedPlanSettings").getAttribute("open"),
    null,
  );
  assert.equal(await page.locator("#buildHomes").isVisible(), false);
  await page.click("#categoryBack");
  assert.equal(await page.locator("#buildHomes").isVisible(), true);
  await page.screenshot({ path: "bench/onboarding-tools.png" });
  assert.equal(
    await page.locator("#buildToolGroupToggle").getAttribute("aria-pressed"),
    "true",
  );
  await clickTool(page, "planRoads");
  assert.equal(
    await page.locator("#directiveFamily").inputValue(),
    "transport",
  );
  await clickTool(page, "buildJobs");
  assert.equal(
    await page.locator("#directiveFamily").inputValue(),
    "employment",
  );
  await clickTool(page, "palettePower");
  assert.equal(await page.locator("#directiveFamily").inputValue(), "utility");
  assert.equal(await page.locator("#directiveUtility").inputValue(), "power");
  await clickTool(page, "paletteClinic");
  assert.equal(await page.locator("#directiveFamily").inputValue(), "service");
  assert.equal(await page.locator("#directiveService").inputValue(), "clinic");
  await clickTool(page, "paletteBus");
  assert.equal(await page.locator("#directiveFamily").inputValue(), "transit");
  await clickTool(page, "buildHomes");
  assert.equal(await page.locator("#directiveTarget").inputValue(), "48");
  await page.screenshot({ path: "bench/onboarding-plan.png" });
  await toggleSimulation(page);
  await page.click("#guideStarter");
  await page.waitForSelector("#proposalReview");
  assert.equal(
    await page.locator("#guideTitle").textContent(),
    "Review your first development",
  );
  assert.equal(await page.locator("#approveProposal").isEnabled(), true);
  assert.equal(await page.locator("#planPause").isEnabled(), false);
  await page.click("#approveProposal");
  await page.waitForSelector("#portfolio");
  assert.match(
    await page.locator("#guideText").textContent(),
    /projects complete/,
  );
  await page.screenshot({ path: "bench/onboarding-build.png" });
  const before = await page.locator("#calendar").textContent();
  await setSimulationRate(page, 4);
  assert.match(await page.locator("#planPause").textContent(), /4×/);
  await page.waitForFunction(
    (date) => document.querySelector("#calendar").textContent !== date,
    before,
    { timeout: 30000 },
  );
  await page.waitForFunction(
    () =>
      document.querySelector("#cityResidents").textContent === "64 residents",
    null,
    { timeout: 120000 },
  );
  await toggleSimulation(page);
  await page.waitForFunction(
    () =>
      document.querySelector("#guideTitle").textContent ===
      "Your first residents have arrived",
  );
  assert.match(
    await page.locator("#cityResidents").textContent(),
    /64 residents/,
  );
  assert.equal(
    await page.locator("#guideTitle").textContent(),
    "Your first residents have arrived",
  );
  await page.screenshot({ path: "bench/onboarding-residents.png" });
  assert.deepEqual(errors, []);
  const demo = await browser.newPage({
    viewport: { width: 1360, height: 820 },
  });
  await demo.goto("http://localhost:5194/?mode=planning&scenario=city&size=12");
  await demo.waitForSelector("#guideNewCity");
  assert.equal(
    await demo.locator("#guideTitle").textContent(),
    "Explore a built city",
  );
  await demo.click("#worldMenu summary");
  assert.equal(await demo.locator("#newWorldLink").isVisible(), true);
  console.log(
    "PASS guided empty-world onboarding, direct land-use tools, construction, residents and explicit new-city navigation",
  );
} finally {
  await browser.close();
}
