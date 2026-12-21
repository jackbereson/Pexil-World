import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { setSimulationRate } from "./planning-tools.mjs";

const size = Number(process.env.UMAP_SIZE ?? 12);
const detailLimit = Math.min(size * size, 1024);
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  await page.routeWebSocket("**/*", () => {});
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /GL_|WebGL|shader|THREE/i.test(message.text())) errors.push(message.text());
  });
  await page.addInitScript(() => {
    window.previewLots = new Set();
    window.previewRequests = 0;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (data, ...args) {
      if (Array.isArray(data) && data[0]?.lot) {
        window.previewRequests += data.length;
        for (const job of data) window.previewLots.add(job.id);
      }
      return post.call(this, data, ...args);
    };
  });

  await page.goto(`http://localhost:5194/?mode=planning&scenario=city&size=${size}&seed=1842`);
  await page.waitForSelector("#regionTool:not([hidden])");
  await setSimulationRate(page, 0);
  await page.click("#pexiMinimize");
  await page.waitForSelector('#world[data-pending="0"]');
  await page.evaluate(() => { window.previewLots.clear(); window.previewRequests = 0; });
  const opening = Date.now();
  await page.click("#regionTool");
  await page.waitForFunction((limit) => {
    const map = document.querySelector("#regionalCanvas").dataset;
    const [ready, expected] = (map.settlementDetail ?? "").split(",").map(Number);
    return map.mapStable === "true" && ready === limit && expected === ready;
  }, detailLimit, { timeout: 120000 });
  const openMs = Date.now() - opening;
  const status = await page.locator("#regionStatus").innerText();
  const buildings = Number(status.match(/(\d+) buildings/)?.[1]);
  assert(buildings > 48, `Dense fixture expected, got ${status}`);
  await page.evaluate(() => {
    window.previewFrames = [];
    let last = performance.now();
    function sample(now) {
      window.previewFrames.push(now - last);
      last = now;
      window.previewSampler = requestAnimationFrame(sample);
    }
    window.previewSampler = requestAnimationFrame(sample);
  });
  await page.locator('#universalLabels [data-map-target="neon-bay"]').hover();
  const started = Date.now();
  await page.mouse.wheel(0, -250);
  await page.waitForFunction(() => {
    const map = document.querySelector("#regionalCanvas").dataset;
    return Number(map.mapZoom) < 0.45 && map.mapStable === "true";
  }, null, { timeout: 120000 });
  const stats = await page.evaluate(() => {
    cancelAnimationFrame(window.previewSampler);
    const [ready, expected, reused, infrastructure] = document.querySelector("#regionalCanvas").dataset.settlementDetail.split(",").map(Number);
    const frames = window.previewFrames.slice(1).sort((a, b) => a - b);
    return { ready, expected, reused, infrastructure, generated: window.previewLots.size, requests: window.previewRequests,
      p50: frames[Math.floor(frames.length * 0.5)], p95: frames[Math.floor(frames.length * 0.95)] };
  });
  assert.equal(stats.ready, detailLimit, "The bounded parcel window must have its real geometry");
  assert.equal(stats.expected, stats.ready);
  assert.equal(stats.infrastructure, 1, "The regional city must include its transport infrastructure");
  assert(stats.reused > 0, "Existing city geometry must be reused");
  assert.deepEqual(errors, []);
  const capture = await page.screenshot({ path: process.env.SETTLEMENT_CAPTURE });
  if (size === 12) {
    // Fixed-seed 1440 × 980 fixture: check three pavement sections outside the
    // parcel grid. Missing perimeter-road paint leaves orange desert pixels.
    const pavement = await page.evaluate(async (png) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const context = canvas.getContext("2d");
      context.drawImage(img, 0, 0);
      return [[895, 738], [625, 511], [1156, 486]].map(([x, y]) => {
        const rgba = context.getImageData(x - 3, y - 3, 7, 7).data;
        let dark = 0;
        for (let i = 0; i < rgba.length; i += 4) {
          const rgb = [rgba[i], rgba[i + 1], rgba[i + 2]];
          if (Math.max(...rgb) < 130 && Math.max(...rgb) - Math.min(...rgb) < 70) dark++;
        }
        return dark;
      });
    }, capture.toString("base64"));
    assert(pavement.every((pixels) => pixels >= 18), `Missing highway sections: ${pavement}`);
  }
  console.log(`PASS ${size}x${size} close regional preview: ${buildings} buildings, ${Date.now() - started} ms`, { ...stats, openMs });
  await page.mouse.wheel(0, 250);
  await page.waitForFunction(() => {
    const map = document.querySelector("#regionalCanvas").dataset;
    return Number(map.mapZoom) > 0.9 && map.mapStable === "true";
  });
  await page.mouse.wheel(0, -250);
  await page.waitForFunction(() => {
    const map = document.querySelector("#regionalCanvas").dataset;
    return Number(map.mapZoom) < 0.45 && map.mapStable === "true";
  });
  assert.equal(await page.evaluate(() => window.previewRequests), stats.requests, "Reversing the wheel must not queue the same city models again");
  const entering = Date.now();
  await page.mouse.wheel(0, -105);
  await page.waitForSelector("#regionalPanel", { state: "hidden" });
  const entryMs = Date.now() - entering;
  await page.waitForSelector('#world[data-pending="0"]');
  const handoff = Number(await page.locator("#world").getAttribute("data-handoff"));
  const entryRequests = await page.evaluate(() => window.previewRequests) - stats.requests;
  assert(handoff > 0 || entryRequests === 0, "The editor must reuse matching preview meshes when it needs additional parcels");
  console.log("City handoff", { entryMs, readyMs: Date.now() - entering, handoff, entryRequests });
  assert.match(await page.locator("#cityTitle").innerText(), /NEON BAY/i);
  assert.deepEqual(errors, []);
  if (process.env.CITY_CAPTURE) await page.screenshot({ path: process.env.CITY_CAPTURE });
  await page.mouse.move(800, 420);
  await page.mouse.wheel(0, 110);
  await page.waitForSelector("#regionalPanel");
  const returning = Date.now();
  await page.mouse.wheel(0, -110);
  await page.waitForSelector("#regionalPanel", { state: "hidden" });
  await page.waitForSelector('#world[data-pending="0"]');
  console.log("Warm wheel return", { readyMs: Date.now() - returning });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
