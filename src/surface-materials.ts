/** Stable appearance derived from the body, surveyed cell and native sample.
 * The numeric colors are sRGB. Mesh workers convert them to linear RGB. */
export type SurfaceScene = {
  body: string;
  site: string;
  seed: number;
  cell?: number;
  finish?: number;
};

export function climateZone(site: string, cell = 0, surveyed = false) {
  if (cell & (256 | 1024)) return 4;
  if (site === "stone-ring" || site === "iron-ridge") return 2;
  return cell & 512 ? 1 : (cell & 255) > 7 ? 2
    : site === "prism-coast" || site === "tide-garden" ? 1 : surveyed ? 3 : 0;
}

export function supportsOutdoorPlanting(body: string) {
  return body === "terra" || body === "tide_garden";
}

export function nativeGround(body: string, green: number, wet = false) {
  if (wet) return 0x347c92;
  switch (body) {
    case "moon": return green > 130 ? 0xa5a3a2 : 0x777781;
    case "mars": return green > 130 ? 0xb87951 : 0x9f5840;
    case "tide_garden": return green > 134 ? 0x486b49 : green > 105 ? 0x80935e : 0xc5a775;
    case "stone_ring": return green > 140 ? 0xa19a66 : 0xb69a73;
    case "earth_orbit": return 0x707984;
    case "terra": return green > 165 ? 0x486738 : green > 134 ? 0x778445 : green > 119 ? 0xaf9850 : green > 96 ? 0xbd784e : 0xb46346;
    default: return 0x96919a;
  }
}

export function nativeFallback(body: string) {
  return nativeGround(body, body === "terra" ? 90 : 120);
}

export function shadeColor(color: number, factor: number) {
  return [16, 8, 0].reduce((rgb, shift) => rgb | Math.round(Math.min(255, ((color >> shift) & 255) * factor)) << shift, 0);
}

export function pavingColor(body: string, tier: number) {
  if (body === "moon" || body === "earth_orbit") return tier >= 3 ? 0xb5bfca : 0x919aa7;
  if (body === "mars") return tier >= 3 ? 0xc1b6a7 : 0x9e9691;
  return tier >= 3 ? 0xc6c8c7 : tier >= 2 ? 0xb7b9b5 : 0xa9a397;
}

export function roadFinishColor(tier: number) {
  return tier >= 3 ? 0x303942 : tier >= 2 ? 0x3b424a : tier === 1 ? 0x42434a : 0x3b3845;
}

export function finishTier(stage?: string) {
  return ["metropolis", "megacity", "capital"].includes(stage ?? "") ? 3 : stage === "city" ? 2 : stage === "town" ? 1 : 0;
}

export function streetscapeDemand(city: import("./management").ManagedCity) {
  const tier = finishTier(city.strategy.stage);
  if (!tier || !city.streetscape) return 0;
  const roads = Object.values(city.streetscape.roads).filter(finish => finish < tier).length;
  const corridors = (city.streetscape.corridors ?? []).filter(finish => finish < tier).length;
  const parcels = city.streetscape.parcels.filter((finish, index) => finish < tier && city.sites[index]?.kind >= 0).length;
  return roads + corridors + parcels;
}

export function parcelRole(kind: number, role?: string, operation?: string | null) {
  if (kind < 0 || role === "terrain" || kind === 11 || kind === 18) return 7;
  if (role === "park" || kind === 9 || kind === 12) return 4;
  if (operation === "farm" || operation === "floating_farm" || operation === "biotech") return 5;
  if (role === "residential" || (!role && [0, 5, 19, 25].includes(kind))) return 0;
  if (role === "employment" || (!role && kind === 1)) return 1;
  if (role === "industry" || role === "logistics" || role === "waste" || (!role && [3, 10].includes(kind))) return 2;
  if (role === "life_support") return 5;
  if (role === "power" || role === "water" || role === "research" || role === "spaceport" || role === "utility" || (!role && [2, 4, 6, 7, 8].includes(kind))) return 6;
  return 3;
}
