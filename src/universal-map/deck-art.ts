import * as T from "three";
import { corridorRects, corridorWalls } from "./deck-corridors";
import { aimCityCamera, cityRenderer, environment } from "../lighting";
import { TileCache } from "../tiles";
import { pitch, type Lot } from "../world";
type CrewMember = {
  id: number;
  deck: number;
  homeDeck: number;
  homeName: string;
  workDeck: number;
  workName: string;
  targetDeck: number;
  targetName: string;
  liftTo: number | null;
  home: number;
  target: number;
  work: number;
  from: Point;
  to: Point;
  progress: number;
  duration: number;
};
type Quote = [number, number, number];
export interface StationOperations {
  enabled: boolean;
  balance: number;
  transferred: number;
  shipping: number;
  construction: number;
  wages: number;
  revenue: number;
  researchData: number;
  researchProduced: number;
  researchExported: number;
  researchDemand: number;
  materials: number;
  supplies: number;
  received: [number, number];
  consumed: [number, number];
  demand: number;
  crewTarget: number;
  dailyWages: number;
  reserveDays: number | null;
  berths: number;
  ships: {
    id: number;
    source: string;
    cargo: "material" | "support";
    quantity: number;
    arrival: number;
    remaining: number;
    status: "flight" | "waiting" | "unloading";
  }[];
  orbitalMaterials: number;
  orbitalSupplies: number;
  sourceMaterials: number;
  sourceSupplies: number;
  sourceFunding: number;
  sourceName: string;
}
export interface PressureZone {
  deck: number;
  pressure: number;
  safe: boolean;
  isolated: boolean;
  leak: boolean;
  repairTicks: number | null;
  canReopen: boolean;
}
export interface Deck {
  safety: {
    current: PressureZone;
    zones: PressureZone[];
    incidents: number;
    blockedBeds: number;
  };
  deckIndex: number;
  deckCount: number;
  stationCrew: number;
  assignedCrew: number;
  stationFree: number;
  operations: StationOperations;
  crew: CrewMember[];
  crewLocations: { id: number; deck: number; liftTo: number | null }[];
  aisleWidth: number;
  sectorLength: number;
  positions: [number, number, number][];
  passages: [Point, Point][];
  ports: Point[];
  expanded: boolean;
  tick: number;
  revision: number;
  payer: string;
  payerName: string;
  cash: number;
  materials: number;
  free: number;
  capacity: number;
  limiting: string;
  beds: number;
  air: number;
  water: number;
  power: number;
  launch: Quote;
  hulls: { arm: number; kind: number; ready: number }[];
  rooms: {
    hull: number;
    side: number;
    row: number;
    kind: number;
    ready: number;
  }[];
  catalog: [string, number, number, Quote, number, number, number, number][];
  shells: [string, number, Quote][];
}
export type Point = [number, number];
type Rect = [number, number, number, number];
export type Bay = {
  area: Rect;
  hull: number;
  side: number;
  row: number;
  room?: number;
};
export function layout(d: Deck) {
  const half = d.aisleWidth / 2;
  const bays: Bay[] = [];
  const hulls = d.hulls.map(({ arm: sector, kind }, hull) => {
    const [cx, cy, arm] = d.positions[hull];
    const len = kind === 3 ? d.sectorLength : d.shells[kind][1];
    function rect(x: number, y: number, w: number, l: number): Rect {
      const a = arm < 2 ? y : -y - l;
      return arm % 2 ? [cx + x, cy + a, w, l] : [cx + a, cy + x, l, w];
    }
    const bayOffset = (side: number) => (side ? half : -half - 2);
    for (let side = 0; side < 2; side++)
      for (let row = 0; row < len; row++) {
        const room = d.rooms.findIndex(
          (r) =>
            r.hull === hull &&
            r.side === side &&
            r.row <= row &&
            row < r.row + d.catalog[r.kind][2],
        );
        bays.push({
          area: rect(bayOffset(side), row, 2, 1),
          hull,
          side,
          row,
          room: room < 0 ? undefined : room,
        });
      }
    return {
      area: rect(-half - 2, 0, d.aisleWidth + 4, len),
      bayOffset,
      rect,
      len,
      arm,
      sector,
    };
  });
  const ports = d.ports;
  return { hulls, bays, ports };
}
export type Layout = ReturnType<typeof layout>;
export const project = (x: number, y: number): Point => [
  (x - y) * 16,
  (x + y) * 8,
];

// Each station lot covers two by two deck cells. A 32-hull chain fits even
// when every additional module extends the same arm.
const side = 576,
  cell = pitch / 2,
  deckHeight = 14;
