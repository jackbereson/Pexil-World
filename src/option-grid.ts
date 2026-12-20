import { buildImage, buildSpec } from "./build-templates";
import type { Family, ServiceKind } from "./management";

type ChoiceInfo = {
  icon: string;
  summary: string;
  explanation?: string;
  image?: string;
};
type Choices = Record<string, ChoiceInfo>;
const choice = (
  icon: string,
  summary: string,
  explanation?: string,
): ChoiceInfo => ({ icon, summary, explanation });

const priorities: Choices = {
  1: choice(
    "construction",
    "Lowest urgency",
    "Give this plan the lowest scheduling priority when construction crews become available.",
  ),
  2: choice(
    "construction",
    "Below normal",
    "Schedule this plan behind normal and higher-priority eligible work.",
  ),
  3: choice(
    "construction",
    "Normal urgency",
    "Use the standard scheduling priority for eligible construction work.",
  ),
  4: choice(
    "construction",
    "Above normal",
    "Prefer this plan over normal-priority eligible work when crews become available.",
  ),
  5: choice(
    "construction",
    "Highest urgency",
    "Give this plan the highest scheduling priority. Required materials, dependencies and available crews still apply.",
  ),
};
const roads: Choices = {
  0: choice(
    "road",
    "One lane each way",
    "Allow traffic in both directions, using one lane in each direction.",
  ),
  1: choice(
    "road",
    "Two forward lanes",
    "Both lanes carry traffic in the forward direction along the segment.",
  ),
  2: choice(
    "road",
    "Two reverse lanes",
    "Both lanes carry traffic in the reverse direction along the segment.",
  ),
  3: choice("road", "No traffic", "Close both traffic lanes on this segment."),
  4: choice(
    "road",
    "One forward lane",
    "Open only the forward lane and close the other lane.",
  ),
  5: choice(
    "road",
    "One reverse lane",
    "Open only the reverse lane and close the other lane.",
  ),
};
const networks: Choices = {
  power: choice(
    "utilities",
    "Electrical capacity",
    "View or expand the electricity network, measured in kilowatts.",
  ),
  water: choice(
    "water",
    "Water capacity",
    "View or expand the water network, measured in cubic metres per hour.",
  ),
  both: choice(
    "network",
    "Power and water",
    "Reinforce electricity and water capacity together.",
  ),
};
const cargo: Choices = {
  material: choice(
    "construction",
    "Building supplies",
    "Transport material used to fund and complete construction projects.",
  ),
  goods: choice(
    "logistics",
    "Household supplies",
    "Transport finished consumer goods for residents and the local economy.",
  ),
  raw: choice(
    "logistics",
    "Industrial inputs",
    "Transport raw materials for production.",
  ),
  life_support: choice(
    "utilities",
    "Colony supplies",
    "Deliver life-support kits for establishing and sustaining off-world settlements.",
  ),
};
const settings: Record<string, Choices> = {
  roadMode: roads,
  directiveRoadMode: roads,
  directivePriority: priorities,
  planPriority: priorities,
  directiveUtility: networks,
  utilityNetwork: networks,
  regionCargo: cargo,
  launchCargo: cargo,
  regionBudget: {
    150000: choice("treasury", "Small settlement"),
    250000: choice("treasury", "Standard allocation"),
    500000: choice("treasury", "Large allocation"),
  },
  startingBudget: {
    250000: choice("treasury", "Limited funds"),
    500000: choice("treasury", "Standard funds"),
    1000000: choice("treasury", "More starting funds"),
  },
  regionSpecies: {
    human: choice("staff", "Human settlers"),
    nymari: choice(
      "staff",
      "Tide Garden natives",
      "Nymari settlers require a settlement license from Tide Garden.",
    ),
    kharuun: choice(
      "staff",
      "Stone Ring natives",
      "Kharuun settlers require a settlement license from Stone Ring.",
    ),
  },
  regionDirection: {
    export: choice(
      "launch",
      "Send cargo",
      "Ship goods from the current city to the selected settlement.",
    ),
    import: choice(
      "download",
      "Receive cargo",
      "Ship goods from the selected settlement into the current city.",
    ),
  },
  launchTarget: {
    earth_orbit: choice("launch", "Near-Earth mission"),
    moon: choice("moon", "Lunar mission"),
    mars: choice("region", "Martian mission"),
    tide_garden: choice(
      "region",
      "Nymari homeworld",
      "An interstellar mission to the Nymari homeworld, Tide Garden.",
    ),
    stone_ring: choice(
      "region",
      "Kharuun homeworld",
      "An interstellar mission to the Kharuun homeworld, Stone Ring.",
    ),
  },
  dataLayer: {
    none: choice("map", "Normal map", "Remove the simulation data overlay."),
    residents: choice(
      "staff",
      "Population by plot",
      "Show the actual number of residents living on each home plot.",
    ),
    jobs: choice(
      "city",
      "Employment by plot",
      "Show the number of filled jobs on each plot.",
    ),
    school_access: choice("services", "Education coverage"),
    clinic_access: choice("services", "Medical coverage"),
    pollution: choice("terrain", "Environmental pollution"),
    noise: choice("traffic", "Traffic noise"),
    land_value: choice("finance", "Plot desirability"),
    health: choice("services", "Resident health"),
    satisfaction: choice("staff", "Quality of life"),
  },
  directiveDensity: {
    1: choice(
      "zoning",
      "Low-rise buildings",
      "Use lower-capacity buildings on each zoned plot.",
    ),
    2: choice(
      "zoning",
      "Mid-rise buildings",
      "Use medium-capacity buildings on each zoned plot.",
    ),
    4: choice(
      "city",
      "High-density buildings",
      "Increase the capacity per zoned plot with denser buildings.",
    ),
    6: choice(
      "city",
      "Unlocks at Town",
      "High-rise development becomes available when the city reaches Town progression.",
    ),
    7: choice(
      "city",
      "Unlocks at City",
      "Tower development becomes available when the city reaches City progression.",
    ),
  },
  layoutStyle: {
    "": choice(
      "map",
      "Use existing alignment",
      "Let the planner connect the area automatically or use your manually drawn roads.",
    ),
    classic_grid: choice("map", "Regular city blocks"),
    cross: choice("road", "Central crossing axes"),
    linear_transit_spine: choice("bus", "Main transport corridor"),
    polycentric: choice("city", "Multiple local hubs"),
    staggered_brick_grid: choice("map", "Offset street blocks"),
    superblocks: choice("zoning", "Larger street blocks"),
    concentric_squares: choice("map", "Nested square streets"),
    ladder_avenues: choice("road", "Parallel linked avenues"),
    green_finger: choice("terrain", "Green corridors"),
    diagonal_boulevards: choice("road", "Diagonal avenues"),
    bagua: choice("map", "Octagonal rings"),
    hexagonal_honeycomb: choice("map", "Hexagonal blocks"),
    rotated_diamond_grid: choice("map", "Angled city blocks"),
    triangular_mesh: choice("map", "Triangular blocks"),
    herringbone: choice("road", "Angled branch streets"),
    octagon_square_lattice: choice("map", "Mixed polygon blocks"),
    star_citadel: choice("map", "Star-shaped avenues"),
    rotational_pinwheel: choice("map", "Rotating street axes"),
    trident_avenues: choice("road", "Three main avenues"),
    fishbone: choice("road", "Branching access roads"),
    ring_radial: choice("map", "Rings and radial roads"),
    garden_city: choice("terrain", "Greenbelt neighborhoods"),
    radial_fan: choice("road", "Fan of avenues"),
    spiral_boulevard: choice("road", "Spiral circulation"),
    twin_rings: choice("map", "Two connected rings"),
    crescent: choice("map", "Curved street bands"),
    braided_corridors: choice("road", "Interwoven corridors"),
    waterfront: choice("water", "Waterfront avenues"),
    organic: choice("terrain", "Follow natural terrain"),
    canal_city: choice("water", "Canal-linked districts"),
    archipelago: choice("water", "Connected island groups"),
    hillside_terraces: choice("terrain", "Terraced slopes"),
    canyon: choice("terrain", "Valley development"),
    crater_habitat: choice("terrain", "Crater settlement"),
    spaceport_industrial_spine: choice("launch", "Freight and launch axis"),
    hybrid: choice("map", "Combine two patterns"),
  },
  expansionMode: {
    directional: choice("map", "Grow in one direction"),
    continuation: choice("map", "Extend current streets"),
    ring: choice("map", "Expand around the city"),
    corridor: choice("road", "Grow along transport"),
    satellite: choice("city", "Create a separate hub"),
    infill: choice("zoning", "Use vacant urban land"),
    redevelopment: choice("repair", "Renew existing plots"),
  },
  expansionDirection: {
    east: choice("map", "Expand east"),
    west: choice("map", "Expand west"),
    north: choice("map", "Expand north"),
    south: choice("map", "Expand south"),
    north_east: choice("map", "Expand northeast"),
    south_east: choice("map", "Expand southeast"),
    south_west: choice("map", "Expand southwest"),
    north_west: choice("map", "Expand northwest"),
  },
  expansionExtent: {
    2: choice("map", "Compact expansion"),
    4: choice("map", "Standard expansion"),
    6: choice("map", "Larger expansion"),
  },
  layoutBlockSize: {
    1: choice("map", "Small blocks"),
    2: choice("map", "Medium blocks"),
    3: choice("map", "Large blocks"),
  },
  layoutRotation: {
    0: choice("road", "Horizontal alignment"),
    15: choice("road", "Rotate 15 degrees"),
    30: choice("road", "Rotate 30 degrees"),
    45: choice("road", "Diagonal alignment"),
    60: choice("road", "Rotate 60 degrees"),
    90: choice("road", "Vertical alignment"),
    135: choice("road", "Reverse diagonal"),
  },
};
const familySummaries: Record<string, string> = {
  residential: "Housing for residents",
  employment: "Shops and jobs",
  industry: "Goods and materials",
  logistics: "Freight and storage",
  transport: "Connected streets",
  utility: "Power and water",
  waste: "Waste processing",
  repair: "Restore buildings",
  transit: "Public transport",
  service: "Civic facilities",
  grade: "Prepare terrain",
  life_support: "Colony recycling",
  research: "Research capacity",
  spaceport: "Launch infrastructure",
  corridor: "Connect distant streets",
  recovery: "Restore flooded areas",
};
const serviceSummaries: Record<string, string> = {
  school: "Education",
  clinic: "Medical care",
  fire: "Emergency response",
  police: "Public safety",
  park: "Recreation and amenities",
};
const plotSummaries = [
  "Residential building",
  "Commercial building",
  "Enclosed green space",
  "Industrial plant",
  "Observation facility",
  "Terraced buildings",
  "Solar power installation",
  "Communications tower",
  "Space launch infrastructure",
  "Green open space",
  "Freight facility",
  "Water crossing",
  "Public square",
  "Landmark tower",
  "Needle-shaped tower",
  "Garden tower",
  "Monumental building",
  "Prismatic tower",
  "Water channel",
  "Cascading megastructure",
  "Circular exchange",
  "Twin towers",
  "Lotus-shaped landmark",
  "Laboratory complex",
  "Solar landmark",
  "Capsule tower",
  "Four-plot complex",
  "Two-plot bridge",
  "Two-plot spaceport",
  "Four-plot arena",
];

