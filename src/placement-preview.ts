import * as T from "three";
import { themePalette } from "./theme.ts";
import { contains, type Area } from "./planning.ts";
import { coords, pitch } from "./world.ts";
import type { Family, ManagedCity } from "./management";
import type { Terrain } from "./terrain";

export type PlacementMode = "zones" | "roads";
export type PlacementTile = { id: number; reason: string | null };

function center(id: number, size: number): [number, number] {
  const [x, z] = coords(id, size);
  return [(x + 0.5) * pitch, (z + 0.5) * pitch];
}

export function placementRules(
  city: ManagedCity,
  area: Area,
  size: number,
  streets: Int32Array,
  family: Family,
  target: number,
  roadMode: number,
) {
  // Match the city assessor's parcel reservation rules, including completed
  // grading/repair projects and the right-of-way of surveyed corridors.
  const reserved = new Set<number>(
    city.urban?.districts.flatMap((d) => d.reserved) ?? [],
  );
  const repairing = new Set<number>();
  const recovering = new Set<number>();
  const plannedRoads = new Set<number>();
  const serviced = new Set(city.serviced);
  const flooded = new Set(city.terrain?.flooded ?? []);
  const closed = new Set(city.terrain?.closed ?? []);
  for (const plan of city.plans)
    for (const project of plan.projects) {
      if (project.status === "cancelled") continue;
      for (const id of project.corridor?.reserved ?? []) reserved.add(id);
      if (
        project.site !== null &&
        (project.status !== "complete" ||
          !["grade", "recovery", "repair"].includes(project.work))
      )
        reserved.add(project.site);
      if (project.status === "complete") continue;
      if (project.site !== null && project.work === "repair")
        repairing.add(project.site);
      if (project.site !== null && project.work === "recovery")
        recovering.add(project.site);
      if (project.work === "access" || project.work === "transport")
        for (const id of project.roads) plannedRoads.add(id);
    }
  const plotInside = (id: number) =>
    id >= 0 &&
    id < city.sites.length &&
    contains(area.polygon, ...center(id, size));
  const roadInside = (id: number) => {
    if (id < 0 || id >= streets.length / 5) return false;
    const [a, b, c, d] = streets.subarray(id * 5, id * 5 + 4);
    return contains(area.polygon, (a + c) / 2, (b + d) / 2);
  };

  function plotReason(id: number): string | null {
    if (!plotInside(id))
      return area.id === "free-placement"
        ? "Outside city map"
        : "Outside selected district";
    const site = city.sites[id];
    if (family === "repair") {
      if (site.kind < 0) return "No building here";
      if (site.condition >= 100) return "Building is in good condition";
      return repairing.has(id) ? "Repair already scheduled" : null;
    }
    if (family === "recovery") {
      if (!flooded.has(id)) return "No flood damage here";
      return recovering.has(id) ? "Recovery already scheduled" : null;
    }
    if (site.kind >= 0) return "Plot already occupied";
    if (site.locked) return "Reserved or protected land";
    if (reserved.has(id)) return "Construction already planned";
    const cell = city.terrain?.cells[id];
    if (cell?.water) return "Water";
    if (cell?.protected) return "Protected land";
    if (flooded.has(id)) return "Flood recovery required";
    if (family === "grade" && cell) {
      if (cell.floodplain) return "Preserve the floodplain";
      if (target < 1 || target > 9) return "Choose elevation from 1 to 9 m";
      const delta = Math.abs(cell.elevation - target);
      if (!delta) return "Already at target elevation";
      if (delta > 4) return "Cut or fill exceeds 4 m";
      const x = id % size,
        z = Math.floor(id / size);
      const neighbors = [
        x > 0 ? id - 1 : -1,
        x < size - 1 ? id + 1 : -1,
        z > 0 ? id - size : -1,
        z < size - 1 ? id + size : -1,
      ];
      if (
        neighbors.some(
          (other) =>
            other >= 0 &&
            !city.terrain!.cells[other].water &&
            Math.abs(city.terrain!.cells[other].elevation - target) > 4,
        )
      )
        return "Adjacent slope would be too steep";
    }
    return null;
  }

  function roadReason(id: number): string | null {
    if (id < 0) return "Move over a street alignment";
    if (!roadInside(id))
      return area.id === "free-placement"
        ? "Outside city map"
        : "Outside selected district";
    const profile = city.terrain?.roads[id];
    if (profile && !profile.allowed)
      return "Water crossing or protected alignment";
    if (closed.has(id)) return "Road closed by flooding";
    if (family === "transport") {
      if (plannedRoads.has(id)) return "Street already planned";
      if (
        (!city.greenfield || serviced.has(id)) &&
        city.road_modes[id] === roadMode
      )
        return "Street already has this layout";
    }
    if (family === "transit" && city.greenfield && !serviced.has(id))
      return "Bus service needs a commissioned street";
    return null;
  }

  return { plotInside, roadInside, plotReason, roadReason };
}


