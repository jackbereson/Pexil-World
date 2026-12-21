import * as T from "three";
import type { Project, Site } from "./management";
import type { RoadProfile, Terrain } from "./terrain";
import type { UrbanState } from "./urban-layout";
import { coords, pitch } from "./world";
import {
  constructionMotion,
  type ConstructionMotion,
  type WorkerMotion,
} from "./construction-motion";

type Point = { x: number; y: number; z: number; heading: number };
type Part = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: number,
  yaw?: number,
) => void;

const steel = 0x646575;
const darkSteel = 0x353644;
const concrete = 0xc7b5a1;
const timber = 0x996c47;
const orange = 0xe77d29;
const gold = 0xecb748;
const rubber = 0x343139;
const glass = 0x436775;
const asphalt = 0x3b3945;
const gravel = 0x9c8b80;
const soil = 0xa56d4c;
const safety = 0xf0cf79;

function surfaceTexture() {
  const size = 16;
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const shade = 225 + ((i * 73 + Math.floor(i / size) * 31) % 31);
    pixels.set([shade, shade, shade, 255], i * 4);
  }
  const texture = new T.DataTexture(pixels, size, size);
  texture.magFilter = texture.minFilter = T.NearestFilter;
  texture.colorSpace = T.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

// Geometry is assembled from shaded, textured low-poly components so the
// equipment and unfinished structures match the pixel city at every zoom.
export class ConstructionOverlay {
  private mesh: T.InstancedMesh;
  private readonly geometry = new T.BoxGeometry();
  private readonly material = new T.MeshLambertMaterial({
    map: surfaceTexture(),
  });
  private readonly matrix = new T.Matrix4();
  private readonly quaternion = new T.Quaternion();
  private readonly rotation = new T.Euler(0, 0, 0, "YXZ");
  private readonly position = new T.Vector3();
  private readonly scale = new T.Vector3();
  private readonly axis = new T.Vector3(0, 1, 0);
  private readonly color = new T.Color();
  private active: Project[] = [];
  private terrain?: Terrain | null;
  private sites: Site[] = [];
  private interrupted = new Map<number, number>();
  private cityId: string | undefined;
  private commissioned = new Set<number>();
  private urbanProfiles = new Map<number, RoadProfile>();
  private urbanWork = new Map<number, number[]>();
  private count = 0;
  private capacity = 2048;

  constructor(
    private scene: T.Scene,
    private size: number,
    private streets: Int32Array,
  ) {
    this.mesh = this.allocate();
  }

  private allocate() {
    const mesh = new T.InstancedMesh(
      this.geometry,
      this.material,
      this.capacity,
    );
    mesh.name = "construction-worksites";
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    return mesh;
  }

  set(
    projects: Project[],
    tick: number,
    terrain?: Terrain | null,
    sites: Site[] = [],
    commissioned: number[] = [],
    cityId?: string,
    urban?: UrbanState,
  ) {
    if (cityId !== this.cityId) this.interrupted.clear();
    this.cityId = cityId;
    this.active = projects.filter(
      (p) => p.status === "building" && p.start !== null && p.finish !== null,
    );
    const interrupted = new Map<number, number>();
    for (const project of this.active) {
      if (project.reason)
        interrupted.set(
          project.id,
          this.interrupted.get(project.id) ??
            Math.max(0, tick - (project.finish! - project.duration)),
        );
    }
    this.interrupted = interrupted;
    this.terrain = terrain;
    this.sites = sites;
    this.commissioned = new Set(commissioned);
    this.urbanProfiles.clear();
    this.urbanWork.clear();
    for (const street of urban?.streets ?? []) {
      this.urbanProfiles.set(street.id, {
        points: street.points,
        clearance: street.clearance,
        bridge: street.class === "bridge",
        allowed: true,
        floodplain: false,
      });
      if (street.commissioned) this.commissioned.add(street.id);
    }
    for (const work of [urban?.access_work, urban?.utility_work])
      for (const [id, roads] of Object.entries(work ?? {}))
        this.urbanWork.set(Number(id), roads);
    if (!this.active.length) this.mesh.count = 0;
  }

