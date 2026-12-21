import { toggleSimulation } from "./planning-tools.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 860 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://localhost:5194/?mode=planning&size=12");
  await page.waitForSelector("#foundSettlement");
  await toggleSimulation(page);
  await page.click("#foundSettlement");
  await page.waitForSelector("#directiveForm");
  await page.click("#guideStarter");
  await page.waitForSelector("#proposalReview");
  await page.click("#approveProposal");
  await page.waitForSelector("#portfolio");

  const canvas = page.locator("canvas[data-pending]");
  const advance = async () => {
    const date = await page.locator("#calendar").textContent();
    await page.click("#nextDay");
    await page.waitForFunction(
      (before) => document.querySelector("#calendar").textContent !== before,
      date,
    );
    await page.waitForFunction(
      () => !document.querySelector("#nextDay").disabled,
    );
  };
  assert.equal(await canvas.getAttribute("data-construction-crews"), "0");
  await advance();
  await page.waitForFunction(
    () =>
      Number(document.querySelector("canvas[data-pending]").dataset.roadCrews) >
      0,
  );
  assert(Number(await canvas.getAttribute("data-construction-parts")) > 30);
  await page.screenshot({ path: "bench/construction-road-crew.png" });
  await page.mouse.move(1000, 400);
  await page.mouse.wheel(0, -120);
  await page.screenshot({ path: "bench/construction-road-close.png" });
  for (let day = 0; day < 7; day++) {
    await advance();
    if (Number(await canvas.getAttribute("data-building-crews")) > 1) break;
  }
  assert(Number(await canvas.getAttribute("data-building-crews")) > 1);
  assert(Number(await canvas.getAttribute("data-construction-parts")) > 250);
  await page.screenshot({ path: "bench/construction-building-crew.png" });
  await page.mouse.move(1000, 400);
  await page.mouse.wheel(0, -120);
  await page.mouse.move(1000, 400);
  await page.mouse.wheel(0, -120);
  await page.screenshot({ path: "bench/construction-building-close.png" });
  const region = { x: 480, y: 140, width: 850, height: 555 };
  const paused = await page.screenshot({ clip: region });
  await page.waitForTimeout(400);
  assert.deepEqual(
    await page.screenshot({ clip: region }),
    paused,
    "paused equipment freezes",
  );
  await toggleSimulation(page);
  await page.waitForTimeout(1800);
  assert.notDeepEqual(
    await page.screenshot({ clip: region }),
    paused,
    "working equipment animates",
  );
  await toggleSimulation(page);
  for (
    let day = 0;
    day < 12 && Number(await canvas.getAttribute("data-construction-crews"));
    day++
  )
    await advance();
  assert.equal(await canvas.getAttribute("data-construction-crews"), "0");
  assert.equal(await canvas.getAttribute("data-construction-parts"), "0");
  assert.deepEqual(errors, []);
  console.log(
    "PASS construction crews, staged roads and buildings, frozen pause, resumed animation and clean completion",
  );
} finally {
  await browser.close();
}
