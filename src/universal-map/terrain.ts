import * as T from "three";
import {
  cube,
  direction,
  terrainVertexStride,
  terrainTileFloats,
  type Address,
  type SurfaceSite,
  type TileData,
} from "./geography";
import type { PlanetFinish } from "./planet-material";
import { desertNoise, legacyRoadPaint } from "../lighting";

function terrainMaterial() {
  const m = new T.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader =
      "attribute vec2 riverData; varying vec2 surveyRiver; attribute float siteMix; varying float blendSite; attribute vec4 surfaceData; varying vec4 terrainData; attribute float legacyHalfSize; varying float classicHalfSize; varying vec3 globe;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n surveyRiver=riverData;blendSite=siteMix;terrainData=surfaceData;classicHalfSize=legacyHalfSize;globe=position;",
      );
    s.fragmentShader =
      "varying vec2 surveyRiver;varying float blendSite; varying vec4 terrainData;varying float classicHalfSize;varying vec3 globe;\n" +
      desertNoise + legacyRoadPaint +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        `
 #include <color_fragment>
 vec2 global=vec2(globe.x+globe.z*.34,globe.y+globe.z*.71);
 float detail=terrain(global*38.)-.5;
 float shore=terrainData.z+detail*.14;
 float grain=hash(floor(global*540.));
 vec2 p=floor(terrainData.xy);
 vec2 gravel=floor(global*880.);
 float v=mix(terrain(gravel*.018)+.21*terrain(gravel*.1),terrain(p*.018)+.21*terrain(p*.1),blendSite);
 float dust=mix(hash(floor(gravel/vec2(3.,1.))),hash(floor(p/vec2(3.,1.))),blendSite);
 vec3 land=diffuseColor.rgb;
 land*=.84+floor(v*5.)*.06+(dust>.975?.28:dust<.024?-.2:0.);
 if(v>.89)land*=vec3(.64,.51,.53)+.15*floor((v-.89)*14.);
 float nearDetail=1.-smoothstep(.003,.022,fwidth(global.x)+fwidth(global.y));
 diffuseColor.rgb=mix(diffuseColor.rgb,land,nearDetail*terrainData.w);
 diffuseColor.rgb*=1.+floor(detail*6.)*.024+(grain-.5)*.075*nearDetail;
 if(classicHalfSize>0.5 && blendSite>.98){
   diffuseColor.rgb=mix(diffuseColor.rgb,legacyRoadColor(p,classicHalfSize,diffuseColor.rgb),nearDetail);
 }
 // The shoreline is a material boundary on one mesh. No land overlay on water.
 if(shore>.08){
   vec3 sand=vec3(.79,.43,.19)*(1.+detail*.22+(grain-.5)*.19);
   vec3 sea=mix(vec3(.055,.43,.43),vec3(.013,.105,.19),smoothstep(.55,1.95,shore));
   float ripple=terrain(global*vec2(12.,88.));
   sea*=.92+.055*floor(ripple*4.);
   sea+=vec3(.38,.41,.31)*(1.-smoothstep(.47,.59,shore));
   diffuseColor.rgb=mix(diffuseColor.rgb,sand,smoothstep(.08,.32,shore));
   diffuseColor.rgb=mix(diffuseColor.rgb,sea,smoothstep(.42,.47,shore));
 }
 float edge=abs(surveyRiver.x);
 float aa=clamp(fwidth(surveyRiver.x)*.5,.35,4.);
 if(surveyRiver.y>.01){
   vec3 channel=mix(vec3(.15,.22,.15),vec3(.017,.11,.18),1.-smoothstep(24.-aa,24.+aa,edge));
   diffuseColor.rgb=mix(diffuseColor.rgb,channel,surveyRiver.y*(1.-smoothstep(28.-aa,28.+aa,edge)));
 }
 `,
      );
  };
  return m;
}
const key = ({ face, depth, x, y }: Address) => [face, depth, x, y].join("/");
const children = (a: Address) =>
  [0, 1, 2, 3].map((i) => ({
    face: a.face,
    depth: a.depth + 1,
    x: a.x * 2 + (i % 2),
    y: a.y * 2 + (i >> 1),
  }));