function describe(
  select: HTMLSelectElement,
  option: HTMLOptionElement,
): ChoiceInfo {
  const key = select.id || select.dataset.optionGrid || "";
  const value = option.value;
  if (key === "directiveFamily" || key === "directiveService") {
    const service = key === "directiveService";
    const family = service ? "service" : (value as Family);
    const spec = buildSpec(
      family,
      service ? (value as ServiceKind) : "school",
      "both",
    );
    return {
      icon:
        spec.icon ?? (service || family === "service" ? "services" : "city"),
      image: family === "service" && !service ? undefined : buildImage(spec, 2),
      summary:
        (service ? serviceSummaries : familySummaries)[value] ?? spec.title,
      explanation:
        service || family !== "service"
          ? spec.description
          : "Plan a school, clinic, fire station, police station or public park.",
    };
  }
  if (key === "areaPicker") {
    if (!value)
      return choice(
        "map",
        "No district selected",
        "Clear the selected district to return to city-wide planning.",
      );
    return choice(
      "map",
      option.dataset.summary ?? "Saved district",
      option.dataset.explanation ??
        "Select this district to inspect its development and plan construction.",
    );
  }
  if (key === "regionLocation")
    return choice(
      "region",
      option.dataset.summary ?? "Settlement site",
      "Select this location to view its settlement or founding options.",
    );
  if (key === "kind") {
    const type = Number(value);
    return choice(
      type === -1 ? "terrain" : [11, 18].includes(type) ? "water" : "city",
      type === -1 ? "Undeveloped land" : plotSummaries[type],
    );
  }
  const choices =
    key === "hybridFirst" ||
    key === "hybridSecond" ||
    key === "sandboxLayoutStyle"
      ? settings.layoutStyle
      : settings[key];
  const info = choices?.[value] ?? choice("map", option.text);
  if (
    value &&
    [
      "layoutStyle",
      "hybridFirst",
      "hybridSecond",
      "sandboxLayoutStyle",
    ].includes(key)
  ) {
    return { ...info, image: `/urban-layouts/${value}.png` };
  }
  return info;
}

