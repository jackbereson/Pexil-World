import data from "./architecture-catalog.json" with { type: "json" };
import requirements from "./architecture-requirements.json" with { type: "json" };
import type { CityStage, Family, ManagedCity, ServiceKind } from "./management";

type Role = Family | ServiceKind | "power" | "water" | "terrain";
export type Architecture = {
  id: number;
  name: string;
  original?: string;
  concept?: number;
  category: string;
  role: Role;
  base: number;
  footprint: string;
  height: number;
  render: number;
  era?: Era;
  style?: ArchitectureStyle;
  parcels?: [number, number];
  components?: number[];
  landmark?: boolean;
};
export const eras = ["Settlement", "Town", "City", "Metropolis"] as const;
export type Era = (typeof eras)[number];
export const architectureStyles = [
  "Heritage",
  "Art Deco",
  "Modern",
  "European",
  "Garden",
  "Future",
] as const;
export type ArchitectureStyle = (typeof architectureStyles)[number];
export const architectures = data as Architecture[];
export const architectureRequirements = requirements;

function requirementText(id: number) {
  const spec = requirements[id];
  if (!spec) return "";
  return [
    spec.power && "Power",
    spec.water && "Water",
    spec.road && "Road",
    spec.staff && "Staff",
    spec.extra,
  ].filter(Boolean).join(" · ") || "No operating prerequisites";
}

function uncommissionedStatus(mechanic: string) {
  switch (mechanic) {
    case "prototype":
    case "implemented": return "Specialized operation";
    case "planned": return "Specialized operation planned";
    case "terrain": return "Sandbox terrain";
    default: return "Existing role";
  }
}

function facilityStatuses(city?: ManagedCity) {
  const grouped = new Map<number, Set<string>>();
  for (const facility of Object.values(city?.specializations?.facilities ?? {})) {
    const statuses = grouped.get(facility.design) ?? new Set<string>();
    statuses.add(facility.active
      ? "Operating" + (facility.visits ? ` · ${facility.visits} visits/trips` : "") + (facility.produced ? ` · ${facility.produced} produced/processed` : "") + (facility.delivered ? ` · ${facility.delivered} delivered` : "") + (facility.consumed ? ` · ${facility.consumed} used` : "")
      : facility.blocked);
    grouped.set(facility.design, statuses);
  }
  return new Map([...grouped].map(([design, statuses]) => [design, [...statuses].join(", ")]));
}

export function refreshArchitectureRequirementStatuses(city?: ManagedCity) {
  const matrix = document.querySelector<HTMLDetailsElement>("#architectureRequirements");
  if (!matrix?.open) return;
  const statuses = facilityStatuses(city);
  for (const row of matrix.querySelectorAll<HTMLTableRowElement>("tbody tr")) {
    const id = Number(row.dataset.requirementDesign);
    const cell = row.lastElementChild;
    if (cell && requirements[id]) {
      const status = statuses.get(id) ?? uncommissionedStatus(requirements[id].mechanic);
      if (cell.textContent !== status) cell.textContent = status;
    }
  }
}

function renderRequirementsMatrix(designs: Architecture[], city?: ManagedCity) {
  const body = document.querySelector("#architectureRequirements tbody");
  if (!body) return;
  const statuses = facilityStatuses(city);
  const rows = designs.map((design) => {
    const spec = requirements[design.id];
    const status = statuses.get(design.id) ?? uncommissionedStatus(spec.mechanic);
    const row = document.createElement("tr");
    row.dataset.requirementDesign = String(design.id);
    const cells = [
      design.name,
      spec.power ? "Yes" : "—",
      spec.water ? "Yes" : "—",
      spec.road ? "Yes" : "—",
      spec.staff ? "Yes" : "—",
      spec.extra || "—",
      spec.operation?.replaceAll("_", " ") || architectureRole(design)?.label || "Terrain",
      status,
    ];
    cells.forEach((value, index) => {
      const cell = document.createElement(index === 0 ? "th" : "td");
      if (index === 0) cell.scope = "row";
      cell.textContent = value;
      row.append(cell);
    });
    return row;
  });
  body.replaceChildren(...rows);
}
const stages: CityStage[] = ["settlement", "town", "city", "metropolis", "megacity", "capital"];
export const architectureEra = (design: Architecture) =>
  design.era ?? (design.landmark ? "Metropolis" : "Legacy");
export const architectureStyle = (design: Architecture) =>
  design.style ?? "Future";
