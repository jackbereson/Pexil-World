import { exportBackup } from "./bench/planning-tools.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  let p = await b.newPage({ viewport: { width: 1360, height: 820 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await p.goto("http://localhost:5194/?mode=sandbox");
  await p.waitForSelector("#scale:not(:empty)");
  await p.click("#play");
  await p.waitForSelector('canvas[data-pending="0"]');
  async function download(id) {
    const [d] = await Promise.all([
      p.waitForEvent("download"),
      ["save", "saveSimulation"].includes(id) ? exportBackup(p, id) : p.click("#" + id),
    ]);
    return fs.readFile(await d.path());
  }
  const save = async () => JSON.parse((await download("save")).toString());
  const base = await save();
  assert.equal(base.lots.length, 144);
  await p.mouse.click(682, 297);
  const index = Number((await p.innerText("#name")).split(" ")[1]) - 1;
  await p.selectOption("#kind", "0");
  await p.check("#lock");
  await p.click("#close");
  await p.fill("#seed", "8213");
  await p.click("#generate");
  const edited = await save();
  assert.equal(edited.lots[index].kind, 0);
  assert(edited.lots[index].locked);
  assert.equal(edited.seed, 8213);
  await p.click("#undo");
  assert.equal((await save()).seed, 1842);
  await p.click("#settings");
  await p.locator("#density").press("Home");
  assert.equal((await save()).density, 20);
  await p.click("#close");
  await p.click("#night");
  await p.setInputFiles("#file", {
    name: "demo.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(base)),
  });
  await p.waitForSelector("#day.active");
  assert.deepEqual(await save(), base);
  const png = await download("export");
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.equal(png.readUInt32BE(16), 1360);
  await p.click("#sunset");
  await p.screenshot({ path: "evening.png" });
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(150);
  await p.screenshot({ path: "mobile.png" });
  const layouts = new Set();
  for (let seed = 401; seed <= 420; seed++) {
    // Chrome limits repeated downloads per page. Exercise the full set across
    // fresh contexts using the original layout as the starting point.
    if ((seed - 401) % 5 === 0) {
      await p.close();
      p = await b.newPage({ viewport: { width: 390, height: 844 } });
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      await p.goto("http://localhost:5194/?mode=sandbox");
      await p.waitForSelector("#scale:not(:empty)");
      await p.click("#play");
    }
    await p.fill("#seed", String(seed));
    await p.click("#generate");
    const city = await save();
    assert.equal(city.seed, seed);
    assert.equal(city.lots.length, 144);
    layouts.add(JSON.stringify(city.lots));
  }
  assert.equal(layouts.size, 20);
  await p.fill("#seed", "1842");
  await p.click("#generate");
  assert.deepEqual((await save()).lots, base.lots);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: edit, lock, seed, undo, density, JSON round-trip, export, lighting, resize",
  );
} finally {
  await b.close();
}
