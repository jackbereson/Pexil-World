import type { Family, ServiceKind } from "./management";

export type BuildSpec = {
  category: string;
  title: string;
  description: string;
  target: string;
  presets: [number, number, number];
  unit: string;
  image?: string;
  icon?: string;
};

const specs: Record<Family, BuildSpec> = {
  residential: {
    category: "Zoning",
    title: "Residential homes",
    description:
      "Give households somewhere to live. Homes need roads, utilities and accessible jobs.",
    target: "Homes to add",
    presets: [12, 48, 96],
    unit: "homes",
    image: "home",
  },
  employment: {
    category: "Zoning",
    title: "Commercial district",
    description:
      "Add shops and offices where residents can work and buy goods.",
    target: "Jobs to add",
    presets: [16, 32, 80],
    unit: "jobs",
    image: "commercial",
  },
  industry: {
    category: "Zoning",
    title: "Industrial workshops",
    description:
      "Produce goods and building materials. Workshops need power, water, workers and freight access.",
    target: "Industrial job slots",
    presets: [24, 48, 96],
    unit: "jobs",
    image: "industry",
  },
  logistics: {
    category: "Freight",
    title: "Warehouse district",
    description:
      "Add storage and freight capacity for the businesses in this district. Each warehouse provides 24 capacity.",
    target: "Warehouse capacity",
    presets: [24, 48, 96],
    unit: "capacity",
    image: "warehouse",
  },
  transport: {
    category: "Transport",
    title: "Street network",
    description:
      "Create or upgrade streets. Draw alignments or let the plan connect the district automatically.",
    target: "Road segments",
    presets: [1, 3, 8],
    unit: "segments",
    icon: "road",
  },
  streetscape: {
    category: "Transport",
    title: "Street and parcel finishes",
    description: "Fund the best unlocked pavement, sidewalks and finished building surroundings in the selected district.",
    target: "Roads and parcels to improve",
    presets: [3, 12, 36],
    unit: "surfaces",
    icon: "road",
  },
  utility: {
    category: "Utilities",
    title: "Utility connections",
    description:
      "Increase the shared network's capacity and connect the selected district.",
    target: "Additional capacity",
    presets: [100, 200, 400],
    unit: "capacity",
    icon: "utilities",
  },
  waste: {
    category: "Utilities",
    title: "Waste collection facility",
    description: "Collect and process waste from nearby buildings.",
    target: "Waste handling per day",
    presets: [24, 48, 120],
    unit: "units/day",
    image: "waste",
  },
  repair: {
    category: "Maintenance",
    title: "Building repairs",
    description: "Restore the condition of worn buildings in this district.",
    target: "Buildings to repair",
    presets: [1, 5, 20],
    unit: "buildings",
    icon: "repair",
  },
  transit: {
    category: "Transport",
    title: "Bus route",
    description:
      "Connect two existing street stops with a shuttle. Set the interval and seats per vehicle.",
    target: "Time between departures (ticks)",
    presets: [60, 120, 240],
    unit: "ticks",
    icon: "bus",
  },
  service: {
    category: "Services",
    title: "Public facility",
    description: "Provide public services for residents in this district.",
    target: "Service capacity",
    presets: [24, 60, 120],
    unit: "capacity",
  },
  grade: {
    category: "Terrain",
    title: "Level land",
    description:
      "Fund earthworks toward a target elevation while preserving protected land and drainage.",
    target: "Target elevation",
    presets: [3, 6, 9],
    unit: "m",
    icon: "grade",
  },
  recovery: {
    category: "Safety",
    title: "Flood recovery",
    description:
      "Clear flood damage and restore affected roads, utilities and buildings.",
    target: "Recovery target",
    presets: [25, 100, 200],
    unit: "sites",
    icon: "recovery",
  },
  corridor: {
    category: "Transport",
    title: "Diagonal corridor",
    description:
      "Commission a surveyed diagonal road alignment in the selected district.",
    target: "Corridors to build",
    presets: [1, 2, 3],
    unit: "corridors",
    icon: "corridor",
  },
  life_support: {
    category: "Colonies",
    title: "Life-support facility",
    description: "Increase recycling capacity to support colony residents.",
    target: "Recycling capacity",
    presets: [6, 12, 24],
    unit: "capacity",
    image: "life-support",
  },
  research: {
    category: "Space program",
    title: "Research laboratory",
    description: "Provide staffed research capacity for the space program.",
    target: "Research capacity",
    presets: [40, 80, 120],
    unit: "capacity",
    image: "research",
  },
  spaceport: {
    category: "Space program",
    title: "Launch pad",
    description: "Build launch infrastructure for future orbital missions.",
    target: "Launch capacity",
    presets: [12, 24, 48],
    unit: "capacity",
    image: "spaceport",
  },
  launch: {
    category: "Space program",
    title: "Prepare spacecraft",
    description: "Assemble cargo for an orbital mission.",
    target: "Payload capacity",
    presets: [20, 40, 80],
    unit: "units",
    icon: "launch",
  },
};

const services: Record<ServiceKind, Omit<BuildSpec, "category">> = {
  school: {
    title: "School",
    description:
      "Give children access to education. Schools need staff to serve their seats.",
    target: "Student seats",
    presets: [24, 60, 120],
    unit: "seats",
    image: "school",
  },
  clinic: {
    title: "Clinic",
    description:
      "Provide treatment and improve the health of nearby residents.",
    target: "Clinic capacity",
    presets: [12, 24, 60],
    unit: "visits",
    image: "clinic",
  },
  fire: {
    title: "Fire station",
    description:
      "Provide staffed emergency fire response through connected streets.",
    target: "Fire response capacity",
    presets: [6, 12, 24],
    unit: "capacity",
    image: "fire",
  },
  police: {
    title: "Police station",
    description: "Provide staffed police coverage and emergency response.",
    target: "Police response capacity",
    presets: [6, 12, 24],
    unit: "capacity",
    image: "police",
  },
  park: {
    title: "Public park",
    description:
      "Improve amenities and quality of life for residents near the park.",
    target: "Park capacity",
    presets: [40, 80, 200],
    unit: "capacity",
    image: "park",
  },
  maintenance: {
    title: "Maintenance center",
    description: "Staffed crews repair nearby buildings through connected streets every day.",
    target: "Repair visits per day",
    presets: [4, 12, 24],
    unit: "repairs/day",
    image: "warehouse",
    icon: "repair",
  },
};

export function buildSpec(
  family: Family,
  service: ServiceKind,
  utility: string,
): BuildSpec {
  if (family === "service")
    return { category: "Services", ...services[service] };
  if (family === "utility") {
    if (utility === "power")
      return {
        ...specs.utility,
        title: "Electricity network",
        description:
          "Add power capacity and extend the electrical network along streets.",
        target: "Additional power capacity (kW)",
        unit: "kW",
      };
    if (utility === "water")
      return {
        ...specs.utility,
        title: "Water network",
        description:
          "Add water capacity and extend the water network along streets.",
        target: "Additional water capacity (m³/h)",
        unit: "m³/h",
        icon: "water",
      };
  }
  return specs[family];
}

export function buildImage(spec: BuildSpec, density: number) {
  if (!spec.image) return "";
  const name = ["home", "commercial", "industry"].includes(spec.image)
    ? spec.image + "-" + density
    : spec.image;
  return "/build-templates/" + name + ".webp";
}
