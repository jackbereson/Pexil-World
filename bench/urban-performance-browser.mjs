import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { clickControl, chooseControl } from "./planning-tools.mjs";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const start = performance.now();
  await page.goto(
    "http://localhost:5194/?mode=sandbox&size=128&population=1000",
  );
  await page.waitForSelector('canvas[data-pending="0"]');
  const readyMs = performance.now() - start;
  await page.click("#play");
  await page.click("#settings");
  await chooseControl(page, "sandboxLayoutStyle", "hybrid");
  await clickControl(page, "#previewSandboxLayout");
  await page.waitForFunction(
    () => !document.querySelector("#applySandboxLayout").disabled,
  );
  const previewStarted = performance.now();
  await clickControl(page, "#applySandboxLayout");
  await page.waitForSelector("#edit", { state: "hidden" });
  await page.waitForSelector('canvas[data-pending="0"]');
  const applyMs = performance.now() - previewStarted;
  await page.click("#play");
  const timing = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const times = [];
        let previous = performance.now();
        const started = previous;
        function frame(now) {
          times.push(now - previous);
          previous = now;
          if (now - started < 2500) requestAnimationFrame(frame);
          else {
            times.sort((a, b) => a - b);
            resolve({
              frames: times.length,
              fps: (times.length * 1000) / (now - started),
              p95FrameMs: times[Math.floor(times.length * 0.95)],
            });
          }
        }
        requestAnimationFrame(frame);
      }),
  );
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      size: 128,
      style: "hybrid",
      residents: 1000,
      readyMs,
      applyMs,
      ...timing,
    }),
  );
  await page.screenshot({ path: "bench/urban-128-hybrid.png" });
} finally {
  await browser.close();
}