export function architectureParcelCount(design: Architecture) {
  return design.parcels ? design.parcels[0] * design.parcels[1] : 1;
}
export function architectureFootprint(
  anchor: number,
  size: number,
  design: Architecture,
) {
  const [width, depth] = design.parcels ?? [1, 1];
  const x = anchor % size,
    y = Math.floor(anchor / size);
  if (anchor < 0 || x + width > size || y + depth > size) return [];
  return Array.from(
    { length: width * depth },
    (_, i) => (y + Math.floor(i / width)) * size + x + (i % width),
  );
}
export function architectureLevels(design: Architecture) {
  if (design.role !== "residential" && design.role !== "employment") return 1;
  return design.era ? [1, 3, 5, 7][eras.indexOf(design.era)] : 1;
}
export function requiredArchitectureStage(design: Architecture) {
  return design.landmark
    ? "metropolis"
    : design.era
      ? stages[eras.indexOf(design.era)]
      : "settlement";
}
export function architectureAllowed(design: Architecture, stage: CityStage) {
  return (
    stages.indexOf(stage) >= stages.indexOf(requiredArchitectureStage(design))
  );
}
export function styledArchitecture(
  kind: number,
  levels: number,
  style: ArchitectureStyle | undefined,
  seed: number,
  stage: CityStage = "metropolis",
) {
  const era =
    eras[
      Math.min(
        stages.indexOf(stage),
        levels <= 2 ? 0 : levels <= 4 ? 1 : levels <= 6 ? 2 : 3,
      )
    ];
  const designs = architectures.filter(
    (design) =>
      design.era === era &&
      design.base === kind &&
      !design.parcels &&
      ["residential", "employment", "industry"].includes(design.role),
  );
  const compatible: Record<ArchitectureStyle, ArchitectureStyle> = {
    Heritage: "Art Deco",
    "Art Deco": "Heritage",
    Modern: "European",
    European: "Garden",
    Garden: "European",
    Future: "Modern",
  };
  const exact = style ? designs.filter((design) => design.style === style) : [];
  const nearby = style
    ? designs.filter((design) => design.style === compatible[style])
    : [];
  const candidates = exact.length ? exact : nearby.length ? nearby : designs;
  if (candidates.length) return candidates[seed % candidates.length]?.id;
  const fallback = architectures.filter(
    (design) => design.era === era && design.base === kind,
  );
  return fallback[seed % fallback.length]?.id;
}
export function civicArchitecture(city: ManagedCity, site: number) {
  const facility = city.services.facilities[site];
  if (!facility) return city.utilities.waste.facilities[site] ? 135 : undefined;
  const choices: Record<ServiceKind, [number, number, number, number]> = {
    school: [147, 159, 172, 184],
    clinic: [148, 148, 170, 183],
    fire: [160, 160, 160, 160],
    police: [171, 171, 171, 171],
    park: [134, 134, 134, 134],
    maintenance: [10, 10, 10, 10],
  };
  return choices[facility.kind][stages.indexOf(city.strategy.stage)];
}

export const architectureCategories = [
  ...new Set(architectures.map((a) => a.category)),
].sort();
const services = ["school", "clinic", "fire", "police", "park"] as const;

export function architectureRole(design: Architecture): {
  family: Family;
  service?: ServiceKind;
  utility?: "power" | "water";
  label: string;
  target: number;
} | null {
  const role = design.role;
  if (role === "terrain") return null;
  if (services.some((service) => role === service))
    return {
      family: "service",
      service: role as ServiceKind,
      label: role === "park" ? "Public amenity" : role,
      target: 24 * architectureParcelCount(design),
    };
  if (role === "power" || role === "water")
    return {
      family: "utility",
      utility: role,
      label: role === "power" ? "Power source" : "Water source",
      target: 100,
    };
  const specs: Partial<Record<Family, [string, number]>> = {
    residential: ["Housing", 6],
    employment: ["Workplaces", 8],
    industry: ["Production", 24],
    logistics: ["Freight storage", 24],
    waste: ["Waste processing", 24],
    research: ["Research", 40],
    spaceport: ["Launch operations", 12],
    life_support: ["Life-support recycling", 12],
  };
  const spec = specs[role as Family];
  return spec
    ? {
        family: role as Family,
        label: spec[0],
        target:
          spec[1] *
          architectureLevels(design) *
          architectureParcelCount(design),
      }
    : null;
}

const visualHeights = architectures.map((entry) =>
  Math.max(
    12,
    entry.height / Math.max(...entry.footprint.split("×").map(Number)),
  ),
);
export function architectureVisualHeight(id: number) {
  return architectures[id]?.parcels
    ? Math.max(86, visualHeights[id])
    : (visualHeights[id] ?? 86);
}

