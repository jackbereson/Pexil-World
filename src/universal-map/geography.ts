import * as T from "three";
import type { Footprint } from "./settlements";

export const radius = 10,
  padRadius = radius + 0.052,
  siteWidth = 0.65;
export type Address = { face: number; depth: number; x: number; y: number };
export type SurfaceSite = {
  normal: number[];
  body?: string;
  site?: string;
  seed?: number;
  size: number;
  report?: Footprint;
};
export type TileData = { cells: number[]; seed: number };
// A tile has 24 cells per axis. Each vertex includes shoreline and river attributes.
export const terrainVertexStride = 17;
export const terrainTileFloats = 25 * 25 * terrainVertexStride;

export function basis(normal: T.Vector3) {
  const axis =
    Math.abs(normal.y) > 0.998
      ? new T.Vector3(0, 0, 1)
      : new T.Vector3(0, 1, 0);
  const right = new T.Vector3().crossVectors(axis, normal).normalize();
  return { right, up: new T.Vector3().crossVectors(normal, right).normalize() };
}

// Intersect the ray from the globe center with the surveyed tangent frame.
// Site coordinates use the editor's +50 origin and positive south axis.
export function localPoint(
  direction: T.Vector3,
  normal: T.Vector3,
  size: number,
) {
  const { right, up } = basis(normal);
  const k = (padRadius * size * 50) / (siteWidth * direction.dot(normal));
  return { x: 50 + direction.dot(right) * k, y: 50 - direction.dot(up) * k };
}
export function surfacePoint(
  normal: T.Vector3,
  size: number,
  x: number,
  y: number,
) {
  const { right, up } = basis(normal),
    k = siteWidth / (size * 50);
  return normal
    .clone()
    .multiplyScalar(padRadius)
    .addScaledVector(right, (x - 50) * k)
    .addScaledVector(up, (50 - y) * k);
}

export function direction(face: number, u: number, v: number) {
  const p =
    face === 0
      ? [1, v, -u]
      : face === 1
        ? [-1, v, u]
        : face === 2
          ? [u, 1, -v]
          : face === 3
            ? [u, -1, v]
            : face === 4
              ? [u, v, 1]
              : [-u, v, -1];
  return new T.Vector3().fromArray(p).normalize();
}
export function cube(p: T.Vector3) {
  const { x, y, z } = p,
    a = Math.abs(x),
    b = Math.abs(y),
    c = Math.abs(z);
  if (a >= b && a >= c)
    return { face: x > 0 ? 0 : 1, u: (x > 0 ? -z : z) / a, v: y / a };
  if (b >= c) return { face: y > 0 ? 2 : 3, u: x / b, v: (y > 0 ? -z : z) / b };
  return { face: z > 0 ? 4 : 5, u: (z > 0 ? x : -x) / c, v: y / c };
}
