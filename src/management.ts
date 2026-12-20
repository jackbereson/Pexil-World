import * as T from "three";
import { createEngine } from "./engine.ts";
import { coords, pitch } from "./world.ts";
import type { Corridor, Terrain } from "./terrain";
import type { Area } from "./planning.ts";
import type { UrbanState } from "./urban-layout";

export type Family =
  | "residential"
  | "employment"
  | "transport"
  | "industry"
  | "logistics"
  | "utility"
  | "repair"
  | "waste"
  | "transit"
  | "service"
  | "grade"
  | "recovery"
  | "corridor"
  | "research"
  | "spaceport"
  | "launch"
  | "life_support";
export type Directive = {
  area: Area;
  family: Family;
  target: number;
  starter_jobs: number;
  private_growth: boolean;
  utility?: "power" | "water" | null;
  service?: ServiceKind;
  bus_capacity?: number;
  levels: number;
  budget: number;
  priority: number;
  reserve_service: boolean;
  zone: number[];
  roads: number[];
  road_mode: number;
};
export type Project = {
  id: number;
  work:
    | "access"
    | "urban_access"
    | "urban_upgrade"
    | "demolition"
    | "utilities"
    | "housing"
    | "employment"
    | "transport"
    | "workshop"
    | "warehouse"
    | "power"
    | "water"
    | "repair"
    | "waste"
    | "bus"
    | "school"
    | "clinic"
    | "fire"
    | "police"
    | "park"
    | "grade"
    | "recovery"
    | "corridor"
    | "research"
    | "spaceport"
    | "launch"
    | "life_support";
  site: number | null;
  roads: number[];
  road_mode: number;
  kind: number | null;
  levels: number;
  capacity: number;
  cost: number;
  duration: number;
  dependencies: number[];
  status: "queued" | "building" | "complete" | "blocked" | "cancelled";
  start: number | null;
  finish: number | null;
  reason: string | null;
  material_delivered: number;
  material_paid: number;
  private_payer: number | null;
  power_capacity: number;
  water_capacity: number;
  bus_stops: [number, number] | null;
  corridor?: Corridor | null;
};
export type Proposal = {
  revision: number;
  tick: number;
  directive: Directive;
  projects: Project[];
  cost: number;
  capacity: number;
  reserve: number | null;
  blockers: string[];
  notes: string[];
};
export type Site = {
  kind: number;
  levels: number;
  locked: boolean;
  building: string | null;
  owner: number | null;
  condition: number;
};
export type Metrics = {
  housing: number;
  occupied: number;
  residents: number;
  jobs: number;
  filled_jobs: number;
  trips: number;
  travel_ticks: number;
  accessible_jobs: number;
  students: number;
  school_capacity: number;
  school_visits: number;
  clinic_visits: number;
  average_skill: number;
  student_skill_tenths: number;
  average_health: number;
  satisfaction: number;
  pollution: number;
  noise: number;
  land_value: number;
};
export type ApprovedPlan = {
  id: number;
  directive: Directive;
  projects: Project[];
  cost: number;
  capacity: number;
  approved_tick: number;
  baseline: Metrics;
};
export type Shipment = {
  id: number;
  commodity: "material" | "goods" | "raw" | "waste";
  quantity: number;
  seller: number | null;
  buyer: number | null;
  project: number | null;
  waste_site?: number | null;
  origin: number;
  destination: number;
  state: "reserved" | "blocked" | "in_transit" | "delivered" | "cancelled";
  payment: number;
  created: number;
  departed: number | null;
  delivered: number | null;
};
export type Business = {
  site: number;
  kind: "workshop" | "warehouse" | "market";
  balance: number;
  material: number;
  goods: number;
  raw: number;
  workers: number;
  produced: number;
  sold: number;
};
export type UtilityLink = {
  segment: number;
  capacity: number;
  load: number;
  open: boolean;
  condition: number;
};
export type UtilityGrid = {
  conduits: Record<string, UtilityLink>;
  sources: {
    id: number;
    site: number | null;
    node: number;
    capacity: number;
    used: number;
    storage: number;
    open: boolean;
  }[];
  demand: number;
  delivered: number;
  capacity: number;
  interruptions: number;
  consumed: number;
};
export type UtilityState = {
  power: UtilityGrid;
  water: UtilityGrid;
  coverage: {
    power_demand: number;
    power: number;
    water_demand: number;
    water: number;
  }[];
  operating_cost: number;
  waste: {
    stored: number[];
    generated: number;
    collected: number;
    disposed: number;
    recycled: number;
    facilities: Record<
      string,
      { site: number; capacity: number; stock: number; processed: number }
    >;
  };
};
export type BusRoute = {
  id: number;
  stops: [number, number];
  headway: number;
  capacity: number;
  at: number;
  moving: boolean;
  blocked: boolean;
  queues: [number[], number[]];
  onboard: number[];
  boarded: number;
  completed: number;
};
export type ServiceKind = "school" | "clinic" | "fire" | "police" | "park";
export type Facility = {
  site: number;
  kind: ServiceKind;
  capacity: number;
  staff: number;
  staffed_capacity: number;
  bookings: number;
  visits: number;
  daily_visits: number;
  operating: number;
};
export type ServiceState = {
  facilities: Record<string, Facility>;
  fields: {
    pollution: number;
    noise: number;
    amenity: number;
    land_value: number;
    rent: number;
    safety: number;
    school_access: boolean;
    clinic_access: boolean;
    health: number;
    satisfaction: number;
    students: number;
  }[];
  students: number;
  school_bookings: number;
  patients: number;
  clinic_bookings: number;
  school_visits: number;
  clinic_visits: number;
  incidents: {
    id: number;
    site: number;
    kind: "fire" | "safety";
    status: "waiting" | "responding" | "resolved" | "damage";
    created: number;
    station: number | null;
    response_ticks: number | null;
  }[];
  response_ticks: number;
  safety_resolved: number;
};
export type Policy = {
  tax_rate: number;
  rent_cap: number;
  transit_fare: number;
  emission_limit: number;
  allocation_enabled: boolean;
  allocations: [number, number, number, number];
  priorities: [number, number, number, number];
};
export type CityStage = "settlement" | "town" | "city" | "metropolis";
export type CityDay = {
  tick: number;
  residents: number;
  housing: number;
  occupied: number;
  employed: number;
  service_percent: number;
  satisfaction: number;
  pollution: number;
  treasury: number;
  committed: number;
  income: number;
  expenses: number;
  debt: number;
};
export type Strategy = {
  stage: CityStage;
  policy: Policy;
  milestones: { stage: CityStage; tick: number; grant: number }[];
  history: CityDay[];
  bank: number;
  grant_fund: number;
  principal: number;
  interest_due: number;
  allocation_base: number;
  allocation_used: number[];
  forecast_30_days: number;
};
export type ManagedCity = {
  id: string;
  name: string;
  founded: boolean;
  greenfield: boolean;
  treasury: number;
  committed: number;
  spent: number;
  revision: number;
  sites: Site[];
  areas: Area[];
  plans: ApprovedPlan[];
  serviced: number[];
  utility_available: boolean;
  road_modes: number[];
  utilities: UtilityState;
  buses: { routes: BusRoute[]; transfers: number };
  services: ServiceState;
  strategy: Strategy;
  terrain?: Terrain | null;
  urban?: UrbanState;
  logistics: {
    businesses: Record<string, Business>;
    shipments: Shipment[];
    raw: number;
    external_goods: number;
    material_produced: number;
    goods_produced: number;
    goods_sold: number;
    private_escrow: number;
    private_spent: number;
  };
  economy: {
    materials: number;
    construction_slots: number;
    contractors: number;
  };
};

