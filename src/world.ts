import { createEngine } from "./engine.ts";
export { mapSizes as sizes } from "./map-sizes.ts";
import { architectures, eras, architectureLevels, architectureFootprint, type Era } from "./architectures.ts";
export const types = [
  "Habitat",
  "Market",
  "Biosphere",
  "Refinery",
  "Observatory",
  "Terraces",
  "Solar farm",
  "Relay tower",
  "Launch pad",
  "Oasis",
  "Freight depot",
  "Canal & bridge",
  "Civic plaza",
  "Skyspire",
  "Zenith Needle",
  "Cloud Gardens",
  "Titan Gate",
  "Prism Tower",
  "River branch",
  "Cascade Arcology",
  "Halo Exchange",
  "Vector Twins",
  "Lotus Crown",
  "Helix Labs",
  "Solar Sail",
  "Capsule Heights",
  "Bastion  •  2×2",
  "Arc Bridge  •  2×1",
  "Skyport  •  1×2",
  "Pulse Arena  •  2×2",
  ...architectures.slice(30).map((design) => design.name),
];
export type DeckPiece = [kind: number, x: number, y: number, span: number, transpose: boolean];
export type Lot = {
  deck?: DeckPiece[];
  kind: number;
  levels: number;
  variant: number;
  locked: boolean;
  originalSeed?: number;
  urbanYaw?: number;
  design?: number;
  visualBuilding?: string;
  campusPart?: number;
  campusAnchor?: number;
  visualCondition?: number;
  visualDestruction?: number;
  visualVacant?: boolean;
  finish?: number;
};
export const pitch = 50;

export type Settings = { seed: number; density: number; limit: number };
export const cameraBounds = (size: number) => ({
  min: 100 - (size * pitch) / 2,
  max: (size * pitch) / 2 - 20,
});
export const coords = (i: number, size: number) => [
  (i % size) - size / 2 + 1,
  Math.floor(i / size) - size / 2 + 1,
];

// Keep the foreground low along the approaches to the interchange. Taller
// silhouettes frame the river and the main plaza from behind and on the sides.
const skyline = new Map<string, number>([
  ["-5,-4", 22],
  ["-4,-4", 20],
  ["-3,-5", 24],
  ["-2,-5", 19],
  ["0,-5", 20],
  ["1,-5", 23],
  ["3,-5", 19],
  ["4,-5", 21],
  ["5,-4", 25],
  ["6,-4", 13],
  ["-5,-3", 19],
  ["-3,-3", 23],
  ["-5,-1", 21],
  ["-4,-1", 19],
  ["-2,-1", 20],
  ["0,-1", 13],
  ["4,-1", 19],
  ["5,-1", 21],
  ["-5,1", 24],
  ["-3,1", 21],
  ["-4,2", 13],
  ["5,1", 22],
  ["6,2", 13],
  ["-5,3", 25],
]);
// Repeat business districts beyond downtown, with different cores per seed.
function outerTower(x: number, z: number, settings: Settings) {
  const block =
    (Math.floor((x + 4) / 8) + 64) * 128 + Math.floor((z + 4) / 8) + 64;
  const hash = seedFor(block, settings.seed);
  const dx = x - Math.floor((x + 4) / 8) * 8 - (((hash >>> 8) % 3) - 1);
  const dz = z - Math.floor((z + 4) / 8) * 8 - (((hash >>> 16) % 3) - 1);
  const d = dx * dx + dz * dz;
  if (d > 5) return;
  const roll = seedFor(block * 64 + (dx + 3) * 8 + dz + 3, hash);
  if ((roll >>> 16) % 100 >= settings.density - 9 * d) return;
  return [13, 17, 19, 20, 21, 22, 23, 24, 25][roll % 9];
}

// Odd-to-even pairs share a block interior. Its outer streets stay intact.
export const firstComplex = 26;
export function footprint(id: number, size: number, kind: number) {
  if (kind < firstComplex || kind >= 30) return [id];
  const [x, z] = coords(id, size);
  const wide = kind !== 28,
    deep = kind !== 27;
  const start =
    id - (wide && x % 2 === 0 ? 1 : 0) - (deep && z % 2 === 0 ? size : 0);
  const row = wide ? [start, start + 1] : [start];
  return deep ? [...row, ...row.map((i) => i + size)] : row;
}
export function intactCampusGroups(lots: Lot[], size: number) {
  return lots.every((lot) => {
    if (lot.campusAnchor === undefined || lot.design === undefined) return true;
    const group = architectureFootprint(lot.campusAnchor,size,architectures[lot.design]);
    return group.every((id, part) => {
      const other = lots[id];
      return other?.design === lot.design && other.campusAnchor === lot.campusAnchor &&
        other.campusPart === part && other.locked === lot.locked;
    });
  });
}
export function intact(lots: Lot[], size: number) {
  return lots.every(
    (l, i) =>
      l.kind < firstComplex ||
      footprint(i, size, l.kind).every(
        (j) => lots[j]?.kind === l.kind && lots[j].locked === l.locked,
      ),
  );
}
export function placeDistricts(lots: Lot[], size: number, settings: Settings) {
  function place(x: number, z: number, kind: number) {
    const id = (z + size / 2 - 1) * size + x + size / 2 - 1;
    const ids = footprint(id, size, kind);
    if (ids.some((i) => lots[i].locked || [11, 12, 18].includes(lots[i].kind)))
      return;
    for (const i of ids) lots[i].kind = kind;
  }
  place(-5, -1, 26);
  place(5, -1, 27);
  place(1, 5, 28);
  place(3, 5, 29);
  // One candidate per outlying district, away from both trunk lines.
  for (let z = 1 - size / 2; z < size / 2; z += 2)
    for (let x = 1 - size / 2; x < size / 2; x += 2) {
      if (
        Math.max(Math.abs(x), Math.abs(z)) <= 6 ||
        Math.abs(z) <= 5 ||
        Math.abs(x) <= 3
      )
        continue;
      const key = seedFor((x + 64) * 131 + z + 64, settings.seed);
      if ((key >>> 12) % 1600 < settings.density)
        place(x, z, firstComplex + ((key >>> 28) % 4));
    }
}

