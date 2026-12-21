import type { Surface } from "./catalog";

const palette = [
  0x245579, 0x40a4a8, 0xc2aa78, 0x78a461, 0xbc9a66, 0x847b73, 0xd9e6e6,
  0x76767d, 0xaaa8a0, 0xb87951, 0xb99b70, 0xcb7752, 0xb65d43,
];

function direction(
  face: number,
  u: number,
  v: number,
): [number, number, number] {
  const point =
    face === 0
      ? [1, v, -u]
      : face === 1
        ? [-1, v, u]
        : face === 2
          ? [u, 1, -v]
          : face === 3
            ? [u, -1, v]
            : face === 4
              ? [u, v, 1]
              : [-u, v, -1];
  const len = Math.hypot(...point);
  return [point[0] / len, point[1] / len, point[2] / len];
}

function elevationAt(data: Surface, point: [number, number, number]) {
  const [x, y, z] = point,
    ax = Math.abs(x),
    ay = Math.abs(y),
    az = Math.abs(z);
  let face: number, u: number, v: number;
  if (ax >= ay && ax >= az) {
    face = x > 0 ? 0 : 1;
    u = (x > 0 ? -z : z) / ax;
    v = y / ax;
  } else if (ay >= ax && ay >= az) {
    face = y > 0 ? 2 : 3;
    u = x / ay;
    v = (y > 0 ? -z : z) / ay;
  } else {
    face = z > 0 ? 4 : 5;
    u = (z > 0 ? x : -x) / az;
    v = y / az;
  }
  const n = data.resolution,
    col = Math.min(n - 1, Math.max(0, Math.floor(((u + 1) * n) / 2))),
    row = Math.min(n - 1, Math.max(0, Math.floor(((v + 1) * n) / 2)));
  return data.cells[face * n * n + row * n + col] & 255;
}

function linear(v: number) {
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

self.onmessage = (event: MessageEvent<{ id: number; data: Surface }>) => {
  const { id, data } = event.data;
  const n = data.resolution,
    step = 2 / n;
  const position: number[] = [],
    colors: number[] = [],
    shores: number[] = [];
  let coast = 0;
  function quad(
    points: [number, number, number][],
    heights: number[],
    rgb: number[],
    shade: number,
  ) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const r = 1 + heights[i] * 0.00195;
      position.push(points[i][0] * r, points[i][1] * r, points[i][2] * r);
      shores.push(coast);
      colors.push(rgb[0] * shade, rgb[1] * shade, rgb[2] * shade);
    }
  }
  for (let face = 0; face < 6; face++)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const cell = data.cells[face * n * n + y * n + x];
        const height = cell & 255,
          biome = (cell >> 8) & 255;
        const variant = (cell >> 16) & 255;
        coast = biome === 0 ? 200 : biome === 1 ? 77 : 0;
        const color = palette[biome] ?? palette[3];
        const rgb = [
          linear(((color >> 16) & 255) / 255),
          linear(((color >> 8) & 255) / 255),
          linear((color & 255) / 255),
        ];
        const shade = 0.88 + variant * 0.035;
        const u = -1 + x * step,
          v = -1 + y * step;
        const corners = [
          direction(face, u, v),
          direction(face, u + step, v),
          direction(face, u + step, v + step),
          direction(face, u, v + step),
        ];
        quad(corners, [height, height, height, height], rgb, shade);
        const neighbors = [
          [u + step / 2, v - step / 2],
          [u + step * 1.5, v + step / 2],
          [u + step / 2, v + step * 1.5],
          [u - step / 2, v + step / 2],
        ];
        for (let edge = 0; edge < 4; edge++) {
          const other = elevationAt(
            data,
            direction(face, neighbors[edge][0], neighbors[edge][1]),
          );
          if (other >= height) continue;
          const next = (edge + 1) % 4;
          quad(
            [corners[next], corners[edge], corners[edge], corners[next]],
            [height, height, other, other],
            rgb,
            shade * 0.86,
          );
        }
      }
  const p = new Float32Array(position),
    c = new Float32Array(colors),
    normals = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 9) {
    const ax = p[i + 3] - p[i],
      ay = p[i + 4] - p[i + 1],
      az = p[i + 5] - p[i + 2];
    const bx = p[i + 6] - p[i],
      by = p[i + 7] - p[i + 1],
      bz = p[i + 8] - p[i + 2];
    const x = ay * bz - az * by,
      y = az * bx - ax * bz,
      z = ax * by - ay * bx;
    const length = Math.hypot(x, y, z) || 1;
    for (let j = 0; j < 9; j += 3) {
      normals[i + j] = x / length;
      normals[i + j + 1] = y / length;
      normals[i + j + 2] = z / length;
    }
  }
  const water = new Uint8Array(shores);
  self.postMessage(
    {
      id,
      body: data.body,
      resolution: n,
      position: p,
      colors: c,
      normals,
      water,
    },
    { transfer: [p.buffer, c.buffer, normals.buffer, water.buffer] },
  );
};
