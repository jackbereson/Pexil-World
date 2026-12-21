import { Color } from "three";
import type { Lot } from "./src/world";
import { createEngine } from "./src/engine.ts";
import { architectures, architectureRequirements } from "./src/architectures.ts";
import { climateZone, nativeGround, pavingColor, shadeColor, supportsOutdoorPlanting, parcelRole, type SurfaceScene } from "./src/surface-materials.ts";
const palette = [
  "",
  "da885d",
  "cc7451",
  "e59b69",
  "a75240",
  "813e37",
  "575260",
  "494757",
  "ffcd80",
  "ba8972",
  "27283e",
  "494559",
  "95808a",
  "f0d3ab",
  "dba584",
  "e44930",
  "fc922c",
  "184058",
  "198e9a",
  "6adcca",
  "368264",
  "99ca57",
  "ffe389",
  "ff4427",
  "34427a",
  "587eb3",
  "fff1cf",
  "773e38",
];
palette.splice(1, 5, "b26a4c", "a45c44", "c27b54", "8b483a", "663537");
palette.push(
  "be4872",
  "ff82a0",
  "ffc393",
  "7c939f",
  "c49057",
  "ae5f44",
  "90a6af",
  "719397",
  "d7b678",
);
const core = createEngine();
const colors = palette.flatMap((hex) =>
  hex ? new Color("#" + hex).toArray() : [1, 1, 1],
);
if (colors.length !== 37 * 3)
  throw Error("Palette does not match Rust materials");
new Float64Array(core.memory.buffer, core.palette_ptr(), colors.length).set(
  colors,
);

export function plot(
  lot: Lot,
  seed: number,
  sx: number,
  sy: number,
  step: 1 | 2 = 1,
  omitStreets = false,
  surface?: SurfaceScene,
) {
  if (lot.deck) {
    core.deck_begin(step);
    for (const piece of lot.deck) core.deck_piece(...piece);
    return readPlot(core.deck_finish(), lot, false);
  }
  const kind = lot.design === undefined
      ? lot.kind
      : (architectures[lot.design]?.components?.[lot.campusPart ?? 0] ?? architectures[lot.design]?.render ?? lot.kind);
  const design = lot.design === undefined
    ? (lot.kind >= 137 ? architectures.find((entry) => entry.render === lot.kind) : undefined)
    : architectures[lot.design];
  const scene = surface ?? { body: "terra", site: "neon-bay", seed };
  const cell = scene.cell ?? 0;
  const sample = core.natural_sample(scene.seed, (sx - 1) * 4 + 2, (sy - 1) * 4 + 2, climateZone(scene.site, cell, scene.cell !== undefined));
  const native = nativeGround(scene.body, (sample >>> 3) & 255);
  const tier = lot.finish ?? scene.finish ?? (lot.levels >= 7 ? 3 : lot.levels >= 5 ? 2 : lot.levels >= 3 ? 1 : 0);
  const paving = pavingColor(scene.body, tier);
  const materialColors = [native, shadeColor(native, 0.85), shadeColor(native, 1.12), shadeColor(native, 0.77), paving, shadeColor(paving, 0.86)].flatMap(hex => new Color(hex).toArray());
  new Float64Array(core.memory.buffer, core.palette_ptr() + 37 * 3 * 8, materialColors.length).set(materialColors);
  const n = core.plot_streetscape(
    kind,
    lot.levels,
    lot.variant,
    seed,
    sx,
    sy,
    step,
    omitStreets,
    parcelRole(lot.kind, design?.role, design ? architectureRequirements[design.id]?.operation : undefined),
    tier,
    supportsOutdoorPlanting(scene.body),
    lot.visualDestruction ?? 0,
  );
  const warmLighting = design
    ? Boolean(design.era && design.style !== "Future") || design.id === 134 || design.id === 135
    : [0, 1, 3, 5].includes(lot.kind) && lot.levels < 7;
  return readPlot(n, lot, warmLighting);
}

function readPlot(n: number, lot: Lot, warmLighting: boolean) {
  const buffer = core.memory.buffer;
  const indices = new Uint32Array(buffer, core.indices_ptr(), n / 2);
  const positions = new Uint8Array(buffer, core.positions_ptr(), n).slice();
  const colors = new Float32Array(buffer, core.colors_ptr(), n).slice();
  if (lot.visualCondition !== undefined || lot.visualVacant || warmLighting) {
    const wear = Math.max((100 - (lot.visualCondition ?? 100)) / 100, lot.visualVacant ? 0.9 : 0);
    for (let i = 0; i < colors.length; i += 3) {
      if (wear && positions[i + 1] > 3) {
        // Rust encodes emissive window/beacon markers in the red channel.
        // Preserve the real palette before applying wear.
        const lamp = colors[i] > 3.5 ? 4 : colors[i] > 1.9 ? 2 : 0;
        colors[i] -= lamp;
        const grey = colors[i] * 0.2126 + colors[i + 1] * 0.7152 + colors[i + 2] * 0.0722;
        for (let channel = 0; channel < 3; channel++)
          colors[i + channel] = (colors[i + channel] * (1 - wear * 0.7) + grey * wear * 0.7) * (1 - wear * 0.45);
        if (wear < 0.8) colors[i] += lamp;
      }
      // A whole plot has one lighting style. Encoding it beside the existing
      // lamp marker avoids a new per-vertex buffer or material/draw call.
      if (warmLighting) colors[i] += 8;
    }
  }
  const fractureLength = core.fractures_len();
  return {
    positions,
    normals: new Int8Array(buffer, core.normals_ptr(), n).slice(),
    colors,
    indices: n / 3 >= 65535 ? indices.slice() : new Uint16Array(indices),
    ...(fractureLength ? { fractures: new Float32Array(buffer, core.fractures_ptr(), fractureLength).slice() } : {}),
  };
}
