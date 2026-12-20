import { Color } from "three";
import type { Lot } from "./src/world";
import { createEngine } from "./src/engine.ts";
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
) {
  const n = core.plot(
    lot.kind,
    lot.levels,
    lot.variant,
    seed,
    sx,
    sy,
    step,
    omitStreets,
  );
  const buffer = core.memory.buffer;
  const indices = new Uint32Array(buffer, core.indices_ptr(), n / 2);
  return {
    positions: new Uint8Array(buffer, core.positions_ptr(), n).slice(),
    normals: new Int8Array(buffer, core.normals_ptr(), n).slice(),
    colors: new Float32Array(buffer, core.colors_ptr(), n).slice(),
    indices: n / 3 >= 65535 ? indices.slice() : new Uint16Array(indices),
  };
}
