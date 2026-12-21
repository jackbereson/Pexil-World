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
  await clickTool(page, "paletteClinic");
  assert(await page.locator("#freePlacementScope").isVisible());
  await page.mouse.move(900, 160);
  await page.waitForSelector("#placementCursor[data-valid='true']");
  await page.mouse.click(900, 160);
  await page.waitForFunction(() =>
    document
      .querySelector("#notice")
      .textContent.includes("Development approved"),
  );
  for (let day = 0; day < 5; day++) {
    await page.click("#nextDay");
    await page.waitForFunction(
      () =>
        !document.querySelector("#nextDay").disabled &&
        document.querySelector("#nextDayText").textContent.trim() ===
          "Skip day",
    );
  }
  const status = page
    .locator(".building-status")
    .filter({ has: page.locator("[data-issue='road']") })
    .first();
  await status.waitFor({ state: "visible" });
  const description = await status.getAttribute("aria-label");
  assert.match(description, /Insufficient electricity/);
  assert.match(description, /Insufficient water/);
  assert.match(description, /No two-way street access/);
  await page.mouse.move(900, 160);
  await page.waitForSelector("#placementCursor[data-valid='false']");
  assert.match(
    await page.locator("#placementCursorTitle").textContent(),
    /Plot already occupied/,
  );
  await status.locator("button[data-issue='road']").hover();
  await page.locator("#buildingStatusTooltip").waitFor({ state: "visible" });
  assert.match(
    await page.locator("#buildingStatusTooltip").textContent(),
    /Transport → Draw streets/,
  );
  await page.click("#serviceToolGroupToggle");
  assert(!(await page.locator("#planningPanel").isVisible()));
  await status.waitFor({ state: "visible" });
  await page.locator("#notice").waitFor({ state: "hidden" });
  const tooltip = page.locator("#buildingStatusTooltip");
  for (const [issue, problem, solution] of [
    ["power", /Insufficient electricity/, /Utilities → Electricity/],
    ["water", /Insufficient water/, /Utilities → Water supply/],
    ["road", /No two-way street access/, /Transport → Draw streets/],
    ["more", /Facility has no staff/, /residential homes/],
  ]) {
    await status.locator(`button[data-issue='${issue}']`).hover();
    await tooltip.waitFor({ state: "visible" });
    assert.match(await tooltip.textContent(), problem);
    assert.match(await tooltip.textContent(), solution);
    assert.match(await tooltip.textContent(), /How to fix/);
  }
  await status.locator("button[data-issue='power']").hover();
  await page.screenshot({ path: "bench/building-status-tooltip.png" });
  await page.mouse.move(1300, 760);
  await tooltip.waitFor({ state: "hidden" });
  await page.screenshot({ path: "bench/free-building-status.png" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS citywide clinic placement, persistent building issues and occupied plot preview",
  );
} finally {
  await browser.close();
}
