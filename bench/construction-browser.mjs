import { clickTool, exportBackup, toggleSimulation } from "./planning-tools.mjs";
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
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.goto(`http://localhost:5194/?mode=planning&size=${size}`);
    await page.waitForSelector("#foundSettlement");
    await toggleSimulation(page);
    await page.click("#foundSettlement");
    await page.waitForSelector("#directiveForm");
    await page.fill("#directiveTarget", "48");
    await page.fill("#starterJobs", "32");
    await page.click("#assessDirective");
    await page.waitForSelector("#proposalReview");
    assert.equal(await page.locator("#approveProposal").isEnabled(), true);
    await page.click("#approveProposal");
    await page.waitForSelector("#portfolio");
    const advance = async () => {
      const before = await page.locator("#calendar").textContent();
      await page.click("#nextDay");
      await page.waitForFunction(
        (text) => document.querySelector("#calendar").textContent !== text,
        before,
      );
      await page.waitForFunction(
        () =>
          !document.querySelector("#nextDay").disabled &&
          document.querySelector("#nextDay").textContent === "Skip day",
      );
    };
    const save = async () => {
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        exportBackup(page),
      ]);
      return JSON.parse(await fs.readFile(await download.path(), "utf8"));
    };
    await advance();
    assert.match(await page.locator("#planList").textContent(), /1 building/);
    const mid = await save();
    assert.equal(mid.simulation.count, 0);
    assert(mid.lots.every((lot) => lot.kind < 0));
    for (let day = 0; day < 10; day++) await advance();
    assert.match(
      await page.locator("#cityResidents").textContent(),
      /64 residents/,
    );
    await page.waitForSelector('canvas[data-pending="0"]');
    await page.screenshot({ path: `bench/m2-construction-${size}.png` });
    const done = await save();
    assert(done.lots.some((lot) => lot.kind === 0));
    assert(done.lots.some((lot) => lot.kind === 1));
    await clickTool(page, "planPortfolio");
    await clickTool(page, "exploreArea");
    await page.click("#showImpact");
    await page.waitForFunction(() =>
      document
        .querySelector("#impactMetrics")
        .textContent.includes("Occupied homes"),
    );
    assert.match(await page.locator("#impactMetrics").textContent(), /0 → 64/);
    await page.screenshot({ path: `bench/m2-impact-${size}.png` });
    await page.setInputFiles("#file", {
      name: "mid.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(mid)),
    });
    await page.waitForFunction(
      () =>
        document.querySelector("#cityResidents").textContent === "0 residents",
    );
    await page.waitForFunction(
      () => !document.querySelector("#nextDay").disabled,
    );
    const restored = await save();
    assert.equal(restored.simulation.hash, mid.simulation.hash);
    for (let day = 0; day < 10; day++) await advance();
    assert.match(
      await page.locator("#cityResidents").textContent(),
      /64 residents/,
    );
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      `PASS M2 ${size}×${size}: construction, residents, actual impact, mid-construction resume`,
    );
  }
} finally {
  await browser.close();
}
