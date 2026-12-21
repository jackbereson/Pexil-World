import * as T from "three";
import type { RegionalCity } from "../campaign";
import type { Job, GeometryData, GeometrySeed } from "../geometry";
import { cityMaterial } from "../lighting";
import { MeshPool } from "../pool";
import { transit } from "../transit";
import { coords, pitch, seedFor, type Lot } from "../world";
import { pavingColor, roadFinishColor, type SurfaceScene } from "../surface-materials.ts";

type Point = [number, number];
export type Footprint = {
  streetscape?: { parcels: number[]; roads: Record<number, number> };
  road_finishes?: number[];
  clearance: import("../nature").Clearance | null;
  survey: import("../nature").Survey | null;
  previews?: Record<
    string,
    { seed: number; survey: import("../nature").Survey | null }
  > | null;
  id: string;
  side: number;
  cells: number[];
  surveyed: boolean;
  greenfield: boolean;
  roads: [Point, Point, Point][];
  grid: number[];
  clearances: number[];
  waterway: Point[] | null;
  flooded: number[] | null;
  yaw: Record<number, number>;
};
export type CityArt = {
  streets: Int32Array;
  lots: (id: string) => Lot[] | undefined;
  plot: (city: string, id: number) => T.Mesh | undefined;
  infrastructure: (city: string) => T.Group | undefined;
};

function roads(group: T.Group, report: Footprint, layout: Int32Array, body: string) {
  const positions: number[] = [],
    colors: number[] = [];
  function strip(a: Point, b: Point, half: number, y: number, color: T.Color) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      length = Math.hypot(dx, dz);
    if (!length) return;
    for (const [p, side] of [
      [a, 1],
      [a, -1],
      [b, 1],
      [b, 1],
      [a, -1],
      [b, -1],
    ] as const) {
      positions.push(
        p[0] - (side * dz * half) / length,
        y,
        p[1] + (side * dx * half) / length,
      );
      colors.push(color.r, color.g, color.b);
    }
  }
  const paint = new T.Color(0xffcd80);
  function segment(a: Point, b: Point, elevated = 0, tier = 0) {
    strip(a, b, 6, 1.7 + elevated, new T.Color(roadFinishColor(tier)));
    strip(a, b, 0.65, 1.95 + elevated, paint);
    const length = Math.hypot(b[0]-a[0], b[1]-a[1]);
    if (tier && length) {
      const half = tier >= 2 ? 1.4 : 0.9;
      for (const side of [-1, 1]) {
        const shift = side * (6-half);
        const offset = ([x,z]: Point): Point => [x-(b[1]-a[1])*shift/length,z+(b[0]-a[0])*shift/length];
        strip(offset(a), offset(b), half, 2.0 + elevated, new T.Color(pavingColor(body, tier)));
      }
    }
  }
  for (const id of report.grid) {
    const [x, z, u, v] = layout.subarray(id * 5, id * 5 + 4);
    if (v !== undefined) segment([x, z], [u, v], 0, report.streetscape?.roads[id]);
  }
  for (const [index, [a, c, b]] of report.roads.entries()) {
    let last = a;
    for (let step = 1; step <= 6; step++) {
      const t = step / 6,
        u = 1 - t;
      const axis = (i: number) =>
        u * u * a[i] + 2 * t * u * c[i] + t * t * b[i];
      const next: Point = [axis(0), axis(1)];
      segment(
        last,
        next,
        report.clearances[index] *
          Math.min(1, ((step - 0.5) * 4) / 6, ((6.5 - step) * 4) / 6),
        report.road_finishes?.[index],
      );
      last = next;
    }
  }
  if (!positions.length) return;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  group.add(
    new T.Mesh(
      geometry,
      new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
    ),
  );
}

/** Use the city geometry worker for commissioned lots. Never apply a late result
 * to a different site, city revision or restored campaign. */
export class SettlementModels {
  readonly evening = { value: 0 };
  private pool?: MeshPool;
  private pending = new Map<Job, {
    patch: T.Group;
    group: T.Group;
    material: T.Material;
    proxy?: { mesh: T.InstancedMesh; index: number };
  }>();
  private ready = new Map<Job, GeometryData>();
  private seeds = new WeakMap<T.Group, GeometrySeed[]>();
  constructor(private redraw: () => void) {}

