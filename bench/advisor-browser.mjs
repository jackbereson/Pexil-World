import { setSimulationRate, toggleSimulation } from "./planning-tools.mjs";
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
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://localhost:5194/?mode=planning&size=12");
  const target = (id) => page.locator("#" + id + "[data-pexi-target]");
  await target("foundSettlement").waitFor({ state: "visible" });
  assert(await page.locator("#pexiMarker").isVisible());
  assert(
    await page
      .locator("#pexiToggle img")
      .evaluate((img) => img.complete && img.naturalWidth > 0),
  );
  await page.click("#foundSettlement");
  await target("guideStarter").waitFor({ state: "visible" });
  await page.click("#guideStarter");
  await target("approveProposal").waitFor({ state: "visible" });
  await page.click("#approveProposal");
  await target("categoryBack").waitFor({ state: "visible" });
  assert.match(
    await page.locator("#pexiTitle").textContent(),
    /material deliveries/,
  );
  await page.click("#categoryBack");
  await target("logisticsTool").waitFor({ state: "visible" });
  await page.click("#logisticsTool");
  await page.waitForFunction(() =>
    /Track the delivery|Allow freight to arrive|Waiting for a material order|Construction is underway/.test(
      document.querySelector("#pexiTitle").textContent,
    ),
  );
  await toggleSimulation(page);
  await target("planPause").waitFor({ state: "visible" });
  await page.click("#pexiMinimize");
  assert(await page.locator("#pexiBubble").isHidden());
  assert(await page.locator("#pexiMarker").isHidden());
  assert.equal(await page.locator("[data-pexi-target]").count(), 0);
  await page.click("#pexiToggle");
  await target("planPause").waitFor({ state: "visible" });
  await toggleSimulation(page);
  await setSimulationRate(page, 4);
  await page.waitForFunction(
    () =>
      Number(
        document
          .querySelector("#cityResidents")
          .textContent.replace(/[^0-9]/g, ""),
      ) > 0,
    undefined,
    { timeout: 120000 },
  );
  await page.waitForFunction(
    () =>
      !/first neighborhood|establish your city/.test(
        document.querySelector("#pexiTitle").textContent,
      ),
  );
  assert.deepEqual(errors, []);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => {
    const advisor = document
      .querySelector("#pexiAdvisor")
      .getBoundingClientRect();
    const bar = document.querySelector("#planningBar").getBoundingClientRect();
    return advisor.top >= bar.bottom;
  });
  assert(await page.locator("#pexiAdvisor").isVisible());
  const bounds = await page.locator("#pexiAdvisor").boundingBox();
  assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390);
  console.log(
    "PASS PEXI live founding, review, freight navigation, pause, minimize, occupancy and narrow viewport",
  );
} finally {
  await browser.close();
}
