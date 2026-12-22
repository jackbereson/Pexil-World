export type Location = {
  id: string;
  name: string;
  position: [number, number];
  specialization: string;
  city: string | null;
};
export function development(city?: RegionalCity) {
  if (!city) return "Undeveloped site";
  if (city.blocked) return "Construction blocked";
  if (city.building) return "Under construction";
  if (city.queued) return "Construction queued";
  return city.built ? "Developed" : "Founded · vacant";
}
export type RegionalCity = {
  territory?: import("./management").Territory | null;
  revision: number;
  built: number;
  building: number;
  queued: number;
  blocked: number;
  id: string;
  name: string;
  tick: number;
  seed: number;
  size: number;
  residents: number;
  treasury: number;
  committed: number;
  housing: number;
  jobs: number;
  materials: number;
  goods: number;
  raw: number;
  production: number;
  projects: number;
  complete: number;
  funds: number;
};
export type Connection = {
  id: number;
  from: string;
  to: string;
  capacity: number;
  cost: number;
  finish: number;
  complete: boolean;
};
export type Delivery = {
  id: number;
  route: number;
  from: string;
  to: string;
  cargo: string;
  quantity: number;
  payment: number;
  departure: number;
  arrival: number;
  delivered: boolean;
};
export type World =
  "earth_orbit" | "moon" | "mars" | "tide_garden" | "stone_ring";
const worldNames: Record<World, string> = {
  earth_orbit: "Earth orbit",
  moon: "Moon",
  mars: "Mars",
  tide_garden: "Tide Garden",
  stone_ring: "Stone Ring",
};
export function worldName(world?: World) {
  return world ? worldNames[world] : "Terra";
}
export type Species = "human" | "nymari" | "kharuun";
export type Colony = {
  world: World;
  species: Species;
  supply: number;
  consumed: number;
  recycled: number;
  recycler_ticks: number;
  operating: boolean;
};
export type SpaceProgram = {
  research_ticks: number;
  lab_staff: number;
  pad_staff: number;
  expenditure: number;
};
export type Mission = {
  id: number;
  city: string;
  plan: number;
  project: number;
  target: World;
  payload: number;
  status: "assembly" | "flight" | "delivered" | "cancelled";
  departure: number | null;
  arrival: number | null;
};
export type Fleet = {
  station: number;
  destination: number;
  departure: number;
  arrival: number;
  orders: number;
};
export type Intelligence = {
  state: "unknown" | "memory" | "live";
  owner: Species | null;
  eta: [number | null, number | null];
};
export type StationExterior = {
  preview: boolean;
  moduleCount: number;
  levels: {
    index: number;
    ready: boolean;
    safe: boolean;
    hulls: {
      id: number;
      kind: number;
      axis: number;
      rect: [number, number, number, number];
      ready: boolean;
    }[];
    passages: [number, number, number, number][];
  }[];
};
export type Campaign = {
  station_exterior: StationExterior;
  frontier: {
    sectors: Intelligence[];
    fleets: [Fleet, Fleet];
    held: number;
    next_expansion: number;
  };
  active: string;
  tick: number;
  locations: Location[];
  cities: RegionalCity[];
  routes: Connection[];
  deliveries: Delivery[];
  capital: number;
  material: number;
  raw: number;
  goods: number;
  escrow: number;
  funds: number;
  initial_funds: number;
  programs: Record<string, SpaceProgram>;
  missions: Mission[];
  surveyed: World[];
  unlocked_worlds: World[];
  orbital_stock: Partial<Record<World, number>>;
  orbital_support: Partial<Record<World, number>>;
  orbital_raw: Partial<Record<World, number>>;
  payloads: Record<string, "material" | "life_support" | "raw">;
  world_locations: Record<string, World>;
  colonies: Record<string, Colony>;
  licenses: World[];
  diplomatic_funds: number;
};
export type { MapScale } from "./universal-map/catalog";
