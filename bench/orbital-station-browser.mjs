import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { toggleSimulation } from "./planning-tools.mjs";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 980 },
  });
  await page.routeWebSocket("**/*", () => {});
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
  await page.goto("http://localhost:5194/?mode=planning&size=12&seed=1842");
  await page.waitForSelector("#foundSettlement");
  await page.click("#pexiMinimize");
  await toggleSimulation(page);
  await page.click("#foundSettlement");
  await page.fill("#directiveTarget", "18");
  await page.fill("#starterJobs", "24");
  await page.click("#assessDirective");
  await page.click("#approveProposal");
  await page.waitForSelector("#portfolio");
  await page.click("#regionTool");
  const ready = async (level, body, zoom) => {
    try {
      await page.waitForFunction(
        ([level, body, zoom]) => {
          const map = document.querySelector("#regionalCanvas").dataset;
          return (
            map.renderedLevel === level &&
            map.mapStable === "true" &&
            (!body || map.mapBody === body) &&
            (!zoom || map.mapZoom === zoom)
          );
        },
        [level, body, zoom],
      );
    } catch (error) {
      console.error(
        await page
          .locator("#regionalCanvas")
          .evaluate((canvas) => ({ ...canvas.dataset })),
        errors,
      );
      throw error;
    }
  };
  await page.waitForSelector("#regionalPanel");
  const calendar = await page.locator("#calendar").textContent();
  if (!(await page.locator("#mapBrowse").evaluate((node) => node.open)))
    await page.click("#mapBrowse summary");
  await page.selectOption("#browsePlanet", "earth_orbit");
  await ready("planet", "earth_orbit", "2.000");
  assert.equal(
    await page.locator("#regionContext").textContent(),
    "ORBITAL STATION",
  );
  assert(await page.isDisabled("#regionScale"));
  const stationData = () => page.locator("#regionalCanvas").evaluate(canvas => ({...canvas.dataset}));
  const checkExterior = async (modules, decks, preview) => {
    const data = await stationData();
    assert.equal(data.stationVisible,"1");
    assert.equal(data.stationModules,String(modules));
    assert.equal(data.stationDecks,String(decks));
    assert.equal(data.stationPreview,String(preview));
    assert(Number(data.stationTriangles)>0);
    assert(Number(data.stationTriangles)<(data.stationDetail==="atlas"?3000:150000));
    return data;
  };
  await checkExterior(34,1,true);
  // Move through the atlas and the fractional handoff before launching.
  await page.click('#universalNavigation [data-map-level="system"]');
  await ready("system", "earth_orbit", "3.000");
  await checkExterior(34,1,true);
  await page.locator('#universalLabels [data-map-target="earth_orbit"]').hover();
  await page.mouse.wheel(0,-105);
  await ready("system","earth_orbit","2.750");
  await checkExterior(34,1,true);
  await page.mouse.wheel(0,-210);
  await ready("planet","earth_orbit","2.250");
  await checkExterior(34,1,true);
  await page.mouse.wheel(0,-105);
  await ready("planet","earth_orbit","2.000");
  await checkExterior(34,1,true);
  assert(await page.locator("#spaceProgram").isVisible());
  const capture = process.env.STATION_CAPTURE;
  if (capture) {
    await mkdir(capture, { recursive: true });
    await page.screenshot({ path: `${capture}/station-close-ui.png` });
    const style = await page.addStyleTag({
      content:
        "#universalLabels,#universalNavigation,#regionalPanel,header,#pexi{visibility:hidden!important}",
    });
    await page.screenshot({
      path: `${capture}/station-close.png`,
      clip: { x: 350, y: 55, width: 1090, height: 870 },
    });
    await style.evaluate((node) => node.remove());
  }
  // Flashing navigation lamps keep updating even when the simulation is paused.
  const beforeFlash = await page.locator("#regionalCanvas").screenshot();
  await page.waitForTimeout(880);
  const afterFlash = await page.locator("#regionalCanvas").screenshot();
  assert(
    !beforeFlash.equals(afterFlash),
    "Station navigation lamps should animate",
  );
  await page.mouse.move(440, 450);
  await page.mouse.down();
  await page.mouse.move(600, 530, { steps: 12 });
  await page.mouse.up();
  await ready("planet", "earth_orbit", "2.000");
  if (capture)
    await page.screenshot({ path: `${capture}/station-rotated.png` });
  await page.mouse.wheel(0, -420);
  await ready("planet", "earth_orbit", "1.550");
  if (capture) await page.screenshot({ path: `${capture}/station-detail.png` });
  await page.mouse.wheel(0, -180);
  await page.waitForSelector("#deckLaunch");
  const deckReady = () =>
    page.waitForFunction(() => {
      const canvas = document.querySelector("#stationDeck canvas");
      return (
        canvas.dataset.pending === "0" &&
        Number(canvas.dataset.tiles) > 0 &&
        Number(canvas.dataset.triangles) > 5000 &&
        !!canvas.getContext("webgl2")
      );
    });
  await deckReady();
  if (capture) await page.screenshot({ path: `${capture}/deck.png` });
  assert.equal(await page.locator("#calendar").textContent(), calendar);
  assert.equal(await page.locator("#worldTitle").textContent(), "EARTH ORBIT");
  await page.click("#deckLaunch");
  await page.click("#deckCancel");
  assert.equal(await page.getAttribute("#stationDeck", "data-revision"), "0");
  await page.click("#deckLaunch");
  if (capture) await page.screenshot({ path: `${capture}/review.png` });
  await page.click("#deckApprove");
  await page.waitForSelector('#stationDeck[data-revision="1"]');
  await toggleSimulation(page);
  await page.waitForSelector(".deckPort:enabled");
  await page.waitForFunction(() =>
    document.querySelector("#deckStats").textContent.includes("12 crew"),
  );
  assert.equal(await page.getAttribute("#stationDeck", "data-modules"), "34");
  await page.click("#deckOverview");
  await page.waitForFunction(() =>
    document
      .querySelector("#deckOverviewMetrics")
      .textContent.includes("16 (Water)"),
  );
  await page.click("#deckOverview");
  await page.selectOption("#deckArea", { label: "Command core" });
  await page.click("#watchCrew");
  await page.waitForFunction(() =>
    document.querySelector("#deckHint").textContent.includes("Crew 1 "),
  );
  await page.mouse.move(760, 470);
  await page.mouse.wheel(0, -390);
  await page.waitForTimeout(320);
  await deckReady();
  if (capture) await page.screenshot({ path: `${capture}/crew.png` });
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => document.querySelector("#watchCrew").textContent === "Shift",
  );
  await page.selectOption("#deckArea", { label: "Habitat ring" });
  await page.waitForTimeout(200);
  await deckReady();
  // At ring focus, (30, 0) lies on a spoke and (30, 30) is open space.
  const alpha = await page.locator("#stationDeck canvas").evaluate((canvas) => {
    const gl = canvas.getContext("webgl2");
    return [
      [844, 529],
      [720, 591],
      [819, 541], // Spoke edge at (30, 6), outside the ten-cell aisle.
    ].map(([x, y]) => {
      const pixels = new Uint8Array(5 * 5 * 4);
      gl.readPixels(
        x - 2,
        canvas.height - y - 3,
        5,
        5,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels,
      );
      return pixels.filter((value, i) => i % 4 === 3 && value === 255).length;
    });
  });
  assert.equal(alpha[0], 25);
  assert.ok(alpha[2] >= 20, "Missing service strip along the spoke");
  assert.ok(
    alpha[1] < 3,
    "Space between spokes should show through the floor mask",
  );
  if (capture) await page.screenshot({ path: `${capture}/ring.png` });
  if (capture) {
    await page.mouse.move(844, 529);
    await page.mouse.wheel(0, -1300);
    await page.waitForTimeout(260);
    await deckReady();
    await page.screenshot({ path: `${capture}/spoke.png` });
  }
  await page.selectOption("#deckArea", { label: "Cargo terminal" });
  await page.waitForTimeout(200);
  await deckReady();
  if (capture) await page.screenshot({ path: `${capture}/cargo.png` });
  await page.click("#centerDeck");
  await page.waitForTimeout(150);
  await deckReady();
  if (capture) await page.screenshot({ path: `${capture}/shift.png` });
  await page.click(".deckPort:enabled");
  await page.click("#deckApprove");
  await page.waitForSelector('#stationDeck[data-revision="2"]');
  await page.waitForSelector(
    '#stationDeck[data-revision="2"][data-ready="true"]',
  );
  // First empty bay of the new east corridor, adjacent to its central aisle.
  const port = await page.locator(".deckPort").first().boundingBox();
  const west = await page.locator(".deckPort").nth(2).boundingBox();
  const scale = (port.x + port.width / 2 - west.x - west.width / 2) / (16 * 48);
  await page.mouse.move(
    port.x + port.width / 2 - 16 * 6.5 * scale,
    port.y + port.height / 2 - 8 * 18.5 * scale,
  );
  await page.mouse.down();
  await page.mouse.up();
  await page.click("#deckApprove");
  await page.waitForSelector(
    '#stationDeck[data-revision="3"][data-ready="true"]',
  );
  await deckReady();
  if (capture) await page.screenshot({ path: `${capture}/built.png` });
  await page.selectOption("#deckArea", { label: "Habitat ring" });
  await deckReady();
  // Free bay in the first habitat sector at (-48.5, -222).
  const ringZoom = (1440 - 50) / 5400;
  await page.mouse.click(
    720 + 33.5 * 16 * ringZoom,
    467 - 130.5 * 8 * ringZoom,
  );
  await page.click("#deckApprove");
  await page.waitForSelector(
    '#stationDeck[data-revision="4"][data-ready="true"]',
  );
  await page.click("#centerDeck");
  for (const [portIndex, revision] of [
    [1, 5],
    [3, 6],
  ]) {
    await page.locator(".deckPort").nth(portIndex).click();
    await page.click("#deckApprove");
    await page.waitForSelector(
      `#stationDeck[data-revision="${revision}"][data-ready="true"]`,
    );
  }
  await deckReady();
  if (capture) await page.screenshot({ path: `${capture}/extensions.png` });
  await page.click("#deckDistrictToggle");
  await page.selectOption("#deckDistrictArea", { label: "Habitat ring" });
  await page.fill("#deckCount", "6");
  await page.click("#deckBatch");
  await page.waitForFunction(() =>
    document.querySelector("#deckQuote").textContent.includes("6 facilities"),
  );
  await page.click("#deckLocate");
  await deckReady();
  if (capture) await page.screenshot({ path: `${capture}/district-plan.png` });
  await page.click("#deckApprove");
  await page.waitForSelector(
    '#stationDeck[data-revision="7"][data-ready="true"]',
  );
  await page.click("#deckAdd");
  await page.click("#deckApprove");
  await page.waitForSelector(
    '#stationDeck[data-revision="8"][data-deck="1"][data-ready="true"]',
  );
  assert.equal(await page.getAttribute("#stationDeck", "data-modules"), "4");
  await page.click("#deckDistrictToggle");
  await page.selectOption("#deckDistrictArea", { label: "Entire station" });
  await page.fill("#deckCount", "2");
  await page.click("#deckBatch");
  await page.click("#deckApprove");
  await page.waitForSelector(
    '#stationDeck[data-revision="9"][data-deck="1"][data-ready="true"]',
  );
  await deckReady();
  if (capture) await page.screenshot({ path: `${capture}/upper-deck.png` });
  await page.getByRole("button", { name: "Lift down" }).click();
  await page.waitForSelector('#stationDeck[data-deck="0"]');
  await page.selectOption("#deckLevel", "1");
  await page.waitForSelector('#stationDeck[data-deck="1"]');
  await page.selectOption("#deckLevel", "0");
  await page.waitForSelector('#stationDeck[data-deck="0"]');
  await page.click("#deckLogistics");
  await page.click("#deckFund");
  await page.waitForFunction(() =>
    document
      .querySelector("#deckQuote")
      .textContent.includes("station account"),
  );
  await page.click("#deckApprove");
  await page.waitForSelector('#stationDeck[data-revision="10"]');
  await page.waitForFunction(() =>
    document.querySelector("#deckAccounts").textContent.includes("$50,000"),
  );
  await page.selectOption("#deckCargo", "support");
  await page.click("#deckCharter");
  await page.waitForFunction(() =>
    document
      .querySelector("#deckQuote")
      .textContent.includes("48 units of life-support"),
  );
  await page.click("#deckApprove");
  await page.waitForSelector('#stationDeck[data-revision="11"]');
  await page.waitForFunction(() =>
    document.querySelector("#deckShips").textContent.includes("48 supplies"),
  );
  if (capture) await page.screenshot({ path: `${capture}/operations.png` });
  await page.selectOption("#deckCargo", "material");
  await page.fill("#deckQuantity", "40");
  await page.click("#deckCharter");
  await page.click("#deckApprove");
  await page.waitForSelector('#stationDeck[data-revision="12"]');
  const skip = async () => {
    const before = await page.locator("#calendarDay").textContent();
    await page.click("#nextDay");
    await page.waitForFunction(
      (previous) =>
        document.querySelector("#calendarDay").textContent !== previous &&
        !document.querySelector("#nextDay").disabled,
      before,
    );
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    if (
      (await page.locator("#deckShips").textContent()) ===
      "No active shipments."
    )
      break;
    await skip();
    await page.waitForTimeout(400);
  }
  await page.waitForFunction(
    () =>
      document.querySelector("#deckShips").textContent ===
      "No active shipments.",
  );
  await page.fill("#deckCrewTarget", "24");
  await page.click("#deckApplyCrew");
  await page.click("#deckApprove");
  await page.waitForSelector('#stationDeck[data-revision="13"]');
  await page.waitForFunction(() =>
    document
      .querySelector("#deckStats")
      .textContent.includes("16 station crew"),
  );
  await skip();
  await page.waitForFunction(
    () => !document.querySelector("#deckExportData").disabled,
  );
  await page.click("#deckExportData");
  await page.click("#deckApprove");
  await page.waitForSelector('#stationDeck[data-revision="14"]');
  if (capture)
    await page.screenshot({ path: `${capture}/operations-active.png` });
  await page.click("#deckLogistics");
  await page.selectOption("#deckLevel", "1");
  await page.waitForSelector('#stationDeck[data-deck="1"]');
  await page.click("#deckSafety");
  await page.click("#deckDrill");
  await page.click("#deckApprove");
  await page.waitForSelector('#stationDeck[data-revision="15"]');
  await skip();
  await page.waitForSelector('#stationDeck[data-isolated="true"]');
  if (capture)
    await page.screenshot({ path: `${capture}/pressure-isolation.png` });
  await page.click("#deckRepair");
  await page.click("#deckApprove");
  await page.waitForFunction(() =>
    document
      .querySelector("#deckPressureStatus")
      .textContent.includes("Repair in progress"),
  );
  await skip();
  await page.waitForFunction(
    () => !document.querySelector("#deckReopen").disabled,
  );
  await page.click("#deckReopen");
  await page.click("#deckApprove");
  await page.waitForSelector('#stationDeck[data-isolated="false"]');
  if (capture)
    await page.screenshot({ path: `${capture}/pressure-restored.png` });
  await page.click("#deckSafety");

  if ((await page.locator("#planPause").getAttribute("data-rate")) !== "0")
    await toggleSimulation(page);
  await page.waitForFunction(
    () => document.querySelector("#planPause").dataset.rate === "0",
  );
  const pausedCalendar = await page.locator("#calendar").textContent();
  // Exit the upper deck by wheel, then return to the same deck and local camera.
  await page.selectOption("#deckLevel","1");
  await page.waitForSelector('#stationDeck[data-deck="1"]');
  await page.click("#centerDeck");
  await page.mouse.move(720,490);
  await page.mouse.wheel(0,-540);
  await deckReady();
  if (capture) await page.screenshot({path:`${capture}/upper-zoom.png`});
  await page.click("#centerDeck");
  await page.mouse.move(720,490);
  await page.mouse.wheel(0,500);
  await page.waitForSelector("#stationDeck",{state:"hidden"});
  await ready("planet","earth_orbit","1.550");
  await checkExterior(41,2,false);
  await page.mouse.wheel(0,-180);
  await page.waitForSelector('#stationDeck[data-deck="1"][open]');
  await deckReady();
  assert.equal(await page.getAttribute("#stationDeck","data-deck"),"1");
  await page.click("#leaveDeck");
  await page.click('#universalNavigation [data-map-level="planet"]');
  await ready("planet", "earth_orbit", "2.000");
  await page.waitForFunction(
    () =>
      document.querySelector("#regionalCanvas").dataset.stationDecks === "2" &&
      document.querySelector("#regionalCanvas").dataset.stationModules === "41",
  );
  if (capture) await page.screenshot({ path: `${capture}/built-exterior.png` });
  await page.mouse.move(600, 450);
  await page.mouse.wheel(0, 210);
  await ready("system", "earth_orbit", "2.500");
  await checkExterior(41,2,false);
  const warmed = (await stationData()).stationMeshRevision;
  if (capture) await page.screenshot({path:`${capture}/transition-250.png`});
  await page.mouse.wheel(0,105);
  await ready("system","earth_orbit","2.750");
  assert.equal((await checkExterior(41,2,false)).stationDetail,"atlas");
  if (capture) await page.screenshot({path:`${capture}/transition-275.png`});
  await page.mouse.wheel(0,-210);
  await ready("planet","earth_orbit","2.250");
  assert.equal((await checkExterior(41,2,false)).stationDetail,"inspection");
  if (capture) await page.screenshot({path:`${capture}/transition-225.png`});
  await page.mouse.wheel(0,-105);
  await ready("planet","earth_orbit","2.000");
  assert.equal((await stationData()).stationMeshRevision,warmed);
  await page.click('#universalNavigation [data-map-level="system"]');
  await ready("system", "earth_orbit", "3.000");
  await page
    .locator('#universalLabels [data-map-target="earth_orbit"]')
    .dblclick();
  await ready("planet", "earth_orbit", "2.000");
  await page.click('#universalNavigation [data-map-level="system"]');
  await ready("system", "earth_orbit", "3.000");
  await page.locator('#universalLabels [data-map-target="terra"]').click();
  await ready("system", "terra", "3.000");
  const approachTerra = async () => {
    await page.locator('#universalLabels [data-map-target="terra"]').hover();
    await page.mouse.wheel(0, -273);
    await ready("planet", "terra", "2.350");
  };
  await approachTerra();
  if (capture)
    await page.screenshot({ path: `${capture}/station-terra-scale.png` });
  // At this fixed viewport and zoom, the visible station is left of Terra with
  // no label. Both scrolling and double-clicking it must switch the target.
  await page.mouse.move(622, 487);
  await page.mouse.wheel(0, -147);
  await ready("planet", "earth_orbit", "2.000");
  await page.mouse.wheel(0, -420);
  await ready("planet", "earth_orbit", "1.550");
  await page.click('#universalNavigation [data-map-level="system"]');
  await ready("system", "earth_orbit", "3.000");
  await page.locator('#universalLabels [data-map-target="terra"]').click();
  await ready("system", "terra", "3.000");
  await approachTerra();
  await page.mouse.dblclick(622, 487);
  await ready("planet", "earth_orbit", "2.000");
  await page.click('#universalNavigation [data-map-level="system"]');
  await ready("system", "earth_orbit", "3.000");
  await page.locator('#universalLabels [data-map-target="terra"]').click();
  await ready("system", "terra", "3.000");
  await page
    .locator('#universalLabels [data-map-target="earth_orbit"]')
    .hover();
  await page.mouse.wheel(0, -210);
  await page.mouse.wheel(0, -210);
  await ready("planet", "earth_orbit", "2.000");
  await page.mouse.move(850,480);
  await page.mouse.wheel(0,-420);
  await ready("planet","earth_orbit","1.550");
  await page.mouse.wheel(0,-180);
  await page.waitForSelector("#stationDeck[open]");
  await deckReady();
  await page.click("#centerDeck");
  await page.mouse.move(720,490);
  await page.mouse.wheel(0,500);
  await page.waitForSelector("#stationDeck",{state:"hidden"});
  await ready("planet","earth_orbit","1.550");
  await page.mouse.wheel(0,189);
  await ready("planet","earth_orbit","2.000");
  await page.mouse.wheel(0,420);
  await ready("system","earth_orbit","2.650");
  await checkExterior(41,2,false);
  assert.equal(await page.locator("#calendar").textContent(), pausedCalendar);
  // Repeat at a smaller desktop view and save a return point on the upper deck.
  await page.setViewportSize({width:1024,height:768});
  await page.click('#universalNavigation [data-map-level="planet"]');
  await ready("planet","earth_orbit","2.000");
  await page.mouse.move(650,380);
  await page.mouse.wheel(0,-420);
  await ready("planet","earth_orbit","1.550");
  await page.mouse.wheel(0,-180);
  await page.waitForSelector('#stationDeck[open][data-phase="active"]');
  await page.selectOption("#deckLevel","1");
  await page.waitForSelector('#stationDeck[data-deck="1"]');
  await page.click("#centerDeck");
  await page.mouse.move(512,384);
  await page.mouse.wheel(0,-500);
  await deckReady();
  if(capture) await page.screenshot({path:`${capture}/small-deck-detail.png`});
  await page.click("#leaveDeck");
  await ready("planet","earth_orbit","1.550");
  const savedTime = await page.locator("#autosaveTime").getAttribute("datetime");
  await page.waitForFunction(previous=>{
    const time=document.querySelector("#autosaveTime").getAttribute("datetime");
    return time && time!==previous && document.querySelector("#autosaveStatus").dataset.state==="saved";
  },savedTime);
  await page.reload();
  await ready("planet","earth_orbit","1.550");
  await checkExterior(41,2,false);
  await page.click("#mapDrill");
  await page.waitForSelector('#stationDeck[open][data-phase="active"][data-deck="1"]');
  await deckReady();
  await page.click("#leaveDeck");
  await ready("planet","earth_orbit","1.550");
  assert.deepEqual(errors, []);
  console.log(
    "PASS orbital station: browse, close-up, rotation, wheel reversal, label inspection and orbital controls",
  );
} finally {
  await browser.close();
}
