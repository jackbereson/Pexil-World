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
  await page.goto("http://localhost:5194/?mode=planning&size=12");
  await page.waitForSelector("#foundSettlement");
  await setSimulationRate(page, 0);
  await page.fill("#startingBudget", "500000");
  await page.click("#foundSettlement");
  await page.waitForSelector("#directiveForm");
  await page.click("#cityTreasury");
  await page.waitForSelector("#treasuryContent");
  assert.equal(await page.locator("#treasuryBalance").textContent(), "500,000");
  assert.equal(
    await page.locator("#treasuryAvailable").textContent(),
    "500,000",
  );
  assert.equal(await page.locator("#treasuryIncomeTotal").textContent(), "0");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#treasuryPanel").isVisible(), false);
  await page.fill("#directiveTarget", "48");
  await page.fill("#starterJobs", "32");
  await page.click("#assessDirective");
  await page.waitForSelector("#proposalReview");
  await page.click("#approveProposal");
  await page.waitForSelector("#portfolio");
  await page.click("#cityTreasury");
  await page.waitForSelector("#treasuryContent");
  const cash = (id) => page.locator(`#${id}`).textContent();
  const amount = (value) => Number(value.replaceAll(",", ""));
  assert(amount(await cash("treasuryCommitted")) > 0);
  assert.equal(await cash("treasuryAvailable"), await cash("cityTreasuryText"));
  assert.equal(await cash("treasuryExpensesTotal"), "0");
  await page.click("#treasuryClose");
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
      document.querySelector("#nextDayText").textContent.trim() === "Skip day",
  );
  await page.click("#cityTreasury");
  await page.waitForSelector("#treasuryContent");
  await page.waitForFunction(
    () => document.querySelector("#treasuryExpensesTotal").textContent !== "0",
  );
  assert.equal(await cash("treasuryAvailable"), await cash("cityTreasuryText"));
  await page.click('#treasuryPanel [data-days="7"]');
  await page.waitForFunction(
    () =>
      document
        .querySelector('#treasuryPanel [data-days="7"]')
        .getAttribute("aria-pressed") === "true",
  );
  await page.click('#treasuryPanel [data-days="30"]');
  await page.waitForFunction(
    () =>
      document
        .querySelector('#treasuryPanel [data-days="30"]')
        .getAttribute("aria-pressed") === "true",
  );
  if (process.env.TREASURY_SCREENSHOT)
    await page.screenshot({ path: process.env.TREASURY_SCREENSHOT });
  await page.click("#treasuryTransactions");
  await page.waitForSelector(".treasury-transaction");
  assert.match(
    await page.locator("#treasuryTransactionRows").textContent(),
    /Construction/,
  );
  await page.click("#treasuryBudget");
  await page.waitForSelector("#financePanel");
  assert.equal(await page.locator("#treasuryPanel").isVisible(), false);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click("#cityTreasury");
  await page.waitForSelector("#treasuryContent");
  const panel = await page.locator("#treasuryPanel").boundingBox();
  assert(panel.x >= 0 && panel.x + panel.width <= 390);
  assert.deepEqual(errors, []);
  console.log(
    "PASS treasury browser: header entry, commitments, real expenses, period filters, transactions, budget link and mobile bounds",
  );
} finally {
  await browser.close();
}
