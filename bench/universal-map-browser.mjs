import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { exportBackup, toggleSimulation } from "./planning-tools.mjs";
import { readFile } from "node:fs/promises";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  page.setDefaultTimeout(45000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      /GL_|WebGL|shader|THREE/i.test(message.text())
    )
      errors.push(message.text());
  });
  const size = Number(process.env.UMAP_SIZE ?? 12);
  await page.routeWebSocket("**/*", () => {});
  await page.goto(`http://localhost:5194/?mode=planning&size=${size}`);
  await page.waitForSelector("#foundSettlement");
  await page.click("#pexiMinimize");
  await toggleSimulation(page);
  await page.click("#foundSettlement");
  await page.waitForSelector("#directiveForm");
  await page.fill("#directiveTarget", "18");
  await page.fill("#starterJobs", "24");
  await page.click("#assessDirective");
  await page.waitForSelector("#proposalReview");
  await page.click("#approveProposal");
  await page.waitForSelector("#portfolio");
  await page.click("#regionTool");
  await page.waitForSelector("#regionalPanel");

  const map = page.locator("#regionalCanvas");
  const waitLevel = async (level) => {
    await page.waitForFunction((target) => {
      const canvas = document.querySelector("#regionalCanvas");
      return (
        canvas.dataset.renderedLevel === target &&
        canvas.dataset.mapStable === "true"
      );
    }, level);
  };
  const go = async (level) => {
    await page
      .locator(`#universalNavigation [data-map-level="${level}"]`)
      .click();
    await waitLevel(level);
    await page.screenshot({ path: `bench/umap-${level}.png` });
  };
  const calendar = await page.locator("#calendar").textContent();
  await waitLevel("region");
  assert.equal(await page.locator("#regionLocation").inputValue(), "neon-bay");
  await page.waitForSelector('#universalLabels [data-map-target="neon-bay"]');
  await page.screenshot({ path: "bench/umap-region.png" });
  const descend = async (id) => {
    await page.locator(`#universalLabels [data-map-target="${id}"]`).hover();
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -100);
  };
  const overview = async () => {
    await page.mouse.move(480, 425);
    for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 105);
    await page.waitForFunction(
      () =>
        Number(document.querySelector("#regionalCanvas").dataset.mapZoom) >=
        0.99,
    );
    await waitLevel("region");
  };
  assert.match(
    await page.locator("#regionStatus").innerText(),
    /queued|construction/i,
  );
  await page.mouse.move(480, 470);
  await page.mouse.wheel(0, -105);
  await page.waitForFunction(() =>
    document
      .querySelector("#regionStatus")
      .textContent.includes("No settlement"),
  );
  assert.equal(await page.locator("#regionCity").isVisible(), false);
  assert.equal(await page.locator("#regionFounding").isVisible(), false);
  await page.mouse.wheel(0, 105);
  await waitLevel("region");
  await descend("neon-bay");
  await overview();
  assert.equal(await page.locator("#regionCity").isVisible(), true);
  await page.evaluate(() => {
    window.intervals = [];
    let last;
    const record = (now) => {
      if (last) window.intervals.push(now - last);
      last = now;
      window.sampler = requestAnimationFrame(record);
    };
    window.sampler = requestAnimationFrame(record);
  });
  await descend("prism-coast");
  await page.waitForSelector("#regionFounding");
  await page.waitForFunction(
    () => document.querySelector("#regionalCanvas").dataset.mapZoom === "0.250",
  );
  await waitLevel("region");
  assert.equal(
    await page.locator("#regionLocation").inputValue(),
    "prism-coast",
  );
  assert.match(await page.locator("#regionStatus").innerText(), /Undeveloped/);
  assert.equal(await page.locator("#regionCity").isVisible(), false);
  console.log(
    "Region descent",
    await page.evaluate(() => {
      cancelAnimationFrame(window.sampler);
      const frames = window.intervals.sort((a, b) => a - b);
      return {
        frames: frames.length,
        p50: frames[Math.floor(frames.length * 0.5)],
        p95: frames[Math.floor(frames.length * 0.95)],
        fps:
          (1000 * frames.length) /
          frames.reduce((sum, value) => sum + value, 0),
      };
    }),
  );
  await page.screenshot({ path: "bench/umap-empty.png" });
  await overview();
  await descend("neon-bay");
  await page.waitForSelector("#regionalPanel", { state: "hidden" });
  await page.waitForSelector("#regionalCanvas", { state: "hidden" });
  await page.mouse.move(480, 425);
  await page.mouse.wheel(0, 110);
  await page.waitForSelector("#regionalPanel");
  await waitLevel("region");
  assert.equal(await map.getAttribute("data-map-zoom"), "0.250");
  await page.screenshot({ path: "bench/umap-close.png" });
  await overview();
  await page.mouse.move(490, 475);
  await page.mouse.wheel(0, 420);
  await page.mouse.wheel(0, 180);
  await waitLevel("planet");
  assert.equal(await page.locator("#universalLabels [data-map-target]:visible").count(), 4);
  await page.screenshot({ path: "bench/umap-planet.png" });
  await go("system");
  await page.waitForSelector('#universalLabels [data-map-target="terra"]');
  assert(
    await page.locator('#universalLabels [data-map-target="mars"]').count(),
  );
  await go("sector");
  await page.waitForSelector('#universalLabels [data-map-target="nymari"]');
  const nymari = page.locator('#universalLabels [data-map-target="nymari"]');
  assert.equal(await nymari.innerText(), "Nymari");
  assert.match(await nymari.getAttribute("title"), /destinations/);
  await nymari.dblclick();
  await waitLevel("system");
  assert.equal(await map.getAttribute("data-map-system"), "nymari");
  await page.waitForSelector(
    '#universalLabels [data-map-target="tide_garden"]',
  );
  await go("sectors");
  await go("galaxy");
  assert.equal(await page.innerText("#universalLevel"), "Galaxy overview");
  assert(await page.isHidden("#localActions"));
  assert(await page.isHidden("#regionEnter"));
  assert(await page.isHidden("#browsePlanet"));
  await page.click("#mapCollapse");
  assert(await page.isHidden("#mapContent"));
  await page.click("#mapCollapse");
  await page.click("#mapBrowse summary");
  assert(await page.isVisible("#browsePlanet"));
  await page.click("#mapBrowse summary");
  assert(
    await page.locator('#universalLabels [data-map-target="sector-0"]').count(),
  );
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportBackup(page),
  ]);
  const save = JSON.parse(await readFile(await download.path(), "utf8"));
  assert.equal(save.mapScale, "galaxy");
  assert.equal(save.universeView.system, "nymari");
  assert.equal(save.regionSite, "neon-bay");
  await page.setInputFiles("#file", {
    name: "universal.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(save)),
  });
  await waitLevel("galaxy");
  assert.equal(await map.getAttribute("data-map-system"), "nymari");
  await go("sectors");
  await page.waitForSelector('#universalLabels [data-map-target="sector-1"]');
  await page
    .locator('#universalLabels [data-map-target="sector-1"]')
    .dblclick();
  await waitLevel("sector");
  assert.equal(await map.getAttribute("data-map-sector"), "1");
  await page.waitForSelector('#universalLabels [data-map-target="kharuun"]');
  await page.locator('#universalLabels [data-map-target="kharuun"]').dblclick();
  await waitLevel("system");
  assert.equal(await map.getAttribute("data-map-system"), "kharuun");
  await page.waitForSelector('#universalLabels [data-map-target="stone_ring"]');
  await page.locator("#universalHome").click();
  await page.waitForSelector("#regionalPanel", { state: "hidden" });
  assert.match(await page.locator("#cityTitle").textContent(), /NEON BAY/);
  assert.equal(await page.locator("#calendar").textContent(), calendar);
  assert.deepEqual(errors, []);
  console.log(
    "PASS Universal Map: all seven levels, wheel, systems in two sectors, legacy site selection, view save/reload, return to active city and paused clock conservation",
  );
} finally {
  await browser.close();
}