// A separate lightweight layer keeps eligibility and the mouse footprint
// independent of committed projects and their construction animations.
export class PlacementOverlay {
  private cells: T.InstancedMesh;
  private hover: T.Mesh;
  private outline: T.LineSegments;
  private blocked: T.LineSegments;
  private matrix = new T.Matrix4();
  private color = new T.Color();
  private hoverKey = "";
  private terrain?: Terrain | null;
  private readonly size: number;
  private readonly streets: Int32Array;

  constructor(scene: T.Scene, size: number, streets: Int32Array) {
    this.size = size;
    this.streets = streets;
    this.cells = new T.InstancedMesh(
      new T.BoxGeometry(1, 0.12, 1),
      new T.MeshBasicMaterial({
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
      Math.max(size * size, streets.length / 5),
    );
    this.cells.count = 0;
    this.cells.frustumCulled = false;
    this.cells.renderOrder = 6;
    this.hover = new T.Mesh(
      new T.BufferGeometry(),
      new T.MeshBasicMaterial({
        transparent: true,
        opacity: 0.43,
        depthWrite: false,
        depthTest: false,
        side: T.DoubleSide,
      }),
    );
    this.outline = new T.LineSegments(
      new T.BufferGeometry(),
      new T.LineBasicMaterial({ depthTest: false, depthWrite: false }),
    );
    this.blocked = new T.LineSegments(
      new T.BufferGeometry(),
      new T.LineBasicMaterial({
        color: themePalette().danger,
        depthTest: false,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    this.blocked.renderOrder = 7;
    this.blocked.visible = false;
    this.hover.renderOrder = 100;
    this.outline.renderOrder = 101;
    this.hover.visible = this.outline.visible = false;
    scene.add(this.cells, this.blocked, this.hover, this.outline);
  }

  private height(id: number) {
    return Math.max(2.8, (this.terrain?.cells[id]?.elevation ?? 0) * 0.8 + 1.3);
  }

  private roadPoint(id: number, t: number) {
    const profile = this.terrain?.roads[id];
    if (profile?.allowed) {
      const [a, c, b] = profile.points,
        u = 1 - t;
      return new T.Vector3(
        u * u * a[0] + 2 * t * u * c[0] + t * t * b[0],
        profile.clearance * Math.min(1, t * 4, (1 - t) * 4) + 3.2,
        u * u * a[1] + 2 * t * u * c[1] + t * t * b[1],
      );
    }
    const [a, b, c, d] = this.streets.subarray(id * 5, id * 5 + 4);
    return new T.Vector3(a + (c - a) * t, 3.3, b + (d - b) * t);
  }

  set(mode: PlacementMode, tiles: PlacementTile[], terrain?: Terrain | null) {
    const ui = themePalette();
    this.terrain = terrain;
    this.cells.count = 0;
    this.hideHover();
    const blocked: number[] = [];
    for (const tile of tiles) {
      if (mode === "zones") {
        const [x, z] = center(tile.id, this.size);
        this.matrix
          .makeScale(39, 1, 39)
          .setPosition(x, this.height(tile.id), z);
      } else {
        const a = this.roadPoint(tile.id, 0),
          b = this.roadPoint(tile.id, 1),
          mid = this.roadPoint(tile.id, 0.5);
        const angle = -Math.atan2(b.z - a.z, b.x - a.x);
        this.matrix
          .makeRotationY(angle)
          .scale(new T.Vector3(Math.hypot(b.x - a.x, b.z - a.z), 1, 7))
          .setPosition(mid);
      }
      if (tile.reason) {
        const point = new T.Vector3().setFromMatrixPosition(this.matrix);
        const { x, y, z } = point;
        const r = mode === "zones" ? 10 : 5;
        blocked.push(
          x - r,
          y + 0.4,
          z - r,
          x + r,
          y + 0.4,
          z + r,
          x - r,
          y + 0.4,
          z + r,
          x + r,
          y + 0.4,
          z - r,
        );
      }
      this.cells.setMatrixAt(this.cells.count, this.matrix);
      this.cells.setColorAt(
        this.cells.count++,
        this.color.set(tile.reason ? ui.danger : ui.success),
      );
    }
    this.blocked.geometry.dispose();
    this.blocked.geometry = new T.BufferGeometry();
    this.blocked.geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(blocked, 3),
    );
    this.blocked.visible = blocked.length > 0;
    this.cells.instanceMatrix.needsUpdate = true;
    if (this.cells.instanceColor) this.cells.instanceColor.needsUpdate = true;
  }

  show(mode: PlacementMode, id: number, reason: string | null, plotIds?: number[]) {
    if (id < 0) {
      this.hideHover();
      return;
    }
    const key = `${mode}/${id}/${reason ?? ""}/${plotIds?.join(",") ?? ""}`;
    if (this.hoverKey === key) return;
    this.hoverKey = key;
    const vertices: number[] = [],
      lines: number[] = [];
    const quad = (a: T.Vector3, b: T.Vector3, c: T.Vector3, d: T.Vector3) => {
      vertices.push(
        ...a.toArray(),
        ...b.toArray(),
        ...c.toArray(),
        ...a.toArray(),
        ...c.toArray(),
        ...d.toArray(),
      );
      lines.push(
        ...a.toArray(),
        ...b.toArray(),
        ...b.toArray(),
        ...c.toArray(),
        ...c.toArray(),
        ...d.toArray(),
        ...d.toArray(),
        ...a.toArray(),
      );
    };
    if (mode === "zones") {
      for (const plot of plotIds?.length ? plotIds : [id]) {
        const [x, z] = center(plot, this.size),
          y = this.height(plot) + 0.3,
          r = 21.3;
        quad(
          new T.Vector3(x - r, y, z - r),
          new T.Vector3(x + r, y, z - r),
          new T.Vector3(x + r, y, z + r),
          new T.Vector3(x - r, y, z + r),
        );
      }
    } else {
      const steps = this.terrain?.roads[id]?.allowed ? 10 : 1;
      for (let i = 0; i < steps; i++) {
        const a = this.roadPoint(id, i / steps),
          b = this.roadPoint(id, (i + 1) / steps);
        const offset = new T.Vector3(-(b.z - a.z), 0, b.x - a.x)
          .normalize()
          .multiplyScalar(7);
        quad(
          a.clone().add(offset),
          b.clone().add(offset),
          b.clone().sub(offset),
          a.clone().sub(offset),
        );
      }
    }
    this.hover.geometry.dispose();
    this.outline.geometry.dispose();
    this.hover.geometry = new T.BufferGeometry();
    this.hover.geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(vertices, 3),
    );
    this.outline.geometry = new T.BufferGeometry();
    this.outline.geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(lines, 3),
    );
    const ui = themePalette();
    const color = reason ? ui.danger : ui.success;
    (this.hover.material as T.MeshBasicMaterial).color.set(color);
    (this.outline.material as T.LineBasicMaterial).color.set(color);
    this.hover.visible = this.outline.visible = true;
  }

  hideHover() {
    this.hoverKey = "";
    this.hover.visible = this.outline.visible = false;
  }

  clear() {
    this.cells.count = 0;
    this.blocked.visible = false;
    this.hideHover();
  }
}

export function maintenanceRangePlots(site: number, size: number, radius: number) {
  if (site < 0 || site >= size * size || radius < 0) return [];
  const plots: number[] = [];
  const x = site % size, z = Math.floor(site / size);
  for (let row = Math.max(0, z - radius); row <= Math.min(size - 1, z + radius); row++)
    for (let col = Math.max(0, x - radius); col <= Math.min(size - 1, x + radius); col++)
      if (Math.abs(x - col) + Math.abs(z - row) <= radius) plots.push(row * size + col);
  return plots;
}

// A local service area is independent of the buildability preview. The outline
// stays at the maximum radius while the inner cells identify connected plots.
export class MaintenanceRangeOverlay {
  private tiles: T.InstancedMesh;
  private boundary: T.LineSegments;
  private key = "";
  private terrain?: Terrain | null;
  private readonly size: number;

  constructor(scene: T.Scene, size: number) {
    this.size = size;
    this.tiles = new T.InstancedMesh(
      new T.PlaneGeometry(pitch - 2, pitch - 2).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ transparent: true, opacity: 0.31, depthWrite: false, side: T.DoubleSide }),
      size * size,
    );
    this.tiles.count = 0;
    this.tiles.frustumCulled = false;
    this.tiles.renderOrder = 8;
    this.boundary = new T.LineSegments(new T.BufferGeometry(),
      new T.LineBasicMaterial({ depthTest: false, depthWrite: false, transparent: true, opacity: 0.9 }));
    this.boundary.visible = false;
    this.boundary.renderOrder = 99;
    scene.add(this.tiles, this.boundary);
  }

