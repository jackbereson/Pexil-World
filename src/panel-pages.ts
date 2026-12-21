import { limitPanelOptions } from "./option-grid";

const pageHidden = "data-panel-page-hidden";
const controllers = new WeakMap<
  HTMLElement,
  {
    reset: () => void;
    reveal: (element: HTMLElement) => boolean;
    contains: (element: HTMLElement) => boolean;
  }
>();

type PageUnit = { elements: HTMLElement[]; top: number; bottom: number };
type PageBranch = { element: HTMLElement; children: HTMLElement[] };
type Page = { start: number; end: number };

// Keep each control, option grid and report row intact when changing pages.
const atomic = [
  "label",
  "button",
  "a",
  "p",
  "small",
  "output",
  "progress",
  "canvas",
  "img",
  "h2",
  "h3",
  "h4",
  "li",
  "article",
  ".area-tools",
  ".option-grid",
  ".metrics > div",
  ".selected-template",
  ".capacity-templates",
  ".finance-amount-control",
  ".row",
  ".panel-subheading",
  ".section-tabs",
  "#firstCityGuide",
  "#layoutAlternatives",
  "#roadLegend",
  "#panelCatalogHeading",
  "#directiveActions",
  "#impactMetrics > div",
  "#policyAllocations > div",
  "#financeHistory > div",
  "#goalList > div",
  "#milestoneList > div",
].join(",");
const pin = [
  "#panelCatalogHeading",
  "#buildHeader",
  "#planFormTabs",
  "#directiveActions",
  "#regionalPanel > small",
  "#regionTitle",
  "#regionReturn",
  "#roadPanel > div:first-child",
  "#roadControls > div:last-child",
  "#edit > .row",
  "#financePanel > .area-tools:first-of-type",
  "#proposalReview > .area-tools",
  ".section-tabs",
].join(",");
const heading = "h2, h3, h4, small, .panel-subheading";

export function resetPanelPages(panel: HTMLElement) {
  controllers.get(panel)?.reset();
}

export function revealPanelElement(element: HTMLElement) {
  const panel = element.closest<HTMLElement>(".page-panel");
  return panel ? (controllers.get(panel)?.reveal(element) ?? false) : false;
}

export function isOnPanelPage(element: HTMLElement) {
  const panel = element.closest<HTMLElement>(".page-panel");
  return panel ? (controllers.get(panel)?.contains(element) ?? false) : false;
}

/** A continuous panel keeps all controls reachable without navigation clicks. */
export function installScrollablePanel(panel: HTMLElement) {
  panel.classList.add("page-panel", "continuous-panel");
  controllers.set(panel, {
    reset: () => { panel.scrollTop = 0; },
    reveal: (element) => {
      if (!element.getClientRects().length) return false;
      element.scrollIntoView({ block: "nearest", inline: "nearest" });
      return true;
    },
    contains: (element) => element.getClientRects().length > 0,
  });
}

