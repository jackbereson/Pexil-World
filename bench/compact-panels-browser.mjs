import { toggleSimulation } from "./planning-tools.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const baseUrl = process.env.PEXIL_TEST_URL ?? "http://localhost:5194";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});

async function reveal(page, selector) {
  const target = page.locator(selector).first();
  await target.waitFor({ state: "visible" });
  await target.scrollIntoViewIfNeeded();
  return target;
}

async function click(page, selector) {
  await (await reveal(page, selector)).click();
}

async function checkPanel(page, id, label, width) {
  const panel = page.locator(`#${id}`);
  await page.waitForTimeout(150);
  const metrics = await panel.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const controls = [
      ...element.querySelectorAll(
        "button, a, input:not(.option-grid-source), canvas, .metrics > div, #goalList > div",
      ),
    ].filter((control) => control.getClientRects().length);
    const clipped = controls
      .filter((control) => {
        const rect = control.getBoundingClientRect();
        return rect.right > bounds.right + 2 || rect.left < bounds.left - 2;
      })
      .map((control) => control.id || control.textContent.trim().slice(0, 60));
    const maxScroll = element.scrollHeight - element.clientHeight;
    element.scrollTop = maxScroll;
    const reached = element.scrollTop >= maxScroll - 2;
    element.scrollTop = 0;
    return {
      width: element.offsetWidth,
      height: element.clientHeight,
      clipped,
      reached,
      continuous: element.classList.contains("continuous-panel"),
    };
  });
  assert(metrics.width <= Math.min(450, width), label);
  assert(metrics.height > 0 && metrics.continuous && metrics.reached, label);
  assert.deepEqual(metrics.clipped, [], label);
  assert.equal(
    await page.locator(`#${id} + .panel-page-navigation`).count(),
    0,
  );
  console.log(`PASS ${label} (continuous panel)`);
}

async function checkOptions(page, id, panelId) {
  const grid = page.locator(`#${id} + .option-grid`);
  await reveal(page, `#${id} + .option-grid`, panelId);
  const previous = grid.locator('button[aria-label="Previous options"]');
  const next = grid.locator('button[aria-label="Next options"]');
  if (await previous.isVisible())
    while ((await previous.isVisible()) && (await previous.isEnabled())) {
      await previous.click();
      await page.waitForTimeout(80);
    }
  const seen = new Set();
  for (let index = 0; index < 100; index++) {
    for (const value of await grid
      .locator(".option-card:visible")
      .evaluateAll((cards) => cards.map((card) => card.dataset.value)))
      seen.add(value);
    if (!(await next.isVisible()) || !(await next.isEnabled())) break;
    await next.click();
    await page.waitForTimeout(80);
  }
  assert.equal(
    seen.size,
    await page.locator(`#${id} option:not([hidden])`).count(),
    `${id}: every available choice must have a page`,
  );
  if (await previous.isVisible())
    while ((await previous.isVisible()) && (await previous.isEnabled())) {
      await previous.click();
      await page.waitForTimeout(80);
    }
}

async function openTool(page, category, id) {
  const toggle = page.locator(`#${category}Toggle`);
  if (
    !(await page.locator("#categoryCatalog").isVisible()) ||
    (await toggle.getAttribute("aria-pressed")) !== "true"
  ) {
    if (
      (await toggle.getAttribute("aria-pressed")) === "true" &&
      (await page.locator("#categoryBack").isVisible())
    )
      await page.click("#categoryBack");
    else await toggle.click();
  }
  await click(page, `#${id}`);
}

try {
  for (const [width, height] of [
    [1280, 720],
    [390, 844],
    [360, 640],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${baseUrl}/?mode=planning&size=12`);
    await page.waitForSelector("#planningPanel");
    await toggleSimulation(page);
    const check = (label, id = "planningPanel") =>
      checkPanel(page, id, `${width}×${height} ${label}`, width);
    await check("founding");
    await click(page, "#foundSettlement");
    await page.waitForSelector("#directiveForm:not([hidden])", {
      state: "attached",
    });
    await check("plan");
    await click(page, "#layoutSettingsTab");
    await check("layout gallery");
    await checkOptions(page, "layoutStyle", "planningPanel");
    await click(
      page,
      '#layoutStyle + .option-grid .option-card[data-value="cross"]',
    );
    await click(page, "#layoutDetailsTab");
    await check("layout details");
    await click(page, "#typeSettingsTab");
    await checkOptions(page, "directiveFamily", "planningPanel");
    await check("project types");
    await click(page, "#advancedSettingsTab");
    await check("investment");
    await click(page, "#placementSettingsTab");
    await check("map placement");
    await click(page, "#planSettingsTab");
    await click(page, "#assessDirective");
    await page.waitForSelector("#proposalReview:not([hidden])", {
      state: "attached",
    });
    await check("proposal");
    await click(page, "#approveProposal");
    await page.waitForSelector("#portfolio:not([hidden])", {
      state: "attached",
    });
    await check("portfolio");
    await openTool(page, "mapToolGroup", "exploreArea");
    await click(page, "#showImpact");
    await check("resident impact");
    for (const [category, id] of [
      ["utilityToolGroup", "utilityTool"],
      ["serviceToolGroup", "servicesTool"],
      ["networkToolGroup", "transitTool"],
      ["manageToolGroup", "logisticsTool"],
      ["manageToolGroup", "financeTool"],
      ["mapToolGroup", "planningLayers"],
    ]) {
      await openTool(page, category, id);
      await check(id);
      if (id === "financeTool")
        for (const tab of ["policyTab", "goalTab", "budgetTab"]) {
          await click(page, `#${tab}`);
          await check(tab);
        }
    }
    await page.click("#regionTool");
    await page.waitForSelector("#regionalPanel");
    await check("regional", "regionalPanel");
    await click(
      page,
      '#regionLocation + .option-grid .option-card[data-value="prism-coast"]',
      "regionalPanel",
    );
    await check("regional founding", "regionalPanel");
    await click(page, "#regionReturn", "regionalPanel");
    assert.deepEqual(errors, []);
    await page.close();
  }
  const terrainPage = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  await terrainPage.goto(`${baseUrl}/?mode=planning&map=organic&size=32`);
  await terrainPage.waitForSelector("#terrainPanel:not([hidden])", {
    state: "attached",
  });
  await toggleSimulation(terrainPage);
  await checkPanel(terrainPage, "planningPanel", "terrain survey", 1280);
  await terrainPage.close();
  const page = await browser.newPage({
    viewport: { width: 1360, height: 820 },
  });
  await page.goto(`${baseUrl}/?mode=sandbox`);
  await page.waitForSelector('canvas[data-pending="0"]');
  await page.click("#play");
  await page.mouse.click(682, 297);
  await page.waitForSelector("#lotSettings");
  await checkPanel(page, "edit", "sandbox plot", 1360);
  await checkOptions(page, "kind", "edit");
  await page.selectOption("#kind", "0");
  assert.equal(
    await page
      .locator('#kind + .option-grid .option-card[data-value="0"]')
      .getAttribute("aria-pressed"),
    "true",
  );
  await page.click("#lock");
  await page.click("#close");
  await page.click("#settings");
  await checkPanel(page, "edit", "sandbox settings", 1360);
  await page.close();
} finally {
  await browser.close();
}
