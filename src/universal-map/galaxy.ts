import { strategic, sectorReport, type GalaxyLayer } from "./galaxy-layers";
import * as T from "three";
import { cloudDrift, cloudNoise } from "./space-sky";
import { bodies, celestial, type Sector } from "./catalog";
import type { Campaign } from "../campaign";

const luminous = {
  transparent: true,
  blending: T.AdditiveBlending,
  depthWrite: false,
};

// The spiral and dust use the same galactic coordinates as the sector pins.
function nebula(seed: number) {
  const material = new T.ShaderMaterial({
    ...luminous,
    uniforms: {
      reveal: { value: 1 },
      offset: { value: (seed % 997) / 17 },
      drift: { value: new T.Vector4(0, 0, 0, 0) },
    },
    vertexShader: `
      varying vec2 plane;
      void main() {
        plane = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec2 plane;
      uniform float offset, reveal;
      ${cloudNoise}
      void main() {
        // Snap the emission field to small galactic pixels, preserving camera motion.
        vec2 q = floor(plane * 29. + .5) / 29.;
        float r = length(q);
        vec2 p = q*.26 + offset;
        float warp = cloud(p + drift.xy);
        float dust = cloud(p*3.1 + warp*2. + 2.*drift.zw);
        float knots = noise(p*17. + dust*4.);
        float phase = atan(q.y, q.x + .0001) - r*.243;
        float bend = .16*sin(phase + r*.34) + .09*cos(2.*phase-r*.5);
        float lane = 4.*(phase-bend) + (warp-.5)*3.6;
        float arm = .5 + .5*cos(lane);
        float band = pow(arm, 4.) * (.76 + .24*cos(phase+r*.38));
        float gas = pow(max(0.,dust*1.45 + warp*.85 - .61),2.);
        float shadow = 1. - .84*pow(.5+.5*cos(lane-1.25),8.)*smoothstep(.25,.65,dust);
        vec3 hue = mix(vec3(.05,.73,.87),vec3(.66,.27,1.),
                       smoothstep(-.75,.8,sin(phase+warp*2.)));
        hue = mix(hue,vec3(1.,.28,.48),smoothstep(.59,.81,warp));
        vec3 light = hue*(.09 + .72*gas)*(.09 + .95*band)*shadow;
        light += vec3(.57,.87,1.)*band*gas*smoothstep(.6,.95,knots)*.62;
        float core = length(q * vec2(.82,1.25));
        light += vec3(1.,.46,.18)*exp(-core*.39)*(.33+.73*gas)*shadow;
        light += vec3(1.,.86,.62)*1.27*exp2(-core*core*.79);
        gl_FragColor = vec4(light,reveal*(1.-smoothstep(15.+2.*sin(phase),23.5,r)));
      }
    `,
  });
  const disc = new T.Mesh(
    new T.PlaneGeometry(54, 54).rotateX(-Math.PI / 2),
    material,
  );
  disc.position.y = -0.6;
  return disc;
}

