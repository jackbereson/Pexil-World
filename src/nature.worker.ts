import type { createEngine } from "./engine";
import type { Landscape, NatureTile } from "./nature";
import { climateZone, nativeGround, nativeFallback, shadeColor, supportsOutdoorPlanting } from "./surface-materials.ts";

const engine = import("./engine").then(({ createEngine }) => createEngine());
const pitch = 50,
  step = pitch / 4;
const foliage = [
  [0x274c36, 0x41733b, 0x85ac48],
  [0x22493b, 0x307454, 0x65a55c],
  [0x475429, 0x879336, 0xc7bf58],
  [0x325031, 0x53803e, 0x99b553],
];
type Point = [number, number];

function* generate(
  core: ReturnType<typeof createEngine>,
  input: Landscape & { revisions: Record<string, number> },
) {
  const { size, seed, site, survey, clearance, regional } = input;
  const body = input.body ?? "terra";
  const low = (1 - size / 2) * pitch;
  const plots = new Set(clearance?.plots);
  const n = size * 4;
  // Keep the outer woodland inside the regional dry bank. Use the same
  // seeded irregular boundary at both scales, independent of chunk size.
  // An integer lattice keeps region, city and plot boundaries coincident,
  // including 24x24. Both views use the same fringe width and taper.
  const summaryStep = Math.ceil(size / 16);
  const stride = regional ? summaryStep : 1;
  const apron = survey
    ? regional
      ? 0
      : 32
    : Math.min(32, summaryStep * Math.ceil((n * 0.18) / summaryStep));
  function margin(i: number, j: number) {
    const x = Math.abs(i - n / 2),
      z = Math.abs(j - n / 2);
    const corner = Math.min(n * 0.31, apron * 1.7);
    const edge =
      Math.hypot(
        Math.max(0, x - n / 2 + corner),
        Math.max(0, z - n / 2 + corner),
      ) - corner;
    const noise =
      0.28 * Math.sin(i * 0.31 + j * 0.13) +
      0.23 * Math.sin(j * 0.42 - i * 0.26) +
      0.19 * Math.cos(i * 0.57 - j * 0.38);
    const fringe = (0.55 + noise - edge / apron) / 1.05;
    return Math.max(0, Math.min(1, fringe));
  }
  const roads = new Uint8Array(n * n);
  // Rasterize only the narrow approved corridor, including curved streets.
  function mark(a: Point, c: Point, b: Point, width: number) {
    const length =
      Math.hypot(a[0] - c[0], a[1] - c[1]) +
      Math.hypot(c[0] - b[0], c[1] - b[1]);
    const samples = Math.max(1, Math.ceil(length / 3));
    for (let k = 0; k <= samples; k++) {
      const t = k / samples,
        u = 1 - t;
      const at = (i: number) =>
        (u * u * a[i] + 2 * u * t * c[i] + t * t * b[i] - low) / step;
      const x = at(0),
        z = at(1);
      for (
        let j = Math.max(0, Math.floor(z) - 2);
        j < Math.min(n, Math.floor(z) + 3);
        j++
      )
        for (
          let i = Math.max(0, Math.floor(x) - 2);
          i < Math.min(n, Math.floor(x) + 3);
          i++
        )
          if (Math.hypot(i + 0.5 - x, j + 0.5 - z) * step < width / 2 + 7)
            roads[j * n + i] = 1;
    }
  }
  for (const [points, width] of clearance?.paths ?? []) mark(...points, width);
  if (clearance?.grid.length) {
    const address = core.street_layout(size);
    const grid = new Int32Array(
      core.memory.buffer,
      address,
      5 * size * (size / 2 - 1),
    );
    for (const id of clearance.grid) {
      const [x, z, a, b] = grid.subarray(id * 5, id * 5 + 4);
      mark([x, z], [(x + a) / 2, (z + b) / 2], [a, b], 14);
    }
  }
  const inside = (i: number, j: number) => i >= 0 && j >= 0 && i < n && j < n;
  const plot = (i: number, j: number) =>
    Math.floor(j / 4) * size + Math.floor(i / 4);
  const cleared = (i: number, j: number) =>
    inside(i, j) && (plots.has(plot(i, j)) || roads[j * n + i]);
  // Cache the shared corners of adjoining triangles and feature samples.
  const side = n + apron * 2 + stride;
  const samples = new Uint32Array(side * side);
  const ground = (i: number, j: number) => {
    const key = (j + apron) * side + i + apron;
    if (samples[key]) return samples[key];
    const id = plot(i, j);
    const cell = inside(i, j) ? (survey?.cells[id] ?? 0) : 0;
    const river = survey?.river;
    let wet = !!(cell & 256);
    if (river?.length) {
      const f = Math.min(1, Math.max(0, (j + 0.5) / n)) * (river.length - 1);
      const bank =
        river[Math.floor(f)][0] * (1 - (f % 1)) +
        river[Math.ceil(f)][0] * (f % 1);
      wet = Math.abs(low + (i + 0.5) * step - bank) < 28;
    }
    const climate = wet ? 4 : climateZone(site, cell, !!survey);
    return (samples[key] =
      core.natural_sample(seed, i - n / 2, j - n / 2, climate) >>> 0);
  };
  // The apron shares the surveyed mesh's actual edge, including the
  // half-resolution (two samples per plot) surveys on large maps.
  function rim(i: number, j: number) {
    const h = input.heights!;
    const last = h.length - 1;
    const x = (Math.min(n, Math.max(0, i)) * last) / n;
    const z = (Math.min(n, Math.max(0, j)) * last) / n;
    const line = (row: number) =>
      h[row][Math.floor(x)] * (1 - (x % 1)) + h[row][Math.ceil(x)] * (x % 1);
    return line(Math.floor(z)) * (1 - (z % 1)) + line(Math.ceil(z)) * (z % 1);
  }
  const height = (i: number, j: number) => {
    if (input.heights) {
      const distance = Math.max(-i, -j, i - n, j - n);
      if (distance <= 0) return rim(i, j);
      if (!ground(i, j)) return 0.035;
      if (distance < 4) {
        const h = (ground(i, j) >>> 11) & 255;
        return (
          rim(i, j) * (1 - distance / 4) +
          ((0.08 + Math.max(0, h - 90) * 0.047) * distance) / 4
        );
      }
    }
    if (
      cleared(i, j) ||
      cleared(i - 1, j) ||
      cleared(i, j - 1) ||
      cleared(i - 1, j - 1)
    )
      return 0.07;
    if (survey && regional)
      return (
        (survey.cells[plot(Math.min(n - 1, i), Math.min(n - 1, j))] & 255) *
          0.8 +
        0.08
      );
    const h = (ground(i, j) >>> 11) & 255;
    return (0.08 + Math.max(0, h - 90) * 0.047) * (survey ? 1 : margin(i, j));
  };
  // Regional summaries are bounded even for 128x128 cities.
  const chunk = 32 * stride;
  const cx = n / 2 + (input.center?.[0] ?? 0) * 32,
    cz = n / 2 + (input.center?.[1] ?? 0) * 32;
  const chunks: Point[] = [];
  for (let j = -apron; j < n + apron; j += chunk)
    for (let i = -apron; i < n + apron; i += chunk) {
      if (
        !input.center ||
        Math.max(Math.abs(i + 16 - cx), Math.abs(j + 16 - cz)) <= 96
      )
        chunks.push([i, j]);
    }
  chunks.sort(
    ([i, j], [a, b]) =>
      Math.hypot(i + chunk / 2 - cx, j + chunk / 2 - cz) -
      Math.hypot(a + chunk / 2 - cx, b + chunk / 2 - cz),
  );
  function material(i: number, j: number) {
    const value = ground(i, j);
    const color = nativeGround(body, (value >>> 3) & 255, !value);
    return cleared(i, j) ? shadeColor(color, 0.91) : color;
  }
  const linear = Array.from({ length: 256 }, (_, v) => Math.pow(v / 255, 2.2));
  for (const [left, top] of chunks) {
    // Include neighboring cells for shared edge heights and graded road beds.
    const key = left + "," + top;
    let revision = input.streamedSurvey ? 19 : 17;
    if (
      survey ||
      plots.size ||
      clearance?.grid.length ||
      clearance?.paths.length
    )
      for (let j = top - 1; j <= top + chunk; j++) {
        for (let i = left - 1; i <= left + chunk; i++) {
          // The final row/column belongs to the vertex grid, not the
          // parcel array. A grading command there also moves the apron.
          const h = input.heights;
          const parcel = inside(i, j);
          if (!parcel && (!h || i < 0 || j < 0 || i > n || j > n)) continue;
          const factor = h ? (h.length - 1) / n : 0;
          const elevation =
            h?.[Math.floor(j * factor)][Math.floor(i * factor)] ?? 0;
          const bits =
            (parcel ? (survey?.cells[plot(i, j)] ?? 0) : 0) +
            (cleared(i, j) ? 2048 : 0);
          if (!bits && !elevation) continue;
          revision = Math.imul(
            revision ^
              (i * (n + 1) + j) ^
              bits ^
              (Math.round(elevation * 1000) << 12),
            16777619,
          );
        }
      }
    if (input.revisions[key] === revision) continue;
    const vertices: number[] = [],
      colors: number[] = [],
      boxes: number[] = [],
      details: number[] = [];
    const indices: number[] = [];
    const corners = new Int16Array((chunk + 1) ** 2).fill(-1);
    function vertex(i: number, j: number) {
      const k = (j - top) * (chunk + 1) + i - left;
      if (corners[k] !== -1) return corners[k];
      const index = vertices.length / 3;
      vertices.push(low + i * step, height(i, j), low + j * step);
      const tint = material(i, j);
      const edge = survey ? 1 : margin(i, j);
      const amount = edge * edge * (3 - 2 * edge);
      for (const shift of [16, 8, 0]) {
        const soil = linear[(nativeFallback(body) >> shift) & 255];
        colors.push(soil + (linear[(tint >> shift) & 255] - soil) * amount);
      }
      return (corners[k] = index);
    }
    // Split only the sides that touch the city perimeter. The adjoining
    // triangles share the same edge vertices even across chunk boundaries.
    function stitch(i: number, j: number) {
      const center = vertex(i + stride / 2, j + stride / 2);
      function side(x: number, z: number, dx: number, dz: number) {
        const axis = dx === 0 ? x : z;
        const along = dx === 0 ? z : x;
        const finish = along + (dx || dz) * stride;
        const delta =
          (axis === 0 || axis === n) &&
          Math.min(along, finish) >= 0 &&
          Math.max(along, finish) <= n
            ? 1
            : stride;
        for (let k = 0; k < stride; k += delta) {
          indices.push(
            center,
            vertex(x + dx * k, z + dz * k),
            vertex(x + dx * (k + delta), z + dz * (k + delta)),
          );
        }
      }
      side(i, j, 0, 1);
      side(i, j + stride, 1, 0);
      side(i + stride, j + stride, 0, -1);
      side(i + stride, j, -1, 0);
    }
    let trees = 0,
      rocks = 0;
    let detail = false;
    const box = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      color: number,
    ) => (detail ? details : boxes).push(x, y + h / 2, z, w, h, d, color);
    for (let j = top; j < Math.min(top + chunk, n + apron); j += stride)
      for (let i = left; i < Math.min(left + chunk, n + apron); i += stride) {
        const cover = survey ? 1 : margin(i + 0.5, j + 0.5);
        const boundary =
          (j >= 0 &&
            j < n &&
            (i === 0 || i === n || i + stride === 0 || i + stride === n)) ||
          (i >= 0 &&
            i < n &&
            (j === 0 || j === n || j + stride === 0 || j + stride === n));
        if (!cover && !boundary) continue;
        const value = ground(i, j);
        const rawFeature = value & 7,
          feature = !supportsOutdoorPlanting(body) && (rawFeature === 1 || rawFeature === 3) ? 0 : rawFeature,
          green = (value >>> 3) & 255,
          variant = value >>> 19;
        const x0 = low + i * step,
          z0 = low + j * step;
        const cell = inside(i, j) ? (survey?.cells[plot(i, j)] ?? 0) : 0;
        const bare = cleared(i, j);
        const width = step * stride;
        // Coarse frames retain the source sample's actual parcel and road mask.
        const x = x0 + step * 0.5 + ((variant % 7) - 3) * 0.82;
        const z = z0 + step * 0.5 + (((variant >> 3) % 7) - 3) * 0.82;
        let y = 0;
        if (regional && input.streamedSurvey && survey) {
          // The globe stream already owns the river and graded surface.
          const h = (a: number, b: number) =>
            (survey.cells[
              Math.max(0, Math.min(size - 1, b)) * size +
                Math.max(0, Math.min(size - 1, a))
            ] &
              255) *
            0.8;
          const a = (x - low) / pitch - 0.5,
            b = (z - low) / pitch - 0.5;
          const c = Math.floor(a),
            r = Math.floor(b),
            u = a - c,
            v = b - r;
          y =
            (h(c, r) * (1 - u) + h(c + 1, r) * u) * (1 - v) +
            (h(c, r + 1) * (1 - u) + h(c + 1, r + 1) * u) * v;
        } else if (survey && inside(i, j) && !regional) {
          const heights = input.heights!;
          const side = heights.length - 1;
          const a = ((x - low) / pitch / size) * side,
            b = ((z - low) / pitch / size) * side;
          const col = Math.floor(a),
            row = Math.floor(b),
            u = a - col,
            v = b - row;
          const h = heights[row],
            next = heights[row + 1];
          y =
            u > v
              ? h[col] * (1 - u) + h[col + 1] * (u - v) + next[col + 1] * v
              : h[col] * (1 - v) + next[col] * (v - u) + next[col + 1] * u;
        } else {
          const a = vertex(i, j),
            b = vertex(i + stride, j),
            c = vertex(i + stride, j + stride),
            d = vertex(i, j + stride);
          if (boundary && stride > 1) stitch(i, j);
          else indices.push(a, c, b, a, d, c);
          const u = (x - x0) / width,
            v = (z - z0) / width;
          const h = (id: number) => vertices[id * 3 + 1];
          y =
            u > v
              ? h(a) * (1 - u) + h(b) * (u - v) + h(c) * v
              : h(a) * (1 - v) + h(d) * (v - u) + h(c) * u;
        }
        if (!cover) continue;
        if (cover < 1 && (variant % 101) / 101 > cover * cover) continue;
        if (!value || bare || cell & 1024 || !feature) continue;
        if (regional && feature !== 1 && feature !== 2) continue;
        const scale = 0.63 + ((variant >> 5) % 13) * 0.063;
        const [dark, mid, light] = foliage[(variant >> 2) % 4];
        detail = false;
        if (feature === 1) {
          trees++;
          if (regional) {
            const canopy = 11 * scale * Math.sqrt(stride);
            box(x, y - 0.5, z, canopy * 0.36, 6 * scale, canopy * 0.36, dark);
            box(x, y + 4 * scale, z, canopy, 8 * scale, canopy, mid);
            box(
              x - 0.6,
              y + 12 * scale,
              z,
              canopy * 0.68,
              4 * scale,
              canopy * 0.7,
              light,
            );
            continue;
          }
          const w = 12 * scale,
            h = 7 * scale;
          box(x, y - 0.6, z, 2.3, h + 1, 2.3, 0x653e29);
          box(x, y + h - 1, z, w, 6 * scale, w, dark);
          box(x - 1, y + h + 3 * scale, z, w * 0.82, 6 * scale, w * 0.86, mid);
          detail = true;
          box(
            x - 0.5,
            y + h + 8 * scale,
            z,
            w * 0.57,
            3 * scale,
            w * 0.6,
            light,
          );
          box(x + 3, y + h + 1, z + 2, w * 0.65, 5 * scale, w * 0.65, mid);
          box(x - 2, y + h + 5, z - 3, w * 0.5, 3 * scale, w * 0.5, light);
        } else if (feature === 2 || feature === 4) {
          rocks++;
          const w = (feature === 2 ? 7 : 2.6) * scale;
          if (regional && w < 4) continue;
          detail = feature === 4;
          const high = variant % 3 === 0 ? 0.83 : 0.52;
          const stone = nativeGround(body, green);
          box(x, y - 0.4, z, w, w * high, w * 0.82, shadeColor(stone, 0.70));
          detail = true;
          box(
            x - 0.45,
            y + w * (high - 0.24),
            z,
            w * 0.78,
            w * 0.38,
            w * 0.65,
            shadeColor(stone, 1.12),
          );
          box(
            x + w * 0.56,
            y - 0.25,
            z + w * 0.39,
            w * 0.5,
            w * 0.37,
            w * 0.39,
            shadeColor(stone, 0.87),
          );
        } else {
          detail = true;
          if (variant % 3 === 0) {
            box(x - 0.8, y - 0.2, z, 0.6, 1.8 * scale, 0.8, mid);
            box(x, y - 0.2, z + 0.5, 0.75, 2.4 * scale, 0.8, light);
            box(x + 1, y - 0.2, z, 0.7, 1.4 * scale, 0.7, mid);
            continue;
          }
          box(x, y - 0.35, z, 4 * scale, 2.7 * scale, 3, dark);
          box(x + 0.5, y + 1, z, 3.6 * scale, 2 * scale, 2.7, mid);
          box(x + 2, y, z + 2, 1, 2.4, 1, light);
        }
        if (!regional)
          box(
            x + 1,
            y + 0.02,
            z + 1,
            feature === 1 ? 10 : 5,
            0.12,
            feature === 1 ? 8 : 4,
            green > 120 ? 0x405334 : 0x895137,
          );
      }
    const tile: NatureTile = {
      key,
      revision,
      indices: new Uint16Array(indices),
      vertices: new Float32Array(vertices),
      colors: new Float32Array(colors),
      baseCount: boxes.length / 7,
      boxes: new Float32Array(boxes.concat(details)),
      trees,
      rocks,
    };
    yield tile;
  }
}

// Backpressure keeps large forests from flooding the render thread.
let stream: Generator<NatureTile> | undefined;
self.onmessage = async ({
  data,
}: MessageEvent<
  (Landscape & { revisions: Record<string, number> }) | null
>) => {
  if (data) stream = generate(await engine, data);
  if (!stream) return;
  const next = stream.next();
  if (next.done) {
    stream = undefined;
    self.postMessage(null);
    return;
  }
  const tile = next.value;
  self.postMessage(tile, {
    transfer: [
      tile.vertices.buffer,
      tile.colors.buffer,
      tile.indices.buffer,
      tile.boxes.buffer,
    ],
  });
};
