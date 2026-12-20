import { residents } from "../src/residents.ts";
import { layoutStyles } from "../src/urban-layout.ts";

export const terrainFixtures = {
  waterfront: ["river", [-650, -500, 550, 500]],
  organic: ["river", [-650, -500, 550, 500]],
  canal_city: ["canals", [-350, -350, 500, 500]],
  archipelago: ["archipelago", [-350, -350, 500, 500]],
  hillside_terraces: ["hillside", [-400, -400, 400, 400]],
  canyon: ["canyon", [-350, -350, 500, 500]],
  crater_habitat: ["crater", [-400, -400, 500, 500]],
};
export function fixture(style, worldSeed = 1842, size = 32) {
  const [kind, [x, z, X, Z]] = terrainFixtures[style] ?? [
    null,
    [-400, -400, 400, 400],
  ];
  const census = {
      size,
      count: 0,
      seed: worldSeed,
      kinds: new Int8Array(size * size).fill(-1),
    },
    run = residents(census);
  const area = {
    id: style,
    name: style,
    polygon: [
      [x, z],
      [X, z],
      [X, Z],
      [x, Z],
    ],
  };
  run.command({
    command: "initialize",
    id: style,
    founded: false,
    locks: Array(size * size).fill(false),
    levels: Array(size * size).fill(1),
  });
  if (kind) run.command({ command: "survey_terrain", seed: worldSeed, kind });
  run.command({ command: "found", name: style, budget: 2_000_000, area });
  const directive = {
    area,
    family: "residential",
    target: 24,
    starter_jobs: 0,
    levels: 2,
    budget: 1_500_000,
    priority: 3,
    reserve_service: false,
    zone: [],
    roads: [],
    road_mode: 0,
  };
  return { run, census, area, directive };
}
export function settingsFor(style, seed = 1842, variants = 1) {
  return { style, seed, block_size: 2, rotation: 0, variants };
}
export const styles = layoutStyles.map(([name]) => name);