function stardust(random: () => number) {
  const points = [];
  function armAngle(i: number, r: number) {
    const a = ((i % 4) * Math.PI) / 2;
    return (
      a +
      r * 0.243 +
      0.16 * Math.sin(a + r * 0.34) +
      0.09 * Math.cos(2 * a - r * 0.5)
    );
  }
  for (let i = 0; i < 9700; i++) {
    const field = i < 3200;
    const r = field ? Math.sqrt(random()) * 46 : Math.pow(random(), 0.8) * 21;
    const angle = field
      ? random() * Math.PI * 2
      : armAngle(i, r) + (random() + random() - 1) * 0.56;
    points.push(
      Math.cos(angle) * r,
      random() - 0.5,
      Math.sin(angle) * r,
      (field ? 0.5 : 1) * (0.08 + 0.92 * random() ** 5),
      0,
    );
  }
  // Small associations along the four arms and a wider halo of outlying
  // clusters. They share the dust draw call and never become map targets.
  for (let i = 0; i < 216; i++) {
    const outer = i >= 136;
    const r = outer ? 20 + random() * 17 : 3 + random() * 17;
    const angle = outer
      ? random() * Math.PI * 2
      : armAngle(i, r) + (random() - 0.5) * 0.76;
    const x = Math.cos(angle) * r,
      z = Math.sin(angle) * r;
    const width = 0.18 + random() * 0.78;
    const count = 28 + Math.floor(random() * 72);
    for (let j = 0; j < count; j++) {
      const t = random() * Math.PI * 2;
      const spread = width * random() ** 1.5;
      const light = j === 0 ? 1 : 0.11 + 0.69 * random() ** 3;
      points.push(
        x + Math.cos(t) * spread,
        (random() - 0.5) * spread,
        z + Math.sin(t) * spread,
        light * (outer ? 0.68 : 1),
        i + 1,
      );
    }
  }
  const geometry = new T.BufferGeometry();
  const data = new T.InterleavedBuffer(new Float32Array(points), 5);
  geometry.setAttribute(
    "position",
    new T.InterleavedBufferAttribute(data, 3, 0),
  );
  geometry.setAttribute("light", new T.InterleavedBufferAttribute(data, 1, 3));
  geometry.setAttribute(
    "cluster",
    new T.InterleavedBufferAttribute(data, 1, 4),
  );
  return new T.Points(
    geometry,
    new T.ShaderMaterial({
      ...luminous,
      uniforms: { reveal: { value: 1 }, seconds: { value: -1 } },
      vertexShader: `
      attribute float light, cluster;
      uniform float seconds;
      varying vec3 shade;
      void main() {
        shade = mix(vec3(1.,.72,.47),vec3(.58,.78,1.),smoothstep(2.,9.,length(position))) * light;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        gl_PointSize = 2. + 3. * light;
        // Derive phases without consuming the atlas RNG or moving any stars.
        if (cluster > 0. && seconds >= 0.) {
          float star = float(gl_VertexID);
          vec2 phase = fract(vec2(cluster*.618034, star*.414214)) * 6.283185;
          vec2 rate = vec2(.72, 1.24) + fract(vec2(cluster*.3473, star*.7331)) * vec2(.83, 1.5);
          vec2 wave = sin(phase + seconds * rate);
          shade *= 1. + .14 * wave.x + .10 * wave.y;
        }
      }
    `,
      fragmentShader: `
      uniform float reveal;
      varying vec3 shade;
      void main() {
        vec2 p = gl_PointCoord-.5;
        gl_FragColor = vec4(shade, reveal * exp2(-42.*dot(p,p)));
      }
    `,
    }),
  );
}

