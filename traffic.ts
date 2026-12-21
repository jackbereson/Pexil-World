import * as T from "three";
import { coords, pitch } from "./src/world";

import type { Population } from "./src/population";
import type { MotionReport } from "./src/residents";
export function traffic(scene: T.Scene | T.Group, size: number) {
  const boxes = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshLambertMaterial(),
    128 * 6,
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
  // Four courier loops per 600-unit district. Keep flight paths above the
  // tallest landmark antenna.
  const districts = Math.ceil(size / 12);
  const drones = new T.InstancedMesh(
    boxes.geometry,
    new T.MeshBasicMaterial(),
    districts * districts * 4 * 8,
  );
  drones.frustumCulled = false;
  drones.name = "courier-drones";
  scene.add(boxes, smoke, drones);
  const matrix = new T.Matrix4(),
    color = new T.Color();
  const paints = [0xffb532, 0xf1dcc1, 0xc8412c, 0x56b8bb];
  let count = 0,
    fumes = 0;
  const prior = new Map<number, number>();
  let old: Float32Array | undefined;
  function fly(time: number, night: boolean) {
    const span = (size * pitch) / districts;
    drones.count = 0;
    for (let i = 0; i < districts * districts * 4; i++) {
      const cell = Math.floor(i / 4);
      const cx = 50 + ((cell % districts) + 0.5 - districts / 2) * span;
      const cz =
        50 + (Math.floor(cell / districts) + 0.5 - districts / 2) * span;
      const angle = time * (0.17 + (i % 4) * 0.024) + i * 2.4;
      const dx = Math.cos(angle),
        dz = Math.sin(angle);
      const radius = span * (0.15 + (i % 4) * 0.09);
      const x = cx + dx * radius,
        z = cz + dz * radius;
      const y = 171 + (i % 4) * 4 + Math.sin(time * 2 + i);
      function part(
        u: number,
        v: number,
        h: number,
        w: number,
        d: number,
        t: number,
        paint: number,
      ) {
        matrix.set(
          -dz * w,
          0,
          -dx * d,
          x - dz * u - dx * v,
          0,
          t,
          0,
          y + h,
          dx * w,
          0,
          -dz * d,
          z + dx * u - dz * v,
          0,
          0,
          0,
          1,
        );
        drones.setMatrixAt(drones.count, matrix);
        drones.setColorAt(drones.count++, color.set(paint));
      }
      part(0, 0, 0, 7, 4, 2, night ? 0x7483bc : 0xe4dbcb);
      part(0, 0, -1.8, 4, 3, 2, 0xcf623a);
      part(3, 0, 0, 1.4, 3, 1.5, 0xbfffff);
      part(0, 0, 0, 2, 10, 1, 0x353057);
      for (const side of [-1, 1]) {
        part(0, side * 4, 1, 5, 2, 1.3, 0x25233f);
        part(-1, side * 4, 1.8, 3, 1.4, 0.6, side < 0 ? 0xff316a : 0x24ffee);
      }
    }
  }
  function update(
    time: number,
    refineries: Map<number, {height:number; x:number; z:number}>,
    night: boolean,
    population: Population,
    paused: boolean,
    trackedCar?: number,
  ) {
    count = fumes = 0;
    fly(time, night);
    const report = population.motion;
    const previous = population.priorMotion;
    if (old !== previous?.cars) {
      old = previous?.cars;
      prior.clear();
      if (old) for (let j = 0; j < old.length; j += 5) prior.set(old[j], j);
    }
    const alpha = paused
      ? 1
      : Math.min(1, (performance.now() - population.received) / 100);
    function drawCar(
      current: MotionReport,
      before: MotionReport | undefined,
      j: number,
      index: number | undefined,
    ) {
      const cars = current.cars;
      const i = cars[j];
      const component = (k: number) =>
        before && index !== undefined
          ? T.MathUtils.lerp(before.cars[index + k], cars[j + k], alpha)
          : cars[j + k];
      const px = component(1),
        py = component(2),
        dx = component(3),
        dy = component(4);
      const length = Math.hypot(dx, dy);
      const height = current.heights[j / 5];
      const deck =
        index === undefined
          ? height
          : T.MathUtils.lerp(
              before?.heights[index / 5] ?? height,
              height,
              alpha,
            );
      const ux = length > 0.001 ? dx / length : cars[j + 3],
        uy = length > 0.001 ? dy / length : cars[j + 4];
      // Match the grade of the deck, including vehicles stopped on a ramp.
      const grade = current.grades[j / 5];
      const slope =
        index === undefined
          ? grade
          : T.MathUtils.lerp(
              before?.grades[index / 5] ?? grade,
              grade,
              alpha,
            );
      const cos = 1 / Math.hypot(1, slope),
        sin = cos * slope;
      function part(
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
        c: number,
      ) {
        matrix.set(
          ux * w * cos,
          -ux * h * sin,
          -uy * d,
          px + ux * (x * cos - y * sin) - uy * z,
          w * sin,
          h * cos,
          0,
          1 + y * cos + x * sin + deck,
          uy * w * cos,
          -uy * h * sin,
          ux * d,
          py + uy * (x * cos - y * sin) + ux * z,
          0,
          0,
          0,
          1,
        );
        boxes.setMatrixAt(count, matrix);
        boxes.setColorAt(count++, color.set(c));
      }
      if (i >= 100000) {
        part(0, 0.7, 0, 10, 1.4, 4, 0x292033);
        part(-1.4, 2.5, 0, 6.2, 3.6, 4.2, (i - 100000) % 3 === 1 ? 0x49c4ae : (i - 100000) % 3 === 2 ? 0xec6574 : 0xe49e4c);
        part(3.2, 1.8, 0, 3.1, 2.6, 4, 0xefe2bc);
        part(3.6, 3.1, 0, 2.4, 0.8, 3.7, 0x284553);
        part(4.8, 1.4, 0, 0.4, 0.7, 3.5, 0xffe9bb);
        part(-4.9, 1.6, 0, 0.4, 0.7, 3.7, 0xff624f);
        return;
      }
      part(0, 0.7, 0, 8, 1.4, 3.8, 0x292033);
      part(0, 1.6, 0, 9, 1.4, 3.6, paints[i % 4]);
      part(2, 2.8, 0, 3, 1.5, 3.5, 0x234052);
      part(2, 3.6, 0, 3, 0.5, 3.6, 0xffe9bb);
      part(-2, 3, 0, 4, 2, 3.6, i % 3 ? paints[i % 4] : 0x978485);
      part(4.6, 1.8, 0, 0.5, 0.7, 3, night ? 0xffffcc : 0xfdd684);
    }
    const live = population.latest;
    if (trackedCar !== undefined && live && report !== live) {
      const offset = live.cars.findIndex(
        (id, i) => i % 5 === 0 && id === trackedCar,
      );
      if (offset >= 0) {
        const before = population.priorReport;
        const index = before?.cars.findIndex(
          (id, i) => i % 5 === 0 && id === trackedCar,
        ) ?? -1;
        drawCar(live, before, offset, index < 0 ? undefined : index);
      }
    }
    if (report) {
      for (let j = 0; j < report.cars.length && count + 6 <= boxes.instanceMatrix.count; j += 5) {
        const id = report.cars[j];
        if (report !== live && id === trackedCar) continue;
        drawCar(report, previous, j, prior.get(id));
      }
    }
    refineries.forEach((emitter, i) => {
      if (fumes + 9 > smoke.instanceMatrix.count) return;
      const [x, y] = coords(i, size);
      for (let j = 0; j < 9; j++) {
        const t = (j / 9 + time * 0.17 + i * 0.21) % 1;
        const s = 1.5 + Math.sin(Math.PI * t) * 4;
        matrix
          .makeScale(s, s * 0.88, s)
          .setPosition(
            x * pitch + emitter.x + t * t * 19,
            emitter.height + t * 25,
            y * pitch + emitter.z + Math.sin(9 * t + i) * 1.6,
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
    for (const m of [boxes, smoke, drones]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
  return update;
}
