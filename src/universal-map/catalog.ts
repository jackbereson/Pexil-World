import records from "./celestial.json" with { type: "json" };
// Sol map units. Rendering, labels and gap picking share the same annulus.
export const orbitSpacing = 1.55;
export const outerBelt = { inner: 42, outer: 47, scale: 52 } as const;
export type Celestial = (typeof records)[number];
export const celestial: readonly Celestial[] = records;
export function objectById(id?: string) {
  return id ? celestial.find((o) => o.id === id) : undefined;
}
export function stellarHost(system: string) {
  return celestial.find((o) => o.system === system && o.sector >= 2);
}
import type { World } from "../campaign";

export const mapLevels = [
  "city",
  "region",
  "planet",
  "system",
  "sector",
  "sectors",
  "galaxy",
] as const;
export type MapScale = (typeof mapLevels)[number];
export const mapLevelNames: Record<MapScale, string> = {
  city: "City",
  region: "Region",
  planet: "Planet",
  system: "Star System",
  sector: "Current Sector",
  sectors: "Sector Map",
  galaxy: "Galaxy",
};
// Presentation metadata for non-settleable atlas bodies. Kind matches Rust's stable seed index.
export const extraWorlds = {
  mercury: {
    name: "Mercury",
    environment: "Airless",
    system: "sol",
    sector: 0,
    color: 0x978273,
    atmosphere: false,
    kind: 5,
    orbit: [3.8, 3, 0.7],
  },
  venus: {
    name: "Venus",
    environment: "Hot atmosphere",
    system: "sol",
    sector: 0,
    color: 0xeca746,
    atmosphere: true,
    kind: 6,
    orbit: [5.6, -1.55, 1.15],
  },
  jupiter: {
    name: "Jupiter",
    environment: "Gas giant",
    system: "sol",
    sector: 0,
    color: 0xd99361,
    atmosphere: true,
    kind: 7,
    orbit: [15, 2.88, 2.55],
  },
  saturn: {
    name: "Saturn",
    environment: "Gas giant",
    system: "sol",
    sector: 0,
    color: 0xeaca83,
    atmosphere: true,
    kind: 8,
    orbit: [18, -2.4, 2.1],
  },
  uranus: {
    name: "Uranus",
    environment: "Ice giant",
    system: "sol",
    sector: 0,
    color: 0x67dde0,
    atmosphere: true,
    kind: 9,
    orbit: [20, -1.05, 1.66],
  },
  neptune: {
    name: "Neptune",
    environment: "Ice giant",
    system: "sol",
    sector: 0,
    color: 0x457cee,
    atmosphere: true,
    kind: 10,
    orbit: [22, 2.26, 1.65],
  },
  monsoon: {
    name: "Monsoon",
    environment: "Tropical",
    system: "nymari",
    sector: 0,
    color: 0x64cd75,
    atmosphere: true,
    kind: 11,
    orbit: [5, -1, 1.2],
  },
  pelagos: {
    name: "Pelagos",
    environment: "Ocean",
    system: "nymari",
    sector: 0,
    color: 0x207ee0,
    atmosphere: true,
    kind: 12,
    orbit: [11, 2.6, 1.55],
  },
  spire: {
    name: "Spire",
    environment: "Mountain",
    system: "nymari",
    sector: 0,
    color: 0xcfb292,
    atmosphere: true,
    kind: 13,
    orbit: [13, -2, 1.33],
  },
  rime: {
    name: "Rime",
    environment: "Tundra",
    system: "nymari",
    sector: 0,
    color: 0xb7cec8,
    atmosphere: true,
    kind: 14,
    orbit: [15, -0.4, 1.44],
  },
  viridia: {
    name: "Viridia",
    environment: "Jungle",
    system: "nymari",
    sector: 0,
    color: 0x45983a,
    atmosphere: true,
    kind: 15,
    orbit: [17, 2.12, 1.5],
  },
  glacia: {
    name: "Glacia",
    environment: "Frozen",
    system: "nymari",
    sector: 0,
    color: 0xc0f3ff,
    atmosphere: true,
    kind: 16,
    orbit: [19, -1.3, 1.56],
  },
  haze: {
    name: "Haze",
    environment: "Methane",
    system: "nymari",
    sector: 0,
    color: 0xd67838,
    atmosphere: true,
    kind: 17,
    orbit: [21, 3.6, 1.28],
  },
  saffron: {
    name: "Saffron",
    environment: "Desert",
    system: "kharuun",
    sector: 1,
    color: 0xf2b15c,
    atmosphere: true,
    kind: 18,
    orbit: [5, -1, 1.2],
  },
  cinder: {
    name: "Cinder",
    environment: "Volcanic",
    system: "kharuun",
    sector: 1,
    color: 0xff5634,
    atmosphere: true,
    kind: 19,
    orbit: [11, 2.6, 1.5],
  },
  vitriol: {
    name: "Vitriol",
    environment: "Toxic",
    system: "kharuun",
    sector: 1,
    color: 0xbad335,
    atmosphere: true,
    kind: 20,
    orbit: [13, -2, 1.33],
  },
  twilight: {
    name: "Twilight",
    environment: "Tidally locked",
    system: "kharuun",
    sector: 1,
    color: 0x9788b9,
    atmosphere: true,
    kind: 21,
    orbit: [15, -0.4, 1.44],
  },
  anvil: {
    name: "Anvil",
    environment: "High gravity",
    system: "kharuun",
    sector: 1,
    color: 0x956181,
    atmosphere: true,
    kind: 22,
    orbit: [17, 2.12, 2.2],
  },
  drifter: {
    name: "Drifter",
    environment: "Rogue",
    system: "kharuun",
    sector: 1,
    color: 0x544698,
    atmosphere: false,
    kind: 23,
    orbit: [21, 3.6, 1.4],
  },
  prism: {
    name: "Prism",
    environment: "Crystal spires",
    system: "aurelia",
    sector: 0,
    color: 0x79e8ef,
    atmosphere: true,
    kind: 24,
    orbit: [5, -1.05, 1.1],
  },
  halite: {
    name: "Halite",
    environment: "Salt pans",
    system: "aurelia",
    sector: 0,
    color: 0xffd9cf,
    atmosphere: true,
    kind: 25,
    orbit: [8, 0.69, 1.58],
  },
  onyx: {
    name: "Onyx",
    environment: "Obsidian",
    system: "aurelia",
    sector: 0,
    color: 0x795985,
    atmosphere: false,
    kind: 26,
    orbit: [11, 2.64, 1.39],
  },
  bismuth: {
    name: "Bismuth",
    environment: "Iridescent terraces",
    system: "aurelia",
    sector: 0,
    color: 0x55f4c2,
    atmosphere: true,
    kind: 27,
    orbit: [14, -2.05, 1.74],
  },
  aurum: {
    name: "Aurum",
    environment: "Metallic veins",
    system: "aurelia",
    sector: 0,
    color: 0xd7a846,
    atmosphere: false,
    kind: 28,
    orbit: [17, -0.39, 1.6],
  },
  opal: {
    name: "Opal",
    environment: "Geodes",
    system: "aurelia",
    sector: 0,
    color: 0xdc95ea,
    atmosphere: true,
    kind: 29,
    orbit: [19, 2.16, 1.52],
  },
  lumen: {
    name: "Lumen",
    environment: "Bioluminescent reefs",
    system: "thalassa",
    sector: 0,
    color: 0x09e5da,
    atmosphere: true,
    kind: 30,
    orbit: [5, -1.05, 1.1],
  },
  lotus: {
    name: "Lotus",
    environment: "Blossom forests",
    system: "thalassa",
    sector: 0,
    color: 0xff83bb,
    atmosphere: true,
    kind: 31,
    orbit: [8, 0.69, 1.58],
  },
  kelp: {
    name: "Kelp",
    environment: "Kelp seas",
    system: "thalassa",
    sector: 0,
    color: 0x1ba878,
    atmosphere: true,
    kind: 32,
    orbit: [11, 2.64, 1.39],
  },
  mycelia: {
    name: "Mycelia",
    environment: "Fungal mats",
    system: "thalassa",
    sector: 0,
    color: 0xe190ff,
    atmosphere: true,
    kind: 33,
    orbit: [14, -2.05, 1.74],
  },
  amber: {
    name: "Amber",
    environment: "Autumn woodlands",
    system: "thalassa",
    sector: 0,
    color: 0xf98c36,
    atmosphere: true,
    kind: 34,
    orbit: [17, -0.39, 1.6],
  },
  lagoon: {
    name: "Lagoon",
    environment: "Coral atolls",
    system: "thalassa",
    sector: 0,
    color: 0x33fbda,
    atmosphere: true,
    kind: 35,
    orbit: [19, 2.16, 1.52],
  },
  tempest: {
    name: "Tempest",
    environment: "Cyclone giant",
    system: "vayun",
    sector: 1,
    color: 0x9595ff,
    atmosphere: true,
    kind: 36,
    orbit: [5, -1.05, 1.1],
  },
  cirrus: {
    name: "Cirrus",
    environment: "Polar vortex",
    system: "vayun",
    sector: 1,
    color: 0xbfe7fa,
    atmosphere: true,
    kind: 37,
    orbit: [8, 0.69, 1.58],
  },
  eclipse: {
    name: "Eclipse",
    environment: "Ember giant",
    system: "vayun",
    sector: 1,
    color: 0xff4521,
    atmosphere: true,
    kind: 38,
    orbit: [11, 2.64, 1.39],
  },
  zephyr: {
    name: "Zephyr",
    environment: "Ribbon clouds",
    system: "vayun",
    sector: 1,
    color: 0x95deaa,
    atmosphere: true,
    kind: 39,
    orbit: [14, -2.05, 1.74],
  },
  wisp: {
    name: "Wisp",
    environment: "Pearl clouds",
    system: "vayun",
    sector: 1,
    color: 0xffccdd,
    atmosphere: true,
    kind: 40,
    orbit: [17, -0.39, 1.6],
  },
  ion: {
    name: "Ion",
    environment: "Lightning giant",
    system: "vayun",
    sector: 1,
    color: 0x649aff,
    atmosphere: true,
    kind: 41,
    orbit: [19, 2.16, 1.52],
  },
  basalt: {
    name: "Basalt",
    environment: "Flood basalt",
    system: "umbra",
    sector: 1,
    color: 0x747e99,
    atmosphere: false,
    kind: 42,
    orbit: [5, -1.05, 1.1],
  },
  brine: {
    name: "Brine",
    environment: "Supercooled lakes",
    system: "umbra",
    sector: 1,
    color: 0x74caff,
    atmosphere: true,
    kind: 43,
    orbit: [8, 0.69, 1.58],
  },
  scar: {
    name: "Scar",
    environment: "Impact basin",
    system: "umbra",
    sector: 1,
    color: 0xe59873,
    atmosphere: false,
    kind: 44,
    orbit: [11, 2.64, 1.39],
  },
  fumarole: {
    name: "Fumarole",
    environment: "Sulfur fields",
    system: "umbra",
    sector: 1,
    color: 0xffdb44,
    atmosphere: true,
    kind: 45,
    orbit: [14, -2.05, 1.74],
  },
  noctis: {
    name: "Noctis",
    environment: "Aurora ice",
    system: "umbra",
    sector: 1,
    color: 0x7fffd6,
    atmosphere: true,
    kind: 46,
    orbit: [17, -0.39, 1.6],
  },
  dust: {
    name: "Dust",
    environment: "Rust canyons",
    system: "umbra",
    sector: 1,
    color: 0xc55934,
    atmosphere: true,
    kind: 47,
    orbit: [19, 2.16, 1.52],
  },
} as const;
export type ExtraBody = keyof typeof extraWorlds;
export type GeneratedBody = `s${number}-${number}:${number}:${number}`;
type NamedBody = "terra" | World | ExtraBody;
export type BodyId = NamedBody | GeneratedBody;
const materials = new Map<number,(typeof extraWorlds)[ExtraBody]>(
  Object.values(extraWorlds).map(world=>[world.kind,world])
);
export function isGenerated(id:string): id is GeneratedBody {
  if(typeof id!=="string")return false;
  const match=/^s([0-9]|[1-5][0-9]|6[0-3])-([0-9]|[12][0-9]|3[01]):[0-5]:([5-9]|[1-3][0-9]|4[0-7])$/.exec(id);
  return !!match && !((match[1]==="0" && match[2]==="1") ||
    (+match[1]<2 && ["0","30","31"].includes(match[2])));
}
export function materialFor(id:GeneratedBody|ExtraBody){
  return isGenerated(id) ? materials.get(Number(id.split(":")[2]))! : extraWorlds[id];
}
export function observationBody(id:BodyId): id is GeneratedBody|ExtraBody{
  return isGenerated(id)||isExtra(id);
}
export function bodyInfo(id:BodyId){
  if(!isGenerated(id))return bodies[id];
  const [system,slot]=id.split(":");
  const material=materialFor(id);
  return {
    name:system.toUpperCase()+" "+["I","II","III","IV","V","VI"][Number(slot)],
    system,sector:Number(system.slice(1,system.indexOf("-"))),
    color:material.color,atmosphere:material.atmosphere
  };
}
export function isExtra(id: BodyId): id is ExtraBody {
  return Object.hasOwn(extraWorlds, id);
}
export function minimumZoom(id: BodyId) {
  if (id === "earth_orbit") return 1.55;
  if (!observationBody(id)) return 0.25;
  const { kind } = materialFor(id);
  return (kind >= 6 && kind <= 10) || (kind >= 36 && kind <= 41) ? 2 : 1;
}
export type SurfaceBody = Exclude<BodyId, "earth_orbit">;
export const bodies: Record<
  NamedBody,
  {
    name: string;
    system: string;
    sector: number;
    color: number;
    atmosphere: boolean;
  }