export class ProjectOverlay {
  private group = new T.Group();
  readonly streets: Int32Array;
  constructor(
    scene: T.Scene,
    readonly size: number,
  ) {
    scene.add(this.group);
    const engine = createEngine();
    const address = engine.street_layout(size);
    this.streets = new Int32Array(
      engine.memory.buffer,
      address,
      size * (size / 2 - 1) * 5,
    ).slice();
  }
  pickRoad(x: number, z: number) {
    let nearest = -1,
      best = 25;
    for (let id = 0; id < this.streets.length / 5; id++) {
      const [a, b, c, d] = this.streets.subarray(id * 5, id * 5 + 4);
      const dx = x - T.MathUtils.clamp(x, Math.min(a, c), Math.max(a, c));
      const dz = z - T.MathUtils.clamp(z, Math.min(b, d), Math.max(b, d));
      const distance = Math.hypot(dx, dz);
      if (distance < best) {
        nearest = id;
        best = distance;
      }
    }
    return nearest;
  }
  pickLot(x: number, z: number) {
    const low = (1 - this.size / 2) * pitch;
    const col = Math.floor((x - low) / pitch),
      row = Math.floor((z - low) / pitch);
    return col >= 0 && col < this.size && row >= 0 && row < this.size
      ? row * this.size + col
      : -1;
  }
  set(
    projects: Project[],
    zone: number[] = [],
    roads: number[] = [],
    reserve?: number | null,
    builtRoads: number[] = [],
    showTransit = false,
    zoneColor = 0x78cf71,
  ) {
    for (const object of this.group.children.slice()) {
      const mesh = object as T.Mesh;
      mesh.geometry.dispose();
      (mesh.material as T.Material).dispose();
      this.group.remove(mesh);
    }
    const box = (
      site: number,
      color: number,
      height: number,
      opacity: number,
    ) => {
      const [a, b] = coords(site, this.size);
      const mesh = new T.Mesh(
        new T.BoxGeometry(37, height, 37),
        new T.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          depthWrite: false,
        }),
      );
      mesh.position.set((a + 0.5) * pitch, 2 + height / 2, (b + 0.5) * pitch);
      this.group.add(mesh);
    };
    const line = (
      id: number,
      color: number,
      built = false,
      previewWidth = 3,
    ) => {
      if (id < 0 || id >= this.streets.length / 5) return;
      const [a, b, c, d] = this.streets.subarray(id * 5, id * 5 + 4);
      const length = Math.hypot(c - a, d - b);
      const mesh = new T.Mesh(
        new T.BoxGeometry(length, 1, built ? 15 : previewWidth),
        new T.MeshBasicMaterial({
          color,
          transparent: !built,
          opacity: built ? 1 : 0.75,
          depthWrite: built,
        }),
      );
      mesh.position.set((a + c) / 2, 2, (b + d) / 2);
      mesh.rotation.y = -Math.atan2(d - b, c - a);
      this.group.add(mesh);
      if (built) {
        const heading = -Math.atan2(d - b, c - a);
        for (let t = 10; t < length - 4; t += 13) {
          const lane = new T.Mesh(
            new T.BoxGeometry(5, 0.2, 0.7),
            new T.MeshBasicMaterial({ color: 0xffc57c }),
          );
          lane.rotation.y = heading;
          lane.position.set(
            a + ((c - a) * t) / length,
            2.6,
            b + ((d - b) * t) / length,
          );
          this.group.add(lane);
        }
      }
    };
    for (const id of builtRoads) line(id, 0x3b3845, true);
    for (const id of zone) box(id, zoneColor, 0.3, 0.65);
    for (const id of roads) line(id, 0xffbd68, false, 7);
    if (reserve !== null && reserve !== undefined)
      box(reserve, 0xffd05e, 0.6, 0.5);
    for (const project of projects) {
      if (
        project.status === "complete" &&
        project.work === "bus" &&
        showTransit
      ) {
        for (const id of project.roads) line(id, 0x65ebd6);
        continue;
      }
      if (project.status === "complete" || project.status === "cancelled")
        continue;
      const color =
        project.status === "building"
          ? 0xffa05c
          : project.status === "blocked"
            ? 0xff5959
            : 0x51e7d3;
      if (project.site !== null) {
        const landColor =
          project.work === "housing"
            ? 0x78cf71
            : project.work === "employment"
              ? 0x6dacf4
              : project.work === "workshop"
                ? 0xe9bc56
                : null;
        if (project.status !== "building") {
          if (landColor !== null) box(project.site, landColor, 0.2, 0.65);
          box(project.site, color, 0.4, 0.38);
        }
      }
      if (project.status !== "building")
        for (const id of project.roads) line(id, color);
    }
  }
}

