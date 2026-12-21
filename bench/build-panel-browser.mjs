import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { clickTool, toggleSimulation } from "./planning-tools.mjs";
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
  const panel = page.locator("#planningPanel");
  const bounds = await panel.boundingBox();
  assert(bounds.x < 30 && bounds.width >= 400);
  assert.equal(await page.locator("#zoom").isVisible(), false);
  await page.click("#categoryBack");
  assert.equal(
    await page.locator("#buildToolGroupToggle").getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(await page.locator("#directiveForm").isVisible(), false);
  assert.equal(await page.locator("#buildToolGroupPalette").isVisible(), true);
  const models = await page
    .locator("#buildToolGroupPalette .zone-density-row img")
    .evaluateAll((images) =>
      images.every(
        (image) =>
          image.complete &&
          image.naturalWidth > 0 &&
          image.closest("#planningPanel"),
      ),
    );
  assert(models);
  await page.screenshot({ path: "bench/linked-zoning-panel.png" });
  await clickTool(page, "paletteWarehouse");
  assert.match(await page.locator("#buildTitle").textContent(), /Warehouse/);
  assert.equal(await page.locator("#densityField").isVisible(), false);
  assert.equal(await page.locator("#privateGrowthField").isVisible(), false);
  assert.equal(await page.locator("#districtDetails").isVisible(), false);
  assert(await page.locator("#freePlacementScope").isVisible());
  await page.click("#planDistrictInstead");
  await page.click("#templateChoices button[data-target='48']");
  assert.equal(await page.locator("#directiveTarget").inputValue(), "48");
  await page.screenshot({ path: "bench/linked-warehouse-panel.png" });
  const marker = page.locator("#placeLabels button").first();
  const openMarker = await marker.boundingBox();
  await page.click("#buildToolGroupToggle");
  assert.equal(await panel.isVisible(), false);
  assert.equal(
    await page.locator("#buildToolGroupToggle").getAttribute("aria-expanded"),
    "false",
  );
  assert.equal(await page.locator("#placementLegend").isVisible(), false);
  const closedMarker = await marker.boundingBox();
  assert(
    closedMarker.x < openMarker.x - 150,
    "map centers when the panel closes",
  );
  await page.screenshot({ path: "bench/left-panel-collapsed.png" });
  await page.click("#buildToolGroupToggle");
  assert.equal(await panel.isVisible(), true);
  assert.equal(
    await page.locator("#directiveTarget").inputValue(),
    "48",
    "reopening preserves the selected template",
  );
  assert.equal(
    await page.locator("#buildToolGroupToggle").getAttribute("aria-expanded"),
    "true",
  );
  await page.click("#buildToolGroupToggle");
  assert.equal(await panel.isVisible(), false);
  await page.click("#networkToolGroupToggle");
  assert.equal(
    await page.locator("#networkToolGroupPalette").isVisible(),
    true,
  );

  await clickTool(page, "paletteBus");
  assert.equal(
    await page.locator("#networkToolGroupToggle").getAttribute("aria-pressed"),
    "true",
  );
  assert.match(await page.locator("#buildTitle").textContent(), /Bus/);
  assert.equal(await page.locator("#busCapacityField").isVisible(), true);
  await page.screenshot({ path: "bench/linked-transport-panel.png" });
  await clickTool(page, "paletteClinic");
  assert.equal(
    await page.locator("#serviceToolGroupToggle").getAttribute("aria-pressed"),
    "true",
  );
  assert.match(await page.locator("#buildTitle").textContent(), /Clinic/);
  assert.equal(await page.locator("#directiveTarget").inputValue(), "24");
  await page.screenshot({ path: "bench/linked-clinic-panel.png" });
  await clickTool(page, "exploreArea");
  assert.equal(await page.locator("#directiveForm").isVisible(), false);
  assert.equal(await page.locator("#districtDetails").isVisible(), true);
  await clickTool(page, "financeTool");
  assert.equal(
    await page.locator("#manageToolGroupToggle").getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(await page.locator("#financePanel").isVisible(), true);
  const before = await page.locator("#scale").textContent();
  await page.mouse.move(1000, 400);
  await page.mouse.wheel(0, -120);
  await page.waitForFunction(
    (date) => document.querySelector("#scale").textContent !== date,
    before,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS linked left-side tool tabs, building previews, contextual presets, reports and wheel zoom",
  );
} finally {
  await browser.close();
}
