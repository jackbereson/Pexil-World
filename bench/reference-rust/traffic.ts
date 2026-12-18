import * as T from "three";
import { coords, pitch } from "./src/world";

// Keep vehicles on the outer through streets, clear of the fountain.
export function traffic(scene: T.Scene) {
  const boxes = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshLambertMaterial(),
    48 * 6,
  );
  const smoke = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    }),
    2400,
  );
  boxes.frustumCulled = smoke.frustumCulled = false;
  boxes.receiveShadow = true;
  scene.add(boxes, smoke);
  const matrix = new T.Matrix4(),
    color = new T.Color();
  const paints = [0xffb532, 0xf1dcc1, 0xc8412c, 0x56b8bb];
  let count = 0,
    fumes = 0;
  function update(
    time: number,
    refineries: Set<number>,
    night: boolean,
    size: number,
  ) {
    count = fumes = 0;
    for (let i = 0; i < 48; i++) {
      const lane = [-156, -56, 144, 244][i % 4];
      const dir = i % 8 < 4 ? 1 : -1;
      const swap = i % 16 >= 8;
      const a = dir * (((i * 77 + time * (10 + (i % 3))) % 560) - 280) + 45;
      function part(
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
        c: number,
      ) {
        const u = a + x * dir,
          v = lane + (z + 2.5) * dir;
        matrix
          .makeScale(swap ? d : w, h, swap ? w : d)
          .setPosition(swap ? v : u, 1 + y, swap ? u : v);
        boxes.setMatrixAt(count, matrix);
        boxes.setColorAt(count++, color.set(c));
      }
      part(0, 0.7, 0, 8, 1.4, 3.8, 0x292033);
      part(0, 1.6, 0, 9, 1.4, 3.6, paints[i % 4]);
      part(2, 2.8, 0, 3, 1.5, 3.5, 0x234052);
      part(2, 3.6, 0, 3, 0.5, 3.6, 0xffe9bb);
      part(-2, 3, 0, 4, 2, 3.6, i % 3 ? paints[i % 4] : 0x978485);
      part(4.6, 1.8, 0, 0.5, 0.7, 3, night ? 0xffffcc : 0xfdd684);
    }
    refineries.forEach((i) => {
      if (fumes + 9 > smoke.instanceMatrix.count) return;
      const [x, y] = coords(i, size);
      for (let j = 0; j < 9; j++) {
        const t = (j / 9 + time * 0.17 + i * 0.21) % 1;
        const s = 1.5 + Math.sin(Math.PI * t) * 4;
        matrix
          .makeScale(s, s * 0.88, s)
          .setPosition(
            x * pitch + 10 + t * t * 19,
            38 + t * 25,
            y * pitch + 22 + Math.sin(9 * t + i) * 1.6,
          );
        smoke.setMatrixAt(fumes, matrix);
        smoke.setColorAt(
          fumes++,
          color.set(night ? 0x514b68 : j % 2 ? 0xd6b8a0 : 0x98828a),
        );
      }
    });
    boxes.count = count;
    smoke.count = fumes;
    for (const m of [boxes, smoke]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
  return update;
}
