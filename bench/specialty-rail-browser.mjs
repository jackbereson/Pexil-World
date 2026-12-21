import { chromium } from "playwright-core";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { exportBackup, toggleSimulation } from "./planning-tools.mjs";
import { commissionRailCity } from "./specialty-rail-fixture.mjs";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(
    (process.env.PIXELCITY_BASE_URL ?? "http://localhost:5194") +
      "/?mode=planning&size=12",
  );
  await page.waitForSelector("#foundSettlement");
  await toggleSimulation(page);
  await page.click("#foundSettlement");
  await page.waitForSelector("#directiveForm");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportBackup(page),
  ]);
  const backup = JSON.parse(await fs.readFile(await download.path(), "utf8"));
  // This is a normally funded, simulated Wasm save containing real residents,
  // real station operations and a completed journey.
  const { run, state, report, census } = commissionRailCity(
    backup.planning.cityId,
  );
  const bytes = run.snapshot();
  backup.version = 2;
  backup.seed = census.seed;
  backup.paused = true;
  backup.lots = state.sites.map((site, i) => ({
    kind: site.kind,
    levels: site.levels,
    locked: site.locked,
    variant: 0,
    ...(i === 30 ? { design: 57 } : i === 34 ? { design: 71 } : {}),
  }));
  backup.simulation = {
    count: report.count,
    data: Buffer.from(bytes).toString("base64"),
    hash: createHash("sha256").update(bytes).digest("hex"),
  };
  await page.setInputFiles("#file", {
    name: "specialty-rail-city.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await page.waitForFunction(() => !document.querySelector("#file").value);
  await page.click("#networkToolGroupToggle");
  await page.click("#transitTool");
  await page.waitForFunction(() =>
    document
      .querySelector("#transitRoutes")
      ?.textContent.includes("Batwing Station"),
  );
  const reportText = await page.locator("#transitRoutes").textContent();
  assert(reportText.includes("Clock Station"));
  assert.match(reportText, /\d+ completed/);
  await page
    .locator("#transitRoutes button", { hasText: "Focus route" })
    .click();
  await page.waitForSelector('canvas[data-pending="0"]');
  await page.screenshot({ path: "bench/specialty-rail-browser.png" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS funded rail service, complete city save import, actual route report and rendered route focus",
  );
} finally {
  await browser.close();
}
