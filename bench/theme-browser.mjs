import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const url = "http://localhost:5194";
const palettes = {
  mars: [32, 31, 41],
  cyber: [33, 24, 50],
  terra: [32, 50, 41],
  retro: [54, 40, 32],
  orbital: [23, 42, 64],
};
const rgb = (channels) => `rgb(${channels.join(", ")})`;
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});

try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const background = (selector) =>
    page
      .locator(selector)
      .evaluate((element) => getComputedStyle(element).backgroundColor);
  const choose = (theme) =>
    page.locator(`[data-theme-choice="${theme}"]`).click();
  const openSettings = async () => {
    await page.getByRole("button", { name: /Settings/ }).click();
    await page.getByRole("tab", { name: "General" }).waitFor();
  };
  const openGameSettings = async () => {
    await page.locator("#planningBar [data-open-game-menu]").click();
    await openSettings();
  };
  const resume = async () => {
    await page.locator('[data-menu-screen="settings"] .menu-back').click();
    await page.getByRole("button", { name: /Resume game/ }).click();
  };

  await page.routeWebSocket("**/*", () => {});
  await page.goto(url);
  await openSettings();
  for (const [theme, color] of Object.entries(palettes)) {
    await choose(theme);
    assert.equal(await background("#settings-panel-general"), rgb(color));
    assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
    // Preview swatches use their own palette even when a different theme is active.
    for (const [preview, previewColor] of Object.entries(palettes)) {
      assert.equal(
        await background(`.menu-theme-preview[data-theme="${preview}"]`),
        rgb(previewColor),
      );
    }
  }

  await page.goto(`${url}/?mode=planning&scenario=city&size=12`);
  await page.waitForSelector('canvas[data-pending="0"]');
  assert.equal(await background("#planningBar"), rgb(palettes.orbital));
  for (const [theme, color] of Object.entries(palettes)) {
    await openGameSettings();
    await choose(theme);
    await resume();
    assert.equal(await background("#planningBar"), rgb(color));
  }

  await page.locator("#regionTool").click();
  await page.waitForSelector("#regionalCanvas:not([hidden])");
  await page.waitForSelector("#regionalCanvas[data-rendered-level=region]");
  for (const [theme, color] of Object.entries(palettes)) {
    await openGameSettings();
    await choose(theme);
    await resume();
    assert.equal(await background("#planningBar"), rgb(color));
    for (const selector of ["#regionalPanel", "#universalNavigation .universal-levels"]) {
      const panel = await page.locator(selector).evaluate((element) => {
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        context.fillStyle = getComputedStyle(element).backgroundColor;
        context.fillRect(0, 0, 1, 1);
        return Array.from(context.getImageData(0, 0, 1, 1).data);
      });
      assert(panel[3] > 225);
      assert(color.every((channel, i) => Math.abs(panel[i] - channel) <= 1));
    }
  }

  await page.goto(url);
  assert.equal(await page.locator("html").getAttribute("data-theme"), "orbital");
  await page.evaluate(() => localStorage.setItem("pexil-theme", "invalid"));
  await page.reload();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "mars");
  assert.deepEqual(errors, []);
  console.log(
    "PASS: five themes, independent previews, persistence, regional HUD, invalid preference fallback",
  );
} finally {
  await browser.close();
}
