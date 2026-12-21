import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 820 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket("**/*", () => {});
  await page.goto(
    "http://localhost:5194/?size=128&population=100000&perf&seed=1842",
  );
  await page
    .locator("#perf")
    .filter({ hasText: "100,000 residents" })
    .waitFor();
  await page.waitForSelector('#world[data-pending="0"]');
  await page.waitForTimeout(1600);
  await page.mouse.move(680, 390);
  const rows = [];
  const cycles = Number(process.env.ZOOM_CYCLES ?? 4);
  for (let cycle = 0; cycle < cycles; cycle++) {
    for (const sign of [1, -1]) {
      await page.evaluate(() => {
        const probe = (window.zoomProbe = {
          d: [],
          start: performance.now(),
          pending: 0,
        });
        const canvas = document.querySelector("#world");
        let prev = probe.start;
        // draw() publishes the scale after renderer.render. Count completed
        // city draws, including the work after interpolation finishes.
        probe.observer = new MutationObserver(() => {
          const now = performance.now();
          probe.d.push(now - prev);
          prev = now;
          probe.pending = Math.max(probe.pending, +canvas.dataset.pending);
        });
        probe.observer.observe(document.querySelector("#scale"), {
          childList: true,
        });
      });
      const steps = cycle === 0 && sign === 1 ? 3 : 4;
      for (let k = 0; k < steps; k++) await page.mouse.wheel(0, sign * 110);
      await page.waitForTimeout(285);
      await page.waitForSelector('#world[data-pending="0"]');
      const row = await page.evaluate(() => {
        const p = window.zoomProbe;
        p.observer.disconnect();
        const d = p.d.slice(1).sort((a, b) => a - b);
        const pct = (q) => +d[Math.ceil(q * d.length) - 1].toFixed(1);
        return {
          scale: document.querySelector("#scale").textContent,
          frames: d.length,
          fps: +((1000 * d.length) / d.reduce((a, b) => a + b, 0)).toFixed(1),
          p50: pct(0.5),
          p95: pct(0.95),
          worst: pct(1),
          peakPending: p.pending,
          ms: Math.round(performance.now() - p.start),
        };
      });
      rows.push(row);
      assert(row.frames > 0);
      assert.equal(row.scale, sign > 0 ? "28%" : "100%");
      await page.waitForTimeout(200);
    }
  }
  console.table(rows);
  // The overview should be evicted five seconds after the last reversal.
  const memory = () =>
    page
      .locator("#perf")
      .evaluate((h) =>
        Number(h.textContent.match(/([\d.]+) MiB plot geometry/)?.[1]),
      );
  await page.waitForTimeout(900);
  const warm = await memory();
  await page.waitForTimeout(5600);
  const settled = await memory();
  console.log({ warm, settled });
  assert(warm > settled && warm - settled <= 96.1);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
