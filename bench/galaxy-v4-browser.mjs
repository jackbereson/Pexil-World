import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { exportBackup, toggleSimulation } from "./planning-tools.mjs";
import { mkdir, readFile } from "node:fs/promises";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    recordVideo: process.env.GALAXY_VIDEO
      ? { dir: ".scratch/video", size: { width: 1440, height: 980 } }
      : undefined,
    viewport: { width: 1440, height: 980 },
  });
  // Keep the running test isolated from live edits on the development server.
  await page.routeWebSocket("**/*", () => {});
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
  await page.goto(
    `http://localhost:5194/?mode=planning&size=${size}&seed=1842`,
  );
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
  const dir = process.env.GALAXY_CAPTURE || process.env.GALAXY_VIDEO;
  if (dir) await mkdir(dir, { recursive: true });
  const map = page.locator("#regionalCanvas");
  await page.click("#regionTool");
  const ready = async (level) => {
    await page.waitForFunction((l) => {
      const m = document.querySelector("#regionalCanvas").dataset;
      return m.renderedLevel === l && m.mapStable === "true";
    }, level);
    await page.waitForTimeout(260);
    assert.deepEqual(errors, []);
  };
  const shot = async (name) => {
    if (dir) await page.screenshot({ path: dir + "/" + name + ".png" });
  };
  const save = async () => {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      exportBackup(page),
    ]);
    return JSON.parse(await readFile(await download.path(), "utf8"));
  };
  const restore = async (data) => {
    await page.setInputFiles("#file", {
      name: "sector8.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
    await ready(data.mapScale);
  };
  await ready("region");
  const original = await save();
  original.mapScale = "sector";
  original.universeView = {
    body: "terra",
    system: "s8-3",
    sector: 8,
    zoom: 4,
    focus: [0, 0, 1],
  };
  await restore(original);
  await page.waitForSelector('[data-map-target="s8-3"]:visible');
  await shot("sector8");
  console.log(
    "sector",
    await map.getAttribute("data-map-sector"),
    await page.locator("#universalLabels [data-map-target]:visible").count(),
  );
  const stars = await page.locator("[data-star]").evaluateAll((nodes) =>
    nodes.map((n) => {
      const b = n.getBoundingClientRect();
      return {
        id: n.dataset.star,
        x: b.left + b.width / 2,
        y: b.top + b.height / 2,
        hidden: n.nextElementSibling.hidden,
      };
    }),
  );
  assert.equal(stars.length, 32);
  const go = async (level) => {
    await page.click('#universalNavigation [data-map-level="' + level + '"]');
    await ready(level);
  };
  const target = stars.find(
    (s) =>
      s.hidden &&
      s.x > 460 &&
      s.x < 1160 &&
      s.y > 200 &&
      s.y < 780 &&
      stars.every((t) => s === t || Math.hypot(s.x - t.x, s.y - t.y) > 55),
  );
  assert(target);
  const { x, y, id } = target;
  console.log(target);
  const pause = () => page.waitForTimeout(process.env.GALAXY_VIDEO ? 900 : 50);
  await pause();
  await page.mouse.move(x, y, { steps: 8 });
  await page.waitForSelector('[data-map-target="' + id + '"].star-hover', {
    timeout: 4000,
  });
  await shot("hover");
  await pause();
  await page.mouse.click(x, y);
  await ready("system");
  assert.equal(await map.getAttribute("data-map-system"), id);
  await shot("system");
  await pause();
  const worlds = page.locator(
    '#universalLabels [data-map-target^="' + id + ':"]:visible',
  );
  assert((await worlds.count()) >= 2);
  const planet = await worlds.nth(1).getAttribute("data-map-target");
  await worlds.nth(1).dblclick();
  await ready("planet");
  assert.equal(await map.getAttribute("data-map-body"), planet);
  assert.equal(await page.inputValue("#browsePlanet"), planet);
  await shot("planet");
  await pause();
  const snapshot = await save();
  await go("system");
  await go("sector");
  await go("galaxy");
  await shot("galaxy");
  await pause();
  const openPoint = async (key, level) => {
    const box = await page.locator('[data-star="' + key + '"]').boundingBox();
    assert(box);
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y, { steps: 5 });
    await page.waitForSelector('[data-map-target="' + key + '"].star-hover', {
      timeout: 3000,
    });
    await pause();
    await page.mouse.click(x, y);
    await ready(level);
  };
  assert.equal(await page.locator("[data-star]").count(), 64);
  await openPoint("sector-2", "sector");
  assert.equal(await map.getAttribute("data-map-sector"), "2");
  await openPoint("s2-0", "system");
  assert.equal(await map.getAttribute("data-map-system"), "s2-0");
  await shot("nova");
  await pause();
  console.log("journey end");
  await restore(snapshot);
  assert.equal(await map.getAttribute("data-map-body"), planet);
  await go("sector");
  for (const star of stars) {
    await page.mouse.move(star.x, star.y);
    await page.waitForSelector(
      '[data-map-target="' + star.id + '"].star-hover',
      { timeout: 2500 },
    );
  }
  console.log("32 hover targets, restored", planet);
  assert.deepEqual(errors, []);
  const video = page.video();
  await page.close();
  if (video) await video.saveAs(dir + "/journey.webm");
} finally {
  await browser.close();
}