const grids = new WeakMap<HTMLSelectElement, () => void>();
const gridLimits = new WeakMap<HTMLSelectElement, number>();

/** Keep each choice grid within a particularly short panel page. */
export function limitPanelOptions(panel: HTMLElement, limit?: number) {
  for (const select of panel.querySelectorAll("select")) {
    if (gridLimits.get(select) === limit) continue;
    if (limit === undefined) gridLimits.delete(select);
    else gridLimits.set(select, limit);
    grids.get(select)?.();
  }
}
let tooltip: HTMLDivElement | undefined;
let tooltipAnchor: HTMLButtonElement | undefined;

function hideTooltip(anchor?: HTMLButtonElement) {
  if (anchor && tooltipAnchor !== anchor) return;
  if (tooltip) tooltip.hidden = true;
  tooltipAnchor = undefined;
}

function showTooltip(button: HTMLButtonElement, explanation: string) {
  if (!tooltip) {
    tooltip = document.createElement("div");
    tooltip.id = "optionGridTooltip";
    tooltip.setAttribute("role", "tooltip");
    document.body.append(tooltip);
  }
  tooltipAnchor = button;
  tooltip.textContent = explanation;
  tooltip.hidden = false;
  const rect = button.getBoundingClientRect();
  const left = Math.min(rect.left, window.innerWidth - tooltip.offsetWidth - 8);
  const top =
    rect.bottom + tooltip.offsetHeight + 8 < window.innerHeight
      ? rect.bottom + 5
      : rect.top - tooltip.offsetHeight - 5;
  tooltip.style.left = `${Math.max(8, left)}px`;
  tooltip.style.top = `${Math.max(8, top)}px`;
}
window.addEventListener("scroll", () => hideTooltip(), true);
window.addEventListener("resize", () => hideTooltip());