  private box: Part = (x, y, z, w, h, d, color, yaw = 0) => {
    if (w <= 0 || h <= 0 || d <= 0) return;
    if (this.count === this.capacity) {
      const previous = this.mesh;
      this.capacity *= 2;
      this.mesh = this.allocate();
      this.mesh.instanceMatrix.array.set(previous.instanceMatrix.array);
      if (previous.instanceColor) {
        this.mesh.setColorAt(0, this.color);
        this.mesh.instanceColor!.array.set(previous.instanceColor.array);
      }
      this.scene.remove(previous);
      previous.dispose();
    }
    this.position.set(x, y, z);
    this.scale.set(w, h, d);
    this.quaternion.setFromAxisAngle(this.axis, yaw);
    this.matrix.compose(this.position, this.quaternion, this.scale);
    this.mesh.setMatrixAt(this.count, this.matrix);
    this.mesh.setColorAt(this.count++, this.color.set(color));
  };

  private local(point: Point): Part {
    const cos = Math.cos(point.heading),
      sin = Math.sin(point.heading);
    return (x, y, z, w, h, d, color, yaw = 0) =>
      this.box(
        point.x + x * cos + z * sin,
        point.y + y,
        point.z - x * sin + z * cos,
        w,
        h,
        d,
        color,
        point.heading + yaw,
      );
  }

  // A diagonal steel brace uses its true three-dimensional orientation.
  private brace(a: T.Vector3, b: T.Vector3, thickness: number, color: number) {
    const direction = b.clone().sub(a);
    const length = direction.length();
    if (!length) return;
    // Reserve an instance through the normal capacity path, then replace its rotation.
    this.box(
      (a.x + b.x) / 2,
      (a.y + b.y) / 2,
      (a.z + b.z) / 2,
      thickness,
      length,
      thickness,
      color,
    );
    this.quaternion.setFromUnitVectors(this.axis, direction.normalize());
    this.matrix.compose(this.position, this.quaternion, this.scale);
    this.mesh.setMatrixAt(this.count - 1, this.matrix);
  }

  private worker(point: Point, motion: WorkerMotion, vest = orange) {
    const p = this.local({
      x: point.x + Math.sin(point.heading) * motion.distance,
      y: point.y,
      z: point.z + Math.cos(point.heading) * motion.distance,
      heading: point.heading + motion.turn,
    });
    p(0, 0.25, 0, 2.3, 0.45, 2.2, 0x786252);
    const stride = motion.stride;
    p(-0.42, 0.82, stride, 0.7, 1.25, 0.73, 0x354456);
    p(0.42, 0.82, -stride, 0.7, 1.25, 0.73, 0x354456);
    p(0, 1.85, 0, 1.65, 1.35, 1.05, vest);
    p(0, 1.62, 0, 1.72, 0.22, 1.11, safety);
    p(
      -1,
      1.83 + motion.work * 0.22,
      0.2 - stride + motion.work * 0.45,
      0.45,
      1.1,
      0.5,
      0xb98163,
    );
    p(1, 1.83, -0.2 + stride, 0.45, 1.1, 0.5, 0xb98163);
    p(0, 2.78, 0, 1, 0.65, 0.88, 0xd2a080);
    p(0, 3.15, 0, 1.4, 0.38, 1.2, gold);
    p(0, 3.36, 0, 1.06, 0.22, 0.95, gold);
  }

  private cone(point: Point) {
    const p = this.local(point);
    p(0, 0.12, 0, 1.8, 0.24, 1.8, rubber);
    p(0, 0.58, 0, 1.18, 0.7, 1.18, orange);
    p(0, 1.03, 0, 0.83, 0.2, 0.83, 0xf4e6cc);
    p(0, 1.43, 0, 0.5, 0.6, 0.5, orange);
  }

