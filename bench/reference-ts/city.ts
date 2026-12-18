import { mesh } from "./src/mesher";
import * as T from "three";
import { random, type Lot } from "./src/world";
// Horizontal coordinates x,y, elevation z. Pack each plot into an independent voxel field.
const [
  sand,
  clay,
  dust,
  rock,
  rust,
  road,
  asphalt,
  paint,
  curb,
  ink,
  steel,
  grey,
  ivory,
  cream,
  red,
  gold,
  glass,
  sea,
  mint,
  leaf,
  lime,
  light,
  beacon,
  solar,
  blue,
  white,
  _soil,
] = Array.from({ length: 27 }, (_, i) => i + 1);
const palette = [
  "",
  "da885d",
  "cc7451",
  "e59b69",
  "a75240",
  "813e37",
  "575260",
  "494757",
  "ffcd80",
  "ba8972",
  "27283e",
  "494559",
  "95808a",
  "f0d3ab",
  "dba584",
  "e44930",
  "fc922c",
  "184058",
  "198e9a",
  "6adcca",
  "368264",
  "99ca57",
  "ffe389",
  "ff4427",
  "34427a",
  "587eb3",
  "fff1cf",
  "773e38",
];
palette.splice(1, 5, "b26a4c", "a45c44", "c27b54", "8b483a", "663537");
palette.push(
  "be4872",
  "ff82a0",
  "ffc393",
  "7c939f",
  "c49057",
  "ae5f44",
  "90a6af",
  "719397",
  "d7b678",
);
const colors = palette.map((c) => (c ? new T.Color("#" + c) : new T.Color()));
export function plot(
  lot: Lot,
  seed: number,
  sx: number,
  sy: number,
  step: 1 | 2 = 1,
) {
  let height = 0;
  const side = 50 / step,
    layer = side * side;
  const grid = new Uint8Array(layer * (86 / step)),
    rng = random(seed),
    r = random(seed + lot.variant * 8377);
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    c: number,
  ) {
    if (step === 2) {
      // Keep narrow trim, windows and rails at least one coarse voxel wide.
      w = Math.ceil((x + w) / 2) - (x >> 1);
      d = Math.ceil((y + d) / 2) - (y >> 1);
      h = Math.ceil((z + h) / 2) - (z >> 1);
      x >>= 1;
      y >>= 1;
      z >>= 1;
    }
    height = Math.max(height, z + h);
    for (let k = z; k < z + h; k++)
      for (let j = y; j < y + d; j++) {
        const i = x + j * side + k * layer;
        grid.fill(c, i, i + w);
      }
  }
  function disk(
    x: number,
    y: number,
    z: number,
    a: number,
    h: number,
    c: number,
  ) {
    for (let i = -a; i <= a; i++) {
      let b = Math.floor(Math.sqrt(a * a - i * i));
      box(x - b, y + i, z, 2 * b + 1, 1, h, c);
    }
  }
  box(0, 0, 0, 50, 50, 1, sand);
  for (let i = 0; i < 88; i++)
    box(
      ~~(rng() * 46),
      ~~(rng() * 49),
      0,
      1 + ~~(rng() * 4),
      1,
      1,
      rng() < 0.4 ? dust : clay,
    );
  for (let i = 0; i < 12; i++) {
    let a = ~~(rng() * 37),
      b = ~~(rng() * 37);
    box(a, b, 1, 2, 1, 1, rock);
    box(a, b, 2, 1, 1, 1, clay);
  }
  const streetX = sx % 2 === 0,
    streetY = sy % 2 === 0;
  function street(swap: boolean) {
    const strip = (
      x: number,
      y: number,
      w: number,
      d: number,
      c: number,
      z = 0,
    ) => (swap ? box(y, x, z, d, w, 1, c) : box(x, y, z, w, d, 1, c));
    strip(0, 38, 50, 12, road);
    strip(0, 39, 50, 1, asphalt);
    strip(0, 48, 50, 1, asphalt);
    strip(0, 38, 50, 1, curb);
    strip(0, 49, 50, 1, curb);
    for (let i = 0; i < 50; i += 8) strip(i, 43, Math.min(4, 50 - i), 1, paint);
    for (let i = 0; i < 50; i += 5) strip(i, 37, 4, 1, cream, 1);
  }
  if (streetX) street(true);
  if (streetY) street(false);
  if (streetX && streetY) {
    box(38, 38, 0, 12, 12, 1, road);
    for (let i = 40; i <= 48; i += 2) {
      box(35, i, 0, 3, 1, 1, ivory);
      box(i, 35, 0, 1, 3, 1, ivory);
    }
    box(36, 36, 1, 1, 1, 9, ink);
    box(36, 36, 10, 4, 1, 1, steel);
    box(38, 36, 9, 2, 1, 1, light);
  }
  // A roundabout and planted island at the central junction.
  if ((sx === 0 || sx === 1) && (sy === 0 || sy === 1)) {
    for (let x = 0; x < 50; x++)
      for (let y = 0; y < 50; y++) {
        const a = x + sx * 50 - 44,
          b = y + sy * 50 - 44,
          d = Math.hypot(a, b);
        if (d > 22) continue;
        box(x, y, 1, 1, 1, 12, 0);
        const lane = d > 15 && d < 16 && Math.sin(Math.atan2(a, b) * 14) > 0;
        box(
          x,
          y,
          0,
          1,
          1,
          1,
          d < 10
            ? ivory
            : d < 11
              ? curb
              : lane
                ? paint
                : d < 20
                  ? road
                  : Math.min(Math.abs(a), Math.abs(b)) < 6
                    ? road
                    : curb,
        );
        if (d < 8) box(x, y, 1, 1, 1, 1, d < 6 ? sea : steel);
        if (d < 4) box(x, y, 2, 1, 1, Math.ceil(6 - d), mint);
      }
  }
  const k = lot.kind,
    f = lot.levels,
    accent = [red, sea, gold, blue][~~(r() * 4)];
  const wall = [ivory, 31, 32, 33, 34, 35, 36][~~(r() * 7)];
  function tree(x: number, y: number, h: number) {
    box(x, y, 1, 1, 1, h, rust);
    disk(x, y, h, 2, 2, 28);
    disk(x, y, h + 2, 3, 2, 29);
    disk(x - 1, y, h + 4, 2, 1, 30);
    disk(x + 2, y, h + 1, 1, 2, 28);
  }
  function crate(x: number, y: number, c: number) {
    box(x, y, 1, 4, 4, 3, c);
    box(x + 1, y, 1, 1, 4, 3, rust);
    box(x + 1, y + 1, 3, 2, 2, 1, cream);
  }
  function tower(x: number, y: number, z: number, h: number) {
    box(x - 1, y - 1, z, 3, 3, 3, steel);
    for (let i = 0; i < h; i++)
      box(x, y, z + i, 1, 1, 1, i % 6 < 3 ? red : white);
    box(x - 1, y - 1, z + h, 3, 3, 1, beacon);
  }
  function tank(
    x: number,
    y: number,
    z: number,
    a: number,
    h: number,
    c: number,
  ) {
    disk(x, y, z, a, 2, steel);
    disk(x, y, z + 2, a - 1, h, c);
    disk(x, y, z + ~~(h / 2), a, 1, cream);
    disk(x, y, z + h, a, 1, ivory);
    disk(x, y, z + h + 1, a - 1, 1, grey);
    disk(x, y, z + h + 2, 1, 1, steel);
  }
  function ac(x: number, y: number, z: number) {
    box(x, y, z, 6, 5, 3, grey);
    box(x, y, z + 3, 6, 5, 1, ivory);
    for (let j = 1; j <= 3; j++)
      box(x + 1, y + j, z + 3, 4, 1, 1, j === 2 ? grey : steel);
    box(x + 1, y + 4, z + 1, 4, 1, 1, steel);
  }
  function block(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    n: number,
    c: number,
  ) {
    const t = z + n * 7;
    box(x, y, z, w, d, n * 7, c);
    box(x, y, z, w, d, 2, steel);
    for (let j = z; j < t; j += 7) {
      box(x, y, j + 5, w, d, 1, c === ivory ? cream : c);
      for (let i = 2; i < w - 3; i += 5) {
        box(x + i, y + d - 1, j + 2, 4, 1, 3, ink);
        box(x + i, y + d - 1, j + 3, 3, 1, 2, r() < 0.35 ? light : sea);
        box(x + i, y + d, j + 5, 4, 1, 1, c);
      }
      for (let i = 2; i < d - 3; i += 5) {
        box(x + w - 1, y + i, j + 2, 1, 4, 3, ink);
        box(x + w - 1, y + i, j + 3, 1, 3, 2, r() < 0.29 ? light : glass);
      }
    }
    box(x - 1, y - 1, t, w + 2, d + 2, 1, steel);
    box(x - 1, y - 1, t + 1, w + 2, d + 2, 1, ivory);
    box(x + 1, y + 1, t + 1, w - 2, d - 2, 1, grey);
    box(x + 2, y + 2, t + 1, w - 4, d - 4, 1, c === ivory ? cream : c);
    return t + 2;
  }
  function garden(x: number, y: number, z: number, w: number) {
    for (let i = 0; i < w; i++) {
      const rim = i % 6 === 0 || i === w - 1;
      for (let j = -4; j <= 4; j++) {
        const h = 2 + Math.round(Math.sqrt(16 - j * j));
        box(
          x + i,
          y + j,
          z,
          1,
          1,
          h,
          rim ? ivory : j >= 3 ? leaf : j >= 1 ? lime : sea,
        );
        box(
          x + i,
          y + j,
          z + h - 1,
          1,
          1,
          1,
          rim ? white : j === 2 ? mint : sea,
        );
      }
    }
  }
  if (k >= 0) {
    box(3, 3, 1, 32, 32, 1, curb);
    box(4, 4, 1, 30, 30, 1, cream);
    box(5, 5, 1, 28, 28, 1, grey);
    if (k === 0 || k === 1) {
      const t = block(6, 6, 2, 25, 21, k === 1 ? Math.min(f, 2) : f, wall);
      ac(9, 9, t);
      tank(24, 13, t, 4, 5, accent);
      tower(11, 21, t, 8);
      box(14, 26, 2, 6, 1, 6, ink);
      box(15, 26, 2, 4, 1, 5, glass);
      for (let i = 0; i < 24; i++) {
        const c = k === 1 ? (i % 6 < 3 ? red : white) : accent;
        for (let j = 0; j < 5; j++)
          box(6 + i, 27 + j, 8 - ~~(j / 2), 1, 1, 1, c);
      }
      if (k === 1) {
        box(10, 24, t, 16, 2, 6, ink);
        box(11, 25, t + 1, 14, 1, 4, red);
        for (let i = 12; i < 25; i += 3) box(i, 25, t + 2, 2, 1, 2, light);
        for (let i = 7; i <= 24; i += 8) crate(i, 31, i === 7 ? lime : gold);
      } else {
        box(28, 27, 3, 2, 1, t - 2, accent);
        if (r() < 0.55) {
          for (let i = 0; i < 5; i++)
            box(
              7,
              7 + i * 2,
              t + i,
              23,
              21 - i * 4,
              1,
              wall === 33 ? steel : 33,
            );
          box(7, 17, t + 5, 23, 1, 1, rust);
        } else
          for (let i = 0; i < 3; i++) box(16, 10 + i * 4, t, 2, 3, 1, steel);
      }
    } else if (k === 2) {
      block(5, 5, 2, 10, 26, 2, ivory);
      for (let j = 9; j < 33; j += 10) garden(16, j, 2, 17);
      tank(10, 12, 18, 3, 4, sea);
    } else if (k === 3) {
      const t = block(5, 7, 2, 15, 21, 2, cream);
      for (let i = 0; i < 2; i++) {
        tank(27, 12 + i * 13, 2, 5, 12 + i * 4, i ? red : ivory);
        let h = 12 + i * 7;
        disk(10, 12 + i * 10, t, 3, h, rust);
        for (let j = 2; j < h; j += 6)
          disk(10, 12 + i * 10, t + j, 3, 3, ivory);
        disk(10, 12 + i * 10, t + h, 3, 1, steel);
      }
      crate(6, 31, gold);
      crate(11, 31, red);
    } else if (k === 4) {
      disk(19, 19, 2, 15, 4, steel);
      disk(19, 19, 6, 15, 3, ivory);
      disk(19, 19, 9, 14, 3, glass);
      disk(19, 19, 12, 15, 1, red);
      for (let i = 0; i < 14; i++) {
        const a = ~~Math.sqrt(196 - i * i);
        disk(19, 19, 13 + i, a, 1, ivory);
        box(17, 19, 13 + i, 4, a + 1, 1, steel);
        box(18, 19, 13 + i, 2, a + 1, 1, glass);
      }
      box(15, 32, 2, 8, 3, 6, red);
      box(16, 34, 2, 6, 1, 5, ink);
    } else if (k === 5) {
      let t = 2;
      for (let j = 0; j < Math.min(4, f); j++) {
        t = block(5, 5, t, 27 - j * 5, 27 - j * 5, 1, wall);
        if (j < 3) garden(6, 27 - j * 5, t, 25 - j * 5);
      }
      ac(7, 7, t);
      tower(14, 8, t, 9);
    } else if (k === 6) {
      for (let i = 5; i < 30; i += 15)
        for (let j = 5; j < 30; j += 10) {
          box(i + 5, j + 3, 2, 2, 2, 4, steel);
          for (let a = 0; a < 8; a++) {
            box(i, j + a, 7 - ~~(a / 2), 13, 1, 1, a % 4 === 0 ? blue : solar);
            for (let b = 0; b < 13; b += 4)
              box(i + b, j + a, 7 - ~~(a / 2), 1, 1, 1, blue);
          }
        }
    } else if (k === 8) {
      disk(19, 19, 2, 15, 1, steel);
      disk(19, 19, 3, 12, 1, paint);
      disk(19, 19, 3, 11, 1, road);
      disk(19, 19, 4, 5, 4, ink);
      disk(19, 19, 8, 6, 31, ivory);
      for (const [a, b] of [
        [10, 19],
        [28, 19],
        [19, 10],
        [19, 28],
      ]) {
        disk(a, b, 4, 3, 3, steel);
        disk(a, b, 7, 3, 15, red);
        disk(a, b, 22, 3, 3, white);
        disk(a, b, 25, 2, 3, red);
        disk(a, b, 28, 1, 2, red);
      }
      disk(19, 19, 29, 6, 3, red);
      disk(19, 19, 35, 6, 3, glass);
      for (let i = 0; i < 7; i++)
        disk(19, 19, 39 + i * 2, 6 - i, 2, i > 3 ? red : white);
      for (let i = 0; i < 6; i++) {
        box(6, 7, 2 + i * 7, 5, 5, 6, steel);
        box(5, 6, 8 + i * 7, 7, 7, 1, gold);
      }
      box(8, 9, 34, 12, 2, 2, steel);
      tower(8, 9, 44, 8);
    } else if (k === 9) {
      box(3, 3, 1, 32, 32, 1, ivory);
      disk(20, 20, 2, 13, 1, curb);
      disk(20, 20, 2, 12, 1, mint);
      disk(20, 20, 2, 11, 1, sea);
      for (let j = 0; j < 11; j++) {
        const a = ~~(r() * 18),
          b = ~~(r() * 18);
        box(10 + a, 11 + b, 2, 2, 1, 1, mint);
      }
      for (let i = 6; i < 34; i += 7) {
        tree(i, 32, 5 + ~~(r() * 6));
        tree(32, i, 3 + ~~(r() * 6));
      }
      disk(22, 22, 3, 5, 2, ivory);
      disk(22, 22, 5, 4, 1, leaf);
      tree(22, 22, 12);
    } else if (k === 10) {
      for (let i = 0; i < 2; i++) {
        const x = 5 + 14 * i;
        box(x, 5, 2, 13, 21, 9, wall);
        box(x + 2, 26, 2, 9, 1, 7, steel);
        for (let j = 0; j < 4; j++) box(x + 2, 26, 3 + j * 2, 9, 1, 1, grey);
        for (let j = 0; j < 7; j++) {
          box(x + j, 5, 11, 13 - j * 2, 21, 1 + ~~(j / 2), i ? rust : steel);
          for (let a = 0; a < 21; a += 5)
            box(
              x + j,
              5 + a,
              12 + ~~(j / 2),
              13 - j * 2,
              1,
              1,
              i ? rock : grey,
            );
        }
      }
      for (let i = 0; i < 4; i++) crate(4 + i * 6, 30, i % 2 ? red : gold);
    } else {
      block(6, 6, 2, 24, 24, 2, wall);
      for (let i = 0; i < 4; i++) {
        disk(18, 18, 18 + i * 8, 7 - i, 7, i % 2 ? wall : accent);
        disk(18, 18, 25 + i * 8, 8 - i, 1, steel);
      }
      disk(18, 18, 48, 10, 2, ink);
      disk(18, 18, 50, 11, 2, ivory);
      disk(18, 18, 52, 10, 4, sea);
      disk(18, 18, 56, 11, 2, ivory);
      disk(18, 18, 58, 8, 1, red);
      tower(18, 18, 59, 14);
    }
    if (k !== 1) crate(30, 31, accent);
    if (sx % 2 !== 0)
      for (let i = 7; i <= 31; i += 8)
        if (r() < 0.54) tree(40, i, 3 + ~~(r() * 6));
    if (sy % 2 !== 0)
      for (let i = 8; i <= 32; i += 8)
        if (r() < 0.54) tree(i, 41, 4 + ~~(r() * 5));
  } else {
    for (let i = 0; i < 2 + r() * 7; i++) {
      const a = 2 + ~~(r() * 5),
        x = 8 + ~~(r() * 20),
        y = 8 + ~~(r() * 20);
      disk(x, y, 1, a, 2, rust);
      disk(x, y, 3, a - 1, a, rock);
      disk(x, y, 3 + a, a - 1, 1, clay);
    }
  }
  return mesh(grid, height, colors, light, beacon, step);
}
