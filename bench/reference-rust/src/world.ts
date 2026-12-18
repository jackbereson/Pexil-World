import { createEngine } from "./engine.ts";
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