export class MetricOverlay {
  private mesh: T.InstancedMesh;
  private matrix = new T.Matrix4();
  constructor(
    scene: T.Scene,
    private size: number,
  ) {
    this.mesh = new T.InstancedMesh(
      new T.PlaneGeometry(44, 44),
      new T.MeshBasicMaterial({
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
        side: T.DoubleSide,
      }),
      size * size,
    );
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }
  set(counts: Uint32Array | undefined, layer: string, danger = false) {
    this.mesh.count = 0;
    if (!counts || !["residents", "jobs"].includes(layer)) return 0;
    const offset = layer === "jobs" ? 1 : 0;
    let peak = 0;
    for (let id = 0; id < this.size * this.size; id++)
      peak = Math.max(peak, counts[id * 2 + offset]);
    if (!peak) return 0;
    const low = new T.Color(0x225e5b),
      high = new T.Color(danger ? 0xff514d : 0xffbf45);
    for (let id = 0; id < this.size * this.size; id++) {
      const count = counts[id * 2 + offset];
      if (!count) continue;
      const [a, b] = coords(id, this.size);
      this.matrix
        .makeRotationX(-Math.PI / 2)
        .setPosition((a + 0.5) * pitch, 2.6, (b + 0.5) * pitch);
      this.mesh.setMatrixAt(this.mesh.count, this.matrix);
      this.mesh.setColorAt(
        this.mesh.count,
        low.clone().lerp(high, Math.sqrt(count / peak)),
      );
      this.mesh.count++;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
    return peak;
  }
}

export class UtilityOverlay {
  private links: T.InstancedMesh;
  private markers: T.InstancedMesh;
  private sources: T.InstancedMesh;
  private matrix = new T.Matrix4();
  private position = new T.Vector3();
  private rotation = new T.Quaternion();
  private scale = new T.Vector3();
  constructor(
    private scene: T.Scene,
    private size: number,
    private streets: Int32Array,
  ) {
    const material = new T.MeshBasicMaterial({
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.82,
    });
    this.links = new T.InstancedMesh(
      new T.BoxGeometry(1, 1, 1),
      material,
      streets.length / 5,
    );
    this.markers = new T.InstancedMesh(
      new T.BoxGeometry(39, 0.25, 39),
      material.clone(),
      size * size,
    );
    this.sources = new T.InstancedMesh(
      new T.BoxGeometry(10, 10, 10),
      new T.MeshBasicMaterial({ depthTest: false, depthWrite: false }),
      size * size,
    );
    for (const mesh of [this.links, this.markers, this.sources]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.renderOrder = 124;
      scene.add(mesh);
    }
    this.markers.material = new T.MeshBasicMaterial({
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.32,
    });
  }
  set(
    grid?: UtilityGrid,
    network?: "power" | "water",
    coverage?: UtilityState["coverage"],
    selected = -1,
    urban?: UrbanState,
  ) {
    this.links.count = 0;
    this.markers.count = 0;
    this.sources.count = 0;
    if (!grid || !network || !coverage) return;
    const count = Object.keys(grid.conduits).length;
    if (count > this.links.instanceMatrix.count) {
      const prior = this.links;
      this.links = new T.InstancedMesh(
        prior.geometry,
        prior.material,
        count * 2,
      );
      this.links.frustumCulled = false;
      this.links.count = 0;
      this.links.renderOrder = 124;
      this.scene.remove(prior);
      prior.dispose();
      this.scene.add(this.links);
    }
    const generated = new Map(urban?.streets.map((s) => [s.id, s]) ?? []);
    for (const link of Object.values(grid.conduits)) {
      const custom = generated.get(link.segment);
      const [a, b, c, d] = custom
        ? [...custom.points[0], ...custom.points[2]]
        : this.streets.subarray(link.segment * 5, link.segment * 5 + 4);
      this.rotation.setFromAxisAngle(
        new T.Vector3(0, 1, 0),
        -Math.atan2(d - b, c - a),
      );
      if (a === undefined || c === undefined) continue;
      this.position.set((a + c) / 2, 6 + (custom?.clearance ?? 0), (b + d) / 2);
      this.scale.set(
        Math.hypot(c - a, d - b),
        0.6,
        link.segment === selected ? 7 : 4,
      );
      this.matrix.compose(this.position, this.rotation, this.scale);
      this.links.setMatrixAt(this.links.count, this.matrix);
      this.links.setColorAt(
        this.links.count++,
        new T.Color(
          !link.open
            ? 0xff565e
            : link.segment === selected
              ? 0xffffff
              : network === "power"
                ? 0xffca69
                : 0x44baff,
        ),
      );
    }
    for (let id = 0; id < coverage.length; id++) {
      const row = coverage[id];
      const demand = network === "power" ? row.power_demand : row.water_demand;
      const delivered = network === "power" ? row.power : row.water;
      if (!demand || delivered >= demand) continue;
      const [x, z] = coords(id, this.size);
      this.matrix.makeTranslation((x + 0.5) * pitch, 7, (z + 0.5) * pitch);
      this.markers.setMatrixAt(this.markers.count, this.matrix);
      this.markers.setColorAt(this.markers.count++, new T.Color(0xff514d));
    }
    for (const mesh of [this.links, this.markers]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}

export class ServiceOverlay {
  private mesh: T.InstancedMesh;
  constructor(
    scene: T.Scene,
    private size: number,
  ) {
    this.mesh = new T.InstancedMesh(
      new T.ConeGeometry(5, 10, 4),
      new T.MeshBasicMaterial({ depthTest: false, depthWrite: false }),
      size * size,
    );
    this.mesh.rotation.set(0, 0, 0);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 127;
    scene.add(this.mesh);
  }
  set(facilities?: Record<string, Facility>, sites?: Site[]) {
    this.mesh.count = 0;
    if (!facilities || !sites) return;
    const matrix = new T.Matrix4(),
      colors = {
        school: 0xffca69,
        clinic: 0x62dced,
        fire: 0xff6856,
        police: 0x8789ff,
        park: 0x68df85,
      };
    for (const f of Object.values(facilities)) {
      const [x, z] = coords(f.site, this.size);
      matrix.makeTranslation(
        (x + 0.5) * pitch,
        sites[f.site].levels * 9 + 18,
        (z + 0.5) * pitch,
      );
      this.mesh.setMatrixAt(this.mesh.count, matrix);
      this.mesh.setColorAt(this.mesh.count++, new T.Color(colors[f.kind]));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