export function installOptionGrid(select: HTMLSelectElement) {
  if (grids.has(select)) return;
  const grid = document.createElement("div");
  grid.className = "option-grid";
  grid.setAttribute("role", "group");
  const label =
    select.getAttribute("aria-label") ??
    select.labels?.[0]?.textContent
      ?.replace(select.textContent ?? "", "")
      .trim() ??
    "Options";
  grid.setAttribute("aria-label", label);
  select.classList.add("option-grid-source");
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");
  select.after(grid);
  let previous = "";
  let selectedValue = "";
  let activePage = 0;
  let pageSize = 0;
  let cards: { element: HTMLButtonElement; group: string }[] = [];
  const headings = new Map<string, HTMLElement>();
  let pages: (typeof cards)[] = [];
  const navigation = document.createElement("div");
  navigation.className = "option-grid-navigation";
  navigation.hidden = true;
  const back = document.createElement("button");
  back.type = "button";
  back.textContent = "‹";
  back.setAttribute("aria-label", "Previous options");
  const indicator = document.createElement("span");
  indicator.setAttribute("aria-live", "polite");
  const forward = document.createElement("button");
  forward.type = "button";
  forward.textContent = "›";
  forward.setAttribute("aria-label", "Next options");
  navigation.append(back, indicator, forward);
  back.onclick = (event) => {
    event.stopPropagation();
    event.preventDefault();
    showPage(activePage - 1);
    grid.dispatchEvent(new Event("option-page-changed", { bubbles: true }));
  };
  forward.onclick = (event) => {
    event.stopPropagation();
    event.preventDefault();
    showPage(activePage + 1);
    grid.dispatchEvent(new Event("option-page-changed", { bubbles: true }));
  };

  function showPage(index: number) {
    activePage = Math.max(0, Math.min(index, pages.length - 1));
    const choices = new Set(pages[activePage] ?? []);
    const groups = new Set([...choices].map((card) => card.group));
    for (const card of cards) {
      const hidden = !choices.has(card);
      if (card.element.hidden !== hidden) card.element.hidden = hidden;
    }
    for (const [group, heading] of headings) {
      const hidden = !groups.has(group);
      if (heading.hidden !== hidden) heading.hidden = hidden;
    }
    const hidden = pages.length <= 1;
    if (navigation.hidden !== hidden) navigation.hidden = hidden;
    const caption = `${activePage + 1} / ${pages.length} · ${cards.length} choices`;
    if (indicator.textContent !== caption) indicator.textContent = caption;
    back.disabled = activePage === 0;
    forward.disabled = activePage >= pages.length - 1;
    if (tooltipAnchor?.hidden && grid.contains(tooltipAnchor)) hideTooltip();
  }

  function paginate() {
    const compact = innerWidth <= 760 || innerHeight < 650;
    const defaultLimit =
      select.id === "layoutStyle" ||
      select.id === "sandboxLayoutStyle" ||
      select.id === "layoutRotation"
        ? compact
          ? 6
          : 9
        : select.id === "directiveDensity" ||
            select.dataset.optionGrid === "planPriority"
          ? 5
          : compact
            ? 4
            : 6;
    const limit = Math.min(
      defaultLimit,
      gridLimits.get(select) ?? defaultLimit,
      innerHeight < 600 ? 3 : defaultLimit,
    );
    if (pageSize === limit && pages.length) return;
    pageSize = limit;
    pages = [];
    // Preserve labelled construction categories even on a multi-page grid.
    for (const card of cards) {
      const last = pages.at(-1);
      if (!last || last.length >= limit || last[0].group !== card.group)
        pages.push([card]);
      else last.push(card);
    }
  }

  function update() {
    const entries = Array.from(select.options).filter(
      (option) => !option.hidden && !option.closest("optgroup")?.hidden,
    );
    const options = entries.map((option) => ({
      value: option.value,
      label: option.text,
      group: option.closest("optgroup")?.label ?? "",
      disabled:
        select.disabled ||
        option.disabled ||
        !!option.closest("optgroup")?.disabled,
      info: describe(select, option),
    }));
    const signature = JSON.stringify(options);
    if (signature !== previous) {
      if (tooltipAnchor && grid.contains(tooltipAnchor)) hideTooltip();
      previous = signature;
      grid.replaceChildren();
      cards = [];
      headings.clear();
      pages = [];
      let group = "";
      for (const option of options) {
        if (option.group && option.group !== group) {
          const heading = document.createElement("span");
          heading.className = "option-grid-heading";
          heading.textContent = option.group;
          headings.set(option.group, heading);
          grid.append(heading);
        }
        group = option.group;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "option-card";
        button.dataset.value = option.value;
        button.setAttribute("aria-disabled", String(option.disabled));
        const icon = document.createElement("img");
        icon.className = "option-card-icon";
        icon.alt = "";
        icon.src = option.info.image || `/ui-icons/${option.info.icon}.png`;
        const content = document.createElement("span");
        content.className = "option-card-content";
        const name = document.createElement("span");
        name.className = "option-card-name";
        name.textContent = option.label;
        const detail = document.createElement("span");
        detail.className = "option-card-description";
        detail.textContent = option.info.summary;
        content.append(name, detail);
        button.append(icon, content);
        const explanation = `${option.info.explanation ?? option.info.summary}${option.disabled ? " · Currently unavailable." : ""}`;
        button.setAttribute(
          "aria-label",
          `${name.textContent}. ${explanation}`,
        );
        button.addEventListener("pointerenter", () =>
          showTooltip(button, explanation),
        );
        button.addEventListener("pointerleave", () => hideTooltip(button));
        button.addEventListener("focus", () =>
          showTooltip(button, explanation),
        );
        button.addEventListener("blur", () => hideTooltip(button));
        button.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          hideTooltip(button);
          if (option.disabled || select.value === option.value) return;
          select.value = option.value;
          select.dispatchEvent(new Event("input", { bubbles: true }));
          select.dispatchEvent(new Event("change", { bubbles: true }));
          update();
        });
        grid.append(button);
        cards.push({ element: button, group: option.group });
      }
      grid.append(navigation);
    }
    const priorPages = pages;
    paginate();
    if (selectedValue !== select.value || priorPages !== pages) {
      const selectedPage = pages.findIndex((page) =>
        page.some((card) => card.element.dataset.value === select.value),
      );
      if (selectedPage >= 0) activePage = selectedPage;
    }
    selectedValue = select.value;
    showPage(activePage);
    for (const button of grid.querySelectorAll<HTMLButtonElement>(
      ".option-card",
    )) {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.value === select.value),
      );
    }
  }
  grids.set(select, update);
  if (select.id) window.addEventListener("resize", update);
  select.addEventListener("change", update, true);
  new MutationObserver(update).observe(select, {
    attributes: true,
    childList: true,
    subtree: true,
    characterData: true,
  });
  update();
}

// Programmatic selection changes do not fire a native change event.
export function setOptionValue(select: HTMLElement, value: string) {
  const source = select as HTMLSelectElement;
  source.value = value;
  grids.get(source)?.();
}
