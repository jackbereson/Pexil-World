import * as T from "three";
import type { StationExterior } from "../campaign";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Atlas scale is deliberately exaggerated for visibility, but the structure
// spans only a small fraction of Terra's diameter at system scale.
export const stationAtlasScale = 0.045;
export const stationCellSize = 0.04;
export const stationDeckOffset = 76;
export const stationDeckHeight = 0.68;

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
  layout: StationExterior,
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

  // The exterior and build editor share deck cells and pressure-hull bounds.
  // The atlas uses one fixed conversion for every deck and later extension.
  const unit = stationCellSize;
  const detail = scale >= 0.1;
  const position = (x: number, z: number, y: number): Vec => [
    x * unit,
    y,
    (z + stationDeckOffset) * unit,
  ];
  const solid = (
    rect: [number, number, number, number],
    y: number,
    height: number,
    tint: number,
  ) => {
    const [x, z, w, h] = rect;
    box(position(x + w / 2, z + h / 2, y), [w * unit, height, h * unit], tint);
  };
  for (const level of layout.levels) {
    const y = level.index * stationDeckHeight;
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
        // End bulkheads stay inside the actual pressure-hull footprint.
        for (const end of [0.45, longitudinal - 0.45]) {
          const size: Vec =
            hull.axis === 0 ? [0.03, 0.22, 0.25] : [0.25, 0.22, 0.03];
          box(at(end, width / 2, y + 0.06), size, p.gold);
          const hatch: Vec =
            hull.axis === 0 ? [0.035, 0.15, 0.16] : [0.16, 0.15, 0.035];
          box(at(end, width / 2, y + 0.06), hatch, p.dark);
        }
        lamp(
          at(longitudinal / 2, width / 2, y + 0.335),
          !hull.ready ? 0xffb15c : level.safe ? 0x65ffd6 : 0xff5539,
          hull.id % 6,
          0.035,
        );
      }
      if (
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
          if (structures.some((rect) => intersects(panelRect, rect))) continue;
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
            hull.ready ? p.solar : p.dark,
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
                  hull.ready
                    ? (i + j) % 4 === 0
                      ? p.solarLight
                      : p.solar
                    : p.shadow,
                );
              }
            lamp(
              at(mid, lateral + 11, y + 0.09),
              hull.ready ? 0x6bffcb : 0xffb15c,
              hull.id % 6,
              0.05,
            );
          }
          break;
        }
      }
      if (!hull.ready && detail) {
        bar(at(0, 0, y + 0.2), at(longitudinal, width, y + 0.2), 0.018, p.gold);
        bar(at(0, width, y + 0.2), at(longitudinal, 0, y + 0.2), 0.018, p.gold);
      }
      // The real hull bounds set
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
    mesh.userData.body = "earth_orbit";
    mesh.userData.detail = detail ? "inspection" : "atlas";
    mesh.position.copy(center);
    mesh.scale.setScalar(scale);
    return mesh;
  }
}