/** Paginate complete DOM controls, retaining their original state and event handlers. */
export function installPanelPages(panel: HTMLElement) {
  const navigation = document.createElement("div");
  navigation.className = "panel-page-navigation";
  navigation.hidden = true;
  navigation.setAttribute("role", "navigation");
  navigation.setAttribute("aria-label", "Panel pages");
  const previous = document.createElement("button");
  previous.type = "button";
  previous.textContent = "‹ Previous";
  previous.setAttribute("aria-controls", panel.id);
  const position = document.createElement("span");
  position.setAttribute("aria-live", "polite");
  const next = document.createElement("button");
  next.type = "button";
  next.textContent = "Next ›";
  next.setAttribute("aria-controls", panel.id);
  navigation.append(previous, position, next);
  panel.after(navigation);
  panel.classList.add("page-panel");

  let units: PageUnit[] = [];
  let branches: PageBranch[] = [];
  let pages: Page[] = [];
  let current = 0;
  let anchor: HTMLElement | undefined;
  let frame = 0;
  let signature = "";
  let context = "";
  let lastPageHeight = 0;

  function restore() {
    for (const element of panel.querySelectorAll(`[${pageHidden}]`))
      element.removeAttribute(pageHidden);
  }
  function apply(page: Page) {
    for (const [index, unit] of units.entries()) {
      const hidden = index < page.start || index >= page.end;
      for (const element of unit.elements)
        element.toggleAttribute(pageHidden, hidden);
    }
    for (const branch of branches) {
      branch.element.toggleAttribute(
        pageHidden,
        branch.children.every((child) => child.hasAttribute(pageHidden)),
      );
    }
  }
  function show(index: number, retainAnchor = false) {
    if (!pages.length) return;
    current = Math.max(0, Math.min(index, pages.length - 1));
    if (!retainAnchor) anchor = units[pages[current].start]?.elements[0];
    apply(pages[current]);
    panel.scrollTop = 0;
    position.textContent = `${current + 1} / ${pages.length}`;
    previous.disabled = current === 0;
    next.disabled = current === pages.length - 1;
  }
  previous.onclick = () => show(current - 1);
  next.onclick = () => show(current + 1);
  panel.addEventListener(
    "click",
    (event) => {
      if (!(event.target instanceof HTMLElement)) return;
      anchor =
        event.target.closest<HTMLElement>(
          ".option-grid, label, button, article",
        ) ?? event.target;
    },
    true,
  );

  function collect(keepPins: boolean, allowance: number) {
    units = [];
    branches = [];
    const visible = (element: HTMLElement) =>
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility !== "hidden";
    function visit(element: HTMLElement) {
      if (keepPins && element.matches(pin)) return;
      const children = Array.from(element.children).filter(
        (child): child is HTMLElement =>
          child instanceof HTMLElement && visible(child),
      );
      const rect = element.getBoundingClientRect();
      const directText = [...element.childNodes].some(
        (child) =>
          child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
      );
      const isAtomic =
        element.matches(atomic) || directText || !children.length;
      // Large composite report cards can be divided into their complete rows.
      if (
        isAtomic &&
        (rect.height <= allowance ||
          directText ||
          !children.length ||
          element.matches("label, button, canvas, .option-grid"))
      ) {
        units.push({ elements: [element], top: rect.top, bottom: rect.bottom });
        return;
      }
      for (const child of children) visit(child);
      branches.push({ element, children });
    }
    for (const child of panel.children) {
      if (child instanceof HTMLElement && visible(child)) visit(child);
    }
    // Sibling controls sharing a row belong to the same page. Keep section
    // headings with the next row so the labels never become orphaned.
    const rows: PageUnit[] = [];
    for (const unit of units) {
      const previousRow = rows.at(-1);
      if (
        previousRow &&
        (Math.abs(previousRow.top - unit.top) < 2 ||
          (previousRow.elements.every((element) => element.matches(heading)) &&
            Math.max(previousRow.bottom, unit.bottom) - previousRow.top <=
              allowance))
      ) {
        previousRow.elements.push(...unit.elements);
        previousRow.bottom = Math.max(previousRow.bottom, unit.bottom);
      } else rows.push(unit);
    }
    units = rows;
  }

  function fits(start: number, end: number) {
    apply({ start, end });
    return panel.scrollHeight <= panel.clientHeight + 1;
  }

  function partition() {
    const result: Page[] = [];
    let start = 0;
    while (start < units.length) {
      if (!fits(start, start + 1)) return undefined;
      let low = start + 1,
        high = units.length;
      // Find the last complete row that fits the actual layout.
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (fits(start, middle)) low = middle;
        else high = middle - 1;
      }
      result.push({ start, end: low });
      start = low;
    }
    return result;
  }

  function refresh() {
    frame = 0;
    restore();
    panel.classList.remove("page-panel-overflow");
    panel.style.removeProperty("height");
    panel.scrollTop = 0;
    let rect = panel.getBoundingClientRect();
    navigation.hidden = true;
    if (!rect.width || !rect.height) {
      current = 0;
      pages = [];
      units = [];
      branches = [];
      signature = "";
      return;
    }
    const visibleContext =
      Array.from(panel.children)
        .filter((child) => child.getClientRects().length && child.id)
        .map((child) => child.id)
        .join("/") +
      "/" +
      (panel.querySelector<HTMLElement>("#directiveForm:not([hidden])")?.dataset
        .settingsPage ?? "");
    if (context !== visibleContext) {
      context = visibleContext;
      signature = "";
      current = 0;
      anchor = undefined;
      limitPanelOptions(panel);
    }
    if (panel.scrollHeight <= panel.clientHeight + 1) {
      pages = [];
      units = [];
      branches = [];
      current = 0;
      signature = "";
      return;
    }
    panel.classList.add("page-panel-overflow");
    rect = panel.getBoundingClientRect();
    // Auto-height panels retain the same viewport on each page.
    panel.style.height = `${rect.height}px`;
    const allowance = Math.max(48, panel.clientHeight - 100);
    collect(true, allowance);
    const nextSignature =
      JSON.stringify(
        units.map((row) =>
          row.elements.map((element) => [
            element.id,
            element.className,
            element.offsetHeight,
          ]),
        ),
      ) + `/${panel.clientHeight}/${panel.clientWidth}`;
    const pageHeight = panel.clientHeight;
    if (
      signature !== nextSignature ||
      pageHeight !== lastPageHeight ||
      !pages.length ||
      pages.at(-1)?.end !== units.length ||
      !fits(
        pages[Math.min(current, pages.length - 1)].start,
        pages[Math.min(current, pages.length - 1)].end,
      )
    ) {
      let result = partition();
      if (!result) {
        // Very small windows may need the header and actions on their own page.
        restore();
        collect(false, Math.max(48, panel.clientHeight - 24));
        result = partition();
      }
      if (!result) {
        // A narrow viewport may need each option grid reduced to a single row.
        restore();
        limitPanelOptions(panel, 2);
        collect(false, Math.max(48, panel.clientHeight - 24));
        result = partition();
      }
      if (!result) {
        restore();
        limitPanelOptions(panel, 1);
        collect(false, Math.max(48, panel.clientHeight - 24));
        result = partition();
      }
      // All interactive controls remain available even in exceptionally short windows.
      // The single-row limit makes every normal game control fit independently.
      result ??= units.map((_, index) => ({ start: index, end: index + 1 }));
      pages = result;
      signature = nextSignature;
      lastPageHeight = pageHeight;
    }
    if (!pages.length) {
      restore();
      panel.classList.remove("page-panel-overflow");
      panel.style.removeProperty("height");
      return;
    }
    if (anchor?.isConnected) {
      const anchorIndex = units.findIndex((unit) =>
        unit.elements.some(
          (element) => element === anchor || element.contains(anchor!),
        ),
      );
      const anchorPage = pages.findIndex(
        (page) => anchorIndex >= page.start && anchorIndex < page.end,
      );
      if (anchorPage >= 0) current = anchorPage;
    }
    show(current, true);
    navigation.hidden = false;
    rect = panel.getBoundingClientRect();
    navigation.style.left = `${rect.left}px`;
    navigation.style.width = `${rect.width}px`;
    navigation.style.top = `${rect.bottom - 2}px`;
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(refresh);
  }
  controllers.set(panel, {
    reset() {
      current = 0;
      anchor = undefined;
      signature = "";
      schedule();
    },
    contains(element) {
      return units.some((unit) =>
        unit.elements.some(
          (root) => root === element || root.contains(element),
        ),
      );
    },
    reveal(element) {
      refresh();
      const unit = units.findIndex((unit) =>
        unit.elements.some(
          (root) => root === element || root.contains(element),
        ),
      );
      const page = pages.findIndex(
        (page) => unit >= page.start && unit < page.end,
      );
      if (page >= 0) {
        anchor = element;
        show(page, true);
      }
      return element.getClientRects().length > 0;
    },
  });
  panel.addEventListener("option-page-changed", (event) => {
    if (event.target instanceof HTMLElement) anchor = event.target;
    if (frame) cancelAnimationFrame(frame);
    refresh();
  });
  window.addEventListener("resize", () => {
    limitPanelOptions(panel);
    signature = "";
    schedule();
  });
  const resize = new ResizeObserver(schedule);
  resize.observe(panel);
  new MutationObserver((records) => {
    if (
      records.some(
        (record) =>
          record.type !== "attributes" ||
          ((record.target !== panel || record.attributeName !== "class") &&
            (record.target as Element).getAttribute(record.attributeName!) !==
              record.oldValue),
      )
    )
      schedule();
  }).observe(panel, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeOldValue: true,
    attributeFilter: ["hidden", "open", "class", "data-settings-page"],
  });
  new MutationObserver(schedule).observe(document.body, {
    attributes: true,
    attributeFilter: ["class"],
  });
  schedule();
}
