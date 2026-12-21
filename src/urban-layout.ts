import * as T from "three";
import { themePalette } from "./theme.ts";
import { pavingColor, roadFinishColor } from "./surface-materials.ts";
import type { Area } from "./planning";
import type { Family, ManagedCity, Proposal } from "./management";

export const layoutStyles = [
  ["classic_grid", "Classic grid"],
  ["cross", "Cross · Civic axis"],
  ["linear_transit_spine", "Linear transit spine"],
  ["polycentric", "Polycentric hubs"],
  ["staggered_brick_grid", "Staggered brick grid"],
  ["superblocks", "Superblocks"],
  ["concentric_squares", "Concentric squares"],
  ["ladder_avenues", "Ladder avenues"],
  ["green_finger", "Green finger plan"],
  ["diagonal_boulevards", "Diagonal boulevards"],
  ["bagua", "Bagua · Octagonal rings"],
  ["hexagonal_honeycomb", "Hexagonal honeycomb"],
  ["rotated_diamond_grid", "Rotated diamond grid"],
  ["triangular_mesh", "Triangular mesh"],
  ["herringbone", "Herringbone"],
  ["octagon_square_lattice", "Octagon-square lattice"],
  ["star_citadel", "Star citadel"],
  ["rotational_pinwheel", "Rotational pinwheel"],
  ["trident_avenues", "Trident avenues"],
  ["fishbone", "Fishbone"],
  ["ring_radial", "Ring & radial"],
  ["garden_city", "Garden city"],
  ["radial_fan", "Radial fan"],
  ["spiral_boulevard", "Spiral boulevard"],
  ["twin_rings", "Twin rings"],
  ["crescent", "Crescent city"],
  ["braided_corridors", "Braided corridors"],
  ["waterfront", "Waterfront"],
  ["organic", "Organic terrain-following"],
  ["canal_city", "Canal city"],
  ["archipelago", "Archipelago"],
  ["hillside_terraces", "Hillside terraces"],
  ["canyon", "Canyon settlements"],
  ["crater_habitat", "Crater habitat"],
  ["spaceport_industrial_spine", "Spaceport industrial spine"],
  ["hybrid", "Hybrid master plan"],
] as const;

export type LayoutStyle = (typeof layoutStyles)[number][0];
export type ExpansionMode =
  | "district"
  | "directional"
  | "continuation"
  | "ring"
  | "corridor"
  | "satellite"
  | "infill"
  | "redevelopment"
  | "demolition";
export type LayoutSettings = {
  style: string;
  seed: number;
  block_size: number;
  rotation: number;
  variants: number;
  expansion?: ExpansionMode;
  master?: number | null;
  anchor?: Point | null;
  inner?: [number, number, number, number] | null;
  hybrid?: [string, string] | null;
  selected_seed?: number | null;
};
export type ExpansionSuggestion = { area: Area; settings: LayoutSettings };
type Point = [number, number];
export type UrbanStreet = {
  id: number;
  endpoints: [number, number];
  points: [Point, Point, Point];
  class: "arterial" | "collector" | "local" | "bridge";
  clearance: number;
  project: number;
  commissioned: boolean;
};
export type UrbanParcel = {
  site: number;
  frontage: number;
  entrance: number;
  polygon: Point[];
  yaw: number;
};
export type UrbanBlueprint = {
  nodes: Point[];
  streets: UrbanStreet[];
  parcels: UrbanParcel[];
  reserved: number[];
  dependencies: number[];
  blocks: { polygon: Point[]; streets: number[]; project: number }[];
};
export type MasterEntry = {
  id: number;
  area: Area;
  settings: LayoutSettings;
  family: Family;
  roads: number[];
  streets: UrbanStreet[];
  reserved: number[];
};
export type UrbanState = {
  sandbox: boolean;
  survey: "river" | "canals" | "archipelago" | "hillside" | "canyon" | "crater";
  nodes: Point[];
  streets: UrbanStreet[];
  closed: number[];
  parcels: Record<string, UrbanParcel>;
  blocks: { polygon: Point[]; streets: number[]; project: number }[];
  districts: {
    plan: number;
    area: Area;
    style: string;
    seed: number;
    block_size: number;
    rotation: number;
    reserved: number[];
    parcels: number[];
  }[];
  future: MasterEntry[];
  access_work: Record<string, number[]>;
  utility_work: Record<string, number[]>;
  revision: number;
};
export type LayoutCandidate = {
  seed: number;
  style: LayoutStyle;
  roads: number[];
  new_roads: number;
  proposal: Proposal;
  geometry?: UrbanBlueprint;
};

