import * as T from "three";
import type { BodyId, Surface, SurfaceBody } from "./catalog";

type Query = <R>(command: object) => Promise<R>;
type Result = {
  id: number;
  body: SurfaceBody;
  resolution: number;
  position: Float32Array;
  colors: Float32Array;
  normals: Float32Array;
  water: Uint8Array;
};

/** At most two Wasm queries are outstanding; mesh expansion runs off the renderer. */
export class SurfaceCache {
  readonly fallback = new T.IcosahedronGeometry(1, 2);
  private readonly meshes = new Map<string, T.BufferGeometry>();
  private readonly pending = new Set<string>();
  private readonly failures = new Map<string, number>();
  private readonly worker = new Worker(
    new URL("./surface-mesh.worker.ts", import.meta.url),
    { type: "module" },
  );
  private sequence = 0;
  private revision = 0;
  private readonly requests = new Map<
    number,
    { key: string; revision: number }
  >();

  constructor(
    private readonly query: Query,
    private readonly redraw: () => void,
  ) {
    this.fallback.setAttribute(
      "aCoast",
      new T.BufferAttribute(
        new Uint8Array(this.fallback.attributes.position.count),
        1,
      ),
    );
    this.worker.onmessage = (event: MessageEvent<Result>) => {
      const result = event.data;
      const request = this.requests.get(result.id);
      if (!request) return;
      this.requests.delete(result.id);
      if (request.revision !== this.revision) return;
      this.pending.delete(request.key);
      if (result.water?.length !== result.position.length / 3) {
        this.failures.set(request.key, performance.now() + 2000);
        return;
      }
      const geometry = new T.BufferGeometry();
      geometry.setAttribute("aCoast", new T.BufferAttribute(result.water, 1));
      geometry.setAttribute(
        "position",
        new T.BufferAttribute(result.position, 3),
      );
      geometry.setAttribute("color", new T.BufferAttribute(result.colors, 3));
      geometry.setAttribute("normal", new T.BufferAttribute(result.normals, 3));
      geometry.boundingSphere = new T.Sphere(new T.Vector3(), 1.05);
      this.meshes.set(request.key, geometry);
      this.redraw();
    };
  }

  geometry(body: BodyId, resolution: number, request = true): T.BufferGeometry {
    if (body === "earth_orbit") return this.fallback;
    const key = `${body}:${resolution}`;
    const cached = this.meshes.get(key);
    if (cached) return cached;
    if (
      request &&
      this.pending.size < 2 &&
      !this.pending.has(key) &&
      (this.failures.get(key) ?? 0) < performance.now()
    ) {
      const revision = this.revision;
      this.pending.add(key);
      void this.query<Surface>({
        command: "campaign_surface",
        body,
        resolution,
      })
        .then((data) => {
          if (revision !== this.revision) return;
          if (
            !data ||
            data.body !== body ||
            data.resolution !== resolution ||
            data.cells.length !== 6 * resolution * resolution
          )
            throw Error("Invalid map surface");
          const id = ++this.sequence;
          this.requests.set(id, { key, revision });
          this.worker.postMessage({ id, data });
        })
        .catch(() => {
          if (revision !== this.revision) return;
          this.pending.delete(key);
          this.failures.set(key, performance.now() + 3000);
        });
    }
    return (
      this.meshes.get(`${body}:48`) ??
      this.meshes.get(`${body}:24`) ??
      this.fallback
    );
  }

  reset() {
    this.revision++;
    for (const geometry of this.meshes.values()) geometry.dispose();
    this.meshes.clear();
    this.pending.clear();
    this.failures.clear();
    this.requests.clear();
  }
}
