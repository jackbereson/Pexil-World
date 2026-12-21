import { facadeArt } from "./facade.ts";
import * as T from "three";
import type { Lot } from "./world";

// The core publishes the number of completed steps, not the last step's index.
export function verticalGreen(completed: number, node: number) {
  return ((Math.floor(Math.max(0, completed - 1) / 4) + node) & 1) === 1;
}

function adTexture(label: string, tint: string, index: number) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#10082fea";
  g.fillRect(7, 7, 114, 50);
  g.shadowColor = g.strokeStyle = g.fillStyle = tint;
  g.shadowBlur = 7;
  g.lineWidth = 3;
  g.strokeRect(7, 7, 114, 50);
  g.fillRect(7, 6, 30, 5);
  g.fillRect(87, 54, 34, 5);
  g.font = "900 32px monospace";
  g.textAlign = "center";
  g.fillText(label, 76, 44, 76);
  g.beginPath();
  if (index === 0) {
    g.arc(24, 32, 10, 0, Math.PI * 2);
    g.moveTo(12, 40);
    g.lineTo(36, 24);
  } else if (index === 1) {
    g.moveTo(14, 31);
    g.lineTo(34, 31);
    g.arc(24, 31, 10, 0, Math.PI);
    for (let x = 18; x <= 30; x += 6) {
      g.moveTo(x, 26);
      g.lineTo(x + 3, 19);
    }
  } else if (index === 2) {
    g.fillRect(21, 21, 6, 22);
    g.fillRect(13, 29, 22, 6);
  } else {
    for (let x = 13; x < 29; x += 9) {
      g.moveTo(x, 22);
      g.lineTo(x + 8, 32);
      g.lineTo(x, 42);
    }
  }
  g.stroke();
  g.fillStyle = "white";
  g.shadowBlur = 3;
  g.fillText(label, 76, 44, 76);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