const thumbnailPainters = new WeakMap<HTMLCanvasElement, () => void>();

export function repaintThemeThumbnails() {
  for (const canvas of document.querySelectorAll<HTMLCanvasElement>(".layout-variant canvas"))
    thumbnailPainters.get(canvas)?.();
}

/** Draw the actual assessed alignments at a shared extents and scale. */
export function layoutThumbnail(
  candidate: LayoutCandidate,
  streets: Int32Array,
  existing: ReadonlySet<number>,
) {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 80;
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("2d")!;
  const points = candidate.proposal.directive.area.polygon;
  const minX = Math.min(...points.map((p) => p[0]));
  const minZ = Math.min(...points.map((p) => p[1]));
  const maxX = Math.max(...points.map((p) => p[0]));
  const maxZ = Math.max(...points.map((p) => p[1]));
  const scale = Math.min(
    116 / Math.max(1, maxX - minX),
    68 / Math.max(1, maxZ - minZ),
  );
  const project = (x: number, z: number) =>
    [
      64 + (x - (maxX + minX) / 2) * scale,
      40 + (z - (maxZ + minZ) / 2) * scale,
    ] as const;
  const draw = (id: number, color: string) => {
    const [a, b, c, d] = streets.subarray(id * 5, id * 5 + 4);
    if (a === undefined || c === undefined) return;
    context.strokeStyle = color;
    context.beginPath();
    context.moveTo(...project(a, b));
    context.lineTo(...project(c, d));
    context.stroke();
  };
  const proposed = new Set(candidate.roads);
  for (const work of candidate.proposal.projects) {
    if (work.work === "access" || work.work === "transport") {
      for (const road of work.roads) proposed.add(road);
    }
  }
  const paint = () => {
    const ui = themePalette();
    context.fillStyle = ui.panel;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.lineWidth = 2;
    for (const road of existing) draw(road, ui.border);
    for (const road of proposed)
      draw(road, existing.has(road) ? ui.muted : ui.selection);
    for (const road of candidate.geometry?.streets ?? []) {
      context.strokeStyle = ui.selection;
      context.lineWidth = road.class === "arterial" ? 3 : 1.5;
      context.beginPath();
      context.moveTo(...project(...road.points[0]));
      context.lineTo(...project(...road.points[2]));
      context.stroke();
    }
  };
  thumbnailPainters.set(canvas, paint);
  paint();
  return canvas;
}

