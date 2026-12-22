import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Deliver the real assessment response late to exercise the post-completion delay.
  await page.addInitScript(() => {
    const delayed = new WeakMap();
    const post = Worker.prototype.postMessage;
    const onmessage = Object.getOwnPropertyDescriptor(Worker.prototype, "onmessage");
    Worker.prototype.postMessage = function (message, ...rest) {
      if (["assess", "generate_layout"].includes(message?.management?.command)) {
        if (!delayed.has(this)) delayed.set(this, new Set());
        delayed.get(this).add(message.id);
      }
      return post.call(this, message, ...rest);
    };
    Object.defineProperty(Worker.prototype, "onmessage", {
      ...onmessage,
      set(handler) {
        onmessage.set.call(this, (event) => {
          if (delayed.get(this)?.delete(event.data.id))
            setTimeout(() => handler.call(this, event), 1200);
          else handler.call(this, event);
        });
      },
    });
  });
  await page.goto("http://localhost:5194/");
  await page.click('[data-menu-action="profiles"]');
  await page.click('[data-menu-action="new"]');
  await page.fill('[name="profileName"]', "PEXI Auto browser smoke");
  await page.fill('[name="cityName"]', "Auto Horizon");
  await page.locator('#profileForm button[type="submit"]').click();
  await page.waitForURL(/profile=/);
  await page.waitForSelector("#freeFoundingFields", { timeout: 60000 });
  const bounds = await page.locator("#regionalCanvas").boundingBox();
  assert(bounds);
  const confirm = page.locator("#confirmCitySite");
  for (const [x, y] of [[0.48,0.5],[0.44,0.4],[0.36,0.5],[0.55,0.38],[0.5,0.62],[0.58,0.54],[0.33,0.38]]) {
    await page.mouse.click(bounds.x + bounds.width * x, bounds.y + bounds.height * y);
    await page.waitForTimeout(300);
    if (await confirm.isEnabled()) break;
  }
  assert(await confirm.isEnabled(), await page.locator("#foundingSiteStatus").textContent());
  await confirm.click();
  await page.waitForSelector("#regionalCanvas", { state: "hidden", timeout: 60000 });
  const play = page.locator("#pexiAutoPlay");
  const pause = page.locator("#pexiAutoPause");
  await page.locator("#guideStarter").waitFor();
  await page.evaluate(() => {
    const events = { clicks: [], visible: {} };
    window.pexiTestEvents = events;
    new MutationObserver(() => {
      for (const id of ["guideStarter", "proposalReview"]) {
        if (events.visible[id] === undefined && document.getElementById(id).getClientRects().length)
          events.visible[id] = performance.now();
      }
    }).observe(document.body, { subtree: true, attributes: true });
    document.addEventListener("click", (event) => {
      const id = event.target.id;
      if (!["guideStarter", "approveProposal"].includes(id)) return;
      const cursor = document.getElementById("pexiAutoCursor");
      events.clicks.push({ id, time: performance.now(), target: cursor.dataset.target, phase: cursor.dataset.phase });
    }, true);
  });
  assert.equal(await pause.getAttribute("aria-pressed"), "true");
  assert.equal(await play.getAttribute("aria-pressed"), "false");
  await page.waitForTimeout(1700);
  assert(await page.locator("#guideStarter").isVisible());
  if (process.env.PEXI_CAPTURE_DIR) await page.screenshot({ path: `${process.env.PEXI_CAPTURE_DIR}/pexi-auto-paused.png` });
  await play.click();
  assert.equal(await play.getAttribute("aria-pressed"), "true");
  await page.locator('#pexiAutoCursor[data-target="guideStarter"][data-phase="moving"]').waitFor();
  await pause.click();
  await page.waitForTimeout(900);
  assert(await page.locator("#guideStarter").isVisible());
  assert(await page.locator("#pexiAutoCursor").isHidden());
  assert(await page.locator("#proposalReview").isHidden());
  await play.click();
  await page.locator("#portfolio").waitFor({ timeout: 60000 });
  await page.locator('#pexiAutoCursor[data-target="approveProposal"][data-phase="clicked"] .pexi-cursor-bot').waitFor();
  if (process.env.PEXI_CAPTURE_DIR) await page.screenshot({ path: `${process.env.PEXI_CAPTURE_DIR}/pexi-auto-active.png` });
  const events = await page.evaluate(() => window.pexiTestEvents);
  assert.deepEqual(events.clicks.map(({ id }) => id), ["guideStarter", "approveProposal"]);
  for (const click of events.clicks) {
    assert.equal(click.target, click.id);
    assert.equal(click.phase, "clicked");
  }
  assert(events.clicks[1].time - events.visible.proposalReview >= 2000,
    "Approval must wait at least two seconds after the worker assessment finishes");
  const clock = page.locator("#planPause");
  for (let i = 0; i < 4 && await clock.getAttribute("data-rate") !== "0"; i++) await clock.click();
  assert.equal(await clock.getAttribute("data-rate"), "0");
  await page.waitForTimeout(3000);
  assert.equal(await clock.getAttribute("data-rate"), "0", "PEXI must respect the player's manual speed");
  assert.match(await page.locator("#pexiTitle").textContent(), /Resume/);
  assert.equal(await play.getAttribute("aria-pressed"), "true");
  await pause.click();
  assert.equal(await pause.getAttribute("aria-pressed"), "true");
  assert.equal(await play.getAttribute("aria-pressed"), "false");
  await page.locator("#portfolio").waitFor();
  const tile = page.locator('#queueTiles button[title*="Plot"]').first();
  await tile.waitFor();
  const id = await tile.getAttribute("data-project");
  const plot = Number((await tile.getAttribute("title")).match(/Plot (\d+)/)[1]);
  await tile.click();
  const pin = page.locator("#projectPin");
  await pin.waitFor();
  assert.equal(await pin.getAttribute("data-project"), id);
  assert.equal(Number(await pin.getAttribute("data-site")), plot - 1);
  assert.match(await page.locator("#queueDetail").textContent(), new RegExp("Plot " + plot));
  if (process.env.PEXI_CAPTURE_DIR) await page.screenshot({ path: `${process.env.PEXI_CAPTURE_DIR}/pexi-queue.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => {
    const robot = document.querySelector("#pexiToggle").getBoundingClientRect();
    const play = document.querySelector("#pexiAutoPlay").getBoundingClientRect();
    const pause = document.querySelector("#pexiAutoPause").getBoundingClientRect();
    return robot.bottom <= play.top && play.top === pause.top && play.right <= pause.left &&
      play.left >= 0 && pause.right <= innerWidth;
  });
  await tile.click();
  await page.waitForFunction(() => {
    const pin = document.querySelector("#projectPin").getBoundingClientRect();
    return document.querySelector("#planningPanel").hidden &&
      pin.top > document.querySelector("#pexiAdvisor").getBoundingClientRect().bottom &&
      pin.bottom < document.querySelector("#planningRail").getBoundingClientRect().top;
  });
  if (process.env.PEXI_CAPTURE_DIR) await page.screenshot({ path: `${process.env.PEXI_CAPTURE_DIR}/pexi-auto-mobile.png` });
  assert.deepEqual(errors, []);
  console.log("PASS PEXI default pause, visible cursor, pause during movement, post-assessment delay, manual speed override and horizontal mobile controls");
} finally {
  await browser.close();
}
