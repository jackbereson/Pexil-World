import { celestial } from "../src/universal-map/catalog.ts";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { exportBackup, toggleSimulation } from "./planning-tools.mjs";
import { mkdir, writeFile, readFile } from "node:fs/promises";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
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
  const shots = process.env.CELESTIAL_CAPTURE;
  if (shots) await mkdir(shots, { recursive: true });
  const map = page.locator("#regionalCanvas");
  const calendar = await page.locator("#calendar").textContent();
  await page.click("#regionTool");
  const ready = async (level, id) => {
    await page.waitForFunction(
      ([level, id]) => {
        const m = document.querySelector("#regionalCanvas").dataset;
        return (
          m.renderedLevel === level &&
          m.mapStable === "true" &&
          (!id || m.mapObject === id)
        );
      },
      [level, id],
    );
    assert.deepEqual(errors, []);
  };
  const choose = async (id) => {
    if (!(await page.locator("#mapBrowse").evaluate(node => node.open)))
      await page.click("#mapBrowse summary");
    await page.selectOption("#celestialPicker", id);
    await ready("planet", id);
    assert(await page.locator("#spaceProgram").isHidden());
    assert(await page.isDisabled("#regionScale"));
    assert.equal(await map.getAttribute("data-map-zoom"), "2.000");
  };
  const go = async (level) => {
    await page.click('[data-map-level="' + level + '"]');
    await ready(level);
  };
  const centerX=async()=>page.locator("#regionalPanel").evaluate(panel=>{
    const side=panel.getBoundingClientRect().left<innerWidth/2?1:-1;
    return Math.round(innerWidth/2+side*Math.min(panel.offsetWidth/2+12,innerWidth*.2));
  });
  const shot = async (name) => {
    if (!shots) return;
    await page.screenshot({ path: shots + "/" + name + "-ui.png" });
    const style = await page.addStyleTag({
      content:
        "#universalLabels,#universalNavigation,#regionalPanel,header,#pexi{visibility:hidden!important}",
    });
    await page.screenshot({
      path: shots + "/" + name + ".png",
      clip: { x: (await centerX())-482, y: 55, width: 965, height: 870 },
    });
    await style.evaluate((e) => e.remove());
  };
  await ready("region");
  if (process.env.CELESTIAL_TRANSITION) {
    await choose("spark");
    await page.mouse.move(await centerX(), 460);
    const samples = [];
    for (const [step, zoom] of [
      [0, 2],
      [210, 2.5],
      [105, 2.75],
      [105, 3],
      [-105, 2.75],
      [-105, 2.5],
      [-210, 2],
    ]) {
      if (step) await page.mouse.wheel(0, step);
      await ready(zoom >= 2.5 ? "system" : "planet", "spark");
      assert.equal(await map.getAttribute("data-map-zoom"), zoom.toFixed(3));
      await shot("spark-" + samples.length);
      // Detect the bright lime terrain of the preview horizon, distinct from Terra's teal oceans.
      const png = await page.screenshot({
        clip: { x: (await centerX())-482, y: 55, width: 965, height: 760 },
      });
      const green = await page.evaluate(async (data) => {
        const img = new Image();
        img.src = "data:image/png;base64," + data;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const pixels = ctx.getImageData(0, 0, img.width, img.height).data;
        let count = 0;
        for (let i = 0; i < pixels.length; i += 4)
          if (
            pixels[i + 1] > 175 &&
            pixels[i + 1] > pixels[i] * 1.08 &&
            pixels[i + 2] < 110
          )
            count++;
        return count;
      }, png.toString("base64"));
      samples.push(green);
      console.log(zoom, green);
    }
    assert(samples[0] > 1000 && samples.at(-1) > 1000);
    assert(
      samples.slice(1, -1).every((n) => n < 50),
      "Perseid horizon leaked into system",
    );
    assert.deepEqual(errors, []);
  }
  const filter = process.env.CELESTIAL_TRANSITION
    ? []
    : process.env.CELESTIAL_IDS?.split(",");
  const video = !!process.env.CELESTIAL_VIDEO && !!shots;
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(-1200));
  });
  for (const item of celestial) {
    const id = item.id;
    if (filter && !filter.includes(id)) continue;
    console.log("inspect", id);
    await choose(id);
    if (video)
      await map.evaluate((canvas) => {
        const stream = canvas.captureStream(30);
        const recorder = new MediaRecorder(stream, {
          mimeType: "video/webm;codecs=vp9",
          videoBitsPerSecond: 7000000,
        });
        const chunks = [];
        recorder.ondataavailable = (e) => chunks.push(e.data);
        window.finishCapture = () =>
          new Promise((resolve) => {
            recorder.onstop = () => {
              stream.getTracks().forEach((t) => t.stop());
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result.split(",")[1]);
              reader.readAsDataURL(new Blob(chunks));
            };
            recorder.stop();
          });
        recorder.start();
      });
    await page.click("#celestialPreview");
    await page.waitForTimeout(item.duration ? 2850 : 380);
    await shot(id);
    if (video) {
      if (!item.duration) {
        await page.mouse.move(410, 460);
        await page.mouse.down();
        await page.mouse.move(555, 520, { steps: 24 });
        await page.mouse.up();
      }
      await page.waitForTimeout(item.duration ? 2450 : 1800);
      const data = await page.evaluate(() => window.finishCapture());
      assert(data.length > 10000);
      await writeFile(shots + "/" + id + ".webm", Buffer.from(data, "base64"));
    }
    await page.click("#celestialPreview");
    assert.deepEqual(errors, []);
  }
  if (!filter) {
    await choose("carbon");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      exportBackup(page),
    ]);
    const save = JSON.parse(await readFile(await download.path(), "utf8"));
    assert.equal(save.universeView.object, "carbon");
    await choose("quasar");
    await page.setInputFiles("#file", {
      name: "celestial.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(save)),
    });
    await ready("planet", "carbon");
    assert.equal(await page.inputValue("#celestialPicker"), "carbon");
    await choose("main-belt");
    await page.click("#celestialRelated");
    await ready("planet", "carbon");
    await page.click("#universalBack");
    await ready("planet", "main-belt");
    await page.mouse.move(await centerX(), 460);
    await page.mouse.wheel(0, -240);
    await ready("planet", "main-belt");
    await page.mouse.wheel(0, 210);
    await ready("system", "main-belt");
    assert.equal(await map.getAttribute("data-map-zoom"), "2.500");
    await page.mouse.wheel(0, -210);
    await ready("planet", "main-belt");
    for (const id of ["spark", "cascade", "rift", "bloom", "pulse", "halo"]) {
      await choose(id);
      await go("system");
      await shot("host-" + id);
      if (id === "pulse") {
        await go("sector");
        await shot("sector");
        await go("galaxy");
        await shot("galaxy");
      }
    }
    await page.setViewportSize({ width: 740, height: 820 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await choose("flux");
    if (shots) await page.screenshot({ path: shots + "/compact.png" });
    await page.setViewportSize({ width: 1440, height: 980 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.selectOption("#browsePlanet", "terra");
    await ready("planet");
    assert.equal(await map.getAttribute("data-map-body"), "terra");
    assert(await page.locator("#spaceProgram").isVisible());
  }
  assert.equal(await page.locator("#calendar").textContent(), calendar);
  assert.deepEqual(errors, []);
  console.log("PASS");
} finally {
  await browser.close();
}
