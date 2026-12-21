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
  const dir = process.env.ZOOM_CAPTURE;
  if (dir) await mkdir(dir, { recursive: true });
  const log = [];
  const snap = async (name) => {
    const row = await page
      .locator("#regionalCanvas")
      .evaluate((e) => ({ ...e.dataset }));
    console.log(name, row.mapZoom, row.mapSystem, row.mapBody);
    log.push({ name, ...row });
    if (dir) {
      await page.screenshot({ path: dir + "/" + name + ".png" });
      await writeFile(dir + "/route.json", JSON.stringify(log, null, 2));
    }
    return row;
  };
  const panel = page.locator("#regionalPanel");
  const stable = async () => {
    await page.waitForTimeout(200);
    await page.waitForFunction(
      () =>
        document.querySelector("#regionalPanel").hidden ||
        document.querySelector("#regionalCanvas").dataset.mapStable === "true",
      null,
      { timeout: 12000 },
    );
  };
  await page.mouse.move(435, 380);
  const calendar = await page.locator("#calendar").innerText();
  await snap("city");
  for (let i = 0; i < 12 && !(await panel.isVisible()); i++) {
    await page.mouse.wheel(0, 110);
    await page.waitForTimeout(350);
  }
  await panel.waitFor();
  await stable();
  await snap("close");
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 105);
  await stable();
  await snap("region");
  for (const d of [1, -1]) {
    for (let i = 1; i <= 10; i++) {
      await page.mouse.wheel(0, d * 210);
      await stable();
      if (process.env.ZOOM_HOLD && i % 2) await page.waitForTimeout(3500);
      const row = await snap((d > 0 ? "out" : "in") + i);
      assert.equal(row.mapSystem, "sol");
      assert.equal(row.mapBody, "terra");
      assert.equal(Number(row.mapZoom), d > 0 ? 1 + i / 2 : 6 - i / 2);
    }
  }
  for (let i = 0; i < 4 && (await panel.isVisible()); i++) {
    await page.mouse.wheel(0, -105);
    await page.waitForTimeout(200);
  }
  await panel.waitFor({ state: "hidden", timeout: 5000 });
  await page.waitForTimeout(700);
  await snap("return");
  assert.match(await page.locator("#cityTitle").innerText(), /NEON BAY/i);
  assert.equal(await page.locator("#calendar").innerText(), calendar);
  await page.mouse.wheel(0, 110);
  await panel.waitFor();
  await stable();
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 105);
  await stable();
  const step = async (delta) => {
    await page.mouse.wheel(0, delta);
    await stable();
  };
  for (let i = 0; i < 4; i++) await step(210);
  const mars = page.locator('#universalLabels [data-map-target="mars"]');
  await mars.hover();
  await step(-210);
  await step(-210);
  assert.equal((await snap("mars")).mapBody, "mars");
  await page.mouse.move(435, 380);
  await page.mouse.wheel(0, 210);
  await page.waitForTimeout(110);
  await step(-210);
  assert.equal((await snap("reversed")).mapZoom, "2.000");
  await page.click('#universalNavigation [data-map-level="sector"]');
  await stable();
  const unknown = page
    .locator('#universalLabels [data-map-target^="s0-"]:visible')
    .first();
  const id = await unknown.getAttribute("data-map-target");
  await unknown.dblclick();
  await stable();
  await step(-210);
  await step(-210);
  const stop = await snap("generated");
  assert.equal(stop.mapSystem, id);
  assert.equal(stop.mapZoom, "2.000");
  assert(stop.mapBody.startsWith(id + ":"));
  assert.equal(await page.locator("#regionCity").isVisible(), false);
  await page.click("#universalBack");
  await stable();
  assert.equal((await snap("back")).mapSystem, "sol");
  await page.click("#universalHome");
  await panel.waitFor({ state: "hidden" });
  await page.waitForTimeout(600);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 2,
  });
  async function pinch(out) {
    const spans = out
      ? [118, 100, 85, 70, 58, 48, 39]
      : [39, 48, 58, 70, 85, 100, 118];
    for (const [i, span] of spans.entries()) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: i ? "touchMove" : "touchStart",
        touchPoints: [
          { id: 1, x: 580 - span, y: 365 },
          { id: 2, x: 580 + span, y: 365 },
        ],
      });
      await page.waitForTimeout(35);
    }
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await stable();
  }
  for (let i = 0; i < 6 && !(await panel.isVisible()); i++) await pinch(true);
  await panel.waitFor({ timeout: 4500 });
  for (let i = 0; i < 6; i++) await pinch(true);
  const top = await snap("pinch-top");
  assert.equal(top.mapZoom, "6.000");
  for (let i = 0; i < 7 && (await panel.isVisible()); i++) await pinch(false);
  await panel.waitFor({ state: "hidden", timeout: 4500 });
  await page.waitForTimeout(500);
  await snap("pinch-city");
  assert.equal(await page.locator("#calendar").innerText(), calendar);
  assert.deepEqual(errors, []);
  console.log(
    "PASS city-galaxy round trips, wheel and pinch, Mars retarget, reversal and paused clock",
  );
} finally {
  await browser.close();
}
