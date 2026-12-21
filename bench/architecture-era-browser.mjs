import { chromium } from "playwright-core";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { exportBackup } from "./planning-tools.mjs";
import {
  architectures,
  architectureFootprint,
  eras,
  architectureLevels,
} from "../src/architectures.ts";

const output = process.argv[2] ?? "bench/era-visuals";
await fs.mkdir(output, { recursive: true });
const baseUrl = process.env.PIXELCITY_BASE_URL ?? "http://localhost:5194";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(baseUrl + "/?mode=sandbox&size=12&population=0");
  await page.waitForSelector("#scale:not(:empty)");
  await page.click("#play");
  await page.waitForSelector('canvas[data-pending="0"]');
  async function save() {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      exportBackup(page, "save"),
    ]);
    return JSON.parse(await fs.readFile(await download.path(), "utf8"));
  }
  const original = await save();
  const size = 12;
  for (const [tier, era] of eras.entries()) {
    const set = architectures.filter((a) => a.era === era);
    const services = set.filter((a) =>
      ["school", "clinic", "fire", "police"].includes(a.role),
    );
    const lots = original.lots.map(() => ({
      kind: -1,
      levels: 1,
      variant: 0,
      locked: false,
    }));
    const occupied = new Set();
    function place(design, anchor) {
      const group = architectureFootprint(anchor, size, design);
      if (!group.length || group.some((i) => occupied.has(i))) return false;
      for (const [part, i] of group.entries()) {
        occupied.add(i);
        lots[i] = {
          kind: design.base,
          design: design.id,
          levels: architectureLevels(design),
          variant: 0,
          locked: false,
          campusAnchor: design.parcels ? anchor : undefined,
          campusPart: design.parcels ? part : undefined,
        };
      }
      return true;
    }
    // The same street network, camera, seed and functional districts for each era.
    // Place large campuses first, then fill adjacent streets with ordinary models.
    const large = set.filter((a) => a.parcels);
    for (const design of large) {
      let placed = false;
      for (const i of [
        14, 17, 20, 38, 41, 44, 74, 77, 80, 98, 101, 104, 5, 8, 27, 50, 86, 112,
      ]) {
        if (place(design, i)) {
          placed = true;
          break;
        }
      }
      assert(placed, design.name);
    }
    const targets = [0.55, 0.68, 0.8, 0.9];
    for (let i = 0; i < lots.length; i++) {
      if (occupied.has(i)) continue;
      const x = i % size,
        y = Math.floor(i / size);
      if ((x === 5 || x === 6) && (y === 5 || y === 6)) continue;
      if (x === 0 || y === 0 || x === size - 1 || y === size - 1) {
        if (tier === 0 && i % 3 !== 0) continue;
      }
      const hash = (i * 2654435761 + 1842) >>> 0;
      if (hash % 100 >= targets[tier] * 100) continue;
      const older =
        tier > 0 &&
        (Math.abs(x - 6) + Math.abs(y - 6) > 6 || (hash >>> 12) % 100 < 22);
      const oldSet = older
        ? architectures.filter((a) => a.era === eras[tier - 1])
        : set;
      const role =
        y < 4
          ? "industry"
          : x > 6 && y > 3 && y < 8
            ? "employment"
            : "residential";
      if (hash % 11 === 0) {
        place(architectures[134], i);
        continue;
      }
      const pool = oldSet.filter((a) => a.role === role);
      const small = pool.filter((a) => !a.parcels);
      if (!small.length) {
        const fallback = architectures.filter(
          (a) =>
            a.era === eras[Math.max(0, tier - 1)] &&
            a.role === role &&
            !a.parcels,
        );
        if (fallback.length) place(fallback[(hash >>> 8) % fallback.length], i);
        continue;
      }
      if (small.length) place(small[(hash >>> 8) % small.length], i);
    }
    for (const service of services.filter((a) => !a.parcels)) {
      const i = [62, 65, 89, 92, 52, 95].find((x) => !occupied.has(x));
      if (i !== undefined) place(service, i);
      else {
        const fallback = lots.findIndex(
          (l, index) =>
            l.kind < 0 && index > 12 && index < 132 && !occupied.has(index),
        );
        if (fallback >= 0) place(service, fallback);
      }
    }
    // High-rise landmark is a deliberate skyline accent in the final scene.
    if (tier === 3) {
      for (const [design, site] of [
        [30, 66],
        [19, 67],
        [14, 54],
      ]) {
        if (!occupied.has(site)) place(architectures[design], site);
      }
    }
    const layout = {
      ...original,
      seed: 1842,
      sandboxEra: era,
      zoom: 1,
      x: 12,
      y: 12,
      time: 0,
      paused: true,
      lots,
    };
    await fs.writeFile(
      output + "/" + era.toLowerCase() + ".json",
      JSON.stringify(layout),
    );
    await page.setInputFiles("#file", {
      name: era + ".json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(layout)),
    });
    await page.waitForFunction(() => !document.querySelector("#file").value);
    await page.waitForSelector('canvas[data-pending="0"]');
    const restored = await save();
    assert.equal(
      restored.lots.filter((l) => l.design !== undefined).length,
      occupied.size,
      era,
    );
    await page.keyboard.press("h");
    await page.screenshot({
      path: output + "/" + era.toLowerCase() + "-day.png",
    });
    await page.keyboard.press("h");
    await page.click("#in");
    await page.waitForSelector('canvas[data-pending="0"]');
    await page.keyboard.press("h");
    await page.screenshot({
      path: output + "/" + era.toLowerCase() + "-detail.png",
    });
    await page.keyboard.press("h");
    await page.click("#night");
    await page.keyboard.press("h");
    await page.screenshot({
      path: output + "/" + era.toLowerCase() + "-night.png",
    });
    await page.keyboard.press("h");
    await page.click("#day");
    console.log(
      era,
      occupied.size,
      "commissioned visual parcels in Sandbox fixture",
    );
  }
  await page.click("#settings");
  await page.selectOption("#sandboxEra", "Settlement");
  await page.waitForSelector('canvas[data-pending="0"]');
  const preset = await save();
  assert.equal(preset.sandboxEra, "Settlement");
  assert(
    preset.lots.every(
      (l) =>
        l.design === undefined ||
        architectures[l.design].era === "Settlement" ||
        l.design === 134,
    ),
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
