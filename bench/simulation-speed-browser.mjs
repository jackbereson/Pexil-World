import { setSimulationRate, toggleSimulation } from "./planning-tools.mjs";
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
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    window.populationReports = [];
    let lastMotion;
    const moved = (before, now) => {
      if (!before || !now) return false;
      const positions = new Map();
      for (let i = 0; i < before.length; i += 5) positions.set(before[i], i);
      for (let i = 0; i < now.length; i += 5) {
        const j = positions.get(now[i]);
        if (
          j !== undefined &&
          (before[j + 1] !== now[i + 1] || before[j + 2] !== now[i + 2])
        )
          return true;
      }
      return false;
    };
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(...args) {
        super(...args);
        this.addEventListener("message", ({ data }) => {
          if (typeof data.tick === "number" && data.cars) {
            window.populationReports.push({
              tick: data.tick,
              elapsed: data.elapsed,
              motionTick: data.motion?.tick,
              motionReset: data.motionReset,
              carsMoved:
                !data.motionReset && moved(lastMotion?.cars, data.motion?.cars),
              peopleMoved:
                !data.motionReset &&
                moved(lastMotion?.people, data.motion?.people),
            });
            if (data.motion) lastMotion = data.motion;
          }
        });
      }
    };
  });
  await page.goto("http://localhost:5194/?mode=planning&scenario=city&size=12");
  await page.waitForSelector("#guideNewCity");
  await page.waitForFunction(
    () =>
      window.populationReports.filter((r) => r.motionTick !== undefined)
        .length > 3,
  );

  for (const speed of [1, 2, 4, 1]) {
    await setSimulationRate(page, speed);
    assert.equal(
      await page.locator("#planPause").getAttribute("data-rate"),
      String(speed),
    );
    const start = await page.evaluate(() => window.populationReports.length);
    await page.waitForFunction(
      (start) => window.populationReports.length >= start + 12,
      start,
    );
    const reports = await page.evaluate(
      (start) => window.populationReports.slice(start + 3, start + 12),
      start,
    );
    const elapsed = reports.at(-1).elapsed - reports[0].elapsed;
    const gameHz = (1000 * (reports.at(-1).tick - reports[0].tick)) / elapsed;
    let motionTicks = 0,
      motionElapsed = 0;
    for (let i = 1; i < reports.length; i++) {
      if (reports[i].motionReset) continue;
      const delta = reports[i].motionTick - reports[i - 1].motionTick;
      assert.equal(delta, speed);
      motionTicks += delta;
      motionElapsed += reports[i].elapsed - reports[i - 1].elapsed;
    }
    const motionHz = (1000 * motionTicks) / motionElapsed;
    assert(
      gameHz >= speed * 180 && gameHz <= speed * 390,
      `${speed}× city clock advanced at ${gameHz} Hz`,
    );
    assert(
      motionHz >= speed * 7 && motionHz <= speed * 13,
      `${speed}× ambient motion advanced at ${motionHz} Hz`,
    );
    console.log(
      `${speed}×: city ${gameHz.toFixed(1)} Hz, ambient ${motionHz.toFixed(1)} Hz`,
    );
  }

  const moving = await page.evaluate(() => ({
    cars: window.populationReports.some((report) => report.carsMoved),
    people: window.populationReports.some((report) => report.peopleMoved),
  }));
  assert(moving.cars, "ambient vehicles move between visual ticks");
  assert(moving.people, "ambient pedestrians move between visual ticks");

  await toggleSimulation(page);
  await page.waitForTimeout(250);
  const pausedReport = await page.evaluate(() =>
    window.populationReports.at(-1),
  );
  await page.waitForTimeout(500);
  assert.deepEqual(
    await page.evaluate(() => window.populationReports.at(-1)),
    pausedReport,
  );
  await page.click("#nextDay");
  await page.waitForFunction(
    () => !document.querySelector("#nextDay").disabled,
  );
  assert.equal(
    await page.evaluate(() => window.populationReports.at(-1).tick),
    pausedReport.tick + 3600,
  );
  const after = await page.evaluate(() => window.populationReports.at(-1));
  if (!after.motionReset)
    assert.equal(after.motionTick, pausedReport.motionTick);
  assert.match(await page.locator("#planPause").textContent(), /Pause/);
  assert.deepEqual(errors, []);
  console.log(
    "PASS separate city and ambient movement speeds, pause and skip day",
  );
} finally {
  await browser.close();
}
