import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { clickTool, toggleSimulation } from "./planning-tools.mjs";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  page.setDefaultTimeout(16000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  async function advice(title, message, target) {
    await page.waitForFunction(
      ({ title, message }) =>
        document.querySelector("#pexiTitle").textContent.includes(title) &&
        document.querySelector("#pexiMessage").textContent.includes(message),
      { title, message },
    );
    if (target)
      await page
        .locator(`#${target}[data-pexi-target]`)
        .waitFor({ state: "attached" });
  }
  async function choice(id, value) {
    const grid = page.locator(`#${id} + .option-grid`),
      card = grid.locator(`button[data-value="${value}"]`);
    const next = grid.getByRole("button", { name: "Next options" }),
      prev = grid.getByRole("button", { name: "Previous options" });
    for (let i = 0; i < 12 && !(await card.isVisible()); i++) {
      if ((await next.isVisible()) && (await next.isEnabled()))
        await next.click();
      else if ((await prev.isVisible()) && (await prev.isEnabled()))
        await prev.click();
      else break;
    }
    if (!(await card.isVisible())) {
      for (
        let i = 0;
        i < 12 &&
        !(await card.isVisible()) &&
        (await prev.isVisible()) &&
        (await prev.isEnabled());
        i++
      )
        await prev.click();
    }
    await card.click();
    assert.equal(await page.locator(`#${id}`).inputValue(), value);
  }
  async function panelButton(selector) {
    const button = page.locator(selector);
    if (!(await button.isVisible())) {
      const nav = page.locator(
          '.panel-page-navigation[aria-label="Panel pages"]:visible',
        ),
        next = nav.getByRole("button", { name: "Next ›" }),
        prev = nav.getByRole("button", { name: "‹ Previous" });
      for (
        let i = 0;
        i < 12 &&
        !(await button.isVisible()) &&
        (await next.isVisible()) &&
        (await next.isEnabled());
        i++
      )
        await next.click();
      for (
        let i = 0;
        i < 12 &&
        !(await button.isVisible()) &&
        (await prev.isVisible()) &&
        (await prev.isEnabled());
        i++
      )
        await prev.click();
    }
    await button.click();
  }
  await page.goto("http://localhost:5194/?mode=planning&size=32");
  await page.waitForSelector("#foundSettlement");
  await toggleSimulation(page);
  await page.click("#foundSettlement");
  await page.waitForSelector("#layoutSettingsTab");
  await page.click("#layoutSettingsTab");
  await advice("Choose an urban pattern", "Classic grid");
  assert.equal(await page.locator("#layoutStyle option").count(), 37);
  assert.equal(
    await page
      .locator("#layoutStyle + .option-grid img[src^='/urban-layouts/']")
      .count(),
    36,
  );
  await choice("layoutStyle", "cross");
  await advice("Cross", "two main avenues", "layoutDetailsTab");
  await page.screenshot({ path: "bench/urban-layout-gallery.png" });
  await page.click("#layoutDetailsTab");
  await advice("Assess the layout", "spacing", "assessDirective");
  await choice("layoutBlockSize", "2");
  await page.fill("#directiveBudget", "450000");
  await page.click("#assessDirective");
  await page.waitForSelector("#layoutAlternatives .layout-variant");
  const variants = page.locator("#layoutAlternatives button");
  assert((await variants.count()) >= 1);
  if ((await variants.count()) > 1) {
    await variants.nth(1).click();
    assert.equal(await variants.nth(1).getAttribute("aria-pressed"), "true");
  }
  await page.waitForFunction(() =>
    /Review the selected layout|Compare a feasible alternative|Revise the layout/.test(
      document.querySelector("#pexiTitle").textContent,
    ),
  );
  await page.screenshot({ path: "bench/urban-layout-cross-preview.png" });
  await panelButton("#reserveFutureLand");
  await page.waitForFunction(() =>
    /Reservation keeps eligible land|Compare a feasible alternative|Revise the layout/.test(
      document.querySelector("#pexiMessage").textContent +
        document.querySelector("#pexiTitle").textContent,
    ),
  );
  await panelButton("#saveMasterPlan");
  await page.waitForFunction(() =>
    document
      .querySelector("#urbanMasterEntries")
      ?.textContent?.includes("Review layout"),
  );
  await advice("Review your future district", "reserved plots");
  await panelButton("#surveyExpansion");
  await advice(
    "Adjust the expansion survey",
    "first development plan",
    "surveyExpansion",
  );
  await panelButton("#urbanMasterEntries button:first-of-type");
  assert.equal(await page.locator("#layoutStyle").inputValue(), "cross");
  await advice("Cross", "Review the saved pattern");
  await page.click("#assessDirective");
  await page.waitForSelector("#proposalReview");
  assert(await page.locator("#approveProposal").isEnabled());
  await panelButton("#approveProposal");
  await page.waitForSelector("#portfolio");
  await clickTool(page, "exploreArea");
  await page.waitForFunction(() => {
    const panel = document.querySelector("#urbanExpansionPanel");
    return (
      panel &&
      !panel.hidden &&
      !document.querySelector("#districtDetails").hidden
    );
  });
  await page.waitForTimeout(250);
  await page.click("#overviewAdvanced");
  await advice("Plan the next district", "available land", "surveyExpansion");
  await panelButton("#surveyExpansion");
  await page.waitForSelector("#layoutSettingsTab");
  assert.equal(await page.locator("#layoutStyle").inputValue(), "cross");
  await advice("Cross", "survey suggested this area");
  assert.match(
    await page.locator("#areaTitle").innerText(),
    /district|continuation/i,
  );
  await page.screenshot({ path: "bench/urban-layout-expansion-panel.png" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS 36-style gallery, actual candidate variants, master-plan save/review/approval, directional expansion controls and PEXI guidance",
  );
} finally {
  await browser.close();
}