const roots = Array.from({ length: 6 }, (_, face) => ({
  face,
  depth: 0,
  x: 0,
  y: 0,
}));
const indices = new Map<string, Uint16Array>();
// Snap extra edge vertices to the coarser grid. Adjacent tiles use the very
// same global samples, including face boundaries with reversed orientation.
function triangles(edges: number[]) {
  const label = edges.join("");
  let array = indices.get(label);
  if (array) return array;
  const values = [];
  const vertex = (x: number, y: number) => {
    const dx = y === 0 ? edges[0] : y === 24 ? edges[2] : 1,
      dy = x === 24 ? edges[1] : x === 0 ? edges[3] : 1;
    return (y - (y % dy)) * 25 + x - (x % dx);
  };
  for (let y = 0; y < 24; y++)
    for (let x = 0; x < 24; x++) {
      const a = vertex(x, y),
        b = vertex(x + 1, y),
        c = vertex(x + 1, y + 1),
        d = vertex(x, y + 1);
      values.push(a, b, c, a, c, d);
    }
  array = new Uint16Array(values);
  indices.set(label, array);
  return array;
}
type Tile = {
  a: Address;
  mesh: T.Mesh;
  used: number;
  edges: string;
  version: number;
  data: TileData;
};
type Task = { key: string; a: Address; version: number; data?: TileData };
type Query = <R>(command: object) => Promise<R>;
export class TerrainStream {
  readonly group = new T.Group();
  private material = terrainMaterial();
  private tiles = new Map<string, Tile>();
  private worker = new Worker(new URL("./terrain.worker.ts", import.meta.url), {
    type: "module",
  });
  private pending = new Map<number, Task>();

