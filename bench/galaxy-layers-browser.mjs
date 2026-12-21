import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import {
  exportBackup,
  setSimulationRate,
  toggleSimulation,
} from "./planning-tools.mjs";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    ...(process.env.GALAXY_VIDEO
      ? { recordVideo: { dir: process.env.GALAXY_VIDEO } }
      : {}),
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
  await page.click("#regionTool");
  await page.waitForSelector("#regionalPanel");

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
    if (process.env.GALAXY_VIDEO)
      await page.screenshot({
        path: process.env.GALAXY_VIDEO + "/" + level + ".png",
      });
  };
  await go("galaxy");
  const calendar = await page.innerText("#calendar");
  const times = await page.evaluate(async () => {
    const a = [];
    for (let i = 0; i < 100; i++)
      a.push(await new Promise(requestAnimationFrame));
    const d = a
      .slice(1)
      .map((v, i) => v - a[i])
      .sort((x, y) => x - y);
    return { rafHz: 99000 / (a.at(-1) - a[0]), p50: d[49], p95: d[94] };
  });
  console.log(times);
  for (const [name, pattern] of Object.entries({
    Territory: /human/i,
    Resources: /materials/,
    Trade: /active deliveries/,
    Military: /Human control/,
    Exploration: /Live sensors/,
    Atlas: /Cyan lanes/,
  })) {
    const button = page
      .locator("#galaxyModes")
      .getByRole("button", { name, exact: true });
    await button.click();
    assert.equal(await button.getAttribute("aria-pressed"), "true");
    assert.match(await page.innerText("#galaxyReadout"), pattern);
    if (process.env.GALAXY_VIDEO) {
      await page.waitForTimeout(420);
      await page.screenshot({
        path: process.env.GALAXY_VIDEO + "/" + name + ".png",
      });
    }
  }
  await go("sectors");
  await go("sector");
  assert.equal(await page.isVisible("#galaxyLayers"), false);
  await go("system");
  assert.equal(await page.innerText("#calendar"), calendar);
  await go("galaxy");
  await page.locator("#galaxyModes").getByText("Military").click();
  await page.click("#sectorPrev");
  await page.waitForFunction(() =>
    document
      .querySelector("#frontierSummary")
      .textContent.includes("Sector 64"),
  );
  const scout = page.locator("#fleetRows button").first();
  const force = page.locator("#fleetRows button").last();
  assert.equal(await force.isDisabled(), true);
  await scout.click();
  await page.getByText("In flight", { exact: true }).waitFor();
  const capture = async (name) => {
    if (process.env.GALAXY_VIDEO)
      await page.screenshot({
        path: process.env.GALAXY_VIDEO + "/" + name + ".png",
      });
  };
  await capture("dispatch");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportBackup(page),
  ]);
  await go("sectors");
  await page.setInputFiles("#file", await download.path());
  await waitLevel("galaxy");
  await page.locator("#galaxyModes").getByText("Military").click();
  await page.getByText("In flight", { exact: true }).waitFor();
  assert.match(await page.innerText("#frontierSummary"), /Sector 64/);
  await setSimulationRate(page, 4);
  await page.waitForFunction(() =>
    document.querySelector("#galaxyReadout").textContent.includes("Unclaimed"),
  );
  await force.click();
  await page.waitForFunction(() =>
    document.querySelector("#frontierSummary").textContent.includes("2 / 64"),
  );
  await setSimulationRate(page, 0);
  assert.match(await page.innerText("#galaxyReadout"), /Human control/);
  await capture("claimed");
  assert.deepEqual(errors, []);
  await page.context().close();
  if (page.video()) console.log(await page.video().path());
  console.log(
    "PASS galaxy overlays, descent, paused dispatch, backup restoration, scouting and claim",
  );
} finally {
  await browser.close();
}
