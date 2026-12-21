import * as T from "three";
import { coords, pitch, seedFor, type Lot } from "./world";
import { MeshPool } from "./pool";
import { architectureVisualHeight } from "./architectures";
import { geometryJobKey, type GeometryData, type GeometrySeed, type Job } from "./geometry";

type View = {
  x: number;
  y: number;
  seed: number;
  lots: Lot[];
  sparse?: boolean;
  surface?: import("./surface-materials").SurfaceScene;
  surveyCells?: import("./terrain").Cell[];
};
function geometryBytes(geometry: T.BufferGeometry) {
  let total = geometry.index?.array.byteLength ?? 0;
  for (const attr of Object.values(geometry.attributes))
    total += attr.array.byteLength;
  return total;
}

export class TileCache {
  readonly active = new Map<number, T.Mesh>();
  readonly refineries = new Map<
    number,
    { height: number; x: number; z: number }
  >();
  private wanted = new Map<number, Job>();
  private ready = new Map<number, GeometryData>();
  private incoming = new Map<number, GeometrySeed>();
  handoffCount = 0;
  private uploadOrder: Job[] = [];
  private cursor = 0;
  private pool = new MeshPool((job, data) => {
    if (this.wanted.get(job.id) === job) this.ready.set(job.id, data);
  });
  private previous = "";
  private surfaceIdentity = "";
  // The street and transit batches depend on plot membership, not mesh LOD.
  membershipChanged = false;
  private retired: T.Mesh[] = [];
  // Keep one recent overview during a zoom reversal. Only coarse meshes are
  // eligible. Edited plots are invalidated through remove(), like active ones.
  private overview = new Map<number, T.Mesh>();
  private overviewBytes = 0;
  private expires = 0;
  private width = 0;
  private returning = new Map<number, Job>();
  private keep(id: number, mesh: T.Mesh) {
    const bytes = geometryBytes(mesh.geometry);
    if (this.overviewBytes + bytes > 96 * 1024 * 1024) return false;
    mesh.visible = false;
    this.overview.set(id, mesh);
    this.overviewBytes += bytes;
    this.expires = performance.now() + 5000;
    return true;
  }
  private take(id: number) {
    const mesh = this.overview.get(id);
    if (mesh) {
      this.overview.delete(id);
      this.overviewBytes -= geometryBytes(mesh.geometry);
    }
    return mesh;
  }
  private releaseOverview() {
    for (const mesh of this.overview.values()) this.retired.push(mesh);
    this.overview.clear();
    this.overviewBytes = 0;
  }
  get workerCount() {
    return this.pool.size;
  }
  get pending() {
    return this.wanted.size;
  }
  get needsFrame() {
    return (
      this.ready.size > 0 ||
      this.retired.length > 0 ||
      this.returning.size > 0 ||
      (this.overview.size > 0 && performance.now() > this.expires)
    );
  }
  constructor(
    private scene: T.Scene | T.Group,
    private material: T.Material,
    private size: number,
  ) {}
  private detach(id: number, shrinking = false) {
    const m = this.active.get(id);
    if (!m) return;
    m.visible = false;
    if (!shrinking || m.userData.step !== 2 || !this.keep(id, m))
      this.retired.push(m);
    this.active.delete(id);
    this.membershipChanged = true;
    this.refineries.delete(id);
  }
  remove(id: number) {
    this.previous = "";
    this.wanted.delete(id);
    this.ready.delete(id);
    this.returning.delete(id);
    const cached = this.take(id);
    if (cached) this.retired.push(cached);
    this.detach(id);
  }
  clear(preserveHandoff = false) {
    this.releaseOverview();
    this.returning.clear();
    this.width = 0;
    for (const id of this.active.keys()) this.detach(id);
    this.wanted.clear();
    this.ready.clear();
    if (!preserveHandoff) {
      this.incoming.clear();
      this.handoffCount = 0;
    }
    this.uploadOrder = [];
    this.cursor = 0;
    this.pool.plan([]);
    this.previous = "";
  }
  prime(seeds: readonly GeometrySeed[]) {
    this.incoming = new Map(seeds.map((seed) => [seed.job.id, seed]));
    this.handoffCount = 0;
    this.previous = "";
  }
  bytes() {
    let total = this.overviewBytes;
    for (const mesh of this.active.values())
      total += geometryBytes(mesh.geometry) + (mesh.userData.fractures?.byteLength ?? 0);
    return total;
  }
  private attach(job: Job, data: GeometryData) {
    const { id, a, b, step, lot } = job;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.BufferAttribute(data.positions, 3));
    geometry.setAttribute("normal", new T.BufferAttribute(data.normals, 3));
    geometry.setAttribute("color", new T.BufferAttribute(data.colors, 3));
    geometry.setIndex(new T.BufferAttribute(data.indices, 1));
    // Conservative plot bounds avoid a vertex scan on the render thread.
    const mid =
      lot.design === undefined
        ? lot.kind >= 14 ||
          ((lot.kind === 0 || lot.kind === 1 || lot.kind === 5) &&
            lot.levels >= 5)
          ? 84
          : 43
        : Math.max(43, architectureVisualHeight(lot.design) / 2 + 2);
    geometry.boundingSphere = new T.Sphere(
      new T.Vector3(25, mid, 25),
      Math.hypot(mid, 36),
    );
    let mesh = this.active.get(id);
    if (!mesh) this.membershipChanged = true;
    if (
      mesh &&
      this.size >= 64 &&
      mesh.userData.step === 2 &&
      step === 1 &&
      this.keep(id, mesh)
    )
      mesh = undefined;
    if (mesh) {
      mesh.geometry.dispose();
      mesh.geometry = geometry;
    } else {
      mesh = new T.Mesh(geometry, this.material);
      mesh.position.set(a * pitch, 0, b * pitch);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.plotId = id;
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      this.active.set(id, mesh);
      this.scene.add(mesh);
    }
    mesh.userData.step = step;
    mesh.userData.fractures = data.fractures;
    mesh.userData.destruction = lot.visualDestruction ?? 0;
    this.updateRefinery(id, lot);
  }
  private updateRefinery(id: number, lot: Lot) {
    // New coal and machine workshops have explicit chimneys. Other industrial
    // structures are clean or warehouses and should not emit legacy smoke.
    this.refineries.delete(id);
    if ((lot.visualDestruction ?? 0) >= 3) return;
    if (lot.design === 145)
      this.refineries.set(id, { height: 20, x: 30, z: 7 });
    if (lot.design === 158)
      this.refineries.set(id, { height: 34, x: 30, z: 7 });
    if (lot.design === 3) this.refineries.set(id, { height: 38, x: 10, z: 22 });
  }
  update(view: View, w: number, h: number) {
    const surfaceIdentity = view.surface ? `${view.surface.body}/${view.surface.site}/${view.surface.seed}/${view.surface.finish ?? ""}` : "";
    if (surfaceIdentity !== this.surfaceIdentity) {
      this.clear(true);
      this.surfaceIdentity = surfaceIdentity;
    }
    this.membershipChanged = false;
    const key = [view.x, view.y, w, h].join("/");
    let dirty = false;
    if (this.previous !== key) {
      dirty = this.plan(view, w, h);
      this.previous = key;
    }
    if (
      this.overview.size &&
      !this.returning.size &&
      performance.now() > this.expires
    )
      this.releaseOverview();
    // Bound both the GPU uploads and the number of disposals in one frame.
    const end = performance.now() + 3;
    for (let n = 0; n < 100 && this.retired.length; n++) {
      const mesh = this.retired.pop()!;
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      if (performance.now() >= end) break;
    }
    // WebGL transfers these buffers later, during render. Bound that work
    // separately from the CPU time spent assembling Three meshes here.
    const limit = this.active.size > 900 ? 60 : 90;
    let uploaded = 0;
    for (const [id, job] of this.returning) {
      const mesh = this.take(id)!;
      const prior = this.active.get(id);
      if (prior) {
        prior.visible = false;
        this.retired.push(prior);
      } else this.membershipChanged = true;
      this.active.set(id, mesh);
      mesh.visible = true;
      this.updateRefinery(id, job.lot);
      this.returning.delete(id);
      this.wanted.delete(id);
      dirty = true;
      if (++uploaded >= 180 || performance.now() >= end) break;
    }
    let bytes = 0;
    // Coplanar primitives and instances must draw in the same order after
    // undo, regardless of which worker delivered its batch first.
    while (this.cursor < this.uploadOrder.length) {
      if (uploaded >= limit || performance.now() >= end) break;
      const job = this.uploadOrder[this.cursor];
      const id = job.id;
      const data = this.ready.get(id);
      if (!data) break;
      this.cursor++;
      this.ready.delete(id);
      this.wanted.delete(id);
      this.attach(job, data);
      dirty = true;
      uploaded++;
      bytes +=
        data.positions.byteLength +
        data.colors.byteLength +
        data.normals.byteLength +
        data.indices.byteLength + (data.fractures?.byteLength ?? 0);
      if (bytes >= 4 * 1024 * 1024) break;
    }
    return dirty;
  }
  private plan(view: View, w: number, h: number) {
    const { x, y } = view;
    const shrinking = this.size >= 64 && w < this.width;
    this.width = w;
    this.returning.clear();
    const step = this.size > 12 && w * h > 100000 ? 2 : 1;
    const padding = 92,
      margin = 55;
    const radius =
      Math.ceil((w + 2 * h + 3 * padding) / Math.SQRT2 / pitch) + 2;
    const cx = Math.floor(x / pitch) + this.size / 2 - 1;
    const cy = Math.floor(y / pitch) + this.size / 2 - 1;
    const distance = (id: number) => {
      const [a, b] = coords(id, this.size);
      const dx = (a + 0.5) * pitch - x,
        dy = (b + 0.5) * pitch - y;
      const u = (dx - dy) / Math.SQRT2,
        v = ((dx + dy) / Math.SQRT2) * 0.5;
      const lot = view.lots[id];
      const rise =
        lot.design === undefined
          ? lot.kind >= 14 ||
            ((lot.kind === 0 || lot.kind === 1 || lot.kind === 5) &&
              lot.levels >= 5)
            ? 75
            : 27.5
          : Math.max(27.5, architectureVisualHeight(lot.design) / 2);
      return Math.max(Math.abs(u) - w, Math.abs(v - rise) - h - rise);
    };
    let dirty = false;
    for (const id of this.active.keys()) {
      if (distance(id) > padding + margin) {
        this.detach(id, shrinking);
        dirty = true;
      }
    }
    const next = new Map<number, Job>();
    const queue: { job: Job; priority: number }[] = [];
    for (
      let row = Math.max(0, cy - radius);
      row <= Math.min(this.size - 1, cy + radius);
      row++
    ) {
      for (
        let col = Math.max(0, cx - radius);
        col <= Math.min(this.size - 1, cx + radius);
        col++
      ) {
        const id = row * this.size + col;
        if (view.sparse && view.lots[id].kind < 0) continue;
        const d = distance(id);
        if (d > padding) continue;
        const detailStep = view.lots[id].visualDestruction || (view.lots[id].deck && w * h < 500000) ? 1 : step;
        const current = this.active.get(id);
        if (current?.userData.step === detailStep) continue;
        let job = this.wanted.get(id);
        if (job?.step !== detailStep) {
          const [a, b] = coords(id, this.size);
          const lot = view.lots[id];
          const cell = view.surveyCells?.[id];
          job = {
            id,
            a,
            b,
            lot,
            step: detailStep,
            omitStreets: view.sparse,
            surface: view.surface && { ...view.surface, cell: cell ? cell.elevation | (+cell.water << 8) | (+cell.floodplain << 9) : undefined },
            seed: lot.originalSeed ?? seedFor(id, view.seed),
          };
          this.ready.delete(id);
        }
        const seed = this.incoming.get(id);
        if (seed && !this.ready.has(id) && geometryJobKey(seed.job) === geometryJobKey(job)) {
          this.ready.set(id, seed.data);
          this.handoffCount++;
        }
        next.set(id, job);
        // Downsample the expensive central plots before adding the outer
        // rings. On zoom-in, fill missing plots before refining existing ones.
        const dx = (job.a + 0.5) * pitch - x,
          dy = (job.b + 0.5) * pitch - y;
        const ring = Math.max(
          Math.abs(dx - dy) / w,
          Math.abs(dx + dy) / (2 * h),
        );
        queue.push({
          job,
          priority: ring + (current ? (detailStep === 2 ? -10 : 10) : 0),
        });
      }
    }
    for (const id of this.ready.keys())
      if (!next.has(id)) this.ready.delete(id);
    this.wanted = next;
    this.incoming.clear();
    this.uploadOrder = [];
    this.cursor = 0;
    for (const { job } of queue.sort((a, b) => a.priority - b.priority)) {
      if (job.step === 2 && this.overview.has(job.id))
        this.returning.set(job.id, job);
      else this.uploadOrder.push(job);
    }
    this.pool.plan(this.uploadOrder.filter((job) => !this.ready.has(job.id)));
    return dirty;
  }
}