  private truck(point: Point, motion: ConstructionMotion["truck"]) {
    const p = this.local(point);
    p(0, 0.18, 0, 11.8, 0.3, 6, 0x786052);
    p(0, 1.45, 0, 10.2, 1.1, 4.9, darkSteel);
    for (const ax of [-3.45, 0.5, 3.4])
      for (const side of [-2.6, 2.6]) {
        p(ax, 1.2, side, 2, 2.25, 1.2, rubber);
        p(ax, 1.2, side * 1.19, 0.9, 0.95, 0.22, steel);
      }
    p(3.45, 2.85, 0, 3.1, 2.9, 4.7, 0xf2b34c);
    p(4.7, 3.35, 0, 0.22, 1.05, 3.75, glass);
    for (const side of [-2.38, 2.38]) {
      p(3.45, 3.25, side, 1.7, 1, 0.18, glass);
      p(4.98, 2.1, side * 0.8, 0.25, 0.42, 0.55, 0xffe5a8);
    }
    p(3.1, 4.38, 0, 2.8, 0.32, 4.85, 0xf7d080);
    p(3.2, 4.75, -1.55, 0.52, 0.45, 0.56, orange);
    // Tip the dump bed around its rear hinge while the truck is parked.
    const tilt = motion.unload * 0.42;
    const cos = Math.cos(tilt),
      sin = Math.sin(tilt);
    const bed: Part = (x, y, z, w, h, d, color) => {
      const dx = x + 4.9,
        dy = y - 2.3;
      p(
        -4.9 + dx * cos - dy * sin,
        2.3 + dx * sin + dy * cos,
        z,
        w,
        h,
        d,
        color,
      );
      this.rotation.set(0, point.heading, tilt);
      this.quaternion.setFromEuler(this.rotation);
      this.matrix.compose(this.position, this.quaternion, this.scale);
      this.mesh.setMatrixAt(this.count - 1, this.matrix);
    };
    bed(-1.85, 2.3, 0, 6.3, 0.7, 4.6, steel);
    for (const side of [-2.2, 2.2]) {
      bed(-1.85, 3.35, side, 6.3, 1.75, 0.42, 0xb16b3c);
      for (let i = 0; i < 3; i++)
        bed(-4 + i * 2.1, 3.25, side * 1.1, 0.27, 1.4, 0.3, gold);
    }
    bed(-4.9, 3.25, 0, 0.4, 1.65, 4.2, 0xb16b3c);
    if (motion.load > 0.015) {
      for (let i = 0; i < 5; i++) {
        const h = (0.75 + (i % 3) * 0.19) * motion.load;
        bed(
          -4.1 + i * 1.08,
          2.65 + h / 2,
          ((i % 2) - 0.5) * 0.75,
          1.15,
          h,
          3.3,
          gravel,
        );
      }
    }
  }

  private roller(point: Point) {
    const p = this.local(point);
    p(0, 0.15, 0, 8.5, 0.3, 5.9, 0x786052);
    p(-1.7, 1.65, 0, 4.6, 1.8, 4.6, orange);
    for (const side of [-2.3, 2.3]) {
      p(-2.6, 1.35, side, 2.5, 2.6, 1.35, rubber);
      p(-2.6, 1.35, side * 1.26, 1.15, 1.15, 0.23, steel);
    }
    p(2.55, 1.6, 0, 3.4, 3.05, 5.1, steel);
    p(2.55, 2.65, 0, 2.25, 1.05, 4.8, 0x9195a0);
    p(0.5, 2.65, 0, 3, 0.7, 4.35, gold);
    for (const side of [-1.8, 1.8])
      p(-0.9, 3.8, side, 0.35, 2.4, 0.36, darkSteel);
    p(-0.9, 5, 0, 3.4, 0.4, 4.6, gold);
    p(-0.3, 3.55, 0, 1.3, 1.6, 1.5, glass);
  }

  private excavator(point: Point, motion: ConstructionMotion["excavator"]) {
    point = { ...point, heading: point.heading + motion.swing };
    const p = this.local(point);
    p(0, 0.15, 0, 8.4, 0.28, 6.25, 0x786052);
    for (const side of [-2.15, 2.15]) {
      p(0, 0.93, side, 7.7, 1.75, 1.55, darkSteel);
      for (let i = 0; i < 5; i++)
        p(-3 + i * 1.5, 0.92, side * 1.35, 0.25, 1.25, 0.16, steel);
    }
    p(-0.8, 2.4, 0, 5.6, 1.65, 4.35, orange);
    p(-2.25, 3.35, 0, 2.6, 0.65, 4.2, gold);
    p(0.8, 3.5, -0.9, 2.65, 2.65, 2.5, gold);
    p(2.05, 3.82, -0.9, 0.22, 1.25, 1.95, glass);
    p(0.75, 3.82, -2.2, 1.75, 1.25, 0.2, glass);
    const toWorld = (x: number, y: number, z: number) =>
      new T.Vector3(
        point.x + Math.cos(point.heading) * x + Math.sin(point.heading) * z,
        point.y + y,
        point.z - Math.sin(point.heading) * x + Math.cos(point.heading) * z,
      );
    const lift = motion.lift;
    const base = toWorld(1.6, 3.2, 1.2),
      elbow = toWorld(4.6, 6.15 + lift, 1.2),
      tip = toWorld(7.5, 2.1 + lift, 1.2);
    this.brace(base, elbow, 0.95, gold);
    this.brace(elbow, tip, 0.8, orange);
    this.brace(
      toWorld(2.2, 2.8, 1.2),
      toWorld(4.1, 5.2 + lift, 1.2),
      0.32,
      steel,
    );
    p(7.5, 1.65 + lift, 1.2, 2.7, 1.15, 2.8, darkSteel);
    for (let tooth = -1; tooth <= 1; tooth++)
      p(8.75, 1.05 + lift, 1.2 + tooth * 0.85, 0.65, 0.35, 0.34, steel);
  }

