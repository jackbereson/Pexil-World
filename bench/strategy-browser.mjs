import { clickTool } from "./planning-tools.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  p.setDefaultTimeout(30000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await p.goto("http://localhost:5194/?mode=planning&size=12");
  await p.waitForSelector("#foundSettlement");
  await p.click("#planPause");
  await p.click("#foundSettlement");
  await p.waitForSelector("#directiveForm");
  await p.fill("#directiveTarget", "48");
  await p.fill("#starterJobs", "32");
  await p.click("#assessDirective");
  await p.waitForSelector("#proposalReview");
  await p.click("#approveProposal");
  for (let i = 0; i < 12; i++) {
    await p.click("#nextDay");
    await p.waitForFunction(
      () =>
        !document.querySelector("#nextDay").disabled &&
        document.querySelector("#nextDay").textContent === "Skip day",
    );
  }
  await clickTool(p, "financeTool");
  await p.waitForSelector("#financePanel");
  await p.click("#goalTab");
  assert.match(await p.locator("#cityStage").textContent(), /town/);
  assert.match(await p.locator("#milestoneList").textContent(), /town earned/);
  await p.click("#policyTab");
  await p.fill("#taxRate", "20");
  await p.fill("#rentCap", "10");
  await p.click("#applyPolicy");
  await p.waitForFunction(
    () =>
      !document.querySelector("#applyPolicy").disabled &&
      document.querySelector("#taxRate").value === "20",
  );
  await p.click("#budgetTab");
  await p.fill("#loanAmount", "25000");
  await p.click("#borrowLoan");
  await p.waitForFunction(() =>
    document.querySelector("#financeMetrics").textContent.includes("25,000"),
  );
  await p.fill("#loanAmount", "10000");
  await p.click("#repayLoan");
  await p.waitForFunction(() =>
    document.querySelector("#financeMetrics").textContent.includes("15,000"),
  );
  await p.screenshot({ path: "bench/m6-finance.png" });
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    p.click("#planSave"),
  ]);
  const data = JSON.parse(await fs.readFile(await download.path(), "utf8"));
  await p.fill("#loanAmount", "1000");
  await p.click("#repayLoan");
  await p.waitForFunction(() =>
    document.querySelector("#financeMetrics").textContent.includes("14,000"),
  );
  await p.setInputFiles("#file", {
    name: "city.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await p.waitForFunction(() =>
    document.querySelector("#financeMetrics").textContent.includes("15,000"),
  );
  await p.click("#financePlans");
  await p.waitForSelector("#portfolio");
  assert.match(await p.locator("#planList").textContent(), /complete/);
  assert.deepEqual(errors, []);
  console.log(
    "PASS M6 browser: earned town, policy application, loan/repayment and restored portfolio",
  );
} finally {
  await browser.close();
}
