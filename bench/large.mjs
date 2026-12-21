import { exportBackup } from "./planning-tools.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 820 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await p.goto("http://localhost:5194/?size=128&perf&population=100000");
  const hud = p.locator("#perf");
  await hud.filter({ hasText: "16384 plots loaded" }).waitFor();
  await hud.filter({ hasText: "100,000 residents" }).waitFor();
  await hud.filter({ hasText: /[1-9]\d* drawn/ }).waitFor();
  // Allow the first interval, including shader compilation, to roll off.
  await p.waitForTimeout(1700);
  console.log(await hud.innerText());
  await p.screenshot({ path: "bench/large.png" });
  const settled = () => p.waitForSelector('canvas[data-pending="0"]');
  await p.click("#play");
  await settled();
  const snapshot = () => p.locator("#world").evaluate((c) => c.toDataURL());
  const initial = await snapshot();
  // Change LOD, regenerate, undo and return before any worker can reply.
  await p.evaluate(() => {
    for (const id of ["out", "out", "out", "out", "generate", "undo", "home"])
      document.getElementById(id).click();
  });
  await settled();
  assert.ok((await snapshot()) === initial, "stale jobs changed paused frame");
  await p.click("#play");
  await p.mouse.click(682, 297);
  await p.selectOption("#kind", "8");
  await p.check("#lock");
  await p.click("#close");
  const [d] = await Promise.all([p.waitForEvent("download"), exportBackup(p, "save")]);
  const city = JSON.parse(await fs.readFile(await d.path()));
  assert.equal(city.lots.length, 16384);
  assert.ok(city.lots.some((l) => l.locked && l.kind === 8));
  for (let i = 0; i < city.zoom; i++) await p.click("#out");
  assert.ok(await p.locator("#out").isDisabled());
  await settled();
  await p.waitForTimeout(1800);
  console.log(await hud.innerText());
  await p.screenshot({ path: "bench/wide.png" });
  await p.click("#home");
  await p.mouse.move(850, 500);
  await p.mouse.down();
  await p.mouse.move(180, 230, { steps: 16 });
  await p.mouse.up();
  await p.setInputFiles("#file", await d.path());
  await p.waitForTimeout(1500);
  const [saved] = await Promise.all([
    p.waitForEvent("download"),
    exportBackup(p, "save"),
  ]);
  const restored = JSON.parse(await fs.readFile(await saved.path()));
  assert.deepEqual(restored.lots, city.lots);
  assert.equal(restored.x, city.x);
  assert.equal(restored.y, city.y);
  assert.deepEqual(errors, []);
  console.log("PASS 128x128");
} finally {
  await browser.close();
}
