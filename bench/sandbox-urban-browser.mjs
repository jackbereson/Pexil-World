import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { layoutStyles } from "../src/urban-layout.ts";
import { clickControl, revealControl, chooseControl, exportBackup } from "./planning-tools.mjs";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://localhost:5194/?mode=sandbox&size=32");
  await page.waitForSelector('canvas[data-pending="0"]');
  await page.click("#play");
  await page.click("#settings");
  await revealControl(page, "#sandboxLayoutStyle + .option-grid");
  assert.equal(await page.locator("#sandboxLayoutStyle option").count(), 37);
  for (const [style] of layoutStyles) {
    await chooseControl(page, "sandboxLayoutStyle", style);
    await clickControl(page, "#previewSandboxLayout");
    await page.waitForFunction(
      () => !document.querySelector("#applySandboxLayout").disabled,
    );
    assert.match(
      await page.locator("#sandboxLayoutSummary").textContent(),
      /[1-9][0-9]* streets/,
    );
  }
  await chooseControl(page, "sandboxLayoutStyle", "bagua");
  await clickControl(page, "#previewSandboxLayout");
  await page.waitForFunction(
    () => !document.querySelector("#applySandboxLayout").disabled,
  );
  await page.screenshot({ path: "bench/sandbox-urban-preview.png" });
  await clickControl(page, "#applySandboxLayout");
  await page.waitForSelector("#edit", { state: "hidden" });
  await page.waitForSelector('canvas[data-pending="0"]');
  const save = async () => {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      exportBackup(page, "save"),
    ]);
    return JSON.parse(await fs.readFile(await download.path(), "utf8"));
  };
  const urban = await save();
  assert.equal(urban.version, 2);
  assert.equal(urban.sandboxPreset, "bagua");
  assert(urban.lots.some((l) => l.urbanYaw !== undefined && l.kind >= 0));
  await page.screenshot({ path: "bench/sandbox-urban-built.png" });
  await page.click("#undo");
  await page.waitForFunction(() => document.querySelector("#undo").disabled);
  assert.equal((await save()).version, 1);
  await page.setInputFiles("#file", {
    name: "sandbox-urban.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(urban)),
  });
  await page.waitForFunction(
    () => document.querySelector("#file").value === "",
  );
  const reopened = await save();
  assert.equal(reopened.sandboxPreset, "bagua");
  assert.equal(reopened.simulation.hash, urban.simulation.hash);
  assert.deepEqual(errors, []);
  console.log(
    "PASS all 36 sandbox gallery previews, Bagua direct application, undo and exact snapshot reopen",
  );
} finally {
  await browser.close();
}