export function streets(scene: T.Scene | T.Group, size: number) {
  const clock = { value: 0 },
    strength = { value: 1 };
  const cube = new T.BoxGeometry(),
    plane = new T.PlaneGeometry();
  function batch(
    geometry: T.BufferGeometry,
    material: T.Material,
    capacity: number,
  ) {
    const m = new T.InstancedMesh(geometry, material, capacity);
    m.count = 0;
    m.frustumCulled = false;
    scene.add(m);
    return m;
  }
  const hardware = batch(cube, new T.MeshBasicMaterial(), size * size * 4);
  const bulbs = batch(cube, new T.MeshBasicMaterial(), size * size * 2);
  const ads = [
    ["ORBIT", "#00ecff"],
    ["RAMEN", "#ff297d"],
    ["MED", "#33ffbf"],
    ["RUSH", "#ffad11"],
    ["KITSU", "#ff2186"],
    ["NOVA", "#1defff"],
    ["APEX", "#ffb020"],
    ["GATE", "#ff295c"],
    ["B-09", "#ff4a35"],
    ["ARC", "#54efff"],
    ["AERO", "#ffd338"],
    ["PULSE", "#ed59ff"],
  ].map(([name, color], i) => {
    const map =
      i < 4 || i >= 8
        ? adTexture(name, color, i)
        : new T.CanvasTexture(facadeArt(name, color, i === 4));
    map.colorSpace = T.SRGBColorSpace;
    const material = new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
    });
    material.onBeforeCompile = (s) => {
      s.uniforms.clock = clock;
      s.uniforms.strength = strength;
      s.fragmentShader =
        "uniform float clock,strength;\n" +
        s.fragmentShader.replace(
          "#include <map_fragment>",
          `
   #include <map_fragment>
   float band=fract(vMapUv.y-clock*.32);
   diffuseColor.rgb*=strength*(.93+.07*sin(vMapUv.y*64.)+.55*smoothstep(.88,1.,band));
   if(${i === 4 ? "true" : "false"}){
     float pulse=.5+.5*sin(clock*2.+vMapUv.y*14.);
     diffuseColor.rgb+=vec3(.06,.015,.21)*pulse;
     diffuseColor.rgb*=.89+.11*cos(vMapUv.y*380.+clock*4.);
     diffuseColor.a*=.83+.12*pulse;
   }
   diffuseColor.a*=.95+.05*sin(vMapUv.y*64.);
   `,
        );
    };
    return batch(plane, material, Math.min(size * size * 2, 4096));
  });
  const hub = new T.Group();
  scene.add(hub);
  hub.position.set(44, 0, 44);
  const globe = new T.Mesh(
    new T.SphereGeometry(12, 40, 24),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { clock },
      vertexShader: `varying vec3 n; varying vec2 st;
  void main(){n=normalMatrix*normal; st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 n; varying vec2 st; uniform float clock;
  void main(){
   vec2 grid=abs(fract(st*vec2(16.,10.)+.5)-.5);
   float line=1.-smoothstep(.02,.09,min(grid.x,grid.y));
   float rim=pow(1.-abs(n.z),2.);
   float scan=smoothstep(.9,1.,fract(st.y-clock*.23));
   vec3 col=mix(vec3(.055,.006,.36),vec3(.0,.8,1.),st.y)+vec3(.14,.8,1.)*(line*.65+rim+scan);
   gl_FragColor=vec4(col,.65+.25*line+.1*sin(gl_FragCoord.y*3.));
   #include <colorspace_fragment>
  }`,
    }),
  );
  const ring = new T.Mesh(
    new T.TorusGeometry(17, 0.64, 6, 64),
    new T.MeshBasicMaterial({ color: 0xff48ae }),
  );
  ring.rotation.set(1.14, 0.45, -0.3);
  const beam = new T.Mesh(
    new T.CylinderGeometry(9, 2, 15, 24, 1, true),
    new T.MeshBasicMaterial({
      color: 0x16edff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  beam.position.y = 14;
  hub.add(globe, ring, beam);
  const mat = new T.Matrix4(),
    color = new T.Color();
  const lights: { node: number; start: number; walkOnly: boolean }[] = [];
  let previousPhase = -1;
  let previousCrossings: Uint8Array | undefined;
  function panel(
    index: number,
    side: boolean,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
  ) {
    const ad = ads[index];
    if (ad.count >= ad.instanceMatrix.count) return;
    mat.set(
      side ? 0 : w,
      0,
      side ? 1 : 0,
      x,
      0,
      h,
      0,
      y,
      side ? -w : 0,
      0,
      side ? 0 : 1,
      z,
      0,
      0,
      0,
      1,
    );
    ad.setMatrixAt(ad.count++, mat);
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
  ) {
    hardware.setMatrixAt(
      hardware.count,
      mat.makeScale(w, h, d).setPosition(x, y, z),
    );
    hardware.setColorAt(hardware.count++, color.set(c));
  }
  function rebuild(active: Map<number, T.Mesh>, lots: Lot[]) {
    lights.length = 0;
    previousPhase = -1;
    for (const m of [hardware, bulbs, ...ads]) m.count = 0;
    hub.visible = false;
    const n = size / 2;
    for (const [id, mesh] of active) {
      const { x, z } = mesh.position;
      if (x === 0 && z === 0) hub.visible = true;
      if (x % 100 === 0 && z % 100 === 0) {
        const node = (z / 100 + n / 2 - 1) * n + x / 100 + n / 2 - 1;
        // The far corner has only two links. The central ring yields to circulating traffic.
        const ring = x === 0 && z === 0;
        const walkOnly = ring || node === n * n - 1;
        lights.push({ node, start: bulbs.count, walkOnly });
        for (const vertical of [false, true]) {
          const arm = ring ? 22 : 8;
          const a = x + 44 + (vertical ? -arm : 8),
            b = z + 44 + (vertical ? 8 : -arm);
          if (walkOnly) {
            box(a, 4, b, 1.2, 6, 1.2, 0x343050);
            box(a, 7.5, b, 3.2, 3, 3.2, 0x110e26);
            bulbs.setMatrixAt(
              bulbs.count++,
              mat.makeScale(2.3, 2.2, 2.3).setPosition(a + 1, 7.5, b + 1),
            );
            continue;
          }
          box(a, 7, b, 1.2, 12, 1.2, 0x343050);
          box(a, 14, b, 3.6, 7, 3.6, 0x110e26);
          box(a, 17.7, b, 4, 0.6, 4, 0x736680);
          box(a, 7.5, b, 3.2, 3, 3.2, 0x110e26);
          for (const h of [15.6, 12.5, 7.5]) {
            bulbs.setMatrixAt(
              bulbs.count++,
              mat.makeScale(2.3, 2.2, 2.3).setPosition(a + 1, h, b + 1),
            );
          }
        }
      }
      const { kind, levels, variant } = lots[id];
      const west = (x / 50) % 2 !== 0,
        north = (z / 50) % 2 !== 0;
      if (kind === 26 && west && !north) {
        panel(7, false, x + 19, 80, z + 35.5, 19, 92);
        panel(8, false, x + 45, 148, z + 6.6, 53, 18);
      } else if (kind === 26 && !west && !north) {
        panel(8, true, x + 36.5, 82, z + 6, 36, 16);
        panel(4, false, x + 21, 67, z + 35.5, 19, 72);
      } else if (kind === 27 && west) {
        panel(9, false, x + 44, 107, z + 35.6, 52, 20);
      } else if (kind === 27) {
        panel(5, true, x + 34.5, 60, z + 18, 22, 96);
      } else if (kind === 28 && !north) {
        panel(10, true, x + 34.5, 73, z, 43, 12);
        panel(10, false, x + 19, 13, z + 34.5, 28, 12);
      } else if (kind === 29 && !west && !north) {
        panel(11, true, x + 36.5, 18, z - 6, 36, 16);
        panel(11, false, x - 6, 18, z + 31.5, 37, 15);
      } else if (kind === 21) {
        panel(7, false, x + 27.5, 57, z + 34.5, 9, 76);
        panel(6, true, x + 34.5, 58, z + 20, 17, 64);
      } else if (kind === 19) {
        panel(2, false, x + 19, 9, z + 36.5, 24, 8);
      } else if (kind === 17) {
        panel(4, false, x + 19, 65, z + 35.3, 30, 99);
        panel(5, true, x + 35.3, 65, z + 19, 30, 99);
        panel(0, false, x + 19, 9, z + 37.3, 28, 9);
      } else if (kind === 16) {
        panel(7, false, x + 8, 48, z + 34.4, 11, 59);
        panel(3, false, x + 19, 90, z + 35, 34, 13);
        panel(5, true, x + 35, 48, z + 16, 14, 52);
      } else if (kind === 15) {
        panel(5, false, x + 7.5, 49, z + 34.6, 9, 43);
        panel(0, true, x + 35, 63, z + 11, 19, 10);
      } else if (kind === 14) {
        panel(6, true, x + 36.5, 42, z + 20, 14, 55);
        panel(0, false, x + 19, 67, z + 32.5, 21, 10);
      }
      if (kind !== 1 && !(kind === 0 && levels >= 3 && id % 3 === 0)) continue;
      const style = Math.imul(id + variant, 0x9e3779b1) >>> 28;
      if (kind === 0 && style % 2 === 0) {
        panel(5, false, x + 25, 6 + levels * 3.5, z + 29, 8, levels * 7);
        continue;
      }
      if (kind === 1 && style % 3 === 0) {
        panel(1 + (style % 2), true, x + 32.5, 9, z + 16, 21, 10);
        continue;
      }
      const ad = ads[kind === 1 ? 1 + (style % 2) : style % 2 ? 3 : 0];
      if (ad.count >= ad.instanceMatrix.count) continue;
      const y = 4 + 7 * (kind === 1 ? Math.min(2, levels) : levels);
      // The side sign projects across the lower corner of the Prism screen
      // one row behind this roof. Use the front mount to keep both readable.
      const prismBehind = lots[id - size]?.kind === 17;
      if (style & 4 && !prismBehind) {
        box(x + 30, y + 0.6, z + 16, 2, 1.2, 18, 0x271d43);
        box(x + 30, y + 1.3, z + 16, 1, 0.5, 16, 0x55ddff);
        mat
          .makeRotationY(Math.PI / 2)
          .scale(new T.Vector3(25, 13, 1))
          .setPosition(x + 30, y + 8, z + 16);
      } else {
        box(x + 19, y + 0.6, z + 26, 19, 1.2, 2, 0x271d43);
        box(x + 19, y + 1.3, z + 26, 17, 0.5, 1, 0x55ddff);
        mat.makeScale(29, 14, 1).setPosition(x + 19, y + 9, z + 26);
      }
      ad.setMatrixAt(ad.count++, mat);
    }
    for (const m of [hardware, bulbs, ...ads]) {
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, m.count * 16);
      m.instanceMatrix.needsUpdate = true;
    }
    if (hardware.instanceColor) hardware.instanceColor.needsUpdate = true;
  }
  function update(
    seconds: number,
    time: number,
    tick: number,
    crossings?: Uint8Array,
  ) {
    clock.value = seconds;
    strength.value = [0.62, 1, 1.45][time];
    globe.rotation.y = seconds * 0.36;
    globe.position.y = ring.position.y = 25 + Math.sin(seconds * 1.6);
    ring.rotation.y = 0.45 + 0.15 * Math.sin(seconds);
    const phase = Number(verticalGreen(tick, 0));
    if (previousPhase === phase && previousCrossings === crossings) return;
    previousCrossings = crossings;
    previousPhase = phase;
    for (const { node, start, walkOnly } of lights) {
      for (let i = 0; i < (walkOnly ? 2 : 6); i++) {
        const vertical = i >= 3;
        const remaining = crossings?.[node] ?? 0;
        const green = !remaining && vertical === verticalGreen(tick, node);
        if (walkOnly || i % 3 === 2) {
          bulbs.setColorAt(
            start + i,
            color.set(
              remaining === 14
                ? 0x35ff99
                : remaining > 0 && remaining < 14
                  ? 0xffae32
                  : 0xaa2539,
            ),
          );
          continue;
        }
        bulbs.setColorAt(
          start + i,
          color.set(
            i % 3 ? (green ? 0x23ff94 : 0x073e39) : green ? 0x532038 : 0xff203a,
          ),
        );
      }
    }
    if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
  }
  function preview() {
    const group = new T.Group();
    for (const source of [hardware, bulbs, ...ads, hub]) {
      const snapshot = source.clone();
      snapshot.traverse((object) => {
        if (!(object instanceof T.Mesh)) return;
        object.userData.sharedGeometry = true;
        object.userData.sharedMaterial = true;
      });
      group.add(snapshot);
    }
    return group;
  }
  return { rebuild, update, preview };
}