  get busy() {
    return this.pending.size > 0;
  }

  reset() {
    this.pending.clear();
    this.ready.clear();
    this.seeds = new WeakMap();
    this.pool?.plan([]);
  }

  forget(parent: T.Group) {
    for (const patch of parent.children) {
      if (patch instanceof T.Group) this.seeds.delete(patch);
    }
    for (const [job, entry] of this.pending) {
      if (entry.patch.parent !== parent) continue;
      this.pending.delete(job);
      this.ready.delete(job);
    }
    this.schedule();
  }

  private schedule() {
    if (!this.pool && this.pending.size) {
      this.pool = new MeshPool((job, data) => {
        if (this.pending.has(job)) this.ready.set(job, data);
      });
    }
    this.pool?.plan(
      [...this.pending.keys()].filter((job) => !this.ready.has(job)),
    );
  }

  upload() {
    let count = 0;
    for (const [job, data] of this.ready) {
      this.ready.delete(job);
      const entry = this.pending.get(job);
      if (!entry) continue;
      this.pending.delete(job);
      const geometry = new T.BufferGeometry();
      geometry.setAttribute(
        "position",
        new T.BufferAttribute(data.positions, 3),
      );
      geometry.setAttribute("normal", new T.BufferAttribute(data.normals, 3));
      geometry.setAttribute("color", new T.BufferAttribute(data.colors, 3));
      geometry.setIndex(new T.BufferAttribute(data.indices, 1));
      const mesh = new T.Mesh(geometry, entry.material);
      mesh.position.set(job.a * pitch, 0, job.b * pitch);
      if (entry.proxy) {
        entry.proxy.mesh.setMatrixAt(entry.proxy.index, new T.Matrix4().makeScale(0, 0, 0));
        entry.proxy.mesh.instanceMatrix.needsUpdate = true;
      }
      entry.group.add(mesh);
      entry.patch.userData.detailReady++;
      this.seeds.get(entry.patch)?.push({ job, data });
      this.redraw();
      if (++count >= 4) break;
    }
  }

  geometryFor(patch: T.Group): GeometrySeed[] {
    const seeds = [...(this.seeds.get(patch) ?? [])];
    for (const [job, data] of this.ready) {
      if (this.pending.get(job)?.patch === patch) seeds.push({ job, data });
    }
    return seeds;
  }

