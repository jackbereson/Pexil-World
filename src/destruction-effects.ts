import * as T from "three";
import type { WorldEvents } from "./world-events";
import {
  destructionFps,
  destructionFrames,
  fractureStride,
  maxRigidFragments,
  type DestructionRequest,
  type DestructionResult,
} from "./destruction-contract";

/** Local rigid bodies are the boxes of voxels removed by the mesh worker.
 * Rapier runs a bounded trajectory once per visible damage footprint in a worker;
 * the renderer samples that trajectory using authoritative incident age. */
export class StructuralDestructionEffects {
  private readonly fragments = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshLambertMaterial({ color: 0xffffff, flatShading: true }),
    maxRigidFragments,
  );
  private readonly dummy = new T.Object3D();
  private readonly nextRotation = new T.Quaternion();
  private readonly color = new T.Color();
  private readonly reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  private worker?: Worker;
  private pending?: DestructionRequest;
  private busy = false;
  private revision = 0;
  private key = "";
  private result?: DestructionResult;
  private failed = false;
  constructor(
    scene: T.Object3D,
    private readonly redraw: () => void,
  ) {
    this.fragments.count = 0;
    this.fragments.frustumCulled = false;
    this.fragments.receiveShadow = true;
    this.fragments.castShadow = true;
    this.fragments.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(this.fragments);
  }

  private dispatch() {
    if (this.busy || !this.pending || this.failed) return;
    if (!this.worker) {
      this.worker = new Worker(
        new URL("./destruction.worker.ts", import.meta.url),
        { type: "module" },
      );
      this.worker.onmessage = ({
        data,
      }: MessageEvent<DestructionResult | { id: number; error: string }>) => {
        this.busy = false;
        if (data.id === this.revision) {
          if ("error" in data) this.failed = true;
          else this.result = data;
          this.redraw();
        }
        this.dispatch();
      };
      this.worker.onerror = () => {
        this.worker?.terminate();
        this.worker = undefined;
        this.busy = false;
        this.failed = true;
        this.redraw();
      };
    }
    const request = this.pending;
    this.pending = undefined;
    this.busy = true;
    this.worker.postMessage(request, [
      request.pieces.buffer,
      ...request.surfaces.flatMap((surface) => [
        surface.positions.buffer,
        surface.indices.buffer,
      ]),
    ]);
  }

  update(
    events: WorldEvents | undefined,
    tiles: Map<number, T.Mesh>,
    tick: number,
    city: string,
  ) {
    const event = events?.events.find(
      (e) =>
        e.kind === "industrial_explosion" &&
        e.condition_loss > 0 &&
        (e.phase === "active" || e.phase === "recovering"),
    );
    if (!event) {
      if (this.key) {
        this.key = "";
        this.result = undefined;
        this.pending = undefined;
        this.revision++;
      }
      this.fragments.count = 0;
      return { destroyed: 0, moving: 0, rubble: 0, physics: "idle" };
    }
    const originMesh = tiles.get(event.sites[0]);
    const affected = event.sites.flatMap((id) => {
      const mesh = tiles.get(id);
      const parts = mesh?.userData.fractures as Float32Array | undefined;
      return mesh && parts?.length ? [{ id, mesh, parts }] : [];
    });
    const destroyed = affected.length;
    if (!originMesh || !destroyed) {
      this.fragments.count = 0;
      return { destroyed, moving: 0, rubble: 0, physics: "waiting" };
    }
    const origin = new T.Vector3(
      originMesh.position.x + 25,
      originMesh.position.y + 8,
      originMesh.position.z + 25,
    );
    const key = `${city}:${event.id}:${affected.map(({ id, mesh, parts }) => `${id}/${mesh.userData.destruction}/${parts.length}`).join(";")}`;
    if (key !== this.key) {
      this.key = key;
      this.result = undefined;
      this.failed = false;
      const pieces: number[] = [];
      for (const { id, mesh, parts } of affected) {
        const limit = id === event.sites[0] ? 32 : 8;
        for (
          let index = 0;
          index < Math.min(parts.length / fractureStride, limit) &&
          pieces.length / fractureStride < maxRigidFragments;
          index++
        ) {
          const i = index * fractureStride;
          pieces.push(
            mesh.position.x + parts[i],
            mesh.position.y + parts[i + 1],
            mesh.position.z + parts[i + 2],
            ...parts.subarray(i + 3, i + fractureStride),
          );
        }
      }
      const surfaces: DestructionRequest["surfaces"] = [];
      // Use the remaining voxel faces themselves, so a shard cannot rest on an
      // invisible full-height box above a fractured roof or an empty lot.
      for (const mesh of tiles.values()) {
        if (
          Math.hypot(
            mesh.position.x + 25 - origin.x,
            mesh.position.z + 25 - origin.z,
          ) > 80
        )
          continue;
        const positions = mesh.geometry.getAttribute("position");
        const indices = mesh.geometry.index;
        if (!indices || surfaces.length >= 16) continue;
        surfaces.push({
          offset: mesh.position.toArray(),
          positions: Float32Array.from(positions.array),
          indices: Uint32Array.from(indices.array),
        });
      }
      let seed = event.starts;
      for (const char of event.id)
        seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0;
      this.pending = {
        id: ++this.revision,
        seed,
        origin: origin.toArray(),
        pieces: Float32Array.from(pieces),
        surfaces,
      };
      this.dispatch();
    }
    if (!this.result) {
      this.fragments.count = 0;
      return {
        destroyed,
        moving: 0,
        rubble: 0,
        physics: this.failed ? "failed" : "loading",
      };
    }
    const { pieces, poses } = this.result;
    const count = pieces.length / fractureStride;
    const elapsed = Math.max(0, (tick - event.starts) / 10) + 0.12;
    const settled = this.reducedMotion.matches || elapsed >= 6;
    const frame = settled
      ? destructionFrames - 1
      : Math.min(destructionFrames - 1, elapsed * destructionFps);
    const first = Math.floor(frame),
      second = Math.min(destructionFrames - 1, first + 1),
      alpha = frame - first;
    for (let i = 0; i < count; i++) {
      const a = (first * count + i) * 7,
        b = (second * count + i) * 7,
        f = i * fractureStride;
      this.dummy.position.set(
        T.MathUtils.lerp(poses[a], poses[b], alpha),
        T.MathUtils.lerp(poses[a + 1], poses[b + 1], alpha),
        T.MathUtils.lerp(poses[a + 2], poses[b + 2], alpha),
      );
      this.dummy.quaternion.set(
        poses[a + 3],
        poses[a + 4],
        poses[a + 5],
        poses[a + 6],
      );
      this.nextRotation.set(
        poses[b + 3],
        poses[b + 4],
        poses[b + 5],
        poses[b + 6],
      );
      this.dummy.quaternion.slerp(this.nextRotation, alpha);
      this.dummy.scale.set(pieces[f + 3], pieces[f + 4], pieces[f + 5]);
      this.dummy.updateMatrix();
      this.fragments.setMatrixAt(i, this.dummy.matrix);
      this.fragments.setColorAt(
        i,
        this.color.setRGB(pieces[f + 6], pieces[f + 7], pieces[f + 8]),
      );
    }
    this.fragments.count = count;
    this.fragments.instanceMatrix.needsUpdate = true;
    if (this.fragments.instanceColor)
      this.fragments.instanceColor.needsUpdate = true;
    return {
      destroyed,
      moving: settled ? 0 : count,
      rubble: settled ? count : 0,
      physics: "ready",
    };
  }
}
