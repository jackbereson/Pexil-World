export async function clickTool(page, id) {
  const button = page.locator("#" + id);
  if (!(await button.isVisible())) {
    const category = await button.evaluate(
      (element) =>
        document.querySelector(
          `[data-catalog="${element.closest(".tool-group-buttons").id}"]`,
        ).id,
    );
    const tab = page.locator("#" + category);
    const panel = page.locator("#planningPanel");
    if (
      !(await panel.isVisible()) ||
      (await tab.getAttribute("aria-pressed")) !== "true"
    )
      await tab.click();
    if (!(await button.isVisible())) await page.click("#categoryBack");
  }
  await button.click();
}

// Navigate the visible panel as a player would when a control is on another page.
export async function revealControl(page, selector) {
  const control = page.locator(selector);
  await control.waitFor({ state: "attached" });
  await page.waitForTimeout(250);
  if (await control.isVisible()) return control;
  const navigation = page.locator(
    '.panel-page-navigation[aria-label="Panel pages"]:visible',
  );
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll(".panel-page-navigation")].some(
        (n) => n.getClientRects().length,
      ),
    null,
    { timeout: 5000 },
  );
  const previous = navigation.getByRole("button", { name: "‹ Previous" });
  const next = navigation.getByRole("button", { name: "Next ›" });
  for (const direction of [previous, next]) {
    for (let i = 0; i < 15 && !(await control.isVisible()); i++) {
      if (!(await direction.isVisible()) || !(await direction.isEnabled()))
        break;
      try {
        await direction.click({ timeout: 1000 });
      } catch {
        /* panel may repaginate */
      }
      await page.waitForTimeout(100);
    }
  }
  await control.waitFor({ state: "visible" });
  return control;
}
export async function clickControl(page, selector) {
  await (await revealControl(page, selector)).click();
}

export async function chooseControl(page, id, value) {
  const grid = await revealControl(page, `#${id} + .option-grid`);
  const card = grid.locator(`button[data-value="${value}"]`);
  const previous = grid.getByRole("button", { name: "Previous options" });
  const next = grid.getByRole("button", { name: "Next options" });
  for (const direction of [next, previous]) {
    for (let i = 0; i < 40 && !(await card.isVisible()); i++) {
      if (!(await direction.isVisible()) || !(await direction.isEnabled()))
        break;
      await direction.click();
    }
    if (await card.isVisible()) break;
  }
  await card.click();
}
