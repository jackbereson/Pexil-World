import * as T from "three";
import type { StationExterior } from "../campaign";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Atlas scale is deliberately exaggerated for visibility, but the structure
// spans only a small fraction of Terra's diameter at system scale.
export const stationAtlasScale = 0.045;
const palette = {
  hull: 0xb8c5ce,
  white: 0xe3ded1,
  shadow: 0x71818c,
  alloy: 0x8b9da9,
  dark: 0x263341,
  black: 0x14232e,
  copper: 0xc9874d,
  gold: 0xe0b379,
  teal: 0x4abdcf,
  glass: 0x23677d,
  solar: 0x2c558b,
  solarLight: 0x386ba5,
};

type Vec = [number, number, number];
type Lamp = {
  mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
  color: number;
  phase: number;
};

class OrbitalStation extends T.Mesh<T.BufferGeometry, T.MeshLambertMaterial> {
  private lightStep = -1;
  private readonly lamps: Lamp[];

  constructor(geometry: T.BufferGeometry, lamps: Lamp[]) {
    super(geometry, new T.MeshLambertMaterial({ vertexColors: true }));
    this.lamps = lamps;
    for (const lamp of lamps) this.add(lamp.mesh);
    geometry.computeBoundingSphere();
  }

  // Navigation lamps are presentation-only and flash even while inspecting a
  // paused city. Changing the phase only requests a redraw when a lamp changes.
  updateLights(milliseconds: number, reducedMotion: boolean) {
    const step = reducedMotion ? -2 : Math.floor(milliseconds / 420) % 6;
    if (this.lightStep === step) return false;
    this.lightStep = step;
    for (const lamp of this.lamps) {
      const active = reducedMotion || (step + lamp.phase) % 6 < 2;
      lamp.mesh.material.color.setHex(active ? lamp.color : 0x293944);
    }
    return true;
  }
}

