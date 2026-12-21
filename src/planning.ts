import * as T from "three";
import { themePalette } from "./theme.ts";
import { coords, pitch, type Lot } from "./world.ts";
import { architectureStyles, type ArchitectureStyle } from "./architectures.ts";

export type Point = [number, number];
export type Area = { id: string; name: string; polygon: Point[] };
export type PlanningState = {
  cityId: string;
  areas: Area[];
  selected: string | null;
  undeveloped: boolean;
  architectureStyles?: Record<string, ArchitectureStyle>;
};

export function rectangle(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): Point[] {
  return [
    [x1, z1],
    [x2, z1],
    [x2, z2],
    [x1, z2],
  ];
}
export function contains(polygon: Point[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i];
    const [c, d] = polygon[j];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a)
      inside = !inside;
  }
  return inside;
}
export function clipToGrid(polygon: Point[], size: number): Point[] {
  const low = (1 - size / 2) * pitch,
    high = low + size * pitch;
  for (const [axis, limit, sign] of [
    [0, low, 1],
    [0, high, -1],
    [1, low, 1],
    [1, high, -1],
  ]) {
    const output: Point[] = [];
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[(i + polygon.length - 1) % polygon.length];
      const b = polygon[i];
      const aIn = (a[axis] - limit) * sign >= 0;
      const bIn = (b[axis] - limit) * sign >= 0;
      if (aIn !== bIn) {
        const t = (limit - a[axis]) / (b[axis] - a[axis]);
        output.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      if (bIn) output.push(b);
    }
    polygon = output;
  }
  return polygon;
}

export function validPolygon(points: Point[]) {
  if (
    points.length < 3 ||
    points.length > 128 ||
    new Set(points.map((p) => p.join(","))).size !== points.length
  )
    return false;
  const cross = (a: Point, b: Point, c: Point) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    area += a[0] * b[1] - a[1] * b[0];
    for (let j = i + 2; j < points.length; j++) {
      if (i === 0 && j === points.length - 1) continue;
      const c = points[j],
        d = points[(j + 1) % points.length];
      if (
        cross(a, b, c) * cross(a, b, d) < 0 &&
        cross(c, d, a) * cross(c, d, b) < 0
      )
        return false;
    }
  }
  return Math.abs(area) >= 1;
}
export function areaLots(area: Area, size: number) {
  return Array.from({ length: size * size }, (_, id) => id).filter((id) => {
    const [x, z] = coords(id, size);
    return contains(area.polygon, (x + 0.5) * pitch, (z + 0.5) * pitch);
  });
}
export function districts(size: number): Area[] {
  const low = (1 - size / 2) * pitch;
  const high = low + size * pitch;
  const middle = (low + high) / 2;
  return [
    {
      id: "harbor",
      name: "Harbor",
      polygon: rectangle(low, low, middle, middle),
    },
    {
      id: "prism",
      name: "Prism District",
      polygon: rectangle(middle, low, high, middle),
    },
    {
      id: "old-town",
      name: "Old Town",
      polygon: rectangle(low, middle, middle, high),
    },
    {
      id: "south-bank",
      name: "South Bank",
      polygon: rectangle(middle, middle, high, high),
    },
  ];
}
export function initialPlanning(
  size: number,
  undeveloped: boolean,
): PlanningState {
  return {
    cityId: crypto.randomUUID(),
    areas: undeveloped ? [] : districts(size),
    selected: null,
    undeveloped,
  };
}
export function validPlanning(value: PlanningState, size: number) {
  const limit = size * pitch;
  return Boolean(
    value &&
    typeof value.cityId === "string" &&
    typeof value.undeveloped === "boolean" &&
    Array.isArray(value.areas) &&
    value.areas.length <= 1000 &&
    new Set(value.areas.map((a) => a.id)).size === value.areas.length &&
    value.areas.every(
      (a) =>
        typeof a.id === "string" &&
        typeof a.name === "string" &&
        a.name.length <= 100 &&
        Array.isArray(a.polygon) &&
        a.polygon.length >= 3 &&
        a.polygon.length <= 128 &&
        a.polygon.every(
          (p) =>
            Array.isArray(p) &&
            p.length === 2 &&
            p.every((n) => Number.isFinite(n) && Math.abs(n) <= limit),
        ) &&
        validPolygon(a.polygon),
    ) &&
    (value.architectureStyles === undefined ||
      (typeof value.architectureStyles === "object" &&
       value.architectureStyles !== null &&
       !Array.isArray(value.architectureStyles) &&
       Object.entries(value.architectureStyles).length <= 1000 &&
       Object.entries(value.architectureStyles).every(([id, style]) =>
         id.length <= 256 && architectureStyles.includes(style)))) &&
    (value.selected === null ||
      value.areas.some((a) => a.id === value.selected)),
  );
}
export function areaMetrics(
  area: Area,
  size: number,
  lots: Lot[],
  people?: Uint32Array,
) {
  const ids = areaLots(area, size);
  return {
    plots: ids.length,
    undeveloped: ids.filter((id) => lots[id].kind < 0).length,
    residential: ids.filter((id) => [0, 5, 19, 25].includes(lots[id].kind))
      .length,
    residents: ids.reduce((sum, id) => sum + (people?.[2 * id] ?? 0), 0),
    jobs: ids.reduce((sum, id) => sum + (people?.[2 * id + 1] ?? 0), 0),
  };
}