// Gabriel neighbors form a sparse, crossing-free visual guide in the atlas plane.
function connections(sites: T.Vector3[], route = false) {
  const vertices: number[] = [];
  sites.forEach((a, i) => {
    for (let j = i + 1; j < sites.length; j++) {
      const b = sites[j];
      if (
        sites.some(
          (c) =>
            c !== a &&
            c !== b &&
            (c.x - a.x) * (c.x - b.x) + (c.z - a.z) * (c.z - b.z) <= 0,
        )
      )
        continue;
      const side = new T.Vector3(b.z - a.z, 0, a.x - b.x)
        .normalize()
        .multiplyScalar(0.28);
      for (const k of [0, 1, 2, 2, 1, 3]) {
        const p = k < 2 ? a : b;
        const sign = k % 2 ? 1 : -1;
        vertices.push(
          p.x + sign * side.x,
          p.y,
          p.z + sign * side.z,
          sign,
          i,
          j,
        );
      }
    }
  });
  const geometry = new T.BufferGeometry();
  const data = new T.InterleavedBuffer(new Float32Array(vertices), 6);
  geometry.setAttribute(
    "position",
    new T.InterleavedBufferAttribute(data, 3, 0),
  );
  geometry.setAttribute(
    "sideOffset",
    new T.InterleavedBufferAttribute(data, 1, 3),
  );
  geometry.setAttribute("ends", new T.InterleavedBufferAttribute(data, 2, 4));
  return new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      ...luminous,
      side: T.DoubleSide,
      forceSinglePass: true,
      uniforms: {
        fade: { value: 1 },
        intensity: { value: route ? 1 : 0.58 },
        focus: { value: -1 },
      },
      vertexShader: `
      attribute float sideOffset;
      attribute vec2 ends;
      uniform float focus;
      varying float connected;
      varying float lateral;
      void main() {
        lateral = sideOffset;
        connected = 1.-step(.5, min(abs(ends.x-focus),abs(ends.y-focus)));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
      fragmentShader: `
      varying float lateral;
      uniform float fade, intensity;
      varying float connected;
      void main() {
        float d = lateral/max(length(vec2(dFdx(lateral),dFdy(lateral))),.00001);
        float a = .42*exp2(-3.3*d*d) + .045*exp2(-.24*d*d);
        gl_FragColor = vec4(mix(vec3(.19,.8,1.),vec3(1.,.7,.21),step(.9,intensity)), a*fade*(intensity+connected*1.9));
      }
    `,
    }),
  );
}

// Camera selection is independent of the active city's travel network.
export function addTravelLinks<K extends string | number>(
  root: T.Group,
  positions: Map<K, T.Vector3>,
  address: (body: (typeof bodies)[keyof typeof bodies]) => K,
) {
  const links = connections([...positions.values()]);
  root.add(links);
  const routes = new Map<K, ReturnType<typeof connections>>();
  let lastCampaign: Campaign | undefined;
  return (fade: number, campaign?: Campaign, focus = -1) => {
    links.material.uniforms.focus.value = focus;
    if (lastCampaign !== campaign) {
      lastCampaign = campaign;
      const origin = campaign?.colonies[campaign.active]?.world ?? "terra";
      const home = address(bodies[origin]);
      const destinations = new Set(
        campaign?.unlocked_worlds?.map((world) => address(bodies[world])),
      );
      destinations.delete(home);
      for (const [id, line] of routes) {
        if (line.userData.home === home && destinations.has(id)) continue;
        root.remove(line);
        line.geometry.dispose();
        line.material.dispose();
        routes.delete(id);
      }
      const from = positions.get(home);
      if (from)
        for (const id of destinations) {
          const to = positions.get(id);
          if (!to || routes.has(id)) continue;
          const line = connections([from, to], true);
          line.userData.home = home;
          root.add(line);
          routes.set(id, line);
        }
    }
    links.visible = fade > 0;
    links.material.uniforms.fade.value = fade;
    for (const route of routes.values()) {
      route.visible = links.visible;
      route.material.uniforms.fade.value = fade;
    }
  };
}

const palette = [0x7bcaff, 0xfa9d79, 0xb699ff, 0xffcd7d, 0x67eee4];
const beaconLight = `
      vec4 beaconLight(vec2 p, vec3 tint, float selected) {
        float r = length(p);
        vec3 color = mix(tint, vec3(.16,1.,.79),selected);
        float rays = exp(-32.*min(abs(p.x),abs(p.y))) * exp(-4.*r);
        float ring = selected * (1.-smoothstep(.008,.055,abs(r-.48)));
        vec3 glow = color * (exp(-5.*r) + .55*rays + .68*ring);
        glow += vec3(1.,.98,.94) * exp2(-115.*r*r);
        return vec4(glow,1.-smoothstep(.65,1.,r));
      }
`;

// Camera-facing stars share one draw call, including the selection ring.
export function sectorStars(count: number) {
  const material = new T.ShaderMaterial({
    ...luminous,
    uniforms: {
      selectedIndex: { value: -1 },
      seconds: { value: -1 },
      reveal: { value: 1 },
    },
    vertexShader: `
      uniform float selectedIndex, seconds, reveal;
      varying vec2 p;
      varying vec3 tint;
      varying float selected, brightness;
      void main() {
        float id = float(gl_InstanceID);
        selected = 1. - step(.5, abs(id - selectedIndex));
        float phase = fract(id * .618034) * 6.283185;
        float rate = .85 + fract(id * .3749);
        float pulse = seconds < 0. ? 0. :
          .105 * sin(seconds * rate + phase) + .045 * sin(seconds * 2.31 - phase);
        mat4 modelView = modelViewMatrix * instanceMatrix;
        float radius = length(modelView[0].xyz);
        brightness = reveal * (1. + pulse) * mix(.76, 1., smoothstep(.7, 1.2, radius));
        tint = instanceColor;
        p = position.xy;
        vec4 center = modelView[3];
        center.xy += p * radius;
        gl_Position = projectionMatrix * center;
      }
    `,
    fragmentShader: `
      varying vec2 p;
      varying vec3 tint;
      varying float selected, brightness;
      ${beaconLight}
      void main() {
        gl_FragColor = beaconLight(p, tint, selected);
        gl_FragColor.a *= brightness;
      }
    `,
  });
  return new T.InstancedMesh(new T.PlaneGeometry(2, 2), material, count);
}

export function sectorStarColor(index: number, known: boolean) {
  return known ? 0xffb853 : palette[index % palette.length];
}

// A glyph represents a sector, not an additional discoverable system.
const signatures = [
  "Red dwarf",
  "Blue giant",
  "Binary",
  "Pulsar",
  "Black hole",
  "Supernova",
] as const;
function signature(id: number) {
  const host =
    celestial.find((o) => o.sector === id && o.kind === "Pulsar") ??
    celestial.find((o) => o.sector === id && o.family === "Black holes") ??
    celestial.find((o) => o.sector === id && o.family === "Supernovae");
  if (host)
    return host.family === "Supernovae" ? 5 : host.kind === "Pulsar" ? 3 : 4;
  return id === 0 ? 6 : (id * 7 + Math.floor(id / 5)) % 3;
}
export function signatureName(id: number) {
  return signatures[signature(id)] ?? "Sol";
}

function beacons(sectors: Sector[], sites: T.Vector3[]) {
  const geometry = new T.PlaneGeometry(2, 2);
  geometry.setAttribute(
    "symbol",
    new T.InstancedBufferAttribute(
      new Float32Array(
        sectors.flatMap((s) => [s.id, signature(s.id), s.known]),
      ),
      3,
    ),
  );
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      selected: { value: -1 },
      seconds: { value: 0 },
      fog: { value: 0 },
      intel: { value: new Float32Array(64) },
      scale: { value: new T.Vector2(1, 1) },
    },
    vertexShader: `
      attribute vec3 symbol;
      uniform float intel[64];
      varying float sight;
      uniform float selected;
      uniform vec2 scale;
      varying vec2 p;
      varying vec3 data;
      void main() {
        float focus = 1.-step(.5,abs(symbol.x-selected));
        sight = intel[int(symbol.x)];
        data = vec3(symbol.y,focus,symbol.z);
        p = position.xy;
        vec4 center = modelViewMatrix * instanceMatrix[3];
        center.xy += p * mix(scale.x, scale.y, focus) * (1.24 + .35*focus + .37*step(.5,symbol.z));
        gl_Position = projectionMatrix * center;
      }
    `,
    fragmentShader: `
      uniform float seconds, fog;
      varying float sight;
      varying vec2 p;
      varying vec3 data;
      void main() {
        vec2 q = floor(p*24.+.5)/24.;
        float r = length(q), k = data.x;
        float d = r;
        vec3 hue = k < .5 ? vec3(1.,.22,.08) : k < 1.5 ? vec3(.22,.62,1.) : vec3(1.,.68,.32);
        float t = seconds*.52;
        vec3 fx = vec3(0.);
        if (k > 1.5 && k < 2.5) {
          vec2 axis = .16*vec2(cos(t),sin(t));
          d = min(length(q-axis),length(q+axis));
          hue = dot(q,axis)<0. ? vec3(.48,.69,1.) : hue;
        } else if (k > 2.5 && k < 3.5) {
          hue = vec3(.3,.99,1.);
          float beam = abs(dot(q,vec2(cos(t),sin(t))));
          fx = hue * exp(-25.*beam)*(1.-r);
        } else if (k > 3.5 && k < 4.5) {
          float disk = length(vec2(q.x*.56,(q.y+.28*q.x)*2.3));
          fx = hue*(exp(-23.*abs(disk-.21)) + exp(-33.*abs(r-.21)));
        } else if (k > 4.5 && k < 5.5) {
          hue = vec3(1.,.29,.48);
          float shell = .38+.055*sin(7.*atan(q.y,q.x+.001)+t);
          fx = hue * exp(-21.*abs(r-shell));
        }
        float size = k < .5 ? .72 : k < 1.5 ? 1.32 : 1.;
        float glow = exp(-5.*d/size);
        vec3 c = fx + hue*glow*1.7 + vec3(exp2(-108.*d*d/size));
        if (k > 3.5 && k < 4.5) c = r < .17 ? vec3(.012,.01,.04) : fx;
        c += data.y*vec3(.18,1.,.81)*exp(-37.*abs(r-.62));
        // Small satellites count catalogued systems at a glance.
        for (int i = 0; i < 4; i++) {
          if (float(i) >= data.z) break;
          float a = float(i)*1.57 + .66;
          vec2 delta = q-.69*vec2(cos(a),sin(a));
          c += vec3(.63,.99,1.)*exp(-240.*dot(delta,delta));
        }
        if (fog > .5 && sight < .5) {
          c = vec3(.58,.76,1.)*exp(-8.*r);
          c += data.y*vec3(.17,1.,.86)*exp(-34.*abs(r-.56));
        } else if (fog > .5 && sight < 1.5) c *= .65;
        float alpha = max(max(c.r,c.g),c.b);
        if (k > 3.5 && k < 4.5 && r < .17) alpha = 1.;
        gl_FragColor = vec4(c/max(.01,alpha),min(1.,alpha)*(1.-smoothstep(.75,1.,r)));
      }
    `,
  });
  const mesh = new T.InstancedMesh(geometry, material, sites.length);
  sites.forEach((p, i) =>
    mesh.setMatrixAt(i, new T.Matrix4().makeTranslation(p)),
  );
  mesh.renderOrder = 4;
  return mesh;
}

function sectorBorders(vertices: number[], neighbors: number[]) {
  const geometry = new T.BufferGeometry();
  const data = new T.InterleavedBuffer(new Float32Array(vertices), 6);
  geometry.setAttribute(
    "position",
    new T.InterleavedBufferAttribute(data, 3, 0),
  );
  geometry.setAttribute("neighbor", new T.Float32BufferAttribute(neighbors, 1));
  geometry.setAttribute("cell", new T.InterleavedBufferAttribute(data, 3, 3));
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      selected: { value: -1 },
      fade: { value: 1 },
      intel: { value: new Float32Array(64) },
      highlights: { value: Array.from({ length: 64 }, () => new T.Color(0)) },
      fog: { value: 0 },
    },
    vertexShader: `
      attribute vec3 cell;
      attribute float neighbor;
      varying float adjacent;
      varying vec2 plane;
      varying vec3 region;
      void main() {
        plane = position.xz;
        region = cell;
        adjacent = neighbor;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 plane;
      varying vec3 region;
      uniform float selected, fade, fog;
      uniform vec3 highlights[64];
      uniform float intel[64];
      varying float adjacent;
      void main() {
        float edge = region.x;
        float pixel = max(length(vec2(dFdx(edge), dFdy(edge))), 0.00001);
        float d = edge / pixel;
        float activeCell = 1.0 - step(0.5, abs(region.y - selected));
        float rim = 1.0 - smoothstep(17.0, 23.5, length(plane));
        float stroke = exp2(-1.6*d*d);
        float halo = exp2(-.012*d*d);
        float alpha = stroke * (.16 + .51 * activeCell)
                    + halo * (.014 + .17 * activeCell) + .045 * activeCell;
        vec3 ink = mix(vec3(0.18, 0.34, 0.55), vec3(0.10, 0.82, 0.74),
                       max(activeCell, region.z * 0.65));
        int id = int(region.y+.5);
        vec3 tint = highlights[id];
        float sight = intel[id];
        if (fog > .5 && sight < .5) {
          ink = mix(vec3(.003,.007,.019),vec3(.04,.25,.38),activeCell*stroke);
          alpha = .72 + .2*stroke;
        } else if (dot(tint,tint) > .0) {
          ink = tint;
          if (fog > .5) {
            vec3 other = highlights[int(adjacent+.5)];
            float frontier = step(.01, length(tint-other));
            float strength = sight > 1.5 ? 1. : .52;
            alpha = .19*strength + .08*activeCell + (.08+.16*activeCell)*stroke;
            alpha += frontier*strength*(.77*exp2(-.46*d*d)+.46*exp2(-.022*d*d));
            ink += frontier*stroke*.32;
          } else alpha += .24 + .45*stroke + .26*halo;
        } else if (fog > .5) alpha += .29;
        gl_FragColor = vec4(ink, alpha * rim * fade);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.renderOrder = 2;
  return mesh;
}

// Both ships are driven by reported campaign ticks. Pausing also freezes the
// jump marker. Dashed tracks are orders, distinct from the cyan lane guide.
function fleetMarkers(root: T.Group, sites: Map<number, T.Vector3>) {
  const ships = [0x56f4ff, 0xffbd53].map((color, index) => {
    const line = new T.Line(
      new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]),
      new T.LineDashedMaterial({
        color,
        dashSize: 0.36,
        gapSize: 0.16,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    line.frustumCulled = false;
    line.renderOrder = 5;
    const mesh = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          color: { value: new T.Color(color) },
          side: { value: index ? 1 : -1 },
          opacity: { value: 1 },
        },
        vertexShader: `
        uniform float side;
        varying vec2 uvp;
        void main(){
          uvp=position.xy;
          vec4 p=modelViewMatrix[3];
          p.xy+=vec2(side*1.02,-.6)+uvp*.91;
          gl_Position=projectionMatrix*p;
        }`,
        fragmentShader: `
        uniform vec3 color;
        uniform float side,opacity;
        varying vec2 uvp;
        void main(){
          vec2 p=floor(uvp*16.+.5)/16.;
          float d=max(abs(p.x)*1.55+p.y-.58, -.48-p.y+abs(p.x)*.4);
          float badge=step(length(p),.87);
          vec3 ink=mix(vec3(.012,.024,.055),color,1.-step(.0,d));
          if (side>0. && abs(p.y+.58)<.08 && abs(p.x)<.48) ink=color;
          gl_FragColor=vec4(ink,badge*opacity);
          #include <colorspace_fragment>
        }`,
      }),
    );
    mesh.renderOrder = 6;
    root.add(mesh, line);
    return { mesh, line };
  });
  return (layer: GalaxyLayer, fade: number, campaign?: Campaign) => {
    ships.forEach(({ mesh, line }, i) => {
      const f = campaign?.frontier.fleets[i];
      const a = f && sites.get(f.station),
        b = f && sites.get(f.destination);
      line.visible = mesh.visible = false;
      if (!campaign || !f || !a || !b || !strategic(layer) || fade <= 0) return;
      mesh.visible = true;
      mesh.material.uniforms.opacity.value = fade;
      mesh.position.copy(a);
      if (!f.arrival) return;
      const t = T.MathUtils.clamp(
        (campaign.tick - f.departure) / (f.arrival - f.departure),
        0,
        1,
      );
      mesh.position.lerp(b, t);
      line.visible = true;
      line.material.opacity = fade;
      const attr = line.geometry.getAttribute("position");
      attr.setXYZ(0, a.x, a.y, a.z);
      attr.setXYZ(1, b.x, b.y, b.z);
      attr.needsUpdate = true;
      if (!line.geometry.getAttribute("lineDistance"))
        line.computeLineDistances();
      const distances = line.geometry.getAttribute("lineDistance");
      distances.setX(1, a.distanceTo(b));
      distances.needsUpdate = true;
    });
  };
}

