import type { GalaxyLayer } from "./galaxy-layers";
import { SpaceSky } from "./space-sky";
import { addGalaxy, addTravelLinks, sectorStars, sectorStarColor } from "./galaxy";
import * as T from "three";
import {CelestialModel} from "./celestial";
import {isGenerated,orbitSpacing,outerBelt,objectById,stellarHost,celestial,type Celestial} from "./catalog";
import { development, type Campaign, type Location } from "../campaign";
import { SettlementModels, type Footprint, type CityArt } from "./settlements";
import type { ManagedCity } from "../management";
import { themePalette } from "../theme";
import {
  knownSystems, extraWorlds, observationBody, materialFor, bodyInfo, minimumZoom, type ExtraBody,
  bodyView,
  geographicAnchor,
  mapLevels,
  type Atlas,
  type BodyId,
  type MapScale,
  type UniversalView,
} from "./catalog";
import { PlanetFinish } from "./planet-material";
import { TerrainStream } from "./terrain";
import {localPoint,surfacePoint,basis,padRadius,siteWidth,radius as GLOBE_RADIUS} from "./geography";
import { NaturalLand } from "../nature";
import { SurfaceCache } from "./surfaces";
import { orbitalStation, stationAtlasScale, stationCellSize, stationDeckHeight, stationDeckOffset } from "./orbital-station";
import type { StationFocus } from "./catalog";

type Query = <R>(command: object) => Promise<R>;
type Target = {
  surface?: [number,number];
  object?:string;
  terrain?: boolean;
  location?: string;
  body?: BodyId;
  system?: string;
  sector?: number;
};
type Marker = {
  id: string;
  label: string;
  subtitle: string;
  point: T.Vector3;
  target: Target;
  button?: HTMLButtonElement;
  surface?: boolean;
};
type BodyMesh = {
  finish: PlanetFinish;
  id: BodyId;
  mesh: T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>;
  resolution: number;
};
type ViewScene = {
  objects?:CelestialModel[];
  station?: ReturnType<typeof orbitalStation>;
  key: string;
  scene: T.Scene;
  camera: T.PerspectiveCamera;
  root: T.Group;
  overlay: T.Group;
  footprints: T.Group;
  stars: ReturnType<typeof starField>;
  systemStars?: ReturnType<typeof sectorStars>;
  updateSystemLinks?: ReturnType<typeof addTravelLinks>;
  updateGalaxy?: ReturnType<typeof addGalaxy>;
  terrain?:TerrainStream;
  footprintRevision: string;
  closeDetail?: string;
  nature?: Map<string, NaturalLand>;
  markers: Marker[];
  planets: BodyMesh[];
  revision: string;
  lastUsed: number;
};
export type Landing = {x:number;y:number;u:number;v:number};
type Hooks = {
  art: CityArt;
  level: (scale: MapScale, view: UniversalView) => void;
  select: (target: Target) => void;
  cityUnit: (surveyed:boolean)=>number;
  enterCity: (wheel?: boolean, landing?:Landing) => boolean;
};

const SPACE = 0x101420;

const home = new T.Vector3(0, 0, 1);
const point = (value: [number, number, number]) => new T.Vector3(...value);
const sectorSpacing = 1.4;
const index = (scale: MapScale) => mapLevels.indexOf(scale);
const clamp = T.MathUtils.clamp;
const smoothstep = T.MathUtils.smoothstep;

function markerPoint(location: Location, body: BodyId) {
  return body === "terra" || location.id.startsWith("settlement-")
    ? point(geographicAnchor(location.position))
    : home.clone();
}

function orbitGuide(radius: number, angle: number, body: BodyId, size: number) {
  const satellite = body === "moon" || body === "earth_orbit";
  // The ring only bounds the shader. Measure the true circle in screen pixels
  // so the curve stays smooth through camera tilt and continuous zoom.
  const geometry = new T.RingGeometry(radius * 0.75, radius * 1.25, 96);
  geometry.rotateX(-Math.PI / 2);
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      radius: { value: radius },
      direction: { value: new T.Vector2(Math.cos(angle), Math.sin(angle)) },
      tint: { value: new T.Color(satellite ? 0x83c7d4 : 0x89bddd) },
      strength: { value: satellite ? 0.68 : 1 },
      clearance: { value: size * (body === "saturn" ? 1.7 : 1.1) },
      selected: { value: 0 },
    },
    vertexShader: `
      varying vec2 plane;
      void main() {
        plane = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 plane;
      uniform float radius, strength, clearance, selected;
      uniform vec2 direction;
      uniform vec3 tint;
      void main() {
        float r = length(plane);
        float pixel = max(length(vec2(dFdx(r), dFdy(r))), 0.00001);
        float d = abs(r - radius) / pixel;
        if (d > 6.0) discard;

        // A narrow Gaussian keeps subpixel coverage continuous while panning.
        float core = exp2(-2.9 * d * d);
        float haze = exp2(-0.22 * d * d);
        vec2 radial = plane / r;
        float along = dot(radial, direction);
        float behind = dot(radial, vec2(direction.y, -direction.x));
        float trail = exp2(-2.5 * (1.0 - along)) * smoothstep(-0.3, 0.4, behind);
        float gap = length(plane - radius * direction) - clearance;
        float fade = smoothstep(1.0, 9.0, gap / pixel)
                   * smoothstep(9.0, 28.0, radius / pixel);
        float light = 0.12 + 0.25 * trail + selected * (0.12 + 0.18 * trail);
        float alpha = light * (core + (0.055 + 0.09 * trail) * haze);
        vec3 ink = mix(tint, vec3(0.16, 0.91, 0.83), selected);
        gl_FragColor = vec4(ink, alpha * mix(strength, 1.0, selected) * fade);
        #include <colorspace_fragment>
      }
    `,
  });
  const guide = new T.Mesh(geometry, material);
  guide.userData.orbit = body;
  return guide;
}

function line(points: T.Vector3[], color: number, opacity = 0.68) {
  return new T.Line(
    new T.BufferGeometry().setFromPoints(points),
    new T.LineBasicMaterial({ color, transparent: true, opacity }),
  );
}

function dispose(group: T.Object3D) {
  const layers: NaturalLand[] = [];
  group.traverse(object => { if (object instanceof NaturalLand) layers.push(object); });
  for (const layer of layers) layer.dispose();
  group.traverse((object) => {
    if (!(
      object instanceof T.Mesh ||
      object instanceof T.Line ||
      object instanceof T.Points
    ))
      return;
    if (object instanceof T.InstancedMesh) object.dispose();
    if (!object.userData.sharedGeometry) object.geometry.dispose();
    if (!object.userData.sharedMaterial) {
      if (Array.isArray(object.material))
        object.material.forEach((material) => material.dispose());
      else object.material.dispose();
    }
  });
  group.clear();
}

function starField(seed: number, spread: number, count: number) {
  let rng = seed >>> 0;
  const random = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 0x100000000;
  };
  const values = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2,
      y = random() * 2 - 1,
      ring = Math.sqrt(1 - y * y);
    values.set(
      [
        Math.cos(angle) * ring * spread,
        y * spread,
        Math.sin(angle) * ring * spread,
      ],
      i * 3,
    );
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(values, 3));
  return new T.Points(
    geometry,
    new T.PointsMaterial({
      color: 0x9aadb9,
      size: 1.25,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.64,
    }),
  );
}

/** Owns all map rendering and input from Region through Galaxy. All gameplay
 * actions and city switching remain in the existing campaign command flow. */
