import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { clickTool } from "./planning-tools.mjs";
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
  await page.click("#planPause");
  await page.click("#foundSettlement");
  await page.waitForSelector("#layoutSettingsTab");
  await page.click("#layoutSettingsTab");
  assert.equal(await page.locator("#layoutStyle option").count(), 37);
  assert.equal(
    await page
      .locator("#layoutStyle + .option-grid img[src^='/urban-layouts/']")
      .count(),
    36,
  );
  await choice("layoutStyle", "cross");
  await page.screenshot({ path: "bench/urban-layout-gallery.png" });
  await page.click("#layoutDetailsTab");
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
  await page.screenshot({ path: "bench/urban-layout-cross-preview.png" });
  await panelButton("#saveMasterPlan");
  await page.waitForFunction(() =>
    document
      .querySelector("#urbanMasterEntries")
      ?.textContent?.includes("Review layout"),
  );
  await panelButton("#urbanMasterEntries button:first-of-type");
  assert.equal(await page.locator("#layoutStyle").inputValue(), "cross");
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
  await panelButton("#surveyExpansion");
  await page.waitForSelector("#layoutSettingsTab");
  assert.equal(await page.locator("#layoutStyle").inputValue(), "cross");
  assert.match(
    await page.locator("#areaTitle").innerText(),
    /district|continuation/i,
  );
  await page.screenshot({ path: "bench/urban-layout-expansion-panel.png" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS 36-style gallery, actual candidate variants, master-plan save/review/approval and directional expansion controls",
  );
} finally {
  await browser.close();
}
