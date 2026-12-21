import { toggleSimulation } from "./planning-tools.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("http://localhost:5194/?mode=planning&size=12");
  await page.waitForSelector("body > #pexiAdvisor:not([hidden])");
  const assertFloatingAdvisor = async (panelId) => {
    await page.waitForFunction((id) => {
      const advisor = document.querySelector("#pexiAdvisor");
      const bar = document.querySelector("#planningBar").getBoundingClientRect();
      const panel = document.querySelector(`#${id}`).getBoundingClientRect();
      const bounds = advisor.getBoundingClientRect();
      return advisor.parentElement === document.body &&
        getComputedStyle(advisor).position === "fixed" &&
        bounds.top >= bar.bottom && bounds.right >= innerWidth - 20 &&
        (bounds.left >= panel.right || bounds.bottom <= panel.top + 1);
    }, panelId);
  };
  await assertFloatingAdvisor("planningPanel");
  await page.waitForSelector("#foundSettlement");
  await toggleSimulation(page);
  await page.click("#pexiAction");
  await page.waitForSelector("#cityOverview");
  await page.locator("[data-quick-family=residential]").click();
  await page.waitForSelector("#proposalReview");
  assert.equal(
    await page.locator("#reviewTitle").textContent(),
    "Residential homes",
  );
  assert.equal(
    await page.locator("#reviewReady").textContent(),
    "Ready to build",
  );
  assert(await page.locator("#approveProposal").isEnabled());
  await page.screenshot({ path: "bench/overview-proposal.png" });
  await page.click("#approveProposal");
  await page.waitForSelector("#portfolio");
  for (let day = 0; day < 12; day++) {
    const date = await page.locator("#calendar").textContent();
    await page.click("#nextDay");
    await page.waitForFunction(
      (before) => document.querySelector("#calendar").textContent !== before,
      date,
    );
    await page.waitForFunction(
      () =>
        !document.querySelector("#nextDay").disabled &&
        document.querySelector("#nextDayText").textContent.trim() ===
          "Skip day",
    );
  }
  await page.click("#overviewHome");
  await page.waitForSelector("#cityOverview");
  await page.waitForFunction(() =>
    document.querySelector("#pexiTitle").textContent.includes("healthcare"),
  );
  await page.screenshot({ path: "bench/overview-town.png" });
  await page.click("#pexiAction");
  await page.waitForSelector("#proposalReview");
  assert.match(await page.locator("#reviewTitle").textContent(), /clinic/i);
  assert.match(
    await page.locator("#proposalNumbers").textContent(),
    /Estimated cost/,
  );
  assert(await page.locator("#approveProposal").isEnabled());
  await page.screenshot({ path: "bench/overview-clinic.png" });
  await page.click("#approveProposal");
  await page.waitForSelector("#portfolio");
  await page.click("#overviewHome");
  await page.click("#overviewFinance");
  await page.waitForSelector("#financePanel");
  await page.click("#overviewHome");
  await page.click("#regionTool");
  await page.waitForSelector("#regionalPanel:not([hidden])");
  await assertFloatingAdvisor("regionalPanel");
  await page.click("#regionReturn");
  await page.waitForSelector("#planningPanel:not([hidden])");
  await assertFloatingAdvisor("planningPanel");
  await page.setViewportSize({ width: 390, height: 844 });
  await assertFloatingAdvisor("planningPanel");
  await page.screenshot({ path: "bench/overview-mobile.png" });
  assert.equal(await page.locator(".panel-page-navigation").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS direct founding, quick neighborhood, live clinic recommendation, assessed approval, budget/region shortcuts, mobile",
  );
} finally {
  await browser.close();
}
