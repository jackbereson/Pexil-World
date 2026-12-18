import type * as T from "three";
// Merge contiguous strips on the three visible faces. Double sided shadow casters.
export function mesh(
  g: Uint8Array,
  height: number,
  colors: T.Color[],
  light: number,
  beacon: number,
  step: number,
) {
  const side = 50 / step,
    layer = side * side;
  const pos: number[] = [],
    rgb: number[] = [],
    norm: number[] = [],
    idx: number[] = [];
  function face(
    x: number,
    y: number,
    z: number,
    w: number,
    c: number,
    axis: number,
    ao: number,
  ) {
    const i = pos.length / 3,
      col = colors[c],
      glow = c === light ? 2 : c === beacon ? 4 : 0;
    if (axis === 0)
      pos.push(x, y - 1, z, x, y, z, x, y, z + w, x, y - 1, z + w);
    else if (axis === 1)
      pos.push(x, y, z, x + w, y, z, x + w, y + 1, z, x, y + 1, z);
    else pos.push(x, y, z, x, y, z + 1, x + w, y, z + 1, x + w, y, z);
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    for (let j = 0; j < 4; j++) {
      norm.push(+(axis === 0), +(axis === 2), +(axis === 1));
      rgb.push(col.r * ao + glow, col.g * ao, col.b * ao);
    }
  }
  for (let z = 0; z < height; z++)
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        const i = x + y * side + z * layer,
          c = g[i];
        if (!c) continue;
        if (!g[i + layer] && !(x && g[i - 1] === c && !g[i + layer - 1])) {
          let w = 1;
          while (x + w < side && g[i + w] === c && !g[i + w + layer]) w++;
          face(
            x,
            z + 1,
            y,
            w,
            c,
            2,
            (y < side - 1 && g[i + layer + side]) || (y && g[i + layer - side])
              ? z === 0
                ? 0.93
                : 0.78
              : 1,
          );
        }
        if (
          (x === side - 1 || !g[i + 1]) &&
          !(y && g[i - side] === c && (x === side - 1 || !g[i - side + 1]))
        ) {
          let w = 1;
          while (
            y + w < side &&
            g[i + side * w] === c &&
            (x === side - 1 || !g[i + side * w + 1])
          )
            w++;
          face(x + 1, z + 1, y, w, c, 0, 1);
        }
        if (
          (y === side - 1 || !g[i + side]) &&
          !(x && g[i - 1] === c && (y === side - 1 || !g[i + side - 1]))
        ) {
          let w = 1;
          while (
            x + w < side &&
            g[i + w] === c &&
            (y === side - 1 || !g[i + w + side])
          )
            w++;
          face(x, z, y + 1, w, c, 1, 1);
        }
      }
  if (step > 1) for (let i = 0; i < pos.length; i++) pos[i] *= step;
  return {
    positions: new Uint8Array(pos),
    normals: new Int8Array(norm),
    colors: new Float32Array(rgb),
    indices:
      pos.length / 3 >= 65535 ? new Uint32Array(idx) : new Uint16Array(idx),
  };
}