> = {
  terra: {
    name: "Terra",
    system: "sol",
    sector: 0,
    color: 0x79a57a,
    atmosphere: true,
  },
  earth_orbit: {
    name: "Earth orbit",
    system: "sol",
    sector: 0,
    color: 0x79e7d5,
    atmosphere: false,
  },
  moon: {
    name: "Moon",
    system: "sol",
    sector: 0,
    color: 0xb9b5b0,
    atmosphere: false,
  },
  mars: {
    name: "Mars",
    system: "sol",
    sector: 0,
    color: 0xbd7359,
    atmosphere: true,
  },
  tide_garden: {
    name: "Tide Garden",
    system: "nymari",
    sector: 0,
    color: 0x50a59c,
    atmosphere: true,
  },
  stone_ring: {
    name: "Stone Ring",
    system: "kharuun",
    sector: 1,
    color: 0xb99969,
    atmosphere: true,
  },
  ...extraWorlds,
};
export const knownSystems = new Set(
  Object.values(bodies).map((body) => body.system),
);
export type CityReturn = {
  site: string;
  x: number;
  y: number;
  u: number;
  v: number;
  pointer?: [number, number];
};
export type StationFocus = { deck: number; x: number; z: number; zoom?: number };
export type UniversalView = {
  stationFocus?: StationFocus;
  object?: string;
  cityReturn?: CityReturn;
  body: BodyId;
  system: string;
  sector: number;
  focus: [number, number, number];
  zoom: number;
};
export type Sector = {
  id: number;
  name: string;
  position: [number, number, number];
  known: number;
};
export type StarSystem = {
  objects: string[];
  id: string;
  name: string;
  position: [number, number, number];
  bodies: BodyId[];
};
export type Atlas = {
  seed: number;
  sector: number;
  sectors: Sector[];
  systems: StarSystem[];
};
export type Surface = {
  body: SurfaceBody;
  resolution: number;
  cells: number[];
};

