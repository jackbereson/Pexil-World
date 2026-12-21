import type { ManagedCity } from "./management";

export type BuildingIssue = {
  kind:
    | "power"
    | "water"
    | "road"
    | "staff"
    | "repair"
    | "flood"
    | "goods"
    | "waste"
    | "construction";
  message: string;
  remedy: string;
};

const remedies: Record<BuildingIssue["kind"], string> = {
  power:
    "Open Utilities → Electricity. Connect or reinforce the power network serving this building. Check Utilities → Network report for interrupted branches.",
  water:
    "Open Utilities → Water supply. Extend or reinforce the water network serving this building. Check Utilities → Network report for interrupted branches.",
  road: "Open Transport → Draw streets. Connect the building to a street, then use Edit roads if traffic cannot enter and leave.",
  staff:
    "Zone more residential homes nearby, connect homes and workplaces by streets or bus routes, and allow residents time to take jobs.",
  repair:
    "Open Safety → Repair buildings. Select the affected district and approve the repair project.",
  flood:
    "Open Safety → Flood recovery. Select the flooded area and approve recovery works.",
  goods:
    "Open Manage → Goods and deliveries to check inventory and shipments. Connect the supplier and destination by usable streets.",
  waste:
    "Open Utilities → Waste collection. Build a waste facility with a road connection and working utilities so collection trucks can reach this building.",
  construction:
    "Open Manage → Construction progress. Check the project queue and adjust its priority if you want it to finish sooner.",
};

function constructionRemedy(reason: string) {
  if (reason.includes("Flood")) return remedies.flood;
  if (reason.includes("Power or water"))
    return "Open Utilities. Restore electricity and water coverage at the construction site.";
  if (reason.includes("launch pad"))
    return "Connect the launch pad to working utilities and streets, provide nearby housing for staff, and repair it if damaged.";
  if (reason.includes("cash"))
    return "Open Manage → Finance and restore sufficient construction funds. Review committed spending in Construction progress.";
  if (reason.includes("material delivery"))
    return "Open Manage → Goods and deliveries. Check material stock and shipments, connect the site to a supplier by road, and add warehouse capacity if needed.";
  return remedies.construction;
}

const staffRatio = { school: 8, clinic: 4, fire: 2, police: 2, maintenance: 2 };

export function buildingIssues(city: ManagedCity, size: number) {
  const issues = new Map<number, BuildingIssue[]>();
  const add = (
    site: number,
    kind: BuildingIssue["kind"],
    message: string,
    remedy = remedies[kind],
  ) => {
    const list = issues.get(site) ?? [];
    list.push({ kind, message, remedy });
    issues.set(site, list);
  };
  // Match the 2x2 plot junction indexing and segment order of the road engine.
  const n = size / 2,
    serviced = new Set(city.serviced),
    closed = new Set(city.terrain?.closed ?? []);
  const incoming = new Set<number>(),
    outgoing = new Set<number>();
  let segment = 0;
  const connect = (a: number, b: number) => {
    const mode = city.road_modes[segment] ?? 0;
    const open =
      (!city.greenfield || serviced.has(segment)) &&
      !closed.has(segment) &&
      mode !== 3;
    segment++;
    if (!open) return;
    if (mode === 0 || mode === 1 || mode === 4) {
      outgoing.add(a);
      incoming.add(b);
    }
    if (mode === 0 || mode === 2 || mode === 5) {
      incoming.add(a);
      outgoing.add(b);
    }
  };
  for (let i = 0; i < n * n; i++) {
    if ((i % n) + 1 < n) connect(i, i + 1);
    if (i + n < n * n) connect(i, i + n);
  }
  for (const corridor of city.terrain?.corridors ?? []) {
    for (const node of corridor.endpoints) {
      incoming.add(node);
      outgoing.add(node);
    }
  }
  for (const street of city.urban?.streets ?? []) {
    if (!street.commissioned || city.urban?.closed?.includes(street.id))
      continue;
    for (const node of street.endpoints) {
      incoming.add(node);
      outgoing.add(node);
    }
  }
  const flooded = new Set(city.terrain?.flooded ?? []);
  for (let id = 0; id < city.sites.length; id++) {
    const site = city.sites[id];
    if (site.kind < 0) continue;
    const coverage = city.utilities.coverage[id];
    if (coverage && coverage.power < coverage.power_demand)
      add(
        id,
        "power",
        `Insufficient electricity · ${coverage.power}/${coverage.power_demand} supplied`,
      );
    if (coverage && coverage.water < coverage.water_demand)
      add(
        id,
        "water",
        `Insufficient water · ${coverage.water}/${coverage.water_demand} supplied`,
      );
    const node =
      city.urban?.parcels[id]?.entrance ??
      Math.floor(Math.floor(id / size) / 2) * n + Math.floor((id % size) / 2);
    if (!incoming.has(node) || !outgoing.has(node))
      add(id, "road", "No two-way street access");
    if (flooded.has(id)) add(id, "flood", "Flooded building");
    if (site.condition < 80)
      add(id, "repair", `Building needs repair (${site.condition}% condition)`);
    const facility = city.services.facilities[id];
    if (
      facility &&
      facility.kind !== "park" &&
      facility.staff < Math.ceil(facility.capacity / staffRatio[facility.kind])
    ) {
      add(
        id,
        "staff",
        facility.staff === 0
          ? "Facility has no staff"
          : "Facility is understaffed",
      );
    }
    if (city.utilities.waste.stored[id] >= 80)
      add(id, "waste", "Uncollected waste is causing pollution");
    const business = city.logistics.businesses[id];
    if (business) {
      if (!business.workers) add(id, "staff", "Business has no workers");
      if (business.kind === "market" && !business.goods)
        add(
          id,
          "goods",
          "Shop is out of goods",
          "Zone industrial workshops to supply consumer goods. Connect them to this shop and check pending shipments in Manage → Goods and deliveries.",
        );
      if (business.kind === "workshop" && !business.raw)
        add(
          id,
          "goods",
          "Factory needs raw materials",
          "Connect the factory to the street network for raw material deliveries. Check its stock and incoming shipments in Manage → Goods and deliveries.",
        );
    }
  }
  for (const plan of city.plans)
    for (const project of plan.projects) {
      if (
        project.site === null ||
        project.status === "complete" ||
        project.status === "cancelled"
      )
        continue;
      if (project.reason)
        add(
          project.site,
          "construction",
          project.reason,
          constructionRemedy(project.reason),
        );
      else if (project.status === "queued")
        add(project.site, "construction", "Waiting for construction crew");
    }
  return issues;
}
