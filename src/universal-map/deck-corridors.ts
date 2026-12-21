import * as T from "three";
import type { Deck, Layout } from "./deck-art";

type Rect = [number, number, number, number];

export function corridorRects(d: Deck) {
  const radius = d.aisleWidth / 2 + 2;
  return d.passages.map(([[x, y], [u, v]]): Rect => [
    Math.min(x, u) - radius,
    Math.min(y, v) - radius,
    Math.abs(x - u) + radius * 2,
    Math.abs(y - v) + radius * 2,
  ]);
}

// Split only at rectangle boundaries. A wall belongs at a transition to
// vacuum, never across a junction or between adjoining compartments.
export function corridorWalls(passages: Rect[], plan: Layout, cell: number) {
  const rooms = plan.hulls.map((h) => h.area);
  const rects: Rect[] = [...rooms, [-8, -8, 16, 16], ...passages];
  const parts: [T.Matrix4, number][] = [];
  for (const axis of [0, 1] as const) {
    const perpendicular = 1 - axis;
    const cuts = (dir: number) =>
      [...new Set(rects.flatMap((r) => [r[dir], r[dir] + r[dir + 2]]))].sort(
        (a, b) => a - b,
      );
    const stops = cuts(axis);
    for (const line of cuts(perpendicular)) {
      let start = stops[0],
        sign = 0;
      for (const at of stops) {
        const owner = (v: number) =>
          rects.findIndex(
            (r) =>
              at >= r[axis] &&
              at < r[axis] + r[axis + 2] &&
              v >= r[perpendicular] &&
              v < r[perpendicular] + r[perpendicular + 2],
          );
        const before = owner(line - 0.5),
          after = owner(line + 0.5);
        const hull = plan.hulls[Math.max(before, after)];
        // Hull flanks already carry the detailed voxel wall recipe.
        const flank = hull && hull.arm % 2 === axis;
        const exposed = Number(before >= 0) - Number(after >= 0);
        const next = flank ? 0 : exposed;
        if (next === sign) continue;
        if (sign) edge(axis, line, start, at, sign);
        start = at;
        sign = next;
      }
    }
  }

  function edge(
    axis: number,
    line: number,
    start: number,
    end: number,
    sign: number,
  ) {
    const length = (end - start) * cell;
    const top = sign < 0 ? 19 : 5;
    const normal = line * cell - sign * 3;
    function bar(
      offset: number,
      span: number,
      y: number,
      h: number,
      width: number,
      color: number,
    ) {
      const along = start * cell + offset + span / 2;
      const matrix = new T.Matrix4().makeScale(
        axis ? width : span,
        h,
        axis ? span : width,
      );
      matrix.setPosition(
        axis ? normal : along,
        y + h / 2,
        axis ? along : normal,
      );
      parts.push([matrix, color]);
    }
    bar(0, length, -14, top + 14, 5, 0x343348);
    bar(0, length, -10, 3, 6, 0x177d89);
    bar(0, length, -5, 2, 6, 0xe48940);
    bar(0, length, top - 3, 3, 7, 0xffd7a1);
    if (sign < 0) bar(0, length, 4, 8, 6, 0x146476);
    const spans = Math.ceil(length / (cell * 3));
    const pitch = length / spans;
    for (let k = 0; k < spans; k++) {
      bar(k * pitch, 5, -13, top + 15, 9, 0x715e66);
      bar(k * pitch + pitch * 0.26, pitch * 0.52, top - 1, 2, 8, 0x5bfcf2);
      if (sign < 0) bar(k * pitch, 5, top + 2, 3, 5, 0xff6539);
    }
  }

  const walls = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial(),
    parts.length,
  );
  const color = new T.Color();
  parts.forEach(([matrix, tint], i) => {
    walls.setMatrixAt(i, matrix);
    walls.setColorAt(i, color.setHex(tint));
  });
  return walls;
}