  private crane(
    x: number,
    y: number,
    z: number,
    height: number,
    motion: ConstructionMotion["crane"],
  ) {
    this.box(x, y + 0.5, z, 6.4, 1, 6.4, concrete);
    const top = y + height;
    const tower = 1.25;
    // Four structural uprights and cross bracing, not a solid mast.
    for (const dx of [-tower, tower])
      for (const dz of [-tower, tower])
        this.box(x + dx, y + height / 2, z + dz, 0.55, height, 0.55, gold);
    for (let h = 0; h < height; h += 4) {
      const low = y + h,
        high = Math.min(top, low + 4);
      for (const side of [-tower, tower]) {
        this.box(x, high, z + side, 2.6, 0.42, 0.4, steel);
        this.box(x + side, high, z, 0.4, 0.42, 2.6, steel);
        this.brace(
          new T.Vector3(x - tower, low, z + side),
          new T.Vector3(x + tower, high, z + side),
          0.34,
          orange,
        );
        this.brace(
          new T.Vector3(x + side, low, z - tower),
          new T.Vector3(x + side, high, z + tower),
          0.34,
          orange,
        );
      }
    }
    const angle = motion.angle;
    const p = this.local({ x, y: top, z, heading: angle });
    p(0, 0.45, 0, 3.8, 0.85, 3.8, darkSteel);
    p(1.1, 1.85, -1.6, 2.65, 2.45, 2.35, orange);
    p(2.35, 2.07, -1.6, 0.15, 1.2, 1.75, glass);
    p(-9.1, 0.3, 0, 5.7, 3, 4.3, concrete);
    for (let i = 0; i < 3; i++)
      p(-11.1 + i * 1.75, 1.9, 0, 0.22, 0.25, 4.4, steel);
    for (const side of [-0.85, 0.85]) {
      p(5.5, 3, side, 31, 0.48, 0.48, gold);
      p(5.5, 0.65, side, 31, 0.48, 0.48, orange);
    }
    // Diagonal truss along the jib, with a trolley and suspended load.
    const point = (a: number, h: number, side: number) =>
      new T.Vector3(
        x + a * Math.cos(angle) + side * Math.sin(angle),
        top + h,
        z - a * Math.sin(angle) + side * Math.cos(angle),
      );
    for (let i = -9; i < 20; i += 3) {
      for (const side of [-0.85, 0.85])
        this.brace(point(i, 0.65, side), point(i + 3, 3, side), 0.36, gold);
      p(i, 1.8, 0, 0.35, 2.3, 0.35, orange);
    }
    p(-0.2, 5.9, 0, 0.65, 5.6, 0.65, steel);
    this.brace(point(0, 8.3, 0), point(18, 3.2, 0), 0.18, darkSteel);
    this.brace(point(0, 8.3, 0), point(-9, 3.2, 0), 0.18, darkSteel);
    const trolley = motion.trolley;
    const line = Math.max(4, height * motion.hoist);
    p(trolley, 0.1, 0, 2, 0.65, 2.15, darkSteel);
    p(trolley, -line / 2, 0, 0.18, line, 0.18, darkSteel);
    p(trolley, -line, 0, 1.25, 0.65, 0.72, orange);
    if (motion.carrying) {
      p(trolley, -line - 0.95, 0, 2.7, 1.15, 2.1, timber);
      p(trolley, -line - 0.95, 0, 0.22, 1.22, 2.18, safety);
    }
  }

