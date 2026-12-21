import { clickControl, revealControl, exportBackup, toggleSimulation } from "./planning-tools.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const size of [12, 32]) {
    const p = await browser.newPage({ viewport: { width: 1360, height: 820 } });
    p.setDefaultTimeout(20000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await p.goto(`http://localhost:5194/?mode=planning&size=${size}`);
    await p.waitForSelector("#planningPanel");
    await p.waitForFunction(() =>
      document.querySelector("#calendar").textContent.includes("Year 1"),
    );
    await toggleSimulation(p);
    const save = async () => {
      const [download] = await Promise.all([
        p.waitForEvent("download"),
        exportBackup(p),
      ]);
      return JSON.parse(await fs.readFile(await download.path(), "utf8"));
    };
    const start = await save();
    assert.equal(start.simulation.count, 0);
    assert(start.lots.every((lot) => lot.kind === -1));
    await clickControl(p, "#captureArea");
    await (await revealControl(p, "#areaName")).fill("Persistent survey");
    await clickControl(p, "#confirmArea");
    const captured = await save();
    assert.equal(captured.planning.areas.at(-1).name, "Persistent survey");
    await p.mouse.move(700, 380);
    await p.mouse.down();
    await p.mouse.move(920, 440, { steps: 10 });
    await p.mouse.up();
    await p.mouse.move(1000, 400);
    await p.mouse.wheel(0, -120);
    const panned = await save();
    assert.deepEqual(panned.planning, captured.planning);
    assert.equal(panned.simulation.hash, captured.simulation.hash);
    await p.setInputFiles("#file", {
      name: "city.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(captured)),
    });
    await p.waitForFunction(
      () =>
        document.querySelector("#areaTitle").textContent ===
        "Persistent survey",
    );
    const restored = await save();
    assert.deepEqual(restored.planning, captured.planning);
    assert.equal(restored.simulation.hash, captured.simulation.hash);
    await p.screenshot({ path: `bench/planning-empty-${size}.png` });
    assert.deepEqual(errors, []);
    await p.close();
    console.log(
      `PASS ${size}×${size} survey, navigation and exact paused snapshot`,
    );
  }
  const p = await browser.newPage({ viewport: { width: 1360, height: 820 } });
  p.setDefaultTimeout(20000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await p.goto("http://localhost:5194/?mode=planning&scenario=city&size=12");
  await p.waitForSelector('canvas[data-pending="0"]');
  await p.selectOption("#areaPicker", "south-bank");
  await p.waitForFunction(() =>
    document.querySelector("#areaMetrics").textContent.includes("Residents"),
  );
  await p.screenshot({ path: "bench/planning-city.png" });
  await p.selectOption("#areaPicker", "harbor");
  await p.mouse.move(1000, 400);
  await p.mouse.wheel(0, 120);
  await p.selectOption("#areaPicker", "south-bank");
  assert.equal(await p.innerText("#areaTitle"), "South Bank");
  assert.deepEqual(errors, []);
  console.log("PASS populated-map area navigation");
} finally {
  await browser.close();
}
