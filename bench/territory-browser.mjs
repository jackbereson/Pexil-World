import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { residents } from "../src/residents.ts";

function fixture(path) {
  const checkpoint = JSON.parse(
    fs.readFileSync(`${path}.json`, "utf8"),
  ).samples.at(-1);
  const bytes = fs.readFileSync(`${path}.bin`);
  const run = residents(
    {
      size: checkpoint.size,
      count: checkpoint.residents,
      seed: 1842,
      kinds: new Int8Array(checkpoint.size ** 2),
    },
    bytes,
  );
  return { checkpoint, run, city: run.command({ command: "ui_state" }) };
}

function backup(run, checkpoint, city, home) {
  const snapshot = Buffer.from(run.snapshot());
  return Buffer.from(
    JSON.stringify({
      version: 2,
      mode: "planning",
      size: checkpoint.size,
      speed: 1,
      paused: true,
      roads: city.road_modes,
      seed: 1842,
      density: 86,
      limit: 5,
      zoom: 2,
      x: 44,
      y: 44,
      time: 0,
      seconds: 0,
      lots: city.sites.map((site) => ({
        kind: site.kind,
        levels: site.levels,
        variant: 0,
        locked: site.locked,
      })),
      planning: {
        cityId: city.id,
        areas: city.areas,
        selected: city.areas[0]?.id ?? null,
        undeveloped: true,
      },
      campaignViews: {},
      mapScale: "city",
      regionSite: home.id,
      simulation: {
        count: checkpoint.residents,
        data: snapshot.toString("base64"),
        hash: createHash("sha256").update(snapshot).digest("hex"),
      },
    }),
  );
}

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error")
      console.log("Browser error", message.text());
  });
  page.on("requestfailed", (request) =>
    console.log("Failed request", request.url(), request.failure()),
  );
  await page.addInitScript(() => {
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(...args) {
        super(...args);
        this.addEventListener("error", (event) =>
          console.error(
            "Worker error",
            args[0].toString(),
            event.message,
            event.filename,
          ),
        );
      }
    };
  });
  await page.routeWebSocket("**/*", () => {});
  await page.goto("http://localhost:5194/");
  await page.click('[data-menu-action="profiles"]');
  await page.click('[data-menu-action="new"]');
  await page.fill('[name="profileName"]', "Territory browser smoke");
  await page.fill('[name="cityName"]', "Free Horizon");
  await page.locator('#profileForm button[type="submit"]').click();
  await page.waitForURL(/profile=/);
  assert.equal(new URL(page.url()).searchParams.get("size"), "12");
  try {
    await page.waitForSelector("#freeFoundingFields", { timeout: 18000 });
  } catch (error) {
    console.log(
      await page.evaluate(() => ({
        url: location.href,
        notice: document.querySelector("#notice")?.textContent,
        autosave: document.querySelector("#autosaveStatus")?.textContent,
        region: document.querySelector("#regionTitle")?.textContent,
        regionHidden: document.querySelector("#regionalCanvas")?.hidden,
        forming: document.querySelector("#foundingForm")?.hidden,
        body: document.body.innerText.slice(0, 1500),
      })),
      errors,
    );
    throw error;
  }
  const canvas = page.locator("#regionalCanvas");
  const bounds = await canvas.boundingBox();
  assert(bounds);
  const confirm = page.locator("#confirmCitySite");
  for (const [x, y] of [
    [0.48, 0.5],
    [0.44, 0.4],
    [0.36, 0.5],
    [0.55, 0.38],
    [0.5, 0.62],
    [0.58, 0.54],
    [0.33, 0.38],
  ]) {
    await page.mouse.click(
      bounds.x + bounds.width * x,
      bounds.y + bounds.height * y,
    );
    await page.waitForTimeout(300);
    if (await confirm.isEnabled()) break;
  }
  assert(
    await confirm.isEnabled(),
    await page.locator("#foundingSiteStatus").textContent(),
  );
  if (process.env.PEXI_CAPTURE_DIR)
    await page.screenshot({
      path: `${process.env.PEXI_CAPTURE_DIR}/founding-preview.png`,
    });
  await confirm.click();
  await page.waitForSelector("#regionalCanvas", {
    state: "hidden",
    timeout: 60000,
  });
  await page.waitForFunction(() =>
    document.querySelector("#territoryStatus")?.textContent?.includes("12"),
  );
  await page.click("#regionTool");
  await page.waitForSelector("#regionalCanvas");
  await page.click("#planetScale");
  await page.waitForSelector("#chooseCitySite");
  await page.click("#chooseCitySite");
  await page.fill("#freeCityName", "Second Horizon");
  await page.fill("#freeCityBudget", "500000");
  for (const [x, y] of [
    [0.32, 0.36],
    [0.61, 0.37],
    [0.33, 0.62],
    [0.56, 0.64],
    [0.42, 0.35],
    [0.6, 0.5],
    [0.35, 0.5],
  ]) {
    await page.mouse.click(
      bounds.x + bounds.width * x,
      bounds.y + bounds.height * y,
    );
    await page.waitForTimeout(350);
    if (await confirm.isEnabled()) break;
  }
  assert(
    await confirm.isEnabled(),
    await page.locator("#foundingSiteStatus").textContent(),
  );
  await confirm.click();
  try {
    await page.waitForFunction(
      () =>
        document
          .querySelector("#cityTitle")
          ?.textContent?.includes("SECOND HORIZON"),
      null,
      { timeout: 20000 },
    );
  } catch (error) {
    console.log(
      await page.evaluate(() => ({
        notice: document.querySelector("#notice")?.textContent,
        title: document.querySelector("#cityTitle")?.textContent,
        region: document.querySelector("#regionTitle")?.textContent,
        status: document.querySelector("#foundingSiteStatus")?.textContent,
        locations: [...document.querySelectorAll("#regionLocation option")].map(
          (el) => el.textContent,
        ),
        regionHidden: document.querySelector("#regionalCanvas")?.hidden,
      })),
      errors,
    );
    throw error;
  }
  await page.click("#regionTool");
  await page.waitForSelector("#regionalCanvas");
  const locations = await page
    .locator("#regionLocation option")
    .allTextContents();
  assert.deepEqual(locations, ["Free Horizon", "Second Horizon"]);
  if (process.env.PEXI_MIXED_FIXTURE) {
    const { checkpoint, run, city } = fixture(process.env.PEXI_MIXED_FIXTURE);
    const positions = [
      [0.24, 0.42],
      [0.18, 0.64],
      [0.68, 0.22],
      [0.05, 0.1],
      [1.8, 0.2],
      [-1, 0.4],
      [3, 0.4],
      [-2, 0.5],
    ];
    const candidate = positions.find(
      (position) =>
        !run.command({
          command: "campaign_founding_preview",
          body: "terra",
          position,
          budget: 500000,
        }).blockers.length,
    );
    assert(candidate);
    const campaign = run.command({
      command: "campaign_found_at",
      body: "terra",
      position: candidate,
      name: "Small Colony",
      budget: 500000,
      species: "human",
    });
    const small = campaign.locations.find(
      (item) => item.name === "Small Colony",
    );
    assert(small);
    const smallSeed = campaign.cities.find((item) => item.id === small.city)?.seed;
    assert(Number.isInteger(smallSeed) && smallSeed >= 0 && smallSeed <= 4294967295);
    const home = campaign.locations.find(
      (item) => item.city === campaign.active,
    );
    const buffer = backup(run, checkpoint, city, home);
    await page.setInputFiles("#file", {
      name: "mixed-city.json",
      mimeType: "application/json",
      buffer,
    });
    await page.waitForURL(
      (url) => url.searchParams.get("size") === String(checkpoint.size),
      { timeout: 90000 },
    );
    await page.waitForFunction(
      () =>
        document.querySelector("#cityTitle")?.textContent === "AUTONOMOUS CITY",
      null,
      { timeout: 90000 },
    );
    await page.click("#regionTool");
    await page.waitForSelector("#regionalCanvas");
    await page.locator("#regionLocation").selectOption(small.id);
    await page.click("#regionEnter");
    await page.waitForURL((url) => url.searchParams.get("size") === "12", {
      timeout: 90000,
    });
    try {
      await page.waitForFunction(
        () =>
          document.querySelector("#cityTitle")?.textContent === "SMALL COLONY",
        null,
        { timeout: 90000 },
      );
    } catch (error) {
      console.log(await page.evaluate(() => ({
        url: location.href,
        title: document.querySelector("#cityTitle")?.textContent,
        notice: document.querySelector("#notice")?.textContent,
        autosave: document.querySelector("#autosaveStatus")?.textContent,
        regionHidden: document.querySelector("#regionalCanvas")?.hidden,
      })), errors);
      throw error;
    }
    await page.click("#regionTool");
    await page.waitForSelector("#regionalCanvas");
    await page.locator("#regionLocation").selectOption(home.id);
    await page.click("#regionEnter");
    await page.waitForURL(
      (url) => url.searchParams.get("size") === String(checkpoint.size),
      { timeout: 90000 },
    );
    await page.waitForFunction(
      () =>
        document.querySelector("#cityTitle")?.textContent === "AUTONOMOUS CITY",
      null,
      { timeout: 90000 },
    );
    console.log(
      `Mixed-size browser save import and round trip verified ${checkpoint.size}→12→${checkpoint.size} with colony seed ${smallSeed}.`,
    );
  }
  if (process.env.PEXI_READY_FIXTURE) {
    const { checkpoint, run } = fixture(process.env.PEXI_READY_FIXTURE);
    let city = run.command({ command: "ui_state" });
    while ((city.territory_progress?.waste.length ?? 0) < 7) {
      const report = run.advance([44, 44, 200, 150], false, 3600);
      checkpoint.residents = report.count;
      city = run.command({ command: "ui_state" });
    }
    assert.deepEqual(city.expansion.blockers, []);
    const campaign = run.command({ command: "campaign_state" });
    const home = campaign.locations.find(
      (item) => item.city === campaign.active,
    );
    await page.setInputFiles("#file", {
      name: "ready-for-expansion.json",
      mimeType: "application/json",
      buffer: backup(run, checkpoint, city, home),
    });
    await page.waitForURL((url) => url.searchParams.get("size") === "12", {
      timeout: 90000,
    });
    await page.waitForFunction(
      () =>
        document.querySelector("#cityTitle")?.textContent ===
          "AUTONOMOUS CITY" &&
        document
          .querySelector("#territoryStatus")
          ?.textContent?.includes("12 × 12"),
      null,
      { timeout: 90000 },
    );
    try { await page.locator("#territoryExpand").click(); }
    catch (error) { console.log("Territory status", await page.locator("#territoryStatus").textContent()); throw error; }
    await page.waitForFunction(() => document.querySelector("#territoryExpand")?.textContent?.startsWith("Commission"));
    assert.equal(new URL(page.url()).searchParams.get("size"), "12");
    await page.locator("#territoryCancel").click();
    await page.waitForFunction(() => document.querySelector("#territoryExpand")?.textContent?.startsWith("Reserve"));
    await page.locator("#pexiAutoPlay").click();
    await page.waitForURL((url) => url.searchParams.get("size") === "24", {
      timeout: 90000,
    });
    await page.waitForFunction(
      () =>
        document.querySelector("#cityTitle")?.textContent ===
          "AUTONOMOUS CITY" &&
        document
          .querySelector("#pexiAutoPlay")
          ?.getAttribute("aria-pressed") === "true" &&
        document
          .querySelector("#territoryStatus")
          ?.textContent?.includes("24 × 24"),
      null,
      { timeout: 90000 },
    );
    const restoredResidents = await page
      .locator("#cityResidentsValue")
      .textContent();
    assert(
      Number(restoredResidents.replaceAll(",", "")) >= checkpoint.residents,
    );
    const clockTime = await page.locator("#clockTimeValue").textContent();
    await page.waitForFunction(
      (time) => document.querySelector("#clockTimeValue")?.textContent !== time,
      clockTime,
      { timeout: 20000 },
    );
    console.log(
      "Live PEXI Auto approved the ready first expansion, reopened the same city at 24×24, and resumed its clock.",
    );
    if (process.env.PEXI_CAPTURE_DIR) {
      await page.waitForTimeout(800);
      await page.screenshot({
        path: `${process.env.PEXI_CAPTURE_DIR}/expanded-city.png`,
      });
    }
  }
  if(process.env.PEXI_FINAL_SAVE){
    await page.setInputFiles("#file",process.env.PEXI_FINAL_SAVE);
    await page.waitForURL(url=>url.searchParams.get("size")==="128",{timeout:90000});
    await page.waitForFunction(()=>document.querySelector("#cityTitle")?.textContent==="AUTONOMOUS CITY"&&Number(document.querySelector("#cityResidentsValue")?.textContent?.replaceAll(",",""))>=7000&&document.querySelector("#pexiAutoPlay")?.getAttribute("aria-pressed")==="true",null,{timeout:90000});
    const clockTime=await page.locator("#clockTimeValue").textContent();
    await page.waitForFunction(time=>document.querySelector("#clockTimeValue")?.textContent!==time,clockTime,{timeout:20000});
    if(process.env.PEXI_CAPTURE_DIR){await page.waitForTimeout(500);await page.screenshot({path:`${process.env.PEXI_CAPTURE_DIR}/capital-128.png`});}
    console.log("The exported 128×128 Capital save loaded in the browser with more than 7,000 residents and running PEXI Auto.");
  }
  assert.deepEqual(errors, []);
  console.log(
    "Browser profile created at 12×12 and two independent cities founded from free surface locations without preset IDs.",
  );
} finally {
  await browser.close();
}
