import { chromium } from "playwright-core";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const results = [];
try {
  for (const map of ["classic", "organic"]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 980 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const began = Date.now();
    await page.goto(`http://localhost:5194/?mode=planning&size=128&map=${map}`);
    await page.waitForSelector(
      map === "organic" ? "#terrainPanel" : "#foundSettlement",
    );
    const readyMs = Date.now() - began;
    await page.waitForTimeout(750);
    const timing = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const times = [];
          let last = performance.now();
          const start = last;
          function frame(time) {
            times.push(time - last);
            last = time;
            if (time - start < 2500) requestAnimationFrame(frame);
            else {
              times.sort((a, b) => a - b);
              resolve({
                frames: times.length,
                fps: (times.length * 1000) / (time - start),
                p95FrameMs: times[Math.floor(times.length * 0.95)],
              });
            }
          }
          requestAnimationFrame(frame);
        }),
    );
    assert.deepEqual(errors, []);
    results.push({ map, size: 128, readyMs, ...timing });
    await page.close();
  }
  await fs.writeFile(
    "bench/m7-map-performance.json",
    JSON.stringify(results, null, 2) + "\n",
  );
  console.log(results);
} finally {
  await browser.close();
}