  private building(
    project: Project,
    point: Point,
    progress: number,
    motion: ConstructionMotion,
  ) {
    const p = this.local(point);
    const floors = Math.min(7, Math.max(1, project.levels));
    const prep = progress < 0.17;
    const siteHeight = point.y;
    p(0, 0.12, 0, 35.5, 0.24, 35.5, soil);
    for (let x = -14; x <= 14; x += 7)
      for (const z of [-17.6, 17.6]) {
        p(x, 1.35, z, 0.45, 2.7, 0.5, steel);
        p(x + 2.5, 1.75, z, 5.3, 0.23, 0.35, timber);
      }
    for (const side of [-17.6, 17.6])
      for (let z = -14; z <= 14; z += 7) {
        p(side, 1.35, z, 0.45, 2.7, 0.5, steel);
        if (side < 0 || z > 0) p(side, 1.75, z + 2.5, 0.35, 0.23, 5.3, timber);
      }
    p(-10, 0.4, 12, 8, 0.8, 5.8, timber);
    for (let i = 0; i < 4; i++)
      p(-13 + i * 1.65, 1.05, 12, 1.4, 0.55, 5.2, concrete);
    p(11.8, 0.52, -13, 5.4, 1.05, 5.2, gravel);
    p(12.1, 1.35, -13, 4.1, 0.6, 4.15, gravel);
    for (const dx of [-14, 14])
      this.cone({
        x: point.x + dx,
        y: siteHeight,
        z: point.z + 16.2,
        heading: 0,
      });
    if (prep) {
      p(-2, 0.23, -1, 25, 0.45, 24, 0x785749);
      for (let i = -10; i <= 10; i += 5) p(i, 0.5, -1, 0.4, 0.4, 23, steel);
      this.excavator(
        {
          x: point.x - 6 + motion.excavator.travel * 2,
          y: siteHeight,
          z: point.z + 2,
          heading: 0,
        },
        motion.excavator,
      );
    } else {
      p(-1, 0.52, -1, 27, 1.05, 26, concrete);
      const structure =
        T.MathUtils.clamp((progress - 0.12) / 0.73, 0, 1) * floors;
      const builtFloors = Math.ceil(structure);
      for (let floor = 0; floor < builtFloors; floor++) {
        const base = 1 + floor * 6.2;
        const fill = T.MathUtils.clamp(structure - floor, 0, 1);
        const h = Math.max(2.4, fill * 5.8);
        for (const x of [-12, 0, 12])
          for (const z of [-12, 0, 12])
            p(x - 1, base + h / 2, z - 1, 1.3, h, 1.3, concrete);
        // Rebar cages extend from the unfinished column tops.
        if (fill < 0.85)
          for (const cx of [-12, 0, 12])
            for (const cz of [-12, 12]) {
              p(cx - 1.23, base + h + 0.75, cz - 1.23, 0.19, 1.5, 0.19, steel);
              p(cx - 0.77, base + h + 0.75, cz - 0.77, 0.19, 1.5, 0.19, steel);
            }
        if (fill > 0.25) {
          const wall =
            project.work === "housing"
              ? 0xb18c70
              : project.work === "employment"
                ? 0x879ba1
                : 0x98918a;
          const wallHeight = (fill - 0.25) * 5.7;
          for (const x of [-8, 4]) {
            p(x, base + wallHeight / 2, -13, 5, wallHeight, 0.7, wall);
            p(x, base + wallHeight / 2, 11, 4.3, wallHeight, 0.7, wall);
          }
          p(-13, base + wallHeight / 2, -6.5, 0.75, wallHeight, 7.8, wall);
          if (fill > 0.8) {
            p(11, base + wallHeight / 2, -6.5, 0.75, wallHeight, 7.8, wall);
            p(-1, base + h, -1, 26, 0.55, 25.5, concrete);
            // The unfinished floor leaves open windows and exposed slab edges.
            p(-1, base + h + 0.25, -13.75, 26, 0.45, 0.7, steel);
            p(-1, base + h + 0.25, 11.75, 26, 0.45, 0.7, steel);
            for (const window of [-9, 3]) {
              p(window, base + 2.85, -13.4, 2.1, 1.5, 0.12, darkSteel);
              p(window - 0.93, base + 2.85, -13.5, 0.23, 1.6, 0.18, steel);
            }
          }
        }
      }
      const scaffoldHeight = Math.max(5, builtFloors * 6.2 + 1);
      for (const edge of [-14.5, 14.5])
        for (let z = -12; z <= 12; z += 8) {
          p(edge, scaffoldHeight / 2, z, 0.48, scaffoldHeight, 0.48, steel);
          for (let h = 3.5; h < scaffoldHeight; h += 5.8) {
            p(edge, h, z + 3.4, 0.43, 0.48, 7.3, timber);
            p(edge * 0.96, h - 1.2, z + 3.4, 1.8, 0.28, 7.3, timber);
          }
        }
      for (let h = 1; h < scaffoldHeight - 1; h += 5.8) {
        this.brace(
          new T.Vector3(point.x - 14.5, siteHeight + h, point.z - 12),
          new T.Vector3(
            point.x - 14.5,
            siteHeight + Math.min(h + 5.8, scaffoldHeight),
            point.z - 4,
          ),
          0.32,
          steel,
        );
      }
      this.crane(
        point.x + 14.5,
        siteHeight,
        point.z - 14.5,
        Math.max(18, floors * 6.2 + 13),
        motion.crane,
      );
    }
    const truckPosition = this.local({ ...point, heading: 0 });
    // A material truck shuttles from the entrance to the storage area.
    this.truck(
      {
        x: point.x + 7 - motion.truck.travel * 8,
        y: siteHeight,
        z: point.z + 15,
        heading: Math.PI,
      },
      motion.truck,
    );
    this.worker(
      {
        x: point.x - 11,
        y: siteHeight,
        z: point.z + 5,
        heading: Math.PI / 2,
      },
      motion.workers[0],
    );
    this.worker(
      { x: point.x + 9, y: siteHeight, z: point.z - 7, heading: 0 },
      motion.workers[1],
      gold,
    );
    // Site office and roof vent.
    truckPosition(-11.9, 2, -14.1, 7, 3.5, 4.6, 0xa6a5a0);
    truckPosition(-11.9, 3.9, -14.1, 7.5, 0.4, 5.2, 0x687886);
    truckPosition(-11.9, 2.4, -11.7, 2.1, 1.2, 0.2, glass);
  }