// Apply only during generation. Loading a v1 city keeps every edited lot.
export function districtLot(id: number, size: number, settings: Settings) {
  const lot = make(id, size, settings);
  const [x, z] = coords(id, size);
  if (z === -2) lot.kind = 11;
  else if ((z === -4 && Math.abs(x) <= 2) || (z === -3 && Math.abs(x) === 2))
    lot.kind = 18;
  else if (z === 1 && (x === 1 || x === 2)) lot.kind = 12;
  else if (x === -1 && z === 0) lot.kind = 14;
  else if (x === 1 && z === -1) lot.kind = 15;
  else if (x === -2 && z === 2) lot.kind = 16;
  else if (x === 4 && z === 1) lot.kind = 17;
  else if (
    (x === 0 && z === -3) ||
    (x === -3 && z === 0) ||
    (x === 3 && z === -1)
  )
    lot.kind = 13;
  else if (x >= -2 && x <= 0 && (z === 4 || z === 5))
    lot.kind = (x + z) % 2 === 0 ? 9 : 6;
  else {
    const downtown = x >= -5 && x <= 6 && z >= -5 && z <= 6;
    const tower = downtown
      ? skyline.get(x + "," + z)
      : outerTower(x, z, settings);
    if (
      tower !== undefined &&
      (!downtown ||
        settings.density >= 80 ||
        (seedFor(id, settings.seed) >>> 16) % 80 < settings.density)
    )
      lot.kind = tower;
  }
  return lot;
}
const core = createEngine();
export const seedFor = (id: number, seed: number) =>
  core.seed_for(id, seed) >>> 0;
export function make(id: number, size: number, state: Settings): Lot {
  const packed = core.make_lot(
    id,
    size,
    state.seed,
    state.density,
    state.limit,
  );
  return {
    kind: (packed & 255) - 1,
    levels: packed >>> 8,
    variant: 0,
    locked: false,
  };
}


// Generate neighborhoods with a visible age and density gradient. The older
// blocks survive beside new construction in the later preset views.
export function eraLot(id: number, size: number, settings: Settings, era: Era): Lot {
  const lot = make(id,size,{ ...settings,limit:1 });
  const hash = seedFor(id, settings.seed);
  const row = Math.floor(id/size), col=id%size;
  const tier = eras.indexOf(era);
  const distance = Math.abs(col-size/2)+Math.abs(row-size/2);
  if (hash%100 >= settings.density || (col < 1 && row < 1)) return {...lot,kind:-1,levels:1};
  if (tier===3 && distance<size*0.24 && hash%37===0) {
    const design=architectures[[30,14,19,20][(hash>>>8)%4]];
    return {...lot,kind:design.base,design:design.id,levels:7};
  }
  if (hash%19===0) return {...lot,kind:9,design:134,levels:1};
  if (hash%23===0) {
    const choices = architectures.filter(a=>a.era===era&&["school","clinic","fire","police"].includes(a.role)&&!a.parcels);
    const design=choices[(hash>>>8)%choices.length] ?? architectures[147];
    return {...lot,kind:design.base,design:design.id,levels:1};
  }
  const role = row < size/4 ? "industry" : (col > size*0.55 && row < size*0.65 ? "employment" : "residential");
  const older = tier>0 && (distance>size*0.47 || (hash>>>12)%100 < 23);
  const effective = Math.min(older?tier-1:tier, settings.limit <= 2 ? 0 : settings.limit <= 4 ? 1 : settings.limit <= 6 ? 2 : 3);
  const choices = architectures.filter(a=>a.era===eras[effective]&&a.role===role&&!a.parcels);
  const fallback = architectures.filter(a=>a.era===eras[effective]&&a.role===role);
  const candidates = choices.length ? choices : fallback;
  const design = candidates[(hash>>>8)%candidates.length];
  return design ? {...lot,kind:design.base,design:design.id,levels:architectureLevels(design)} : {...lot,kind:-1,levels:1};
}