  private sequence = 0;
  private version = 0;
  private revisions = new Map<string, string>();
  private frame = 0;
  private retryAt = 0;
  private needsUpdate = true;
  private splits = new Set<string>();
  private pose = "";
  private disposed = false;
  private waiting = true;
  get stats() {
    return [
      this.tiles.size,
      this.pending.size,
      this.group.children.filter((t) => t.visible).length,
    ].join(",");
  }
  get busy() {
    return this.waiting && this.retryAt <= performance.now();
  }
  constructor(
    private finish: PlanetFinish,
    private query: Query,
    private redraw: () => void,
  ) {
    finish.apply(this.material, true);
    this.worker.onmessage = ({
      data,
    }: {
      data: { id: number; packed: Float32Array };
    }) => {
      const task = this.pending.get(data.id);
      this.pending.delete(data.id);
      if (!task || this.disposed) return;
      if (task.version !== this.version) {
        this.needsUpdate = true;
        this.redraw();
        return;
      }
      // A worker from a different build can still answer a valid request ID.
      // Keep the previous LOD and disable picking until compatible data arrives.
      if (!(data.packed instanceof Float32Array) || data.packed.length !== terrainTileFloats) {
        this.retryAt = performance.now() + 2000;
        this.needsUpdate = true;
        this.redraw();
        console.warn("Incompatible terrain tile layout");
        return;
      }
      const g = new T.BufferGeometry();
      const buffer = new T.InterleavedBuffer(data.packed, terrainVertexStride);
      for (const [name, size, start] of [
        ["position", 3, 0],
        ["normal", 3, 3],
        ["color", 3, 6],
        ["surfaceData", 4, 9],
        ["siteMix", 1, 13],
        ["riverData", 2, 14],
        ["legacyHalfSize", 1, 16],
      ] as const)
        g.setAttribute(
          name,
          new T.InterleavedBufferAttribute(buffer, size, start),
        );
      const old = this.tiles.get(task.key);
      if (old) {
        old.mesh.removeFromParent();
        old.mesh.geometry.dispose();
      }
      const mesh = new T.Mesh(g, this.material);
      mesh.visible = false;
      this.tiles.set(task.key, {
        mesh,
        a: task.a,
        used: this.frame,
        edges: "",
        version: this.version,
        data: task.data!,
      });
      this.group.add(mesh);
      this.needsUpdate = true;
      this.redraw();
    };
    this.worker.onerror = () => {
      this.retryAt = Infinity;
      this.pending.clear();
      this.redraw();
    };
  }
  updateSites(sites: SurfaceSite[]) {
    const revisions = new Map(
      sites.map(({ normal, size, report }) => [
        normal.join(","),
        size + ":" + (report && !report.greenfield ? "classic" : "natural") +
          ":" +
          (report?.surveyed
            ? JSON.stringify([
                report.cells,
                report.waterway,
                report.flooded,
                report.roads,
                report.clearances,
              ])
            : ""),
      ]),
    );
    const changes = [
      ...new Set([...this.revisions.keys(), ...revisions.keys()]),
    ]
      .filter((k) => revisions.get(k) !== this.revisions.get(k))
      .map((k) => new T.Vector3().fromArray(k.split(",").map(Number)));
    if (!changes.length) return;
    this.revisions = revisions;
    this.version++;
    // Include the tangent patch, the tile diagonal and the normal-sampling border.
    for (const tile of this.tiles.values()) {
      const { face, x, y, depth } = tile.a,
        side = 1 << depth;
      const center = direction(
        face,
        (2 * x + 1) / side - 1,
        (2 * y + 1) / side - 1,
      );
      if (
        tile.version === this.version - 1 &&
        changes.every((p) => p.distanceTo(center) > 0.14 + 1.6 / side)
      )
        tile.version = this.version;
    }
    this.needsUpdate = true;
    this.waiting = true;
    this.worker.postMessage({ sites });
  }
  get pickable() {
    return this.group.visible && this.retryAt <= performance.now();
  }
  private request(a: Address) {
    const tag = key(a);
    if (
      this.pending.size >= 2 ||
      [...this.pending.values()].some((t) => t.key === tag)
    )
      return;
    const id = ++this.sequence;
    const task: Task = { a, key: tag, version: this.version };
    this.pending.set(id, task);
    const cached = this.tiles.get(tag)?.data;
    void (
      cached
        ? Promise.resolve(cached)
        : this.query<TileData>({
            command: "campaign_surface_tile",
            body: this.finish.id,
            ...a,
          })
    )
      .then((data) => {
        if (this.disposed || task.version !== this.version) {
          this.pending.delete(id);
          this.needsUpdate = true;
          return;
        }
        if (data.cells.length !== 729) throw Error("Malformed surface tile");
        task.data = data;
        this.worker.postMessage({ id, address: a, data });
      })
      .catch((e) => {
        this.pending.delete(id);
        this.retryAt = performance.now() + 2000;
        this.needsUpdate = true;
        console.warn("Terrain tile deferred", e);
      });
  }
  update(focus: T.Vector3, zoom: number, height: number) {
    const pose = [
      ...focus.toArray().map((v) => Math.round(v * 120)),
      zoom === .25 ? "city" : Math.round(zoom * 12),
      height,
    ].join(":");
    if (
      this.retryAt > performance.now() ||
      (!this.needsUpdate && pose === this.pose)
    )
      return this.group.visible;
    this.needsUpdate = false;
    this.pose = pose;
    this.frame++;
    const wanted = new Map<string, Address>(),
      leaves = new Map<string, Tile>(),
      split = new Set<string>();
    const distance = 10.4 * Math.pow(zoom < 1 ? 15 : 3, zoom - 1);
    const quality = height / (2 * Math.tan(Math.PI / 9));
    const missing: { a: Address; priority: number }[] = [];
    const use = (a: Address, priority: number) => {
      const k = key(a);
      wanted.set(k, a);
      const t = this.tiles.get(k);
      if (t) t.used = this.frame;
      if (!t || t.version !== this.version) missing.push({ a, priority });
      return t;
    };
    const visit = (tile: Tile) => {
      const a = tile.a,
        k = key(a),
        n = 1 << a.depth;
      const p = direction(a.face, (2 * a.x + 1) / n - 1, (2 * a.y + 1) / n - 1);
      const range = 10 * p.distanceTo(focus);
      const span = 20 / n,
        near = Math.max(0, range - span * 0.72);
      const error =
        (quality * span * 0.035) / (24 * Math.hypot(distance, near));
      const refine =
        a.depth < 7 &&
        (a.depth === 0 ||
          (near < distance * 1.15 + 0.28 &&
            error > (zoom !== .25 && this.splits.has(k) ? 1 : 2)) ||
          (a.depth < 5 && near < 0.73 && zoom < 1.55));
      if (refine && wanted.size < 212) {
        split.add(k);
        const kids = children(a).map((child) =>
          use(child, range + span * 0.01 + a.depth * 0.32),
        );
        if (kids.every((t) => t && t.version === this.version)) {
          for (const child of kids) visit(child!);
          return;
        }
      }
      leaves.set(k, tile);
    };
    const base = roots.map((a) => use(a, -100));
    this.group.visible = base.every(Boolean);
    if (this.group.visible) for (const root of base) visit(root!);
    this.splits = split;
    missing.sort((a, b) => a.priority - b.priority);
    this.waiting = missing.length > 0;
    for (const item of missing) {
      if (this.pending.size >= 2) break;
      this.request(item.a);
    }
    for (const t of this.tiles.values()) t.mesh.visible = false;
    const edgeRatios = (a: Address) => {
      const n = 1 << a.depth;
      return [
        [0.5, -0.001],
        [1.001, 0.5],
        [0.5, 1.001],
        [-0.001, 0.5],
      ].map(([i, j]) => {
        const { face, u, v } = cube(
          direction(a.face, (2 * (a.x + i)) / n - 1, (2 * (a.y + j)) / n - 1),
        );
        for (let d = a.depth - 1; d >= 0; d--) {
          const side = 1 << d;
          if (
            leaves.has(
              key({
                face,
                depth: d,
                x: Math.floor(((u + 1) * side) / 2),
                y: Math.floor(((v + 1) * side) / 2),
              }),
            )
          )
            return n / side;
        }
        return 1;
      });
    };
    // During asynchronous refinement keep adjacent levels at most one step apart.
    for (let pass = 0; pass < 7; pass++) {
      let balanced = true;
      for (const { a } of leaves.values()) {
        if (!edgeRatios(a).some((r) => r > 2)) continue;
        const parent = {
          face: a.face,
          depth: a.depth - 1,
          x: a.x >> 1,
          y: a.y >> 1,
        };
        for (const [id, { a: b }] of leaves) {
          const shift = b.depth - parent.depth;
          if (
            shift > 0 &&
            b.face === parent.face &&
            b.x >> shift === parent.x &&
            b.y >> shift === parent.y
          )
            leaves.delete(id);
        }
        leaves.set(key(parent), this.tiles.get(key(parent))!);
        balanced = false;
      }
      if (balanced) break;
    }
    for (const tile of leaves.values()) {
      const edges = edgeRatios(tile.a);
      const label = edges.join("");
      if (tile.edges !== label) {
        tile.edges = label;
        const geometry = tile.mesh.geometry;
        const index = geometry.index;
        if (index) {
          index.array.set(triangles(edges));
          index.needsUpdate = true;
        } else
          geometry.setIndex(new T.BufferAttribute(triangles(edges).slice(), 1));
      }
      tile.mesh.visible = true;
    }
    if (this.tiles.size > 240) {
      const spare = [...this.tiles.entries()]
        .filter(([k]) => !wanted.has(k))
        .sort((a, b) => a[1].used - b[1].used);
      for (const [k, t] of spare) {
        if (this.tiles.size <= 224) break;
        t.mesh.removeFromParent();
        t.mesh.geometry.dispose();
        this.tiles.delete(k);
      }
    }
    this.redraw();
    return this.group.visible;
  }
  hit(ray: T.Raycaster) {
    if (!this.pickable) return;
    return ray.intersectObjects(
      this.group.children.filter((m) => m.visible),
      false,
    )[0]?.point;
  }
  dispose() {
    this.disposed = true;
    this.worker.terminate();
    this.pending.clear();
    this.group.removeFromParent();
    for (const t of this.tiles.values()) t.mesh.geometry.dispose();
    this.tiles.clear();
    this.material.dispose();
  }
}
