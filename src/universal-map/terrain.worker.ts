import * as T from "three";
import { climateZone, nativeGround, nativeFallback, pavingColor } from "../surface-materials.ts";
import {
  basis,
  direction,
  padRadius,
  radius,
  siteWidth,
  terrainVertexStride,
  terrainTileFloats,
  type SurfaceSite,
  type Address,
  type TileData,
} from "./geography";

const palette = [
  0x164f73, 0x3eabae, 0xe3a66c, 0x769c59, 0xbb955f, 0x84716b, 0xd9e6e6,
  0x76767d, 0xaaa8a0, 0xb87951, 0xb99b70, 0xb56848, 0x9f533f,
].map((c) => new T.Color(c));
const { smoothstep, clamp, lerp } = T.MathUtils;
// Register the message handler synchronously. A static engine import waits for
// Wasm compilation and can lose the first site and tile messages on restore.
const engineReady = import("../engine").then(({ createEngine }) => createEngine()).catch(error => {
  // Propagate startup failure to TerrainStream's worker error handler.
  setTimeout(() => { throw error; });
  return undefined;
});
function prepare(site: SurfaceSite) {
  const normal = new T.Vector3().fromArray(site.normal),
    { right, up } = basis(normal);
  const report = site.report;
  return {
    ...site,
    normal,
    right,
    up,
    flooded: new Set(report?.flooded),
    scale: siteWidth / (50 * 32),
    width: siteWidth*site.size/32,
  };
}
let sites: ReturnType<typeof prepare>[] = [];
function sample(dir: T.Vector3, cell: number, core: NonNullable<Awaited<typeof engineReady>>) {
  const biome = (cell >>> 8) & 255,
    variant = (cell >>> 16) & 15;
  const color = palette[biome].clone().multiplyScalar(0.91 + variant * 0.03);
  let height = (cell >>> 20) / 10000,
    water = (cell & 255) / 100;
  let px = 0,
    py = 0,
    localMix = 0,
    legacyHalfSize = 0,
    riverDistance = 0,
    riverWeight = 0,
    dry = biome >= 11 ? 1 : 0;
  for (const site of sites) {
    const dot = dir.dot(site.normal);
    if (dot < 0.94) continue;
    const d = padRadius / dot;
    const x = dir.dot(site.right) * d,
      z = -dir.dot(site.up) * d;
    const limit = Math.pow(x ** 8 + z ** 8, 1 / 8);
    if (limit > site.width*1.42) continue;
    // The interior stays flat on classic maps. Only the surrounding relief bends.
    const t =
      1 -
      smoothstep(
        limit,
        site.width * 0.68,
        site.width*1.1 + 0.07 * Math.sin(21 * x + 12 * z),
      );
    localMix = t;
    const u = x / site.width + 0.5,
      v = z / site.width + 0.5;
    px = x / site.scale + 50;
    py = z / site.scale + 50;
    const r = site.report;
    if (r && !r.greenfield) legacyHalfSize = site.size * 25;
    let localHeight = 0,
      wet = 0,
      material = nativeFallback(site.body ?? "terra");
    const ground = (cell: number, surveyed: boolean) => {
      if (site.seed === undefined) return material;
      const natural = core.natural_sample(site.seed, Math.floor((px - 50) / 12.5), Math.floor((py - 50) / 12.5), climateZone(site.site ?? "neon-bay", cell, surveyed));
      return nativeGround(site.body ?? "terra", (natural >>> 3) & 255);
    };
    material = ground(0, false);
    if (r?.surveyed) {
      const n = r.side,
        col = clamp(Math.floor(u * n), 0, n - 1),
        row = clamp(Math.floor(v * n), 0, n - 1);
      const index = row * n + col,
        local = r.cells[index],
        built = (local >>> 18) & 255;
      const river = r.waterway;
      let bank = Infinity;
      if (river?.length) {
        const a = clamp(v, 0, 1) * (river.length - 1);
        // Interpolate signed distance, so narrow surveyed channels survive
        // even when no vertex lands inside the channel.
        riverDistance =
          px - lerp(river[Math.floor(a)][0], river[Math.ceil(a)][0], a % 1);
        bank = Math.abs(riverDistance);
        riverWeight = 1 - smoothstep(Math.abs(v - 0.5), 0.5, 0.77);
      }
      wet =
        r.flooded?.length &&
        site.flooded.has(
          Math.floor(clamp(v, 0, 0.999999) * site.size) * site.size +
            Math.floor(clamp(u, 0, 0.999999) * site.size),
        )
          ? 1
          : river?.length
            ? 0
            : local & 256
              ? 1
              : 0;
      const h = (i: number, j: number) => {
        const c = r.cells[clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1)];
        return (c >>> 18) & 255 ? 0 : (c & 255) * 0.8;
      };
      const a = u * n - 0.5,
        b = v * n - 0.5,
        i = Math.floor(a),
        j = Math.floor(b);
      // Match TerrainOverlay's linear grading in city units. The former
      // smoothstep produced a visible lip where the river crossed the site.
      let grade = clamp((bank - 25) / 24, 0, 1);
      for (let k = 0; k < r.roads.length && grade > 0; k++) {
        const [start, control, end] = r.roads[k];
        if (
          r.clearances[k] ||
          px < Math.min(start[0], end[0]) - 40 ||
          px > Math.max(start[0], end[0]) + 40 ||
          py < Math.min(start[1], end[1]) - 40 ||
          py > Math.max(start[1], end[1]) + 40
        )
          continue;
        for (let q = 0; q <= 10; q++) {
          const l = q / 10,
            m = 1 - l;
          const at = (axis: number) =>
            m * m * start[axis] + 2 * l * m * control[axis] + l * l * end[axis];
          grade = Math.min(
            grade,
            clamp((Math.hypot(px - at(0), py - at(1)) - 15) / 17, 0, 1),
          );
        }
      }
      const elevation = lerp(
        lerp(h(i, j), h(i + 1, j), a - i),
        lerp(h(i, j + 1), h(i + 1, j + 1), a - i),
        b - j,
      );
      localHeight =
        site.scale *
        (wet || bank < 25 ? 0.035 : built ? 0.05 : 0.05 + grade * elevation);
      const surveyCell = r.survey?.cells[index] ?? local & 2047;
      material = bank < 32 ? 0x7b8c6f : ground(surveyCell, true);
      const finish = r.streetscape?.parcels[index];
      const kind = (local >>> 10) & 255;
      if (built && r.side === site.size && finish !== undefined && finish >= 2 && ![9, 12].includes(kind)) material = pavingColor(site.body ?? "terra", finish);
    }
    // Preserve the external coast, keeping water outside unsurveyed buildable land.
    const apron =
      1 - smoothstep(limit, 0.439, 0.524 + 0.032 * Math.sin(x * 31 - z * 19));
    const landWeight = lerp(t, apron, smoothstep(water, 0, 0.42));
    const extent = Math.max(Math.abs(x), Math.abs(z));
    const soilMix = r?.surveyed
      ? 1 - smoothstep(extent, 0.31, 0.396 + 0.038 * Math.sin(27 * x - 13 * z))
      : 1;
    color.lerp(new T.Color(material), landWeight * soilMix);
    riverWeight *= landWeight;
    dry = lerp(dry, r?.surveyed ? 0 : 1, t * soilMix);
    water = lerp(water, wet, landWeight);
    height = lerp(height, d - radius + localHeight, landWeight);
    break;
  }
  return {
    p: dir.multiplyScalar(radius + height),
    color,
    water,
    px,
    py,
    dry,
    localMix,
    legacyHalfSize,
    riverDistance,
    riverWeight,
  };
}
self.onmessage = async (
  event: MessageEvent<{
    id: number;
    address: Address;
    data: TileData;
    sites?: SurfaceSite[];
  }>,
) => {
  const core = await engineReady;
  if (!core) return;
  const { id, address, data } = event.data;
  if (event.data.sites) {
    sites = event.data.sites.map(prepare);
    return;
  }
  const { face, depth, x, y } = address;
  const values = [],
    step = 2 / (24 << depth);
  for (let j = -1; j <= 25; j++)
    for (let i = -1; i <= 25; i++) {
      const dir = direction(
        face,
        (x * 24 + i) * step - 1,
        (y * 24 + j) * step - 1,
      );
      values.push(sample(dir, data.cells[(j + 1) * 27 + i + 1], core));
    }
  const packed = new Float32Array(terrainTileFloats);
  for (let j = 0; j <= 24; j++)
    for (let i = 0; i <= 24; i++) {
      const k = (j + 1) * 27 + i + 1,
        s = values[k];
      const dx = values[k + 1].p.clone().sub(values[k - 1].p);
      const dy = values[k + 27].p.clone().sub(values[k - 27].p);
      const normal = dx.cross(dy).normalize();
      packed.set(
        [
          s.p.x,
          s.p.y,
          s.p.z,
          normal.x,
          normal.y,
          normal.z,
          s.color.r,
          s.color.g,
          s.color.b,
          s.px,
          s.py,
          s.water,
          s.dry,
          s.localMix,
          s.riverDistance,
          s.riverWeight,
          s.legacyHalfSize,
        ],
        (j * 25 + i) * terrainVertexStride,
      );
    }
  self.postMessage({ id, packed }, { transfer: [packed.buffer] });
};
