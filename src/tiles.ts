import * as T from "three";
import { coords, pitch, seedFor, type Lot } from "./world";
import { MeshPool } from "./pool";
import type { GeometryData, Job } from "./geometry";

type View = {
  x: number;
  y: number;
  seed: number;
  lots: Lot[];
  sparse?: boolean;
};
export class TileCache {
  readonly active = new Map<number, T.Mesh>();
  readonly refineries = new Set<number>();
  private wanted = new Map<number, Job>();
  private ready = new Map<number, GeometryData>();
  private pool = new MeshPool((job, data) => {
    if (this.wanted.get(job.id) === job) this.ready.set(job.id, data);
  });
  private previous = "";
  private retired: T.Mesh[] = [];
  get workerCount() {
    return this.pool.size;
  }
  get pending() {
    return this.wanted.size;
  }
  get needsFrame() {
    return this.ready.size > 0 || this.retired.length > 0;
  }
  constructor(
    private scene: T.Scene | T.Group,
    private material: T.Material,
    private size: number,
  ) {}
  private detach(id: number) {
    const m = this.active.get(id);
    if (!m) return;
    m.visible = false;
    this.retired.push(m);
    this.active.delete(id);
    this.refineries.delete(id);
  }
  remove(id: number) {
    this.previous = "";
    this.wanted.delete(id);
    this.ready.delete(id);
    this.detach(id);
  }
  clear() {
    for (const id of this.active.keys()) this.detach(id);
    this.wanted.clear();
    this.ready.clear();
    this.pool.plan([]);
    this.previous = "";
  }
  bytes() {
    let total = 0;
    for (const { geometry } of this.active.values()) {
      for (const attr of Object.values(geometry.attributes))
        total += attr.array.byteLength;
      total += geometry.index?.array.byteLength ?? 0;
    }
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
    const mid = lot.kind >= 14 ? 84 : 43;
    geometry.boundingSphere = new T.Sphere(
      new T.Vector3(25, mid, 25),
      Math.hypot(mid, 36),
    );
    let mesh = this.active.get(id);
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
    if (lot.kind === 3) this.refineries.add(id);
  }
  update(view: View, w: number, h: number) {
    const key = [view.x, view.y, w, h].join("/");
    let dirty = false;
    if (this.previous !== key) {
      dirty = this.plan(view, w, h);
      this.previous = key;
    }
    // Bound both the GPU uploads and the number of disposals in one frame.
    const end = performance.now() + 3;
    for (let n = 0; n < 100 && this.retired.length; n++) {
      const mesh = this.retired.pop()!;
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      if (performance.now() >= end) break;
    }
    let uploaded = 0;
    for (const [id, data] of this.ready) {
      const job = this.wanted.get(id)!;
      this.ready.delete(id);
      this.wanted.delete(id);
      this.attach(job, data);
      dirty = true;
      if (++uploaded >= 120 || performance.now() >= end) break;
    }
    return dirty;
  }
  private plan(view: View, w: number, h: number) {
    const { x, y } = view;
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
      const rise = view.lots[id].kind >= 14 ? 75 : 27.5;
      return Math.max(Math.abs(u) - w, Math.abs(v - rise) - h - rise);
    };
    let dirty = false;
    for (const id of this.active.keys()) {
      if (distance(id) > padding + margin) {
        this.detach(id);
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
        const d = distance(id);
        if (d > padding || (view.sparse && view.lots[id].kind < 0)) continue;
        const current = this.active.get(id);
        if (current?.userData.step === step) continue;
        let job = this.wanted.get(id);
        if (job?.step !== step) {
          const [a, b] = coords(id, this.size);
          const lot = view.lots[id];
          job = {
            id,
            a,
            b,
            lot,
            step,
            omitStreets: view.sparse,
            seed: lot.originalSeed ?? seedFor(id, view.seed),
          };
          this.ready.delete(id);
        }
        next.set(id, job);
        // Fill holes before replacing meshes that are still usable at another LOD.
        if (!this.ready.has(id)) {
          const dx = (job.a + 0.5) * pitch - x,
            dy = (job.b + 0.5) * pitch - y;
          const radius = Math.max(
            Math.abs(dx - dy) / w,
            Math.abs(dx + dy) / (2 * h),
          );
          queue.push({ job, priority: radius + (current ? 10 : 0) });
        }
      }
    }
    for (const id of this.ready.keys())
      if (!next.has(id)) this.ready.delete(id);
    this.wanted = next;
    this.pool.plan(
      queue.sort((a, b) => a.priority - b.priority).map((entry) => entry.job),
    );
    return dirty;
  }
}
