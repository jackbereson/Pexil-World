import { exportBackup } from "./planning-tools.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 820 } });
  p.setDefaultTimeout(7000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await p.goto("http://localhost:5194/?perf");
  const lanes = (n) =>
    p
      .locator("#perf")
      .filter({ hasText: n + " lanes" })
      .waitFor();
  await lanes(264);
  await p.keyboard.press("b");
  await p.click("#heat");
  await p.mouse.click(605, 419);
  await p
    .locator("#roadInfo")
    .filter({ hasText: /Street .*\// })
    .waitFor();
  console.log(await p.innerText("#roadInfo"));
  await p.selectOption("#roadMode", "3");
  await p.click("#roadApply");
  await lanes(262);
  await p.keyboard.press("p");
  await p.screenshot({ path: "bench/road-editor.png" });
  const save = async () => {
    const [d] = await Promise.all([
      p.waitForEvent("download"),
      exportBackup(p, "save"),
    ]);
    return JSON.parse(await fs.readFile(await d.path()));
  };
  const saved = await save();
  assert.equal(saved.roads.filter((x) => x === 3).length, 1);
  await p.click("#undo");
  assert.deepEqual((await save()).roads, []);
  const load = async (data) =>
    p.setInputFiles("#file", {
      name: "test.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
  await load(saved);
  await p.waitForFunction(
    () => document.querySelector("#roadMode").value === "3",
  );
  await p.selectOption("#roadMode", "1");
  await p.click("#roadApply");
  assert.ok((await save()).roads.includes(1));
  await load({ ...saved, roads: saved.roads.map(() => 3) });
  await p.locator("#notice").waitFor();
  assert.ok((await save()).roads.includes(1));
  await p.click("#roadReset");
  assert.deepEqual((await save()).roads, []);
  await p.keyboard.press("Escape");
  assert.ok(await p.isHidden("#roadPanel"));
  console.log("PASS roads");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