  private solarSite(
    point: Point,
    progress: number,
    motion: ConstructionMotion,
  ) {
    const p = this.local(point);
    p(0, 0.17, 0, 35, 0.34, 35, gravel);
    for (const z of [-10, 1, 12]) {
      for (const x of [-12, -4, 4, 12]) {
        const index = Math.round((z + 10) / 11) * 4 + Math.round((x + 12) / 8);
        if (index > Math.floor(progress * 14)) continue;
        p(x, 1, z, 0.75, 1.8, 0.75, steel);
        p(x, 1.95, z, 6.6, 0.55, 7.9, darkSteel);
        if (index < Math.floor(progress * 12)) {
          for (let panel = 0; panel < 3; panel++)
            p(
              x - 2.15 + panel * 2.15,
              2.4,
              z,
              1.95,
              0.35,
              7.5,
              panel % 2 ? 0x3b6289 : 0x2d4e77,
            );
          for (const seam of [-2.5, 0, 2.5])
            p(x, 2.59, z + seam, 6.1, 0.13, 0.15, 0x879eb1);
        }
      }
    }
    p(-13, 1.8, -15, 5.5, 3.6, 3.6, 0x8d8d92);
    p(-13, 3.75, -15, 5.8, 0.3, 3.9, steel);
    this.truck(
      {
        ...point,
        x: point.x + 9 - motion.truck.travel * 7,
        z: point.z + 16,
        heading: Math.PI,
      },
      motion.truck,
    );
    this.worker(
      { ...point, x: point.x - 4, z: point.z + 10 },
      motion.workers[0],
    );
    this.worker(
      { ...point, x: point.x + 12, z: point.z - 7 },
      motion.workers[1],
    );
  }

  private parkSite(point: Point, progress: number, motion: ConstructionMotion) {
    const p = this.local(point);
    p(0, 0.18, 0, 35, 0.36, 35, soil);
    p(0, 0.42, 0, 5, 0.45, 33 * progress, 0xd9be92);
    p(0, 0.41, 0, 32 * progress, 0.45, 4, 0xd9be92);
    for (let i = 0; i < 4; i++) {
      const x = i % 2 === 0 ? -10 : 10,
        z = i < 2 ? -10 : 10;
      if (progress < 0.16 + i * 0.17) continue;
      p(x, 0.32, z, 13, 0.46, 12, 0x7b8a59);
      if (progress > 0.38 + i * 0.15) {
        p(x, 2.15, z, 1.4, 3.7, 1.4, timber);
        p(x, 4.75, z, 4.7, 3.2, 4.7, 0xcb8094);
        p(x - 1.3, 5.8, z + 0.8, 3.8, 2.2, 3.3, 0xeaa3ae);
      }
    }
    this.excavator(
      {
        ...point,
        x: point.x - 10 + motion.excavator.travel * 2,
        z: point.z + 4,
      },
      motion.excavator,
    );
    this.worker(
      { ...point, x: point.x + 8, z: point.z + 9 },
      motion.workers[0],
    );
    this.truck(
      {
        ...point,
        x: point.x + 8 - motion.truck.travel * 7,
        z: point.z - 15,
        heading: Math.PI,
      },
      motion.truck,
    );
  }