export function isMapScale(value: unknown): value is MapScale {
  return (
    typeof value === "string" &&
    (mapLevels as readonly string[]).includes(value)
  );
}

export function bodyView(body: BodyId, scale: MapScale): UniversalView {
  return {
    body,
    system: bodyInfo(body).system,
    sector: bodyInfo(body).sector,
    focus: body === "earth_orbit" ? [0.36, 0.60, 0.714] : [0, 0, 1],
    zoom: body === "earth_orbit" ? Math.max(2, mapLevels.indexOf(scale)) : mapLevels.indexOf(scale),
  };
}

export function validUniversalView(value: unknown): value is UniversalView {
  if (!value || typeof value !== "object") return false;
  const view = value as UniversalView;
  if (view.object !== undefined) {
    const item = objectById(view.object);
    if (
      !item ||
      item.system !== view.system ||
      item.sector !== view.sector ||
      view.zoom < 2
    )
      return false;
  }
  const station = view.stationFocus;
  if (station !== undefined && (
    !station || view.body !== "earth_orbit" || view.object !== undefined ||
    !Number.isInteger(station.deck) || station.deck < 0 || station.deck >= 3 ||
    ![station.x, station.z].every(n => Number.isFinite(n) && Math.abs(n) <= 2048) ||
    (station.zoom !== undefined && (!Number.isFinite(station.zoom) || station.zoom < 0.045 || station.zoom > 5))
  )) return false;
  const route = view.cityReturn;
  if (route !== undefined) {
    const normalized = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1;
    if (
      !route ||
      typeof route.site !== "string" ||
      route.site.length > 128 ||
      ![route.x, route.y].every(Number.isFinite) ||
      ![route.u, route.v].every(normalized) ||
      (route.pointer !== undefined &&
        (!Array.isArray(route.pointer) ||
          route.pointer.length !== 2 ||
          !route.pointer.every(normalized)))
    )
      return false;
  }
  return (
    typeof view.body==="string" &&
    (Object.hasOwn(bodies,view.body) || (isGenerated(view.body) &&
      (view.object!==undefined || (bodyInfo(view.body).system===view.system && bodyInfo(view.body).sector===view.sector)))) &&
    typeof view.system === "string" &&
    (knownSystems.has(view.system) ||
      /^(s\d{1,2}-\d{1,2})$/.test(view.system)) &&
    Number.isInteger(view.sector) &&
    view.sector >= 0 &&
    view.sector < 64 &&
    Array.isArray(view.focus) &&
    view.focus.length === 3 &&
    view.focus.every(Number.isFinite) &&
    Math.hypot(...view.focus) > 0.9 &&
    Math.hypot(...view.focus) < 1.1 &&
    Number.isFinite(view.zoom) &&
    view.zoom >= minimumZoom(view.body) &&
    view.zoom <= 6
  );
}

/** Existing campaign locations have normalized coordinates in the local region.
 * The same anchor is used by both globe and region views. */
export function geographicAnchor(
  position: [number, number],
): [number, number, number] {
  const longitude = (position[0] - 0.5) * 0.65;
  const latitude = (0.5 - position[1]) * 0.65;
  return [
    Math.sin(longitude) * Math.cos(latitude),
    Math.sin(latitude),
    Math.cos(longitude) * Math.cos(latitude),
  ];
}