export class UniversalMap {
  private renderer?: T.WebGLRenderer;
  private models = new SettlementModels(() => {
    this.dirty = true;
  });
  private surfaces?: SurfaceCache;
  private readonly scenes = new Map<string, ViewScene>();
  private readonly atlases = new Map<number, Atlas>();
  private readonly atlasPending = new Set<number>();
  private atlasRevision = 0;
  private campaign?: Campaign;
  private stationKey="";
  private managed?: ManagedCity;
  private selected = "";
  private foundingMode=false;
  private foundingPoint?:{body:BodyId;normal:T.Vector3};
  beginFounding(){this.foundingMode=true;this.foundingPoint=undefined;this.dirty=true;}
  cancelFounding(){this.foundingMode=false;this.foundingPoint=undefined;for(const view of this.scenes.values())view.revision="";this.dirty=true;}
  private pickFounding(x:number,y:number){
    const view=this.previousScene;
    if(!view||this.context.object||!["terra","moon","mars","tide_garden","stone_ring"].includes(this.context.body)||!['region','planet'].includes(this.level))return;
    const rect=this.canvas.getBoundingClientRect(),ray=new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height),view.camera);
    const hit=view.terrain?.hit(ray)?.normalize()??ray.ray.intersectSphere(new T.Sphere(new T.Vector3(),padRadius),new T.Vector3())?.normalize();
    if(!hit)return;
    this.foundingPoint={body:this.context.body,normal:hit};
    const position:[number,number]=[0.5+Math.atan2(hit.x,hit.z)/0.65,0.5-Math.asin(clamp(hit.y,-1,1))/0.65];
    view.revision="";this.dirty=true;
    this.hooks.select({surface:position,body:this.context.body,terrain:true});
  }
  private reports: Footprint[] = [];
  private reportKey = "";
  private loadingReports = false;
  private nextRefresh = 0;
  private shownAt = 0;
  private autoEnter = false;
  private landing?: Landing & { site: string; pinned?: boolean };
  resumeCity(site: Location, size: number, landing: Landing) {
    this.landing = { site: site.id, ...landing };
    const normal = markerPoint(site, this.context.body);
    this.targetFocus
      .copy(surfacePoint(normal, size, landing.x, landing.y))
      .normalize();
    this.focus.copy(this.targetFocus);
    this.dirty = true;
  }
  private lockedSite = "";
  private lockUntil = 0;
  private context: UniversalView = bodyView("terra", "region");
  private zoom = 1;
  private targetZoom = 1;
  private focus = home.clone();
  private targetFocus = home.clone();
  private open = false;
  private dirty = true;
  private readonly sky = new SpaceSky();
  private lastFrame = 0;
  private skyTime = -1;
  private level: MapScale = "region";
  private labelsKey = "";
  private labelMarkers: Marker[] = [];
  private lastSize = [0, 0];
  private drag?: { x: number; y: number; moved: boolean };
  private pointerMap = new Map<number, [number, number]>();
  private spaceOffset = new T.Vector3();
  private desiredSpaceOffset = new T.Vector3();
  private mapTime = 0;
  private previousScene?: ViewScene;
  private pinching = false;
  private wheelAnchor?: { x: number; y: number };
  private stationFocus?: StationFocus;
  private stationEntryPending = false;
  private stationMeshRevision = 0;
  private navSequence = 0;
  private readonly history: { level: MapScale; view: UniversalView }[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly labels: HTMLElement,
    private readonly query: Query,
    private readonly hooks: Hooks,
  ) {
    this.attachInput();
  }

  private init() {
    if (this.renderer) return;
    this.renderer = new T.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
    });
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1));
    this.surfaces = new SurfaceCache(this.query, () => {
      this.dirty = true;
    });
  }

  get visible() {
    return this.open;
  }
  get view(): UniversalView {
    const landing = this.landing;
    const rect = this.canvas.getBoundingClientRect();
    const unit = (value: number) => clamp(value, 0, 1);
    const pointer = this.wheelAnchor;
    return {
      ...this.context,
      // Do not replay a transient click or persist worker and camera objects.
      cityReturn: landing && landing.site === this.selected ? {
        site: landing.site, x: landing.x, y: landing.y, u: unit(landing.u), v: unit(landing.v),
        pointer: pointer && rect.width && rect.height ? [
          unit((pointer.x - rect.left) / rect.width),
          unit((pointer.y - rect.top) / rect.height),
        ] : undefined,
      } : undefined,
      stationFocus: this.context.body === "earth_orbit" && !this.context.object ? this.stationSelection() : undefined,
      focus: this.targetFocus.toArray() as [number, number, number],
      zoom: clamp(this.targetZoom, 0.25, 6),
    };
  }

  restoreReturn(view: UniversalView) {
    this.landing = undefined;
    this.wheelAnchor = undefined;
    const saved = view.cityReturn;
    if (!saved || !this.campaign) return;
    const site = this.campaign.locations.find(l => l.id === saved.site);
    const city = this.campaign.cities.find(c => c.id === site?.city);
    if (!site || !city || (this.campaign.world_locations[site.id] ?? "terra") !== view.body ||
        Math.max(Math.abs(saved.x - 50), Math.abs(saved.y - 50)) > city.size * 25) return;
    const {site: id, x, y, u, v, pointer} = saved;
    this.landing = {site: id, x, y, u, v};
    if (pointer) {
      const rect = this.canvas.getBoundingClientRect();
      this.wheelAnchor = {x: rect.left + pointer[0] * rect.width, y: rect.top + pointer[1] * rect.height};
    }
    if(this.selected !== id)this.hooks.select({location: id});
  }

  show(scale: MapScale, saved: UniversalView, immediate = true) {
    this.init();
    this.open = true;
    this.previewStart=undefined;
    this.shownAt = performance.now();
    this.landing = undefined;
    this.canvas.dataset.mapStable = "false";
    this.autoEnter = false;
    this.lockedSite = "";
    this.history.length = 0;
    this.previousScene = undefined;
    this.wheelAnchor = undefined;
    // The editor may have changed or replaced shared plot buffers since the
    // last visit. Refresh each footprint before it is displayed again.
    for (const view of this.scenes.values()) view.footprintRevision = "";
    this.canvas.hidden = false;
    this.labels.hidden = false;
    this.canvas.dataset.level = scale;
    this.canvas.classList.remove("universal-leaving");
    this.context = { ...saved };
    this.stationFocus = saved.stationFocus;
    this.stationEntryPending = false;
    this.level = scale;
    this.targetZoom = clamp(saved.zoom, 0.25, 6);
    this.targetFocus = point(saved.focus).normalize();
    if (immediate) {
      this.zoom = this.targetZoom;
      this.focus.copy(this.targetFocus);
      this.spaceOffset.set(0, 0, 0);
      this.desiredSpaceOffset.set(0, 0, 0);
      this.canvas.classList.add("universal-entering");
    }
    this.lastFrame = 0;
    this.dirty = true;
    this.requestAtlas(saved.sector);
    this.resolveSystemBody();
    if (saved.body !== "earth_orbit") this.surfaces!.geometry(saved.body, 24);
    ++this.navSequence;
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    // Regional copies of the active editor's meshes are borrowed only while
    // the map is open. Release those references before the tile cache resumes.
    for (const view of this.scenes.values()) {
      if (!view.footprints.children.some((patch) => patch.userData.reused || patch.userData.borrowedInfrastructure)) continue;
      this.models.forget(view.footprints);
      dispose(view.footprints);
      view.footprintRevision = "";
    }
    this.pointerMap.clear();
    this.pinching = false;
    this.drag = undefined;
    this.hoverStar();
    this.labels.hidden = true;
    this.canvas.classList.remove("universal-entering");
    this.canvas.classList.add("universal-leaving");
    const revision = ++this.navSequence;
    setTimeout(() => {
      if (revision === this.navSequence && !this.open)
        this.canvas.hidden = true;
    }, 220);
  }

  reset() {
    this.hide();
    this.atlasRevision++;
    this.canvas.dataset.footprints = "";
    this.models.reset();
    this.reports = [];
    this.reportKey = "";
    this.loadingReports = false;
    this.nextRefresh = 0;
    this.atlases.clear();
    this.atlasPending.clear();
    this.campaign = undefined;
    this.stationKey="";
    this.stationFocus = undefined;
    this.stationEntryPending = false;
    this.managed = undefined;
    this.selected = "";
    for (const view of this.scenes.values()) {
      view.terrain?.dispose();
      dispose(view.scene);
    }
    this.scenes.clear();
    this.sky.dispose();
    this.surfaces?.reset();
    this.previousScene = undefined;
    this.wheelAnchor = undefined;
    this.labels.replaceChildren();
    this.labelsKey = "";
    this.history.length = 0;
  }

  update(
    campaign: Campaign,
    selected: string,
    managed: ManagedCity | undefined,
    time: number,
  ) {
    const changed =
      this.campaign !== campaign ||
      this.selected !== selected ||
      this.managed !== managed ||
      this.mapTime !== time;
    const stationKey=JSON.stringify(campaign.station_exterior);
    if(stationKey!==this.stationKey){
      this.stationKey=stationKey;
      for(const view of this.scenes.values()){
        const prior=view.station;
        if(!prior) continue;
        const replacement=orbitalStation(prior.scale.x,prior.position,campaign.station_exterior);
        replacement.quaternion.copy(prior.quaternion);
        this.stationMeshRevision++;
        const parent=prior.parent??view.root;
        parent.remove(prior);
        dispose(prior);
        parent.add(replacement);
        view.station=replacement;
      }
      this.dirty=true;
    }
    this.campaign = campaign;
    this.selected = selected;
    this.managed = managed;
    this.mapTime = time;
    this.models.evening.value = time / 2;
    if (changed) this.dirty = true;
  }

  private layer: GalaxyLayer = "Atlas";
  selectSector(id: number) {
    if ((this.level === "galaxy" || this.level === "sectors") &&
        this.galaxyScene().markers.some(m => m.target.sector === id))
      this.selectTarget({sector:id}, false);
  }
  setGalaxyLayer(layer: GalaxyLayer) {
    this.layer = layer;
    this.dirty = true;
  }

  get atlasSelection() {
    const { sector, system } = this.context;
    const atlas = this.atlases.get(sector);
    return {
      sector: atlas?.sectors.find(item => item.id === sector),
      system: atlas?.systems.find(item => item.id === system),
    };
  }

  get uncharted() {
    return !this.knownSystem(this.context.system) && !this.atlasSelection.system?.bodies.length;
  }

  private rememberView() {
    this.history.push({ level: this.level, view: this.view });
    if (this.history.length > 16) this.history.shift();
  }

  private previewStart?:number;
  private reducedMotion=matchMedia("(prefers-reduced-motion: reduce)");
  get previewing(){return this.previewStart!==undefined;}
  togglePreview(){
    this.previewStart=this.previewing?undefined:performance.now();
    this.dirty=true;
  }
  inspectObject(id:string,descend=true){
    const item=objectById(id);
    if(!item)return;
    if(this.context.object!==id){
      this.rememberView();
      this.previewStart=undefined;
      this.context={...this.context,object:id,system:item.system,sector:item.sector};
      this.targetFocus.copy(home);
      this.desiredSpaceOffset.set(0,0,0);
      this.lockedSite="";
      this.autoEnter=false;
      this.requestAtlas(item.sector);
    }
    if(descend)this.navigate("planet",false);
    else this.publish(this.level);
    this.dirty=true;
  }

  inspectBody(id: BodyId) {
    this.requestAtlas(bodyInfo(id).sector);
    this.selectTarget({body: id}, true);
  }

  navigate(scale: MapScale, remember = true) {
    this.wheelAnchor = undefined;
    this.stationEntryPending = false;
    this.autoEnter = false;
    this.lockedSite = "";
    if (scale === "city") {
      if(this.context.object)return;
      this.hooks.enterCity();
      return;
    }
    if (index(scale) < 3 && this.uncharted)
      return;
    if (!this.context.object && this.context.body === "earth_orbit" && scale === "region") return;
    if (remember && this.level !== scale) this.rememberView();
    if(index(scale)>2)this.previewStart=undefined;
    this.targetZoom = clamp(index(scale), Math.max(1, this.context.object ? 2 : minimumZoom(this.context.body)), 6);
    this.canvas.dataset.mapStable = "false";
    if (scale === "region" && this.context.body === "terra")
      this.targetFocus.copy(home);

    this.dirty = true;
    this.publish(mapLevels[this.targetZoom]);
  }

  back() {
    this.previewStart=undefined;
    const previous = this.history.pop();
    if (!previous) {
      this.navigate(mapLevels[Math.min(6, index(this.level) + 1)], false);
      return;
    }
    this.context = previous.view;
    this.stationFocus = previous.view.stationFocus;
    this.desiredSpaceOffset.set(0, 0, 0);
    this.requestAtlas(previous.view.sector);
    this.navigate(previous.level, false);
    this.restoreReturn(previous.view);
    this.targetFocus.copy(point(previous.view.focus).normalize());
    this.targetZoom = previous.view.zoom;
  }

  selectLocation(location: Location, body: BodyId, jump = false) {
    const differentBody = !!this.context.object || this.context.body !== body;
    this.context.object=undefined;
    this.previewStart=undefined;
    this.selected = location.id;
    this.context = {
      ...this.context,
      body,
      system: bodyInfo(body).system,
      sector: bodyInfo(body).sector,
    };
    if (this.level === "region" || differentBody)
      this.targetFocus = markerPoint(location, body);
    if (location.id !== this.lockedSite) {
      this.lockedSite = "";
      this.autoEnter = false;
    }
    if (differentBody && index(this.level) < 3)
      this.navigate(jump ? "region" : "planet");
    this.requestAtlas(this.context.sector);
    this.dirty = true;
  }

  private knownSystem(id: string) {
    return knownSystems.has(id)||!!stellarHost(id);
  }

  // Older saves remember the last campaign body even on an empty atlas slot.
  private resolveSystemBody(){
    if(this.context.object)return;
    const system=this.atlasSelection.system;
    if(!system?.bodies.length || system.bodies.includes(this.context.body))return;
    this.context.body=system.bodies[0];
    this.targetZoom=Math.max(this.targetZoom,minimumZoom(this.context.body));
    this.lockedSite="";
  }

  private requestAtlas(sector: number) {
    if (this.atlases.has(sector) || this.atlasPending.has(sector)) return;
    const revision = this.atlasRevision;
    this.atlasPending.add(sector);
    void this.query<Atlas>({ command: "campaign_atlas", sector })
      .then((atlas) => {
        if (revision !== this.atlasRevision) return;
        this.atlasPending.delete(sector);
        if (
          !atlas ||
          atlas.sector !== sector ||
          atlas.sectors.length > 64 ||
          atlas.systems.length > 32
        )
          throw Error("Invalid map catalog");
        this.atlases.set(sector, atlas);
        if(this.context.sector===sector){
          this.resolveSystemBody();
          this.invalidate("system:"+this.context.system);
        }
        if(this.context.object && this.context.sector===sector &&
           !atlas.systems.some(s=>s.id===this.context.system && s.objects.includes(this.context.object!))){
          this.context.object=undefined;
          this.navigate("system",false);
        }
        this.invalidate(`sector:${sector}`);

        this.invalidate("galaxy");
        if (this.visible && sector === this.context.sector) this.publish(this.level);
        this.dirty = true;
      })
      .catch(() => {
        if (revision === this.atlasRevision) this.atlasPending.delete(sector);
      });
  }

  geometryForCity(id: string) {
    const patch = this.previousScene?.footprints.children.find((child) => child.userData.city === id);
    return patch instanceof T.Group ? this.models.geometryFor(patch) : [];
  }

  // Borrow only the active terrain leaves while the map renderer is suspended.
  // The map retains ownership of all buffers and materials.
  citySurroundings(id: string, _size: number) {
    const site = this.campaign?.locations.find((l) => l.city === id);
    const terrain = this.previousScene?.terrain;
    if (
      !site ||
      this.context.body !== "terra" ||
      this.campaign?.world_locations[site.id] ||
      !terrain?.group.visible ||
      terrain.busy ||
      this.zoom > 0.61 ||
      this.reports.find((r) => r.id === id)?.surveyed
    )
      return;
    const normal = markerPoint(site, "terra");
    if (this.focus.angleTo(normal) > 0.07) return;
    const { right, up } = basis(normal);
    const local = new T.Group();
    const scale = siteWidth / (32 * 50);
    const frame = new T.Matrix4()
      .makeBasis(right, normal, up.negate())
      .scale(new T.Vector3(scale, scale, scale));
    frame.setPosition(normal.clone().multiplyScalar(padRadius));
    local.matrix.makeTranslation(50, -0.12, 50).multiply(frame.invert());
    local.matrixAutoUpdate = false;
    for (const tile of terrain.group.children)
      if (tile.visible) local.add(tile.clone(false));
    return local;
  }

  private invalidate(key: string) {
    const view = this.scenes.get(key);
    if (view) {
      this.models.forget(view.footprints);
      view.terrain?.dispose();
      dispose(view.scene);
      this.scenes.delete(key);
    }
    if (this.previousScene === view) this.previousScene = undefined;
  }

  private publish(scale: MapScale) {
    this.level = scale;
    this.canvas.dataset.level = scale;
    this.hooks.level(scale, this.view);
  }

  private newScene(key: string): ViewScene {
    const scene = new T.Scene();
    scene.background = new T.Color(SPACE);
    const root = new T.Group(),
      overlay = new T.Group(),
      footprints = new T.Group();
    scene.add(
      root,
      overlay,
      footprints,
      new T.HemisphereLight(0xe3ddff, 0xb59786, 1.52),
    );
    const sun = new T.DirectionalLight(0xfff2dc, 2.75);
    sun.position.set(-25, 24, 36);
    const stars = starField(137, 150, key.startsWith("object:") ? 3900 : 900);
    scene.add(sun, stars);
    return {
      key,
      scene,
      stars,
      camera: new T.PerspectiveCamera(40, 1, 0.015, 350),
      root,
      overlay,
      footprints,
      footprintRevision: "",
      markers: [],
      planets: [],
      revision: "",
      lastUsed: performance.now(),
    };
  }

  private body(
    view: ViewScene,
    id: BodyId,
    radius: number,
    center: T.Vector3,
    resolution: number,
  ) {
    if (id === "earth_orbit") {
      view.station = orbitalStation(radius, center, this.campaign!.station_exterior);
      this.stationMeshRevision++;
      view.root.add(view.station);
      return;
    }
    const geometry = this.surfaces!.geometry(id, resolution),
      fallback = geometry === this.surfaces!.fallback;
    const mesh = new T.Mesh(
      geometry,
      new T.MeshLambertMaterial({
        color: fallback ? bodyInfo(id).color : 0xffffff,
        vertexColors: !fallback,
      }),
    );
    mesh.userData.sharedGeometry = true;
    mesh.position.copy(center);
    mesh.scale.setScalar(radius);
    view.root.add(mesh);
    const finish = new PlanetFinish(id);
    finish.apply(mesh.material, false);
    finish.decorations(view.root, radius, center);
    view.planets.push({ id, mesh, resolution, finish });
  }

  private surfaceScene(id: BodyId) {
    const key = `body:${id}`;
    let view = this.scenes.get(key);
    if (!view) {
      view = this.newScene(key);
      this.body(
        view,
        id,
        id === "earth_orbit" ? 1 : GLOBE_RADIUS,
        new T.Vector3(),
        96,
      );
      this.scenes.set(key, view);
    }
    if (id === "earth_orbit") return view;
    if (!view.terrain) {
      view.terrain = new TerrainStream(
        view.planets[0].finish,
        this.query,
        () => {
          this.dirty = true;
        },
      );
      view.scene.add(view.terrain.group);
    }
    this.refreshSurface(view, id);
    return view;
  }

  private cityFootprint(group: T.Group, location: Location, body: BodyId, closeDetail?: string) {
    const report = this.reports.find((entry) => entry.id === location.city);
    const normal = markerPoint(location, body),
      { right, up } = basis(normal);
    if (!report) {
      if (location.city) return;
      // An outlined survey area is a location guide, never commissioned geometry.
      const center = normal.clone().multiplyScalar(padRadius);
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
        [-1, -1],
      ].map(([x, y]) =>
        center
          .clone()
          .addScaledVector(right, x * 0.3)
          .addScaledVector(up, y * 0.3),
      );
      const guide = line(corners, 0x98f7de, 0.85);
      group.add(guide);
      for (let i = 1; i < 8; i++) {
        const offset = (i - 4) * 0.075;
        for (const [across, along] of [
          [right, up],
          [up, right],
        ]) {
          const origin = center.clone().addScaledVector(across, offset);
          group.add(
            line(
              [-0.3, 0.3].map((d) => origin.clone().addScaledVector(along, d)),
              0xb6ffdf,
              0.19,
            ),
          );
        }
      }
      return;
    }
    const city = this.campaign?.cities.find((c) => c.id === report.id);
    if (!city) return;
    const patch = new T.Group();
    patch.position.copy(normal).multiplyScalar(padRadius);
    patch.quaternion.setFromRotationMatrix(
      new T.Matrix4().makeBasis(right, normal, up.clone().negate()),
    );
    patch.scale.setScalar(siteWidth / (32 * 50));
    group.add(patch);
    this.models.populate(
      patch,
      report,
      city,
      this.hooks.art,
      this.landing?.site === location.id ? this.landing : undefined,
      { body, site: location.id, seed: city.seed },
      city.id === closeDetail,
    );
  }

  private updateLocalLand(view: ViewScene, campaign: Campaign, body: BodyId) {
    const active = this.reports.find((r) => r.id === campaign.active);
    view.nature ??= new Map();
    for (const location of campaign.locations) {
      if ((campaign.world_locations[location.id] ?? "terra") !== body) continue;
      const report = this.reports.find((r) => r.id === location.city);
      const preview = active?.previews?.[location.id];
      const city = campaign.cities.find((c) => c.id === location.city);
      const size=city?.size??12;
      const seed = city?.seed ?? preview?.seed;
      if (seed === undefined) continue;
      let layer = view.nature.get(location.id);
      if (!layer) {
        const normal = markerPoint(location, body);
        const { right, up } = basis(normal);
        const patch = new T.Group();
        patch.position.copy(normal).multiplyScalar(padRadius);
        patch.quaternion.setFromRotationMatrix(
          new T.Matrix4().makeBasis(right, normal, up.negate()),
        );
        patch.scale.setScalar(siteWidth / (32 * 50));
        layer = new NaturalLand(() => {
          this.dirty = true;
        });
        layer.position.set(-50, 0, -50);
        patch.add(layer);
        view.scene.add(patch);
        view.nature.set(location.id, layer);
      }
      layer.setLand(
        report && !report.greenfield
          ? undefined
          : {
              seed,
              size,
              site: location.id,
              body,
              regional: true,
              streamedSurvey: report?.surveyed,
              clearance: report?.clearance,
              survey: report?.survey ?? preview?.survey,
            },
      );
    }
  }

  private refreshSurface(view: ViewScene, body: BodyId) {
    const campaign = this.campaign;
    if (!campaign) return;
    const revision = `${campaign.tick}:${this.selected}:${campaign.locations.length}:${campaign.routes.length}:${campaign.deliveries.length}:${this.managed?.id}:${this.managed?.sites.length}`;
    const selectedCity = campaign.locations.find(
      (l) => l.id === this.selected,
    )?.city;
    const detail = campaign.cities.find(
      (c) => c.id === selectedCity && c.size > 32,
    )?.id;
    // Keep the selected detailed patch warm during a reversal. Its geometry
    // remains valid while the user scrolls back out from the city.
    if (view.closeDetail !== selectedCity)
      view.closeDetail = Math.min(this.zoom, this.targetZoom) <= 1.25 ? selectedCity ?? undefined : undefined;
    const closeDetail = view.closeDetail;
    const key =
      (detail ?? "") +
      "|" +
      campaign.cities
        .map((c) =>
          [
            c.id,
            c.revision,
            c.built,
            c.complete,
            c.queued,
            c.building,
            c.blocked,
          ].join(":"),
        )
        .join("|");
    if (
      key !== this.reportKey &&
      !this.loadingReports &&
      performance.now() >= this.nextRefresh
    ) {
      const generation = this.atlasRevision;
      this.loadingReports = true;
      this.nextRefresh = performance.now() + 500;
      void this.query<Footprint[]>({ command: "campaign_footprints", detail })
        .then((reports) => {
          if (generation !== this.atlasRevision) return;
          if (
            reports.some(
              (r) =>
                r.side < 1 ||
                r.side > (r.id === detail ? 128 : 32) ||
                r.cells.length !== r.side ** 2,
            )
          )
            throw Error("Invalid settlement footprint");
          this.reports = reports;
          this.reportKey = key;
          this.canvas.dataset.footprints = reports.map((r) => r.id).join(",");
          this.dirty = true;
        })
        .catch((error) => console.warn("Settlement preview unavailable", error))
        .finally(() => {
          if (generation === this.atlasRevision) this.loadingReports = false;
        });
    }
    const landing = this.landing?.site === this.selected ? this.landing : undefined;
    const window = detail
      ? [Math.round((landing?.x ?? 50) / 200), Math.round((landing?.y ?? 50) / 200)].join(",")
      : "";
    const footprintRevision = `${this.reportKey}:${campaign.locations.length}:${window}:${closeDetail ?? ""}`;
    if (view.footprintRevision !== footprintRevision) {
      view.footprintRevision = footprintRevision;
      if (this.reports.length)
        this.updateLocalLand(view, campaign, body);
      const sites = campaign.locations
        .filter((l) => (campaign.world_locations[l.id] ?? "terra") === body)
        .map((l) => ({
          normal: markerPoint(l, body).toArray(),
          body,
          site: l.id,
          seed: campaign.cities.find((c) => c.id === l.city)?.seed,
          size:
            campaign.cities.find((c) => c.id === l.city)?.size ??
            12,
          report: this.reports.find((r) => r.id === l.city),
        }));
      view.terrain?.updateSites(sites);
      this.models.forget(view.footprints);
      dispose(view.footprints);
      for (const location of campaign.locations.filter(
        (l) => (campaign.world_locations[l.id] ?? "terra") === body,
      ))
        this.cityFootprint(view.footprints, location, body, closeDetail);
    }
    if (view.revision === revision + key) return;
    view.revision = revision + key;
    dispose(view.overlay);
    view.markers = [];
    const places = campaign.locations.filter(
      (location) => (campaign.world_locations[location.id] ?? "terra") === body,
    );
    const palette = themePalette();
    const position = (location: Location) =>
      markerPoint(location, body).multiplyScalar(padRadius + 0.1);
    const outline=(normal:T.Vector3,plots:number,color:number)=>{
      const half=plots*25;
      const corners=[[-half,-half],[half,-half],[half,half],[-half,half],[-half,-half]];
      const points=corners.flatMap(([x,z],i)=>i===4?[]:Array.from({length:12},(_,step)=>{
        const [nx,nz]=corners[i+1],t=step/12;
        return surfacePoint(normal,plots,50+x+(nx-x)*t,50+z+(nz-z)*t).normalize().multiplyScalar(padRadius+0.08);
      }));
      points.push(points[0].clone());
      view.overlay.add(new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color,transparent:true,opacity:0.8})));
    };
    if(this.foundingPoint?.body===body){outline(this.foundingPoint.normal,128,0xffba55);outline(this.foundingPoint.normal,12,0x7fe9c8);}
    for (const location of places) {
      const p = position(location),
        city = campaign.cities.find(
          (candidate) => candidate.id === location.city,
        );
      if(city){outline(markerPoint(location,body),128,0x6a8cab);outline(markerPoint(location,body),city.size,0x65cdbb);}
      const selected = this.selected === location.id;
      const pin = new T.Mesh(
        new T.OctahedronGeometry(selected ? 0.12 : 0.09),
        new T.MeshBasicMaterial({
          color: new T.Color(
            selected ? palette.selection : city ? 0xffd698 : 0xaab1b4,
          ),
        }),
      );
      pin.position.copy(p);
      view.overlay.add(pin);
      view.markers.push({
        id: location.id,
        label: location.name,
        subtitle: city
          ? `${development(city)} · ${city.built} built · ${city.residents.toLocaleString()} residents`
          : development(),
        point: p.clone().multiplyScalar(1.018),
        target: { location: location.id },
        surface: true,
      });
    }
    const byCity = (id: string) =>
      places.find((location) => location.city === id);
    for (const route of campaign.routes) {
      const a = byCity(route.from),
        b = byCity(route.to);
      if (!a || !b) continue;
      const start = position(a),
        end = position(b);
      const points = Array.from({ length: 24 }, (_, i) =>
        start
          .clone()
          .lerp(end, i / 23)
          .normalize()
          .multiplyScalar(GLOBE_RADIUS + 0.43),
      );
      view.overlay.add(line(points, route.complete ? 0x65ebd6 : 0xf1b76e));
      for (const cargo of campaign.deliveries.filter(
        (d) => d.route === route.id && !d.delivered,
      )) {
        const progress = clamp(
          (campaign.tick - cargo.departure) /
            Math.max(1, cargo.arrival - cargo.departure),
          0,
          1,
        );
        const marker = new T.Mesh(
          new T.BoxGeometry(0.12, 0.12, 0.12),
          new T.MeshBasicMaterial({ color: 0xffd591 }),
        );
        marker.position.copy(
          start
            .clone()
            .lerp(end, cargo.from === route.from ? progress : 1 - progress)
            .normalize()
            .multiplyScalar(GLOBE_RADIUS + 0.58),
        );
        view.overlay.add(marker);
      }
    }
  }

  private objectScene(item:Celestial){
    const key="object:"+item.id;
    let view=this.scenes.get(key);
    if(!view){
      view=this.newScene(key);
      const model=new CelestialModel(item);
      view.objects=[model];
      view.root.add(model.root);
      this.scenes.set(key,view);
    }
    return view;
  }

  private systemScene(id: string) {
    const key = `system:${id}`;
    let view = this.scenes.get(key);
    if (!view) {
      view = this.newScene(key);
      view.objects=[];
      if(!stellarHost(id)){
        const sun=new CelestialModel();
        sun.root.scale.setScalar(4);
        view.root.add(sun.root);
        view.objects.push(sun);
      }
      for(const item of celestial){
        if(item.system!==id)continue;
        const model=new CelestialModel(item,true);
        view.objects.push(model);
        const belt=item.family==="Belts";
        const radius=belt?(item.system==="sol"?outerBelt.scale:21.5):item.sector>=2?11:item.family==="Meteors"?1.35:1.65;
        model.root.position.fromArray(item.position);
        model.root.scale.setScalar(radius);
        view.root.add(model.root);
        const label=model.root.position.clone();
        if (belt && id === "sol") {
          const mid = (outerBelt.inner + outerBelt.outer) / 2;
          label.set(-0.8 * mid, 0, 0.6 * mid);
        } else if(belt)label.set(-11,0,13);
        else label.y+=radius*.86;
        view.markers.push({id:item.id,label:item.name,subtitle:item.kind,point:label,target:{object:item.id}});
      }
      const planets: [BodyId, number, number, number][] =
        id === "sol"
          ? [
              ["terra", 7.6, 0.9, 1.55],
              ["moon", 7.6, 0.9, 0.46],
              ["earth_orbit", 7.6, 0.9, stationAtlasScale],
              ["mars", 13.1, -0.35, 1.18],
            ]
          : id === "nymari"
            ? [["tide_garden", 8.6, 0.7, 1.82]]
            : id === "kharuun"
              ? [["stone_ring", 8.6, 0.7, 1.72]]
              : [];
      for (const body of Object.keys(extraWorlds) as ExtraBody[]) {
        const world = extraWorlds[body];
        if (world.system === id) planets.push([body, ...world.orbit]);
      }
      // Only instantiate the current system. Slot order and material come from Wasm.
      const satellites=this.atlasSelection.system?.bodies.filter(isGenerated)??[];
      satellites.forEach((body,i)=>{
        const kind=materialFor(body).kind;
        const phase=(kind*.037+Number(id.split("-")[1])*.62)% (2*Math.PI);
        const inner = stellarHost(id) ? 10.5 : 5.6;
        const orbit = inner + i * (19.6 - inner) / (satellites.length - 1);
        const radius=minimumZoom(body)===2?1.85:1.05+kind%5*.12;
        planets.push([body,orbit,phase+i*2.4,radius]);
      });
      for (const [body, baseRadius, angle, size] of planets) {
        const radius = baseRadius * orbitSpacing;
        const p = new T.Vector3(
          Math.cos(angle) * radius,
          0,
          Math.sin(angle) * radius,
        );
        const satellite = body === "moon" || body === "earth_orbit";
        if (satellite) {
          const distance = body === "moon" ? 4.6 : 3.3;
          const phase = body === "moon" ? 0.15 : 2.8;
          const orbit = orbitGuide(distance, phase, body, size);
          orbit.position.copy(p);
          view.root.add(orbit);
          p.x += Math.cos(phase) * distance;
          p.z += Math.sin(phase) * distance;
        } else if (body !== "drifter") {
          view.root.add(orbitGuide(radius, angle, body, size));
        }
        const first = view.root.children.length;
        this.body(view, body, size, p, 24);
        for (const object of view.root.children.slice(first))
          object.userData.body = body;
        view.markers.push({
          id: body,
          label: bodyInfo(body).name,
          subtitle: "",
          point: p.clone().add(new T.Vector3(0, size + 0.3, 0)),
          target: { body },
        });
      }
      this.scenes.set(key, view);
    }
    for (const object of view.root.children) {
      if (object.userData.orbit && object instanceof T.Mesh) {
        object.material.uniforms.selected.value =
          object.userData.orbit === this.context.body ? 1 : 0;
      }
    }
    const campaign = this.campaign;
    if (
      campaign &&
      view.revision !== `${campaign.tick}:${campaign.missions.length}`
    ) {
      view.revision = `${campaign.tick}:${campaign.missions.length}`;
      dispose(view.overlay);
      for (const marker of view.markers) {
        if(!marker.target.body)continue;
        const body = marker.target.body;
        marker.subtitle =
          body === "terra"
            ? "Home world"
            : observationBody(body) ? materialFor(body).environment : campaign.surveyed.includes(body)
              ? "Surveyed"
              : "Survey available";
        const loc = campaign.locations.find(
          (l) => campaign.world_locations[l.id] === body,
        );
        if (loc?.city)
          marker.subtitle = `${campaign.cities.find((city) => city.id === loc.city)?.residents ?? 0} residents`;
      }
      this.drawFlights(view, 3);
    }
    return view;
  }

  private drawFlights(view: ViewScene, level: number) {
    const campaign = this.campaign;
    if (!campaign) return;
    if (level > 3) {
      const revision = `${campaign.tick}:${campaign.missions.length}`;
      if (view.revision === revision) return;
      view.revision = revision;
      dispose(view.overlay);
    }
    const address = (body: BodyId) =>
      level === 3
        ? body
        : level === 4
          ? bodyInfo(body).system
          : `sector-${bodyInfo(body).sector}`;
    for (const mission of campaign.missions) {
      if (mission.status !== "flight" && mission.status !== "assembly")
        continue;
      const target = view.markers.find(
        (marker) => marker.id === address(mission.target),
      );
      const originBody = campaign.colonies[mission.city]?.world ?? "terra";
      const origin = view.markers.find(
        (marker) => marker.id === address(originBody),
      );
      if (!target || !origin || origin === target) continue;
      const a = origin.point.clone(),
        b = target.point.clone(),
        middle = a
          .clone()
          .lerp(b, 0.5)
          .add(new T.Vector3(0, 2, 0));
      const curve = new T.QuadraticBezierCurve3(a, middle, b);
      view.overlay.add(line(curve.getPoints(32), 0x65ebd6, 0.8));
      const progress =
        mission.departure !== null && mission.arrival !== null
          ? clamp(
              (campaign.tick - mission.departure) /
                Math.max(1, mission.arrival - mission.departure),
              0,
              1,
            )
          : 0;
      const ship = new T.Mesh(
        new T.OctahedronGeometry(0.18),
        new T.MeshBasicMaterial({ color: 0xfad291 }),
      );
      ship.position.copy(curve.getPoint(progress));
      view.overlay.add(ship);
    }
  }

  private sectorScene(sector: number) {
    const key = `sector:${sector}`;
    const existing = this.scenes.get(key);
    if (existing) return existing;
    this.requestAtlas(sector);
    const view = this.newScene(key);
    const atlas = this.atlases.get(sector);
    const systems = atlas?.systems ?? [];
    if (!systems.length) {
      this.scenes.set(key, view);
      return view;
    }
    const stars = sectorStars(systems.length);
    view.systemStars = stars;
    const positions = new Map<string, T.Vector3>();
    const dummy = new T.Object3D();
    systems.forEach((system, i) => {
      const p = point(system.position).multiplyScalar(14 * sectorSpacing);
      positions.set(system.id, p);
      dummy.position.copy(p);
      const host=stellarHost(system.id);
      const known = !!host || knownSystems.has(system.id);
      dummy.scale.setScalar(known ? 1.38 : 0.83);
      dummy.updateMatrix();
      stars.setMatrixAt(i, dummy.matrix);
      stars.setColorAt(
        i,
        new T.Color(host?.color ?? sectorStarColor(i + sector, known)),
      );
      view.markers.push({
        id: system.id,
        label: host?.name ?? (known ? system.name : system.id.toUpperCase()),
        subtitle: host ? host.kind : system.bodies.length
          ? `${system.bodies.length} destinations`
          : "Uncharted",
        point: p.clone().add(new T.Vector3(0, 0.5, 0)),
        target: { system: system.id, sector },
      });
    });
    view.updateSystemLinks = addTravelLinks(view.root, positions, body => body.system);
    stars.computeBoundingSphere();
    view.root.add(stars);
    this.scenes.set(key, view);
    return view;
  }

  private galaxyScene() {
    const key = "galaxy";
    const existing = this.scenes.get(key);
    if (existing) return existing;
    const view = this.newScene(key);
    const atlas =
      this.atlases.get(this.context.sector) ??
      (this.atlases.values().next().value as Atlas | undefined);
    const sectors = atlas?.sectors ?? [];
    view.scene.background = new T.Color(0x030711);
    view.updateGalaxy = addGalaxy(view.root, sectors, atlas?.seed ?? 1842);
    for (const sector of sectors) {
      const p = point(sector.position).multiplyScalar(21);
      view.markers.push({
        id: `sector-${sector.id}`,
        label: sector.name,
        subtitle: sector.known
          ? `${sector.known} known systems`
          : "Uncharted sector",
        point: p.clone().add(new T.Vector3(0, 0.45, 0)),
        target: { sector: sector.id },
      });
    }
    this.scenes.set(key, view);
    return view;
  }

  private sceneAt(level: number) {
    const item=objectById(this.context.object);
    if(level<=2 && item)return this.objectScene(item);
    if (level <= 2) return this.surfaceScene(this.context.body);
    if (level === 3) return this.systemScene(this.context.system);
    const scene =
      level === 4 ? this.sectorScene(this.context.sector) : this.galaxyScene();
    this.drawFlights(scene, level);
    return scene;
  }

  private configure(view: ViewScene, level: number, zoom: number) {
    // Fade camera-relative stars where the screen-space sky takes over.
    view.stars.material.opacity = 0.64 * (
      1 - smoothstep(this.zoom, 2, 2.85) + smoothstep(this.zoom, 4.15, 5)
    );
    const camera = view.camera,
      aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
    const width = this.canvas.clientWidth,
      height = this.canvas.clientHeight;
    const panel = document.getElementById("regionalPanel");
    const offset =
      width > 780 && panel
        ? -Math.min(panel.offsetWidth / 2 + 12, width * 0.2)
        : 0;
    camera.aspect = aspect;
    camera.fov = 40;
    camera.near = 0.015;
    // Keep the near arc clear of the navigation bar without moving either endpoint.
    const lift = this.context.system === "sol"
      ? height * 0.078 * smoothstep(this.zoom, 2, 3) * (1 - smoothstep(this.zoom, 3, 4))
      : 0;
    camera.setViewOffset(width, height, offset, lift, width, height);
    if (level <= 2 && view.station) {
      const availableAspect = (width - 2 * Math.abs(offset)) / height;
      const radius = view.station.geometry.boundingSphere!.radius;
      const distance = radius * 2.8 * Math.pow(7.5, zoom - 2) / Math.min(1, availableAspect);
      const center = view.station.geometry.boundingSphere!.center.clone();
      const focus = this.stationSelection();
      if (focus) center.lerp(new T.Vector3(focus.x * stationCellSize, focus.deck * stationDeckHeight, (focus.z + stationDeckOffset) * stationCellSize), 1 - smoothstep(zoom, 1.55, 2));
      camera.position.copy(this.focus).multiplyScalar(distance).add(center);
      camera.up.copy(basis(this.focus).up);
      camera.lookAt(center);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      this.canvas.dataset.terrainTiles = "";
      view.lastUsed = performance.now();
      return;
    }
    if(view.objects){
      const preview=this.previewStart!==undefined && level<=2;
      const seconds=preview?(performance.now()-this.previewStart!)/1000:(this.campaign?.tick??0)/10;
      for(const model of view.objects)model.update(seconds, preview, this.reducedMotion.matches, this.zoom);
      if(level<=2){
        const compact=width<560;
        if(compact)camera.setViewOffset(width,height,0,height*.15,width,height);
        const distance=3.48/Math.min(compact?.42:1,(width-2*Math.abs(offset))/height);
        camera.position.copy(this.focus).multiplyScalar(distance);
        camera.up.copy(basis(this.focus).up);
        camera.lookAt(0,0,0);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        view.lastUsed=performance.now();
        return;
      }
    }
    if (level <= 2) {
      // Fit the outer ring in Planet view without altering the surface handoff.
      const framing =
        (this.context.body === "stone_ring" || this.context.body === "saturn")
          ? 1 + 0.48 * smoothstep(zoom, 1, 2)
          : 1;
      const distance = 10.4 * Math.pow(zoom < 1 ? 15 : 3, zoom - 1) * framing;
      const { up } = basis(this.focus);
      const close = 1 - smoothstep(zoom, 0.25, 1);
      up.applyAxisAngle(this.focus, (close * Math.PI) / 4);
      const tilt = (1 - smoothstep(zoom, 1, 1.85)) * 0.35 + close * 0.34;
      camera.position
        .copy(this.focus)
        .multiplyScalar(GLOBE_RADIUS + distance)
        .addScaledVector(up, -distance * tilt);
      camera.up.copy(up);
      camera.lookAt(
        this.focus
          .clone()
          .multiplyScalar(GLOBE_RADIUS + (padRadius - GLOBE_RADIUS) * close),
      );
      // Converge to the editor's isometric projection in CSS pixels.
      const landing = this.landing;
      const place = this.campaign?.locations.find(
        (l) => l.id === this.selected,
      );
      const city = this.campaign?.cities.find((c) => c.id === place?.city);
      if (
        landing &&
        place &&
        city &&
        landing.site === place.id &&
        zoom < 0.405
      ) {
        const t = 1 - smoothstep(zoom, 0.25, 0.405);
        const normal = markerPoint(place, this.context.body);
        const anchor = surfacePoint(normal, city.size, landing.x, landing.y);
        const axis = basis(normal).up.applyAxisAngle(normal, Math.PI / 4);
        const aim = this.focus
          .clone()
          .multiplyScalar(padRadius)
          .lerp(anchor, t);
        const eye = camera.position.clone().sub(aim);
        const unit = this.hooks.cityUnit(
          !!this.reports.find((r) => r.id === city.id)?.surveyed,
        );
        const start = eye.length() * Math.tan(Math.PI / 9);
        const end = (height * siteWidth) / (2 * unit * 32 * 50);
        const halfHeight = start * Math.pow(end / start, t);
        const depth = eye.length() * Math.pow(140 / eye.length(), t);
        eye
          .normalize()
          .lerp(
            normal
              .clone()
              .addScaledVector(axis, (-Math.SQRT2 * 600) / 490)
              .normalize(),
            t,
          )
          .normalize();
        camera.position.copy(aim).addScaledVector(eye, depth);
        camera.up.lerp(axis, t).normalize();
        camera.near = Math.max(0.015, depth - 24);
        camera.fov = T.MathUtils.radToDeg(2 * Math.atan(halfHeight / depth));
        camera.lookAt(aim);
        camera.setViewOffset(
          width,
          height,
          T.MathUtils.lerp(offset, (0.5 - landing.u) * width, t),
          (0.5 - landing.v) * height * t,
          width,
          height,
        );
      }
      if (
        landing?.pinned &&
        place &&
        city &&
        landing.site === place.id &&
        zoom < 0.8
      ) {
        const anchor = surfacePoint(
          markerPoint(place, this.context.body),
          city.size,
          landing.x,
          landing.y,
        );
        camera.updateMatrixWorld();
        camera.updateProjectionMatrix();
        const projected = anchor.project(camera);
        const weight = 1 - smoothstep(zoom, 0.405, 0.8);
        const dx = ((projected.x + 1) * 0.5 - landing.u) * width;
        const dy = ((1 - projected.y) * 0.5 - landing.v) * height;
        camera.setViewOffset(
          width,
          height,
          (camera.view?.offsetX ?? 0) + dx * weight,
          (camera.view?.offsetY ?? 0) + dy * weight,
          width,
          height,
        );
      }
      view.overlay.visible = zoom > 0.61 && this.zoom < 2.45;
      // At orbital distances tiny tree and building meshes alias through the
      // clouds. Keep the map labels and use the shader's settlement lights.
      view.footprints.visible = this.zoom < 1.78;
      view.nature?.forEach((layer) => {
        if (layer.parent) layer.parent.visible = this.zoom < 1.68;
      });
      for (const planet of view.planets)
        planet.resolution = zoom > 1.65 ? 48 : 96;
    } else {
      const distance =
        level === 3 ? (this.context.system === "sol" ? Math.max(163, 150 * height / (width - 2 * Math.abs(offset))) : 100) : level === 4 ? 66 : 58 * Math.pow(78 / 58, smoothstep(zoom, 5, 6));
      if (view.systemStars) {
        const uniforms = view.systemStars.material.uniforms;
        uniforms.seconds.value = this.skyTime;
        uniforms.selectedIndex.value = view.markers.findIndex(
          (marker) => marker.id === this.context.system,
        );
        uniforms.reveal.value = smoothstep(this.zoom, 3.45, 3.96);
        view.updateSystemLinks?.(
          uniforms.reveal.value * (1 - smoothstep(this.zoom, 4, 4.6)),
          this.campaign,
          uniforms.selectedIndex.value,
        );
      }
      view.updateGalaxy?.update(this.context.sector, this.zoom, this.skyTime, this.layer, this.campaign);
      camera.position.set(
        distance * 0.18,
        distance * (level >= 5 ? 0.92 : 0.87),
        distance * (level >= 5 ? 0.38 : 0.49),
      );
      camera.position.add(this.spaceOffset);
      camera.up.set(0, 1, 0);
      camera.lookAt(this.spaceOffset);
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    view.lastUsed = performance.now();
    for (const planet of view.planets) {
      const { finish, mesh } = planet;
      finish.update(
        this.zoom,
        this.campaign?.tick ?? 0,
        this.mapTime,
        mesh.position,
      );
      // Only commissioned development emits night lights. Sites are keyed to
      // the same geographic anchors used by the settlement overlay.
      let count = 0;
      if (this.campaign) {
        const campaign = this.campaign;
        for (const location of campaign.locations) {
          if (
            (campaign.world_locations[location.id] ?? "terra") !== planet.id ||
            !location.city
          )
            continue;
          const city = campaign.cities.find((c) => c.id === location.city);
          if (!city?.built) continue;
          const n = markerPoint(location, planet.id);
          finish.towns[count++].set(
            n.x,
            n.y,
            n.z,
            Math.min(1, 0.35 + city.built / 32),
          );
          if (count === finish.towns.length) break;
        }
      }
      while (count < finish.towns.length) finish.towns[count++].w = 0;
    }
    if (view.terrain) {
      // At the editor boundary the terrain is centered on the whole city.
      // Panning inside the editor must not change which coastal tiles it borrows.
      const site = zoom === .25 && this.landing?.site === this.selected
        ? this.campaign?.locations.find(l => l.id === this.selected) : undefined;
      const ready = view.terrain.update(site ? markerPoint(site, this.context.body) : this.focus, zoom, height);
      this.canvas.dataset.terrainTiles = view.terrain.stats;
      view.planets[0].mesh.visible = !ready;
      if (ready) return;
    }
    for (const planet of view.planets) {
      const geometry = this.surfaces!.geometry(planet.id, planet.resolution);
      if (geometry === planet.mesh.geometry) continue;
      planet.mesh.geometry = geometry;
      planet.mesh.material.vertexColors = geometry !== this.surfaces!.fallback;
      planet.mesh.material.color.setHex(
        planet.mesh.material.vertexColors ? 0xffffff : bodyInfo(planet.id).color,
      );
      planet.mesh.material.needsUpdate = true;
    }
  }

  private hoveredStar="";
  private starCenters: {id:string,x:number,y:number,marker:Marker,point:HTMLButtonElement}[]=[];
  private starAt(x:number,y:number){
    if (!["sector", "sectors", "galaxy"].includes(this.level)) return;
    const rect=this.canvas.getBoundingClientRect();
    let best:Marker|undefined;
    let distance=15*15;
    for(const star of this.starCenters){
      const d=(star.x+rect.left-x)**2+(star.y+rect.top-y)**2;
      if(d<distance){best=star.marker;distance=d;}
    }
    return best;
  }

  private hoverStar(id=""){
    if(id===this.hoveredStar)return;
    this.hoveredStar=id;
    this.canvas.style.cursor=id?"pointer":"";
    this.dirty=true;
  }

  private updateLabels(view: ViewScene, level: number) {
    const markers = view.markers;
    const key = `${view.key}:${markers.map((m) => m.id).join(",")}`;
    if (key !== this.labelsKey) {
      this.labels.replaceChildren();
      this.hoverStar();
      this.starCenters=[];
      this.labelMarkers = markers.map((marker) => {
        const button = document.createElement("button");
        button.className = "universal-marker";
        button.dataset.mapTarget = marker.id;
        button.addEventListener("click", () =>
          this.selectTarget(marker.target, false),
        );
        button.addEventListener("dblclick", () =>
          this.selectTarget(marker.target, true),
        );
        if (marker.target.system || marker.id.startsWith("sector-")) {
          const point=document.createElement("button");
          point.className="system-point";
          point.dataset.star=marker.id;
          point.setAttribute("aria-label",marker.label+" · "+marker.subtitle);
          point.addEventListener("focus",()=>this.hoverStar(marker.id));
          point.addEventListener("blur",()=>this.hoverStar());
          point.addEventListener("click",()=>this.selectTarget(marker.target,true));
          this.labels.append(point);
          this.starCenters.push({id:marker.id,x:0,y:0,marker,point});
        }
        this.labels.append(button);
        return { ...marker, button };
      });
      this.labelsKey = key;
    }
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    const cameraNormal = view.camera.position.clone().normalize();
    // Labels may be culled or displaced. Always pick the projected star itself.
    for(const star of this.starCenters){
      const center=star.marker.point.clone();
      center.y -= star.marker.target.system ? 0.5 : 0.45;
      center.project(view.camera);
      star.x=(center.x+1)*w/2;
      star.y=(1-center.y)*h/2;
      star.point.style.left=star.x+"px";
      star.point.style.top=star.y+"px";
      star.point.classList.toggle("hovered",star.id===this.hoveredStar);
    }
    const accepted: [number, number][] = [];
    const rank = (m: Marker) => {
      if(m.id===this.hoveredStar)return 4;
      if (
        m.id === this.context.object ||
        m.id === this.selected ||
        (!this.context.object && m.id === this.context.body) ||
        m.id === this.context.system ||
        m.id === `sector-${this.context.sector}`
      )
        return 3;
      return m.surface ||
        m.target.object ||
        m.target.body ||
        this.knownSystem(m.id) ||
        m.id === "sector-0" ||
        m.id === "sector-1"
        ? 2
        : 0;
    };
    const priority = this.labelMarkers
      .map((m, i) => ({ m, i }))
      .sort((a, b) => rank(b.m) - rank(a.m));
    for (const { m, i } of priority) {
      const marker = markers[i],
        button = m.button!;
      const projected = marker.point.clone().project(view.camera);
      let x = ((projected.x + 1) * w) / 2;
      let y = ((1 - projected.y) * h) / 2;
      if (level === 3) {
        // Keep the satellite labels below Terra and clear of the Sun.
        if (marker.id === "earth_orbit") x -= 24;
        y += marker.id === "moon" || marker.id === "earth_orbit" ? 47 : -10;
      }
      const separation = level >= 5 ? 44 : 32;
      const overlaps = () =>
        this.starCenters.some(star=>star.id!==marker.id && Math.abs(star.x-x)<(level>=5?58:48) && Math.abs(star.y-(y-13))<17) ||
        accepted.some(
          ([a, b]) =>
            Math.abs(x - a) < (level >= 3 ? 105 : 155) &&
            Math.abs(y - b) < separation - 2,
        );
      if (rank(marker) > 0 && overlaps()) {
        const anchorX = x, anchorY = y;
        // At the galaxy core a vertical stack alone can cover every beacon.
        const columns = level >= 5 ? [0, -76, 76, -120, 120] : [0];
        placement: for (const dx of columns) {
          x = anchorX + dx;
          for (const step of [0, -1, 1, -2, 2]) {
            y = anchorY + step * separation;
            if (x > 64 && x < w - 64 && y > 90 && y < h - 75 && !overlaps())
              break placement;
          }
        }
      }
      const facing =
        !marker.surface ||
        marker.point.clone().normalize().dot(cameraNormal) >
          GLOBE_RADIUS / view.camera.position.length() + 0.015;
      const primary = rank(marker) === 3;
      const hovered=marker.id===this.hoveredStar;
      if(hovered){
        x=clamp(x,60,w-60);
        y=clamp(y,90,h-12);
      }
      button.classList.toggle("star-hover",hovered);
      const panel = document.getElementById("regionalPanel");
      const left = panel && w > 780 ? panel.offsetWidth + 22 : 24;
      const candidate =
        this.zoom > 0.61 &&
        facing &&
        projected.z < 1 &&
        x > left &&
        x < w - 24 &&
        y > 62 &&
        y < h - 82;
      const visible =
        hovered || (candidate && !overlaps() && (rank(marker) > 0 || accepted.length < 14));
      button.hidden = !visible;
      if (!visible) continue;
      accepted.push([x, y]);
      button.style.left = `${x}px`;
      button.style.top = `${y}px`;
      button.classList.toggle("selected", primary);
      if (button.textContent !== marker.label) button.textContent = marker.label;
      const details = marker.subtitle
        ? `${marker.label} - ${marker.subtitle}`
        : marker.label;
      if (button.title !== details) button.title = details;
    }
  }

  private selectTarget(target: Target, descend: boolean) {
    this.wheelAnchor = undefined;
    if(target.object){
      this.inspectObject(target.object,descend);
      return;
    }
    if (target.location) {
      this.hooks.select(target);
      if (descend) {
        if (this.level === "planet") this.navigate("region");
        else this.hooks.enterCity();
      }
      return;
    }
    const changed =
      (target.body !== undefined && (!!this.context.object || target.body !== this.context.body)) ||
      (target.system !== undefined && target.system !== this.context.system) ||
      (target.sector !== undefined && target.sector !== this.context.sector);
    if (changed) {
      this.stationEntryPending = false;
      this.stationFocus = undefined;
      this.rememberView();
      this.landing = undefined;
      this.lockedSite = "";
    }
    if (!changed) {
      if (descend)
        this.navigate(
          target.body ? "planet" : target.system ? "system" : "sector",
          false,
        );
      return;
    }
    this.context.object=undefined;
    this.previewStart=undefined;
    if (target.body) {
      this.context = {
        ...this.context,
        body: target.body,
        system: bodyInfo(target.body).system,
        sector: bodyInfo(target.body).sector,
      };
      this.targetFocus.copy(point(bodyView(target.body, "planet").focus)).normalize();
      this.hooks.select(target);
      if (descend) this.navigate("planet", false);
    } else if (target.system) {
      this.context.system = target.system;
      this.context.object=stellarHost(target.system)?.id;
      this.context.sector = target.sector ?? this.context.sector;
      const first=this.atlasSelection.system?.bodies[0];
      if(first)this.context.body=first;
      this.targetFocus.copy(home);
      this.hooks.select(target);
      if (descend) this.navigate("system", false);
    } else if (target.sector !== undefined) {
      this.context.sector = target.sector;
      this.context.system =
        target.sector === 0
          ? "sol"
          : target.sector === 1
            ? "kharuun"
            : `s${target.sector}-0`;
      this.context.object=stellarHost(this.context.system)?.id;
      if (target.sector === 0) this.context.body = "terra";
      else if (target.sector === 1) this.context.body = "stone_ring";
      this.requestAtlas(target.sector);
      this.resolveSystemBody();
      this.hooks.select(target);
      if (descend) this.navigate("sector", false);
    }
    this.desiredSpaceOffset.set(0, 0, 0);
    this.dirty = true;
    this.publish(this.level);
  }

  private resize() {
    const width = this.canvas.clientWidth,
      height = this.canvas.clientHeight;
    if (width === this.lastSize[0] && height === this.lastSize[1]) return;
    this.lastSize = [width, height];
    this.renderer!.setSize(width, height, false);
    this.dirty = true;
  }

  frame(now: number) {
    if (
      !this.open ||
      !this.renderer ||
      !this.campaign ||
      !this.canvas.clientWidth
    )
      return;
    this.resize();
    this.models.upload();
    const dt = this.lastFrame
      ? clamp((now - this.lastFrame) / 1000, 0.001, 0.09)
      : 1 / 60;
    const blending = this.sky.update(
      this.context.sector,
      this.context.system,
      dt,
      !this.lastFrame,
    );
    this.lastFrame = now;
    const moving =
      blending ||
      Math.abs(this.targetZoom - this.zoom) > 0.002 ||
      this.targetFocus.angleTo(this.focus) > 0.0003 ||
      this.spaceOffset.distanceTo(this.desiredSpaceOffset) > 0.002;
    this.zoom += clamp(
      (this.targetZoom - this.zoom) * (1 - Math.exp(-dt * 8)),
      -dt * 3.3,
      dt * 3.3,
    );
    if (Math.abs(this.targetZoom - this.zoom) < 0.002)
      this.zoom = this.targetZoom;
    this.focus.lerp(this.targetFocus, 1 - Math.exp(-dt * 11)).normalize();
    this.spaceOffset.lerp(this.desiredSpaceOffset, 1 - Math.exp(-dt * 10));
    if (this.stationEntryPending && this.zoom === 1.55 && this.context.body === "earth_orbit" && !this.context.object) {
      this.stationEntryPending = false;
      this.canvas.dispatchEvent(new CustomEvent<StationFocus | undefined>("stationdeck", {detail: this.stationSelection()}));
    }
    const nearest = clamp(Math.round(this.zoom), 1, 6);
    const actual = mapLevels[nearest];
    this.canvas.dataset.renderedLevel = actual;
    this.canvas.dataset.mapBody = this.context.body;
    this.canvas.dataset.mapObject=this.context.object??"";
    this.canvas.dataset.mapSector = String(this.context.sector);
    this.canvas.dataset.mapSystem = this.context.system;
    this.canvas.dataset.mapZoom = this.zoom.toFixed(3);
    this.canvas.dataset.mapStable = String(
      !moving &&
        now - this.shownAt > 300 &&
        !this.loadingReports &&
        !this.models.busy &&
        !Array.from(this.previousScene?.nature?.values() ?? []).some(
          (layer) => layer.busy,
        ) &&
        !this.previousScene?.terrain?.busy,
    );
    if (this.level !== actual) this.publish(actual);
    const low = clamp(Math.floor(this.zoom), 1, 6),
      high = clamp(Math.ceil(this.zoom), 1, 6);
    const source = this.sceneAt(low),
      target =
        low === high || high <= 2 || low >= 5 ? source : this.sceneAt(high),
      active = nearest === low ? source : target;
    const selectedCity = this.campaign.locations.find((location) => location.id === this.selected)?.city;
    const detail = active.footprints.children.find((patch) => patch.userData.city === selectedCity)?.userData;
    this.canvas.dataset.settlementDetail = detail?.detailExpected === undefined ? "" :
      [detail.detailReady, detail.detailExpected, detail.reused, +detail.infrastructure].join(",");
    this.previousScene = active;
    // Limit idle redraws to 15 Hz. Navigation keeps its normal frame rate.
    const animateSky = this.zoom > 2 && !this.reducedMotion.matches;
    const skyTime = animateSky ? Math.floor(now * 0.015) / 15 : -1;
    const skyChanged = skyTime !== this.skyTime;
    this.skyTime = skyTime;
    if (skyChanged) this.sky.animate(skyTime);
    this.configure(source, low, source === target ? this.zoom : low);
    if (source !== target) this.configure(target, high, high);
    const meteorChanged = this.sky.meteor.update(dt, animateSky, active.camera.aspect);
    const stationChanged = low <= 2 && !!source.station?.updateLights(now, this.reducedMotion.matches);
    const station = source.station ?? target.station;
    if (station) {
      const exterior = this.campaign.station_exterior;
      this.canvas.dataset.stationModules = String(exterior.moduleCount);
      this.canvas.dataset.stationDecks = String(exterior.levels.length);
      this.canvas.dataset.stationPreview = String(exterior.preview);
      this.canvas.dataset.stationMeshRevision = String(this.stationMeshRevision);
      this.canvas.dataset.stationDetail = station.userData.detail;
      this.canvas.dataset.stationTriangles = String(station.geometry.index!.count / 3);
      this.canvas.dataset.stationVisible = "1";
    } else this.canvas.dataset.stationVisible = "0";
    const draw =
      moving || this.dirty || skyChanged || meteorChanged || stationChanged ||
      (this.previewing && low <= 2 && !this.reducedMotion.matches);
    if (source !== target)
      this.renderDescent(source, target, low, this.zoom - low, draw);
    else if (draw) this.sky.render(this.renderer, active.scene, active.camera, this.zoom);
    this.dirty = false;
    this.updateLabels(active, nearest);
    const panel = document.getElementById("regionalPanel");
    const close = this.zoom < 0.61;
    if (panel && panel.classList.contains("site-close") !== close) {
      panel.classList.toggle("site-close", close);
      document
        .getElementById("universalNavigation")
        ?.classList.toggle("site-close", close);
    }
    if (
      this.autoEnter &&
      this.targetZoom === 0.25 &&
      this.zoom === 0.25 &&
      this.targetFocus.angleTo(this.focus) < 0.002
    ) {
      // Settlement previews are streamed independently of the editor. Only a
      // real campaign city can be entered, and a busy city command can retry.
      const city = this.campaign.locations.find((l) => l.id === this.lockedSite)?.city;
      if (!city || this.selected !== this.lockedSite) this.autoEnter = false;
      else if (this.hooks.enterCity(
        true,
        this.landing?.site === this.selected ? this.landing : undefined,
      )) {
        this.autoEnter = false;
        return;
      }
    }

    // Retain neighboring scenes but bound the number of cached systems/sectors/bodies.
    if (this.scenes.size > 5) {
      const stale = [...this.scenes.values()]
        .filter((s) => s !== active && s !== source && s !== target)
        .sort((a, b) => a.lastUsed - b.lastUsed)[0];
      if (stale) this.invalidate(stale.key);
    }
  }

  // Place the detailed scene inside its parent at the real atlas position.
  // A single depth buffer handles occlusion, even when stopped between levels.
  private renderDescent(
    detail: ViewScene,
    parent: ViewScene,
    level: number,
    t: number,
    draw: boolean,
  ) {
    const renderer = this.renderer!;
    const object=parent.objects?.find(m=>m.item && m.item.id===this.context.object)?.root;
    const body = parent.planets.find((p) => p.id === this.context.body);
    const station = this.context.body === "earth_orbit" ? parent.station : undefined;
    const marker = parent.markers.find(
      (m) =>
        m.id ===
        (level === 3 ? this.context.system : `sector-${this.context.sector}`),
    );
    const anchor =
      level === 2 ? (object ?? station ?? body?.mesh)?.position.clone() : marker?.point.clone();
    if (!anchor) {
      // The selected atlas may still be in flight. Keep the last complete child.
      if (draw) this.sky.render(renderer, detail.scene, detail.camera, this.zoom);
      return;
    }
    if (level !== 2) anchor.y -= level === 3 ? 0.5 : 0.45;
    const camera = parent.camera;
    const local = detail.camera;
    const frame = new T.Group();
    frame.position.copy(anchor);
    const progress = smoothstep(t, 0, 1);
    const scale =
      level === 2
        ? object ? object.scale.x : station ? station.scale.x : body!.mesh.scale.x / GLOBE_RADIUS
        : level === 3
          ? (this.knownSystem(this.context.system) ? 0.345 : 0.1275) / 2
          : 0.045;
    // Fold local detail into the atlas glyph before handing it off.
    frame.scale.setScalar(
      scale * (level === 2 ? 1 : 1 - 0.999 * smoothstep(t, 0.67, 1)),
    );
    // The initial orientation exactly reproduces the previous camera. Gradually
    // reveal the orbital plane without spinning the whole parent star field.
    frame.quaternion
      .copy(camera.quaternion)
      .multiply(local.quaternion.clone().invert())
      .slerp(new T.Quaternion(), progress);
    if (level === 2)
      detail.planets[0]?.finish.approach(anchor, frame.quaternion, progress);
    const localCenter = level === 2 ? (station && detail.station ? detail.station.geometry.boundingSphere!.center : new T.Vector3()) : this.spaceOffset;
    const start = local.position.distanceTo(localCenter) * scale;
    const end = camera.position.distanceTo(this.spaceOffset);
    const distance = start * Math.pow(end / start, progress);
    const center = localCenter
      .clone()
      .applyQuaternion(frame.quaternion)
      .multiplyScalar(scale)
      .add(anchor)
      .lerp(this.spaceOffset, (progress * distance) / end);
    camera.position
      .set(0, 0, distance)
      .applyQuaternion(camera.quaternion)
      .add(center);
    camera.updateMatrixWorld();
    // Project labels and ray picks in child coordinates without mutating their data.
    const childStation = station && detail.station;
    const projectedStationPixels = childStation ?
      childStation.geometry.boundingSphere!.radius * frame.scale.x * this.canvas.clientHeight /
        (distance * Math.tan(T.MathUtils.degToRad(camera.fov / 2))) : Infinity;
    const atlasDetail = !!childStation && projectedStationPixels < 115;
    const detailedGeometry = childStation?.geometry;
    if (childStation) {
      this.canvas.dataset.stationDetail = atlasDetail ? "atlas" : "inspection";
      this.canvas.dataset.stationTriangles = String((atlasDetail ? station!.geometry : childStation.geometry).index!.count / 3);
    }
    const inverse = frame.quaternion.clone().invert();
    local.position
      .copy(camera.position)
      .sub(anchor)
      .applyQuaternion(inverse)
      .divideScalar(frame.scale.x);
    local.quaternion.copy(inverse).multiply(camera.quaternion);
    local.updateMatrixWorld();
    if (!draw) return;
    // Sector markers are symbols, so cap their size when close to the atlas.
    const glyphScale = parent.updateGalaxy?.scale;
    glyphScale?.set(
      distance / end * smoothstep(t, 0.04, 0.45),
      distance / end * smoothstep(t, 0.55, 0.92),
    );
    const hidden = parent.root.children.filter(
      (o) => o.visible && level === 2 && (object ? o===object : o === station || o.userData.body === this.context.body),
    );
    const content = detail.scene.children.filter(
      (o) => !(o instanceof T.Light || o instanceof T.Points),
    );
    parent.scene.add(frame);
    try {
      for (const object of hidden) object.visible = false;
      frame.add(...content);
      // The atlas mesh and inspection mesh share the same local coordinates.
      // Borrow only its geometry until the projected station is large enough.
      if (atlasDetail && childStation && station) {
        childStation.geometry = station.geometry;
        for (const lamp of childStation.children) lamp.visible = false;
      }
      if (station && childStation) this.canvas.dataset.stationVisible = String(Number(station.visible) + Number(childStation.visible));
      this.sky.render(renderer, parent.scene, camera, this.zoom);
    } finally {
      glyphScale?.set(1, 1);
      if (atlasDetail && childStation && detailedGeometry) {
        childStation.geometry = detailedGeometry;
        for (const lamp of childStation.children) lamp.visible = true;
      }
      detail.scene.add(...content);
      parent.scene.remove(frame);
      for (const object of hidden) object.visible = true;
    }
  }

  private zoomBy(amount: number) {
    if (this.context.body === "earth_orbit" && !this.context.object) {
      if (amount > 0) this.stationEntryPending = false;
      else if (amount < 0 && this.targetZoom <= 1.55) {
        this.stationEntryPending = true;
        this.dirty = true;
        return;
      }
    }
    this.canvas.dataset.mapStable = "false";
    this.targetZoom = clamp(this.targetZoom + amount, this.context.object ? 2 : minimumZoom(this.context.body), 6);
    this.autoEnter = amount < 0 && !!this.lockedSite;
    if (amount > 0) {
      if(this.targetZoom>=2.5)this.previewStart=undefined;
      this.lockedSite = "";
    }
    if (this.targetZoom < 3 && this.uncharted)
      this.targetZoom = 3;
    this.dirty = true;
  }

  // Labels moving under a stationary pointer must never choose a new branch.
  // A physical retarget or explicit navigation starts a fresh return path.
  private anchorGesture(
    x: number,
    y: number,
    delta: number,
    element?: EventTarget | null,
  ) {
    // An outward gesture without a city return point must not consume the
    // pointer position for the next inward gesture. The latter needs to pick
    // the settlement even if the mouse never moved between wheel directions.
    if (delta > 0 && !this.landing) {
      this.wheelAnchor = undefined;
      return;
    }
    const anchor = this.wheelAnchor;
    if (!anchor || Math.hypot(x - anchor.x, y - anchor.y) > 8) {
      if (delta < 0) {
        if (this.context.body === "earth_orbit" && this.zoom <= 2) {
          if (this.zoom > 1.55 || !this.stationFocus) this.pickStationFocus(x, y);
        }
        else this.aim(x, y, element);
      }
      this.wheelAnchor = { x, y };
    }
    if (!this.context.object && delta < 0 && !this.lockedSite && this.landing?.site === this.selected)
      this.lockedSite = this.selected;
  }

  private pickObject(view:ViewScene,x:number,y:number){
    if(!view.objects)return;
    const rect=this.canvas.getBoundingClientRect();
    const ray=new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height),view.camera);
    const nearest=ray.intersectObjects([...view.planets.map(p=>p.mesh), ...(view.station ? [view.station] : [])],false)[0];
    let distance=nearest?.distance??Infinity;
    let id:string|undefined;
    for(const model of view.objects){
      if(!model.item)continue;
      const hit=ray.intersectObject(model.root,true)[0];
      if(hit && hit.distance<distance){
        distance=hit.distance;
        id=model.item.id;
      }
    }
    if(id||nearest)return id;
    // Select the annulus even in the gaps between individual instances.
    const crossing=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),new T.Vector3());
    if(crossing){
      for(const model of view.objects){
        if(model.item?.family!=="Belts")continue;
        const distance = crossing.length();
        if(model.item.system==="sol"){
          if(distance>=outerBelt.inner && distance<=outerBelt.outer)return model.item.id;
          continue;
        }
        const r=distance/model.root.scale.x;
        if(r<.94&&r>(model.item.variant===1?.5:.63))return model.item.id;
      }
    }
    return undefined;
  }

  // Work in the same deck coordinates used by the construction grid.
  private pickStationFocus(x: number, y: number) {
    const view = this.scenes.get("body:earth_orbit");
    if (!view?.station || !this.campaign) return;
    const rect = this.canvas.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2 * (x - rect.left) / rect.width - 1, 1 - 2 * (y - rect.top) / rect.height), view.camera);
    const hit = ray.intersectObject(view.station, false)[0];
    if (!hit) return;
    const point = view.station.worldToLocal(hit.point.clone());
    const levels = this.campaign.station_exterior.levels;
    const deck = clamp(Math.round(point.y / stationDeckHeight), 0, levels.length - 1);
    const u = point.x / stationCellSize, v = point.z / stationCellSize - stationDeckOffset;
    const rectangles = [[-8,-8,16,16], ...levels[deck].passages, ...levels[deck].hulls.map(h => h.rect)];
    if (rectangles.some(([a,b,w,h]) => u >= a && u <= a+w && v >= b && v <= b+h)) this.stationFocus = {deck, x: u, z: v};
  }

  stationSelection() {
    const focus = this.stationFocus;
    if (!focus) return;
    const levels = this.campaign?.station_exterior.levels;
    if (!levels?.length) return focus;
    const deck = clamp(focus.deck, 0, levels.length - 1);
    const rectangles = [[-8,-8,16,16], ...levels[deck].passages, ...levels[deck].hulls.map(h => h.rect)];
    let best = Infinity, x = focus.x, z = focus.z;
    for (const [a,b,w,h] of rectangles) {
      const u = clamp(focus.x,a,a+w), v = clamp(focus.z,b,b+h);
      const distance = Math.hypot(u-focus.x,v-focus.z);
      if (distance < best) { best = distance; x = u; z = v; }
    }
    return { ...focus, deck, x, z };
  }

  returnStation(focus: StationFocus) {
    if (this.context.body !== "earth_orbit" || this.context.object) return;
    this.stationFocus = focus;
    this.stationEntryPending = false;
    this.wheelAnchor = undefined;
    this.targetZoom = 1.55;
    this.dirty = true;
  }

  private stationAt(x: number, y: number) {
    // During a planet-to-system transition the station is drawn in the parent
    // scene, even while planet labels and terrain input still belong to the child.
    if (this.zoom <= 2 || this.zoom > 3 || this.context.system !== "sol") return false;
    const view = this.scenes.get("system:sol");
    const station = view?.station;
    if (!view || !station) return false;
    const rect = this.canvas.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(
      2 * (x - rect.left) / rect.width - 1,
      1 - 2 * (y - rect.top) / rect.height,
    ), view.camera);
    // The open truss and solar arrays have gaps. Include the station's bounds
    // for pointer targeting, but respect planets in front of it.
    const bounds = station.geometry.boundingSphere!.clone().applyMatrix4(station.matrixWorld);
    const hit = ray.ray.intersectSphere(bounds, new T.Vector3());
    if (!hit) return false;
    const planet = ray.intersectObjects(view.planets.map(p => p.mesh), false)[0];
    return !planet || ray.ray.origin.distanceTo(hit) < planet.distance;
  }

  private aim(x: number, y: number, element?: EventTarget | null) {
    const view = this.previousScene;
    if (!view || !this.campaign) return;
    const id =
      element instanceof Element
        ? element.closest<HTMLElement>("[data-map-target]")?.dataset.mapTarget
        : undefined;
    const marker = view.markers.find((m) => m.id === id) ?? this.starAt(x,y);
    if (!marker && this.stationAt(x, y)) {
      this.selectTarget({ body: "earth_orbit" }, false);
      return;
    }
    if (this.zoom >= 2.5) {
      if (marker) this.selectTarget(marker.target, false);
      else if (this.level === "system") {
        const rect = this.canvas.getBoundingClientRect();
        const ray = new T.Raycaster();
        ray.setFromCamera(
          new T.Vector2(
            (2 * (x - rect.left)) / rect.width - 1,
            1 - (2 * (y - rect.top)) / rect.height,
          ),
          view.camera,
        );
        const hit = ray.intersectObjects(
          [...view.planets.map((p) => p.mesh), ...(view.station ? [view.station] : [])],
          false,
        )[0];
        const object=this.pickObject(view,x,y);
        if(object){
          this.inspectObject(object,false);
          return;
        }
        if (view.station && hit?.object === view.station) {
          this.selectTarget({ body: "earth_orbit" }, false);
          return;
        }
        const planet = view.planets.find((p) => p.mesh === hit?.object);
        if (planet && (this.context.object || planet.id !== this.context.body))
          this.selectTarget({ body: planet.id }, false);
      }
      return;
    }
    const now = performance.now();
    const rect = this.canvas.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        ((x - rect.left) / rect.width) * 2 - 1,
        1 - ((y - rect.top) / rect.height) * 2,
      ),
      view.camera,
    );
    if(this.context.object || this.context.body === "earth_orbit")return;
    const terrainHit = view.terrain?.hit(ray)?.normalize();
    const hit =
      terrainHit ??
      ray.ray
        .intersectSphere(
          new T.Sphere(new T.Vector3(), padRadius),
          new T.Vector3(),
        )
        ?.normalize();
    if (!hit && !marker) return;
    const body = this.context.body;
    const places = this.campaign.locations.filter(
      (l) => (this.campaign!.world_locations[l.id] ?? "terra") === body,
    );
    const lock =
      marker?.target.location ?? (now < this.lockUntil ? this.lockedSite : "");
    const destination =
      places.find((l) => l.id === lock) ??
      places.find((l) => hit && markerPoint(l, body).angleTo(hit) < 0.108);
    if (destination) {
      this.lockedSite = destination.id;
      this.lockUntil = now + 450;
      if (this.selected !== destination.id)
        this.hooks.select({ location: destination.id });
      const normal = markerPoint(destination, body);
      const city = this.campaign.cities.find((c) => c.id === destination.city);
      this.targetFocus.copy(normal);
      if (city) {
        const local =
          terrainHit &&
          hit &&
          !marker &&
          this.zoom < 0.8 &&
          view.terrain?.pickable
            ? localPoint(hit, normal, city.size)
            : undefined;
        const inside =
          local &&
          Math.max(Math.abs(local.x - 50), Math.abs(local.y - 50)) <=
            city.size * 25;
        this.landing = inside
          ? {
              site: destination.id,
              pinned: true,
              ...local,
              u: (x - rect.left) / rect.width,
              v: (y - rect.top) / rect.height,
            }
          : { site: destination.id, x: 50, y: 50, u: 0.5, v: 0.5 };
        if (inside) this.targetFocus.copy(hit!);
      } else this.landing = undefined;
    } else if (hit) {
      this.lockedSite = "";
      this.landing = undefined;
      if (this.selected) this.hooks.select({ terrain: true });
      this.targetFocus.lerp(hit, 0.45).normalize();
    }
  }

  private attachInput() {
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      if (!this.open) return;
      const delta =
        event.deltaY *
        (event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? this.canvas.clientHeight
            : 1);
      this.anchorGesture(event.clientX, event.clientY, delta, event.target);
      this.zoomBy(clamp(delta / 420, -0.65, 0.65));
    };
    this.canvas.addEventListener("dblclick",event=>{
      if (this.stationAt(event.clientX, event.clientY)) {
        this.selectTarget({ body: "earth_orbit" }, true);
        return;
      }
      if(this.level!=="system"||!this.previousScene)return;
      const item=this.pickObject(this.previousScene,event.clientX,event.clientY);
      if(item){
        this.inspectObject(item,true);
        return;
      }
    });
    this.canvas.addEventListener("wheel", wheel, { passive: false });
    this.labels.addEventListener("wheel", wheel, { passive: false });
    this.canvas.addEventListener("pointerleave",()=>this.hoverStar());
    this.canvas.addEventListener("pointermove",event=>{
      if (!this.drag) this.hoverStar(this.starAt(event.clientX,event.clientY)?.id);
    });
    const start = (event: PointerEvent) => {
      if (event.currentTarget === this.labels && event.pointerType !== "touch")
        return;
      if (event.button !== 0 && event.pointerType === "mouse") return;
      this.drag = { x: event.clientX, y: event.clientY, moved: false };
      this.hoverStar();
      this.pointerMap.set(event.pointerId, [event.clientX, event.clientY]);
      // Keep taps on labels clickable. Once a second finger lands, both
      // pointers belong to the canvas even if their labels disappear.
      if (this.pointerMap.size === 2) {
        for (const id of this.pointerMap.keys())
          this.canvas.setPointerCapture(id);
      } else if (event.currentTarget === this.canvas) {
        this.canvas.setPointerCapture(event.pointerId);
      }
    };
    this.canvas.addEventListener("pointerdown", start);
    this.labels.addEventListener("pointerdown", start);
    this.labels.style.touchAction = "none";
    this.canvas.addEventListener("pointermove", (event) => {
      const previous = this.pointerMap.get(event.pointerId);
      if (!previous || !this.drag) return;
      const dx = event.clientX - previous[0],
        dy = event.clientY - previous[1];
      if (this.pointerMap.size === 2) {
        const other = [...this.pointerMap].find(
          ([id]) => id !== event.pointerId,
        )?.[1];
        if (other) {
          const separation = (x: number, y: number) =>
            Math.max(1, Math.hypot(x - other[0], y - other[1]));
          const amount =
            1.1 *
            Math.log(
              separation(...previous) /
                separation(event.clientX, event.clientY),
            );
          if (!this.pinching) {
            const x = (previous[0] + other[0]) / 2;
            const y = (previous[1] + other[1]) / 2;
            this.anchorGesture(x, y, amount, document.elementFromPoint(x, y));
            this.pinching = true;
          } else if (amount < 0 && this.landing?.site === this.selected) {
            this.lockedSite = this.selected;
          }
          this.zoomBy(amount);
        }
      } else if (this.pinching) {
        return;
      } else if (this.zoom < 2.5) {
        this.wheelAnchor = undefined;
        this.landing = undefined;
        this.autoEnter = false;
        this.lockedSite = "";
        const { right, up } = basis(this.targetFocus);
        const sensitivity = 0.0015 * Math.pow(2.2, this.zoom - 1);
        this.targetFocus
          .addScaledVector(right, -dx * sensitivity)
          .addScaledVector(up, dy * sensitivity)
          .normalize();
      } else {
        const scale = 0.025 * Math.pow(1.35, this.zoom - 3);
        this.desiredSpaceOffset.x = clamp(
          this.desiredSpaceOffset.x - dx * scale,
          -18,
          18,
        );
        this.desiredSpaceOffset.z = clamp(
          this.desiredSpaceOffset.z - dy * scale,
          -18,
          18,
        );
      }
      if (Math.abs(dx) + Math.abs(dy) > 1) this.drag.moved = true;
      this.pointerMap.set(event.pointerId, [event.clientX, event.clientY]);
      this.dirty = true;
    });
    const release = (event: PointerEvent) => {
      if(event.type==="pointerup" && event.currentTarget===this.canvas && this.drag &&
        !this.drag.moved && !this.pinching && this.pointerMap.size===1 &&
        Math.hypot(event.clientX-this.drag.x,event.clientY-this.drag.y)<6){
        const star=this.starAt(event.clientX,event.clientY);
        if(this.foundingMode)this.pickFounding(event.clientX,event.clientY);
        else if(star)this.selectTarget(star.target,true);
      }
      this.pointerMap.delete(event.pointerId);
      if (!this.pointerMap.size) {
        this.drag = undefined;
        this.pinching = false;
      }
    };
    this.canvas.addEventListener("pointerup", release);
    this.canvas.addEventListener("pointercancel", release);
    this.canvas.addEventListener("lostpointercapture", release);
    this.labels.addEventListener("pointerup", release);
    this.labels.addEventListener("pointercancel", release);
  }
}
