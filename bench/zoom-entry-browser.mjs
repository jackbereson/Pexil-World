import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { clickControl, toggleSimulation } from "./planning-tools.mjs";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  await page.routeWebSocket("**/*", () => {});
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://localhost:5194/?mode=planning&size=12");
  await page.waitForSelector("#foundSettlement");
  await page.click("#pexiMinimize");
  await toggleSimulation(page);
  await page.click("#foundSettlement");
  await page.fill("#directiveTarget", "18");
  await page.fill("#starterJobs", "24");
  await page.click("#assessDirective");
  await page.click("#approveProposal");
  await page.waitForSelector("#portfolio");

  await page.click("#regionTool");
  await page.selectOption("#regionLocation", "prism-coast");
  await clickControl(page, "#regionFound");
  await page.waitForSelector("#regionCity");
  await page.click('[data-map-level="planet"]');
  await page.waitForFunction(() => {
    const map = document.querySelector("#regionalCanvas");
    return map.dataset.mapZoom === "2.000" && map.dataset.mapStable === "true";
  });

  // Reverse the scroll over the settlement without moving the mouse.
  const calendar = await page.locator("#calendar").innerText();
  await page.locator('#universalLabels [data-map-target="prism-coast"]').hover();
  await page.mouse.wheel(0, 10);
  await page.waitForTimeout(300);
  const panel = page.locator("#regionalPanel");
  for (let i = 0; i < 9 && (await panel.isVisible()); i++) {
    await page.mouse.wheel(0, -105);
    await page.waitForTimeout(300);
  }
  await panel.waitFor({ state: "hidden", timeout: 12000 });
  assert.match(await page.locator("#cityTitle").innerText(), /PRISM COAST/i);
  assert.equal(await page.locator("#planningPanel").isVisible(), true);
  assert.equal(await page.locator("#calendar").innerText(), calendar);
  assert.deepEqual(errors, []);
  console.log("PASS stationary wheel reversal from Planet into Prism Coast editor");
} finally {
  await browser.close();
}