export function orbitalStation(
  scale: number,
  center: T.Vector3,
  layout?: StationExterior | null,
) {
  const parts: T.BufferGeometry[] = [];
  const lampParts = new Map<
    string,
    { color: number; phase: number; geometry: T.BufferGeometry[] }
  >();
  const p = palette;
  function add(geometry: T.BufferGeometry, color: number, at: Vec = [0, 0, 0]) {
    const tint = new T.Color(color);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
    geometry.translate(...at);
    parts.push(geometry);
  }
  function box(at: Vec, size: Vec, color: number) {
    add(new T.BoxGeometry(...size), color, at);
  }
  function cylinder(
    at: Vec,
    radius: number,
    length: number,
    color: number,
    axis: "x" | "y" | "z" = "z",
    sides = 12,
    top = radius,
  ) {
    const geometry = new T.CylinderGeometry(top, radius, length, sides);
    if (axis === "z") geometry.rotateX(Math.PI / 2);
    else if (axis === "x") geometry.rotateZ(-Math.PI / 2);
    add(geometry, color, at);
  }
  function bar(a: Vec, b: Vec, width: number, color: number, round = false) {
    const from = new T.Vector3(...a),
      to = new T.Vector3(...b);
    const direction = to.clone().sub(from),
      length = direction.length();
    const geometry = round
      ? new T.CylinderGeometry(width / 2, width / 2, length, 6)
      : new T.BoxGeometry(width, length, width);
    geometry.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        direction.normalize(),
      ),
    );
    const midpoint = from.add(to).multiplyScalar(0.5);
    add(geometry, color, [midpoint.x, midpoint.y, midpoint.z]);
  }
  function pipe(points: Vec[], diameter: number, color: number) {
    for (let i = 1; i < points.length; i++) {
      bar(points[i - 1], points[i], diameter, color, true);
      if (i < points.length - 1)
        add(new T.SphereGeometry(diameter * 0.52, 6, 4), color, points[i]);
    }
  }
  function lamp(at: Vec, color: number, phase: number, width = 0.07) {
    box(
      [at[0], at[1] - 0.035, at[2]],
      [width * 1.35, 0.06, width * 1.35],
      p.dark,
    );
    const key = `${color}:${phase}`;
    let group = lampParts.get(key);
    if (!group) {
      group = { color, phase, geometry: [] };
      lampParts.set(key, group);
    }
    group.geometry.push(
      new T.BoxGeometry(width, 0.053, width).translate(...at),
    );
  }

  function module(
    x: number,
    z: number,
    length: number,
    radius: number,
    type: "habitat" | "lab" | "service",
  ) {
    const bodyColor = type === "service" ? p.shadow : p.white;
    cylinder([x, 0, z], radius, length, bodyColor);
    for (const sign of [-1, 1]) {
      const end = z + sign * (length / 2 - 0.035);
      cylinder([x, 0, end], radius * 1.04, 0.075, p.alloy);
      cylinder(
        [x, 0, z + sign * (length / 2 + 0.055)],
        radius * 0.82,
        0.11,
        p.shadow,
      );
      cylinder(
        [x, 0, z + sign * (length / 2 + 0.14)],
        radius * 0.54,
        0.13,
        p.dark,
      );
    }
    // Raised ribs, insulation panels and handrails on the pressure hull.
    for (let i = -1; i <= 1; i++)
      cylinder([x, 0, z + i * length * 0.26], radius * 1.015, 0.025, p.alloy);
    for (const sign of [-1, 1]) {
      box(
        [x + sign * radius * 0.84, radius * 0.43, z],
        [0.07, 0.08, length * 0.79],
        p.dark,
      );
      for (let k = 0; k < 4; k++) {
        const along = z + (k - 1.5) * length * 0.19;
        box(
          [x + sign * radius * 0.86, radius * 0.45, along],
          [0.078, 0.075, length * 0.13],
          type === "service" ? p.copper : p.teal,
        );
        box(
          [x + sign * radius * 0.7, -radius * 0.67, along],
          [0.09, 0.075, length * 0.15],
          p.shadow,
        );
      }
      pipe(
        [
          [x + sign * radius * 0.64, radius * 0.77, z - length * 0.42],
          [x + sign * radius * 0.64, radius * 0.83, z + length * 0.42],
        ],
        0.026,
        p.copper,
      );
    }
    if (type === "habitat") {
      box([x, radius * 0.99, z], [radius * 0.8, 0.095, length * 0.67], p.dark);
      for (let k = 0; k < 4; k++)
        box(
          [x, radius * 1.09, z + (k - 1.5) * length * 0.155],
          [radius * 0.66, 0.035, length * 0.115],
          k % 2 ? p.glass : p.teal,
        );
    } else {
      box([x, radius, z], [radius * 0.85, 0.105, length * 0.62], p.shadow);
      for (let k = 0; k < 5; k++)
        box(
          [x, radius + 0.064, z + (k - 2) * length * 0.12],
          [radius * 0.7, 0.035, 0.035],
          p.white,
        );
    }
  }

  function dockingPort(at: Vec, axis: "x" | "z", sign: number, radius: number) {
    const along = (d: number): Vec =>
      axis === "x"
        ? [at[0] + sign * d, at[1], at[2]]
        : [at[0], at[1], at[2] + sign * d];
    cylinder(along(0), radius * 0.74, 0.28, p.shadow, axis);
    cylinder(along(0.15), radius, 0.1, p.copper, axis);
    cylinder(along(0.23), radius * 0.9, 0.1, p.white, axis);
    cylinder(along(0.29), radius * 0.65, 0.045, p.dark, axis);
    cylinder(along(0.32), radius * 0.45, 0.026, p.black, axis);
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4,
        pos = along(0.285);
      pos[1] += Math.sin(angle) * radius * 0.76;
      pos[axis === "x" ? 2 : 0] += Math.cos(angle) * radius * 0.76;
      box(pos, [0.045, 0.045, 0.045], p.gold);
    }
    const top = along(0.12);
    top[1] += radius * 1.03;
    lamp(top, 0x64f4cf, 2, 0.065);
  }

  if (layout) {
    // The exterior and build editor share deck cells and pressure-hull bounds.
    // The atlas uses one fixed conversion for every deck and later extension.
    const unit = 0.04;
    const detail = scale >= 0.1;
    const position = (x: number, z: number, y: number): Vec => [
      x * unit,
      y,
      (z + 76) * unit,
    ];
    const solid = (
      rect: [number, number, number, number],
      y: number,
      height: number,
      tint: number,
    ) => {
      const [x, z, w, h] = rect;
      box(
        position(x + w / 2, z + h / 2, y),
        [w * unit, height, h * unit],
        tint,
      );
    };
    for (const level of layout.levels) {
      const y = level.index * 0.68;
      // Merge overlapping passage footprints into non-overlapping rows,
      // preserving vacuum in the ring's four openings.
      const occupied = new Map<number, Set<number>>();
      for (const rect of [[-8, -8, 16, 16], ...level.passages] as [
        number,
        number,
        number,
        number,
      ][]) {
        const [x, z, w, h] = rect;
        for (let j = z; j < z + h; j++) {
          let row = occupied.get(j);
          if (!row) occupied.set(j, (row = new Set()));
          for (let i = x; i < x + w; i++) row.add(i);
        }
      }
      for (const h of level.hulls) {
        const [x, z, w, d] = h.rect;
        for (let j = z; j < z + d; j++)
          for (let i = x; i < x + w; i++) occupied.get(j)?.delete(i);
      }
      // Fuse identical runs on adjacent rows into rectangular roof sections.
      // This keeps the whole station cheap to render even at system scale.
      const active = new Map<string, [number, number, number, number]>();
      const finishRun = (rect: [number, number, number, number]) => {
        solid(rect, y, 0.25, level.ready ? p.alloy : p.dark);
        if (!detail || !level.ready) return;
        const [x, z, w, h] = rect;
        const horizontal = w >= h;
        const longer = Math.max(w, h),
          shorter = Math.min(w, h);
        const along = (length: number, lateral: number, height: number) =>
          horizontal
            ? position(x + length, z + lateral, height)
            : position(x + lateral, z + length, height);
        if (shorter < 3 || longer < 3) return;
        solid(
          [x + 0.08, z + 0.08, w - 0.16, h - 0.16],
          y + 0.133,
          0.025,
          level.safe ? p.white : p.copper,
        );
        for (const edge of [0.32, shorter - 0.32]) {
          bar(
            along(0.3, edge, y + 0.15),
            along(longer - 0.3, edge, y + 0.15),
            0.022,
            p.dark,
            true,
          );
          bar(
            along(0.3, edge, y + 0.19),
            along(longer - 0.3, edge, y + 0.19),
            0.014,
            p.copper,
            true,
          );
        }
        for (let i = 3; i < longer - 1; i += 6) {
          box(
            along(i, shorter / 2, y + 0.16),
            horizontal
              ? [0.033, 0.035, shorter * unit]
              : [shorter * unit, 0.035, 0.033],
            p.alloy,
          );
          box(
            along(i, shorter / 2, y + 0.185),
            [0.055, 0.027, 0.06],
            level.safe ? p.teal : p.copper,
          );
        }
      };
      for (const z of [...occupied.keys()].sort((a, b) => a - b)) {
        const sorted = [...occupied.get(z)!].sort((a, b) => a - b);
        const present = new Set<string>();
        for (let i = 0; i < sorted.length;) {
          const start = sorted[i];
          let end = start + 1;
          i++;
          while (i < sorted.length && sorted[i] === end) {
            end++;
            i++;
          }
          const key = `${start}/${end}`;
          present.add(key);
          const previous = active.get(key);
          if (previous && previous[1] + previous[3] === z) previous[3]++;
          else {
            if (previous) finishRun(previous);
            active.set(key, [start, z, end - start, 1]);
          }
        }
        for (const [key, rect] of active)
          if (!present.has(key)) {
            finishRun(rect);
            active.delete(key);
          }
      }
      for (const rect of active.values()) finishRun(rect);
      const structures: [
        [number, number, number, number],
        ...Array<[number, number, number, number]>,
      ] = [
        [-8, -8, 16, 16],
        ...level.passages,
        ...level.hulls.map((h) => h.rect),
      ];
      const intersects = (
        a: [number, number, number, number],
        b: [number, number, number, number],
      ) =>
        a[0] < b[0] + b[2] &&
        b[0] < a[0] + a[2] &&
        a[1] < b[1] + b[3] &&
        b[1] < a[1] + a[3];
      for (const hull of level.hulls) {
        const [x, z, w, h] = hull.rect;
        const xc = x + w / 2,
          zc = z + h / 2;
        const tint = hull.ready ? (level.safe ? p.white : p.copper) : p.dark;
        solid(hull.rect, y, 0.34, tint);
        const longitudinal = hull.axis === 0 ? w : h;
        const width = hull.axis === 0 ? h : w;
        const at = (along: number, across: number, height: number) =>
          hull.axis === 0
            ? position(x + along, z + across, height)
            : position(x + across, z + along, height);
        if (detail) {
          solid(
            [x + 0.45, z + 0.45, w - 0.9, h - 0.9],
            y + 0.19,
            0.055,
            hull.ready ? p.alloy : p.shadow,
          );
          solid(
            [x + 1.55, z + 1.55, w - 3.1, h - 3.1],
            y + 0.24,
            0.045,
            hull.ready ? p.hull : p.dark,
          );
          const windowTint = hull.ready
            ? level.safe
              ? p.glass
              : 0x9a4430
            : p.shadow;
          for (const edge of [0.22, width - 0.22]) {
            box(
              at(longitudinal / 2, edge, y + 0.025),
              hull.axis === 0
                ? [longitudinal * unit - 0.045, 0.12, 0.026]
                : [0.026, 0.12, longitudinal * unit - 0.045],
              p.dark,
            );
            for (let i = 2; i < longitudinal - 1; i += 3) {
              box(
                at(i, edge, y + 0.035),
                hull.axis === 0 ? [0.075, 0.07, 0.033] : [0.033, 0.07, 0.075],
                windowTint,
              );
              box(
                at(i, edge, y + 0.095),
                hull.axis === 0 ? [0.075, 0.018, 0.033] : [0.033, 0.018, 0.075],
                p.copper,
              );
            }
            bar(
              at(0.8, edge, y + 0.205),
              at(longitudinal - 0.8, edge, y + 0.205),
              0.023,
              p.alloy,
              true,
            );
          }
          for (let i = 1; i < longitudinal; i += 4) {
            box(
              at(i, width / 2, y + 0.265),
              hull.axis === 0
                ? [0.035, 0.055, (width - 2) * unit]
                : [(width - 2) * unit, 0.055, 0.035],
              hull.ready ? p.copper : p.gold,
            );
            box(at(i, width * 0.28, y + 0.293), [0.085, 0.035, 0.07], p.shadow);
            box(
              at(i, width * 0.72, y + 0.293),
              [0.075, 0.04, 0.075],
              hull.ready ? p.glass : p.shadow,
            );
          }
          for (const edge of [width * 0.18, width * 0.82]) {
            bar(
              at(1, edge, y + 0.29),
              at(longitudinal - 1, edge, y + 0.29),
              0.017,
              p.dark,
              true,
            );
          }
          lamp(
            at(longitudinal / 2, width / 2, y + 0.335),
            level.safe ? 0x65ffd6 : 0xff5539,
            hull.id % 6,
            0.035,
          );
        }
        if (
          hull.ready &&
          level.index === 0 &&
          (hull.kind === 3 ? hull.id % 3 === 0 : hull.id % 4 === 2)
        ) {
          const span = Math.min(longitudinal - 2, 14);
          const along = (longitudinal - span) / 2;
          for (const side of [1, -1]) {
            const lateral = side > 0 ? width + 3 : -15;
            const panelRect: [number, number, number, number] =
              hull.axis === 0
                ? [x + along, z + lateral, span, 12]
                : [x + lateral, z + along, 12, span];
            if (structures.some((rect) => intersects(panelRect, rect)))
              continue;
            structures.push(panelRect);
            solid(panelRect, y + 0.015, 0.045, p.alloy);
            solid(
              [
                panelRect[0] + 0.35,
                panelRect[1] + 0.35,
                panelRect[2] - 0.7,
                panelRect[3] - 0.7,
              ],
              y + 0.045,
              0.018,
              p.solar,
            );
            const mid = longitudinal / 2;
            bar(
              at(mid, side > 0 ? width : 0, y),
              at(mid, lateral + 6, y),
              0.05,
              p.alloy,
            );
            if (detail) {
              bar(
                at(mid - 2, side > 0 ? width : 0, y - 0.07),
                at(mid, lateral + 6, y),
                0.022,
                p.shadow,
              );
              bar(
                at(mid + 2, side > 0 ? width : 0, y - 0.07),
                at(mid, lateral + 6, y),
                0.022,
                p.shadow,
              );
              for (let i = 1; i < span; i += 2)
                for (let j = 1; j < 12; j += 2) {
                  box(
                    at(along + i, lateral + j, y + 0.062),
                    [0.071, 0.016, 0.071],
                    (i + j) % 4 === 0 ? p.solarLight : p.solar,
                  );
                }
              lamp(
                at(mid, lateral + 11, y + 0.09),
                0x6bffcb,
                hull.id % 6,
                0.05,
              );
            }
            break;
          }
        }
        if (!hull.ready && detail) {
          bar(
            at(0, 0, y + 0.2),
            at(longitudinal, width, y + 0.2),
            0.018,
            p.gold,
          );
          bar(
            at(0, width, y + 0.2),
            at(longitudinal, 0, y + 0.2),
            0.018,
            p.gold,
          );
        }
        // The real hull bounds, not the authored preview's silhouette, set
        // the ends of newly purchased wings.
        if (hull.ready && detail)
          box(position(xc, zc, y + 0.21), [0.13, 0.05, 0.13], p.shadow);
      }
      if (level.ready) {
        box(position(4, 4, y + 0.3), [0.14, 0.32, 0.14], p.hull);
        if (level.index > 0)
          bar(position(4, 4, y - 0.65), position(4, 4, y + 0.3), 0.13, p.alloy);
      }
    }
    return finish();
  }

  // At the system scale, retain the major silhouettes of the inspection model
  // with a much smaller mesh.
  if (scale < 0.1) {
    box([0, 0, 0], [0.8, 0.7, 11.2], p.hull);
    box([0, 0, 0], [2.7, 0.55, 3], p.white);
    box([0, 0, 4.0], [4.7, 0.62, 2.8], p.hull);
    const ring = new T.TorusGeometry(2.18, 0.32, 6, 32);
    ring.rotateX(Math.PI / 2);
    add(ring, p.white, [0, 0, -4.22]);
    for (const side of [-1, 1]) {
      box([side * 1.2, 0, -4.22], [2.3, 0.15, 0.24], p.alloy);
      for (const z of [-1.3, 1.3])
        box([side * 2.49, 0, z], [1.2, 0.09, 1.4], p.solar);
      for (const z of [-4.4, 3.65]) {
        box([side * 3.64, 0, z], [1.8, 0.09, 2.15], p.solar);
        box([side * 2.63, 0, z], [2.3, 0.16, 0.18], p.alloy);
      }
    }
    return finish();
  }

  // A large central pressure spine and six connected, identifiable modules.
  cylinder([0, 0, 0], 0.26, 3.47, p.dark);
  module(0, -1.04, 1.05, 0.42, "service");
  module(0, 1.08, 1.08, 0.47, "habitat");
  cylinder([0, 0, 0], 0.56, 0.69, p.hull, "z", 8);
  for (const z of [-0.38, 0.38])
    cylinder([0, 0, z], 0.58, 0.085, p.copper, "z", 8);
  dockingPort([0, 0, 1.88], "z", 1, 0.28);
  dockingPort([0, 0, -1.86], "z", -1, 0.25);
  for (const side of [-1, 1]) {
    const x = side * 0.91;
    module(x, 0.86, 1.08, 0.36, "habitat");
    module(x, -0.8, 1.02, 0.34, "lab");
    cylinder([x, 0, 0.03], 0.23, 0.52, p.hull, "z", 8);
    cylinder([side * 0.49, 0, 0], 0.25, 0.91, p.shadow, "x", 8);
    cylinder([side * 0.6, 0, 0], 0.28, 0.08, p.copper, "x", 8);
    dockingPort([side * 1.44, 0, 0.03], "x", side, 0.23);
    for (const z of [-1.13, 1.14]) {
      cylinder([side * 0.47, -0.08, z], 0.115, 0.82, p.alloy, "x", 8);
      cylinder([side * 0.62, -0.08, z], 0.15, 0.085, p.copper, "x", 8);
    }
    // Tanks and insulated utility loops under each laboratory.
    for (const z of [-0.98, -0.62]) {
      cylinder([side * 1.18, -0.29, z], 0.13, 0.29, p.white, "z", 8);
      cylinder([side * 1.18, -0.29, z], 0.142, 0.04, p.copper, "z", 8);
    }
    for (const y of [0.2, -0.22])
      pipe(
        [
          [side * 0.33, y, -1.47],
          [side * 0.54, y, -1.47],
          [side * 0.54, y, -0.57],
          [side * 1.15, y, -0.57],
          [side * 1.15, y, 0.53],
        ],
        0.045,
        y > 0 ? p.copper : p.alloy,
      );
    // Radiator banks with individual cooling fins.
    box([side * 1.38, 0.05, -0.95], [0.36, 0.11, 0.77], p.dark);
    for (let i = 0; i < 10; i++)
      box(
        [side * 1.38, 0.14, -1.25 + i * 0.067],
        [0.37, 0.13, 0.035],
        i % 3 ? p.white : p.alloy,
      );
    lamp(
      [side * 1.18, 0.46, 0.88],
      side < 0 ? 0xff725b : 0x76ffdc,
      side < 0 ? 0 : 3,
    );
  }

  // Cupola observation dome atop the intersection, with framed glass panels.
  cylinder([0, 0.56, 0.05], 0.34, 0.18, p.dark, "y", 8);
  cylinder([0, 0.7, 0.05], 0.34, 0.17, p.hull, "y", 8, 0.23);
  cylinder([0, 0.81, 0.05], 0.235, 0.075, p.glass, "y", 8);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    bar(
      [Math.cos(a) * 0.33, 0.62, 0.05 + Math.sin(a) * 0.33],
      [Math.cos(a) * 0.23, 0.84, 0.05 + Math.sin(a) * 0.23],
      0.038,
      p.white,
    );
  }
  cylinder([0, 0.855, 0.05], 0.22, 0.022, p.teal, "y", 8);

  // Two open square-section trusses carry power, radiators and solar wings.
  for (const side of [-1, 1]) {
    for (const z of [-0.48, 0.48]) {
      for (const y of [-0.16, 0.16]) {
        for (const edge of [-1, 1])
          bar(
            [side * 1.23, y, z + edge * 0.14],
            [side * 3.02, y, z + edge * 0.14],
            0.045,
            p.alloy,
          );
      }
      for (let i = 0; i <= 6; i++) {
        const x = side * (1.24 + i * 0.295);
        for (const edge of [-1, 1]) {
          bar(
            [x, -0.16, z + edge * 0.14],
            [x, 0.16, z + edge * 0.14],
            0.036,
            p.shadow,
          );
          bar(
            [x, edge * 0.16, z - 0.14],
            [x, edge * 0.16, z + 0.14],
            0.036,
            p.shadow,
          );
          if (i < 6) {
            const next = x + side * 0.295;
            bar(
              [x, (i % 2 ? 1 : -1) * 0.16, z + edge * 0.14],
              [next, (i % 2 ? -1 : 1) * 0.16, z + edge * 0.14],
              0.033,
              p.alloy,
            );
            bar(
              [x, edge * 0.16, z - 0.14],
              [next, edge * 0.16, z + 0.14],
              0.03,
              p.alloy,
            );
          }
        }
      }
      pipe(
        [
          [side * 1.28, 0.19, z],
          [side * 2.98, 0.19, z],
        ],
        0.028,
        p.copper,
      );
      cylinder([side * 2.15, 0, z], 0.2, 0.24, p.copper, "x", 8);
    }
    bar([side * 2.93, 0, -0.48], [side * 2.93, 0, 0.48], 0.13, p.shadow);
    for (const front of [-1, 1]) {
      // Each solar wing consists of two hinged arrays and individually framed cells.
      const wingX = side * 2.49;
      bar([wingX, 0, front * 0.48], [wingX, 0, front * 1.99], 0.09, p.dark);
      for (let segment = 0; segment < 2; segment++) {
        const z = front * (0.99 + segment * 0.72);
        box([wingX, 0, z], [1.19, 0.07, 0.68], p.alloy);
        box([wingX, 0.046, z], [1.12, 0.025, 0.62], p.black);
        for (let ix = 0; ix < 8; ix++)
          for (let iz = 0; iz < 4; iz++) {
            const x = wingX + (ix - 3.5) * 0.139,
              cellZ = z + (iz - 1.5) * 0.151;
            const tint = (ix + iz + segment) % 3 === 0 ? p.solarLight : p.solar;
            box([x, 0.068, cellZ], [0.126, 0.023, 0.138], tint);
            box([x, -0.045, cellZ], [0.126, 0.02, 0.138], tint);
            box([x, 0.083, cellZ], [0.024, 0.009, 0.133], p.alloy);
          }
        for (const edge of [-1, 1])
          box([wingX + edge * 0.59, 0.03, z], [0.045, 0.1, 0.7], p.gold);
        box([wingX, 0.01, z + front * 0.34], [1.2, 0.1, 0.047], p.shadow);
      }
      lamp(
        [side * 3.07, 0.13, front * 2.06],
        side < 0 ? 0xff6555 : 0x76ffdc,
        front < 0 ? 1 : 4,
        0.075,
      );
    }
  }

  // Antenna assemblies: a larger parabolic dish, smaller backup dish and masts.
  function dish(x: number, z: number, radius: number, tilt: number) {
    const y = 0.66;
    cylinder([x, y - 0.16, z], 0.06, 0.37, p.dark, "y", 8);
    const bowl = new T.CylinderGeometry(radius, radius * 0.24, 0.15, 12);
    bowl.rotateZ(tilt);
    add(bowl, p.white, [x, y + 0.05, z]);
    const face = new T.CylinderGeometry(
      radius * 0.87,
      radius * 0.87,
      0.024,
      12,
    );
    face.rotateZ(tilt);
    add(face, p.shadow, [x - Math.sin(tilt) * 0.075, y + 0.13, z]);
    const feed: Vec = [x - Math.sin(tilt) * 0.26, y + 0.32, z];
    for (const a of [-1, 1])
      bar([x + a * radius * 0.62, y + 0.12, z], feed, 0.027, p.alloy);
    box(feed, [0.07, 0.08, 0.07], p.gold);
    lamp([feed[0], feed[1] + 0.055, feed[2]], 0xffe5a3, 1, 0.047);
  }
  dish(-0.25, -1.02, 0.31, -0.45);
  dish(0.94, -0.79, 0.19, 0.34);
  for (const side of [-1, 1]) {
    const x = side * 0.43;
    bar([x, 0.28, 1.35], [x, 0.85, 1.35], 0.033, p.alloy);
    bar([x - 0.16, 0.69, 1.35], [x + 0.16, 0.69, 1.35], 0.025, p.shadow);
    lamp([x, 0.89, 1.35], 0xffdb91, side < 0 ? 0 : 3, 0.047);
  }
  lamp([0, 0.52, -1.82], 0xff725b, 4, 0.07);
  lamp([0, 0.54, 1.79], 0x72eeff, 1, 0.07);

  // A habitation wheel aft of the original laboratory and command section.
  // Twenty discrete pressure modules are connected by an annular corridor,
  // four radial passageways and an external maintenance rail.
  const ringZ = -4.22,
    ringRadius = 2.18,
    moduleCount = 20;
  const radial = (angle: number, radius: number, height = 0): Vec => [
    Math.cos(angle) * radius,
    height,
    ringZ + Math.sin(angle) * radius,
  ];
  function ringBox(
    angle: number,
    radius: number,
    y: number,
    size: Vec,
    color: number,
    tangent = 0,
  ) {
    const geometry = new T.BoxGeometry(...size);
    geometry.rotateY(-angle);
    const at = radial(angle, radius, y);
    at[0] -= Math.sin(angle) * tangent;
    at[2] += Math.cos(angle) * tangent;
    add(geometry, color, at);
  }
  cylinder([0, 0, -2.43], 0.24, 0.9, p.hull, "z", 12);
  cylinder([0, 0, -2.89], 0.33, 0.12, p.copper, "z", 12);
  cylinder([0, 0, -3.34], 0.25, 0.92, p.shadow, "z", 12);
  cylinder([0, 0, ringZ], 0.57, 0.67, p.white, "y", 12);
  cylinder([0, 0.38, ringZ], 0.49, 0.18, p.shadow, "y", 12);
  cylinder([0, 0.5, ringZ], 0.4, 0.12, p.glass, "y", 12);
  cylinder([0, 0.57, ringZ], 0.32, 0.04, p.teal, "y", 12);
  for (const arm of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
    const a = radial(arm, 0.43),
      b = radial(arm, ringRadius);
    bar(a, b, 0.29, p.hull, true);
    for (const offset of [-0.14, 0.14]) {
      const start: Vec = [
        a[0] - Math.sin(arm) * offset,
        0.17,
        a[2] + Math.cos(arm) * offset,
      ];
      const end: Vec = [
        b[0] - Math.sin(arm) * offset,
        0.17,
        b[2] + Math.cos(arm) * offset,
      ];
      bar(start, end, 0.035, p.copper, true);
    }
    ringBox(arm, 1.12, 0, [0.38, 0.39, 0.39], p.shadow);
    ringBox(arm, 1.44, 0.17, [0.5, 0.1, 0.2], p.glass);
  }
  for (let i = 0; i < moduleCount; i++) {
    const angle = (i * Math.PI * 2) / moduleCount;
    const next = ((i + 1) * Math.PI * 2) / moduleCount;
    const place = radial(angle, ringRadius);
    bar(place, radial(next, ringRadius), 0.31, p.shadow, true);
    const garden = i % 5 === 2;
    ringBox(
      angle,
      ringRadius,
      0.01,
      [0.62, 0.43, 0.61],
      garden ? p.alloy : p.white,
    );
    ringBox(angle, ringRadius, 0.24, [0.59, 0.07, 0.6], p.shadow);
    ringBox(angle, ringRadius, -0.25, [0.56, 0.09, 0.55], p.dark);
    for (const edge of [-1, 1]) {
      ringBox(angle, ringRadius, 0, [0.68, 0.51, 0.048], p.gold, edge * 0.29);
    }
    if (garden) {
      ringBox(angle, ringRadius, 0.29, [0.49, 0.1, 0.48], 0x2a887c);
      for (let k = 0; k < 4; k++)
        ringBox(
          angle,
          ringRadius,
          0.35,
          [0.45, 0.035, 0.034],
          p.teal,
          (k - 1.5) * 0.11,
        );
    } else {
      for (let k = 0; k < 3; k++) {
        ringBox(
          angle,
          ringRadius + 0.32,
          0.035,
          [0.045, 0.13, 0.12],
          p.dark,
          (k - 1) * 0.16,
        );
        ringBox(
          angle,
          ringRadius + 0.35,
          0.035,
          [0.026, 0.095, 0.1],
          k === 1 ? p.teal : p.glass,
          (k - 1) * 0.16,
        );
        ringBox(
          angle,
          ringRadius,
          0.29,
          [0.22, 0.035, 0.085],
          p.teal,
          (k - 1) * 0.15,
        );
      }
    }
    for (const y of [-0.16, 0.16]) {
      bar(radial(angle, 2.62, y), radial(next, 2.62, y), 0.055, p.alloy);
      bar(radial(angle, 2.47, y), radial(angle, 2.62, y), 0.045, p.alloy);
    }
    bar(radial(angle, 2.62, -0.16), radial(angle, 2.62, 0.16), 0.045, p.shadow);
    pipe([radial(angle, 1.86, 0.16), radial(next, 1.86, 0.16)], 0.04, p.copper);
    if (i % 2 === 0)
      lamp(
        radial(angle, 2.62, 0.22),
        i % 4 === 0 ? 0xfcd79b : 0x67e9ff,
        i % 6,
        0.055,
      );
  }
  cylinder([0, 0, -6.37], 0.22, 0.32, p.shadow);
  dockingPort([0, 0, -6.55], "z", -1, 0.26);
  dish(0, ringZ, 0.36, 0.28);

  // Forward industrial campus with an open cargo terminal, pressure tunnels,
  // stacked storage pods, independent laboratories and a pair of docked craft.
  cylinder([0, 0, 2.64], 0.29, 1.12, p.hull);
  for (const z of [2.35, 2.9, 3.88, 4.66])
    cylinder([0, 0, z], 0.34, 0.085, p.copper);
  module(0, 3.45, 1.05, 0.43, "service");
  module(0, 4.58, 0.98, 0.43, "habitat");
  for (const side of [-1, 1]) {
    for (const z of [2.66, 3.84, 5.04]) {
      module(side * 0.94, z, 0.96, 0.35, z === 3.84 ? "lab" : "service");
      cylinder([side * 0.46, 0, z], 0.17, 0.9, p.alloy, "x", 8);
      cylinder([side * 0.55, 0, z], 0.21, 0.085, p.copper, "x", 8);
      for (const y of [-0.15, 0.15])
        bar(
          [side * 0.36, y, z - 0.44],
          [side * 1.22, y, z + 0.44],
          0.035,
          p.alloy,
        );
    }
    pipe(
      [
        [side * 0.33, 0.32, 2.28],
        [side * 0.33, 0.32, 5.26],
        [side * 1.35, 0.32, 5.26],
      ],
      0.055,
      p.copper,
    );
    pipe(
      [
        [side * 0.71, -0.31, 2.25],
        [side * 0.71, -0.31, 5.45],
      ],
      0.055,
      p.alloy,
    );
    // Cargo loading arm and two rows of removable ISO-style pods.
    bar([side * 1.24, 0, 3.84], [side * 2.24, 0, 3.84], 0.25, p.shadow);
    box([side * 1.9, 0, 3.83], [0.92, 0.2, 2.0], p.alloy);
    for (let slot = 0; slot < 4; slot++) {
      const z = 3.1 + slot * 0.48;
      for (const row of [-1, 1]) {
        const x = side * (1.9 + row * 0.24);
        box([x, 0.24, z], [0.42, 0.44, 0.43], slot % 2 ? p.shadow : p.white);
        for (const y of [0.035, 0.465])
          box([x, y, z], [0.44, 0.04, 0.45], p.copper);
        for (let rib = 0; rib < 4; rib++)
          box(
            [x + side * 0.22, 0.24, z + (rib - 1.5) * 0.1],
            [0.025, 0.33, 0.022],
            p.alloy,
          );
        box([x, 0.46, z], [0.22, 0.04, 0.2], slot % 2 ? p.dark : p.glass);
      }
    }
    dockingPort([side * 2.38, 0, 3.84], "x", side, 0.23);
    // A docking tender on the forward berthing arm. Its geometry is purely
    // illustrative and remains independent of campaign mission state.
    dockingPort([side * 0.94, 0, 5.67], "z", 1, 0.23);
    const z = 6.15;
    cylinder([side * 0.94, 0, z], 0.19, 0.72, p.hull, "z", 8);
    cylinder([side * 0.94, 0, z + 0.4], 0.19, 0.32, p.white, "z", 8, 0.07);
    box([side * 0.94, 0.16, z + 0.16], [0.22, 0.1, 0.29], p.glass);
    for (const wing of [-1, 1]) {
      box([side * 0.94 + wing * 0.24, 0, z], [0.31, 0.065, 0.42], p.shadow);
      cylinder(
        [side * 0.94 + wing * 0.25, -0.05, z - 0.25],
        0.09,
        0.17,
        p.dark,
        "z",
        8,
      );
      cylinder(
        [side * 0.94 + wing * 0.25, -0.05, z - 0.35],
        0.065,
        0.03,
        p.teal,
        "z",
        8,
      );
    }
    lamp(
      [side * 0.94, 0.24, z + 0.12],
      side < 0 ? 0xff725b : 0x64f4cf,
      side < 0 ? 0 : 3,
      0.045,
    );
  }
  // Central hangar bay with recessed dark opening and segmented steel doors.
  box([0, 0.29, 5.39], [0.86, 0.65, 0.83], p.white);
  box([0, 0.32, 5.84], [0.67, 0.44, 0.065], p.black);
  for (const side of [-1, 1]) {
    box([side * 0.36, 0.32, 5.9], [0.05, 0.49, 0.15], p.copper);
    box([side * 0.21, 0.32, 5.91], [0.14, 0.4, 0.09], p.shadow);
    lamp([side * 0.35, 0.62, 5.87], 0xffc970, side < 0 ? 1 : 4, 0.065);
  }
  box([0, 0.6, 5.86], [0.79, 0.095, 0.11], p.alloy);
  dockingPort([0, -0.36, 5.57], "z", 1, 0.19);
  dish(-0.42, 3.38, 0.31, -0.3);
  dish(0.39, 4.58, 0.24, 0.4);

  // Additional long-range power farms and radiator frames support both ends.
  for (const side of [-1, 1])
    for (const z of [-4.4, 3.65]) {
      const wingX = side * 3.64;
      for (const y of [-0.13, 0.13])
        for (const edge of [-1, 1])
          bar(
            [side * 1.72, y, z + edge * 0.14],
            [side * 4.45, y, z + edge * 0.14],
            0.05,
            p.alloy,
          );
      for (let bay = 0; bay <= 7; bay++) {
        const x = side * (1.72 + bay * 0.39);
        for (const edge of [-1, 1]) {
          bar(
            [x, -0.13, z + edge * 0.14],
            [x, 0.13, z + edge * 0.14],
            0.04,
            p.shadow,
          );
          if (bay < 7)
            bar(
              [x, -0.13, z + edge * 0.14],
              [x + side * 0.39, 0.13, z + edge * 0.14],
              0.036,
              p.alloy,
            );
        }
      }
      for (const front of [-1, 1]) {
        const panelZ = z + front * 0.66;
        box([wingX, 0, panelZ], [1.77, 0.075, 1.03], p.alloy);
        box([wingX, 0.047, panelZ], [1.68, 0.024, 0.96], p.dark);
        for (let ix = 0; ix < 9; ix++)
          for (let iz = 0; iz < 5; iz++) {
            const x = wingX + (ix - 4) * 0.185,
              cellZ = panelZ + (iz - 2) * 0.19;
            box(
              [x, 0.069, cellZ],
              [0.17, 0.024, 0.174],
              (ix + iz) % 3 === 0 ? p.solarLight : p.solar,
            );
            box([x, -0.046, cellZ], [0.17, 0.023, 0.174], p.solar);
          }
        for (const edge of [-1, 1])
          box([wingX + edge * 0.88, 0.04, panelZ], [0.04, 0.1, 1.04], p.gold);
        lamp(
          [side * 4.53, 0.13, panelZ + front * 0.49],
          side < 0 ? 0xff6555 : 0x76ffdc,
          front < 0 ? 2 : 5,
          0.075,
        );
      }
      pipe(
        [
          [side * 1.72, 0.18, z],
          [side * 4.45, 0.18, z],
        ],
        0.045,
        p.copper,
      );
    }

  return finish();

  function finish() {
    const geometry = mergeGeometries(parts)!;
    for (const part of parts) part.dispose();
    const lamps: Lamp[] = [];
    for (const group of lampParts.values()) {
      const geometry = mergeGeometries(group.geometry)!;
      for (const part of group.geometry) part.dispose();
      lamps.push({
        mesh: new T.Mesh(
          geometry,
          new T.MeshBasicMaterial({ color: group.color }),
        ),
        color: group.color,
        phase: group.phase,
      });
    }
    const mesh = new OrbitalStation(geometry, lamps);
    mesh.position.copy(center);
    mesh.scale.setScalar(scale);
    return mesh;
  }
}