const vacant: Lot = { kind: -1, levels: 1, variant: 0, locked: true };
// A single RGBA mask covers the entire deck. One texel represents one deck
// cell. Rectangles define the surface, and clear alpha leaves open space.
function deckBackground(scene: T.Scene) {
  const size = side * 2;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(size / 2, size / 2);
  const mask = new T.CanvasTexture(canvas);
  mask.generateMipmaps = false;
  mask.minFilter = mask.magFilter = T.NearestFilter;
  mask.flipY = false;
  const material = new T.ShaderMaterial({
    uniforms: {
      floorMask: { value: mask },
      cells: { value: size },
      alert: { value: 0 },
    },
    vertexShader: `
      varying vec2 deckUV;
      void main(){
        deckUV = vec2(uv.x, 1.0-uv.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D floorMask;
      uniform float cells;
      uniform float alert;
      varying vec2 deckUV;
      void main(){
        vec2 p = deckUV * cells;
        vec2 f = fract(p);
        float pixel = max(fwidth(p.x),fwidth(p.y));
        vec4 base = texture2D(floorMask, deckUV);
        if (base.a < .5) {
          // Reveal the cutaway edge only directly underneath solid deck.
          if(texture2D(floorMask, deckUV - vec2(.34/cells)).a < .5) discard;
          float edge = min(f.x, f.y);
          vec3 rim = edge < .09 ? vec3(.42,.32,.36) :
                     edge < .16 ? vec3(.17,.60,.61) : vec3(.18,.16,.23);
          gl_FragColor = vec4(rim,1.);
          return;
        }
        vec3 color = base.rgb;
        float detail = 1.-smoothstep(.055,.22,pixel);
        float seam = min(f.x,f.y);
        color *= 1.-.21*detail*(1.-smoothstep(.014,.014+pixel,seam));
        vec2 bolt = abs(abs(f-.5)-.39);
        if(max(bolt.x,bolt.y)<.023) color *= 1.-.45*detail;
        if(base.r>.9 && base.g>.7) {
          float line = base.b>.72 ? f.x : f.y;
          if(line<.05) color = mix(color,vec3(.99,.56,.19),detail);
        }
        color=mix(color,vec3(.69,.21,.16),alert);
        gl_FragColor = vec4(color,1.);
      }`,
  });
  const plane = new T.Mesh(
    new T.PlaneGeometry(size * cell, size * cell),
    material,
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = deckHeight - 0.5;
  plane.receiveShadow = plane.castShadow = false;
  scene.add(plane);
  let previous = "";
  let walls: ReturnType<typeof corridorWalls> | undefined;
  function clearWalls() {
    if (!walls) return;
    scene.remove(walls);
    walls.dispose();
    walls.geometry.dispose();
    walls.material.dispose();
    walls = undefined;
  }
  return {
    clear() {
      previous = "";
      mask.dispose();
      clearWalls();
    },
    update(d: Deck, plan: Layout) {
      material.uniforms.alert.value = d.safety.current.safe
        ? d.safety.current.leak
          ? 0.22
          : 0
        : 0.56;
      const key = d.hulls
        .map((h) => [h.arm, h.kind, +(h.ready <= d.tick)].join(":"))
        .join("/");
      if (key === previous) return;
      previous = key;
      ctx.clearRect(-size / 2, -size / 2, size, size);
      const half = d.aisleWidth / 2;
      const across = "#ffd7a9",
        along = "#ffdfbf";
      const corridors = corridorRects(d);
      clearWalls();
      walls = corridorWalls(corridors, plan, cell);
      walls.position.y = deckHeight;
      scene.add(walls);
      // Service strips line both sides. Paint the open lanes afterwards so
      // every intersection remains clear, regardless of passage order.
      ctx.fillStyle = "#72637a";
      for (const rect of corridors) ctx.fillRect(...rect);
      ctx.fillStyle = along;
      ctx.fillRect(-8, -8, 16, 16);
      for (const [[x, y], [u, v]] of d.passages) {
        ctx.fillStyle = x === u ? along : across;
        ctx.fillRect(
          Math.min(x, u) - half,
          Math.min(y, v) - half,
          Math.abs(x - u) + 2 * half,
          Math.abs(y - v) + 2 * half,
        );
      }
      // Open the strip between the ring or terminal and the first extension.
      for (const arm of [1, 3]) {
        if (!d.expanded) break;
        const extension = plan.hulls.find(
          (h, i) => i >= 4 && h.arm === arm && h.sector === arm,
        );
        if (extension) {
          ctx.fillStyle = along;
          ctx.fillRect(...extension.rect(-half, -2, d.aisleWidth, 2));
        }
      }
      for (const [i, h] of plan.hulls.entries()) {
        const ready = d.hulls[i].ready <= d.tick;
        ctx.fillStyle = ready ? "#997d85" : "#596379";
        ctx.fillRect(...h.area);
        if (ready) {
          ctx.fillStyle = h.arm % 2 ? along : across;
          ctx.fillRect(...h.rect(-half, 0, d.aisleWidth, h.len));
        }
      }
      mask.needsUpdate = true;
    },
  };
}

function deckLots(d: Deck, plan: Layout) {
  const lots = new Map<number, Lot>();
  function piece(
    kind: number,
    x: number,
    y: number,
    w: number,
    h: number,
    span = 1,
    transpose = false,
  ) {
    const left = Math.round(x * cell),
      top = Math.round(y * cell);
    for (
      let a = Math.floor(left / pitch);
      a < Math.ceil((left + w * cell) / pitch);
      a++
    ) {
      for (
        let b = Math.floor(top / pitch);
        b < Math.ceil((top + h * cell) / pitch);
        b++
      ) {
        const id = (b + side / 2 - 1) * side + a + side / 2 - 1;
        let lot = lots.get(id);
        if (!lot) {
          lot = { kind: 0, levels: 1, variant: 0, locked: true, deck: [] };
          lots.set(id, lot);
        }
        lot.deck!.push([
          kind,
          left - a * pitch,
          top - b * pitch,
          span,
          transpose,
        ]);
      }
    }
  }
  const half = d.aisleWidth / 2;
  if (d.expanded) {
    piece(31, -1, -141, 2, 2);
    for (const x of [-5, 4])
      for (const y of [-145, -136]) piece(32, x, y, 1, 1);
    for (const x of [-85, 83])
      for (const y of [-154, -152, -130, -128]) piece(35, x, y, 2, 2);
    for (const x of [-49, 47])
      for (const y of [27, 29, 31, 47, 49, 51]) piece(35, x, y, 2, 2);
  }
  for (const [i, hull] of plan.hulls.entries()) {
    const { arm, rect, len } = hull;
    const flip = arm % 2 === 0;
    for (let row = 0; row < len; row++) {
      piece(28, ...rect(-half - 2, row, 0.24, 1), 1, flip);
      piece(29, ...rect(half + 1.8, row, 0.48, 1), 1, flip);
    }
    const near = arm === 2 || (arm === 3 && !d.expanded) ? len - 0.24 : 0;
    for (const j of [-half, half - 2])
      piece(30, ...rect(j, near, 2, 0.24), 1, flip);
    if (hull.sector >= 4) continue;
    if (d.expanded && (i === 1 || i === 3)) continue;
    for (let j = len - 5; j < len - 1; j += 2)
      piece(
        35,
        ...rect(arm === 1 || arm === 2 ? half + 2 : -half - 4, j, 2, 2),
      );
  }
  if (d.deckIndex === 0) piece(31, -1, -1, 2, 2);
  if (d.deckCount > 1) piece(36, 3, 3, 2, 2);
  for (const a of [-7, 6])
    for (const b of [-7, 6]) piece(a * b > 0 ? 33 : 32, a, b, 1, 1);
  for (const room of d.rooms) {
    const part = plan.hulls[room.hull],
      length = d.catalog[room.kind][2];
    piece(
      room.ready <= d.tick ? room.kind : 34,
      ...part.rect(part.bayOffset(room.side), room.row, 2, length),
      length,
      part.arm % 2 === 0,
    );
  }
  return lots;
}

export function deckRenderer(canvas: HTMLCanvasElement) {
  const renderer = cityRenderer(canvas, true);
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 10000);
  const { material, sky, sun, ground, evening } = environment(scene, 12);
  ground.visible = false;
  sky.color.setHex(0xfff3ff);
  sky.intensity = 1.95;
  sun.color.setHex(0xffe0bb);
  sun.intensity = 2.28;
  evening.value = 0.21;
  const background = deckBackground(scene);
  const tiles = new TileCache(scene, material, side);
  const view = {
    x: 0,
    y: 0,
    seed: 0,
    sparse: true,
    lots: Array<Lot>(side * side).fill(vacant),
  };
  let pieces = new Map<number, Lot>(),
    stamp = "";
  const globe = new T.Mesh(
    new T.IcosahedronGeometry(22, 2),
    new T.MeshBasicMaterial({
      color: 0x0dc4ee,
      transparent: true,
      opacity: 0.52,
    }),
  );
  globe.position.y = deckHeight + 43;
  const net = new T.Mesh(
    new T.SphereGeometry(22.4, 12, 8),
    new T.MeshBasicMaterial({ wireframe: true, color: 0xaaffff }),
  );
  const ring = new T.Mesh(
    new T.TorusGeometry(29, 0.7, 5, 56),
    new T.MeshBasicMaterial({ color: 0xff93e5 }),
  );
  ring.rotation.x = 1.3;
  globe.add(net, ring);
  scene.add(globe);
  const stars = new T.BufferGeometry();
  const vertices = [];
  // Keep the background behind the whole viewport at every deck scale.
  let seed = 1842;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 560; i++)
    vertices.push(random() * 2 - 1, random() * 2 - 1, -1);
  stars.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  const starfield = new T.Points(
    stars,
    new T.PointsMaterial({
      color: 0x95b4e1,
      size: 1.4,
      sizeAttenuation: false,
      depthWrite: false,
    }),
  );
  camera.add(starfield);
  scene.add(camera);
  const marker = new T.Mesh(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  const outline = new T.LineSegments(
    new T.EdgesGeometry(marker.geometry),
    new T.LineBasicMaterial({ color: 0xffffff }),
  );
  marker.add(outline);
  scene.add(marker);
  const proposals = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial({
      color: 0x4af6b6,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    }),
    120,
  );
  proposals.count = 0;
  proposals.frustumCulled = false;
  proposals.renderOrder = 5;
  scene.add(proposals);
  const people = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshLambertMaterial(),
    64 * 20,
  );
  people.frustumCulled = false;
  scene.add(people);
  const transform = new T.Object3D(),
    color = new T.Color();
  const halo = new T.Mesh(
    new T.TorusGeometry(7, 1, 4, 24),
    new T.MeshBasicMaterial({ color: 0xffbe32, depthTest: false }),
  );
  halo.rotation.x = Math.PI / 2;
  halo.renderOrder = 100;
  scene.add(halo);
  function residents(d: Deck, now: number, focus: number) {
    let count = 0;
    halo.visible = false;
    for (const m of d.crew) {
      const t = Math.min(1, (m.progress + now / 100 - d.tick) / m.duration);
      const dx = m.to[0] - m.from[0],
        dz = m.to[1] - m.from[1];
      const x = ((m.from[0] + t * dx) * cell) / 2,
        z = ((m.from[1] + t * dz) * cell) / 2;
      const angle = Math.atan2(dx, dz),
        sin = Math.sin(angle),
        cos = Math.cos(angle);
      const step = dx || dz ? Math.sin(now / 103 + m.id) * 1.65 : 0;
      const jacket = [
        0xff4764, 0x00ceec, 0xffa500, 0x6ac456, 0xffffff, 0xe538af,
      ][m.id % 6];
      function cube(
        u: number,
        y: number,
        v: number,
        w: number,
        h: number,
        l: number,
        tint: number,
      ) {
        transform.position.set(
          x + u * cos + v * sin,
          deckHeight + y,
          z + v * cos - u * sin,
        );
        transform.rotation.y = angle;
        transform.scale.set(w, h, l);
        transform.updateMatrix();
        people.setMatrixAt(count, transform.matrix);
        people.setColorAt(count++, color.setHex(tint));
      }
      for (const k of [-1, 1]) {
        cube(k * 1.45, 3, k * step, 2.25, 6, 2.5, 0x242039);
        cube(k * 1.45, 1, k * step + 0.6, 2.6, 2, 3.5, 0x16182b);
        cube(k * 3.6, 9, -step * k, 1.7, 5, 2.5, jacket);
        cube(k * 3.6, 6, -step * k, 1.7, 2, 2, 0xf59b67);
      }
      cube(0, 8.5, 0, 5.7, 7, 4, jacket);
      cube(0, 9, -2.3, 4, 5, 1.5, 0x414b6b);
      cube(0, 14, 0, 5.4, 5, 5, 0xffb97a);
      cube(0, 15, -1.6, 6, 4, 3, 0x29243d);
      cube(0, 16.5, 0, 6, 2, 6, m.id % 2 ? jacket : 0x25213b);
      cube(0, 14, 2.5, 5, 1.6, 1, 0x1a3551);
      if (m.id === d.crew[focus]?.id) {
        halo.visible = true;
        halo.position.set(x, deckHeight + 1, z);
      }
    }
    people.count = count;
    people.instanceMatrix.needsUpdate = true;
    if (people.instanceColor) people.instanceColor.needsUpdate = true;
  }
  return {
    close() {
      background.clear();
      tiles.clear();
      stamp = "";
      pieces.clear();
      view.lots.fill(vacant);
      // Drain retired geometry without starting another camera plan.
      tiles.update(view, 1, 1);
    },
    draw(
      d: Deck,
      plan: Layout,
      hover: Bay | undefined,
      kind: number,
      remove: boolean,
      now: number,
      focus: number,
      x: number,
      y: number,
      zoom: number,
      placements?: Pick<
        Deck["rooms"][number],
        "hull" | "side" | "row" | "kind"
      >[],
    ) {
      if (canvas.width !== innerWidth || canvas.height !== innerHeight)
        renderer.setSize(innerWidth, innerHeight, false);
      const state = [
        d.deckIndex,
        d.deckCount,
        d.revision,
        d.safety.current.safe,
        d.safety.current.leak,
        ...d.hulls.map((h) => +(h.ready <= d.tick)),
        ...d.rooms.map((r) => +(r.ready <= d.tick)),
      ].join("/");
      if (stamp !== state) {
        background.update(d, plan);
        const next = deckLots(d, plan);
        for (const id of new Set([...pieces.keys(), ...next.keys()])) {
          const a = pieces.get(id),
            b = next.get(id);
          if (JSON.stringify(a?.deck) !== JSON.stringify(b?.deck)) {
            tiles.remove(id);
            view.lots[id] = b ?? vacant;
          }
        }
        pieces = next;
        stamp = state;
      }
      const unit = (16 * Math.SQRT2 * zoom) / cell,
        w = innerWidth / (2 * unit),
        h = innerHeight / (2 * unit);
      const u = (innerWidth / 2 - x) / (32 * zoom),
        v = (innerHeight / 2 - y) / (16 * zoom);
      view.x = (u + v) * cell;
      view.y = (v - u) * cell;
      Object.assign(camera, {
        left: -w,
        right: w,
        top: h,
        bottom: -h,
        far: Math.max(10000, h * 10),
      });
      starfield.scale.set(w, h, camera.far * 0.95);
      aimCityCamera(camera, view.x, view.y, Math.max(1100, h * 2), deckHeight);
      const dirty = tiles.update(view, w, h);
      if (
        dirty ||
        sun.target.position.distanceToSquared(
          new T.Vector3(view.x, 0, view.y),
        ) > 10000
      ) {
        sun.target.position.set(view.x, 0, view.y);
        sun.position.set(view.x + 300, 850, view.y + 450);
        renderer.shadowMap.needsUpdate = true;
      }
      marker.visible = !!hover && !!d.revision;
      if (hover) {
        const { row, hull, side, room } = hover,
          part = plan.hulls[hull],
          length = d.catalog[kind][2];
        const valid = remove
          ? room !== undefined
          : row + length <= part.len &&
            d.hulls[hull].ready <= d.tick &&
            !plan.bays.some(
              (b) =>
                b.hull === hull &&
                b.side === side &&
                b.row >= row &&
                b.row < row + length &&
                b.room !== undefined,
            );
        const [a, b, r, s] = remove
          ? hover.area
          : part.rect(
              part.bayOffset(side),
              row,
              2,
              Math.min(length, part.len - row),
            );
        marker.position.set(
          (a + r / 2) * cell,
          deckHeight + 5,
          (b + s / 2) * cell,
        );
        marker.scale.set(r * cell, 10, s * cell);
        marker.material.color.setHex(valid && !remove ? 0x22ffab : 0xff3344);
      }
      proposals.count = Math.min(placements?.length ?? 0, 120);
      for (let i = 0; i < proposals.count; i++) {
        const { hull, side, row, kind } = placements![i];
        const part = plan.hulls[hull];
        if (!part) {
          proposals.count = i;
          break;
        }
        const [a, b, w, h] = part.rect(
          part.bayOffset(side),
          row,
          2,
          d.catalog[kind][2],
        );
        transform.position.set(
          (a + w / 2) * cell,
          deckHeight + 2,
          (b + h / 2) * cell,
        );
        transform.rotation.set(0, 0, 0);
        transform.scale.set(w * cell, 4, h * cell);
        transform.updateMatrix();
        proposals.setMatrixAt(i, transform.matrix);
      }
      proposals.instanceMatrix.needsUpdate = true;
      globe.visible = d.deckIndex === 0;
      globe.rotation.y = now / 6400;
      residents(d, now, focus);
      renderer.render(scene, camera);
      canvas.dataset.tiles = String(tiles.active.size);
      canvas.dataset.pending = String(tiles.pending);
      canvas.dataset.triangles = String(renderer.info.render.triangles);
    },
  };
}
