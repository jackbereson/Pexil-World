import { exportBackup, toggleSimulation } from "./planning-tools.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { architectures, architectureFootprint, architectureLevels, architectureRequirements } from "../src/architectures.ts";
const baseUrl = process.env.PIXELCITY_BASE_URL ?? "http://localhost:5194";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 900 },
  });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(baseUrl + "/?mode=planning&size=12");
  await page.waitForSelector("#foundSettlement");
  await toggleSimulation(page);
  await page.click("#foundSettlement");
  await page.waitForSelector("#directiveForm");
  await page.click("#architectureToolGroupToggle");
  await page.waitForSelector("#architectureList .architecture-card");
  assert.equal(
    await page.locator("#architectureList .architecture-card").count(),
    architectures.length,
  );
  await page.locator("#architectureRequirements summary").click();
  assert.equal(await page.locator("#architectureRequirements tbody tr").count(), 187);
  for (const spec of architectureRequirements) {
    const row = page.locator(`[data-requirement-design="${spec.id}"]`);
    const cells = await row.locator("td").allTextContents();
    assert.deepEqual(cells.slice(0, 4), [spec.power, spec.water, spec.road, spec.staff].map((needed) => needed ? "Yes" : "—"));
  }
  await page.screenshot({ path: "bench/architecture-catalog.png" });
  await page.locator("#architectureRequirements summary").click();
  await page.selectOption("#architectureCategory", "Housing");
  assert(
    (await page.locator("#architectureList .architecture-card").count()) > 10,
  );
  assert.equal(await page.locator('[data-design="30"]').count(), 0);
  await page.selectOption("#architectureCategory", "");
  await page.fill("#architectureSearch", "001");
  assert.equal(
    await page.locator("#architectureList .architecture-card").count(),
    1,
  );
  assert(await page.locator('[data-design="30"]').isDisabled());
  await page.fill("#architectureSearch", "");
  await page.selectOption("#architectureEra", "Settlement");
  assert.equal(
    await page.locator("#architectureList .architecture-card").count(),
    14,
  );
  await page.selectOption("#districtArchitectureStyle", "Heritage");
  await page.locator('[data-design="137"]').click();
  assert.equal(
    await page.locator("#buildTitle").textContent(),
    "Frontier Cottage",
  );
  await page.mouse.move(900, 400);
  await page.waitForSelector("#placementCursor[data-valid='true']");
  await page.mouse.click(900, 400);
  await page.waitForFunction(() =>
    document
      .querySelector("#notice")
      .textContent.includes("Development approved"),
  );
  for (let i = 0; i < 5; i++) {
    await page.click("#nextDay");
    await page.waitForFunction(
      () =>
        !document.querySelector("#nextDay").disabled &&
        document.querySelector("#nextDayText").textContent.trim() ===
          "Skip day",
    );
  }
  const save = async () => {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      exportBackup(page),
    ]);
    return JSON.parse(await fs.readFile(await download.path(), "utf8"));
  };
  await page.click("#finishDirectPlacement");
  await page.selectOption("#architectureEra", "Settlement");
  await page.locator('[data-design="144"]').click();
  assert.equal(await page.locator("#buildTitle").textContent(), "Family Farm");
  const previousNotice = await page.locator("#notice").textContent();
  let placed = false;
  for (const [x, z] of [
    [780, 450],
    [880, 480],
    [1000, 480],
    [980, 330],
    [760, 330],
    [1000, 600],
  ]) {
    await page.mouse.move(x, z);
    if (
      (await page.locator("#placementCursor").getAttribute("data-valid")) ===
        "true" &&
      (await page.locator("#placementCursorTitle").textContent()).includes(
        "4 available",
      )
    ) {
      await page.mouse.click(x, z);
      placed = true;
      break;
    }
  }
  assert(placed, "available four-parcel campus cursor");
  await page.waitForFunction((old) => {
    const current = document.querySelector("#notice").textContent;
    return current.includes("Development approved") && current !== old;
  }, previousNotice);
  for (let day = 0; day < 10; day++) {
    try {
      await page.click("#nextDay");
    } catch (error) {
      console.log(
        "Campus day control",
        await page.evaluate(() => ({
          notice: document.querySelector("#notice").textContent,
          proposal: !document.querySelector("#proposalReview").hidden,
          title: document.querySelector("#nextDayText").textContent,
          menu: document.querySelector("#gameMenu").open,
        })),
      );
      await page.screenshot({ path: "bench/architecture-failure.png" });
      throw error;
    }
    await page.waitForFunction(
      () =>
        !document.querySelector("#nextDay").disabled &&
        document.querySelector("#nextDayText").textContent.trim() ===
          "Skip day",
    );
  }
  const state = await save();
  assert(state.lots.some((lot) => lot.design === 137 && lot.kind === 0));
  assert.equal(
    state.lots.filter((lot) => lot.design === 144 && lot.kind === 3).length,
    4,
  );
  assert.deepEqual(
    state.lots
      .filter((lot) => lot.design === 144)
      .map((lot) => lot.campusPart)
      .sort(),
    [0, 1, 2, 3],
  );
  assert(Object.values(state.planning.architectureStyles).includes("Heritage"));
  await page.screenshot({ path: "bench/architecture-commissioned.png" });
  await page.setInputFiles("#file", {
    name: "architecture.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(state)),
  });
  await page.waitForFunction(
    () => !document.querySelector("#planSave").disabled,
  );
  const restored = await save();
  assert(restored.lots.some((lot) => lot.design === 137 && lot.kind === 0));
  assert.equal(restored.lots.filter((lot) => lot.design === 144).length, 4);
  assert.deepEqual(errors, []);
  await page.close();
  const sandbox = await browser.newPage({
    viewport: { width: 1360, height: 820 },
  });
  sandbox.on("pageerror", (error) => errors.push(error.message));
  await sandbox.goto(baseUrl + "/?mode=sandbox");
  await sandbox.waitForSelector("#scale:not(:empty)");
  await sandbox.click("#play");
  await sandbox.waitForSelector('canvas[data-pending="0"]');
  await sandbox.mouse.click(682, 297);
  await sandbox.selectOption("#kind", "129");
  await sandbox.click("#close");
  const saveSandbox = async () => {
    const [download] = await Promise.all([
      sandbox.waitForEvent("download"),
      exportBackup(sandbox, "save"),
    ]);
    return JSON.parse(await fs.readFile(await download.path(), "utf8"));
  };
  const layout = await saveSandbox();
  assert(layout.lots.some((lot) => lot.design === 129 && lot.kind === 9));
  await sandbox.setInputFiles("#file", {
    name: "catalog-sandbox.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(layout)),
  });
  await sandbox.waitForSelector('canvas[data-pending="0"]');
  assert.deepEqual((await saveSandbox()).lots, layout.lots);
  const verified = new Set();
  for (let group = 0; group < 2; group++) {
    const subset = group === 0 ? architectures.slice(0, 137) : architectures.slice(137);
    const lots = layout.lots.map(() => ({ kind: -1, levels: 1, variant: 0, locked: false }));
    const occupied = new Set();
    for (const design of [...subset].sort((a, b) => (b.parcels?.[0] ?? 1) * (b.parcels?.[1] ?? 1) - (a.parcels?.[0] ?? 1) * (a.parcels?.[1] ?? 1))) {
      let anchor = -1;
      for (let site = 0; site < lots.length; site++) {
        const zone = architectureFootprint(site, 12, design);
        if (zone.length && zone.every((id) => !occupied.has(id))) {
          anchor = site;
          zone.forEach((id, part) => {
            occupied.add(id);
            lots[id] = { kind: design.base, levels: architectureLevels(design), variant: 0, locked: false, design: design.id,
              ...(design.parcels ? {campusAnchor: site, campusPart: part} : {}) };
          });
          break;
        }
      }
      assert(anchor >= 0, design.name);
    }
    const gallery = { ...layout, zoom: 0, lots };
    await sandbox.setInputFiles("#file", {
      name: `catalog-gallery-${group}.json`,
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(gallery)),
    });
    await sandbox.waitForFunction(() => !document.querySelector("#file").value);
    await sandbox.waitForSelector('canvas[data-pending="0"]');
    const gallerySave = await saveSandbox();
    const ids = new Set(gallerySave.lots.filter((lot) => lot.design !== undefined).map((lot) => lot.design));
    assert.deepEqual([...ids].sort((a,b) => a-b), subset.map((design) => design.id));
    for (const id of ids) verified.add(id);
    await sandbox.screenshot({ path: `bench/architecture-gallery-${group}.png` });
  }
  assert.equal(verified.size, 187);
  assert.deepEqual(errors, []);
  console.log(
    "PASS catalog filter, direct construction, actual visual identity, managed and Sandbox save/load",
  );
} finally {
  await browser.close();
}
