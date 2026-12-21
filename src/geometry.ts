import type { Lot } from "./world";
export type Job = {
  id: number;
  lot: Lot;
  seed: number;
  a: number;
  b: number;
  step: 1 | 2;
  omitStreets?: boolean;
  surface?: import("./surface-materials").SurfaceScene;
};
export type GeometryData = {
  positions: Uint8Array | Float32Array;
  normals: Int8Array | Float32Array;
  colors: Float32Array;
  indices: Uint16Array | Uint32Array;
  fractures?: Float32Array;
};

export type GeometrySeed = { job: Job; data: GeometryData };

// Include every input that changes a plot mesh. Lock state and building IDs
// are simulation metadata and do not affect geometry.
export function geometryJobKey(job: Job) {
  const { lot, surface } = job;
  return JSON.stringify([
    job.id, job.a, job.b, job.seed, job.step, !!job.omitStreets,
    lot.kind, lot.levels, lot.variant, lot.design, lot.campusPart,
    lot.deck, lot.urbanYaw, lot.visualCondition, lot.visualVacant,
    lot.visualDestruction, lot.finish,
    surface?.body, surface?.site, surface?.seed, surface?.cell, surface?.finish,
  ]);
}
