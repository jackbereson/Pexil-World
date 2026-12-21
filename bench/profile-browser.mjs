import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright-core";
import { setSimulationRate } from "./planning-tools.mjs";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const url = "http://localhost:5194/";
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const profiles = () => page.getByRole("button", { name: /New game/ }).click();
  const create = async (name, city, seed, budget, challenging = false) => {
    await page.getByRole("button", { name: /Create profile/ }).click();
    await page.locator('[name="profileName"]').fill(name);
    await page.locator('[name="cityName"]').fill(city);
    await page.locator('[name="seed"]').fill(String(seed));
    const difficulty = page.locator('[name="difficulty"]');
    await difficulty.selectOption("Relaxed");
    assert.equal(await page.locator('[name="budget"]').inputValue(), "4000000000");
    await difficulty.selectOption(challenging ? "Challenging" : "Standard");
    if (challenging) {
      assert.equal(await page.locator('[name="budget"]').inputValue(), "1000000000");
      await page.locator('[name="mapSize"]').selectOption("24");
      await page.locator('[name="initialSpeed"]').selectOption("2");
      for (const field of ["advisor", "buildingDamage", "criticalPause", "event-weather", "event-incidents", "event-disasters"])
        await page.locator(`[name="${field}"]`).uncheck();
    } else await page.locator('[name="budget"]').fill(String(budget));
    await page.locator('[data-menu-action="random-seed"]').click();
    assert.ok(Number(await page.locator('[name="seed"]').inputValue()) <= 999999999);
    await page.locator('[name="seed"]').fill(String(seed));
    if (challenging) {
      await page.screenshot({ path: "bench/profile-create-options.png" });
      await page.getByRole("button", { name: /Create & play/ }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: "bench/profile-create-advanced.png" });
    }
    await page.getByRole("button", { name: /Create & play/ }).click();
    await page.waitForSelector("#foundSettlement");
    assert.equal(await page.locator("#settlementName").inputValue(), city);
    assert.equal(
      await page.locator("#startingBudget").inputValue(),
      String(budget),
    );
    assert.equal(await page.locator("#seed").inputValue(), String(seed));
    await page.waitForSelector('canvas[data-pending="0"]');
    assert.match(page.url(), /[?&]profile=/);
    if (challenging) {
      assert.equal(new URL(page.url()).searchParams.get("size"), "24");
      await page.waitForFunction(() => document.querySelector("#planPause").dataset.rate === "2");
    }
  };
  const profileRecord = async () =>
    page.evaluate(async () => {
      const id = new URLSearchParams(location.search).get("profile");
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open("pexil-world-profiles", 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const record = await new Promise((resolve, reject) => {
          const request = db
            .transaction("profiles")
            .objectStore("profiles")
            .get(id);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        return record;
      } finally {
        db.close();
      }
    });
  const profileRevision = async () => (await profileRecord())?.revision ?? 0;
  const autosave = page.locator("#autosaveStatus");
  const autosaveTime = page.locator("#autosaveTime");
  const verifySavedStatus = async () => {
    await page.waitForSelector('#autosaveStatus[data-state="saved"]');
    assert.equal(await autosave.locator("#autosaveState").textContent(), "Autosave · Saved");
    assert.equal(
      Date.parse(await autosaveTime.getAttribute("datetime")),
      (await profileRecord()).updatedAt,
    );
  };
  const waitForSave = async (revision) => {
    for (let n = 0; n < 60; n++) {
      if ((await profileRevision()) > revision) return;
      await page.waitForTimeout(300);
    }
    throw new Error("Profile was not automatically saved");
  };
  const exit = async () => {
    for (
      let attempt = 0;
      attempt < 5 && !(await page.locator("#gameMenu").isVisible());
      attempt++
    ) {
      await page.locator("#locationMenu").click();
      if (!(await page.locator("#gameMenu").isVisible()))
        await page.waitForTimeout(200);
    }
    await page.getByRole("button", { name: /Exit game/ }).click();
    await page.locator('[data-menu-action="confirm-exit"]').click();
    await page.getByRole("heading", { name: "Game session ended" }).waitFor();
    await page.getByRole("link", { name: /Return to main menu/ }).click();
  };

  await page.goto(url);
  await profiles();
  await create("Aster profile", "Aster", 215, 2_750_000_000);
  const initial = await profileRevision();
  if (!initial) await waitForSave(initial);
  await verifySavedStatus();
  assert.equal((await profileRecord()).rules.difficulty, "Custom");
  assert.equal((await profileRecord()).rules.buildingDamage, true);
  const savedTime = await autosaveTime.getAttribute("datetime");
  await page.evaluate(() => {
    // Abort one real write so the previous successful time must survive it.
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args);
      if (this.name === "projects") {
        IDBObjectStore.prototype.put = put;
        this.transaction.abort();
      }
      return request;
    };
    const indicator = document.querySelector("#autosaveStatus");
    window.autosaveTransitions = [];
    new MutationObserver(() => {
      window.autosaveTransitions.push({
        state: indicator.dataset.state,
        time: document.querySelector("#autosaveTime").dateTime,
      });
    }).observe(indicator, { attributes: true, attributeFilter: ["data-state"] });
  });
  await setSimulationRate(page, 0);
  await page.waitForSelector('#autosaveStatus[data-state="error"]');
  assert.equal(await autosaveTime.getAttribute("datetime"), savedTime);
  assert.deepEqual(
    await page.evaluate(() => window.autosaveTransitions.slice(0, 2)),
    [{ state: "saving", time: savedTime }, { state: "error", time: savedTime }],
  );
  const before = await profileRevision();
  await page.locator("#foundSettlement").click();
  await page.waitForFunction(
    () => document.querySelector("#cityTitle").textContent === "ASTER",
  );
  assert.equal(
    await page.locator("#cityTreasuryText").textContent(),
    "2.75 B",
  );
  assert.equal(await page.locator("#planSave").isVisible(), false);
  assert.equal(
    await page
      .locator("#planUndo")
      .evaluate((element) => element.closest("#planningRail") !== null),
    true,
  );
  await setSimulationRate(page, 1);
  await setSimulationRate(page, 2);
  await setSimulationRate(page, 4);
  await setSimulationRate(page, 0);
  await waitForSave(before);
  await verifySavedStatus();
  assert.equal((await profileRecord()).summary.city, "Aster");
  assert.equal((await profileRecord()).summary.treasury, 2_750_000_000);
  assert.notEqual(await autosaveTime.getAttribute("datetime"), savedTime);
  await page.locator("#notice").waitFor({ state: "hidden" });
  await page.screenshot({ path: "bench/profile-autosave-hud.png" });
  await page.reload();
  await page.waitForFunction(
    () => document.querySelector("#cityTitle").textContent === "ASTER",
  );
  await page.waitForFunction(
    () => document.querySelector("#planPause").dataset.rate === "0",
  );
  await verifySavedStatus();
  await exit();

  await profiles();
  const asterCard = page.locator(".profile-entry").filter({ hasText: "Aster profile" });
  assert.match(await asterCard.textContent(), /2\.75 B/);
  assert.match(await asterCard.locator("img").getAttribute("src"), /^data:image\/jpeg;base64,/);
  await asterCard.getByRole("button", { name: "Duplicate" }).click();
  const copy = page.locator(".profile-entry").filter({ hasText: "Aster profile (copy)" });
  await copy.waitFor();
  page.once("dialog", dialog => dialog.accept("Aster clone"));
  await copy.getByRole("button", { name: "Rename" }).click();
  const clone = page.locator(".profile-entry").filter({ hasText: "Aster clone" });
  await clone.waitFor();
  const [download] = await Promise.all([
    page.waitForEvent("download"), clone.getByRole("button", { name: "Export backup" }).click(),
  ]);
  const exported = JSON.parse(await fs.readFile(await download.path(), "utf8"));
  assert.equal(exported.version, 2);
  assert.equal(exported.profileRules.difficulty, "Custom");
  page.once("dialog", dialog => dialog.accept());
  await clone.getByRole("button", { name: "Delete" }).click();
  await clone.waitFor({ state: "detached" });
  await page.screenshot({ path: "bench/profile-select-options.png" });
  await create("Boreal profile", "Boreal", 488, 1_000_000_000, true);
  await waitForSave(0);
  const borealRules = (await profileRecord()).rules;
  assert.equal(borealRules.difficulty, "Challenging");
  assert.equal(borealRules.frequency, "high");
  assert.equal(borealRules.support, "low");
  assert.equal(borealRules.buildingDamage, false);
  assert.equal(borealRules.advisor, false);
  assert.equal(borealRules.events.weather, false);
  assert.equal(borealRules.events.incidents, false);
  assert.equal(borealRules.events.disasters, false);
  assert.equal(borealRules.criticalPause, false);
  await setSimulationRate(page, 2);
  await exit();
  await profiles();
  await page.getByRole("button", { name: /Boreal profile/ }).click();
  await page.waitForSelector("#foundSettlement");
  await page.waitForFunction(
    () => document.querySelector("#planPause").dataset.rate === "2",
  );
  await verifySavedStatus();
  assert.deepEqual((await profileRecord()).rules, borealRules);
  await page.locator("#locationMenu").click();
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("tab", { name: "Gameplay" }).click();
  assert.equal(await page.locator("#settingsBuildingDamage").isChecked(), false);
  assert.equal(await page.locator("#settingsAdvisor").isChecked(), false);
  await page.locator('[data-menu-screen="settings"] [data-menu-action="home"]').click();
  await exit();
  await profiles();
  await page.getByRole("button", { name: /Aster profile/ }).click();
  await page.waitForFunction(
    () => document.querySelector("#cityTitle").textContent === "ASTER",
  );
  assert.equal(
    await page.locator("#cityTreasuryText").textContent(),
    "2.75 B",
  );
  await verifySavedStatus();
  assert.equal((await profileRecord()).rules.buildingDamage, true);
  assert.equal((await profileRecord()).rules.events.incidents, true);
  await page.goto(`${url}?mode=sandbox`);
  await waitForSave(0);
  await verifySavedStatus();
  assert.equal(await page.locator("#sandboxTitle #autosaveStatus").isVisible(), true);
  await page.screenshot({ path: "bench/profile-autosave-sandbox-hud.png" });
  await page.goto(`${url}?mode=sandbox&population=0`);
  await page.waitForSelector('canvas[data-pending="0"]');
  assert.equal(await autosave.isVisible(), false);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: profile rules, map size, independent saves and settings, profile management, backup export, rate cycle, autosave HUD including failure and retry, reload, and profile selection",
  );
} finally {
  await browser.close();
}