export function validCampusSelection(
  lot: { design?: number; campusPart?: number; campusAnchor?: number },
  id: number,
  size: number,
) {
  if (lot.campusPart === undefined && lot.campusAnchor === undefined)
    return true;
  if (
    lot.design === undefined ||
    lot.campusPart === undefined ||
    lot.campusAnchor === undefined ||
    !Number.isInteger(lot.campusPart) ||
    !Number.isInteger(lot.campusAnchor)
  )
    return false;
  const design = architectures[lot.design];
  if (!design?.parcels) return false;
  return (
    architectureFootprint(lot.campusAnchor, size, design)[lot.campusPart] === id
  );
}
export function validArchitectureSelection(kind: number, id?: number) {
  return (
    id === undefined ||
    (Number.isInteger(id) && architectures[id]?.base === kind)
  );
}

export function architectureImage(id: number) {
  return "/architecture-templates/" + id + ".webp";
}

// Plans already persist the stable building/project identity and their exact
// directive. Recover the visual design only for the still-commissioned project.
export function commissionedArchitectureDetails(city: ManagedCity) {
  const designs = new Map<
    number,
    { design: number; campusPart?: number; campusAnchor?: number }
  >();
  for (const plan of city.plans) {
    const match = /^free-placement\/design\/(\d+)$/.exec(
      plan.directive.area.id,
    );
    if (!match) continue;
    const id = Number(match[1]);
    if (!architectures[id]) continue;
    const campus = architectures[id].parcels
      ? [...plan.directive.zone].sort((a, b) => a - b)
      : undefined;
    for (const project of plan.projects) {
      if (
        project.status === "complete" &&
        project.site !== null &&
        city.sites[project.site]?.building ===
          city.id + "/project/" + project.id
      )
        designs.set(project.site, {
          design: id,
          campusPart: campus?.indexOf(project.site),
          campusAnchor: campus?.[0],
        });
    }
  }
  return designs;
}
export function commissionedArchitectures(city: ManagedCity) {
  return new Map(
    [...commissionedArchitectureDetails(city)].map(([site, details]) => [
      site,
      details.design,
    ]),
  );
}

export function renderArchitectureCatalog(
  list: HTMLElement,
  category: string,
  era: string,
  style: string,
  search: string,
  city: ManagedCity | undefined,
  colony: boolean,
  select: (design: Architecture) => void,
) {
  const query = search.trim().toLocaleLowerCase();
  const filtered = architectures.filter(
    (design) =>
      (!category || category === design.category) &&
      (!era || era === architectureEra(design)) &&
      (!style || style === architectureStyle(design)) &&
      [
        design.name,
        design.original ?? "",
        design.category,
        architectureEra(design),
        architectureStyle(design),
        design.concept ? String(design.concept).padStart(3, "0") : "",
      ].some((word) => word.toLocaleLowerCase().includes(query)),
  );
  renderRequirementsMatrix(filtered, city);
  list.replaceChildren(
    ...filtered.map((design) => {
      const role = architectureRole(design);
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.design = String(design.id);
      button.className = "architecture-card";
      const advanced =
        role?.family === "research" || role?.family === "spaceport";
      const progressed =
        !city || architectureAllowed(design, city.strategy.stage);
      const unlock = !progressed
        ? "Requires " + architectureEra(design)
        : advanced && city?.strategy.stage === "settlement"
          ? "Requires Town"
          : role?.family === "life_support"
            ? "Colony facility"
            : "";
      const image = document.createElement("img");
      image.src = architectureImage(design.id);
      image.alt = "";
      image.loading = "lazy";
      image.width = 106;
      image.height = 80;
      const caption = document.createElement("span");
      const title = document.createElement("strong");
      title.textContent = design.name;
      const detail = document.createElement("small");
      detail.textContent = role ? unlock || role.label : "Terrain · Sandbox";
      const needs = document.createElement("small");
      needs.textContent = requirementText(design.id);
      caption.append(title, detail, needs);
      button.append(image, caption);
      button.disabled =
        !role ||
        !progressed ||
        (advanced && city?.strategy.stage === "settlement") ||
        (role.family === "life_support" && !colony);
      button.title =
        (design.original ?? design.name) +
        (design.concept ? " · " + String(design.concept).padStart(3, "0") : "");
      button.onclick = () => select(design);
      return button;
    }),
  );
  return filtered.length;
}
