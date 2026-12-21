import { clickControl, revealControl, exportBackup } from "./planning-tools.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const directory = await mkdtemp(join(tmpdir(), "pexil-planetary-"));
const fixture = join(directory, "interstellar.json");
let browser;
try {
  execFileSync(process.execPath, ["--test", "bench/campaign.test.mjs"], {
    env: { ...process.env, PEXIL_PLANETARY_FIXTURE: fixture },
    stdio: "inherit",
  });
  const data = await readFile(fixture);
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://localhost:5194/?mode=planning&size=32");
  await page.waitForSelector("#foundSettlement");
  await page.setInputFiles("#file", {
    name: "planetary.json",
    mimeType: "application/json",
    buffer: data,
  });
  await page.waitForSelector("#regionalPanel");
  await page.waitForFunction(
    () =>
      document.querySelector("#regionLocation").value === "stone-ring" &&
      !document.querySelector("#regionLicense").hidden,
  );
  await revealControl(page, "#regionLicense");
  assert.equal(
    await page.locator("#regionLocation").inputValue(),
    "stone-ring",
  );
  assert.equal(await page.locator("#regionFound").isDisabled(), true);
  await clickControl(page, "#regionLicense");
  await page.waitForFunction(
    () => !document.querySelector("#regionFound").disabled,
  );
  await revealControl(page, "#regionSpecies + .option-grid");
  await page
    .locator('#regionSpecies + .option-grid button[data-value="kharuun"]')
    .click();
  await (await revealControl(page, "#regionName")).fill("Stone Ring");
  await (await revealControl(page, "#regionBudget")).fill("150000");
  await clickControl(page, "#regionFound");
  await page.waitForSelector("#regionCity");
  assert.match(await page.locator("#regionSummary").textContent(), /kharuun/);
  await page.screenshot({ path: "bench/m8-interstellar.png" });
  await clickControl(page, "#regionEnter");
  await page.waitForFunction(
    () => document.querySelector("#cityTitle").textContent === "STONE RING",
  );
  assert.equal(await page.locator("#worldTitle").textContent(), "STONE RING");
  assert.equal(await page.locator("#planningPanel").isVisible(), true);
  assert.equal(
    await page.locator("#lifeSupportOption").getAttribute("hidden"),
    null,
  );
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportBackup(page),
  ]);
  const offworldSave = await readFile(await download.path());
  await page.goto("http://localhost:5194/?mode=planning&size=32");
  await page.waitForSelector("#foundSettlement");
  await page.setInputFiles("#file", {
    name: "stone-ring.json",
    mimeType: "application/json",
    buffer: offworldSave,
  });
  await page.waitForFunction(() =>
    document.querySelector("#worldTitle").textContent === "STONE RING" &&
    document.querySelector("#cityTitle").textContent === "STONE RING",
  );
  await page.click("#regionTool");
  await page.waitForSelector("#regionalPanel");
  assert.match(
    await page.locator("#regionSummary").textContent(),
    /Life-support stock/,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS planetary browser: surveyed world, reserved orbital supplies, native license, Kharuun founding and local planning continuity",
  );
} finally {
  await browser?.close();
  await rm(directory, { recursive: true, force: true });
}