  populate(
    patch: T.Group,
    report: Footprint,
    city: RegionalCity,
    art: CityArt,
    focus = { x: 50, y: 50 },
    surface: SurfaceScene = {body: "terra", site: "neon-bay", seed: city.seed},
    close = false,
  ) {
    const group = new T.Group();
    group.position.set(-pitch, 0, -pitch);
    patch.add(group);
    this.seeds.set(patch, []);
    const width = city.size * pitch,
      cellSize = width / report.side;
    roads(group, report, art.streets, surface.body);
    const saved = art.lots(city.id);
    const includeVacant = close && !report.greenfield;
    const infrastructure = includeVacant ? art.infrastructure(city.id) : undefined;
    if (infrastructure) group.add(infrastructure);
    else if (includeVacant) transit(group, city.size).update(0, 0, 0, 0, 0);
    const coarse = new T.InstancedMesh(
      new T.BoxGeometry(1, 1, 1),
      new T.MeshLambertMaterial(),
      report.cells.length,
    );
    const dummy = new T.Object3D();
    let coarseCount = 0;
    const distance = (i: number) =>
      Math.hypot(
        pitch + ((i % report.side) + 0.5) * cellSize - width / 2 - focus.x,
        pitch +
          (Math.floor(i / report.side) + 0.5) * cellSize -
          width / 2 -
          focus.y,
      );
    // Use the real models across the selected city on approach. For larger
    // cities retain a bounded window around the landing point.
    const detailBudget = close ? 1024 : 48;
    const detailed = new Set(
      report.side === city.size
        ? report.cells
            .flatMap((c, i) => ((c >>> 18) & 255 || includeVacant ? [i] : []))
            .sort((a, b) => distance(a) - distance(b))
            .slice(0, detailBudget)
        : [],
    );
    patch.userData.city = city.id;
    patch.userData.detailExpected = detailed.size;
    patch.userData.detailReady = 0;
    patch.userData.reused = 0;
    patch.userData.infrastructure = includeVacant;
    patch.userData.borrowedInfrastructure = !!infrastructure;
    const detailMaterial = cityMaterial(this.evening).material;
    const outlines: number[] = [],
      colors: number[] = [];
    for (const [i, cell] of report.cells.entries()) {
      const x = pitch + ((i % report.side) + 0.5) * cellSize - width / 2;
      const z =
        pitch + (Math.floor(i / report.side) + 0.5) * cellSize - width / 2;
      const occupied = (cell >>> 18) & 255,
        levels = occupied || 1,
        kind = occupied ? (cell >>> 10) & 255 : -1,
        work = (cell >>> 26) & 3;
      if (work) {
        const color = new T.Color(
          work === 3 ? 0xff574b : work === 2 ? 0xffad55 : 0x71f3da,
        );
        const r = cellSize * 0.38;
        const corners = [
          [-r, -r],
          [r, -r],
          [r, r],
          [-r, r],
        ];
        for (let j = 0; j < 4; j++)
          for (const k of [j, (j + 1) % 4]) {
            outlines.push(x + corners[k][0], 2.4, z + corners[k][1]);
            colors.push(color.r, color.g, color.b);
            if (work === 2) {
              outlines.push(
                x + corners[k][0],
                2.4,
                z + corners[k][1],
                x + corners[k][0],
                9,
                z + corners[k][1],
              );
              colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
            }
          }
      }
      if (!occupied && !detailed.has(i)) continue;
      const old = saved?.[i];
      const matches = old?.kind === kind && old.levels === levels;
      // Reuse the active editor's existing immutable geometry and leave its
      // buffers under the tile cache's ownership.
      const cached = detailed.has(i) && matches ? art.plot(city.id, i) : undefined;
      if (cached) {
        const mesh = new T.Mesh(cached.geometry, detailMaterial);
        mesh.position.copy(cached.position);
        mesh.userData.sharedGeometry = true;
        group.add(mesh);
        patch.userData.detailReady++;
        patch.userData.reused++;
        continue;
      }
      const height = ((4 + levels * 7) * cellSize) / pitch;
      const color = kind === 0 ? 0x90a6af : kind === 1 ? 0xd7b678 : 0xba8972;
      // One instanced fallback covers all occupied cells while the worker
      // streams their meshes. Replace each instance atomically on upload.
      let proxy: { mesh: T.InstancedMesh; index: number } | undefined;
      if (occupied && (!close || !detailed.has(i))) {
        const proxyIndex = coarseCount++;
        dummy.position.set(x, height / 2, z);
        dummy.scale.set(cellSize * 0.65, height, cellSize * 0.65);
        dummy.updateMatrix();
        coarse.setMatrixAt(proxyIndex, dummy.matrix);
        coarse.setColorAt(proxyIndex, new T.Color(color));
        proxy = { mesh: coarse, index: proxyIndex };
      }
      if (!detailed.has(i)) continue;
      const lot =
        matches
          ? old
          : {
              kind,
              levels,
              urbanYaw: report.yaw[i],
              variant: 0,
              locked: false,
            };
      const [a, b] = coords(i, city.size);
      this.pending.set(
        {
          id: i,
          a,
          b,
          lot: { ...lot, finish: report.streetscape?.parcels[i] ?? lot.finish },
          surface: { ...surface, cell: report.survey?.cells[i] },
          seed: lot.originalSeed ?? seedFor(i, city.seed),
          step: close && city.size <= 12 ? 1 : 2,
          omitStreets: report.greenfield,
        },
        { patch, group, material: detailMaterial, proxy },
      );
    }

    coarse.count = coarseCount;
    group.add(coarse);
    if (outlines.length) {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute(
        "position",
        new T.Float32BufferAttribute(outlines, 3),
      );
      geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
      group.add(
        new T.LineSegments(
          geometry,
          new T.LineBasicMaterial({ vertexColors: true }),
        ),
      );
    }
    this.schedule();
  }
}