/** The same approved geometry is shown throughout preview and construction. */
export class UrbanOverlay {
  private group = new T.Group();
  private key = "";
  constructor(scene: T.Scene) {
    scene.add(this.group);
  }
  set(
    city?: ManagedCity,
    candidate?: LayoutCandidate,
    showMaster = true,
    grid?: Int32Array,
    body = "terra",
  ) {
    const ui = themePalette();
    const statuses = new Map(
      city?.plans.flatMap((plan) =>
        plan.projects.map((p) => [p.id, p.status] as const),
      ) ?? [],
    );
    const key = JSON.stringify([
      ui.id,
      city?.id,
      city?.urban?.revision,
      city?.streetscape?.roads,
      body,
      city?.urban?.districts.map((d) => [
        d.style,
        d.seed,
        d.rotation,
        d.block_size,
      ]),
      city?.urban?.streets.map((s) => [s.id, statuses.get(s.project)]),
      candidate?.geometry,
      showMaster,
    ]);
    if (this.key === key) return;
    this.key = key;
    for (const object of this.group.children.slice()) {
      const mesh = object as T.Mesh;
      mesh.geometry.dispose();
      (mesh.material as T.Material).dispose();
      this.group.remove(mesh);
    }
    const buckets = new Map<
      T.ColorRepresentation,
      { a: Point; b: Point; width: number; height: number; endHeight: number }[]
    >();
    const add = (
      a: Point,
      b: Point,
      width: number,
      height: number,
      color: T.ColorRepresentation,
      endHeight = height,
    ) => {
      const list = buckets.get(color) ?? [];
      list.push({ a, b, width, height, endHeight });
      buckets.set(color, list);
    };
    const draw = (street: UrbanStreet, color: T.ColorRepresentation, built: boolean) => {
      const a = street.points[0],
        b = street.points[2];
      const width =
        street.class === "arterial"
          ? 22
          : street.class === "collector" || street.class === "bridge"
            ? 17
            : 13;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const point = (t: number): Point => [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
      ];
      const elevation = (t: number) =>
        3 + street.clearance * Math.min(1, 4 * t, 4 * (1 - t));
      const sections = street.clearance ? [0, 0.25, 0.75, 1] : [0, 1];
      for (let i = 1; i < sections.length; i++) {
        const from = sections[i - 1],
          to = sections[i];
        add(
          point(from),
          point(to),
          built ? width : 5,
          elevation(from),
          color,
          elevation(to),
        );
      }
      if (built) {
        const finish = city?.streetscape?.roads[street.id] ?? 0;
        if (finish && length > 16) {
          const walk = finish >= 2 ? 3 : 2;
          const shift = width / 2 - walk / 2;
          for (const side of [-1, 1]) {
            const offset = (t: number): Point => {
              const [x,z] = point(t);
              return [x - side*(b[1]-a[1])/length*shift,z + side*(b[0]-a[0])/length*shift];
            };
            for (let i = 1; i < sections.length; i++) {
              const from = Math.max(6 / length, sections[i-1]);
              const to = Math.min(1 - 6 / length, sections[i]);
              if (from < to) add(offset(from), offset(to), walk, elevation(from)+0.45, pavingColor(body, finish), elevation(to)+0.45);
            }
          }
        }
        for (let t = 8; t + 5 < length; t += 16) {
          const from = t / length,
            to = (t + 5) / length;
          add(
            point(from),
            point(to),
            0.8,
            elevation(from) + 0.8,
            0xffc57c,
            elevation(to) + 0.8,
          );
        }
      }
    };
    for (const street of city?.urban?.streets ?? []) {
      const status = statuses.get(street.project);
      if (status === "cancelled") continue;
      draw(
        street,
        street.commissioned
          ? city?.urban?.closed?.includes(street.id)
            ? 0x783d46
            : roadFinishColor(city?.streetscape?.roads[street.id] ?? 0)
          : status === "building"
            ? ui.construction
            : status === "blocked"
              ? ui.danger
              : ui.selection,
        street.commissioned,
      );
    }
    for (const road of candidate?.geometry?.streets ?? [])
      draw(road, ui.selection, false);
    if (showMaster) {
      const dashed = (a: Point, b: Point) => {
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const point = (t: number): Point => [
          a[0] + ((b[0] - a[0]) * t) / length,
          a[1] + ((b[1] - a[1]) * t) / length,
        ];
        for (let t = 0; t < length; t += 22)
          add(point(t), point(Math.min(length, t + 12)), 3, 4, ui.masterPlan);
      };
      for (const future of city?.urban?.future ?? []) {
        for (const street of future.streets)
          dashed(street.points[0], street.points[2]);
        for (const id of future.roads) {
          const [a, b, c, d] = grid?.subarray(id * 5, id * 5 + 4) ?? [];
          if (a !== undefined && c !== undefined) dashed([a, b], [c, d]);
        }
      }
    }
    for (const [color, segments] of buckets) {
      const mesh = new T.InstancedMesh(
        new T.BoxGeometry(1, 1, 1),
        new T.MeshBasicMaterial({ color }),
        segments.length,
      );
      const matrix = new T.Matrix4(),
        rotation = new T.Quaternion(),
        axis = new T.Vector3(1, 0, 0),
        direction = new T.Vector3();
      segments.forEach(({ a, b, width, height, endHeight }, i) => {
        direction.set(b[0] - a[0], endHeight - height, b[1] - a[1]);
        const length = direction.length();
        rotation.setFromUnitVectors(axis, direction.normalize());
        matrix.compose(
          new T.Vector3(
            (a[0] + b[0]) / 2,
            (height + endHeight) / 2,
            (a[1] + b[1]) / 2,
          ),
          rotation,
          new T.Vector3(length + 0.8, 0.8, width),
        );
        mesh.setMatrixAt(i, matrix);
      });
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    for (const parcel of candidate?.geometry?.parcels ?? []) {
      const shape = new T.Shape(
        parcel.polygon.map(([x, z]) => new T.Vector2(x, -z)),
      );
      const mesh = new T.Mesh(
        new T.ShapeGeometry(shape),
        new T.MeshBasicMaterial({
          color: ui.zone.residential,
          transparent: true,
          opacity: 0.2,
          depthWrite: false,
          side: T.DoubleSide,
        }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 2.8;
      this.group.add(mesh);
    }
  }
}
