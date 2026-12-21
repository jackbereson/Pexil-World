import * as T from "three";
import { coords, pitch } from "./world";
import type { Project, Site } from "./management";
import type { UrbanState } from "./urban-layout";
import { createEngine } from "./engine.ts";
import { climateZone, nativeGround, pavingColor, roadFinishColor, type SurfaceScene } from "./surface-materials.ts";

export type Cell = {
  elevation: number;
  water: boolean;
  protected: boolean;
  floodplain: boolean;
};
export type RoadProfile = {
  points: [number, number][];
  bridge: boolean;
  clearance: number;
  floodplain: boolean;
  allowed: boolean;
};
export type Corridor = {
  endpoints: [number, number];
  profile: RoadProfile;
  reserved: number[];
};
export type Terrain = {
  seed: number;
  cells: Cell[];
  roads: RoadProfile[];
  waterway: [number, number][];
  corridors: Corridor[];
  flooded: number[];
  closed: number[];
  event: number;
  water_level: number;
};

/** Shared survey data drives the river, relief, protected plots and real road profiles. */
export class TerrainOverlay {
  private readonly core = createEngine();
  private mesh = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  private contours = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({
      color: 0xf0c6a0,
      transparent: true,
      opacity: 0.52,
    }),
  );
  private previous = "";
  heights?: number[][];
  constructor(
    scene: T.Scene,
    private size: number,
  ) {
    scene.add(this.mesh, this.contours);
  }
  set(
    terrain: Terrain | null | undefined,
    sites: Site[] = [],
    commissioned: number[] = [],
    projects: Project[] = [],
    modes: number[] = [],
    urban?: UrbanState,
    surface: SurfaceScene = { body: "terra", site: "neon-bay", seed: terrain?.seed ?? 0 },
    finishes: Record<number, number> = {},
    corridorFinishes: number[] = [],
  ) {
    this.mesh.visible = this.contours.visible = !!terrain;
    if (!terrain) return;
    const pending = projects.filter(
      (p) => !["complete", "cancelled"].includes(p.status),
    );
    const key = JSON.stringify([
      terrain.seed,
      surface,
      finishes,
      corridorFinishes,
      terrain.cells.map((c) => c.elevation),
      terrain.flooded,
      terrain.closed,
      terrain.corridors,
      commissioned,
      sites.map((s) => s.kind),
      pending.map((p) => [p.id, p.status, p.roads, p.site, p.corridor]),
      modes,
      urban?.revision,
      urban?.survey,
      urban?.districts.map((d) => [d.style, d.seed, d.rotation, d.block_size]),
    ]);
    if (key === this.previous) return;
    this.previous = key;
    const positions: number[] = [],
      colors: number[] = [];
    type Vertex = [number, number, number];
    const face = (a: Vertex, b: Vertex, c: Vertex, color: T.Color) => {
      positions.push(...a, ...b, ...c);
      for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
    };
    const quad = (
      a: Vertex,
      b: Vertex,
      c: Vertex,
      d: Vertex,
      color: T.Color,
    ) => {
      face(a, b, c, color);
      face(a, c, d, color);
    };
    const flooded = new Set(terrain.flooded),
      closed = new Set(terrain.closed),
      built = new Set(commissioned);
    const draftRoads = new Set(pending.flatMap((p) => p.roads));
    const activeRoutes = pending.filter(
      (p) =>
        p.status === "building" &&
        ["access", "transport", "corridor"].includes(p.work),
    );
    const activeRoads = new Set(activeRoutes.flatMap((p) => p.roads));
    const low = (1 - this.size / 2) * pitch,
      span = this.size * pitch;
    const at = (x: number, z: number) =>
      terrain.cells[
        T.MathUtils.clamp(Math.floor((z - low) / pitch), 0, this.size - 1) *
          this.size +
          T.MathUtils.clamp(Math.floor((x - low) / pitch), 0, this.size - 1)
      ];
    const riverAt = (z: number) => {
      if (!terrain.waterway.length) return Infinity;
      const i = T.MathUtils.clamp(
        ((z - low) / span) * (terrain.waterway.length - 1),
        0,
        terrain.waterway.length - 1,
      );
      return T.MathUtils.lerp(
        terrain.waterway[Math.floor(i)][0],
        terrain.waterway[Math.ceil(i)][0],
        i % 1,
      );
    };
    const parcelHeight = (col: number, row: number) => {
      const id =
        T.MathUtils.clamp(row, 0, this.size - 1) * this.size +
        T.MathUtils.clamp(col, 0, this.size - 1);
      return sites[id]?.kind >= 0 ? 0 : terrain.cells[id].elevation * 0.8;
    };
    const roadBeds = [...new Set([...built, ...activeRoads])]
      .map((id) => terrain.roads[id])
      .concat(
        terrain.corridors.map((c) => c.profile),
        activeRoutes.flatMap((p) => (p.corridor ? [p.corridor.profile] : [])),
        (urban?.streets ?? [])
          .filter((r) => r.commissioned && !r.clearance)
          .map((r) => ({
            points: r.points,
            bridge: false,
            clearance: 0,
            floodplain: false,
            allowed: true,
          })),
      );
    const spatial = new Map<number, RoadProfile[]>();
    for (const profile of roadBeds) {
      const [a, , b] = profile.points;
      for (
        let row = Math.max(
          0,
          Math.floor((Math.min(a[1], b[1]) - low - 30) / pitch),
        );
        row <=
        Math.min(
          this.size - 1,
          Math.floor((Math.max(a[1], b[1]) - low + 30) / pitch),
        );
        row++
      ) {
        for (
          let col = Math.max(
            0,
            Math.floor((Math.min(a[0], b[0]) - low - 30) / pitch),
          );
          col <=
          Math.min(
            this.size - 1,
            Math.floor((Math.max(a[0], b[0]) - low + 30) / pitch),
          );
          col++
        ) {
          const key = row * this.size + col;
          const list = spatial.get(key) ?? [];
          list.push(profile);
          spatial.set(key, list);
        }
      }
    }
    const heightAt = (x: number, z: number) => {
      const d = Math.abs(x - riverAt(z));
      if (d < 25) return 0.035;
      if (!terrain.waterway.length && at(x, z).water) return 0.035;
      const u = (x - low) / pitch - 0.5,
        v = (z - low) / pitch - 0.5,
        c = Math.floor(u),
        r = Math.floor(v);
      const h = T.MathUtils.lerp(
        T.MathUtils.lerp(parcelHeight(c, r), parcelHeight(c + 1, r), u - c),
        T.MathUtils.lerp(
          parcelHeight(c, r + 1),
          parcelHeight(c + 1, r + 1),
          u - c,
        ),
        v - r,
      );
      const col = T.MathUtils.clamp(
          Math.floor((x - low) / pitch),
          0,
          this.size - 1,
        ),
        row = T.MathUtils.clamp(
          Math.floor((z - low) / pitch),
          0,
          this.size - 1,
        );
      if (sites[row * this.size + col]?.kind >= 0) return 0.05;
      let blend = T.MathUtils.clamp((d - 25) / 24, 0, 1);
      for (const profile of spatial.get(row * this.size + col) ?? []) {
        const [a, c, b] = profile.points;
        for (let i = 0; i <= 10; i++) {
          const t = i / 10,
            w = 1 - t,
            px = w * w * a[0] + 2 * t * w * c[0] + t * t * b[0],
            pz = w * w * a[1] + 2 * t * w * c[1] + t * t * b[1];
          blend = Math.min(
            blend,
            T.MathUtils.clamp((Math.hypot(x - px, z - pz) - 15) / 17, 0, 1),
          );
        }
      }
      return 0.05 + h * blend;
    };
    const grid = this.size <= 32 ? this.size * 4 : this.size * 2,
      step = span / grid;
    const heights = Array.from({ length: grid + 1 }, (_, r) =>
      Array.from({ length: grid + 1 }, (_, c) =>
        heightAt(low + c * step, low + r * step),
      ),
    );
    this.heights = heights;
    const contourPositions: number[] = [];
    for (let r = 0; r < grid; r++)
      for (let c = 0; c < grid; c++) {
        const x = low + c * step,
          z = low + r * step;
        const vertices: Vertex[] = [
          [x, heights[r][c], z],
          [x + step, heights[r][c + 1], z],
          [x + step, heights[r + 1][c + 1], z + step],
          [x, heights[r + 1][c], z + step],
        ];
        const average = vertices.reduce((sum, p) => sum + p[1], 0) / 4;
        const cell = at(x + step / 2, z + step / 2),
          d = Math.abs(x + step / 2 - riverAt(z + step / 2));
        const sample = this.core.natural_sample(surface.seed, Math.floor((x - 50) / 12.5), Math.floor((z - 50) / 12.5), climateZone(surface.site, cell.elevation | (+cell.water << 8) | (+cell.floodplain << 9), true));
        const color = new T.Color(
          !terrain.waterway.length && cell.water
            ? 0x235d75
            : d < 32
              ? 0x7b8c6f
              : nativeGround(surface.body, (sample >>> 3) & 255),
        );
        color.multiplyScalar(0.83 + average * 0.026);
        quad(vertices[0], vertices[1], vertices[2], vertices[3], color);
        for (let level = 2; level <= 10; level += 2) {
          const crossings: Vertex[] = [];
          for (let k = 0; k < 4; k++) {
            const a = vertices[k],
              b = vertices[(k + 1) % 4];
            if (a[1] < level === b[1] < level) continue;
            const t = (level - a[1]) / (b[1] - a[1]);
            crossings.push([
              T.MathUtils.lerp(a[0], b[0], t),
              level + 0.06,
              T.MathUtils.lerp(a[2], b[2], t),
            ]);
          }
          for (let k = 1; k < crossings.length; k += 2)
            contourPositions.push(...crossings[k - 1], ...crossings[k]);
        }
      }
    for (const id of flooded) {
      const [a, b] = coords(id, this.size),
        x = a * pitch,
        z = b * pitch;
      quad(
        [x + 1, 8.2, z + 1],
        [x + 49, 8.2, z + 1],
        [x + 49, 8.2, z + 49],
        [x + 1, 8.2, z + 49],
        new T.Color(0x357c8d),
      );
    }
    const contourGeometry = new T.BufferGeometry();
    contourGeometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(contourPositions, 3),
    );
    this.contours.geometry.dispose();
    this.contours.geometry = contourGeometry;
    // The river follows the authoritative survey polyline continuously.
    const water = new T.Color(0x235d75),
      bank = new T.Color(0x6c816b);
    for (let i = 1; i < terrain.waterway.length; i++) {
      const [x, z] = terrain.waterway[i - 1],
        [u, v] = terrain.waterway[i];
      quad(
        [x - 28, 0.13, z],
        [x + 28, 0.13, z],
        [u + 28, 0.13, v],
        [u - 28, 0.13, v],
        bank,
      );
      quad(
        [x - 24, 0.17, z],
        [x + 24, 0.17, z],
        [u + 24, 0.17, v],
        [u - 24, 0.17, v],
        water,
      );
    }
    const gridCount = terrain.roads.length;
    const routes = terrain.roads.concat(
      terrain.corridors.map((c) => c.profile),
      pending.flatMap((p) => (p.corridor && p.work !== "streetscape" ? [p.corridor.profile] : [])),
    );
    for (let id = 0; id < routes.length; id++) {
      const profile = routes[id];
      if (!profile.allowed) continue;
      const isBuilt =
          built.has(id) ||
          (id >= gridCount && id < gridCount + terrain.corridors.length),
        isDraft =
          draftRoads.has(id) || id >= gridCount + terrain.corridors.length;
      const finish = id < gridCount ? finishes[id] ?? 0 : corridorFinishes[id - gridCount] ?? 0;
      // Surveyed bridges stay recognizable at city zoom before authorization.
      if (!profile.bridge && !isBuilt && !isDraft) continue;
      const color = new T.Color(
        closed.has(id) || modes[id] === 3
          ? 0xa44135
          : isBuilt
            ? roadFinishColor(finish)
            : isDraft
              ? 0x61dfd0
              : 0xc4a066,
      );
      const [a, c, b] = profile.points;
      const sample = (t: number, offset: number): Vertex => {
        const v = 1 - t,
          dx = 2 * (v * (c[0] - a[0]) + t * (b[0] - c[0])),
          dz = 2 * (v * (c[1] - a[1]) + t * (b[1] - c[1])),
          len = Math.hypot(dx, dz);
        const h = profile.clearance * Math.min(1, t * 4, (1 - t) * 4) + 0.5;
        return [
          v * v * a[0] + 2 * t * v * c[0] + t * t * b[0] - (dz / len) * offset,
          h,
          v * v * a[1] + 2 * t * v * c[1] + t * t * b[1] + (dx / len) * offset,
        ];
      };
      const width = isBuilt ? 8 : isDraft ? 1.15 : 1.1;
      if (isBuilt && profile.bridge) {
        // Physical bridge piers remain beneath the finished elevated deck.
        const pierColor = new T.Color(0xb5a898);
        for (const t of [0.26, 0.5, 0.74]) {
          const corners = [
            sample(t - 0.022, -2.8),
            sample(t + 0.022, -2.8),
            sample(t + 0.022, 2.8),
            sample(t - 0.022, 2.8),
          ];
          const bases = corners.map(([x, , z]): Vertex => [x, 0.2, z]);
          for (let side = 0; side < 4; side++) {
            const next = (side + 1) % 4;
            quad(
              bases[side],
              bases[next],
              corners[next],
              corners[side],
              pierColor.clone().multiplyScalar(side % 2 ? 0.8 : 0.94),
            );
          }
          quad(corners[0], corners[1], corners[2], corners[3], pierColor);
        }
      }
      for (let i = 0; i < 16; i++) {
        const u = i / 16,
          v = (i + 1) / 16;
        quad(
          sample(u, -width),
          sample(v, -width),
          sample(v, width),
          sample(u, width),
          color,
        );
        if (isBuilt && finish && (profile.bridge || i > 0 && i < 15)) {
          const walk = finish >= 2 ? 3 : 2;
          const sidewalk = new T.Color(pavingColor(surface.body, finish));
          for (const side of [-1, 1]) {
            const at = (t: number, offset: number): Vertex => {
              const point = sample(t, side * offset);
              point[1] += 0.24;
              return point;
            };
            quad(at(u, width - walk), at(v, width - walk), at(v, width - 0.3), at(u, width - 0.3), sidewalk);
          }
        }
        if (isBuilt && profile.bridge && u >= 0.125 && v <= 0.875) {
          for (const side of [-7.85, 7.85]) {
            const a = sample(u, side),
              b = sample(v, side);
            const highA: Vertex = [a[0], a[1] + 1.25, a[2]];
            const highB: Vertex = [b[0], b[1] + 1.25, b[2]];
            quad(a, b, highB, highA, new T.Color(0x85848d));
            const edge = sample(u, side * 0.94),
              edgeEnd = sample(v, side * 0.94);
            edge[1] += 1.25;
            edgeEnd[1] += 1.25;
            quad(highA, highB, edgeEnd, edge, new T.Color(0xc7b8a5));
          }
        }
        if (isBuilt && i % 2 === 0) {
          const raised = (t: number, side: number): Vertex => {
            const p = sample(t, side);
            p[1] += 0.1;
            return p;
          };
          quad(
            raised(u, -0.35),
            raised(v, -0.35),
            raised(v, 0.35),
            raised(u, 0.35),
            new T.Color(0xe8c18c),
          );
        }
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(positions, 3),
    );
    geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    this.mesh.geometry.dispose();
    this.mesh.geometry = geometry;
  }
}