  private sample(
    profile: RoadProfile | undefined,
    id: number,
    t: number,
  ): Point {
    if (profile) {
      const [a, c, b] = profile.points;
      const u = 1 - t;
      const dx = 2 * (u * (c[0] - a[0]) + t * (b[0] - c[0]));
      const dz = 2 * (u * (c[1] - a[1]) + t * (b[1] - c[1]));
      return {
        x: u * u * a[0] + 2 * t * u * c[0] + t * t * b[0],
        y: profile.clearance * Math.min(1, t * 4, (1 - t) * 4) + 0.5,
        z: u * u * a[1] + 2 * t * u * c[1] + t * t * b[1],
        heading: -Math.atan2(dz, dx),
      };
    }
    const [a, b, c, d] = this.streets.subarray(id * 5, id * 5 + 4);
    return {
      x: T.MathUtils.lerp(a, c, t),
      y: 2.05,
      z: T.MathUtils.lerp(b, d, t),
      heading: -Math.atan2(d - b, c - a),
    };
  }

  private strip(
    profile: RoadProfile | undefined,
    id: number,
    from: number,
    to: number,
    width: number,
    color: number,
    height = 0.5,
  ) {
    if (to <= from) return;
    const sections = profile ? Math.max(1, Math.ceil((to - from) * 12)) : 1;
    for (let section = 0; section < sections; section++) {
      const a = this.sample(
        profile,
        id,
        T.MathUtils.lerp(from, to, section / sections),
      );
      const b = this.sample(
        profile,
        id,
        T.MathUtils.lerp(from, to, (section + 1) / sections),
      );
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      const middle = this.sample(
        profile,
        id,
        T.MathUtils.lerp(from, to, (section + 0.5) / sections),
      );
      const grade = Math.atan2(b.y - a.y, length);
      this.box(
        middle.x,
        (a.y + b.y) / 2 + height / 2,
        middle.z,
        Math.hypot(length, b.y - a.y) + 0.5,
        height,
        width,
        color,
        middle.heading,
      );
      if (grade) {
        this.rotation.set(0, middle.heading, grade);
        this.quaternion.setFromEuler(this.rotation);
        this.matrix.compose(this.position, this.quaternion, this.scale);
        this.mesh.setMatrixAt(this.count - 1, this.matrix);
      }
    }
  }

  private road(
    project: Project,
    progress: number,
    motion: ConstructionMotion,
    visible: (p: Point) => boolean,
  ) {
    const routes = project.corridor
      ? [-1]
      : (this.urbanWork.get(project.id) ?? project.roads);
    if (!routes.length) return;
    const roadWork = [
      "access",
      "urban_access",
      "urban_upgrade",
      "streetscape",
      "transport",
      "corridor",
    ].includes(project.work);
    const front = Math.min(
      routes.length - 1,
      Math.floor(progress * routes.length),
    );
    const localProgress = progress * routes.length - front;
    for (let index = 0; index < routes.length; index++) {
      const id = routes[index],
        profile =
          project.corridor?.profile ??
          this.urbanProfiles.get(id) ??
          this.terrain?.roads[id];
      if (!visible(this.sample(profile, id, 0.5))) continue;
      // The roadbed, aggregate and paved section are separate physical stages.
      if (
        roadWork &&
        (!this.commissioned.has(id) || project.work === "urban_upgrade" || project.work === "streetscape") &&
        index <= front
      ) {
        const amount = index < front ? 1 : localProgress;
        if (profile?.bridge) {
          for (const t of [0.26, 0.5, 0.74]) {
            if (t > Math.max(0.2, amount + 0.2)) continue;
            const pier = this.sample(profile, id, t);
            this.box(
              pier.x,
              pier.y / 2,
              pier.z,
              4.6,
              pier.y,
              5.8,
              concrete,
              pier.heading,
            );
            this.box(
              pier.x,
              pier.y - 0.35,
              pier.z,
              6.1,
              0.7,
              12.4,
              steel,
              pier.heading,
            );
          }
        }
        this.strip(
          profile,
          id,
          0,
          Math.min(1, amount * 2.7 + 0.1),
          14.8,
          profile?.bridge ? steel : soil,
        );
        this.strip(
          profile,
          id,
          0,
          Math.min(1, Math.max(0, amount * 2.3 - 0.32)),
          14,
          profile?.bridge ? concrete : gravel,
          0.72,
        );
        const paved = Math.min(1, Math.max(0, amount * 2.4 - 1.35));
        this.strip(profile, id, 0, paved, 14, asphalt, 0.95);
        for (let t = 0.07; t < paved - 0.05; t += 0.17)
          this.strip(profile, id, t, t + 0.05, 0.64, safety, 1.02);
      }
      if (index !== front) continue;
      const bridge = roadWork && profile?.bridge;
      const t = bridge ? 0.025 : 0.28 + 0.19 * motion.excavator.travel;
      const workPoint = this.sample(profile, id, t);
      workPoint.y += 0.85;
      if (roadWork) {
        this.excavator(workPoint, motion.excavator);
        const roller = this.sample(
          profile,
          id,
          bridge ? 0.94 : 0.62 + 0.24 * motion.roller,
        );
        roller.y += 0.85;
        this.roller(roller);
        if (profile?.bridge) {
          const bank = this.sample(profile, id, 0.04);
          this.crane(
            bank.x + 9,
            bank.y,
            bank.z + 8,
            profile.clearance + 18,
            motion.crane,
          );
        }
      } else {
        // Utility / recovery teams open an excavation beside the route.
        const p = this.local(workPoint);
        p(0, 0.15, 3.8, 12, 0.4, 4, soil);
        p(
          0,
          0.55,
          3.8,
          10,
          0.75,
          1.25,
          project.work === "power" ? orange : 0x5b9cbc,
        );
        this.excavator(workPoint, motion.excavator);
      }
      const truck = this.sample(
        profile,
        id,
        bridge ? 0.02 : 0.08 + 0.12 * motion.truck.travel,
      );
      truck.y += 0.9;
      this.truck(truck, motion.truck);
      for (const side of [-1, 1]) {
        const p = this.sample(profile, id, bridge ? 0.06 : 0.62);
        p.x += Math.sin(p.heading) * side * 8;
        p.z += Math.cos(p.heading) * side * 8;
        p.y += 0.6;
        this.worker(p, motion.workers[side < 0 ? 0 : 1]);
        p.x += Math.cos(p.heading) * 5;
        p.z -= Math.sin(p.heading) * 5;
        this.cone(p);
      }
    }
  }

