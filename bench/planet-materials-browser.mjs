import { extraWorlds } from "../src/universal-map/catalog.ts";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { toggleSimulation } from "./planning-tools.mjs";
import { mkdir, writeFile } from "node:fs/promises";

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
  const dir = process.env.PLANET_CAPTURE;
  if (dir) await mkdir(dir, { recursive: true });
  const map = page.locator("#regionalCanvas");
  const log = [];
  const calendar = await page.locator("#calendar").textContent();
  await page.click("#regionTool");
  const ready = async (level) => {
    await page.waitForFunction((l) => {
      const m = document.querySelector("#regionalCanvas").dataset;
      return m.renderedLevel === l && m.mapStable === "true";
    }, level);
    await page.waitForTimeout(550);
  };
  const go = async (l) => {
    await page.click('#universalNavigation [data-map-level="' + l + '"]');
    await ready(l);
  };
  const enter = async (id, l) => {
    await page
      .locator('#universalLabels [data-map-target="' + id + '"]')
      .dblclick();
    await ready(l);
  };
  const capture = async (name, body) => {
    const info = await map.evaluate((e) => ({ ...e.dataset }));
    if (body) assert.equal(info.mapBody, body);
    if (info.renderedLevel === "planet") {
      const [cached, pending, visible] = info.terrainTiles
        .split(",")
        .map(Number);
      assert(cached >= visible && visible > 0 && pending === 0);
    }
    console.log(name, info.mapSystem, info.mapZoom);
    log.push({ name, ...info });
    if (dir) {
      await page.screenshot({ path: dir + "/" + name + "-ui.png" });
      const style = await page.addStyleTag({
        content:
          "#universalLabels,#universalNavigation,#regionalPanel,header,#pexi{visibility:hidden!important}",
      });
      await page.screenshot({
        path: dir + "/" + name + ".png",
        clip: { x: 0, y: 55, width: 965, height: 870 },
      });
      await style.evaluate((e) => e.remove());
      await writeFile(dir + "/log.json", JSON.stringify(log, null, 2));
    }
  };
  const checkOrbit = async (id) => {
    await page.mouse.move(435, 380);
    await page.mouse.wheel(0, 210);
    await ready("system");
    assert.equal(await map.getAttribute("data-map-zoom"), "2.500");
    await capture(id === "terra" ? "orbit" : id + "-orbit", id);
    await page.mouse.wheel(0, -210);
    await ready("planet");
    assert.equal(await map.getAttribute("data-map-body"), id);
  };
  await ready("region");
  await capture("region", "terra");
  await go("planet");
  if (process.env.PLANET_CATALOG) {
    if (!(await page.locator("#mapBrowse").evaluate(node => node.open)))
      await page.click("#mapBrowse summary");
    const worlds = Object.keys(extraWorlds);
    assert.equal(worlds.length, 43);
    for (const id of worlds) {
      assert(await page.locator("#browsePlanet").isVisible());
      await page.selectOption("#browsePlanet", id);
      await ready("planet");
      assert(await page.locator("#spaceProgram").isHidden());
      await capture(id, id);
      assert.equal(log.at(-1).mapSystem, extraWorlds[id].system);
      assert.deepEqual(errors, []);
      if (
        ["mercury", "glacia", "cinder", "prism", "lumen", "noctis"].includes(id)
      ) {
        await go("region");
        await capture(id + "-surface", id);
        await go("planet");
      }
      if (["venus", "saturn", "neptune", "tempest", "ion"].includes(id)) {
        await page.mouse.move(435, 380);
        await page.mouse.wheel(0, -260);
        await ready("planet");
        assert.equal(await map.getAttribute("data-map-zoom"), "2.000");
      }
      if (
        [
          "neptune",
          "haze",
          "drifter",
          "opal",
          "lagoon",
          "ion",
          "dust",
        ].includes(id)
      ) {
        await go("system");
        await capture("system-" + id);
      }
    }
    await page.selectOption("#browsePlanet", "terra");
    await ready("planet");
    assert(await page.locator("#spaceProgram").isVisible());
  } else {
    await capture("terra", "terra");
    await checkOrbit("terra");
    await go("system");
    await capture("sol");
    for (const id of ["moon", "mars"]) {
      await enter(id, "planet");
      await capture(id, id);
      await checkOrbit(id);
      await go("system");
    }
    await go("sector");
    await enter("nymari", "system");
    await capture("nymari");
    await enter("tide_garden", "planet");
    await capture("tide_garden", "tide_garden");
    await checkOrbit("tide_garden");
    await go("sectors");
    await enter("sector-1", "sector");
    await enter("kharuun", "system");
    await capture("kharuun");
    await enter("stone_ring", "planet");
    await capture("stone_ring", "stone_ring");
    await checkOrbit("stone_ring");
    await page.mouse.move(455, 460);
    await page.mouse.down();
    await page.mouse.move(510, 540, { steps: 12 });
    await page.mouse.up();
    await ready("planet");
    await capture("stone_ring-tilt", "stone_ring");
  }
  assert.equal(await page.locator("#calendar").textContent(), calendar);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
