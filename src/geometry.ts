import type { Lot } from "./world";
export type Job = {
  id: number;
  lot: Lot;
  seed: number;
  a: number;
  b: number;
  step: 1 | 2;
  omitStreets?: boolean;
};
export type GeometryData = {
  positions: Uint8Array | Float32Array;
  normals: Int8Array | Float32Array;
  colors: Float32Array;
  indices: Uint16Array | Uint32Array;
};