  update(tick: number, x: number, z: number, radius: number) {
    if (!this.active.length) {
      this.mesh.count = 0;
      return { activeCrews: 0, roadCrews: 0, buildingCrews: 0, parts: 0 };
    }
    this.count = 0;
    let activeCrews = 0,
      roadCrews = 0,
      buildingCrews = 0;
    const visible = (p: Point) =>
      Math.abs(p.x - x) < radius && Math.abs(p.z - z) < radius;
    for (const project of this.active) {
      const elapsed =
        this.interrupted.get(project.id) ??
        Math.max(0, tick - (project.finish! - project.duration));
      const progress = T.MathUtils.clamp(
        elapsed / Math.max(1, project.duration),
        0,
        0.999,
      );
      if (
        (project.roads.length ||
          project.corridor ||
          this.urbanWork.has(project.id)) &&
        project.work !== "bus"
      ) {
        roadCrews++;
        this.road(
          project,
          progress,
          constructionMotion(elapsed, project.id, project.site ?? -1, true),
          visible,
        );
      }
      if (project.site !== null) {
        const [a, b] = coords(project.site, this.size);
        const cell = this.terrain?.cells[project.site];
        const site = {
          x: (a + 0.5) * pitch,
          z: (b + 0.5) * pitch,
          y:
            this.sites[project.site]?.kind >= 0
              ? 1.4
              : cell
                ? Math.max(1.4, cell.elevation * 0.8 + 0.45)
                : 1.4,
          heading: 0,
        };
        buildingCrews++;
        if (visible(site)) {
          const motion = constructionMotion(elapsed, project.id, project.site);
          if (project.kind === 6) this.solarSite(site, progress, motion);
          else if (project.work === "park")
            this.parkSite(site, progress, motion);
          else if (
            project.kind !== null &&
            !["repair", "recovery", "grade"].includes(project.work)
          )
            this.building(project, site, progress, motion);
          else {
            this.excavator(
              { ...site, x: site.x + motion.excavator.travel * 2 },
              motion.excavator,
            );
            this.truck(
              {
                ...site,
                x: site.x - 12 + motion.truck.travel * 7,
                z: site.z + 9,
              },
              motion.truck,
            );
            this.worker({ ...site, z: site.z - 7 }, motion.workers[0]);
          }
        }
      }
      if (!project.reason) activeCrews++;
    }
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    return { activeCrews, roadCrews, buildingCrews, parts: this.count };
  }
}
