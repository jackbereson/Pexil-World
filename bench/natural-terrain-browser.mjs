import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { setSimulationRate } from "./planning-tools.mjs";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  page.setDefaultTimeout(15000);
  const errors = [];
  let workers = 0;
  page.on("worker", (w) => {
    if (w.url().includes("nature.worker")) workers++;
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /shader|WebGL|THREE/i.test(m.text()))
      errors.push(m.text());
  });
  // A development server reload would invalidate the resource comparison.
  await page.routeWebSocket("**/*", () => {});
  const size = Number(process.env.UMAP_SIZE ?? 12);
  await page.goto(
    "http://localhost:5194/?mode=planning&seed=1842&size=" + size,
  );
  const world = page.locator('#world[data-nature="ready"]');
  await world.waitFor();
  await page.click("#pexiMinimize");
  await setSimulationRate(page, 0);
  const counts = () =>
    world.evaluate((e) => [Number(e.dataset.trees), Number(e.dataset.rocks)]);
  const baseline = await counts();
  assert(baseline[0] > 0 && baseline[1] > 0);
  // Traverse all city LODs, then reverse while interpolation is active.
  await page.mouse.move(510, 425);
  for (let k = 0; k < 6; k++) await page.mouse.wheel(0, -105);
  await page.waitForSelector("#in:disabled", { state: "attached" });
  for (let k = 0; k < 6; k++) await page.mouse.wheel(0, 105);
  await page.mouse.wheel(0, -105);
  await page.mouse.wheel(0, 105);
  assert.deepEqual(await counts(), baseline);
  await page.click("#foundSettlement");
  await page.waitForSelector("#directiveForm");
  const panel = page.locator("#regionalPanel");
  const marker = page.locator('#universalLabels [data-map-target="neon-bay"]');
  const stable = () =>
    page.waitForSelector(
      '#regionalCanvas[data-map-stable="true"][data-rendered-level="region"]',
    );
  const calendar = await page.locator("#calendar").textContent();
  const rounds = Number(process.env.NAT_ROUNDS ?? 50);
  const heap = async () =>
    page.evaluate(() => performance.memory.usedJSHeapSize);
  let warm;
  for (let i = 1; i <= rounds; i++) {
    await page.mouse.move(490, 425);
    for (let k = 0; k < 8 && !(await panel.isVisible()); k++) {
      await page.mouse.wheel(0, 105);
      await page.waitForTimeout(150);
    }
    await panel.waitFor();
    await stable();
    if (i === 1)
      console.log(
        "entry",
        await page.locator("#regionalCanvas").getAttribute("data-map-zoom"),
      );
    for (let k = 0; k < 3; k++) await page.mouse.wheel(0, 105);
    await page.waitForSelector(
      '#regionalCanvas[data-map-zoom="1.000"][data-map-stable="true"]',
    );
    if (i === 1) {
      const touch = await page.context().newCDPSession(page);
      await touch.send("Emulation.setTouchEmulationEnabled", {
        enabled: true,
        maxTouchPoints: 2,
      });
      const pinch = (type, span) =>
        touch.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: span
            ? [
                { x: 460, y: 400, id: 1 },
                { x: 460 + span, y: 400, id: 2 },
              ]
            : [],
        });
      await pinch("touchStart", 240);
      await pinch("touchMove", 140);
      await page.waitForFunction(
        () =>
          Number(document.querySelector("#regionalCanvas").dataset.mapZoom) >
          1.25,
      );
      await pinch("touchMove", 240);
      await pinch("touchEnd");
      await page.waitForSelector(
        '#regionalCanvas[data-map-zoom="1.000"][data-map-stable="true"]',
      );
      await touch.send("Emulation.setTouchEmulationEnabled", {
        enabled: false,
      });
      await touch.detach();
    }
    await marker.hover();
    for (let k = 0; k < 4; k++) await page.mouse.wheel(0, -105);
    await panel.waitFor({ state: "hidden" });
    await world.waitFor();
    assert.deepEqual(await counts(), baseline);
    assert.equal(await page.locator("#calendar").textContent(), calendar);
    if (i === 2) warm = workers;
    if (i === 1 || i % 10 === 0)
      console.log({ size, i, baseline, workers, heap: await heap() });
    assert.deepEqual(errors, []);
  }
  if (warm) assert.equal(workers, warm, "zoom rebuilt unchanged natural cover");
} finally {
  await browser.close();
}
