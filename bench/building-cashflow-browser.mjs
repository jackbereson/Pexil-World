import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { setSimulationRate } from "./planning-tools.mjs";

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
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://localhost:5194/");
  await page.click('[data-menu-action="profiles"]');
  await page.click('[data-menu-action="new"]');
  await page.fill('[name="profileName"]', "Building cashflow smoke");
  await page.fill('[name="cityName"]', "Cashflow Horizon");
  await page.locator('#profileForm button[type="submit"]').click();
  await page.waitForURL(/profile=/);
  await page.waitForSelector("#freeFoundingFields", { timeout: 60000 });
  await page.fill("#freeCityBudget", "500000");
  const bounds = await page.locator("#regionalCanvas").boundingBox();
  assert(bounds);
  const confirm = page.locator("#confirmCitySite");
  for (const [x, y] of [
    [0.48, 0.5], [0.44, 0.4], [0.36, 0.5], [0.55, 0.38],
    [0.5, 0.62], [0.58, 0.54], [0.33, 0.38],
  ]) {
    await page.mouse.click(bounds.x + bounds.width * x, bounds.y + bounds.height * y);
    await page.waitForTimeout(300);
    if (await confirm.isEnabled()) break;
  }
  assert(await confirm.isEnabled(), await page.locator("#foundingSiteStatus").textContent());
  await confirm.click();
  await page.waitForSelector("#regionalCanvas", { state: "hidden", timeout: 60000 });
  await setSimulationRate(page, 0);
  await page.waitForSelector("#directiveForm");
  await page.evaluate(() => {
    window.cashFeedbackObserved = [];
    const layer = document.querySelector("#buildingCashEffects");
    new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof HTMLElement && node.matches(".building-cash"))
            window.cashFeedbackObserved.push({ ...node.dataset, text: node.textContent });
        }
      }
    }).observe(layer, { childList: true });
  });
  await page.fill("#directiveTarget", "48");
  await page.fill("#starterJobs", "32");
  await page.click("#assessDirective");
  await page.waitForSelector("#proposalReview");
  await page.click("#approveProposal");
  await page.waitForSelector("#portfolio");
  const reserved = page.locator(".building-cash.reserved").first();
  await reserved.waitFor();
  assert.match(await reserved.textContent(), /−[\d,]+Reserved/);
  assert(Number(await reserved.getAttribute("data-amount")) > 0);
  assert(Number(await reserved.getAttribute("data-site")) < 144);
  assert.equal(await reserved.locator(".building-cash-value").evaluate(node => getComputedStyle(node).fontSize), "9px");
  if (process.env.CASH_SCREENSHOT_DIR) {
    await page.waitForTimeout(400);
    await page.screenshot({
      path: `${process.env.CASH_SCREENSHOT_DIR}/reserved.png`,
    });
  }
  async function advanceDay() {
    const day = await page.locator("#calendarDay").textContent();
    await page.click("#nextDay");
    await page.waitForFunction(
      (previous) =>
        document.querySelector("#calendarDay").textContent !== previous,
      day,
    );
    await page.waitForFunction(
      () =>
        !document.querySelector("#nextDay").disabled &&
        document.querySelector("#nextDayText").textContent.trim() ===
          "Skip day",
    );
  }
  for (let day = 0; day < 12; day++) await advanceDay();
  await page.waitForFunction(() => window.cashFeedbackObserved.some(effect => effect.kind === "spent") && window.cashFeedbackObserved.some(effect => effect.kind === "received"));
  const observed = await page.evaluate(() => window.cashFeedbackObserved);
  const spent = observed.find(effect => effect.kind === "spent");
  const received = observed.find(effect => effect.kind === "received");
  assert.match(spent.text, /−[\d,]+/);
  assert(Number(spent.amount) > 0);
  assert.match(received.text, /\+[\d,]+/);
  assert(Number(received.amount) > 0);
  await page.waitForTimeout(350);
  assert((await page.locator(".building-cash").count()) <= 6);
  if (process.env.CASH_SCREENSHOT_DIR) {
    if (!(await page.locator(".building-cash.received").count())) await advanceDay();
    await page.locator(".building-cash.received").first().waitFor();
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${process.env.CASH_SCREENSHOT_DIR}/received.png` });
  }
  await page.keyboard.press("h");
  await page.waitForFunction(
    () => !document.querySelector("#buildingCashEffects").children.length,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS building cash feedback: real commitments, spent payments, receipts, sparse labels and hide controls",
  );
} finally {
  await browser.close();
}