export function addGalaxy(root: T.Group, sectors: Sector[], seed: number) {
  const sites = sectors.map((s) =>
    new T.Vector3(...s.position).multiplyScalar(21),
  );
  const positions = new Map(sectors.map((s, i) => [s.id, sites[i]]));
  const updateFleets = fleetMarkers(root, positions);
  const updateLinks = addTravelLinks(root, positions, (body) => body.sector);

  const disc = nebula(seed);
  const dust = stardust(() => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  });
  root.add(disc, dust);
  const pins = beacons(sectors, sites);
  root.add(pins);
  const neighbors: number[] = [];
  const cells: number[] = [];
  const centers = sites.map(({ x, z }, i) => ({ sector: sectors[i], x, z }));
  for (const site of centers) {
    // Stable nearest-site sector bounds in the same galactic coordinate frame.
    let polygon: [number, number][] = [
      [-24, -24],
      [24, -24],
      [24, 24],
      [-24, 24],
    ];
    for (const other of centers) {
      if (site === other || !polygon.length) continue;
      const dx = other.x - site.x,
        dz = other.z - site.z;
      const bx = (site.x + other.x) / 2,
        bz = (site.z + other.z) / 2;
      const side = (v: [number, number]) => (v[0] - bx) * dx + (v[1] - bz) * dz;
      const clipped: [number, number][] = [];
      for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i],
          b = polygon[(i + 1) % polygon.length],
          fa = side(a),
          fb = side(b);
        if (fa <= 0) clipped.push(a);
        if (fa < 0 !== fb < 0) {
          const t = fa / (fa - fb);
          clipped.push([
            T.MathUtils.lerp(a[0], b[0], t),
            T.MathUtils.lerp(a[1], b[1], t),
          ]);
        }
      }
      polygon = clipped;
    }
    if (polygon.length < 3) continue;
    // Each triangle shades the inner half of one shared border. The
    // altitude at the site interpolates to zero along the opposite edge.
    const id = site.sector.id,
      known = site.sector.known ? 1 : 0;
    for (let i = 0; i < polygon.length; i++) {
      const [ax, az] = polygon[i],
        [bx, bz] = polygon[(i + 1) % polygon.length];
      const dx = bx - ax,
        dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 1e-6) continue;
      const altitude =
        Math.abs(dx * (site.z - az) - dz * (site.x - ax)) / length;
      // A shared Voronoi edge is equidistant from its two generating sites.
      let nearest = Infinity,
        neighbor = site.sector.id;
      for (const other of centers) {
        if (other === site) continue;
        const d =
          ((ax + bx) * 0.5 - other.x) ** 2 + ((az + bz) * 0.5 - other.z) ** 2;
        if (d < nearest) {
          nearest = d;
          neighbor = other.sector.id;
        }
      }
      neighbors.push(neighbor, neighbor, neighbor);
      cells.push(
        site.x,
        0,
        site.z,
        altitude,
        id,
        known,
        bx,
        0,
        bz,
        0,
        id,
        known,
        ax,
        0,
        az,
        0,
        id,
        known,
      );
    }
  }
  const borders = cells.length ? sectorBorders(cells, neighbors) : undefined;
  if (borders) root.add(borders);
  let lastCampaign: Campaign | undefined;
  let lastLayer: GalaxyLayer | undefined;
  const update = (
    selected: number,
    zoom: number,
    seconds: number,
    layer: GalaxyLayer,
    campaign?: Campaign,
  ) => {
    if (borders && (lastCampaign !== campaign || lastLayer !== layer)) {
      const u = borders.material.uniforms;
      u.fog.value = pins.material.uniforms.fog.value = Number(strategic(layer));
      for (const sector of sectors) {
        const state = campaign?.frontier.sectors[sector.id]?.state;
        u.intel.value[sector.id] = pins.material.uniforms.intel.value[
          sector.id
        ] = state === "live" ? 2 : state === "memory" ? 1 : 0;
        if (sector.id >= 0 && sector.id < 64)
          u.highlights.value[sector.id].setHex(
            campaign && layer !== "Atlas"
              ? sectorReport(layer, sector, campaign).color
              : 0,
          );
      }
      lastLayer = layer;
      lastCampaign = campaign;
    }
    dust.material.uniforms.seconds.value = seconds;
    cloudDrift(disc.material.uniforms.drift.value, seconds);
    pins.material.uniforms.selected.value = selected;
    pins.material.uniforms.seconds.value = Math.max(0, seconds);
    // The galaxy is already the parent scene at 4 + epsilon.
    const reveal = T.MathUtils.smoothstep(zoom, 4.04, 4.9);
    updateFleets(layer, T.MathUtils.smoothstep(zoom, 4.67, 5), campaign);
    disc.visible = dust.visible = reveal > 0;
    disc.material.uniforms.reveal.value = dust.material.uniforms.reveal.value =
      reveal;
    updateLinks(
      reveal * (1 - 0.48 * T.MathUtils.smoothstep(zoom, 5, 6)),
      campaign,
      sectors.findIndex((s) => s.id === selected),
    );
    if (borders) {
      borders.visible = reveal > 0;
      borders.material.uniforms.selected.value = selected;
      borders.material.uniforms.fade.value =
        layer === "Atlas"
          ? reveal * (1 - 0.58 * T.MathUtils.smoothstep(zoom, 5, 6))
          : reveal;
    }
  };
  return { update, scale: pins.material.uniforms.scale.value };
}
