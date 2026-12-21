import type { Population } from "./population";
import * as T from "three";
import type { Lot } from "./world";
import type { SpecialtyRoute } from "./management";

export function transit(scene: T.Scene | T.Group, size: number) {
  const cube = new T.BoxGeometry(),
    matrix = new T.Matrix4(),
    color = new T.Color();
  function batch(capacity: number, luminous = false) {
    const mesh = new T.InstancedMesh(
      cube,
      luminous ? new T.MeshBasicMaterial() : new T.MeshLambertMaterial(),
      capacity,
    );
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.receiveShadow = !luminous;
    scene.add(mesh);
    return mesh;
  }
  const half = size * 25,
    first = 50 - half,
    last = 50 + half;
  const structures = batch(size * 116 + 1000),
    strips = batch(size * 70 + 800, true);
  const moving = batch(3000),
    lights = batch(4200, true);
  const paths = batch(size * size * 8);
  const walkers = batch(512 * 5, true);
  const pin = new T.Mesh(
    new T.ConeGeometry(2.6, 4.5, 4),
    new T.MeshBasicMaterial({
      color: 0xffdf42,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  );
  pin.rotation.z = Math.PI;
  pin.renderOrder = 100;
  scene.add(pin);
  const pavement = 0x988c99,
    steel = 0x494967,
    ink = 0x242339,
    white = 0xebe5dc,
    cyan = 0x36edff,
    pink = 0xff4187,
    amber = 0xffba48;
  function box(
    m: T.InstancedMesh,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    angle = 0,
  ) {
    if (m.count >= m.instanceMatrix.count) return;
    const a = Math.cos(angle),
      b = Math.sin(angle);
    matrix.set(a * w, 0, b * d, x, 0, h, 0, y, -b * w, 0, a * d, z, 0, 0, 0, 1);
    m.setMatrixAt(m.count, matrix);
    m.setColorAt(m.count++, color.set(c));
  }
  function upload(m: T.InstancedMesh) {
    for (const attr of [m.instanceMatrix, m.instanceColor]) {
      if (!attr || !m.count) continue;
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, m.count * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
  const lineColors = [cyan, pink, 0xb9fa52];
  // Longitudinal coordinates are shared with the simulation. C runs along Z.
  for (const [line, accent] of lineColors.entries()) {
    const vertical = line === 2,
      axis = line === 1 ? -156 : 144,
      level = vertical ? 58 : 28;
    const center = vertical ? 20 : 70,
      spacing = vertical ? 150 : 200;
    function rail(
      m: T.InstancedMesh,
      u: number,
      h: number,
      v: number,
      l: number,
      t: number,
      d: number,
      c: number,
      angle = 0,
    ) {
      if (vertical) box(m, axis + v, h, u, d, t, l, c, -angle);
      else box(m, u, h, axis + v, l, t, d, c, angle);
    }
    for (const v of [-5, 5]) {
      rail(structures, 50, level - 3, v, half * 2, 3, 8, steel);
      rail(structures, 50, level - 1, v, half * 2, 1, 7, ink);
      rail(strips, 50, level - 3, v + 4.1, half * 2, 0.65, 0.4, accent);
      for (const delta of [-2, 2])
        rail(
          structures,
          50,
          level - 0.4,
          v + delta,
          half * 2,
          0.5,
          0.65,
          white,
        );
    }
    for (let u = first + 20; u < last; u += 50) {
      if (vertical && [-156, 144, 244].some((c) => Math.abs(c - u) < 32))
        continue;
      for (const v of [-8, 8]) {
        rail(structures, u, level / 2 - 2, v, 3, level - 5, 2.5, steel);
        rail(structures, u, level - 9, v, 6, 3, 4, ink);
        rail(strips, u, level - 9, v, 6.1, 0.7, 4.1, accent);
      }
      rail(structures, u, level - 6, 0, 7, 4, 22, steel);
    }
    const west = Math.floor((half + center - 105) / spacing),
      east = Math.floor((half - center - 5) / spacing);
    for (let s = -west; s <= east; s++) {
      const u = center + s * spacing;
      const interchange = vertical ? s === -1 || s === 1 : s === 0;
      for (const dir of [-1, 1]) {
        const v = dir * 11;
        rail(structures, u, level - 1.5, v, 52, 3, 5, steel);
        const lift = interchange ? Math.max(level, 43) : level;
        rail(structures, u + 16, lift / 2, dir * 10, 4, lift, 3, ink);
        rail(strips, u + 16, lift / 2, dir * 10 + 1.6, 1, lift, 0.3, accent);
        rail(strips, u, level, v - dir * 2.3, 52, 0.4, 0.45, accent);
        for (const dx of [-23, 23])
          rail(structures, u + dx, level + 4, v + dir * 2, 1, 10, 1, white);
        rail(structures, u, level + 9, v, 50, 1, 4, 0x285278);
        rail(strips, u, level + 9, v + 2.1, 50, 0.5, 0.35, accent);
      }
      // One to three illuminated bars identify the line at each platform.
      rail(structures, u - 21, level + 6, 14, 8, 6, 1, ink);
      for (let k = 0; k <= line; k++)
        rail(strips, u - 21 + 2 * k - line, level + 6, 15, 1, 4, 1, accent);
      if (s === -west || s === east) {
        rail(structures, u, level - 2, 0, 34, 2, 4, steel);
        for (const dz of [-5, 5])
          rail(
            structures,
            u,
            level - 0.4,
            0,
            32,
            0.5,
            0.65,
            white,
            Math.atan2(dz * 2, 30),
          );
      }
    }
  }
  // Passenger walkways link both platforms and the four lifts above each hub.
  for (const z of [-156, 144]) {
    for (const sign of [-1, 1]) {
      box(structures, 120, 42, z + 10 * sign, 73, 2, 4, steel);
      box(strips, 120, 42, z + 10 * sign + 2.1, 73, 0.6, 0.4, amber);
      box(structures, 144 + 10 * sign, 42, z + 16, 4, 2, 56, steel);
      box(strips, 146.1 + 10 * sign, 42, z + 16, 0.4, 0.6, 56, amber);
    }
  }
  // Four two-way ramps around the crossing, using the simulation's quadratic paths.
  for (const westEast of [-106, 24])
    for (const northSouth of [174, 294]) {
      function at(t: number) {
        const low = Math.min(westEast + 156, 90) * 0.2;
        const high = Math.min(344 - northSouth, 140) * 0.35;
        return new T.Vector3(
          -56 + (westEast + 56) * (1 - t) ** 2,
          1 + low + (high - low) * t,
          244 + (northSouth - 244) * t * t,
        );
      }
      for (let j = 0; j < 24; j++) {
        const a = at(j / 24),
          b = at((j + 1) / 24);
        const center = a.clone().lerp(b, 0.5);
        const dir = b.sub(a),
          len = dir.length();
        const lateral = new T.Vector3(-dir.z, 0, dir.x).normalize();
        const normal = lateral.clone().cross(dir).normalize();
        const frame = new T.Matrix4().makeBasis(
          dir.normalize(),
          normal,
          lateral,
        );
        function strip(
          m: T.InstancedMesh,
          offset: number,
          up: number,
          width: number,
          depth: number,
          c: number,
        ) {
          const pos = center
            .clone()
            .addScaledVector(lateral, offset)
            .addScaledVector(normal, up);
          matrix
            .copy(frame)
            .scale(new T.Vector3(len + 1, depth, width))
            .setPosition(pos);
          m.setMatrixAt(m.count, matrix);
          m.setColorAt(m.count++, color.set(c));
        }
        strip(structures, 0, -0.86, 10, 1.7, 0x424055);
        if (j > 3 && j < 20)
          for (const side of [-1, 1]) {
            strip(structures, side * 4.9, 0.4, 0.45, 1, steel);
            strip(strips, side * 4.9, 1, 0.5, 0.25, 0xff7952);
          }
        if (j % 2 === 0) strip(strips, 0, 0.1, 0.4, 0.2, white);
      }
    }
  // Both corridors use the elevation profiles sampled in traffic.rs.
  function span(
    x: number,
    y: number,
    dx: number,
    dy: number,
    northSouth = false,
  ) {
    const angle = Math.atan2(dy, dx),
      length = Math.hypot(dx, dy);
    function beam(
      mesh: T.InstancedMesh,
      z: number,
      h: number,
      width: number,
      thick: number,
      paint: number,
    ) {
      box(mesh, x + dx / 2, y + dy / 2 + h, z, length, thick, width, paint);
      const idx = mesh.count - 1;
      matrix
        .makeRotationZ(angle)
        .scale(new T.Vector3(length, thick, width))
        .setPosition(x + dx / 2, y + dy / 2 + h, z);
      if (northSouth) {
        matrix.premultiply(new T.Matrix4().makeRotationY(-Math.PI / 2));
        matrix.setPosition(-56 - (z - 244), y + dy / 2 + h, x + dx / 2);
      }
      mesh.setMatrixAt(idx, matrix);
    }
    beam(structures, 244, -1, 12, 2, ink);
    for (const side of [-1, 1]) {
      beam(structures, 244 + side * 5.6, 0.7, 0.8, 1.5, steel);
      beam(strips, 244 + side * 5.6, 1.5, 0.6, 0.3, northSouth ? cyan : amber);
    }
    beam(strips, 244, 0.06, 0.45, 0.12, white);
    for (let u = 14; u < dx - 8; u += 32) {
      const along = x + u,
        top = y + (dy * u) / dx;
      const side = Math.floor(u / 32) % 2 ? 1 : -1;
      function fixture(
        mesh: T.InstancedMesh,
        v: number,
        rise: number,
        l: number,
        h: number,
        d: number,
        paint: number,
      ) {
        if (northSouth) box(mesh, -56 - v, top + rise, along, d, h, l, paint);
        else box(mesh, along, top + rise, 244 + v, l, h, d, paint);
      }
      fixture(structures, 5.6 * side, 4, 0.8, 8, 0.8, steel);
      fixture(structures, 4.3 * side, 8, 0.9, 0.8, 3.5, steel);
      fixture(
        strips,
        3.1 * side,
        7.55,
        1.3,
        0.55,
        1.8,
        northSouth ? cyan : amber,
      );
      if (dy === 0) {
        for (const lane of [-1, 1]) {
          for (let k = 0; k < 3; k++) {
            for (const sign of [-1, 1]) {
              const v = lane * 2.7 + sign * k * 0.55;
              const delta = (northSouth ? -lane : lane) * (1 - k);
              if (northSouth)
                box(
                  strips,
                  -56 - v,
                  top + 0.1,
                  along + delta,
                  0.65,
                  0.15,
                  1.25,
                  white,
                );
              else
                box(
                  strips,
                  along + delta,
                  top + 0.1,
                  244 + v,
                  1.25,
                  0.15,
                  0.65,
                  white,
                );
            }
          }
        }
      }
    }
  }
  span(-56, 1.05, 140, 49, true);
  span(84, 50.05, 120, 0, true);
  span(204, 50.05, 140, -49, true);
  for (const z of [-6, 26, 70, 111, 173, 216, 260, 294]) {
    const top = 1 + Math.min(z + 56, 344 - z, 140) * 0.35;
    for (const x of [-63.5, -48.5]) {
      box(structures, x, top / 2, z, 2.4, top - 2, 4, steel);
      box(strips, x, top - 6, z, 2.6, 1, 4.2, cyan);
    }
    box(structures, -56, top - 3, z, 18, 2, 5, steel);
  }
  for (
    let x = -156 - 400 * Math.floor((half - 12) / 400);
    x + 400 <= half + 44;
    x += 400
  ) {
    if (x < 144 - half) continue;
    span(x, 1.05, 90, 18);
    span(x + 90, 19.05, 220, 0);
    span(x + 310, 19.05, 90, -18);
    for (const u of [70, 130, 170, 230, 270, 330]) {
      const top = 1 + Math.min(u, 400 - u, 90) * 0.2;
      for (const z of [236, 252])
        box(structures, x + u, top / 2, z, 3, top - 2, 2.5, steel);
      box(structures, x + u, top - 3, 244, 4, 2, 19, steel);
    }
  }
  // Elevated direction gantries on the straight sections of the orbital highway.
  for (let s = -half + 200; s < half - 70; s += 200) {
    for (const edge of [first - 41, last + 41])
      for (const swap of [false, true]) {
        const place = (
          mesh: T.InstancedMesh,
          x: number,
          y: number,
          z: number,
          w: number,
          h: number,
          d: number,
          c: number,
        ) =>
          swap
            ? box(mesh, z, y, x, d, h, w, c)
            : box(mesh, x, y, z, w, h, d, c);
        for (const offset of [-10, 10])
          place(structures, s, 7, edge + offset, 1, 14, 1, steel);
        place(structures, s, 13, edge, 2, 5, 21, 0x157273);
        for (const v of [-5, 5]) {
          place(strips, s + 1.2, 13, edge + v, 0.6, 1, 5, white);
          place(strips, s + 1.2, 14, edge + v + 1, 0.6, 3, 1, white);
        }
      }
  }
  function rebuild(active: Map<number, T.Mesh>, _lots: Lot[]) {
    paths.count = 0;
    for (const plot of active.values()) {
      const { x, z } = plot.position;
      const ring = (x === 0 || x === 50) && (z === 0 || z === 50);
      if (ring) continue;
      const evenX = x % 100 === 0,
        evenZ = z % 100 === 0;
      if (evenX && evenZ) {
        for (const side of [36, 52]) {
          for (let stripe = 40; stripe <= 48; stripe += 2) {
            box(paths, x + side, 1.12, z + stripe, 3.6, 0.16, 1, white);
            box(paths, x + stripe, 1.12, z + side, 1, 0.16, 3.6, white);
          }
        }
      }
      const d = evenZ ? 38 : 50,
        w = evenX ? 38 : 50;
      box(
        paths,
        x + (evenX ? 36 : 1.5),
        1.65,
        z + d / 2,
        evenX ? 4 : 3,
        1.5,
        d,
        pavement,
      );
      box(paths, x + w / 2, 1.63, z + 36, w, 1.5, 4, pavement);
      if (z === 150) box(paths, x + w / 2, 1.65, z + 3, w, 1.5, 4, pavement);
    }
    upload(paths);
  }
  const coats = [0xff527c, cyan, white, amber, 0x9272ff, 0x57c68d];
  let old: Float32Array | undefined;
  const positions = new Map<number, number>();
  function update(
    time: number,
    cx: number,
    cz: number,
    w: number,
    h: number,
    population?: Population,
    paused = false,
    following = false,
  ) {
    moving.count = lights.count = walkers.count = 0;
    const report = population?.motion;
    const prior = population?.priorMotion;
    const alpha =
      paused || !population
        ? 1
        : Math.min(1, (performance.now() - population.received) / 100);
    pin.visible = following && !!report && report.rider >= 0;
    if (pin.visible && report) {
      const a = prior?.rider === report.rider ? alpha : 1;
      pin.position.set(
        T.MathUtils.lerp(prior?.rx ?? report.rx, report.rx, a),
        report.ry + 9 + Math.sin(time * 4),
        T.MathUtils.lerp(prior?.rz ?? report.rz, report.rz, a),
      );
    }
    if (old !== prior?.people) {
      positions.clear();
      old = prior?.people;
      if (old) for (let j = 0; j < old.length; j += 5) positions.set(old[j], j);
    }
    const people = report?.people;
    for (let j = 0; people && j < people.length; j += 5) {
      const id = people[j],
        idx = positions.get(id);
      const coord = (k: number) =>
        old && idx !== undefined
          ? T.MathUtils.lerp(old[idx + k], people[j + k], alpha)
          : people[j + k];
      const x = coord(1),
        z = coord(2),
        base = coord(3) - 2.25;
      // Snapshots contain current positions only. Keep the paused stance
      // independent of whether an earlier motion sample survived a restore.
      const vertical =
        !paused && old && idx !== undefined
          ? Math.abs(people[j + 2] - old[idx + 2]) >
            Math.abs(people[j + 1] - old[idx + 1])
          : false;
      const vehicle = people[j + 4];
      if (vehicle >= 10) {
        const y = coord(3);
        if (vehicle === 17 && y < 0) continue;
        const bearing =
          old && idx !== undefined
            ? Math.atan2(
                -(people[j + 2] - old[idx + 2]),
                people[j + 1] - old[idx + 1],
              )
            : 0;
        const length =
          vehicle === 10
            ? 19
            : vehicle === 11
              ? 12
              : vehicle === 13
                ? 18
                : vehicle === 14
                  ? 12
                  : vehicle === 15
                    ? 24
                    : vehicle === 16
                      ? 5
                      : 8;
        const width =
          vehicle === 13 || vehicle === 15 ? 11 : vehicle === 11 ? 6 : 5;
        const paint =
          vehicle === 11
            ? 0x2f83c2
            : vehicle === 12
              ? 0xe2b349
              : vehicle === 15
                ? 0xe0a957
                : 0x65bcd8;
        box(moving, x, y + 2, z, length, 3.6, width, paint, bearing);
        box(moving, x, y + 4, z, length * 0.74, 2, width * 0.8, ink, bearing);
        box(
          lights,
          x,
          y + 5.05,
          z,
          length * 0.58,
          0.65,
          width * 0.48,
          white,
          bearing,
        );
        if (vehicle === 13 || vehicle === 14) {
          box(
            moving,
            x,
            y + 1.8,
            z,
            length * 0.46,
            1,
            width * 1.6,
            white,
            bearing,
          );
        } else if (vehicle === 15) {
          box(moving, x, y + 7, z, length, 6, width * 0.85, 0xe7daca, bearing);
        } else if (vehicle === 12) {
          box(moving, x, y + 6, z, 1, 5, 1, steel, bearing);
        } else if (vehicle === 11) {
          box(
            moving,
            x,
            y + 0.2,
            z,
            length * 1.1,
            1,
            width * 0.92,
            steel,
            bearing,
          );
        }
        continue;
      }
      const step =
        people[j + 4] === 1 || people[j + 4] === 5
          ? 0
          : 0.52 * Math.sin(time * 10 + id);
      for (const dir of [-1, 1])
        box(
          walkers,
          x + dir * (vertical ? 0.34 : step),
          base + 3,
          z + dir * (vertical ? step : 0.34),
          0.57,
          1.55,
          0.57,
          ink,
        );
      box(walkers, x, base + 4.45, z, 1.6, 1.65, 1.35, coats[id % 6]);
      box(
        walkers,
        x,
        base + 5.8,
        z,
        1.16,
        1.15,
        1.16,
        id % 2 ? 0xe69b73 : 0xffca98,
      );
      box(walkers, x, base + 6.4, z, 1.3, 0.55, 1.3, ink);
      if (walkers.count === walkers.instanceMatrix.count) break;
    }
    const fleet = report?.trains;
    for (let j = 0; fleet && j < fleet.length; j += 5) {
      const center = T.MathUtils.lerp(
        prior?.trains[j] ?? fleet[j],
        fleet[j],
        alpha,
      );
      const z = T.MathUtils.lerp(
        prior?.trains[j + 1] ?? fleet[j + 1],
        fleet[j + 1],
        alpha,
      );
      if (
        Math.abs(center - cx - z + cz) > w * 1.42 + 95 ||
        Math.abs(center - cx + z - cz) > h * 2.84 + 265
      )
        continue;
      const line = Math.abs(fleet[j + 2]) - 1,
        vertical = line === 2;
      const accent = lineColors[line];
      function car(
        m: T.InstancedMesh,
        u: number,
        y: number,
        v: number,
        l: number,
        h: number,
        d: number,
        c: number,
      ) {
        if (vertical) box(m, center + v, y + 30, z + u, d, h, l, c);
        else box(m, center + u, y, z + v, l, h, d, c);
      }
      const open =
        fleet[j + 4] < 7 || (fleet[j + 4] >= 16 && fleet[j + 4] < 32);
      if (open)
        for (const dx of [-12, 0, 12])
          car(lights, dx, 31, 0, 2.5, 5, 7.6, 0xffffbb);
      if (fleet[j + 3] > 0)
        car(lights, 0, 35.85, 0, (16 * fleet[j + 3]) / 36, 0.3, 2, amber);
      for (let i = -2; i <= 2; i++) {
        const u = i * 21;
        car(moving, u, 29, 0, 21, 2, 6, ink);
        car(moving, u, 32, 0, 20, 5, 7, white);
        car(moving, u, 35, 0, 17, 1.4, 6, steel);
        car(moving, u, 32, 0, 20.2, 2.7, 7.2, ink);
        car(lights, u, 30.2, 0, 20.1, 0.7, 7.3, accent);
        for (let k = -2; k <= 2; k++)
          car(
            lights,
            u + k * 3.6,
            32.3,
            3.65,
            2.8,
            1.6,
            0.25,
            k % 2 ? 0xffde95 : accent,
          );
      }
    }
    for (const dir of [-1, 1]) {
      const accent = dir === 1 ? cyan : pink;
      // Blimps follow a slow racetrack above the skyline.
      const a = time * 0.057 + dir * 1.57,
        rx = half * 0.59,
        rz = half * 0.36;
      const x = 120 + rx * Math.cos(a),
        z0 = 120 + rz * Math.sin(a),
        y = 206 + dir * 10 + Math.sin(time);
      const heading = Math.atan2(-rz * Math.cos(a), -rx * Math.sin(a));
      const hull = (
        m: T.InstancedMesh,
        u: number,
        v: number,
        b: number,
        l: number,
        k: number,
        d: number,
        c: number,
      ) =>
        box(
          m,
          x + Math.cos(heading) * u + Math.sin(heading) * b,
          y + v,
          z0 - Math.sin(heading) * u + Math.cos(heading) * b,
          l,
          k,
          d,
          c,
          heading,
        );
      hull(moving, 0, 0, 0, 39, 9, 10, steel);
      hull(moving, 0, 0, 0, 32, 13, 13, white);
      hull(moving, 0, 0, 0, 26, 15, 11, white);
      hull(moving, -2, -9, 0, 15, 4, 7, ink);
      hull(moving, -17, 5, 0, 7, 10, 2, 0xd83c56);
      hull(moving, -16, 0, 0, 6, 1, 21, 0xd83c56);
      hull(lights, 0, 0, 0, 34, 2, 13.3, accent);
      hull(lights, 19.6, 0, 0, 1, 2, 5, amber);
      for (let i = -2; i <= 2; i++)
        hull(lights, i * 2.6 - 2, -9, 0, 1.7, 1.4, 7.2, cyan);
    }
    for (const m of [moving, lights, walkers]) upload(m);
  }
  function preview() {
    const group = new T.Group();
    for (const source of [structures, strips, paths]) {
      const mesh = source.clone();
      mesh.userData.sharedGeometry = true;
      mesh.userData.sharedMaterial = true;
      group.add(mesh);
    }
    return group;
  }
  return { rebuild, update, preview };
}

// Route geometry comes from the worker's authoritative route report. Display
// it on demand when the transportation report is open.
export function specialtyRouteOverlay(scene: T.Group) {
  const line = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      depthTest: false,
    }),
  );
  line.renderOrder = 12;
  line.visible = false;
  scene.add(line);
  const physical = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshLambertMaterial(),
    8192,
  );
  physical.count = 0;
  physical.frustumCulled = false;
  physical.castShadow = true;
  physical.receiveShadow = true;
  scene.add(physical);
  const matrix = new T.Matrix4(),
    rotation = new T.Quaternion();
  const a = new T.Vector3(),
    b = new T.Vector3(),
    direction = new T.Vector3(),
    midpoint = new T.Vector3(),
    scale = new T.Vector3();
  const xAxis = new T.Vector3(1, 0, 0),
    color = new T.Color();
  const palette: Record<SpecialtyRoute["mode"], number> = {
    rail: 0x79e4ee,
    ferry: 0x43b2fc,
    cable: 0xf5c563,
    skyport: 0x9ce0ff,
    shuttle: 0xd28aff,
    airship: 0xfecf80,
    bridge: 0x5ce29f,
    walkway: 0xa7ef8d,
    lift: 0xfdd682,
    tunnel: 0xe2b4ff,
  };
  const beam = (width: number, height: number, paint: number) => {
    const length = direction.length();
    if (length < 1 || physical.count >= physical.instanceMatrix.count) return;
    rotation.setFromUnitVectors(xAxis, direction.clone().normalize());
    midpoint.copy(a).add(b).multiplyScalar(0.5);
    scale.set(length, height, width);
    matrix.compose(midpoint, rotation, scale);
    physical.setMatrixAt(physical.count, matrix);
    physical.setColorAt(physical.count++, color.setHex(paint));
  };
  let key = "";
  return (routes: SpecialtyRoute[], visible: boolean) => {
    line.visible = visible && routes.length > 0;
    physical.visible = routes.length > 0;
    const next = JSON.stringify(routes.map((r) => [r.mode, r.path]));
    if (next === key) return;
    key = next;
    const positions: number[] = [],
      colors: number[] = [];
    physical.count = 0;
    for (const route of routes) {
      for (let i = 1; i < route.path.length; i++) {
        color.setHex(palette[route.mode]);
        for (const [x, z, y] of [route.path[i - 1], route.path[i]]) {
          positions.push(x, Math.max(2, y) + 0.8, z);
          colors.push(color.r, color.g, color.b);
        }
        const [x1, z1, y1] = route.path[i - 1],
          [x2, z2, y2] = route.path[i];
        a.set(x1, y1 - 0.6, z1);
        b.set(x2, y2 - 0.6, z2);
        direction.subVectors(b, a);
        if (route.mode === "rail") {
          if (Math.abs(y2 - y1) > 4 && Math.hypot(x2 - x1, z2 - z1) < 1)
            continue;
          beam(4, 0.65, 0x384b5a);
          const horizontal = Math.hypot(direction.x, direction.z);
          if (horizontal > 1) {
            const ox = (-direction.z / horizontal) * 1.25,
              oz = (direction.x / horizontal) * 1.25;
            a.x += ox;
            a.z += oz;
            b.x += ox;
            b.z += oz;
            a.y += 0.6;
            b.y += 0.6;
            beam(0.28, 0.25, 0xd6e4ed);
            a.x -= 2 * ox;
            a.z -= 2 * oz;
            b.x -= 2 * ox;
            b.z -= 2 * oz;
            beam(0.28, 0.25, 0xd6e4ed);
          }
        } else if (
          route.mode === "bridge" ||
          route.mode === "walkway" ||
          route.mode === "lift"
        ) {
          beam(3.6, 0.7, 0x8496a6);
        } else if (route.mode === "cable") {
          beam(0.32, 0.32, 0x49515d);
        }
      }
    }
    physical.instanceMatrix.needsUpdate = true;
    if (physical.instanceColor) physical.instanceColor.needsUpdate = true;
    line.geometry.dispose();
    line.geometry = new T.BufferGeometry();
    line.geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(positions, 3),
    );
    line.geometry.setAttribute(
      "color",
      new T.Float32BufferAttribute(colors, 3),
    );
    line.geometry.computeBoundingSphere();
  };
}
