import { exportBackup, toggleSimulation } from "./planning-tools.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const size of [12, 32]) {
    const page = await browser.newPage({
      viewport: { width: 1360, height: 900 },
    });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.goto(`http://localhost:5194/?mode=planning&size=${size}`);
    await page.waitForSelector("#foundSettlement");
    await toggleSimulation(page);
    await page.screenshot({ path: `bench/m1-founding-${size}.png` });
    const originalName = await page.locator("#settlementName").inputValue();
    await page.locator("#foundingForm .random-name-button").click();
    assert.notEqual(
      await page.locator("#settlementName").inputValue(),
      originalName,
    );
    const startingBudget = page.locator("#startingBudget");
    assert.equal(await startingBudget.inputValue(), "2000000000");
    await startingBudget.press("End");
    assert.equal(await startingBudget.inputValue(), "10000000000");
    await startingBudget.press("Home");
    assert.equal(await startingBudget.inputValue(), "100000");
    const funds = size === 32 ? 2_000_000_000 : 500_000;
    await startingBudget.fill(String(funds));
    await page.fill("#settlementName", "Neon Bay");
    await page.click("#foundSettlement");
    await page.waitForSelector("#directiveForm");
    const budget = page.locator("#directiveBudget");
    assert.equal(await budget.getAttribute("max"), String(funds));
    assert.equal(await budget.inputValue(), String(funds));
    await budget.press("End");
    assert.equal(await budget.inputValue(), String(funds));
    await budget.press("ArrowRight");
    assert.equal(await budget.inputValue(), String(funds));
    await page.fill("#directiveTarget", size === 32 ? "360" : "48");
    await page.click("#assessDirective");
    await page.waitForSelector("#proposalReview");
    assert.equal(await page.locator("#approveProposal").isEnabled(), true);
    if (size === 32) assert.match(await page.locator("#proposalNumbers").textContent(), /205,240/);
    await page.screenshot({ path: `bench/m1-proposal-${size}.png` });
    await page.click("#reviseProposal");
    await page.fill("#directiveBudget", "1");
    await page.click("#assessDirective");
    await page.waitForSelector("#proposalReview");
    assert.equal(await page.locator("#approveProposal").isDisabled(), true);
    assert.match(
      await page.locator("#proposalBlockers").textContent(),
      /budget/,
    );
    await page.locator("#useAvailableBudget").click();
    await page.waitForFunction(() => !document.querySelector("#approveProposal").disabled);
    assert.equal(await budget.inputValue(), String(funds));
    if (size === 12) {
      await page.click("#reviseProposal");
      await page.fill("#directiveBudget", "150000");
      await page.fill("#directiveTarget", "36");
      await page.click("#assessDirective");
      await page.waitForSelector("#proposalReview");
    }
    await page.click("#approveProposal");
    await page.waitForSelector("#portfolio");
    assert(Number(await budget.getAttribute("max")) < funds);
    assert.equal(await budget.inputValue(), await budget.getAttribute("max"));
    if (size === 32) {
      assert.equal(await budget.getAttribute("max"), String(funds - 205_240));
      assert.match(await page.locator("#cityTreasuryText").getAttribute("title"), /205,240 committed/);
    }
    assert(
      Number(await budget.inputValue()) <=
        Number(await budget.getAttribute("max")),
    );
    assert.match(
      await page.locator("#planList").textContent(),
      /Survey area · residential/,
    );
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      exportBackup(page),
    ]);
    const data = JSON.parse(await fs.readFile(await download.path(), "utf8"));
    assert(data.lots.every((lot) => lot.kind === -1));
    assert.equal(data.simulation.count, 0);
    await page.setInputFiles("#file", {
      name: "city.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
    await page.waitForFunction(
      () => document.querySelector("#cityTitle").textContent === "NEON BAY",
    );
    assert.match(
      await page.locator("#planList").textContent(),
      /Survey area · residential/,
    );
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      `PASS M1 ${size}×${size}: survey, founding, proposal, budget blocker, revise, approve, persist`,
    );
  }
} finally {
  await browser.close();
}