export class AreaOverlay {
  private group = new T.Group();
  constructor(scene: T.Scene) {
    scene.add(this.group);
  }
  set(polygon: Point[] | undefined, draft = false) {
    for (const object of this.group.children.slice()) {
      const mesh = object as T.Mesh;
      mesh.geometry.dispose();
      (mesh.material as T.Material).dispose();
      this.group.remove(object);
    }
    if (!polygon || polygon.length === 0) return;
    const ui = themePalette();
    const color = draft ? ui.accent : ui.selection;
    const vertices = polygon.map(([x, z]) => new T.Vector2(x, -z));
    if (polygon.length >= 3 && validPolygon(polygon)) {
      const fill = new T.Mesh(
        new T.ShapeGeometry(new T.Shape(vertices)),
        new T.MeshBasicMaterial({
          color,
          opacity: 0.13,
          depthTest: false,
          transparent: true,
          depthWrite: false,
          side: T.DoubleSide,
        }),
      );
      fill.rotation.x = -Math.PI / 2;
      fill.position.y = 1.5;
      this.group.add(fill);
    }
    const line = new T.LineLoop(
      new T.BufferGeometry().setFromPoints(
        polygon.map(([x, z]) => new T.Vector3(x, 2, z)),
      ),
      new T.LineBasicMaterial({
        color,
        depthTest: false,
        transparent: true,
        opacity: 0.95,
      }),
    );
    line.renderOrder = 120;
    this.group.add(line);
    for (let i = 0; i < polygon.length; i++) {
      const [x, z] = polygon[i];
      const [nx, nz] = polygon[(i + 1) % polygon.length];
      if (polygon.length > 1) {
        const length = Math.hypot(nx - x, nz - z);
        const edge = new T.Mesh(
          new T.PlaneGeometry(length, 2.2),
          new T.MeshBasicMaterial({
            color,
            depthTest: false,
            depthWrite: false,
            side: T.DoubleSide,
          }),
        );
        edge.rotation.set(-Math.PI / 2, 0, Math.atan2(z - nz, nx - x));
        edge.position.set((x + nx) / 2, 2.1, (z + nz) / 2);
        edge.renderOrder = 121;
        this.group.add(edge);
      }
      if (draft) {
        const handle = new T.Mesh(
          new T.PlaneGeometry(5, 5),
          new T.MeshBasicMaterial({
            color,
            depthTest: false,
            side: T.DoubleSide,
          }),
        );
        handle.rotation.x = -Math.PI / 2;
        handle.position.set(x, 2.2, z);
        handle.renderOrder = 122;
        this.group.add(handle);
      }
    }
  }
}