  show(site: number, radius: number, terrain?: Terrain | null, connected?: readonly number[]) {
    const ui = themePalette();
    const key = [site, radius, connected?.join(",") ?? "preview", ui.service.maintenance, ui.selection].join("/");
    if (key === this.key && terrain === this.terrain) return this.tiles.count;
    this.key = key;
    this.terrain = terrain;
    const plots = maintenanceRangePlots(site, this.size, radius);
    const included = new Set(plots);
    const connectedPlots = connected && new Set(connected);
    const matrix = new T.Matrix4(), color = new T.Color();
    const outline: number[] = [];
    this.tiles.count = 0;
    for (const plot of plots) {
      const col = plot % this.size, row = Math.floor(plot / this.size);
      const [x, z] = center(plot, this.size);
      const y = Math.max(3.5, (terrain?.cells[plot]?.elevation ?? 0) * 0.8 + 2);
      const r = pitch / 2;
      matrix.makeTranslation(x, y, z);
      this.tiles.setMatrixAt(this.tiles.count, matrix);
      this.tiles.setColorAt(this.tiles.count++, color.set(connectedPlots?.has(plot) ? ui.selection : ui.service.maintenance));
      if (col === 0 || !included.has(plot - 1)) outline.push(x-r, y+0.2, z-r, x-r, y+0.2, z+r);
      if (col === this.size-1 || !included.has(plot + 1)) outline.push(x+r, y+0.2, z-r, x+r, y+0.2, z+r);
      if (row === 0 || !included.has(plot - this.size)) outline.push(x-r, y+0.2, z-r, x+r, y+0.2, z-r);
      if (row === this.size-1 || !included.has(plot + this.size)) outline.push(x-r, y+0.2, z+r, x+r, y+0.2, z+r);
    }
    this.tiles.instanceMatrix.needsUpdate = true;
    if (this.tiles.instanceColor) this.tiles.instanceColor.needsUpdate = true;
    this.boundary.geometry.dispose();
    this.boundary.geometry = new T.BufferGeometry();
    this.boundary.geometry.setAttribute("position", new T.Float32BufferAttribute(outline, 3));
    (this.boundary.material as T.LineBasicMaterial).color.set(ui.service.maintenance);
    this.boundary.visible = plots.length > 0;
    return plots.length;
  }

  clear() {
    this.key = "";
    this.tiles.count = 0;
    this.boundary.visible = false;
  }
}
