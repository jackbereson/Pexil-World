import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { exportBackup } from "./planning-tools.mjs";

export async function prismRoundTrip(page, dir, reload = false) {
  if (dir) await mkdir(dir, { recursive: true });
  const panel = page.locator("#regionalPanel");
  const shot = async (name) => {
    if (dir) await page.screenshot({ path: dir + "/" + name + ".png" });
  };
  const camera = async () => {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      exportBackup(page),
    ]);
    const { x, y, zoom, regionSite, mapScale, paused, time, seed, simulation } =
      JSON.parse(await readFile(await download.path(), "utf8"));
    const title = await page.locator("#cityTitle").innerText();
    const clock = await page.locator("#calendar").innerText();
    assert.match(title, /PRISM COAST/i);
    assert.equal(paused, true);
    return {
      x,
      y,
      zoom,
      regionSite,
      mapScale,
      paused,
      time,
      seed,
      title,
      clock,
      residents: simulation.count,
      hash: simulation.hash,
    };
  };
  const before = await camera();
  console.log("before", before);
  await page.mouse.move(540, 310);
  await page.waitForTimeout(850);
  await shot("before");
  const stable = async (z) => {
    await page.waitForFunction(
      (z) => {
        const c = document.querySelector("#regionalCanvas");
        return (
          !c.hidden &&
          +c.dataset.mapZoom === z &&
          c.dataset.mapStable === "true"
        );
      },
      z,
      { timeout: 12000 },
    );
    const data = await page
      .locator("#regionalCanvas")
      .evaluate((e) => ({ ...e.dataset }));
    assert.equal(data.mapBody, "terra");
    assert.equal(data.mapSystem, "sol");
    assert.equal(
      data.renderedLevel,
      ["city", "region", "planet", "system", "sector", "sectors", "galaxy"][
        Math.max(1, Math.round(z))
      ],
    );
    console.log(z, data.renderedLevel);
  };
  await page.mouse.wheel(0, 110);
  await panel.waitFor();
  await stable(0.25);
  await shot("out-close");
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 105);
  await stable(1);
  await shot("out-1");
  for (const d of [1, -1]) {
    for (let i = 1; i <= 10; i++) {
      const z = d > 0 ? 1 + i / 2 : 6 - i / 2;
      await page.mouse.wheel(0, d * 210);
      await stable(z);
      if (Number.isInteger(z)) await shot((d > 0 ? "out-" : "in-") + z);
      if (z === 6 && reload) {
        const [download] = await Promise.all([
          page.waitForEvent("download"),
          exportBackup(page),
        ]);
        const saved = JSON.parse(await readFile(await download.path(), "utf8"));
        assert.equal(saved.universeView.cityReturn.site, "prism-coast");
        assert.equal(saved.universeView.cityReturn.x, before.x);
        assert.equal(saved.universeView.cityReturn.y, before.y);
        // Leave Galaxy first so an ignored import cannot pass the restore check.
        await page.click('#universalNavigation [data-map-level="sector"]');
        await stable(4);
        await page.setInputFiles("#file", {
          name: "galaxy.json",
          mimeType: "application/json",
          buffer: await readFile(await download.path()),
        });
        await page.waitForFunction(
          () =>
            document.querySelector("#regionalCanvas").dataset.mapZoom ===
            "6.000",
        );
        await stable(6);
        await page.mouse.move(540, 310);
      }
    }
  }
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -105);
  await panel.waitFor({ state: "hidden", timeout: 8000 });
  await page.waitForTimeout(1000);
  await shot("after");
  const after = await camera();
  console.log("after", after);
  if (dir)
    await writeFile(
      dir + "/result.json",
      JSON.stringify({ before, after }, null, 2),
    );
  assert.deepEqual(after, before);
}
