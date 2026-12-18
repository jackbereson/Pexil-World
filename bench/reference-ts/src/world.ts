export function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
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
];
export type Lot = {
  kind: number;
  levels: number;
  variant: number;
  locked: boolean;
  originalSeed?: number;
};
export const pitch = 50;

export const sizes = [12, 24, 32, 64, 128] as const;
export type Settings = { seed: number; density: number; limit: number };
export const cameraBounds = (size: number) => ({
  min: 100 - (size * pitch) / 2,
  max: (size * pitch) / 2 - 20,
});
export const coords = (i: number, size: number) => [
  (i % size) - size / 2 + 1,
  Math.floor(i / size) - size / 2 + 1,
];
export const seedFor = (i: number, seed: number) =>
  ((seed ^ Math.imul(i + 1, 0x9e3779b9)) * 131) >>> 0;
export function make(i: number, size: number, state: Settings): Lot {
  const [x, y] = coords(i, size),
    r = random(seedFor(i, state.seed));
  const dist = Math.hypot(x - 0.5, y - 0.5);
  let kind =
    r() * 100 > state.density - (dist > 4 ? 34 : 0)
      ? -1
      : [0, 0, 0, 1, 1, 2, 2, 3, 4, 5, 5, 6, 7][~~(r() * 13)];
  if (dist < 1) kind = [7, 2, 1, 9][x + 2 * y];
  if (x === -1 && y === 2) kind = 8;
  if (dist > 1 && kind === 2 && r() < 0.48) kind = 10;
  if (dist > 1 && kind === 5 && r() < 0.3) kind = 9;
  if (dist > 1 && kind === 7) kind = 3;
  if (dist > 1 && kind === 4 && r() < 0.65) kind = 0;
  return { kind, levels: 1 + ~~(r() * state.limit), variant: 0, locked: false };
}
