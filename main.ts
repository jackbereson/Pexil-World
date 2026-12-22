import { stationDeck } from "./src/universal-map/station-deck";
import type { StationFocus } from "./src/universal-map/catalog";
import { celestial, objectById } from "./src/universal-map/catalog";
import { cityAdvice, missingEmergencyService, type Advice } from "./src/advisor.ts";
import { AutomaticDistrictFailures, automaticAction, automaticDevelopmentPolicy, automaticDistrict, automaticFundingPolicy, automaticPlacementState, automaticTerritory, canAutoApprove, constructionFunds, noAutomaticPlacement } from "./src/advisor-auto.ts";
import { BuildQueue, projectLabel } from "./src/build-queue";
import { connectGameMenu } from "./src/game-menu";
import { activeProfile, profileUrl, storeProfileProject } from "./src/profiles";
import { formatMoney } from "./src/money";
import { TreasuryPanel, type TreasuryReport } from "./src/treasury-panel";
import { BuildingCashEffects, type SiteCashflow } from "./src/building-cash-effects";
import { normalizeRules, simulationRules } from "./src/profile-rules";
import { themePalette } from "./src/theme";
import {
  buildingDamageEnabled,
  isAdvisorMinimized,
  renderResolution,
  setAdvisorMinimizedPreference,
  setBuildingDamagePreference,
} from "./src/game-settings";
import type {
  UrbanAdvisorContext,
  UrbanGrowthMode,
} from "./src/advisor-urban.ts";
import { development, worldName, type Campaign, type MapScale } from "./src/campaign";
import { nativeFallback, finishTier } from "./src/surface-materials.ts";
import { UniversalMap } from "./src/universal-map/map";
import type { GeometrySeed } from "./src/geometry";
import { fleetControls, layers, sectorReport, type GalaxyLayer } from "./src/universal-map/galaxy-layers";
import { signatureName } from "./src/universal-map/galaxy";
import { bodies, knownSystems, isGenerated, observationBody, materialFor, bodyInfo, minimumZoom, geographicAnchor, bodyView, isMapScale, mapLevelNames, validUniversalView, type BodyId, type UniversalView } from "./src/universal-map/catalog";
import { NaturalLand, compactSurvey } from "./src/nature";
import { TerrainOverlay } from "./src/terrain";
import { ConstructionOverlay } from "./src/construction";
import { buildingIssues, type BuildingIssue } from "./src/building-status";
import {
  PlacementOverlay,
  MaintenanceRangeOverlay,
  placementRules,
  type PlacementMode,
} from "./src/placement-preview";
import { buildSpec, buildImage } from "./src/build-templates";
import {
  AreaOverlay,
  initialPlanning,
  validPlanning,
  areaMetrics,
  areaLots,
  clipToGrid,
  validPolygon,
  type Point,
  type PlanningState,
  contains as containsArea,
} from "./src/planning";
import {
  MetricOverlay,
  UtilityOverlay,
  ServiceOverlay,
  type ServiceKind,
  type Policy,
  ProjectOverlay,
  type Directive,
  type Family,
  type ManagedCity,
  type Metrics,
  type Project,
  type Proposal,
  type Shipment,
} from "./src/management";
import {
  layoutStyles,
  layoutThumbnail,
  repaintThemeThumbnails,
  type LayoutCandidate,
  type LayoutSettings,
  type ExpansionSuggestion,
  type MasterEntry,
  UrbanOverlay,
} from "./src/urban-layout";
import { roadEditor } from "./src/road-editor";
import { installOptionGrid, setOptionValue } from "./src/option-grid";
import {
  installScrollablePanel,
  resetPanelPages,
  revealPanelElement,
  isOnPanelPage,
} from "./src/panel-pages";
import * as T from "three";
import { Population } from "./src/population";
import { monitor } from "./src/monitor";
import { traffic } from "./traffic";
import { streets } from "./src/streets";
import { transit, specialtyRouteOverlay } from "./src/transit";
import "@fontsource/space-grotesk/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "./style.css";
import {
  types,
  sizes,
  districtLot,
  eraLot,
  firstComplex,
  footprint,
  intact,
  intactCampusGroups,
  placeDistricts,
  seedFor,
  cameraBounds,
  pitch,
  coords,
  type Lot,
} from "./src/world";
import { architectures, architectureCategories, architectureRole, architectureImage, commissionedArchitectureDetails, renderArchitectureCatalog, refreshArchitectureRequirementStatuses, validArchitectureSelection, validCampusSelection, architectureEra, eras, architectureLevels, architectureParcelCount, architectureFootprint, architectureStyles, architectureAllowed, styledArchitecture, civicArchitecture, type Architecture, type ArchitectureStyle, type Era } from "./src/architectures";
import { aimCityCamera, cityRenderer, environment } from "./src/lighting";
import { TileCache } from "./src/tiles";
import {
  installRandomName,
  installSlider,
  setSliderBounds,
  setSliderValue,
} from "./src/form-controls";
import { cityNeeds, planForAdvice, recommendedRepairDistrict, recommendedService, recommendedUtility, type QuickPlan } from "./src/overview";
import { EventCenter, isWeather, type WorldEvent } from "./src/world-events";
import { DebrisEffects, FireEffects, IndustrialExplosionEffects, WeatherEffects } from "./src/city-effects";
import { StructuralDestructionEffects } from "./src/destruction-effects";
const el = (id: string) => document.getElementById(id) as HTMLInputElement;
document
  .querySelectorAll<HTMLInputElement>('input[type="range"]')
  .forEach((input) => {
    if (!["density", "limit", "floor"].includes(input.id)) installSlider(input);
  });
for (const id of ["settlementName", "regionName", "areaName"])
  installRandomName(el(id), id === "areaName");
document.querySelectorAll<HTMLSelectElement>("select:not([data-native-select])").forEach(installOptionGrid);
for (const id of ["planningPanel", "regionalPanel", "roadPanel", "edit"])
  installScrollablePanel(el(id));
function uiIconPath(name: string) {
  return "/ui-icons/" + name + ".png";
}
function setUiIcon(id: string, name: string) {
  const icon = document.getElementById(id) as HTMLImageElement;
  const path = uiIconPath(name);
  if (icon.getAttribute("src") !== path) icon.src = path;
}
function makeUiIcon(name: string) {
  const icon = document.createElement("img");
  icon.className = "ui-icon";
  icon.src = uiIconPath(name);
  icon.alt = "";
  icon.width = icon.height = 24;
  return icon;
}

type MetricCard = [label: string, value: string | number, icon: string];
function renderMetricCards(id: string, metrics: MetricCard[]) {
  el(id).replaceChildren(
    ...metrics.map(([label, value, icon]) => {
      const card = document.createElement("div");
      const amount = document.createElement("strong");
      const caption = document.createElement("small");
      if (typeof value === "number" && (id === "financeMetrics" || icon === "treasury" || icon === "finance")) {
        amount.textContent = formatMoney(value);
        amount.title = value.toLocaleString();
      } else {
        amount.textContent = typeof value === "number" ? value.toLocaleString() : value;
      }
      caption.textContent = label;
      card.append(makeUiIcon(icon), amount, caption);
      return card;
    }),
  );
}

const on = (id: string, fn: () => void) => {
  el(id).onclick = fn;
};
document
  .querySelectorAll("button[title]")
  .forEach((b) => b.setAttribute("aria-label", b.getAttribute("title")!));
const canvas = document.querySelector("canvas")!;
const renderer = cityRenderer(canvas);
const scene = new T.Scene(),
  cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 2500);
const sizeParam = Number(new URLSearchParams(location.search).get("size"));
const size = sizes.find((n) => n === sizeParam) ?? 12;
const bounds = cameraBounds(size);
const { material, sky, sun, evening, wetWeather, rainTime, undeveloped, ground: desertPlane } = environment(scene, size);
let citySurroundings:T.Group|undefined;
function setSurroundings(group?:T.Group){
  citySurroundings?.removeFromParent();
  citySurroundings=group;
  desertPlane.visible=!group;
  if(group)scene.add(group);
}
const cityGeometry = new T.Group();
scene.add(cityGeometry);
const fireEffects = new FireEffects(cityGeometry);
const weatherEffects = new WeatherEffects(scene);
const debrisEffects = new DebrisEffects(cityGeometry);
const industrialExplosionEffects = new IndustrialExplosionEffects(cityGeometry);
const structuralDestruction = new StructuralDestructionEffects(cityGeometry, () => draw());
const animate = traffic(cityGeometry, size);
const infrastructureGeometry = new T.Group();
cityGeometry.add(infrastructureGeometry);
const tiles = new TileCache(cityGeometry, material, size);
let lastStreamingShadow = 0;
let streamingShadowDirty = false;
const streetArt = streets(infrastructureGeometry, size);
const transport = transit(infrastructureGeometry, size);
const showSpecialtyRoutes = specialtyRouteOverlay(cityGeometry);
function rebuildStreets() {
  streetArt.rebuild(tiles.active, state.lots);
  transport.rebuild(tiles.active, state.lots);
}
const params = new URLSearchParams(location.search);
let planningMode =
  params.get("mode") === "planning" ||
  (!params.has("mode") &&
    !params.has("perf") &&
    !params.has("population") &&
    !params.has("size"));
const emptyStart = planningMode && params.get("scenario") !== "city";
const count = Number(
  new URLSearchParams(location.search).get("population") ?? size * size * 6,
);
const population = new Population(
  !emptyStart && Number.isInteger(count) && count > 0 && count <= 100000
    ? count
    : 0,
  size,
  buildingDamageEnabled(),
  { ...simulationRules(normalizeRules(activeProfile?.profile.rules)), criticalPause: !!activeProfile && normalizeRules(activeProfile.profile.rules).criticalPause },
);
const reportFrame = monitor(renderer, tiles, size, population);
for (const side of sizes) {
  const link = document.createElement("a");
  link.textContent = String(side);
  link.href =
    "?size=" +
    side +
    "&perf" +
    (new URLSearchParams(location.search).has("population")
      ? "&population=" + population.count
      : "");
  link.title = "Open " + side + " × " + side + " city in a new tab";
  link.target = "_blank";
  link.rel = "noopener";
  if (side === size) link.setAttribute("aria-current", "true");
  el("sizes").append(link);
}
const stress = document.createElement("a");
stress.textContent = "100k";
stress.title = "128 × 128 with 100,000 simulated residents";
stress.href = "?size=128&population=100000&perf";
stress.target = "_blank";
stress.rel = "noopener";
el("sizes").append(stress);
type CityView = {
  planning: PlanningState;
  lots: Lot[];
  seed: number;
  x: number;
  y: number;
  zoom: number;
  time: number;
};
let state = {
  version: 1,
  roads: [] as number[],
  seed: activeProfile?.profile.seed ?? 1842,
  density: 86,
  limit: 5,
  zoom: 3,
  x: 12,
  y: 12,
  time: new URLSearchParams(location.search).get("time") === "night" ? 2 : 0,
  seconds: 0,
  paused: activeProfile?.profile.rules?.initialSpeed === 0,
  lots: [] as Lot[],
  planning: initialPlanning(size, emptyStart),
  campaignViews: {} as Record<string, CityView>,
  mapScale: "city" as MapScale,
  regionSite: "neon-bay",
  universeView: undefined as UniversalView | undefined,
  sandboxPreset: undefined as string | undefined,
  sandboxEra: undefined as Era | undefined,
};
const roadTool = roadEditor(
  size,
  scene,
  population,
  () => state.roads,
  async (plan) => {
    if (busy) return;
    busy = true;
    try {
      await population.applyRoads(plan);
      record();
      state.roads = plan;
      follow(false);
      draw();
    } catch (error) {
      notice(String(error));
    } finally {
      busy = false;
    }
  },
  draw,
  (id) => !managed?.greenfield || managed.serviced.includes(id),
);
on("roads", () => {
  if (planningMode && managed?.greenfield && !managed.serviced.length) return;
  close();
  follow(false);
  roadTool.edit();
});
on("heat", () => {
  if (planningMode && managed?.greenfield && !managed.serviced.length) return;
  close();
  roadTool.heat();
});
const times = ["day", "sunset", "night"];
function light() {
  const t = state.time;
  sun.position.set(
    ...([
      [-480, 640, 360],
      [-680, 320, 230],
      [300, 600, -350],
    ][t] as [number, number, number]),
  );
  sun.position.add(sun.target.position);
  sun.color.set([0xfff2dc, 0xff9551, 0x8caaff][t]);
  sun.intensity = [3.2, 4.6, 1.4][t];
  sky.color.set([0xe3ddff, 0xd0bfff, 0x8291eb][t]);
  sky.intensity = [1.52, 1.46, 0.79][t];
  evening.value = t / 2;
  times.forEach((id, i) => el(id).classList.toggle("active", i === t));
  renderer.shadowMap.needsUpdate = true;
}
type CityLanding = import("./src/universal-map/map").Landing;
let arrival: (CityLanding & {start:number}) | undefined;
const levels = [0.55, 0.75, 1, 1.5, 2, 3, 4];
let cityZoomMotion: { from: number; to: number; started: number; value: number } | undefined;
let following = false;
let projectAnchor: T.Vector3 | undefined;
let trackedCar = -1;
let trackedShipment: number | null = null;
el("rail").hidden = !population.count;
const stages = [
  "Walking to station",
  "Waiting",
  "Boarding",
  "On board",
  "Alighting",
  "Walking to work",
  "At work",
  "Changing lines",
  "Waiting to cross",
];
function follow(active: boolean) {
  following = active && !!population.count;
  if (!following) {
    trackedCar = -1;
    trackedShipment = null;
  }
  el("follow").setAttribute("aria-pressed", String(following));
  if (following) {
    close();
    state.zoom = 5;
  }
}
on("follow", () => {
  follow(!following);
  draw();
});
let unit = 1;
let targetWidth = 0,
  displayWidth = 0,
  fromWidth = 0,
  initialBacklog = 0;
function draw() {
  if (state.mapScale !== "city" && campaign) {
    eventCenter.hide();
    updatePlanningView();
    void pollManagement();
    void pollCampaign();
    return;
  }
  const r = population.latest;
  const motion = population.motion;
  const roadFollow =
    following &&
    (Boolean(state.planning.undeveloped) || trackedShipment !== null);
  const roadReport = trackedShipment !== null ? r : motion;
  if (roadFollow && roadReport) {
    let offset = -1;
    for (let i = 0; i < roadReport.cars.length; i += 5)
      if (roadReport.cars[i] === trackedCar) {
        offset = i;
        break;
      }
    if (offset < 0 && roadReport.cars.length && trackedShipment === null) {
      offset = 0;
      trackedCar = roadReport.cars[0];
    }
    if (offset >= 0) {
      state.x = T.MathUtils.clamp(
        roadReport.cars[offset + 1],
        bounds.min,
        bounds.max,
      );
      state.y = T.MathUtils.clamp(
        roadReport.cars[offset + 2],
        bounds.min,
        bounds.max,
      );
    }
    el("followResident").textContent =
      offset >= 0
        ? trackedShipment === null
          ? "Following resident #" + (trackedCar + 1)
          : "Following shipment #" + (Math.floor((trackedCar - 100000) / 3) + 1)
        : trackedShipment !== null
          ? "Waiting for cargo truck"
          : "Waiting for a commuter";
  }
  if (!roadFollow) el("followResident").textContent = "Follow commuter";
  const tracking = following && !roadFollow && motion && motion.rider >= 0;
  const label = tracking
    ? `#${motion.rider + 1} · ${"ABC"[motion.line]}${motion.from + 1} → ${"ABC"[motion.line]}${motion.to + 1} · ${stages[motion.stage]}`
    : following
      ? "Waiting for a commuter"
      : `Metro · ${r?.railWaiting ?? 0} waiting · ${r?.onboard ?? 0} aboard`;
  if (el("railText").textContent !== label) el("railText").textContent = label;
  if (tracking) {
    const clamp = (v: number) => T.MathUtils.clamp(v, bounds.min, bounds.max);
    const old = population.priorMotion;
    const a =
      state.paused || old?.rider !== motion.rider
        ? 1
        : Math.min(1, (performance.now() - population.received) / 100);
    state.x = clamp(
      T.MathUtils.lerp(old?.rx ?? motion.rx, motion.rx, a) - motion.ry,
    );
    state.y = clamp(
      T.MathUtils.lerp(old?.rz ?? motion.rz, motion.rz, a) - motion.ry,
    );
  }
  const destination = levels[state.zoom] * (managed?.terrain && state.zoom === 0 ? 0.62 : 1);
  const zoom = cityZoomMotion?.value ?? destination;
  naturalLand.focus(state.x,state.y,zoom);
  const W = canvas.width,
    H = canvas.height;
  const pixelScale = Math.SQRT2 * (W < 660 ? 0.5 : W > 1680 ? 1.5 : 1);
  unit = zoom * pixelScale;
  const w = W / unit / 2,
    h = H / unit / 2;
  // During expansion plan the destination once. Shrinking still needs the
  // outer plots until they have actually left the current frustum.
  const plannedUnit = Math.min(zoom, destination) * pixelScale;
  const plannedWidth = W / plannedUnit / 2;
  const plannedHeight = H / plannedUnit / 2;
  cityGeometry.visible =
    !state.planning.undeveloped ||
    !!managed?.serviced.length ||
    hasManagedBuildings;
  infrastructureGeometry.visible =
    !state.planning.undeveloped && !sandboxPreview;
  undeveloped.value = Number(state.planning.undeveloped);
  if (
    cityGeometry.visible &&
    tiles.update({ ...state, sparse: state.planning.undeveloped, surface: currentSurface(), surveyCells: managed?.terrain?.cells }, plannedWidth, plannedHeight)
  ) {
    if (tiles.membershipChanged) rebuildStreets();
    const dx = Math.round(state.x / 100) * 100 - sun.target.position.x;
    const dz = Math.round(state.y / 100) * 100 - sun.target.position.z;
    sun.position.x += dx;
    sun.position.z += dz;
    sun.target.position.x += dx;
    sun.target.position.z += dz;
    // Keep the existing shadow texture during bursts of geometry uploads.
    // Always refresh on the final batch and when moving the light frustum.
    streamingShadowDirty = true;
    if (dx || dz) lastStreamingShadow = -Infinity;
  }
  if (streamingShadowDirty && (!tiles.pending || performance.now() - lastStreamingShadow > 160)) {
    streamingShadowDirty = false;
    renderer.shadowMap.needsUpdate = true;
    lastStreamingShadow = performance.now();
  }
  // Plan against the destination frustum immediately. Expand the visible
  // frustum with the incoming rings rather than exposing empty terrain.
  if (targetWidth !== plannedWidth) {
    fromWidth = displayWidth || w;
    targetWidth = plannedWidth;
    initialBacklog = tiles.pending;
  }
  if (plannedWidth > fromWidth && initialBacklog > 70 && tiles.pending) {
    const progress = Math.max(
      0.035,
      Math.min(1, (1 - tiles.pending / initialBacklog) * 1.15),
    );
    displayWidth = Math.max(
      displayWidth,
      Math.min(w, fromWidth + (plannedWidth - fromWidth) * progress),
    );
  } else {
    displayWidth = w;
    fromWidth = w;
  }
  const displayHeight = (h * displayWidth) / w;
  unit = W / (2 * displayWidth);
  let panelOffset =
    planningMode && innerWidth > 760 && !el("planningPanel").hidden
      ? -(el("planningPanel").offsetWidth + 14) / (2 * unit)
      : 0;
  let verticalOffset=0;
  if (planningMode && innerWidth <= 900 && projectAnchor && panelCollapsed) {
    const top = el("pexiAdvisor").getBoundingClientRect().bottom;
    const bottom = el("planningRail").getBoundingClientRect().top || innerHeight;
    verticalOffset = Math.max(0, (top + bottom) / innerHeight - 1) * displayHeight;
  }
  if(arrival && state.mapScale==="city"){
    const blend=1-T.MathUtils.smoothstep(performance.now()-arrival.start,220,700);
    const dx=arrival.x-state.x,dy=arrival.y-state.y;
    const sin=490/Math.hypot(490,600,600);
    panelOffset=T.MathUtils.lerp(panelOffset,(.5-arrival.u)*W/unit+(dx-dy)/Math.SQRT2,blend);
    verticalOffset=((arrival.v-.5)*H/unit-(dx+dy)*sin/Math.SQRT2)*blend;
    if(!blend)arrival=undefined;
  }
  Object.assign(cam, {
    left: -displayWidth + panelOffset,
    right: displayWidth + panelOffset,
    top: displayHeight+verticalOffset,
    bottom: -displayHeight+verticalOffset,
  });
  const distance = managed?.terrain ? Math.max(600, displayHeight * 1.25) : 600;
  cam.far = managed?.terrain ? distance * 5 : 2500;
  aimCityCamera(cam, state.x, state.y, distance);
  population.setCamera(state.x, state.y, displayWidth, displayHeight);
  animate(
    state.seconds,
    tiles.refineries,
    state.time === 2,
    population,
    state.paused,
    following && trackedShipment !== null ? trackedCar : undefined,
  );
  streetArt.update(
    state.seconds,
    state.time,
    motion?.tick ?? Math.floor(state.seconds * 10) + 1,
    motion?.crossings,
  );
  transport.update(
    state.seconds,
    state.x,
    state.y,
    displayWidth,
    displayHeight,
    population,
    state.paused,
    following && !roadFollow,
  );
  roadTool.update();
  const tick = r?.tick ?? 0;
  const priorTick = population.priorReport?.tick ?? tick;
  const visualTick = state.paused
      ? tick
      : T.MathUtils.lerp(
          Math.min(tick, priorTick),
          tick,
          Math.min(1, (performance.now() - population.received) / 100),
        );
  if (planningMode) {
    const construction = constructionOverlay.update(
      visualTick,
      state.x,
      state.y,
      Math.max(displayWidth, displayHeight) * 2 + 60,
    );
    canvas.dataset.constructionCrews = String(construction.activeCrews);
    canvas.dataset.roadCrews = String(construction.roadCrews);
    canvas.dataset.buildingCrews = String(construction.buildingCrews);
    canvas.dataset.constructionParts = String(construction.parts);
    updatePlanningView();
    void pollManagement();
    if (state.mapScale !== "city") void pollCampaign();
  }
  updatePlacementPreview();
  updateBuildingStatuses();
  positionProjectPin();
  const fireVisuals = fireEffects.update(planningMode ? managed?.world_events : undefined, tiles.active, population.latest?.tick ?? 0, state.seconds, managed?.id ?? "");
  canvas.dataset.fireFlames = String(fireVisuals.flames);
  canvas.dataset.fireSmoke = String(fireVisuals.smoke);
  canvas.dataset.fireSparks = String(fireVisuals.sparks);
  canvas.dataset.fireIgnition = String(fireVisuals.ignition);
  canvas.dataset.damageBursts = String(fireVisuals.bursts);
  const weatherVisuals = weatherEffects.update(planningMode ? managed?.world_events : undefined, distance, innerWidth, innerHeight, innerWidth / W, state.seconds);
  canvas.dataset.weather = weatherVisuals.condition;
  canvas.dataset.weatherParticles = String(weatherVisuals.particles);
  canvas.dataset.weatherMotionTime = String(weatherVisuals.motionTime);
  canvas.dataset.weatherLightning = String(weatherVisuals.lightning);
  wetWeather.value = weatherVisuals.wetness;
  rainTime.value = weatherVisuals.motionTime;
  const debris = debrisEffects.update(planningMode ? managed?.world_events : undefined, tiles.active, visualTick);
  canvas.dataset.disasterDebris = String(debris.count);
  const physical = structuralDestruction.update(planningMode ? managed?.world_events : undefined, tiles.active, visualTick, managed?.id ?? "");
  canvas.dataset.destroyedBuildings = String(physical.destroyed);
  canvas.dataset.explosionDebris = String(physical.moving);
  canvas.dataset.explosionRubble = String(physical.rubble);
  canvas.dataset.destructionPhysics = physical.physics;
  const blast = industrialExplosionEffects.update(planningMode ? managed?.world_events : undefined, tiles.active, visualTick, managed?.id ?? "");
  canvas.dataset.explosionFireball = String(blast.fireball);
  canvas.dataset.explosionSmoke = String(blast.smoke);
  canvas.dataset.explosionSparks = String(blast.sparks);
  canvas.dataset.explosionShockwave = String(blast.shockwave);
  renderer.render(scene, cam);
  weatherEffects.render(renderer);
  canvas.dataset.pending = String(tiles.pending + Number(undoPending) + Number(!!cityZoomMotion));
  canvas.dataset.handoff = String(tiles.handoffCount);
  el("export").disabled = tiles.pending > 0;
  reportFrame();
  el("scale").textContent = Math.round(zoom * 50) + "%";
  el("in").disabled = state.zoom === levels.length - 1;
  el("out").disabled = !state.zoom;
}
function resize() {
  if (state.mapScale !== "city" && campaign) renderRegion();
  const resolution = renderResolution();
  const factor =
    resolution === "half" || (resolution === "auto" && innerWidth >= 2100)
      ? 2
      : 1;
  renderer.setSize(
    Math.round(innerWidth / factor),
    Math.round(innerHeight / factor),
    false,
  );
  draw();
}
window.onresize = resize;
let selected = -1;
let busy = false;
let undoPending = false;
let profileReady = false;
let profileSaveTimer: ReturnType<typeof setTimeout> | undefined;
let profileRevisionKey = "";
function queueProfileSave() {
  if (!profileReady || !activeProfile) return;
  clearTimeout(profileSaveTimer);
  profileSaveTimer = setTimeout(() => {
    if (busy) queueProfileSave();
    else void autosaveProfile();
  }, 1000);
}
function notice(message: string) {
  el("notice").hidden = false;
  el("notice").textContent = message;
  setTimeout(() => (el("notice").hidden = true), 3500);
}
const history: {
  city: string;
  simulation?: Promise<Awaited<ReturnType<Population["snapshot"]>> | undefined>;
}[] = [];
function record(reset = false) {
  history.push({
    city: JSON.stringify(state),
    simulation: reset
      ? population.snapshot().catch((error) => {
          notice(String(error));
          return undefined;
        })
      : undefined,
  });
  if (history.length > 40) history.shift();
  el("undo").disabled = el("planUndo").disabled = false;
  queueProfileSave();
}
function sync() {
  setUiIcon("playIcon", state.paused ? "play" : "pause");
  setSliderValue(el("seed"), String(state.seed));
  for (const id of ["density", "limit"] as const) {
    el(id).value = String(state[id]);
    el(id + "Text").textContent = state[id] + (id === "density" ? "%" : "");
  }
  el("sandboxEra").value = state.sandboxEra ?? "";
  el("undo").disabled = el("planUndo").disabled = !history.length;
  light();
}
function refresh(reset = false, previewGeometry: readonly GeometrySeed[] = []) {
  follow(false);
  sync();
  if (reset)
    void population
      .reset(state.lots, state.seed, state.paused, state.roads)
      .catch((error) => notice(String(error)));
  tiles.clear();
  if (previewGeometry.length) tiles.prime(previewGeometry);
  rebuildStreets();
  resize();
}
function generate(seed: number) {
  if (state.sandboxPreset || sandboxPreview) {
    state.sandboxPreset = undefined;
    state.planning.undeveloped = false;
    sandboxPreview = undefined;
    managed = undefined;
    hasManagedBuildings = false;
    urbanOverlay.set();
    naturalLand.setLand();
    terrainOverlay.set(null);
    projectOverlay.set([]);
    el("applySandboxLayout").disabled = true;
  }
  const before = state.seed;
  state.seed = seed;
  state.lots = Array.from({ length: size * size }, (_, i) => {
    const old = state.lots[i];
    if (old?.locked) {
      if (before !== seed) old.originalSeed ??= seedFor(i, before);
      return old;
    }
    return state.sandboxEra ? eraLot(i,size,state,state.sandboxEra) : districtLot(i, size, state);
  });
  if (!state.sandboxEra) placeDistricts(state.lots, size, state);
  close();
  refresh(true);
}
function close() {
  selected = -1;
  el("edit").hidden = true;
}
function editGroup(id: number) {
  const lot = state.lots[id];
  if (lot.campusAnchor !== undefined && lot.design !== undefined)
    return architectureFootprint(lot.campusAnchor, size, architectures[lot.design]);
  return footprint(id, size, lot.kind);
}
function targetGroup(id: number, kind: number) {
  return architectures[kind]?.parcels
    ? architectureFootprint(state.lots[id].campusAnchor ?? id, size, architectures[kind])
    : footprint(id, size, kind);
}
function panel(i: number) {
  resetPanelPages(el("edit"));
  roadTool.close();
  selected = i;
  el("edit").hidden = false;
  el("citySettings").hidden = i >= 0;
  el("lotSettings").hidden = i < 0;
  el("name").textContent =
    i < 0 ? "City settings" : "Plot " + String(i + 1).padStart(3, "0");
  if (i < 0) return;
  const l = state.lots[i];
  const group = editGroup(i);
  if (group.length > 1)
    el("name").textContent = "Plots " + group.map((j) => j + 1).join(" · ");
  for (const option of el("kind").querySelectorAll("option")) {
    const target = targetGroup(i, +option.value);
    option.disabled = !target.length || target.some(
      (j) => !group.includes(j) &&
        (state.lots[j].locked ||
         state.lots[j].campusAnchor !== undefined ||
         state.lots[j].kind >= firstComplex ||
         [11, 12, 18].includes(state.lots[j].kind)),
    );
  }
  el("lock").checked = l.locked;
  setOptionValue(el("kind"), String(l.design ?? l.kind));
  el("floor").max = "7";
  el("floor").value = String(l.levels);
  el("floorText").textContent = el("floor").value;
  el("floorLabel").hidden = l.design !== undefined || ![0, 1, 3, 5].includes(l.kind);
}
el("kind").innerHTML = ["Bare rock", ...types]
  .map((v, i) => '<option value="' + (i - 1) + '">' + v + "</option>")
  .join("");
for (const id of ["kind", "lock", "floor", "reroll"]) {
  const edit = async () => {
    if (busy) return;
    busy = true;
    const previous = JSON.stringify(state);
    if (sandboxPreview) clearSandboxPreview();
    record();
    const l = state.lots[selected];
    const group = editGroup(selected);
    if (id === "lock")
      for (const j of group) state.lots[j].locked = el(id).checked;
    if (id === "floor") l.levels = +el(id).value;
    if (id === "kind" || id === "reroll") {
      const next = id === "kind" ? +el(id).value : (l.kind + 1) % firstComplex;
      if (id === "reroll") l.variant++;
      const target = targetGroup(selected, next);
      if (!target.length) {
        busy = false;
        history.pop();
        panel(selected);
        return;
      }
      for (const j of group) if (!target.includes(j)) {
        state.lots[j].kind = 9;
        delete state.lots[j].design;
        delete state.lots[j].campusAnchor;
        delete state.lots[j].campusPart;
      }
      for (const [part, j] of target.entries()) {
        state.lots[j].kind = next >= 30 ? architectures[next].base : next;
        state.lots[j].design = next >= 30 ? next : undefined;
        state.lots[j].campusAnchor = architectures[next]?.parcels ? target[0] : undefined;
        state.lots[j].campusPart = architectures[next]?.parcels ? part : undefined;
        state.lots[j].locked = l.locked;
        if (!group.includes(j)) group.push(j);
      }
    }
    if (id === "kind" || id === "reroll") {
      try {
        await population.applyLots(state.lots);
      } catch (error) {
        state = JSON.parse(previous);
        history.pop();
        notice(String(error));
      }
    }
    busy = false;
    if (id !== "lock") {
      for (const j of group) tiles.remove(j);
      rebuildStreets();
    }

    panel(selected);
    draw();
  };
  if (id === "reroll") on(id, edit);
  else el(id).onchange = edit;
}
for (const id of ["density", "limit"] as const) {
  el(id).oninput = () =>
    (el(id + "Text").textContent =
      el(id).value + (id === "density" ? "%" : ""));
  el(id).onchange = () => {
    record(true);
    state[id] = +el(id).value;
    generate(state.seed);
    panel(-1);
  };
}
el("sandboxEra").onchange = () => {
  record(true);
  state.sandboxEra = (el("sandboxEra").value || undefined) as Era | undefined;
  if (state.sandboxEra) {
    const tier = eras.indexOf(state.sandboxEra);
    state.limit = [2,4,6,7][tier];
    state.density = [55,70,82,90][tier];
  }
  generate(state.seed);
  panel(-1);
};
on("close", close);
on("settings", () =>
  !el("edit").hidden && selected < 0 ? close() : panel(-1),
);
el("undo").onclick = async () => {
  if (!history.length || busy) return;
  busy = true;
  undoPending = true;
  canvas.dataset.pending = String(tiles.pending + 1);
  try {
    const snapshot = history[history.length - 1];
    const next: typeof state = JSON.parse(snapshot.city);
    const restored = await snapshot.simulation;
    const regenerate = next.seed !== state.seed || !!snapshot.simulation;
    if (restored) {
      await population.reset(
        next.lots,
        next.seed,
        state.paused,
        next.roads,
        restored.bytes,
        restored.count,
      );
    } else if (!regenerate) {
      if (JSON.stringify(next.roads) !== JSON.stringify(state.roads))
        await population.applyRoads(next.roads);
      if (next.lots.some((lot, id) => lot.kind !== state.lots[id].kind))
        await population.applyLots(next.lots);
    }
    history.pop();
    // Navigation may have continued while the worker was saving/resetting.
    // Undo changes the layout and simulation, preserving the current view.
    const restoreSandbox = !!state.sandboxPreset || !!next.sandboxPreset;
    state = {
      ...next,
      paused: state.paused,
      seconds: regenerate ? next.seconds : state.seconds,
      x: state.x,
      y: state.y,
      zoom: state.zoom,
    };
    close();
    if (restoreSandbox)
      await initializeManagement(!!restored || !!next.sandboxPreset);
    refresh(regenerate && !restored);
    updateAreas();
  } catch (error) {
    notice(String(error));
  } finally {
    busy = false;
    undoPending = false;
    draw();
  }
};
function newSeed() {
  return Math.floor(Math.random() * 99999999);
}
on("dice", () => {
  setSliderValue(el("seed"), String(newSeed()));
});
on("generate", () => {
  if (!el("seed").reportValidity()) return;
  record(true);
  generate(+el("seed").value === state.seed ? newSeed() : +el("seed").value);
});
el("seed").onkeydown = (e) => {
  if (e.key === "Enter") el("generate").click();
};
times.forEach((id, i) =>
  on(id, () => {
    state.time = i;
    light();
    draw();
  }),
);
let deferredExit: string | undefined;
function zoom(d: number) {
  deferredExit = undefined;
  if (d < 0 && state.zoom === 0 && planningMode && managed?.founded) {
    if (busy) {
      deferredExit = managed.id;
      return;
    }
    void openRegion("region", false, true);
    return;
  }
  const before = cityZoomMotion?.value ?? levels[state.zoom] * (managed?.terrain && state.zoom === 0 ? 0.62 : 1);
  state.zoom = T.MathUtils.clamp(state.zoom + d, 0, levels.length - 1);
  const target = levels[state.zoom] * (managed?.terrain && state.zoom === 0 ? 0.62 : 1);
  if (before !== target) cityZoomMotion = { from: Math.log(before), to: Math.log(target), started: performance.now(), value: before };
  else cityZoomMotion = undefined;
  // Coalesce wheel bursts into the next animation frame.
  el("in").disabled = state.zoom === levels.length - 1;
  el("out").disabled = !state.zoom;
  if (cityZoomMotion) canvas.dataset.pending = "1";
  else draw();
}
on("in", () => zoom(1));
on("out", () => zoom(-1));
on("home", () => {
  follow(false);
  cityZoomMotion = undefined;
  state.x = state.y = 12;
  state.zoom = 3;
  close();
  draw();
});
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom(-Math.sign(e.deltaY));
};
let drag: number[] | null = null;
let painting = false;
const cityTouches = new Map<number, [number, number]>();
let pinchSpan = 0;
function touchSpan() {
  const [a, b] = cityTouches.values();
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}
function releaseCityTouch(event: PointerEvent) {
  cityTouches.delete(event.pointerId);
  if (!cityTouches.size) pinchSpan = 0;
}
canvas.addEventListener("lostpointercapture", releaseCityTouch);
let placementPointer: Point | undefined;
canvas.onpointerdown = (e) => {
  if (e.pointerType === "touch" && planningMode && !activeDraftTool && !painting) {
    canvas.setPointerCapture(e.pointerId);
    cityTouches.set(e.pointerId, [e.clientX, e.clientY]);
    if (cityTouches.size >= 2) {
      drag = null;
      pinchSpan = Math.max(1, touchSpan());
      return;
    }
  }
  placementPointer = [e.clientX, e.clientY];
  follow(false);
  canvas.setPointerCapture(e.pointerId);
  if (planningMode && !panelCollapsed && activeDraftTool) {
    if (busy) return;
    const ground = groundAt(e.clientX, e.clientY);
    if (ground && (quickZone || directBuilding)) {
      zoneStart = projectOverlay.pickLot(...ground);
      paintZoneRectangle(...ground);
    } else if (ground) pickProjectDraft(...ground, true);
    painting = true;
    return;
  }
  drag = [e.clientX, e.clientY, state.x, state.y];
};
canvas.onpointermove = (e) => {
  if (cityTouches.has(e.pointerId)) {
    cityTouches.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinchSpan) {
      if (cityTouches.size !== 2 || state.mapScale !== "city") return;
      const span = Math.max(1, touchSpan());
      if (Math.abs(Math.log(span / pinchSpan)) >= 0.24) {
        zoom(span > pinchSpan ? 1 : -1);
        pinchSpan = span;
      }
      return;
    }
  }
  placementPointer = [e.clientX, e.clientY];
  if (painting) {
    const ground = groundAt(e.clientX, e.clientY);
    if (ground && (quickZone || directBuilding)) paintZoneRectangle(...ground);
    else if (ground) pickProjectDraft(...ground, false, true);
    return;
  }
  if (!drag) {
    if (placementMode()) draw();
    return;
  }
  const dx =
    Math.round(((e.clientX - drag[0]) * canvas.width) / innerWidth) /
    unit /
    Math.SQRT2;
  const dy =
    (Math.round(((e.clientY - drag[1]) * canvas.height) / innerHeight) * 2) /
    unit /
    Math.SQRT2;
  state.x = T.MathUtils.clamp(drag[2] - dx - dy, bounds.min, bounds.max);
  state.y = T.MathUtils.clamp(drag[3] + dx - dy, bounds.min, bounds.max);
  draw();
};
canvas.onpointerleave = () => {
  placementPointer = undefined;
  if (placementMode() && !painting) draw();
};
canvas.onpointercancel = (e) => {
  releaseCityTouch(e);
  placementPointer = undefined;
  drag = null;
  painting = false;
  if (quickZone || directBuilding) {
    zoneStart = null;
    draftZone = [];
    updateProjectOverlay();
    draw();
  }
};
canvas.onpointerup = (e) => {
  releaseCityTouch(e);
  if (painting) {
    painting = false;
    if (quickZone || directBuilding) {
      zoneStart = null;
      if (draftZone.length) void commitZoneBrush();
    }
    return;
  }
  if (drag && Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) < 5) {
    if (planningMode && panelCollapsed) {
      const ground = groundAt(e.clientX, e.clientY);
      if (ground) {
        buildQueue.select();
        selectMaintenanceRange(projectOverlay.pickLot(...ground));
        draw();
      }
      drag = null;
      return;
    }
    const ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        (2 * e.clientX) / innerWidth - 1,
        1 - (2 * e.clientY) / innerHeight,
      ),
      cam,
    );
    const ground = ray.ray.intersectPlane(
      new T.Plane(new T.Vector3(0, 1, 0), -1.17),
      new T.Vector3(),
    );
    if (ground && roadTool.pick(ground.x, ground.z)) {
      drag = null;
      return;
    }
    const hit = ray.intersectObjects(Array.from(tiles.active.values()))[0];
    if (planningMode) {
      if (ground && utilityOpen) {
        selectedBranch = projectOverlay.pickRoad(ground.x, ground.z);
        let closest = 18;
        for (const street of managed?.urban?.streets ?? []) {
          if (!street.commissioned) continue;
          const [a, , b] = street.points;
          const dx = b[0] - a[0],
            dz = b[1] - a[1];
          const t = T.MathUtils.clamp(
            ((ground.x - a[0]) * dx + (ground.z - a[1]) * dz) /
              Math.max(1, dx * dx + dz * dz),
            0,
            1,
          );
          const distance = Math.hypot(
            ground.x - a[0] - t * dx,
            ground.z - a[1] - t * dz,
          );
          if (distance < closest) {
            closest = distance;
            selectedBranch = street.id;
          }
        }
        renderUtilities();
        draw();
      } else if (ground && activeDraftTool) {
        pickProjectDraft(ground.x, ground.z);
      } else if (ground && drawing) {
        draft.push(clampPoint([ground.x, ground.z]));
        updateBoundary();
        updateDraft();
      } else if (ground) {
        buildQueue.select();
        const plot = hit?.object.userData.plotId ?? projectOverlay.pickLot(ground.x, ground.z);
        if (selectMaintenanceRange(plot)) {
          draw();
          drag = null;
          return;
        }
        const area = state.planning.areas.find(
          (a) => a.polygon && containsArea(a.polygon, ground.x, ground.z),
        );
        if (area) selectArea(area.id);
      }
    } else if (hit) panel(hit.object.userData.plotId);
    else close();
  }
  drag = null;
};
function hide() {
  el("show").hidden = !document.body.classList.toggle("clean");
}
on("hide", hide);
on("show", hide);
window.onkeydown = (e) => {
  if (
    e.key.toLowerCase() === "r" &&
    !e.repeat &&
    !(e.target instanceof HTMLInputElement)
  )
    el("follow").click();
  if (e.key === "Escape") {
    close();
    roadTool.close();
    cancelDraft();
    if (activeDraftTool) setDraftTool(activeDraftTool);
  }
  if (
    !e.repeat &&
    !(
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLSelectElement
    ) &&
    !e.ctrlKey &&
    !e.metaKey
  ) {
    if (e.key.toLowerCase() === "b") el("roads").click();
    if (e.key.toLowerCase() === "t") el("heat").click();
  }
  if (e.key === "h") hide();
};
function download(url: string, ext: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = "pixel-city-" + state.seed + "." + ext;
  a.click();
}
on("export", () => {
  draw();
  download(canvas.toDataURL(), "png");
});
function encodeSnapshot(bytes: Uint8Array) {
  let value = "";
  for (let i = 0; i < bytes.length; i += 8192)
    value += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(value);
}
function decodeSnapshot(value: string) {
  if (typeof value !== "string" || value.length > 180_000_000)
    throw Error("Invalid snapshot");
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}
async function hashSnapshot(bytes: Uint8Array) {
  const copy = Uint8Array.from(bytes);
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", copy)),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
}
async function captureProject(paused = state.paused) {
  await managedReady;
  const snapshot = await population.snapshot();
  if (snapshot.bytes.length > 135_000_000)
    throw new Error("Simulation snapshot exceeds the supported size");
  if (snapshot.management && planningMode) {
    managed = snapshot.management as ManagedCity;
    refreshManagement();
  }
  rememberCityView();
  if (regionalMap.visible) state.universeView = regionalMap.view;
  const rules = activeProfile ? normalizeRules(activeProfile.profile.rules) : undefined;
  const project = JSON.stringify({
    ...structuredClone(state),
    version: 2,
    paused,
    speed: gameSpeed,
    mode: planningMode ? "planning" : "sandbox",
    profileRules: rules,
    simulation: {
      count: snapshot.count,
      data: encodeSnapshot(snapshot.bytes),
      hash: await hashSnapshot(snapshot.bytes),
    },
  });
  const city = planningMode ? managed : undefined;
  return {
    project,
    rules,
    summary: {
      city: city?.name || (planningMode ? activeProfile?.profile.cityName || "Undeveloped region" : "Sandbox"),
      residents: snapshot.count,
      treasury: city?.founded ? city.treasury : undefined,
      stage: city?.founded ? city.strategy.stage : planningMode ? "Undeveloped" : "Sandbox",
      tick: snapshot.tick,
    },
  };
}
/** Recreate size-dependent render resources from the already committed worker state. */
async function reopenSizedCity(city:ManagedCity,seed:number, previous?:CityView) {
  const nextSize=city.size??Math.sqrt(city.sites.length);
  if(nextSize===size)return false;
  if(!activeProfile)throw Error("A city profile is required to reopen a resized settlement");
  const snapshot=await population.snapshot();
  const oldLots=previous?.lots??(state.planning.cityId===city.id?state.lots:[]);
  const oldSize=Math.sqrt(oldLots.length);
  const shift=(nextSize-oldSize)/2;
  const lots=city.sites.map((site,id)=>{
    const x=id%nextSize-shift,z=Math.floor(id/nextSize)-shift;
    const prior=Number.isInteger(oldSize)&&x>=0&&z>=0&&x<oldSize&&z<oldSize?oldLots[z*oldSize+x]:undefined;
    const lot:Lot={...prior,kind:site.kind,levels:site.levels,locked:site.locked,variant:prior?.variant??0};
    if(prior?.campusAnchor!==undefined){lot.campusAnchor=(Math.floor(prior.campusAnchor/oldSize)+shift)*nextSize+prior.campusAnchor%oldSize+shift;}
    return lot;
  });
  const oldPlanning=previous?.planning??(state.planning.cityId===city.id?state.planning:undefined);
  const areas=[...city.areas];
  for(const area of oldPlanning?.areas??[])if(!areas.some(a=>a.id===area.id))areas.push(area);
  const planning:PlanningState={...(oldPlanning??{cityId:city.id,selected:null,areas:[],undeveloped:city.greenfield}),cityId:city.id,areas,undeveloped:city.greenfield};
  planning.selected=areas.some(area=>area.id===planning.selected)?planning.selected:areas[0]?.id??null;
  const sameCity=state.planning.cityId===city.id;
  const nextBounds=cameraBounds(nextSize);
  const camera={x:T.MathUtils.clamp(previous?.x??(sameCity?state.x:44),nextBounds.min,nextBounds.max),y:T.MathUtils.clamp(previous?.y??(sameCity?state.y:44),nextBounds.min,nextBounds.max),zoom:previous?.zoom??state.zoom,time:previous?.time??state.time};
  const campaignViews={...state.campaignViews,[city.id]:{planning,lots,seed,...camera}};
  const rules=normalizeRules(activeProfile.profile.rules);
  const project=JSON.stringify({...structuredClone(state),...camera,version:2,mode:"planning",size:nextSize,seed,lots,roads:city.road_modes,planning,campaignViews,mapScale:"city",speed:gameSpeed,profileRules:rules,
    simulation:{count:snapshot.count,data:encodeSnapshot(snapshot.bytes),hash:await hashSnapshot(snapshot.bytes)}});
  try{
    await storeProfileProject(project,{city:city.name,residents:snapshot.count,treasury:city.treasury,stage:city.strategy.stage,tick:snapshot.tick},rules,nextSize);
  }catch(error){
    const url=URL.createObjectURL(new Blob([project],{type:"application/json"}));download(url,"json");setTimeout(()=>URL.revokeObjectURL(url),1000);throw error;
  }
  location.replace(profileUrl(activeProfile.profile));
  return true;
}
async function expandTerritory(automatic=false){
  if(busy||!managed?.founded)return;
  if(!activeProfile){notice("Open a saved city profile before expanding territory.");return;}
  busy=true;
  try{
    const pending=managed.territory_progress?.pending;
    if(pending){
      const city=await population.command<ManagedCity>({command:"commission_territory",id:pending.id});
      if(!await reopenSizedCity(city,state.seed))throw Error("The expansion did not change the playable area");
    }else{
      const quote=await population.command<import("./src/management").TerritoryExpansion|null>({command:"assess_territory"});
      if(!quote||quote.blockers.length)throw Error(quote?.blockers.join(" · ")||"Maximum city territory reached");
      const city=await population.command<ManagedCity>({command:automatic?"approve_territory":"reserve_territory",revision:quote.revision,target:quote.target});
      if(automatic){if(!await reopenSizedCity(city,state.seed))throw Error("The expansion did not change the playable area");}
      else{managed=city;busy=false;refreshManagement();}
    }
  }catch(error){
    notice(String(error));
    try{managed=await population.command<ManagedCity>({command:"ui_state"});}catch{ /* Keep the latest acknowledged state if the worker is unavailable. */ }
    busy=false;finishAdvisorAutoAction();refreshManagement();
  }
}
el("territoryExpand").onclick=()=>void expandTerritory();
el("territoryCancel").onclick=async()=>{
  const pending=managed?.territory_progress?.pending;
  if(!pending||busy)return;
  busy=true;
  try{managed=await population.command<ManagedCity>({command:"cancel_territory",id:pending.id});}
  catch(error){notice(String(error));}
  finally{busy=false;refreshManagement();}
};
async function saveProject() {
  if (savingProfile) await savingProfile;
  if (busy) return;
  busy = true;
  try {
    const { project } = await captureProject(
      menuPausedSimulation ? false : state.paused,
    );
    const url = URL.createObjectURL(
      new Blob([project], { type: "application/json" }),
    );
    download(url, "json");
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    notice(String(error));
  } finally {
    busy = false;
  }
}
on("save", () => {
  if (busy) {
    setTimeout(() => el("save").click(), 25);
    return;
  }
  if (planningMode || state.sandboxPreset) {
    void saveProject();
    return;
  }
  // Preserve the original portable Sandbox layout format.
  const {
    planning: _planning,
    campaignViews: _views,
    mapScale: _scale,
    regionSite: _site,
    universeView: _universe,
    ...layout
  } = state;
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ ...layout, version: 1, paused: menuPausedSimulation ? false : layout.paused })], {
      type: "application/json",
    }),
  );
  download(url, "json");
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
el("saveSimulation").onclick = saveProject;
on("open", () => el("file").click());
async function restoreProject(project: string, importing = false) {
  const next: typeof state & {
    mode?: string;
    speed?: number;
    simulation?: { count: number; data: string; hash: string };
    profileRules?: unknown;
  } = JSON.parse(project);
  if (next.roads === undefined) next.roads = [];
  // Earlier catalog revisions used the Workshop kind for these two warehouses.
  const migrateWarehouseKinds = (lots: typeof state.lots) => {
    for (const lot of lots) {
      if (lot?.kind === 3 && (lot.design === 146 || lot.design === 157)) lot.kind = 10;
    }
  };
  if (Array.isArray(next.lots)) migrateWarehouseKinds(next.lots);
  const projectSize=Math.sqrt(Array.isArray(next.lots)?next.lots.length:0);
  if(!sizes.some(side=>side===projectSize))throw Error("Unsupported project dimensions");
  const differentSize=projectSize!==size;
  if(differentSize&&(!importing||!activeProfile||next.version!==2||next.mode!=="planning"))throw Error("Open the matching map dimensions before importing this layout");
  const projectBounds=cameraBounds(projectSize);
  next.campaignViews ??= {};
  if (
    typeof next.campaignViews !== "object" ||
    Array.isArray(next.campaignViews)
  )
    throw Error("Invalid campaign views");
  for (const [id, view] of Object.entries(next.campaignViews)) {
    if (view && Array.isArray(view.lots)) migrateWarehouseKinds(view.lots);
    const viewSize=Math.sqrt(view?.lots?.length??0),viewBounds=cameraBounds(viewSize||size);
    if (
      !view ||
      view.planning?.cityId !== id ||
      !sizes.some(side=>side===viewSize) || !validPlanning(view.planning, viewSize) ||
      !Array.isArray(view.lots) ||
      view.lots.length !== viewSize * viewSize ||
      view.lots.some((lot, id) => !lot || !validArchitectureSelection(lot.kind, lot.design) || !validCampusSelection(lot, id, viewSize)) ||
      !Number.isInteger(view.zoom) ||
      view.zoom < 0 ||
      view.zoom > 6 ||
      ![view.x, view.y].every(
        (v) => Number.isFinite(v) && v >= viewBounds.min && v <= viewBounds.max,
      )
    )
      throw Error("Invalid campaign city view");
  }
  next.mapScale = isMapScale(next.mapScale) ? next.mapScale : "city";
  next.universeView = validUniversalView(next.universeView) ? next.universeView : undefined;
  next.regionSite ??= "neon-bay";
  const num = (x: number, a: number, b: number) =>
    Number.isInteger(x) && x >= a && x <= b;
  if (
    ![1, 2].includes(next.version) ||
    !Number.isFinite(next.seconds) ||
    typeof next.paused !== "boolean" ||
    // Planetary founding derives the city's persistent seed from its address.
    // Unlike the profile's manual seed input, that seed can use all 32 bits.
    !num(next.seed, 0, 4294967295) ||
    !num(next.zoom, 0, 6) ||
    !num(next.time, 0, 2) ||
    !num(next.density, 20, 100) ||
    !num(next.limit, 1, 7) ||
    ![next.x, next.y].every(
      (v) => Number.isFinite(v) && v >= projectBounds.min && v <= projectBounds.max,
    ) ||
    next.lots.length !== projectSize * projectSize ||
    !next.lots.every(
      (l, id) =>
        num(l.kind, -1, 29) &&
        validArchitectureSelection(l.kind, l.design) &&
        validCampusSelection(l, id, projectSize) &&
        num(l.levels, 1, 7) &&
        num(l.variant, 0, 1e8) &&
        typeof l.locked === "boolean" &&
        (l.originalSeed === undefined ||
          num(l.originalSeed, 0, 4294967295)) &&
        (l.urbanYaw === undefined || num(l.urbanYaw, 0, 359)) &&
        (l.visualCondition === undefined || num(l.visualCondition, 0, 100)) &&
        (l.visualDestruction === undefined || (Number.isInteger(l.visualDestruction) && num(l.visualDestruction, 0, 3))) &&
        (l.finish === undefined || num(l.finish, 0, 3)) &&
        (l.visualVacant === undefined || typeof l.visualVacant === "boolean") &&
        (l.campusAnchor === undefined || num(l.campusAnchor, 0, projectSize * projectSize - 1)) &&
        (l.campusPart === undefined || l.design !== undefined && num(l.campusPart, 0, architectureParcelCount(architectures[l.design])-1)) &&
        ((l.campusPart === undefined) === (l.campusAnchor === undefined)) &&
        (l.visualBuilding === undefined || typeof l.visualBuilding === "string" && l.visualBuilding.length <= 256),
    ) ||
    (next.sandboxPreset !== undefined &&
      (next.mode !== "sandbox" ||
        !layoutStyles.some(([style]) => style === next.sandboxPreset))) ||
    (next.sandboxEra !== undefined && !eras.includes(next.sandboxEra)) ||
    (!differentSize ? !roadTool.valid(next.roads) : !Array.isArray(next.roads)|| (next.roads.length!==0&&next.roads.length!==projectSize*(projectSize/2-1)) || !next.roads.every(mode=>num(mode,0,5))) ||
    !intact(next.lots, projectSize) ||
    (next.mode !== "planning" && !intactCampusGroups(next.lots, projectSize))
  )
    throw Error("Layout validation failed");
  let bytes: Uint8Array | undefined;
  let loadedCount = count;
  if (next.version === 2) {
    if (
      !next.simulation ||
      !num(next.simulation.count, 0, 100000) ||
      !validPlanning(next.planning, projectSize)
    )
      throw Error("Invalid managed city");
    bytes = decodeSnapshot(next.simulation.data);
    if ((await hashSnapshot(bytes)) !== next.simulation.hash)
      throw Error("Invalid snapshot checksum");
    loadedCount = next.simulation.count;
  } else next.planning = initialPlanning(size, false);
  const importedRules = importing && activeProfile && next.profileRules !== undefined
    ? normalizeRules(next.profileRules) : undefined;
  if(differentSize&&activeProfile&&bytes){
    // Validate the authoritative snapshot at its own dimensions before writing
    // the profile. The renderer can then recreate its size-dependent resources.
    const {residents}=await import("./src/residents");
    const run=residents({size:projectSize,count:loadedCount,seed:next.seed,kinds:Int8Array.from(next.lots,lot=>lot.kind)},bytes);
    const city=run.command({command:"ui_state"}) as ManagedCity;
    if(city.id!==next.planning.cityId||city.size!==projectSize)throw Error("Snapshot does not match its saved city dimensions");
    const report=run.inspect([44,44,1,1],false);
    const rules=importedRules??normalizeRules(activeProfile.profile.rules);
    await storeProfileProject(JSON.stringify(next),{city:city.name,residents:loadedCount,treasury:city.treasury,stage:city.strategy.stage,tick:report.tick},rules,projectSize);
    location.replace(profileUrl(activeProfile.profile));
    return true;
  }
  await population.reset(
    next.lots,
    next.seed,
    next.paused,
    next.roads,
    bytes,
    loadedCount,
    importedRules ? { buildingDamage: importedRules.buildingDamage, rules: simulationRules(importedRules) } : undefined,
  );
  if (importedRules && activeProfile) {
    activeProfile.profile.rules = importedRules;
    advisorMinimized = !importedRules.advisor;
  }
  history.length = 0;
  planningMode = next.mode === "planning";
  gameSpeed = next.speed === 2 || next.speed === 4 ? next.speed : 1;
  appliedSpeed = 0;
  delete next.speed;
  delete next.simulation;
  delete next.mode;
  delete next.profileRules;
  state = next;
  cityZoomMotion = undefined;
  deferredExit=undefined;
  arrival=undefined;
  setSurroundings();
  regionalMap.reset();
  eventCenter.reset();
  lastVacancyDay = "";
  campaign = undefined;
  close();
  syncPlanningMode();
  await initializeManagement(Boolean(bytes));
  if(importing && planningMode)setAdvisorAuto(!!managed?.territory?.auto);
  if (state.mapScale !== "city") await openRegion(state.mapScale, true);
  else syncRegion();
  updateAreas();
  refresh();
}
el("file").onchange = async () => {
  const file = el("file").files?.[0];
  if (savingProfile) await savingProfile;
  if (!file || busy) return;
  busy = true;
  try {
    if(await restoreProject(await file.text(), true))return;
    menuPausedSimulation = false;
    (document.getElementById("gameMenu") as HTMLDialogElement).close();
  } catch (error) {
    notice("Invalid Pixel City project" + (error instanceof Error && error.message ? " · " + error.message : ""));
  } finally {
    busy = false;
    el("file").value = "";
  }
  void autosaveProfile();
};
const areaOverlay = new AreaOverlay(scene);
const projectOverlay = new ProjectOverlay(scene, size);
const placementOverlay = new PlacementOverlay(
  scene,
  size,
  projectOverlay.streets,
);
const maintenanceRangeOverlay = new MaintenanceRangeOverlay(scene, size);
let selectedMaintenanceRange: { city: string; site: number } | undefined;
let maintenanceCoverage: { key: string; plots: number[] } | undefined;
let maintenanceCoverageRequest: string | undefined;
let statusCity: ManagedCity | undefined;
let statusIssues = new Map<number, BuildingIssue[]>();
const statusLabels = new Map<number, HTMLDivElement>();
let statusTooltipAnchor: HTMLButtonElement | undefined;
let placementContext:
  | {
      city: ManagedCity;
      area: ReturnType<typeof areaState>;
      mode: PlacementMode;
      key: string;
      rules: ReturnType<typeof placementRules>;
    }
  | undefined;
const constructionOverlay = new ConstructionOverlay(
  scene,
  size,
  projectOverlay.streets,
);
const cashEffects = new BuildingCashEffects((sites) =>
  population.command<{ city_id: string; effects: SiteCashflow[] }>({ command: "building_cashflows", sites }),
);
const cashProjection = new T.Vector3();
let cashLeftEdge = 24;
function cashPosition(site: number) {
  if (!managed || site < 0 || site >= managed.sites.length) return;
  const [a, b] = coords(site, size);
  const mesh = tiles.active.get(site);
  let height = (managed.terrain?.cells[site]?.elevation ?? 0) * 0.8 + 6;
  if (mesh) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    height = (mesh.geometry.boundingBox?.max.y ?? 5) + 7;
  }
  cashProjection.set((a + 0.5) * pitch, height, (b + 0.5) * pitch).project(cam);
  const x = (cashProjection.x + 1) * innerWidth / 2;
  const y = (1 - cashProjection.y) * innerHeight / 2;
  if (x >= cashLeftEdge && x < innerWidth - 30 && y > 85 && y < innerHeight - 70) return { x, y };
}
function visibleCashSites() {
  cashLeftEdge = innerWidth > 760 && !panelCollapsed && !el("planningPanel").hidden
    ? el("planningPanel").offsetWidth + 25 : 24;
  const selected = new Set<number>();
  for (const plan of managed?.plans ?? []) {
    for (const project of plan.projects) {
      if (project.site !== null && project.status !== "complete" && project.status !== "cancelled" && cashPosition(project.site)) {
        selected.add(project.site);
        if (selected.size >= 1024) return [...selected];
      }
    }
  }
  for (const site of tiles.active.keys()) {
    if (cashPosition(site)) selected.add(site);
    if (selected.size >= 1024) break;
  }
  return [...selected];
}
const terrainOverlay = new TerrainOverlay(scene, size);
let natureFrame = 0;
const naturalLand = new NaturalLand(() => {
  if (!natureFrame) natureFrame = requestAnimationFrame(() => {
    natureFrame = 0;
    canvas.dataset.nature = naturalLand.busy ? "loading" : "ready";
    if (!naturalLand.busy) {
      canvas.dataset.trees = String(naturalLand.children.reduce((n,t) => n + t.userData.trees, 0));
      canvas.dataset.rocks = String(naturalLand.children.reduce((n,t) => n + t.userData.rocks, 0));
    }
    if (state.mapScale === "city") draw();
  });
});
scene.add(naturalLand);
const urbanOverlay = new UrbanOverlay(scene);
let sandboxPreview:
  | {
      request: object;
      candidate: LayoutCandidate;
      lots: Lot[];
      style: string;
      seed: number;
    }
  | undefined;
for (const [value, name] of layoutStyles)
  (el("sandboxLayoutStyle") as unknown as HTMLSelectElement).add(
    new Option(name, value),
  );
let sandboxGeneration = 0;
function clearSandboxPreview() {
  sandboxGeneration++;
  sandboxPreview = undefined;
  el("applySandboxLayout").disabled = true;
  el("sandboxLayoutSummary").textContent = "";
  el("sandboxAlternatives").replaceChildren();
  urbanOverlay.set(managed, undefined, false);
  draw();
}
el("sandboxLayoutStyle").onchange = clearSandboxPreview;
el("seed").addEventListener("input", () => {
  if (sandboxPreview || busy) clearSandboxPreview();
});
for (const id of ["sandboxBlockSize", "sandboxRotation"])
  el(id).onchange = clearSandboxPreview;
on("cancelSandboxLayout", clearSandboxPreview);
on("previewSandboxLayout", () => {
  if (busy || planningMode) return;
  const style = el("sandboxLayoutStyle").value;
  if (!style) {
    clearSandboxPreview();
    notice("Choose a street pattern first.");
    return;
  }
  const seed = Number(el("seed").value);
  if (!Number.isInteger(seed) || seed < 0 || seed > 999999999) return;
  busy = true;
  const generation = ++sandboxGeneration;
  const lots = state.lots.map((lot, id) =>
    lot.locked ? { ...lot } : districtLot(id, size, { ...state, seed }),
  );
  const request = {
    command: "sandbox_layout",
    settings: {
      style,
      seed,
      block_size: Number(el("sandboxBlockSize").value),
      rotation: Number(el("sandboxRotation").value),
      variants: 3,
    },
    kinds: lots.map((l) => l.kind),
    levels: lots.map((l) => l.levels),
    locks: lots.map((l) => l.locked),
  };
  void population
    .command<LayoutCandidate[]>(request)
    .then((candidates) => {
      if (generation !== sandboxGeneration) return;
      const candidate = candidates.find((c) => !c.proposal.blockers.length);
      if (!candidate)
        throw Error(
          candidates[0]?.proposal.blockers.join(". ") ||
            "No feasible sandbox layout",
        );
      sandboxPreview = { request, candidate, lots, style, seed };
      const options = el("sandboxAlternatives");
      options.replaceChildren(
        ...candidates
          .filter((c) => !c.proposal.blockers.length)
          .map((alternative, index) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "layout-variant";
            button.setAttribute("aria-label", `Alternative ${index + 1}`);
            button.setAttribute(
              "aria-pressed",
              String(alternative === candidate),
            );
            button.append(
              layoutThumbnail(alternative, projectOverlay.streets, new Set()),
            );
            button.onclick = () => {
              if (!sandboxPreview || busy) return;
              sandboxPreview.candidate = alternative;
              for (const choice of options.querySelectorAll("button"))
                choice.setAttribute("aria-pressed", String(choice === button));
              urbanOverlay.set(managed, alternative, false);
              el("sandboxLayoutSummary").textContent =
                `${alternative.geometry?.streets.length ?? 0} streets · ${alternative.geometry?.parcels.length ?? 0} building plots`;
              draw();
            };
            return button;
          }),
      );
      urbanOverlay.set(managed, candidate, false);
      el("sandboxLayoutSummary").textContent =
        `${candidate.geometry?.streets.length ?? 0} streets · ${candidate.geometry?.parcels.length ?? 0} building plots`;
      el("applySandboxLayout").disabled = false;
      draw();
    })
    .catch((error) => {
      clearSandboxPreview();
      notice(String(error));
    })
    .finally(() => {
      busy = false;
    });
});
on("applySandboxLayout", () => {
  if (busy || !sandboxPreview || planningMode) return;
  const preview = sandboxPreview;
  busy = true;
  record(true);
  void population
    .command<ManagedCity>({ ...preview.request, candidate: preview.candidate })
    .then((city) => {
      managed = city;
      state.seed = preview.seed;
      state.sandboxPreset = preview.style;
      state.planning.undeveloped = true;
      state.lots = city.sites.map((site, i) => ({
        ...preview.lots[i],
        kind: site.kind,
        levels: site.levels,
        locked: site.locked,
        urbanYaw: city.urban?.parcels[i]?.yaw,
      }));
      state.roads = [];
      hasManagedBuildings = state.lots.some((l) => l.kind >= 0);
      sandboxPreview = undefined;
      el("applySandboxLayout").disabled = true;
      updateProjectOverlay();
      close();
      refresh();
    })
    .catch((error) => {
      history.pop();
      notice(String(error));
    })
    .finally(() => {
      busy = false;
    });
});
let terrainOpen = false;
const metricOverlay = new MetricOverlay(scene, size);
const utilityOverlay = new UtilityOverlay(scene, size, projectOverlay.streets);
const serviceOverlay = new ServiceOverlay(scene, size);
let managed: ManagedCity | undefined;
const treasuryPanel = new TreasuryPanel(
  (days, before) => population.command<TreasuryReport>({ command: "treasury_report", days, before }),
  () => {
    financeTab = "budget";
    if (!financeOpen) el("financeTool").click();
    else renderFinance();
  },
);
let hasManagedBuildings = false;
let managedReady: Promise<void> = Promise.resolve();
let proposal: Proposal | undefined;
let proposalError: string | undefined;
let directiveBudgetLimit: number | undefined;
let layoutCandidates: LayoutCandidate[] = [];
let selectedLayout = 0;
let layoutRequest:
  { directive: Directive; settings: LayoutSettings } | undefined;
let layoutContext: Partial<LayoutSettings> = {};
let urbanAdviceFailure: { key: string; message: string } | undefined;
let masterViewKey = "";
let reviewResume = false;
let gameSpeed = activeProfile?.profile.rules?.initialSpeed || 1;
let appliedSpeed = 1;
let acceleratedClock = false;
function applyGameSpeed() {
  const accelerated = Boolean(planningMode && managed?.founded);
  if (gameSpeed !== appliedSpeed || accelerated !== acceleratedClock) {
    appliedSpeed = gameSpeed;
    acceleratedClock = accelerated;
    population.speed(gameSpeed, accelerated);
  }
}
function resumeReview() {
  if (!reviewResume) return;
  reviewResume = false;
  state.paused = false;
  population.pause(false);
}
let activeDraftTool: "roads" | "zones" | null = null;
let quickZone = false;
let directBuilding = false;
let selectedArchitecture: Architecture | undefined;
let freeRoadDraft = false;
const cityEdge = (1 - size / 2) * pitch;
const freePlacementArea = {
  id: "free-placement",
  name: "Entire city",
  polygon: [
    [cityEdge, cityEdge],
    [cityEdge + size * pitch, cityEdge],
    [cityEdge + size * pitch, cityEdge + size * pitch],
    [cityEdge, cityEdge + size * pitch],
  ] as Point[],
};
let zoneStart: number | null = null;
let draftRoads: number[] = [];
let draftZone: number[] = [];
let portfolioOpen = false;
let panelView: "district" | "build" = "district";
let expansionFocused = false;
let activeCategory = "mapToolGroup";
let catalogOpen = false;
let panelCollapsed = false;
let renderedTemplateKey = "";
let logisticsOpen = false;
let utilityOpen = false;
let transitOpen = false;
let servicesOpen = false;
let financeOpen = false;
let financeTab: "budget" | "policy" | "goals" = "budget";
let shownPolicy = "";
let utilityNetwork: "power" | "water" = "power";
let selectedBranch = -1;
let impactOpen = false;
let observed: Metrics | undefined;
let lastManagementTick = -60;
let lastManagementPoll = 0;
let querying = false;
let criticalRefresh = false;
async function initializeManagement(restore = false) {
  treasuryPanel.update();
  cashEffects.reset();
  buildQueue.clear();
  emergencyPaused = false;
  panelView = "district";
  activeCategory = "mapToolGroup";
  catalogOpen = false;
  panelCollapsed = false;
  placementContext = undefined;
  placementPointer = undefined;
  placementOverlay.clear();
  selectedMaintenanceRange = undefined;
  maintenanceCoverage = undefined;
  maintenanceRangeOverlay.clear();
  statusCity = undefined;
  statusIssues.clear();
  hideBuildingStatusTooltip();
  for (const label of statusLabels.values()) label.remove();
  statusLabels.clear();
  constructionOverlay.set([], 0);
  managed = undefined;
  hasManagedBuildings = false;
  observed = undefined;
  lastManagementTick = -60;
  lastManagementPoll = 0;
  proposal = undefined;
  proposalError = undefined;
  directiveBudgetLimit = undefined;
  layoutCandidates = [];
  selectedLayout = 0;
  layoutRequest = undefined;
  layoutContext = {};
  masterViewKey = "";
  reviewResume = false;
  activeDraftTool = null;
  draftRoads = [];
  draftZone = [];
  quickZone = false;
  directBuilding = false;
  selectedArchitecture = undefined;
  freeRoadDraft = false;
  zoneStart = null;
  if (!planningMode) {
    sandboxPreview = undefined;
    el("applySandboxLayout").disabled = true;
    if (restore && state.sandboxPreset) {
      managed = await population.command<ManagedCity>({ command: "ui_state" });
      hasManagedBuildings = managed.sites.some((site) => site.kind >= 0);
      updateProjectOverlay();
    } else {
      projectOverlay.set([]);
      naturalLand.setLand();
    terrainOverlay.set(null);
      urbanOverlay.set();
    }
    return;
  }
  try {
    if (restore) {
      managed = await population.command<ManagedCity>({ command: "ui_state" });
      if (managed.founded && Object.keys(state.campaignViews ?? {}).length) {
        campaign = await population.command<Campaign>({ command: "campaign_state" });
      }
    } else {
      managed = await population.command<ManagedCity>({
        command: "initialize",
        view_only: true,
        id: state.planning.cityId,
        founded: !state.planning.undeveloped,
        levels: state.lots.map((lot) => lot.levels),
        locks: state.lots.map((lot) => lot.locked),
      });
      const survey = params.get("map");
      if (
        survey &&
        [
          "organic",
          "canals",
          "archipelago",
          "hillside",
          "canyon",
          "crater",
        ].includes(survey) &&
        state.planning.undeveloped
      ) {
        managed = await population.command<ManagedCity>({
          command: "survey_terrain",
          seed: state.seed,
          kind: survey === "organic" ? "river" : survey,
        });
        state.planning.areas = managed.areas;
        state.planning.selected =
          managed.areas.find((a) => a.id === "core")?.id ?? null;
        terrainOpen = true;
        state.zoom = 0;
        updateAreas();
      }
    }
    refreshManagement();
    await queryArea();
  } catch (error) {
    notice(String(error));
  }
}
let lastArchitectureCatalogStage = "";
function focusWorldEvent(event: WorldEvent, response: boolean) {
  if (busy || proposal || !managed) return;
  const site = event.sites[0];
  const position = site === undefined ? undefined : coords(site, size);
  const area = state.planning.areas.find(a => a.id === event.area?.id) ??
    (position && state.planning.areas.find(a => containsArea(a.polygon, (position[0] + 0.5) * pitch, (position[1] + 0.5) * pitch)));
  if (area) selectArea(area.id);
  if (position) {
    state.x = T.MathUtils.clamp((position[0] + 0.5) * pitch, bounds.min, bounds.max);
    state.y = T.MathUtils.clamp((position[1] + 0.5) * pitch, bounds.min, bounds.max);
    state.zoom = 4;
  } else if (area) {
    state.x = T.MathUtils.clamp(area.polygon.reduce((sum, p) => sum + p[0], 0) / area.polygon.length, bounds.min, bounds.max);
    state.y = T.MathUtils.clamp(area.polygon.reduce((sum, p) => sum + p[1], 0) / area.polygon.length, bounds.min, bounds.max);
    state.zoom = 2;
  }
  if (event.kind === "flood" && managed.terrain && !response) {
    terrainOpen = true;
    refreshManagement();
  }
  if (event.kind === "power_shortage" || event.kind === "water_shortage") {
    utilityNetwork = event.kind === "power_shortage" ? "power" : "water";
    el("utilityNetwork").value = utilityNetwork;
    selectedBranch = -1;
    if (!utilityOpen) el("utilityTool").click();
    else renderUtilities();
  }
  if (response) {
    if (event.kind === "flood" && area) chooseDirective("recovery");
    else if ((event.kind === "structural_risk" || event.kind === "earthquake" || event.kind === "landslide") && area && buildingDamageEnabled()) chooseDirective("repair");
    else if (event.kind === "housing_pressure") chooseDirective("residential");
    else if (event.kind === "transit_disruption") {
      if (!transitOpen) el("transitTool").click();
    } else if (event.kind === "supply_disruption") {
      if (!logisticsOpen) el("logisticsTool").click();
    } else if (event.kind === "life_support_shortage") {
      if (campaign) el("regionTool").click();
    } else if (event.kind === "fiscal_pressure" || event.kind === "persistent_pollution") {
      if (!financeOpen) el("financeTool").click();
      el(event.kind === "persistent_pollution" ? "policyTab" : "budgetTab").click();
    } else if (event.kind === "health_pressure" || event.kind === "service_access_concern" || event.kind === "smog" || event.kind === "urban_heat_island") {
      if (!servicesOpen) el("servicesTool").click();
    }
    else if (event.kind === "fire" || event.kind === "safety" || event.kind === "industrial_explosion") {
      if (event.phase === "recovering" && area && buildingDamageEnabled()) chooseDirective("repair");
      else if (event.phase === "active" && missingEmergencyService(managed, event.kind === "safety" ? "police" : "fire"))
        prepareQuickPlan({ family: "service", service: event.kind === "safety" ? "police" : "fire", target: 12 });
      else if (!servicesOpen) el("servicesTool").click();
    } else if ((event.kind === "waste_overload" || isWeather(event.kind)) && !utilityOpen) {
      if (event.kind === "drought") {
        utilityNetwork = "water";
        el("utilityNetwork").value = utilityNetwork;
      }
      el("utilityTool").click();
    }
  }
  draw();
}
async function runManagedCommand(command: object) {
  if (busy || proposal || !managed) return;
  busy = true;
  try {
    managed = await population.command<ManagedCity>(command);
    refreshManagement();
    draw();
  } catch (error) {
    notice(String(error));
  } finally {
    busy = false;
  }
}
const eventCenter = new EventCenter({
  inspect: focusWorldEvent,
  schedule: area => runManagedCommand({ command: "event_schedule_flood", area, delay: 3600 }),
  cancel: () => runManagedCommand({ command: "event_cancel_forecast" }),
  automatic: enabled => runManagedCommand({ command: "event_automatic_floods", enabled }),
});
population.onCriticalEvent = () => {
  emergencyPaused = !state.paused;
  state.paused = true;
  setUiIcon("playIcon", "play");
  lastManagementTick = -60;
  lastManagementPoll = 0;
  criticalRefresh = true;
  notice("Simulation paused: new critical event");
  queueProfileSave();
  void pollManagement();
};
function currentSurface() {
  const location = campaign?.locations.find(l => l.city === managed?.id);
  return { body: location ? campaign?.world_locations[location.id] ?? "terra" : "terra", site: location?.id ?? "neon-bay", seed: state.seed, finish: !planningMode && state.sandboxEra ? eras.indexOf(state.sandboxEra) : undefined };
}

function availableFunds(city = managed) {
  return city ? constructionFunds(city) : 0;
}
function refreshDirectiveBudget() {
  const budget = el("directiveBudget");
  const available = availableFunds();
  setSliderBounds(budget, 1, available);
  const limit = Math.min(directiveBudgetLimit ?? available, available);
  if (budget.valueAsNumber !== limit) setSliderValue(budget, limit);
  el("assessDirective").disabled = budget.disabled;
}
el("directiveBudget").addEventListener("input", () => {
  const budget = el("directiveBudget");
  directiveBudgetLimit = budget.value === budget.max ? undefined : budget.valueAsNumber;
});

function refreshManagement() {
  treasuryPanel.update(planningMode && managed?.founded ? managed.id : undefined);
  const profileKey = managed && `${managed.id}/${managed.founded}/${managed.revision}`;
  if (profileKey && profileKey !== profileRevisionKey) {
    profileRevisionKey = profileKey;
    queueProfileSave();
  }
  applyGameSpeed();
  eventCenter.update(managed, areaState(), population.latest?.tick ?? 0, planningMode && state.mapScale === "city", activeProfile?.profile.rules?.events.disasters !== false);
  if (!planningMode) return;
  const expansion=managed?.expansion;
  const territoryDay=managed?.strategy.history.at(-1);
  el("territoryPanel").hidden=!managed?.founded;
  el("territoryStatus").textContent=expansion
    ? `${expansion.current} × ${expansion.current} / 128 × 128 · Next ${expansion.target} × ${expansion.target}\n`+
      `${territoryDay?.residents??0}/${expansion.required_residents} residents · ${territoryDay?.occupied??0}/${expansion.required_occupied} occupied homes · ${territoryDay?.employed??0}/${expansion.required_employed} employed · ${territoryDay?.service_percent??0}/${expansion.required_service}% utility delivery · ${territoryDay?.satisfaction??0}/${expansion.required_satisfaction} satisfaction · ${expansion.stable_days}/${expansion.required_days} stable days\n`+
      `${expansion.blockers.join(" · ") || "Ready to expand"} · ${formatMoney(expansion.available)} available / ${formatMoney(expansion.fee+expansion.reserve+expansion.starter_budget)} required including reserve · ${expansion.starter_assessed?"Assessed starter works":"Initial infrastructure allowance"} ${formatMoney(expansion.starter_budget)}`
    : `${managed?.size ?? size} × ${managed?.size ?? size} / 128 × 128 · ${managed?.founded ? "Maximum territory reached" : ""}`;
  const pending=managed?.territory_progress?.pending;
  if(pending)el("territoryStatus").textContent+=`\nReserved ${formatMoney(pending.fee+pending.starter_budget)} · Commission or cancel the reservation.`;
  el("territoryExpand").disabled=!pending&&(!expansion||expansion.blockers.length>0);
  el("territoryExpand").textContent=pending?`Commission ${pending.target} × ${pending.target}`:expansion?`Reserve expansion to ${expansion.target} × ${expansion.target} · ${formatMoney(expansion.fee+expansion.starter_budget)}`:"Maximum territory reached";
  el("territoryCancel").hidden=!pending;
  el("paletteRepair").hidden = !buildingDamageEnabled();
  el("repairDirective").hidden = !buildingDamageEnabled();
  const reporting =
    portfolioOpen ||
    impactOpen ||
    logisticsOpen ||
    utilityOpen ||
    transitOpen ||
    servicesOpen ||
    financeOpen;
  const building =
    !!managed?.founded && panelView === "build" && !reporting && !catalogOpen;
  const district =
    !managed?.founded ||
    (panelView === "district" && !reporting && !proposal && !catalogOpen);
  if (!catalogOpen && !proposal && reporting) {
    if (utilityOpen) activeCategory = "utilityToolGroup";
    else if (transitOpen) activeCategory = "networkToolGroup";
    else if (servicesOpen && activeCategory !== "safetyToolGroup")
      activeCategory = "serviceToolGroup";
    else if (portfolioOpen || logisticsOpen || financeOpen || impactOpen)
      activeCategory = "manageToolGroup";
  }
  renderCategoryCatalog();
  if (catalogOpen && activeCategory === "architectureToolGroup") refreshArchitectureRequirementStatuses(managed);
  const catalogStage = managed?.id + "/" + managed?.strategy.stage;
  if (catalogOpen && activeCategory === "architectureToolGroup" && catalogStage !== lastArchitectureCatalogStage) {
    lastArchitectureCatalogStage = catalogStage;
    refreshArchitectureCatalog();
  }
  const starterOverview = building && !proposal && !quickZone && !directBuilding &&
    !freeRoadDraft && !managed?.plans.length &&
    el("directiveFamily").value === "residential" &&
    el("directiveForm").dataset.settingsPage === "plan";
  el("cityOverview").hidden = !managed?.founded || (!district && !starterOverview);
  el("overviewHome").hidden = !managed?.founded || !!proposal || (district && !catalogOpen);
  if (managed?.founded && (district || starterOverview)) renderCityNeeds(managed);
  el("districtDetails").hidden = !district;
  el("urbanExpansionPanel").hidden =
    !district || !managed?.founded || !areaState();
  renderMasterPlans();
  el("districtScopeLabel").textContent =
    quickZone || directBuilding || freeRoadDraft
      ? "Placement area"
      : building || proposal
        ? "Build in district"
        : "Selected district";
  el("districtScopeField").hidden =
    quickZone || directBuilding || freeRoadDraft ||
    (catalogOpen && activeCategory === "architectureToolGroup");
  el("freePlacementScope").hidden =
    !quickZone && !directBuilding && !freeRoadDraft;
  el("directPlacementInstructions").hidden = !directBuilding;
  el("assessDirective").hidden = directBuilding;
  el("finishDirectPlacement").hidden = !directBuilding;
  el("planDistrictInstead").hidden = !directBuilding || !!selectedArchitecture;
  el("areaMode").textContent = managed?.founded ? "DISTRICT" : "SURVEY";
  el("buildEmpty").hidden =
    !building ||
    !!areaState() ||
    !!proposal ||
    quickZone ||
    directBuilding ||
    freeRoadDraft;
  el("zoneBrushPanel").hidden = !building || !quickZone || !!proposal;
  updateLocationTitle();
  el("showTraffic").disabled =
    state.planning.undeveloped && !managed?.serviced.length;
  el("planRoads").disabled = !managed?.founded;
  if (managed?.founded) {
    refreshDirectiveBudget();
  }
  el("denseOption").disabled =
    !managed || managed.strategy.stage === "settlement";
  el("towerOption").disabled =
    !managed || ["settlement", "town"].includes(managed.strategy.stage);
  const treasury = managed?.treasury ?? 0;
  const available = availableFunds();
  el("cityTreasuryText").textContent = formatMoney(available);
  el("cityTreasuryText").title = `${available.toLocaleString()} available · ${treasury.toLocaleString()} treasury · ${(managed?.committed ?? 0).toLocaleString()} committed`;
  if (proposal) renderProposalStatus();
  el("foundingForm").hidden = !managed || managed.founded || (!activeProfile && !areaState());
  el("directiveForm").hidden =
    !building ||
    (!areaState() && !directBuilding && !freeRoadDraft) ||
    !!proposal ||
    quickZone;
  el("directiveActions").hidden = el("directiveForm").hidden;
  const starter =
    !!managed?.greenfield &&
    !managed.plans.some((plan) =>
      plan.projects.some(
        (project) =>
          project.work === "housing" && project.status !== "cancelled",
      ),
    ) &&
    el("directiveFamily").value === "residential";
  el("starterJobsField").hidden = !starter;
  el("showImpact").hidden = !district || !managed?.plans.length || !areaState();
  el("impactPanel").hidden = !impactOpen;
  el("followResident").hidden = !district || !population.count;
  el("nextDay").disabled =
    !managed?.founded ||
    !!proposal ||
    el("nextDayText").textContent?.trim() !== "Skip day";
  el("planPause").disabled = !!proposal;
  el("proposalReview").hidden =
    !proposal || portfolioOpen || logisticsOpen || utilityOpen || transitOpen;
  el("logisticsPanel").hidden = !logisticsOpen;
  el("utilityPanel").hidden = !utilityOpen;
  el("transitPanel").hidden = !transitOpen;
  el("servicesPanel").hidden = !servicesOpen;
  el("financePanel").hidden = !financeOpen;
  el("financeTool").setAttribute("aria-pressed", String(financeOpen));
  el("servicesTool").setAttribute("aria-pressed", String(servicesOpen));
  el("logisticsTool").setAttribute("aria-pressed", String(logisticsOpen));
  el("utilityTool").setAttribute("aria-pressed", String(utilityOpen));
  el("transitTool").setAttribute("aria-pressed", String(transitOpen));
  el("portfolio").hidden = !portfolioOpen;
  el("planningHint").hidden = !!managed?.founded;
  el("areaMetrics").hidden = !managed?.founded || !district;
  el("districtStatsTitle").hidden = el("areaMetrics").hidden;
  el("captureArea").hidden = el("drawArea").hidden = !district || !!proposal;
  if (managed) {
    hasManagedBuildings = false;
    const designs = commissionedArchitectureDetails(managed);
    const blastOrigins = new Set<number>();
    const blastSites = new Set<number>();
    for (const event of managed.world_events?.events ?? []) {
      if (event.kind === "industrial_explosion" && event.condition_loss > 0 && (event.phase === "active" || event.phase === "recovering")) {
        blastOrigins.add(event.sites[0]);
        for (const site of event.sites) blastSites.add(site);
      }
    }
    for (let i = 0; i < managed.sites.length; i++) {
      const site = managed.sites[i];
      if (site.kind >= 0) hasManagedBuildings = true;
      const lot = state.lots[i];
      const urbanYaw = managed.urban?.parcels[i]?.yaw;
      const identity = site.building ?? undefined;
      const explicit = designs.get(i);
      let design = explicit?.design;
      if (design === undefined && site.kind >= 0) {
        if (lot.visualBuilding === identity && identity && lot.kind === site.kind && lot.levels === site.levels)
          design = lot.design;
        else {
          design = civicArchitecture(managed, i);
          if (design === undefined && [0,1,3].includes(site.kind)) {
            const [x, z] = coords(i, size);
            const preferences = state.planning.architectureStyles ?? {};
            const district = [...state.planning.areas].reverse().find((area) =>
              preferences[area.id] && containsArea(area.polygon, (x + 0.5) * pitch, (z + 0.5) * pitch));
            const style = district && preferences[district.id];
            design = styledArchitecture(site.kind, site.levels, style, seedFor(i, state.seed), managed.strategy.stage);
          }
        }
      }
      const condition = site.kind >= 0 && site.condition < 80 ? Math.floor(site.condition / 20) * 20 : undefined;
      let destruction: number | undefined;
      if (site.kind >= 0 && blastSites.has(i)) {
        if (site.condition <= 35 || (blastOrigins.has(i) && site.condition <= 60)) destruction = 3;
        else if (site.condition <= 78) destruction = 2;
        else if (site.condition <= 90) destruction = 1;
      }
      const visualVacant = site.condition < 40 && lot.visualBuilding === identity ? lot.visualVacant : undefined;
      const finish = managed.streetscape?.parcels[i] ?? finishTier(managed.strategy.stage);
      if (
        site.kind !== lot.kind ||
        lot.design !== design ||
        lot.visualBuilding !== identity ||
        lot.campusPart !== explicit?.campusPart ||
        lot.campusAnchor !== explicit?.campusAnchor ||
        lot.visualCondition !== condition ||
        lot.visualDestruction !== destruction ||
        lot.visualVacant !== visualVacant ||
        lot.finish !== finish ||
        site.levels !== lot.levels ||
        lot.urbanYaw !== urbanYaw
      ) {
        state.lots[i] = {
          ...lot,
          kind: site.kind,
          design,
          visualBuilding: identity,
          campusPart: explicit?.campusPart,
          campusAnchor: explicit?.campusAnchor,
          visualCondition: condition,
          visualDestruction: destruction,
          visualVacant,
          finish,
          levels: site.levels,
          locked: site.locked,
          urbanYaw,
        };
        tiles.remove(i);
      } else lot.locked = site.locked;
    }
  }
  if (managed)
    state.roads = managed.road_modes.some(Boolean) ? managed.road_modes : [];
  el("architectureToolGroup").hidden =
    el("buildToolGroup").hidden =
    el("networkToolGroup").hidden =
    el("utilityToolGroup").hidden =
    el("serviceToolGroup").hidden =
    el("safetyToolGroup").hidden =
    el("manageToolGroup").hidden =
      !managed?.founded;
  el("planPortfolio").setAttribute("aria-pressed", String(portfolioOpen));
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "#buildToolGroupPalette [data-family]",
  )) {
    button.setAttribute(
      "aria-pressed",
      String(
        !el("directiveForm").hidden &&
          el("directiveFamily").value === button.dataset.family,
      ),
    );
  }
  renderFirstCityGuide();
  el("organicLink").hidden = !!managed?.terrain;
  el("terrainTool").hidden = !managed?.terrain;
  el("paletteGrade").hidden = el("paletteRecovery").hidden =
    !managed?.terrain || !managed.founded;
  el("regionTool").hidden = !managed?.founded && !activeProfile;
  el("lifeSupportOption").hidden = !campaign?.colonies[managed?.id ?? ""];
  el("researchOption").hidden = el("spaceportOption").hidden =
    !managed?.founded || managed.strategy.stage === "settlement";
  el("gradeOption").hidden =
    el("recoveryOption").hidden =
    el("corridorOption").hidden =
      !managed?.terrain;
  el("terrainPanel").hidden = !district || !managed?.terrain || !terrainOpen;
  renderBuildConfiguration();
  renderTerrain();
  updateProjectOverlay();
  renderPortfolio();
  renderImpact();
  renderLogistics();
  renderUtilities();
  renderTransit();
  renderServices();
  renderFinance();
}
function placementMode(): PlacementMode | null {
  if (
    !planningMode ||
    panelCollapsed ||
    catalogOpen ||
    proposal ||
    !managed?.founded ||
    (!areaState() && !quickZone && !directBuilding && !freeRoadDraft) ||
    (el("directiveForm").hidden && !quickZone && !directBuilding)
  )
    return null;
  if (activeDraftTool) return activeDraftTool;
  const family = el("directiveFamily").value as Family;
  if (["transport", "utility", "transit"].includes(family)) return "roads";
  if (
    [
      "residential",
      "employment",
      "industry",
      "logistics",
      "service",
      "waste",
      "grade",
      "repair",
      "recovery",
      "research",
      "spaceport",
      "life_support",
    ].includes(family)
  )
    return "zones";
  return null;
}
function currentPlacement(mode: PlacementMode) {
  const area =
    quickZone || directBuilding || freeRoadDraft
      ? freePlacementArea
      : areaState();
  if (!managed || !area) return undefined;
  const family = el("directiveFamily").value as Family;
  const target = Number(el("directiveTarget").value);
  const roadMode = Number(el("directiveRoadMode").value);
  const key = [family, family === "grade" ? target : 0, roadMode].join("/");
  if (
    placementContext?.city === managed &&
    placementContext.area === area &&
    placementContext.mode === mode &&
    placementContext.key === key
  )
    return placementContext.rules;
  const rules = placementRules(
    managed,
    area,
    size,
    projectOverlay.streets,
    family,
    target,
    roadMode,
  );
  const count =
    mode === "zones" ? size * size : projectOverlay.streets.length / 5;
  const inside = mode === "zones" ? rules.plotInside : rules.roadInside;
  const reason = mode === "zones" ? rules.plotReason : rules.roadReason;
  const tiles = [];
  for (let id = 0; id < count; id++)
    if (inside(id)) tiles.push({ id, reason: reason(id) });
  placementOverlay.set(mode, tiles, managed.terrain);
  placementContext = { city: managed, area, mode, key, rules };
  return rules;
}
function updatePlacementPreview() {
  const mode = placementMode();
  const hint = el("placementCursor");
  el("placementLegend").hidden = !mode;
  if (!mode) {
    if (placementContext) placementOverlay.clear();
    placementContext = undefined;
    hint.hidden = true;
    updateMaintenanceRange();
    return;
  }
  const rules = currentPlacement(mode);
  if (!rules || !placementPointer) {
    placementOverlay.hideHover();
    hint.hidden = true;
    updateMaintenanceRange();
    return;
  }
  cam.updateMatrixWorld();
  const ground = groundAt(...placementPointer);
  const id = ground
    ? mode === "zones"
      ? projectOverlay.pickLot(...ground)
      : projectOverlay.pickRoad(...ground)
    : -1;
  const campus = mode === "zones" && directBuilding && selectedArchitecture?.parcels
    ? architectureFootprint(id, size, selectedArchitecture)
    : undefined;
  const reason = campus
    ? !campus.length ? "Campus footprint extends outside the map" : campus.map(rules.plotReason).find(Boolean) ?? null
    : mode === "zones" ? rules.plotReason(id) : rules.roadReason(id);
  placementOverlay.show(mode, id, reason, campus);
  const maintenancePreview = !reason && mode === "zones" && directBuilding &&
    el("directiveFamily").value === "service" && el("directiveService").value === "maintenance";
  updateMaintenanceRange(maintenancePreview ? id : undefined);
  hint.hidden = false;
  hint.dataset.valid = String(!reason);
  el("placementCursorTitle").textContent =
    reason ??
    (mode === "roads" ? "Available street alignment" : campus ? campus.length + " available campus plots" : "Available plot");
  el("placementCursorDetail").textContent = reason
    ? "Cannot select here"
    : maintenancePreview
      ? `Click to build · ${managed?.maintenance_radius ?? 6}-plot range · roads required`
      : directBuilding
      ? "Click to construct · connections affect operation"
      : quickZone
        ? "Drag to zone · connections affect operation"
        : activeDraftTool
          ? "Click or drag to include in plan"
          : "Local eligibility · full plan checked on review";
  hint.style.left = Math.min(placementPointer[0] + 15, innerWidth - 245) + "px";
  hint.style.top = Math.min(placementPointer[1] + 18, innerHeight - 126) + "px";
}

function selectMaintenanceRange(site: number) {
  if (!managed || managed.services.facilities[site]?.kind !== "maintenance") {
    selectedMaintenanceRange = undefined;
    maintenanceCoverage = undefined;
    return false;
  }
  if (selectedMaintenanceRange?.site !== site || selectedMaintenanceRange.city !== managed.id) {
    selectedMaintenanceRange = { city: managed.id, site };
    maintenanceCoverage = undefined;
  }
  return true;
}

function updateMaintenanceRange(preview?: number) {
  const legend = el("maintenanceRangeLegend");
  const previewLegend = el("maintenancePreviewLegend");
  const city = managed;
  const selected = selectedMaintenanceRange;
  const radius = city?.maintenance_radius ?? 6;
  if (planningMode && city && state.mapScale === "city" && preview !== undefined) {
    const count = maintenanceRangeOverlay.show(preview, radius, city.terrain);
    legend.hidden = true;
    previewLegend.hidden = false;
    canvas.dataset.maintenanceRange = "preview";
    canvas.dataset.maintenanceRangePlots = String(count);
    delete canvas.dataset.maintenanceConnectedPlots;
    return;
  }
  previewLegend.hidden = true;
  if (!planningMode || !city || state.mapScale !== "city" || placementMode() ||
      !selected || selected.city !== city.id ||
      city.services.facilities[selected.site]?.kind !== "maintenance") {
    maintenanceRangeOverlay.clear();
    legend.hidden = true;
    delete canvas.dataset.maintenanceRange;
    delete canvas.dataset.maintenanceRangePlots;
    delete canvas.dataset.maintenanceConnectedPlots;
    return;
  }
  const key = `${city.id}/${selected.site}/${city.revision}`;
  if (maintenanceCoverage?.key !== key && maintenanceCoverageRequest === undefined && !busy) {
    maintenanceCoverageRequest = key;
    void population.command<number[]>({ command: "maintenance_coverage", site: selected.site })
      .then((plots) => {
        if (selectedMaintenanceRange === selected) maintenanceCoverage = { key, plots };
      })
      .catch(() => {
        if (selectedMaintenanceRange === selected) maintenanceCoverage = { key, plots: [] };
      })
      .finally(() => {
        maintenanceCoverageRequest = undefined;
        draw();
      });
  }
  const connected = maintenanceCoverage?.plots;
  const count = maintenanceRangeOverlay.show(selected.site, radius, city.terrain, connected);
  legend.hidden = false;
  const title = `Maintenance center · ${radius}-plot radius`;
  if (el("maintenanceRangeTitle").textContent !== title)
    el("maintenanceRangeTitle").textContent = title;
  canvas.dataset.maintenanceRange = "selected";
  canvas.dataset.maintenanceRangePlots = String(count);
  if (connected) canvas.dataset.maintenanceConnectedPlots = String(connected.length);
  else delete canvas.dataset.maintenanceConnectedPlots;
}
function updateProjectOverlay() {
  const ui = themePalette();
  const surface = currentSurface();
  const approved = managed?.plans.flatMap((plan) => plan.projects) ?? [];
  constructionOverlay.set(
    approved,
    population.latest?.tick ?? 0,
    managed?.terrain,
    managed?.sites,
    managed?.serviced,
    managed?.id,
    managed?.urban,
  );
  projectOverlay.set(
    [...approved, ...(proposal?.projects ?? [])],
    draftZone,
    layoutCandidates[selectedLayout]?.roads ?? draftRoads,
    proposal?.reserve,
    managed?.greenfield && !managed.terrain ? managed.serviced : [],
    transitOpen,
    el("directiveFamily").value === "employment"
      ? ui.zone.employment
      : el("directiveFamily").value === "industry"
        ? ui.zone.industry
        : ui.zone.residential,
    !managed?.terrain && !managed?.urban?.streets.length && !layoutCandidates.length
      ? proposal?.projects
      : undefined,
    managed?.streetscape?.roads,
    surface.body,
  );
  desertPlane.material.color.setHex(nativeFallback(surface.body));
  terrainOverlay.set(
    managed?.terrain,
    managed?.sites,
    managed?.serviced,
    [...approved, ...(proposal?.projects ?? [])],
    managed?.road_modes,
    managed?.urban,
    surface,
    managed?.streetscape?.roads,
    managed?.streetscape?.corridors,
  );
  const location = campaign?.locations.find(l => l.city === managed?.id);
  naturalLand.setLand(planningMode && managed?.greenfield ? {
    size, seed: state.seed, site: location?.id ?? "neon-bay",
    body: surface.body,
    clearance: managed.clearance, survey: compactSurvey(managed.terrain),
    heights: managed.terrain ? terrainOverlay.heights : undefined, regional: false,
  } : undefined);
  urbanOverlay.set(
    managed,
    layoutCandidates[selectedLayout],
    el("showMasterPlan").checked,
    projectOverlay.streets,
    surface.body,
  );
}
let advisorMinimized = isAdvisorMinimized();
let advisorTarget: HTMLElement | undefined;
let advisorAdvice: Advice | undefined;
let lastAdvisorUpdate = -Infinity;
let advisorAutoEnabled = false;
let advisorAutoDispatching = false;
let advisorAutoManualSpeed = false;
let emergencyPaused = false;
let advisorAutoProposal: Proposal | undefined;
let advisorAutoRetries = 0;
const advisorAutoFailures = new Map<string, number>();
const advisorAutoPlacementFailures = new Map<string, string>();
const advisorAutoDistrictFailures = new AutomaticDistrictFailures();
let advisorAutoSurveyedIntent: string | undefined;
const advisorAutoPolicyDay = new Map<string, number>();
let advisorAutoLastAction = "";
let advisorAutoNextAction = 0;
let advisorAutoAim: {
  key: string;
  target: HTMLElement;
  x: number;
  y: number;
  readyAt: number;
} | undefined;

function hideAdvisorAutoCursor() {
  advisorAutoAim = undefined;
  el("pexiAutoCursor").hidden = true;
}

function moveAdvisorAutoCursor(target: HTMLElement, x: number, y: number, phase: string) {
  const cursor = el("pexiAutoCursor");
  if (cursor.hidden) {
    const robot = el("pexiToggle").getBoundingClientRect();
    cursor.style.transform = `translate3d(${robot.x + robot.width / 2}px, ${robot.y + robot.height / 2}px, 0)`;
    cursor.hidden = false;
    cursor.getBoundingClientRect();
  }
  cursor.dataset.target = target.id;
  cursor.dataset.phase = phase;
  cursor.dataset.edge = y < 64 ? "top" : "";
  cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}

function aimAdvisorAutoCursor(key: string, target: HTMLElement, now: number) {
  if (advisorAutoAim?.target !== target || advisorAutoAim.key !== key)
    revealPanelElement(target);
  const rect = target.getBoundingClientRect();
  const x = rect.x + rect.width / 2;
  const y = rect.y + rect.height / 2;
  if (!rect.width || !rect.height || x < 0 || x > innerWidth || y < 0 || y > innerHeight) {
    hideAdvisorAutoCursor();
    return false;
  }
  if (advisorAutoAim?.target !== target || advisorAutoAim.key !== key ||
      Math.abs(advisorAutoAim.x - x) > 3 || Math.abs(advisorAutoAim.y - y) > 3) {
    advisorAutoAim = { key, target, x, y, readyAt: now + 450 };
    moveAdvisorAutoCursor(target, x, y, "moving");
    return false;
  }
  if (now < advisorAutoAim.readyAt) return false;
  moveAdvisorAutoCursor(target, x, y, "clicked");
  advisorAutoAim = undefined;
  return true;
}

function finishAdvisorAutoAction() {
  advisorAutoNextAction = performance.now() + 2000;
}

function setAdvisorAuto(enabled: boolean) {
  if (advisorAutoEnabled !== enabled) {
    advisorAutoLastAction = "";
    if (enabled) {
      advisorAutoManualSpeed = false;
      advisorAutoProposal = proposal;
      advisorAutoRetries = 0;
      advisorAutoPlacementFailures.clear();
      advisorAutoDistrictFailures.clear();
    }
  }
  advisorAutoEnabled = enabled;
  if(managed?.territory && managed.territory.auto!==enabled) void population.command<ManagedCity>({command:"territory_auto",enabled}).then(city=>{if(managed?.id===city.id)managed=city;}).catch(error=>notice(String(error)));
  if (!enabled) hideAdvisorAutoCursor();
  el("pexiAutoPlay").setAttribute("aria-pressed", String(enabled));
  el("pexiAutoPause").setAttribute("aria-pressed", String(!enabled));
  updateAdvisor(true);
}

function autoIntent(city: ManagedCity, plan: { family: Family; service?: ServiceKind; utility?: string | null }) {
  return [city.id, plan.family, plan.family === "service" ? plan.service ?? "" : "", plan.family === "utility" ? plan.utility ?? "both" : ""].join("/");
}
function autoPlanAvailable(plan: QuickPlan) {
  if (!managed) return false;
  const intent = autoIntent(managed, plan);
  if ((advisorAutoFailures.get(intent) ?? 0) > (population.latest?.tick ?? 0)) return false;
  const failedPlacement = advisorAutoPlacementFailures.get(intent);
  return failedPlacement === undefined || failedPlacement !== automaticPlacementState(managed);
}

function runAdvisorAuto(next: Advice, quickPlan: QuickPlan | undefined, policy: Policy | undefined, now: number) {
  if (!advisorAutoEnabled || !managed || (activeProfile && !profileReady) ||
      document.querySelector("#gameMenu[open]") || state.mapScale !== "city" ||
      quickZone || directBuilding || freeRoadDraft || activeDraftTool || drawing) {
    hideAdvisorAutoCursor();
    return;
  }
  if (busy || criticalRefresh || now < advisorAutoNextAction) {
    if (advisorAutoAim) hideAdvisorAutoCursor();
    return;
  }

  let action: (() => void) | undefined;
  let control: HTMLElement | undefined;
  let key = next.target ?? "";
  if (proposal) {
    if (proposal === advisorAutoProposal && (proposal.blockers.length || el("approveProposal").disabled || proposal.cost > availableFunds())) {
      key = `resolve:${proposal.revision}/${proposal.directive.target}/${advisorAutoRetries}`;
      control = advisorVisible("refreshProposal") ?? advisorVisible("useAvailableBudget") ?? advisorVisible("reviseProposal");
      action = () => resolveAutoProposal();
    } else if (!proposal.blockers.length && !el("approveProposal").disabled && proposal.cost <= availableFunds()) {
      key = "approveProposal";
      control = advisorVisible("approveProposal");
      action = () => {
        if (advisorAutoProposal !== proposal) advisorAutoRetries = 0;
        advisorAutoProposal = proposal;
        el("approveProposal").click();
      };
    }
  } else if ((automaticTerritory(managed)||managed.territory_progress?.pending) && !emergencyPaused && next.target==="territoryExpand") {
    key="expand:"+(managed.territory_progress?.pending?.target??managed.expansion!.target);
    control=advisorVisible("pexiAction"); action=()=>void expandTerritory(true);
  } else if (policy) {
    key = "policy:" + JSON.stringify(policy);
    control = advisorVisible("pexiAction");
    action = () => el("pexiAction").click();
  } else if (next.promote !== undefined) {
    key = "prioritize:" + next.promote;
    control = advisorVisible("pexiAction");
    action = () => el("pexiAction").click();
  } else if (quickPlan && managed.founded && availableFunds() > 0 && autoPlanAvailable(quickPlan)) {
    key = "plan:" + quickPlan.family + ":" + (quickPlan.service ?? quickPlan.utility ?? "");
    control = advisorVisible("pexiAction");
    action = () => el("pexiAction").click();
  } else if (next.target === "foundSettlement" || next.target === "guideStarter") {
    const button = el(next.target);
    if (areaState() && !button.disabled && (next.target !== "guideStarter" || autoPlanAvailable({ family: "residential" }))) {
      control = advisorVisible(button.id) ?? advisorVisible("pexiAction");
      action = () => control?.click();
    }
  } else if ((!advisorAutoManualSpeed || emergencyPaused) && state.paused && managed.founded && !proposal) {
    key = "resume";
    control = advisorVisible("planPause");
    action = () => setSimulationRate(emergencyPaused ? gameSpeed : 1, true);
  } else if (!advisorAutoManualSpeed && gameSpeed < 4 && !state.paused && (
    next.target === "speed4" || next.title === "Check material deliveries" ||
    next.title === "Track the delivery"
  )) {
    key = "speed4";
    control = advisorVisible("planPause");
    action = () => setSimulationRate(4, true);
  }
  if (!action || !control || key === advisorAutoLastAction) {
    if (key !== advisorAutoLastAction) advisorAutoLastAction = "";
    hideAdvisorAutoCursor();
    return;
  }
  if (!aimAdvisorAutoCursor(key, control, now)) return;
  advisorAutoLastAction = key;
  advisorAutoNextAction = Infinity;
  advisorAutoDispatching = true;
  try {
    action();
  } finally {
    advisorAutoDispatching = false;
    if (!busy) finishAdvisorAutoAction();
  }
}
function advisorVisible(id: string): HTMLElement | undefined {
  const target = document.getElementById(id === "speed4" ? "planPause" : id);
  if (
    !target ||
    (!target.getClientRects().length && !isOnPanelPage(target)) ||
    target.closest("[hidden]") ||
    target.matches(":disabled") ||
    (!isOnPanelPage(target) &&
      getComputedStyle(target).visibility !== "visible")
  )
    return;
  return target;
}
function urbanAdvisorKey(ctx: UrbanAdvisorContext): string {
  if (ctx.phase === "review")
    return JSON.stringify([
      managed?.id,
      ctx.phase,
      ctx.selected,
      ctx.candidates[ctx.selected]?.proposal.revision,
      ctx.candidates[ctx.selected]?.seed,
    ]);
  if (ctx.phase === "district")
    return JSON.stringify([
      managed?.id,
      ctx.phase,
      ctx.area.id,
      ctx.mode,
      ctx.direction,
      el("expansionExtent").value,
    ]);
  return JSON.stringify([
    managed?.id,
    ctx.phase,
    areaState()?.id,
    ctx.family,
    ctx.style,
    ctx.master,
    ctx.expansion,
    ...[
      "layoutSeed",
      "layoutBlockSize",
      "layoutRotation",
      "hybridFirst",
      "hybridSecond",
      "directiveTarget",
      "directiveBudget",
    ].map((id) => el(id).value),
  ]);
}
function urbanAdvisorContext(): UrbanAdvisorContext | undefined {
  let context: UrbanAdvisorContext | undefined;
  const page = el("directiveForm").dataset.settingsPage ?? "plan";
  const style = el("layoutStyle").value;
  const area = areaState();
  if (proposal && layoutCandidates.length)
    context = {
      phase: "review",
      candidates: layoutCandidates,
      selected: selectedLayout,
      master: layoutRequest?.settings.master,
      reserve: el("reserveFutureLand").checked,
    };
  else if (
    !el("directiveForm").hidden &&
    !el("layoutControls").hidden &&
    (page === "layout" || page === "layout-details" || !!style)
  )
    context = {
      phase: "configure",
      page,
      style,
      family: el("directiveFamily").value as Family,
      available: Array.from(
        (el("layoutStyle") as unknown as HTMLSelectElement).options,
      )
        .filter((option) => !option.disabled)
        .map((option) => option.value),
      expansion: layoutContext.expansion,
      master: layoutContext.master,
    };
  else if (expansionFocused && !el("urbanExpansionPanel").hidden && area)
    context = {
      phase: "district",
      area,
      size,
      mode: el("expansionMode").value as UrbanGrowthMode,
      direction: el("expansionDirection").value,
      showMaster: el("showMasterPlan").checked,
    };
  if (context && urbanAdviceFailure?.key === urbanAdvisorKey(context))
    context.error = urbanAdviceFailure.message;
  return context;
}
function beginUrbanAdviceRequest(): (error: unknown) => void {
  const context = urbanAdvisorContext();
  const key = context && urbanAdvisorKey(context);
  urbanAdviceFailure = undefined;
  return (error) => {
    if (key) urbanAdviceFailure = { key, message: String(error) };
  };
}
function resolveAdvisorTarget(next: Advice): HTMLElement | undefined {
  if (!next.target || busy) return;
  const target = advisorVisible(next.target);
  if (target) return target;
  if (next.target === "guideStarter") {
    const homes = advisorVisible("buildHomes");
    if (homes) return homes;
  }
  if (panelCollapsed && proposal)
    return advisorVisible(activeCategory + "Toggle");
  if (!next.category) return;
  if (panelCollapsed || activeCategory !== next.category)
    return advisorVisible(next.category + "Toggle");
  if (!catalogOpen) return advisorVisible("categoryBack");
}
function updateAdvisorMarker() {
  const marker = el("pexiMarker");
  if (!advisorTarget || advisorMinimized) {
    marker.hidden = true;
    return;
  }
  const rect = advisorTarget.getBoundingClientRect();
  const panel = advisorTarget.closest("#planningPanel, #regionalPanel");
  const clip = panel?.getBoundingClientRect();
  const top = Math.max(4, clip?.top ?? 4);
  const bottom = Math.min(innerHeight - 4, clip?.bottom ?? innerHeight - 4);
  const onScreen = rect.right > 0 && rect.left < innerWidth;
  const offscreen =
    rect.bottom <= top ? "above" : rect.top >= bottom ? "below" : "";
  marker.hidden = !onScreen || (!!offscreen && !clip);
  marker.dataset.offscreen = offscreen;
  if (!marker.hidden) {
    marker.style.left =
      Math.min(innerWidth - 13, Math.max(13, rect.right - 7)) + "px";
    marker.style.top =
      Math.min(bottom - 12, Math.max(top + 12, rect.top + 4)) + "px";
  }
}
function updateCompactPanelSpace() {
  const bar = el("planningBar").getBoundingClientRect();
  const advisor = el("pexiAdvisor");
  const tray = el("worldEventTray").getBoundingClientRect();
  advisor.style.top = `${Math.max(66, bar.bottom + 7, tray.bottom + 4)}px`;
  const advisorBounds = advisor.getBoundingClientRect();
  const top = Math.max(75, bar.bottom + 7, advisorBounds.bottom + 8);
  document.body.style.setProperty("--regional-panel-top", `${innerWidth > 780 ? bar.bottom + 12 : top}px`);
  if (innerWidth > 900) {
    document.body.style.removeProperty("--compact-panel-top");
    document.body.style.removeProperty("--compact-panel-bottom");
    return;
  }
  const dock = el("planningRail").getBoundingClientRect();
  const bottom = dock.height ? innerHeight - dock.top + 7 : 12;
  document.body.style.setProperty("--compact-panel-top", `${top}px`);
  document.body.style.setProperty("--compact-panel-bottom", `${bottom}px`);
}
const compactPanelResize = new ResizeObserver(updateCompactPanelSpace);
for (const id of ["planningBar", "planningRail", "pexiAdvisor", "worldEventTray"])
  compactPanelResize.observe(el(id));
window.addEventListener("resize", updateCompactPanelSpace);
const buildQueue = new BuildQueue(project => {
  projectAnchor = undefined;
  const pin = el("projectPin");
  pin.hidden = true;
  if (!project || !managed) return;
  const site = project.site;
  let point: number[] | undefined;
  if (site !== null && managed.sites[site]) {
    const [x, z] = coords(site, size);
    point = [(x + 0.5) * pitch, (z + 0.5) * pitch];
  } else if (project.corridor) {
    const points = project.corridor.profile.points;
    point = points[Math.floor(points.length / 2)];
  } else if (project.roads.length) {
    const offset = project.roads[0] * 5;
    const [x, z, x2, z2] = projectOverlay.streets.subarray(offset, offset + 4);
    if (x !== undefined) point = [(x + x2) / 2, (z + z2) / 2];
  } else if (project.bus_stops) {
    centerJunction(project.bus_stops[0]);
    point = [state.x, state.y];
  }
  if (!point) {
    notice("No individual map location for this project.");
    return;
  }
  follow(false);
  cityZoomMotion = undefined;
  if (innerWidth <= 900 && !proposal && !panelCollapsed) {
    panelCollapsed = true;
    renderCategoryCatalog();
  }
  state.x = T.MathUtils.clamp(point[0], bounds.min, bounds.max);
  state.y = T.MathUtils.clamp(point[1], bounds.min, bounds.max);
  state.zoom = 4;
  projectAnchor = new T.Vector3(point[0], 5, point[1]);
  pin.dataset.project = String(project.id);
  pin.dataset.site = site === null ? "" : String(site);
  pin.textContent = projectLabel(project);
  if (state.mapScale !== "city") closeRegion();
  else draw();
}, notice);

function positionProjectPin() {
  if (!projectAnchor) return;
  const pin = el("projectPin");
  const mesh = tiles.active.get(Number(pin.dataset.site));
  const pos = projectAnchor.clone();
  if (pin.dataset.site && mesh) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    pos.y = (mesh.geometry.boundingBox?.max.y ?? 5) + 6;
  }
  pos.project(cam);
  pin.hidden = Math.abs(pos.x) > 1 || Math.abs(pos.y) > 1;
  pin.style.left = (1 + pos.x) * 50 + "%";
  pin.style.top = (1 - pos.y) * 50 + "%";
}

async function applyAdvisorPolicy() {
  if (!managed || busy || proposal) return;
  busy = true;
  try {
    managed = await population.command<ManagedCity>({ command: "ui_state" });
    const policy = automaticDevelopmentPolicy(managed);
    advisorAutoPolicyDay.set(managed.id, Math.floor((population.latest?.tick ?? 0) / 3600));
    if (policy) {
      managed = await population.command<ManagedCity>({ command: "policy", revision: managed.revision, policy });
      refreshManagement();
      draw();
      notice("PEXI updated city development priorities and budget policy.");
    }
  } catch (error) {
    notice(String(error));
  } finally {
    busy = false;
    finishAdvisorAutoAction();
  }
}

function updateAdvisor(force = false) {
  const now = performance.now();
  if (!force && now - lastAdvisorUpdate < 200) return;
  lastAdvisorUpdate = now;
  const active = planningMode && !!managed;
  el("pexiAdvisor").hidden = !active;
  if (!active || !managed) {
    hideAdvisorAutoCursor();
    advisorTarget?.removeAttribute("data-pexi-target");
    advisorTarget = undefined;
    updateAdvisorMarker();
    return;
  }
  updateCompactPanelSpace();
  buildQueue.update(managed, population.latest?.tick ?? 0);
  if (state.mapScale !== "city") el("projectPin").hidden = true;
  let next = cityAdvice({
    city: managed,
    residents: population.latest?.count ?? population.count,
    paused: state.paused,
    speed: gameSpeed,
    proposal,
    hasArea: !!areaState(),
    logisticsOpen,
    portfolioOpen,
    financeOpen,
    utilityOpen,
    followingShipment: following ? trackedShipment : null,
    editing: !!(
      quickZone ||
      directBuilding ||
      freeRoadDraft ||
      activeDraftTool ||
      drawing
    ),
    placement: directBuilding
      ? "building"
      : quickZone
        ? "zone"
        : freeRoadDraft || activeDraftTool === "roads"
          ? "roads"
          : drawing
            ? "district"
            : "draft",
    directiveReady: !!advisorVisible("assessDirective"),
    draftReady: !!(draftRoads.length || draftZone.length),
    areaDraftReady: !!advisorVisible("confirmArea"),
    goalViewOpen: financeOpen && financeTab === "goals",
    launchTarget: el("launchTarget").value,
    launchCargo: el("launchCargo").value,
    launchEnabled: !el("launchMission").disabled,
    campaign,
    scale: state.mapScale,
    location: state.regionSite,
    urban: urbanAdvisorContext(),
  });
  const autoPlanning = advisorAutoEnabled && managed.founded && state.mapScale === "city" && !proposal &&
    !quickZone && !directBuilding && !freeRoadDraft && !activeDraftTool && !drawing && !advisorVisible("assessDirective");
  let quickPlan = state.mapScale === "city" && !proposal &&
    !quickZone && !directBuilding && !activeDraftTool && !drawing
    ? planForAdvice(next, managed) : undefined;
  let policy: Policy | undefined;
  if (autoPlanning && next.target !== "guideStarter") {
    const day = Math.floor((population.latest?.tick ?? 0) / 3600);
    const decision = automaticAction(managed, next, quickPlan, autoPlanAvailable,
      !emergencyPaused && day >= (advisorAutoPolicyDay.get(managed.id) ?? -3) + 3);
    next = decision.advice;
    quickPlan = decision.plan;
    policy = decision.policy;
    if(!emergencyPaused && quickPlan?.priority!==5 && (automaticTerritory(managed)||managed.territory_progress?.pending)){
      quickPlan=undefined;policy=undefined;
      next={phase:"M6 · City development",title:"Unlock the next city ring",message:`Expand to ${managed.expansion!.target} × ${managed.expansion!.target} using ${formatMoney(managed.expansion!.fee)} credits.`,target:"territoryExpand"};
    }
  }
  if (
    !advisorAdvice ||
    advisorAdvice.phase !== next.phase ||
    advisorAdvice.title !== next.title ||
    advisorAdvice.message !== next.message
  ) {
    el("pexiPhase").textContent = next.phase.split(" · ").at(-1) ?? next.phase;
    el("pexiTitle").textContent = next.title;
    el("pexiMessage").textContent = next.message;
    advisorAdvice = next;
  }
  const target = advisorMinimized ? undefined : resolveAdvisorTarget(next);
  if (target !== advisorTarget) {
    advisorTarget?.removeAttribute("data-pexi-target");
    advisorTarget = target;
    advisorTarget?.setAttribute("data-pexi-target", "");
  }
  const directTarget = next.target && (
    ["guideStarter", "foundSettlement", "planPause", "speed4", "financeTool",
      "servicesTool", "logisticsTool", "transitTool", "planPortfolio", "regionTool",
      "regionEnter", "regionReturn", "budgetTab", "goalTab", "surveyExpansion", "territoryExpand",
      "layoutSettingsTab", "layoutDetailsTab", "assessDirective"].includes(next.target) ||
    next.target.startsWith("master-review-") ||
    next.target.startsWith("layout-variant-")
  ) ? el(next.target === "speed4" ? "planPause" : next.target) : undefined;
  const showBubble = !advisorMinimized || (advisorAutoEnabled &&
    (!!quickPlan || !!policy || next.promote !== undefined || (!!directTarget && ["foundSettlement", "guideStarter"].includes(directTarget.id) &&
      !advisorVisible(directTarget.id))));
  el("pexiAction").hidden = !showBubble || (!quickPlan && !policy && !directTarget && next.promote === undefined);
  el("pexiAction").disabled = busy || (!!quickPlan && managed.treasury <= managed.committed);
  el("pexiAction").textContent = policy ? "Apply development policy →" : next.promote !== undefined ? "Move plan to highest priority →" :
    quickPlan ? "Prepare recommended plan →" :
    directTarget ? (directTarget.id === "guideStarter" ? "Review starter plan →" :
      directTarget.id === "foundSettlement" ? "Establish settlement" :
      next.target === "speed4" ? "Play at 4×" :
      directTarget.id === "planPause" ? "Resume simulation" : "Open " + (directTarget.textContent?.trim().split("\n")[0] || "details")) : "";
  el("pexiAction").onclick = () => {
    if (busy) return;
    if (policy) void applyAdvisorPolicy();
    else if (next.promote !== undefined && managed) {
      const automatic = advisorAutoDispatching;
      void runManagedCommand({ command: "prioritize", plan_id: next.promote, priority: 5, revision: managed.revision })
        .finally(() => { if (automatic) finishAdvisorAutoAction(); });
    } else if (quickPlan) prepareQuickPlan(quickPlan);
    else if(next.target==="territoryExpand")void expandTerritory(advisorAutoDispatching);
    else if (next.target === "speed4") setSimulationRate(4);
    else if (directTarget && !directTarget.disabled) directTarget.click();
  };
  el("pexiLocate").hidden = !advisorTarget || !el("pexiAction").hidden;
  if (advisorTarget) {
    const label = (
      advisorTarget.getAttribute("aria-label") ||
      advisorTarget.textContent ||
      advisorTarget.getAttribute("title") ||
      "next action"
    )
      .trim()
      .split("\n")[0];
    const action = "Locate " + label.replace(/\s+/g, " ").slice(0, 42) + " →";
    if (el("pexiLocate").textContent !== action)
      el("pexiLocate").textContent = action;
  }
  el("pexiBubble").hidden = !showBubble;
  el("pexiToggle").setAttribute("aria-expanded", String(showBubble));
  updateAdvisorMarker();
  runAdvisorAuto(next, quickPlan, policy, now);
}
function setAdvisorMinimized(minimized: boolean) {
  advisorMinimized = minimized;
  setAdvisorMinimizedPreference(minimized);
  queueProfileSave();
  updateAdvisor(true);
}
on("pexiToggle", () => setAdvisorMinimized(!advisorMinimized));
on("pexiAutoPlay", () => setAdvisorAuto(true));
on("pexiAutoPause", () => setAdvisorAuto(false));
on("pexiMinimize", () => setAdvisorMinimized(true));
on("pexiLocate", () => {
  if (advisorTarget) {
    const group = advisorTarget.closest("details");
    if (group) group.open = true;
    revealPanelElement(advisorTarget);
  }
  advisorTarget?.focus({ preventScroll: true });
  updateAdvisorMarker();
});
function renderFirstCityGuide() {
  const guide = el("firstCityGuide"),
    city = managed;
  const secondary =
    impactOpen ||
    logisticsOpen ||
    utilityOpen ||
    transitOpen ||
    servicesOpen ||
    financeOpen;
  const started =
    city?.plans.some((plan) =>
      plan.projects.some(
        (project) =>
          project.work === "housing" && project.status !== "cancelled",
      ),
    ) ?? false;
  const residents = population.latest?.count ?? population.count;
  const firstCity =
    !!city?.greenfield && (residents === 0 || city.plans.length <= 1);
  guide.hidden =
    !city ||
    secondary ||
    catalogOpen ||
    quickZone ||
    (city.founded &&
      panelView === "build" &&
      !portfolioOpen &&
      !proposal &&
      el("directiveFamily").value !== "residential") ||
    (!firstCity && city.greenfield) ||
    (!city.greenfield && !!proposal);
  if (!city || guide.hidden) return;
  const steps = el("guideSteps"),
    start = el("guideStarter"),
    advance = el("guideAdvance"),
    newCity = el("guideNewCity");
  start.hidden = true;
  advance.hidden = true;
  newCity.hidden = true;
  steps.hidden = !city.greenfield;
  let step = 0,
    title = "",
    description = "";
  if (!city.greenfield) {
    guide.hidden = portfolioOpen;
    title = "Explore a built city";
    description =
      "This demo already has buildings and residents. Select an area to expand it, or start on empty land.";
    newCity.hidden = false;
  } else if (!city.founded) {
    title = "Found your city";
    description =
      "The outlined survey area is your first district. Enter a city name and starting budget, then establish your settlement.";
  } else if (proposal && residents === 0) {
    step = 1;
    title = "Review your first development";
    description =
      "Time pauses during review. Check the cost and approve to start construction.";
  } else if (residents === 0 && !started) {
    step = 1;
    title = "Plan your first neighborhood";
    description =
      "48 homes and 32 jobs. Required roads and utilities are included. Review the starter plan or customize it below.";
    start.hidden = !areaState();
  } else if (residents === 0) {
    step = 2;
    const projects = city.plans
      .flatMap((plan) => plan.projects)
      .filter((p) => p.status !== "cancelled");
    const complete = projects.filter((p) => p.status === "complete").length;
    const blocked = projects.filter((p) => p.status === "blocked").length;
    title = "Your first district is taking shape";
    description =
      complete === projects.length
        ? "Construction is ready. Residents can move in as time passes. Check jobs and connected utilities if it stays empty."
        : `${complete} of ${projects.length} projects complete. ${blocked ? "Check the waiting projects in Plans. " : "Roads and utilities come first. "}${state.paused ? "Play to continue building." : "Construction progresses as time passes."}`;
    advance.hidden = !!proposal || !state.paused;
  } else {
    step = 3;
    title = "Your first residents have arrived";
    description = `${residents.toLocaleString()} people now live here. Use Homes, Jobs and Industry to expand the city.`;
  }
  el("guideTitle").textContent = title;
  el("guideText").textContent = description;
  el("guideStarter").title = description;
  el("firstCityGuide").title = description;
  Array.from(steps.children).forEach((child, index) => {
    child.classList.toggle("complete", index < step);
    child.classList.toggle("current", index === step);
  });
}
on("guideAdvance", () => {
  if (state.paused) el("planPause").click();
});
on("guideStarter", () => {
  if (!managed?.founded || !areaState() || busy) return;
  chooseDirective("residential");
  setSliderValue(el("directiveTarget"), "48");
  setSliderValue(el("starterJobs"), "32");
  setOptionValue(el("directiveDensity"), "2");
  setOptionValue(el("directivePriority"), "3");
  el("privateGrowth").checked = false;
  el("reserveService").checked = false;
  setOptionValue(el("directiveRoadMode"), "0");
  el("assessDirective").click();
});
let campaign: Campaign | undefined;
function updateLocationTitle() {
  const city = managed?.founded ? managed : undefined;
  const location =
    city && campaign?.locations.find((item) => item.city === city.id);
  const colony = city && campaign?.colonies[city.id];
  const stationOpen = document.querySelector<HTMLDialogElement>("#stationDeck")?.open;
  const world = stationOpen ? "EARTH ORBIT" : worldName(
    colony?.world ?? (location && campaign?.world_locations[location.id]),
  ).toUpperCase();
  const region = stationOpen ? "ORBITAL STATION" : (
    location?.name ||
    city?.name ||
    (managed?.terrain ? "Neon Bay Survey" : "Undeveloped region")
  ).toUpperCase();
  if (el("worldTitle").textContent !== world) el("worldTitle").textContent = world;
  if (el("cityTitle").textContent !== region) el("cityTitle").textContent = region;
  const title = `${world} - ${region}`;
  el("cityTreasury").title = stationOpen ? `Open funding settlement treasury · ${city?.name ?? "City"}` : "Open city treasury";
  if (el("locationMenu").title !== `${title} · Main menu`) {
    el("locationMenu").title = `${title} · Main menu`;
    el("locationMenu").setAttribute("aria-label", `${title} · Open main menu`);
  }
}
let campaignQuery = false,
  lastCampaignPoll = 0;
let inspectingTerrain = false;
const enterStation = stationDeck(
  <R,>(message: object) => population.command<R>(message),
  () => state.paused,
  () => {
    queueProfileSave();
    void population.command<ManagedCity>({ command: "ui_state" }).then(city => {
      if (city.id === managed?.id) { managed = city; refreshManagement(); }
    }).catch(error => notice(String(error)));
  },
  () => {
    updateLocationTitle();
    if(!document.querySelector<HTMLDialogElement>("#stationDeck")?.open && campaign) {
      void population.command<Campaign>({command:"campaign_state"}).then(next=>{campaign=next;renderRegion();}).catch(error=>notice(String(error)));
    }
  },
  focus => regionalMap.returnStation(focus),
);
el("regionalCanvas").addEventListener("stationdeck", event => enterStation((event as CustomEvent<StationFocus | undefined>).detail));
let foundingActive=false;
let foundingPoint: {body:BodyId;position:[number,number]}|undefined;
let foundingPreview:{blockers:string[];buildable?:number;starter_cost?:number}|undefined;
const regionalMap = new UniversalMap(
  document.getElementById("regionalCanvas") as HTMLCanvasElement,
  el("universalLabels"),
  <R,>(command: object) => population.command<R>(command),
  {
    art: {
      streets: projectOverlay.streets,
      lots: id => id === managed?.id ? state.lots : state.campaignViews[id]?.lots,
      plot: (id, lot) => id === managed?.id ? tiles.active.get(lot) : undefined,
      infrastructure: id => {
        if (id !== managed?.id) return;
        const group = transport.preview();
        group.add(streetArt.preview());
        return group;
      },
    },
    level: (scale, view) => {
      state.mapScale = scale;
      state.universeView = view;
      renderRegion();
    },
    select: (target) => {
      if (!campaign) return;
      if(target.surface&&target.body){foundingPoint={body:target.body,position:target.surface};foundingPreview=undefined;void assessFoundingPoint();renderRegion();return;}
      inspectingTerrain = !!target.terrain;
      if (target.terrain || target.system || target.sector !== undefined) renderRegion();
      if (target.location) regionSelect(target.location);
      if (target.body) {
        const body = target.body;
        if (body !== "terra" && !observationBody(body)) setOptionValue(el("launchTarget"), body);
        const site = campaign.locations.find((location) => (campaign!.world_locations[location.id] ?? "terra") === body);
        if (site) regionSelect(site.id);
        else renderRegion();
      }
    },
    cityUnit: surveyed=>levels[0]*(surveyed?.62:1)*Math.SQRT2*(canvas.width<660?.5:canvas.width>1680?1.5:1)*innerWidth/canvas.width,
    enterCity: (wheel,landing) => {
      const location = campaign?.locations.find((l) => l.id === state.regionSite);
      if (regionalMap.view.object || inspectingTerrain || !location?.city || busy || (campaign?.world_locations[location.id] ?? "terra") !== regionalMap.view.body) return false;
      enterSettlement(!!wheel,landing);
      return true;
    },
  },
);
let openingRegion = false;
function rememberCityView() {
  if (!managed || !planningMode || !campaign) return;
  state.campaignViews[managed.id] = {
    planning: structuredClone(state.planning),
    lots: structuredClone(state.lots),
    seed: state.seed,
    x: state.x,
    y: state.y,
    zoom: state.zoom,
    time: state.time,
  };
}
function syncRegion() {
  updateLocationTitle();
  const open = planningMode && state.mapScale !== "city";
  document.body.classList.toggle("regional", open);
  el("regionalPanel").hidden = !open;
  el("universalNavigation").hidden = !open;
  if (open && !regionalMap.visible) {
    const body: BodyId = campaign?.world_locations[state.regionSite] ?? "terra";
    setSurroundings();
    regionalMap.show(state.mapScale, state.universeView ?? bodyView(body, state.mapScale));
  } else if (!open) regionalMap.hide();
  setUiIcon("regionIcon", open ? "city" : "region");
  el("regionToolText").textContent = open ? "City" : "Region";
  el("regionTool").setAttribute(
    "aria-label",
    open ? "Return to city" : "Open region map",
  );
  if (open && campaign) renderRegion();
}
async function openRegion(scale: MapScale = "region", restoring = false, fromCity = false) {
  if (!managed || openingRegion || regionalMap.visible) return;
  openingRegion = true;
  inspectingTerrain = false;
  try {
    campaign = await population.command<Campaign>({
      command: "campaign_migrate_territories",
    });
    managed=await population.command<ManagedCity>({command:"ui_state"});
    if (!restoring) {
      const site = campaign.locations.find((location) => location.city === campaign!.active);
      if (site) state.regionSite = site.id;
      state.universeView = bodyView(campaign.world_locations[state.regionSite] ?? "terra", scale);
      if (fromCity && site) {
        state.universeView.zoom = 0.25;
        if (state.universeView.body === "terra") state.universeView.focus = geographicAnchor(site.position);
      }
    } else if (!state.universeView) {
      state.universeView = bodyView(campaign.world_locations[state.regionSite] ?? "terra", scale);
    }
    const center=arrival??{x:state.x,y:state.y,u:.5+(planningMode && innerWidth>760 && !el("planningPanel").hidden?(el("planningPanel").offsetWidth+14)/(2*canvas.width):0),v:.5};
    arrival=undefined;
    state.mapScale = scale;
    syncRegion();
    const source=campaign.locations.find(l=>l.city===campaign!.active);
    if(fromCity && source)regionalMap.resumeCity(source,size,center);
    if (restoring && state.universeView?.cityReturn?.site === state.regionSite)
      regionalMap.restoreReturn(state.universeView);
    draw();
  } catch (error) {
    notice(String(error));
  } finally {
    openingRegion = false;
  }
}
function closeRegion() {
  if (regionalMap.visible) state.universeView = regionalMap.view;
  state.mapScale = "city";
  cityZoomMotion = undefined;
  syncRegion();
  draw();
}
function regionSelect(id: string) {
  inspectingTerrain = false;
  resetPanelPages(el("regionalPanel"));
  state.regionSite = id;
  const location = campaign?.locations.find((l) => l.id === id);
  if (location) {
    el("regionName").value = location.name;
    regionalMap.selectLocation(location, campaign?.world_locations[id] ?? "terra");
  }
  renderRegion();
}
let galaxyLayer: GalaxyLayer = "Atlas";
const updateFleetPanel = fleetControls(
  id => regionalMap.selectSector(id),
  command => void regionalCommand(command),
);
const galaxyButtons = layers.map(layer => {
  const button = document.createElement("button");
  button.textContent = layer;
  button.onclick = () => {
    galaxyLayer = layer;
    regionalMap.setGalaxyLayer(layer);
    renderRegion();
  };
  el("galaxyModes").append(button);
  return button;
});
function renderRegion() {
  if (!campaign || state.mapScale === "city") return;
  el("campaignOverview").textContent =
    `${campaign.cities.length} settlement${campaign.cities.length === 1 ? "" : "s"} · ${campaign.cities.reduce((sum, city) => sum + city.residents, 0).toLocaleString()} residents`;
  regionalMap.update(campaign, inspectingTerrain ? "" : state.regionSite, managed, state.time);
  const scale = state.mapScale;
  const panel = el("regionalPanel");
  el("galaxyLayers").hidden = scale !== "galaxy" && scale !== "sectors";
  if (!el("galaxyLayers").hidden) {
    const { sector } = regionalMap.atlasSelection;
    updateFleetPanel(galaxyLayer, sector, campaign);
    galaxyButtons.forEach((button, i) =>
      button.setAttribute("aria-pressed", String(layers[i] === galaxyLayer)));
    el("galaxyReadout").textContent = sector
      ? (galaxyLayer === "Atlas" ? signatureName(sector.id) + " · " : "") +
        sectorReport(galaxyLayer, sector, campaign).text
      : "Loading sector data…";
  }
  if (panel.dataset.level !== scale) {
    if (innerWidth <= 780 && (scale === "galaxy" || scale === "region"))
      setMapCollapsed(scale === "galaxy");
    panel.dataset.level = scale;
    resetPanelPages(panel);
  }
  el("universalLevel").textContent = mapLevelNames[scale] + " overview";
  const surfaceBody=regionalMap.view.body;
  const canSelectSite=["region","planet"].includes(scale)&&!regionalMap.view.object&&["terra","moon","mars","tide_garden","stone_ring"].includes(surfaceBody);
  el("freeFounding").hidden=!canSelectSite;
  el("freeFoundingFields").hidden=!foundingActive;
  el("chooseCitySite").hidden=foundingActive;
  el("localActions").hidden=foundingActive||!campaign.locations.length;
  if(foundingActive||!campaign.locations.length){
    el("regionTitle").textContent="Choose a settlement location";
    el("regionStatus").textContent="12 × 12 starting grid · 128 × 128 reserved territory";
    el("regionEnter").hidden=true;el("mapDrill").hidden=true;
    el("foundingSiteStatus").textContent=foundingPoint?(foundingPreview?.blockers.join(" · ")||(foundingPreview?`128 × 128 reserve · centered 12 × 12 starter · ${foundingPreview.buildable??0} developable plots · ${formatMoney(foundingPreview.starter_cost??0)} starter plan`:"Surveying surface…")) : "Click an unclaimed point on the surface.";
    el("confirmCitySite").disabled=!foundingPoint||!foundingPreview||foundingPreview.blockers.length>0||busy;
    return;
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>("#universalNavigation [data-map-level]"))
    button.setAttribute("aria-pressed", String(button.dataset.mapLevel === state.mapScale));
  const picker = el("regionLocation") as unknown as HTMLSelectElement;
  if (
    picker.options.length !== campaign.locations.length ||
    Array.from(picker.options).some(
      (option, i) => option.text !== campaign!.locations[i].name,
    )
  ) {
    picker.replaceChildren(
      ...campaign.locations.map((location) => {
        const option = new Option(location.name, location.id);
        option.dataset.summary = location.specialization;
        return option;
      }),
    );
  }
  const location =
    campaign.locations.find((l) => l.id === state.regionSite) ??
    campaign.locations[0];
  for (const [i, place] of campaign.locations.entries()) {
    const settlement = campaign.cities.find(c => c.id === place.city);
    const summary = settlement ? `${development(settlement)} · ${settlement.built} built` : `Open · ${place.specialization}`;
    if (picker.options[i].dataset.summary !== summary) picker.options[i].dataset.summary = summary;
  }
  el("regionTitle").textContent = location.name;
  const city = campaign.cities.find((c) => c.id === location.city);
  const active = campaign.cities.find((c) => c.id === campaign!.active)!;
  const world = campaign.world_locations[location.id];
  const body = regionalMap.view.body;
  const focusObject=objectById(regionalMap.view.object);
  const localWorlds = regionalMap.atlasSelection.system?.bodies.filter(isGenerated) ?? [];
  const localKey = localWorlds.join("|");
  if (localKey !== localGroup.dataset.worlds) {
    localGroup.dataset.worlds = localKey;
    localGroup.remove();
    localGroup.replaceChildren(...localWorlds.map(id =>
      new Option(bodyInfo(id).name + " / " + materialFor(id).environment, id)));
    if (localWorlds.length) planetPicker.prepend(localGroup);
  }
  planetPicker.value = regionalMap.uncharted || focusObject ? "" : body;
  celestialPicker.value=focusObject?.id??"";
  el("regionalPanel").classList.toggle("celestial-focus",!!focusObject);
  el("celestialPreview").textContent=regionalMap.previewing?"Stop preview":"Preview motion";
  el("celestialPreview").setAttribute("aria-pressed",String(regionalMap.previewing));
  const related=objectById(focusObject?.parent)??(focusObject && celestial.find(o=>o.parent===focusObject.id));
  el("celestialRelated").hidden=!related;
  if(related)el("celestialRelated").textContent="View "+related.name;
  const observation = !!focusObject || (observationBody(body) && !regionalMap.uncharted);
  const station = !focusObject && body === "earth_orbit";
  el("spaceProgram").hidden = observation;
  picker.closest("label")!.hidden = observation || station;
  el("campaignOverview").hidden = observation || station;
  const noPlanet = regionalMap.uncharted;
  el("planetScale").disabled = noPlanet;
  el("regionScale").disabled = noPlanet || !!focusObject || station || minimumZoom(body) === 2;
  const remote = (world ?? "terra") !== body;
  const uncharted = regionalMap.uncharted;
  const terrain = !!focusObject || inspectingTerrain || remote || uncharted;
  setOptionValue(picker, terrain ? "" : location.id);
  el("regionContext").textContent=terrain ? "TERRAIN" : city?.id===active.id ? "ACTIVE CITY" : city ? "INSPECTING SETTLEMENT" : "SETTLEMENT SITE";
  if(focusObject){
    el("regionContext").textContent=focusObject.system.toUpperCase()+" / "+focusObject.family.toUpperCase();
    el("regionTitle").textContent=focusObject.name;
  } else if (uncharted) {
    el("regionContext").textContent = "UNCHARTED SYSTEM";
    el("regionTitle").textContent = regionalMap.view.system.toUpperCase();
  } else if (terrain) {
    el("regionTitle").textContent = bodyInfo(body).name;

  }
  el("regionStatus").textContent = focusObject
    ? focusObject.kind+" / "+(regionalMap.previewing?"Motion preview":focusObject.duration?(campaign.tick<focusObject.start?"Precursor":campaign.tick<focusObject.start+focusObject.duration?"Expanding":"Remnant"):"Observation only")+" / Drag to orbit"
    : uncharted
    ? "No surveyed destinations. Zoom out to Current Sector or use Back to return."
    : observationBody(body)
    ? materialFor(body).environment + (minimumZoom(body) === 2 ? " / Cloud deck only" : " / Observation only")
    : terrain
    ? "No settlement at this location. Select a marked site or survey a destination."
    : city
      ? `${development(city)} · ${city.built} buildings · ${city.building} in progress · ${city.queued} queued · ${city.blocked} blocked`
      : `Undeveloped site · ${location.specialization} · No buildings`;
  const local = scale === "region" || scale === "planet";
  const drill = el("mapDrill");
  drill.hidden = true;
  el("localActions").hidden = !local || observation;
  el("regionEnter").hidden = !local || terrain || !city;
  el("settlementStats").hidden = terrain || scale !== "region";
  el("celestialTools").hidden = !focusObject || !local;
  if (!local) {
    const { sector, system } = regionalMap.atlasSelection;
    const view = regionalMap.view;
    const sectorName = sector?.name ?? `Sector ${view.sector}`;
    const systemName = system?.name ?? view.system.toUpperCase();
    const outer = scale === "galaxy" || scale === "sectors";
    el("regionContext").textContent = outer ? "SELECTED SECTOR" :
      scale === "sector" ? "SELECTED SYSTEM" : "STAR SYSTEM";
    el("regionTitle").textContent = outer ? sectorName : systemName;
    el("regionStatus").textContent = outer
      ? sector ? galaxyLayer === "Exploration"
        ? campaign.frontier.sectors.filter(s => s.state !== "unknown").length + " / 64 sectors charted"
        : galaxyLayer === "Military"
          ? campaign.frontier.fleets.filter(f => !f.arrival).length + " / 2 fleets ready"
          : sector.known + " catalogued systems"
        : "Loading sector data…"
      : scale === "sector" ? localWorlds.length ? sectorName + " / " + localWorlds.length + " planets" : sectorName
      : uncharted ? "No surveyed destinations" :
        focusObject?.name ?? (body === "earth_orbit" ? "Earth orbit" : bodyInfo(body).name);
    drill.dataset.level = outer ? "sector" : scale === "sector" ? "system" : noPlanet ? "sector" : "planet";
    drill.textContent = outer ? "Explore sector" : scale === "sector" ? "View system" :
      noPlanet ? "View sector" : "Inspect " + (focusObject?.name ?? bodyInfo(body).name);
    drill.hidden = false;
    return;
  }
  if (scale === "planet" && station && !uncharted) {
    drill.dataset.level = "station";
    drill.textContent = "Enter deck";
    drill.hidden = false;
    el("universalLevel").textContent = "Station overview";
    el("regionContext").textContent = "ORBITAL STATION";
    el("regionTitle").textContent = "Earth orbit";
    const structure = campaign.station_exterior;
    const decks = `${structure.levels.length} ${structure.levels.length === 1 ? "deck" : "decks"}`;
    const pending = structure.levels.flatMap(level => level.hulls).filter(hull => !hull.ready).length;
    const status = structure.preview ? "Launch preview" : pending ? `${pending} assembling` : `${structure.levels.filter(level => !level.safe).length} isolated`;
    el("regionStatus").textContent = `${structure.moduleCount} modules · ${decks} · ${status}`;
  } else if (scale === "planet" && !observation && !uncharted) {
    el("regionContext").textContent = "PLANET";
    el("regionTitle").textContent = bodyInfo(body).name;
    el("regionStatus").textContent = terrain ? "Select a marked settlement site" :
      location.name + " · " + (city ? development(city) : location.specialization);
    if (!el("regionScale").disabled && el("regionEnter").hidden) {
      drill.dataset.level = "region";
      drill.textContent = "View region";
      drill.hidden = false;
    }
  }
  const colony = city ? campaign.colonies[city.id] : undefined;
  const sameWorld =
    (campaign.colonies[active.id]?.world ?? null) === (colony?.world ?? null);
  const licensed =
    !world ||
    !["tide_garden", "stone_ring"].includes(world) ||
    campaign.licenses.includes(world);
  const kits = world ? (campaign.orbital_support[world] ?? 0) : 0,
    stock = world ? (campaign.orbital_stock[world] ?? 0) : 0;
  const stats: MetricCard[] = city
    ? [
        ["Residents", city.residents, "staff"],
        ["Treasury", city.treasury, "treasury"],
        ["Housing", city.housing, "home"],
        ["Job slots", city.jobs, "jobs"],
        ["Material", city.materials, "logistics"],
        ["Projects", `${city.complete}/${city.projects}`, "construction"],
      ]
    : [
        ["Region capital", campaign.capital, "treasury"],
        ["Founding cash", active.treasury - active.committed, "finance"],
        ["Site", location.specialization, "map"],
      ];
  if (colony)
    stats.push(
      ["Species", colony.species, "staff"],
      ["Life-support stock", colony.supply, "logistics"],
      [
        "Life support",
        colony.operating ? "Operational" : "Supply outage",
        colony.operating ? "health" : "safety",
      ],
      ["Recycled", colony.recycled, "recycle"],
    );
  else if (world)
    stats.push(
      ["Delivered material", stock, "logistics"],
      ["Life-support kits", kits, "health"],
    );
  el("regionSpeciesField").hidden = !world || !!city;
  el("landingReadiness").hidden = !world || !!city;
  el("landingReadiness").textContent = world
    ? `Landing reserves: ${stock}/100 material · ${kits}/40 life-support kits${licensed ? "" : " · Native polity license required"}`
    : "";
  el("regionLicense").hidden = !world || licensed || !!city;
  setSliderBounds(
    el("regionBudget"),
    150000,
    Math.min(500000, active.treasury - active.committed),
  );
  el("regionFound").disabled =
    el("regionBudget").disabled ||
    (!!world && (!licensed || stock < 100 || kits < 40));
  (el("regionSpecies") as unknown as HTMLSelectElement).options[1].disabled =
    !campaign.licenses.includes("tide_garden");
  (el("regionSpecies") as unknown as HTMLSelectElement).options[2].disabled =
    !campaign.licenses.includes("stone_ring");
  renderMetricCards("regionSummary", stats);
  el("regionFounding").hidden = terrain || !!city;
  el("regionCity").hidden = terrain || !city;
  if (!city && !el("regionName").value) el("regionName").value = location.name;
  const route =
    city &&
    campaign.routes.find(
      (r) =>
        (r.from === active.id && r.to === city.id) ||
        (r.to === active.id && r.from === city.id),
    );
  el("regionConnect").hidden =
    terrain || !city || city.id === active.id || !!route || !sameWorld;
  el("regionTrade").hidden = terrain || !route?.complete;
  const buyer = el("regionDirection").value === "export" ? city : active;
  const price =
    el("regionCargo").value === "material"
      ? 45
      : el("regionCargo").value === "goods"
        ? 30
        : 12;
  const occupied = campaign.deliveries
    .filter((delivery) => !delivery.delivered && delivery.route === route?.id)
    .reduce((total, delivery) => total + delivery.quantity, 0);
  setSliderBounds(
    el("regionQuantity"),
    1,
    route?.complete && buyer
      ? Math.min(route.capacity - occupied, (buyer.treasury - buyer.committed) / price)
      : 0,
  );
  el("regionShip").disabled = el("regionQuantity").disabled;
  el("regionRouteStatus").textContent = route
    ? route.complete
      ? `Regional corridor · ${route.capacity} units capacity`
      : route.finish <= campaign.tick
        ? "Corridor awaiting commissioned local access"
        : `Corridor construction · ${Math.max(1, Math.ceil((route.finish - campaign.tick) / 3600))} day(s) remaining`
    : city?.id === active.id
      ? "Current settlement"
      : sameWorld
        ? "No commissioned regional connection"
        : "Interplanetary supply uses orbital missions";
  const program = campaign.programs[active.id];
  const research = Math.floor((program?.research_ticks ?? 0) / 1800);
  renderMetricCards("spaceStats", [
    ["Research points", `${research}/${research < 8 ? 8 : 24}`, "research"],
    ["Lab staff", program?.lab_staff ?? 0, "education"],
    ["Pad staff", program?.pad_staff ?? 0, "launch"],
    ["Surveyed", campaign.surveyed.length, "scan"],
  ]);
  el("planLifeSupport").hidden = !campaign.colonies[active.id];
  el("planResearch").disabled = el("planSpaceport").disabled =
    !managed || managed.strategy.stage === "settlement";
  const payload = el("launchCargo").value;
  const stockLimit =
    payload === "life_support" ? active.goods : payload === "raw" ? active.raw : 100;
  setSliderBounds(
    el("launchPayload"),
    1,
    Math.min(100, stockLimit, (active.treasury - active.committed) / 100 - 100),
  );
  el("launchMission").disabled =
    el("launchPayload").disabled ||
    research < 8 ||
    (program?.pad_staff ?? 0) < 2 ||
    active.production === 0;
  el("missionList").replaceChildren(
    ...campaign.missions
      .slice(-6)
      .reverse()
      .map((m) => {
        const row = document.createElement("article");
        row.textContent = `${m.target.replace("_", " ")} · ${m.payload} ${campaign!.payloads[m.id] ?? "material"} · ${m.status}${m.arrival && !m.status.includes("delivered") ? ` · ${Math.max(1, Math.ceil((m.arrival - campaign!.tick) / 3600))} day(s)` : ""}`;
        return row;
      }),
  );
  el("regionDeliveries").hidden = terrain || !city || !campaign.deliveries.length;
  el("regionShipmentsTitle").hidden = el("regionDeliveries").hidden;
  el("regionDeliveries").replaceChildren(
    ...campaign.deliveries
      .slice(-12)
      .reverse()
      .map((delivery) => {
        const row = document.createElement("article"),
          from = campaign!.cities.find((c) => c.id === delivery.from)?.name,
          to = campaign!.cities.find((c) => c.id === delivery.to)?.name;
        row.textContent = `${from} → ${to} · ${delivery.quantity} ${delivery.cargo} · ${delivery.delivered ? "Delivered" : Math.max(1, Math.ceil((delivery.arrival - campaign!.tick) / 3600)) + " day(s) in transit"}`;
        return row;
      }),
  );
}
async function pollCampaign() {
  if (
    !campaign ||
    campaignQuery ||
    busy ||
    performance.now() - lastCampaignPoll < 500
  )
    return;
  campaignQuery = true;
  lastCampaignPoll = performance.now();
  try {
    campaign = await population.command<Campaign>({
      command: "campaign_state",
    });
    renderRegion();
  } catch (error) {
    notice(String(error));
  } finally {
    campaignQuery = false;
  }
}
async function regionalCommand(command: object) {
  if (busy) return;
  busy = true;
  try {
    campaign = await population.command<Campaign>(command);
    managed = await population.command<ManagedCity>({ command: "ui_state" });
    refreshManagement();
    renderRegion();
    draw();
  } catch (error) {
    notice(String(error));
  } finally {
    busy = false;
  }
}
on("regionTool", () => {
  if (state.mapScale === "city") void openRegion();
  else closeRegion();
});
function beginFreeFounding(){
  foundingActive=true;foundingPoint=undefined;foundingPreview=undefined;
  el("freeCityName").value=managed?.founded?"New settlement":el("settlementName").value||activeProfile?.profile.cityName||"New city";
  el("freeCityBudget").value=String(managed?.founded?Math.min(250000,Math.max(150000,constructionFunds(managed))):Number(el("startingBudget").value)||activeProfile?.profile.budget||2_000_000_000);
  regionalMap.beginFounding();renderRegion();
}
async function assessFoundingPoint(){
  const point=foundingPoint;if(!point)return;
  try{const preview=await population.command<NonNullable<typeof foundingPreview>>({command:"campaign_founding_preview",...point,budget:Number(el("freeCityBudget").value)});if(foundingPoint===point){foundingPreview=preview;renderRegion();}}
  catch(error){if(foundingPoint===point){foundingPreview={blockers:[String(error)]};renderRegion();}}
}
on("chooseCitySite",beginFreeFounding);
on("cancelCitySite",()=>{foundingActive=false;foundingPoint=undefined;foundingPreview=undefined;regionalMap.cancelFounding();renderRegion();});
el("freeCityBudget").onchange=()=>void assessFoundingPoint();
on("confirmCitySite",()=>{
  if(busy||!foundingPoint||!foundingPreview||foundingPreview.blockers.length)return;
  const point=foundingPoint; const wasFounded=!!managed?.founded;busy=true;
  void population.command<Campaign>({command:"campaign_found_at",...point,name:el("freeCityName").value,budget:Number(el("freeCityBudget").value),species:"human"})
    .then(async result=>{
      campaign=result;managed=await population.command<ManagedCity>({command:"ui_state"});
      const location=result.locations.at(-1);if(location)state.regionSite=location.id;
      foundingActive=false;foundingPoint=undefined;foundingPreview=undefined;regionalMap.cancelFounding();
      if(!wasFounded){state.planning={...state.planning,cityId:managed.id,areas:managed.areas,selected:managed.areas[0]?.id??null,undeveloped:true};panelView="build";closeRegion();updateAreas();refreshManagement();draw();}
      else {renderRegion();busy=false;enterSettlement(false);}
    }).catch(error=>notice(String(error))).finally(()=>{busy=false;});
});
const celestialPicker = document.querySelector<HTMLSelectElement>("#celestialPicker")!;
for(const family of new Set(celestial.map(o=>o.family))){
  const group=document.createElement("optgroup");
  group.label=family;
  for(const o of celestial.filter(o=>o.family===family)){
    group.append(new Option(o.name+" - "+o.kind+" ("+o.system.toUpperCase()+")",o.id));
  }
  celestialPicker.append(group);
}
celestialPicker.addEventListener("change",()=>regionalMap.inspectObject(celestialPicker.value));
on("celestialPreview",()=>{
  if(!regionalMap.previewing)regionalMap.navigate("planet",false);
  regionalMap.togglePreview();
  renderRegion();
});
on("celestialRelated",()=>{
  const item=objectById(regionalMap.view.object);
  if(item)regionalMap.inspectObject(item.parent??celestial.find(o=>o.parent===item.id)?.id??"");
});
const localGroup = document.createElement("optgroup");
localGroup.label = "Current system";
const planetPicker = document.querySelector<HTMLSelectElement>("#browsePlanet")!;
for (const system of knownSystems) {
  const group = document.createElement("optgroup");
  group.label = system[0].toUpperCase() + system.slice(1);
  for (const [id, body] of Object.entries(bodies)) {
    if (body.system === system) group.append(new Option(body.name, id));
  }
  planetPicker.append(group);
}
planetPicker.addEventListener("change", () => {
  if (Object.hasOwn(bodies, planetPicker.value) || regionalMap.atlasSelection.system?.bodies.includes(planetPicker.value as BodyId)) regionalMap.inspectBody(planetPicker.value as BodyId);
});
function setMapCollapsed(collapsed: boolean) {
  el("mapContent").hidden = collapsed;
  el("mapCollapse").setAttribute("aria-expanded", String(!collapsed));
  el("mapCollapse").textContent = collapsed ? "+" : "−";
}
on("mapCollapse", () => setMapCollapsed(!el("mapContent").hidden));
on("mapDrill", () => {
  const level = el("mapDrill").dataset.level;
  if (level === "station") return enterStation(regionalMap.stationSelection());
  if (isMapScale(level)) regionalMap.navigate(level);
});
on("regionReturn", closeRegion);
on("universalBack", () => regionalMap.back());
for (const button of document.querySelectorAll<HTMLButtonElement>("#universalNavigation [data-map-level]"))
  button.addEventListener("click", () => {
    const level = button.dataset.mapLevel;
    if (level === "city" && el("regionEnter").hidden) closeRegion();
    else if (isMapScale(level)) regionalMap.navigate(level);
  });
el("regionLocation").onchange = () => regionSelect(el("regionLocation").value);
for (const id of ["regionDirection", "regionCargo", "launchCargo"])
  el(id).addEventListener("change", renderRegion);
on("regionFound", () => {
  if (el("regionBudget").disabled) return;
  void regionalCommand({
    command: "campaign_found",
    location: state.regionSite,
    name: el("regionName").value,
    budget: Number(el("regionBudget").value),
    species: campaign?.world_locations[state.regionSite]
      ? el("regionSpecies").value
      : "human",
  });
});
on("regionConnect", () => {
  const city = campaign?.locations.find((l) => l.id === state.regionSite)?.city;
  if (city) void regionalCommand({ command: "campaign_connect", city });
});
on("regionShip", () => {
  if (el("regionQuantity").disabled) return;
  const selected = campaign?.locations.find(
      (l) => l.id === state.regionSite,
    )?.city,
    active = campaign?.active;
  if (!selected || !active) return;
  const exporting = el("regionDirection").value === "export";
  void regionalCommand({
    command: "campaign_trade",
    from: exporting ? active : selected,
    to: exporting ? selected : active,
    cargo: el("regionCargo").value,
    quantity: Number(el("regionQuantity").value),
  });
});
on("regionLicense", () => {
  const world = campaign?.world_locations[state.regionSite];
  if (world) void regionalCommand({ command: "campaign_license", world });
});
on("planLifeSupport", () => {
  closeRegion();
  startBuildingPlacement("life_support");
});
on("planResearch", () => {
  closeRegion();
  startBuildingPlacement("research");
});
on("planSpaceport", () => {
  closeRegion();
  startBuildingPlacement("spaceport");
});
on("launchMission", () => {
  if (el("launchPayload").disabled) return;
  void regionalCommand({
    command: "campaign_launch",
    target: el("launchTarget").value,
    payload: Number(el("launchPayload").value),
    cargo: el("launchCargo").value,
  });
});
on("regionDetails",()=>{
  const expanded=el("regionalPanel").classList.toggle("details-open");
  el("regionDetails").setAttribute("aria-expanded",String(expanded));
  el("regionDetails").textContent=expanded?"Fewer actions":"More actions";
});
on("regionEnter", () => enterSettlement(false));
function enterSettlement(wheel: boolean, landing?:CityLanding) {
  function placeCamera(){
    if(managed?.greenfield)setSurroundings(regionalMap.citySurroundings(managed.id,size));
    if(!wheel)return;
    state.zoom=0;
    cityZoomMotion=undefined;
    if(!landing)return;
    state.x=T.MathUtils.clamp(landing.x,bounds.min,bounds.max);
    state.y=T.MathUtils.clamp(landing.y,bounds.min,bounds.max);
    arrival={...landing,start:performance.now()};
  }
  const id = campaign?.locations.find((l) => l.id === state.regionSite)?.city;
  if (!id || busy) return;
  if (id === managed?.id) {
    placeCamera();
    tiles.prime(regionalMap.geometryForCity(id));
    closeRegion();
    return;
  }
  busy = true;
  rememberCityView();
  void population
    .command<{ campaign: Campaign; city: ManagedCity; seed: number }>({
      command: "campaign_switch",
      city: id,
    })
    .then(async (result) => {
      const previewGeometry = regionalMap.geometryForCity(id);
      campaign = result.campaign;
      const previous = state.campaignViews[id];
      if(await reopenSizedCity(result.city,result.seed,previous))return;
      managed = result.city;
      state.roads = managed.road_modes;
      state.seed = result.seed;
      state.lots = managed.sites.map((site, i) => ({
        ...previous?.lots[i],
        kind: site.kind,
        levels: site.levels,
        locked: site.locked,
        variant: previous?.lots[i]?.variant ?? 0,
      }));
      state.planning = previous?.planning ?? {
        cityId: managed.id,
        areas: managed.areas,
        selected: managed.areas[0]?.id ?? null,
        undeveloped: managed.greenfield,
      };
      state.x = previous?.x ?? 44;
      state.y = previous?.y ?? 44;
      state.zoom = previous?.zoom ?? 2;
      placeCamera();
      state.time = previous?.time ?? 0;
      state.mapScale = "city";
      history.length = 0;
      selectedCounts = undefined;
      population.priorReport = undefined;
      clearProjectDraft();
      syncRegion();
      updateAreas();
      refresh(false, previewGeometry);
      setAdvisorAuto(!!managed.territory?.auto);
      lastManagementTick = -60;
    })
    .catch((error) => notice(String(error)))
    .finally(() => {
      busy = false;
    });
}
function renderTerrain() {
  const terrain = managed?.terrain;
  if (!terrain) return;
  const area = areaState();
  const ids = area ? areaLots(area, size) : terrain.cells.map((_, id) => id);
  const cells = ids.map((id) => terrain.cells[id]);
  renderMetricCards("terrainSummary", [
    [
      "Elevation",
      cells.length
        ? `${Math.min(...cells.map((c) => c.elevation))}–${Math.max(...cells.map((c) => c.elevation))} m`
        : "—",
      "terrain",
    ],
    [
      "Buildable land",
      `${Math.round((100 * cells.filter((c) => !c.protected).length) / Math.max(1, cells.length))}%`,
      "vacant",
    ],
    ["Bridge sites", terrain.roads.filter((r) => r.bridge).length, "bridge"],
    ["Flooded plots", terrain.flooded.length, "water"],
    ["Closed roads", terrain.closed.length, "safety"],
  ]);
  const chart = document.getElementById(
    "terrainProfileChart",
  ) as HTMLCanvasElement;
  if (area && cells.length) {
    const context = chart.getContext("2d")!;
    chart.width = 260;
    chart.height = 88;
    const xs = area.polygon.map((p) => p[0]),
      zs = area.polygon.map((p) => p[1]);
    const low = (1 - size / 2) * pitch;
    const samples = Array.from({ length: 25 }, (_, i) => {
      const t = i / 24,
        x = Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * t,
        z = Math.min(...zs) + (Math.max(...zs) - Math.min(...zs)) * t;
      const col = T.MathUtils.clamp(Math.floor((x - low) / pitch), 0, size - 1),
        row = T.MathUtils.clamp(Math.floor((z - low) / pitch), 0, size - 1);
      return terrain.cells[row * size + col];
    });
    context.clearRect(0, 0, 260, 88);
    const ui = themePalette();
    context.font = `10px ${ui.fontData}`;
    context.fillStyle = ui.muted;
    context.fillText("10 m", 5, 13);
    context.fillText("0 m", 12, 74);
    context.fillText("A", 31, 84);
    context.fillText("B", 240, 84);
    context.strokeStyle = ui.border;
    context.lineWidth = 0.7;
    for (const y of [12, 42, 72]) {
      context.beginPath();
      context.moveTo(30, y);
      context.lineTo(250, y);
      context.stroke();
    }
    const line = (values: number[], color: string) => {
      context.beginPath();
      values.forEach((height, i) => {
        const x = 30 + (i * 220) / (values.length - 1),
          y = 72 - height * 6;
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.stroke();
    };
    line(
      samples.map((c) => c.elevation),
      ui.accentText,
    );
    const grading = el("directiveFamily").value === "grade",
      target = Number(el("directiveTarget").value);
    if (grading && Number.isFinite(target) && target >= 1 && target <= 9) {
      line(
        samples.map((c) =>
          !c.protected && !c.floodplain && Math.abs(c.elevation - target) <= 4
            ? target
            : c.elevation,
        ),
        ui.selection,
      );
    }
    el("terrainProfileLegend").textContent = grading
      ? "Existing terrain · Proposed target · 8% earthwork limit"
      : "Existing terrain elevation · A–B";
  }
  el("floodEvent").disabled =
    !managed?.founded || !area || !!terrain.water_level || activeProfile?.profile.rules?.events.disasters === false;
  el("gradeDirective").disabled = !managed?.founded || !area;
  el("recoveryDirective").disabled =
    !managed?.founded || !area || !terrain.water_level;
}
on("terrainTool", () => {
  if (busy || proposal) return;
  openPlanningView("district");
  terrainOpen = true;
  refreshManagement();
  draw();
});
on("gradeDirective", () => chooseDirective("grade"));
el("directiveTarget").addEventListener("input", () => {
  if (terrainOpen) renderTerrain();
});
on("recoveryDirective", () => chooseDirective("recovery"));
on("floodEvent", () => {
  const area = areaState();
  if (!area || busy) return;
  busy = true;
  void population
    .command<ManagedCity>({ command: "flood", area })
    .then((city) => {
      managed = city;
      if (activeProfile?.profile.rules?.criticalPause) setSimulationRate(0, true);
      refreshManagement();
      draw();
    })
    .catch((error) => notice(String(error)))
    .finally(() => {
      busy = false;
    });
});
let portfolioSignature = "";
function renderPortfolio() {
  el("projectResources").textContent = managed
    ? `${managed.committed.toLocaleString()} committed · ${managed.spent.toLocaleString()} spent · ${managed.economy.materials.toLocaleString()} material units · ${managed.economy.construction_slots} crews`
    : "";
  // Preserve the cards while the simulation polls unchanged plan details.
  const signature = JSON.stringify([
    managed?.id,
    (managed?.plans ?? []).map((plan) => [
      plan.id,
      plan.directive.area.id,
      plan.directive.area.name,
      plan.directive.family,
      plan.directive.priority,
      plan.cost,
      plan.projects.map((project) => [
        project.status,
        project.reason,
        project.private_payer,
        project.material_delivered === 0,
      ]),
    ]),
  ]);
  if (signature === portfolioSignature) return;
  portfolioSignature = signature;
  el("planList").replaceChildren(
    ...(managed?.plans ?? []).map((plan) => {
      const item = document.createElement("article");
      const title = document.createElement("strong");
      title.textContent =
        plan.directive.area.name + " · " + plan.directive.family;
      const detail = document.createElement("span");
      const complete = plan.projects.filter(
        (project) => project.status === "complete",
      ).length;
      const building = plan.projects.filter(
        (project) => project.status === "building",
      ).length;
      const cancelled = plan.projects.every(
        (project) => project.status === "cancelled",
      );
      const privateCount = plan.projects.filter(
        (project) => project.private_payer !== null,
      ).length;
      detail.textContent = cancelled
        ? "Cancelled"
        : `${complete}/${plan.projects.length} complete · ${building} building · ${plan.cost.toLocaleString()}${privateCount ? " · " + privateCount + " private" : ""}`;
      item.append(title, detail);
      if (
        plan.projects.every(
          (p) =>
            ["queued", "blocked"].includes(p.status) &&
            p.material_delivered === 0,
        )
      ) {
        const cancel = document.createElement("button");
        cancel.textContent = "Cancel unstarted plan";
        cancel.onclick = async (event) => {
          event.stopPropagation();
          try {
            managed = await population.command<ManagedCity>({
              command: "cancel",
              plan_id: plan.id,
            });
            refreshManagement();
            draw();
          } catch (error) {
            notice(String(error));
          }
        };
        item.append(cancel);
      }
      if (
        !cancelled &&
        plan.projects.some((p) => !["complete", "cancelled"].includes(p.status))
      ) {
        const priority = document.createElement("select");
        priority.dataset.optionGrid = "planPriority";
        priority.setAttribute("aria-label", "Construction priority");
        for (const [index, name] of [
          "Lowest",
          "Low",
          "Normal",
          "High",
          "Highest",
        ].entries())
          priority.add(new Option(`${index + 1} · ${name}`, String(index + 1)));
        priority.value = String(plan.directive.priority);
        priority.onclick = (event) => event.stopPropagation();
        priority.onchange = async (event) => {
          event.stopPropagation();
          try {
            managed = await population.command<ManagedCity>({
              command: "prioritize",
              plan_id: plan.id,
              priority: Number(priority.value),
              revision: managed!.revision,
            });
            refreshManagement();
            draw();
          } catch (error) {
            setOptionValue(priority, String(plan.directive.priority));
            notice(String(error));
          }
        };
        const label = document.createElement("span");
        label.className = "option-grid-label";
        label.textContent = "Construction priority";
        item.append(label, priority);
        installOptionGrid(priority);
      }
      const progress = document.createElement("progress");
      progress.max = plan.projects.length;
      progress.value = complete;
      item.append(progress);
      const blocker = plan.projects.find((project) => project.reason);
      if (blocker) {
        const alert = document.createElement("p");
        alert.textContent = blocker.reason;
        item.append(alert);
      }
      item.onclick = () => selectArea(plan.directive.area.id);
      return item;
    }),
  );
  if (!managed?.plans.length) el("planList").textContent = "No approved plans";
}
function centerJunction(node: number) {
  const street = managed?.urban?.streets.find((s) =>
    s.endpoints.includes(node),
  );
  if (street) {
    const p = street.points[street.endpoints[0] === node ? 0 : 2];
    state.x = T.MathUtils.clamp(p[0], bounds.min, bounds.max);
    state.y = T.MathUtils.clamp(p[1], bounds.min, bounds.max);
    return;
  }
  const side = size / 2;
  const first = (1 - side) * pitch + ((1 - side) % 2 === 0 ? 0 : pitch) + 44;
  state.x = node < side * side ? first + (node % side) * pitch * 2 : 44;
  state.y =
    node < side * side ? first + Math.floor(node / side) * pitch * 2 : 44;
  state.x = T.MathUtils.clamp(state.x, bounds.min, bounds.max);
  state.y = T.MathUtils.clamp(state.y, bounds.min, bounds.max);
}
function followShipment(shipment: Shipment) {
  centerJunction(
    shipment.state === "delivered" ? shipment.destination : shipment.origin,
  );
  state.zoom = 4;
  if (
    shipment.state === "in_transit" ||
    shipment.state === "reserved" ||
    shipment.state === "blocked"
  ) {
    following = true;
    trackedCar = shipment.id;
    trackedShipment = shipment.id;
  }
  draw();
}
function renderLogistics() {
  if (!logisticsOpen || !managed) return;
  const cargo = managed.logistics;
  renderMetricCards("freightSummary", [
    [
      "In transit",
      cargo.shipments.filter((s) => s.state === "in_transit").length,
      "transport",
    ],
    [
      "Waiting / blocked",
      cargo.shipments.filter((s) => ["blocked", "reserved"].includes(s.state))
        .length,
      "safety",
    ],
    ["Material produced", cargo.material_produced, "factory"],
    ["Goods sold", cargo.goods_sold, "income"],
    ["Private investment", cargo.private_spent, "finance"],
  ]);
  const businesses = Object.values(cargo.businesses);
  el("businessList").replaceChildren(
    ...businesses.slice(0, 30).map((firm) => {
      const article = document.createElement("article");
      const title = document.createElement("strong");
      title.textContent = firm.kind + " · Plot " + (firm.site + 1);
      const detail = document.createElement("span");
      detail.textContent = `${firm.workers} staffed · ${firm.material} materials · ${firm.goods} goods · ${firm.raw} raw · ${firm.balance.toLocaleString()} cash · ${managed!.sites[firm.site].condition}% condition`;
      article.append(title, detail);
      return article;
    }),
  );
  const active = cargo.shipments
    .filter((s) => !["delivered", "cancelled"].includes(s.state))
    .slice(-20);
  const recent = cargo.shipments
    .filter((s) => s.state === "delivered")
    .slice(-10)
    .reverse();
  el("shipmentList").replaceChildren(
    ...[...active, ...recent].map((ship) => {
      const article = document.createElement("article");
      const title = document.createElement("strong");
      title.textContent = `#${(ship.id - 100000) / 3 + 1} · ${ship.quantity} ${ship.commodity} · ${ship.state.replace("_", " ")}`;
      const detail = document.createElement("span");
      detail.textContent = `${ship.seller === null ? "External supply" : "Plot " + (ship.seller + 1)} → ${ship.project === null ? "Plot " + ((ship.buyer ?? 0) + 1) : "Project " + ship.project} · ${ship.payment.toLocaleString()}`;
      const button = document.createElement("button");
      button.textContent =
        ship.state === "delivered" ? "Inspect delivery" : "Follow cargo";
      button.onclick = () => followShipment(ship);
      article.append(title, detail, button);
      return article;
    }),
  );
  if (!businesses.length)
    el("businessList").textContent = "No businesses commissioned";
  if (!cargo.shipments.length)
    el("shipmentList").textContent = "No cargo orders";
}
on("logisticsTool", () => {
  financeOpen = false;
  logisticsOpen = !logisticsOpen;
  portfolioOpen = impactOpen = utilityOpen = transitOpen = servicesOpen = false;
  refreshManagement();
  draw();
});
function renderUtilities() {
  if (!utilityOpen || !managed) {
    utilityOverlay.set();
    return;
  }
  const grid = managed.utilities[utilityNetwork];
  renderMetricCards("utilitySummary", [
    ["Demand", grid.demand, "gauge"],
    [
      "Supplied",
      grid.delivered,
      utilityNetwork === "power" ? "utilities" : "water",
    ],
    ["Capacity", grid.capacity, "network"],
    ["Unserved sites", grid.interruptions, "safety"],
  ]);
  const branch = grid.conduits[selectedBranch];
  el("branchStatus").textContent = branch
    ? `Branch ${selectedBranch + 1} · ${branch.open ? "Connected" : "Interrupted"} · ${branch.load}/${branch.capacity} · ${branch.condition}% condition`
    : "Select a commissioned utility branch on the map.";
  el("switchBranch").disabled = !branch;
  el("switchBranch").textContent = branch?.open
    ? "Interrupt branch"
    : "Restore branch";
  const waste = managed.utilities.waste;
  const stored = waste.stored.reduce((sum, n) => sum + n, 0);
  renderMetricCards("wasteSummary", [
    ["Generated", waste.generated, "waste"],
    ["Awaiting pickup", stored, "logistics"],
    ["Collected", waste.collected, "transport"],
    ["Processed", waste.disposed, "factory"],
    ["Recycled", waste.recycled, "recycle"],
  ]);
  utilityOverlay.set(
    grid,
    utilityNetwork,
    managed.utilities.coverage,
    selectedBranch,
    managed.urban,
  );
}
on("utilityTool", () => {
  financeOpen = false;
  utilityOpen = !utilityOpen;
  transitOpen =
    logisticsOpen =
    portfolioOpen =
    impactOpen =
    servicesOpen =
      false;
  roadTool.close();
  refreshManagement();
  draw();
});
el("utilityNetwork").onchange = () => {
  utilityNetwork = el("utilityNetwork").value as "power" | "water";
  selectedBranch = -1;
  renderUtilities();
  draw();
};
el("switchBranch").onclick = async () => {
  const branch = managed?.utilities[utilityNetwork].conduits[selectedBranch];
  if (!branch || busy) return;
  try {
    managed = await population.command<ManagedCity>({
      command: "utility_branch",
      utility: utilityNetwork,
      segment: selectedBranch,
      open: !branch.open,
    });
    refreshManagement();
    draw();
  } catch (error) {
    notice(String(error));
  }
};
function closeReports() {
  financeOpen =
    utilityOpen =
    transitOpen =
    logisticsOpen =
    portfolioOpen =
    impactOpen =
    servicesOpen =
      false;
}
function categoryForFamily(family: Family) {
  if (["residential", "employment", "industry", "logistics"].includes(family))
    return "buildToolGroup";
  if (["transport", "transit", "corridor", "streetscape"].includes(family))
    return "networkToolGroup";
  if (["utility", "waste"].includes(family)) return "utilityToolGroup";
  if (family === "service") return "serviceToolGroup";
  if (["repair", "recovery"].includes(family)) return "safetyToolGroup";
  if (family === "grade") return "mapToolGroup";
  return "manageToolGroup";
}
function openPlanningView(view: "district" | "build" | "reports") {
  if (busy || proposal) return;
  closeReports();
  panelCollapsed = false;
  catalogOpen = false;
  if (view === "reports") {
    activeCategory = "manageToolGroup";
    portfolioOpen = true;
  } else {
    panelView = view;
    activeCategory =
      view === "district"
        ? "mapToolGroup"
        : categoryForFamily(el("directiveFamily").value as Family);
    if (view === "district" && (quickZone || activeDraftTool))
      clearProjectDraft();
  }
  refreshManagement();
  resetPanelPages(el("planningPanel"));
  draw();
}
on("buildSelectDistrict", () => openPlanningView("district"));
on("brushPanelCancel", () => el("cancelBrush").click());

function chooseDirective(family: Family, freePlacement = false) {
  if (busy) return;
  if (!areaState() && !freePlacement) {
    openPlanningView("district");
    notice("Select a district first.");
    return;
  }
  panelView = "build";
  panelCollapsed = false;
  activeCategory = categoryForFamily(family);
  catalogOpen = false;
  closeReports();
  clearProjectDraft();
  document.querySelector<HTMLDetailsElement>("#advancedPlanSettings")!.open =
    false;
  document.querySelector<HTMLDetailsElement>("#projectTypePicker")!.open =
    false;
  resetPanelPages(el("planningPanel"));
  setOptionValue(el("directiveFamily"), family);
  el("directiveFamily").dispatchEvent(new Event("change"));
  refreshManagement();
  draw();
}
let cityNeedsKey = "";
function renderCityNeeds(city: ManagedCity) {
  const needs = cityNeeds(city);
  const key = JSON.stringify(needs);
  if (key === cityNeedsKey) return;
  cityNeedsKey = key;
  el("cityNeeds").hidden = !needs.length;
  el("cityNeedActions").replaceChildren(...needs.map((need) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "city-need-action";
    const copy = document.createElement("span");
    const name = document.createElement("strong");
    const detail = document.createElement("small");
    name.textContent = need.label;
    detail.textContent = need.detail;
    copy.append(name, detail);
    button.append(makeUiIcon(need.icon), copy, document.createTextNode("›"));
    button.onclick = () => prepareQuickPlan(need.plan);
    return button;
  }));
}

function prepareQuickPlan(plan: QuickPlan) {
  if (!managed?.founded || busy || proposal) return;
  const automatic = advisorAutoDispatching;
  if (automatic && plan.areaId === freePlacementArea.id && !state.planning.areas.some(area => area.id === freePlacementArea.id)) {
    state.planning.areas.push(freePlacementArea);
    updateAreas();
  }
  if (automatic) {
    advisorAutoRetries = 0;
    advisorAutoSurveyedIntent = undefined;
    if (!plan.areaId && !(plan.priority === 5 && (plan.service === "fire" || plan.service === "police")) &&
        ["residential", "employment", "industry", "logistics", "service", "waste", "utility"].includes(plan.family)) {
      const target = plan.target ?? buildSpec(plan.family, plan.service ?? "school", plan.utility ?? "both").presets[1];
      const candidates = [areaState(), ...state.planning.areas].filter((area): area is NonNullable<typeof area> => !!area);
      const intent = autoIntent(managed, plan);
      const day = Math.floor((population.latest?.tick ?? 0) / 3600);
      const failed = advisorAutoDistrictFailures.areas(intent, size, day);
      const selection = automaticDistrict(managed, plan, target, candidates, size, projectOverlay.streets, freePlacementArea, failed);
      if (!selection) {
        advisorAutoFailures.set(autoIntent(managed, plan), (population.latest?.tick ?? 0) + 7200);
        if (!failed.length) advisorAutoPlacementFailures.set(intent, automaticPlacementState(managed));
        notice("PEXI could not find an eligible district for this project.");
        return;
      }
      const { area } = selection;
      if (plan.family !== "utility") advisorAutoSurveyedIntent = intent;
      if (!state.planning.areas.some(candidate => candidate.id === area.id)) {
        state.planning.areas.push(area);
        updateAreas();
      }
      plan = { ...plan, target: selection.target, areaId: area.id };
    }
  }
  if (plan.areaId && plan.areaId !== areaState()?.id) {
    if (!state.planning.areas.some(a => a.id === plan.areaId)) {
      notice("Survey the blocked district before preparing priority work.");
      return;
    }
    selectArea(plan.areaId);
  }
  if (plan.service === "fire" || plan.service === "police") {
    const incident = managed.services.incidents.find(i =>
      i.status === "waiting" && i.kind === (plan.service === "fire" ? "fire" : "safety"));
    if (incident) {
      const [x, z] = coords(incident.site, size);
      const district = state.planning.areas.find(a =>
        containsArea(a.polygon, (x + 0.5) * pitch, (z + 0.5) * pitch));
      if (district && district.id !== areaState()?.id) selectArea(district.id);
    }
  }
  if (plan.family === "recovery" && !plan.areaId) {
    const flood = managed.world_events?.events.find(event => event.kind === "flood" && (event.phase === "active" || event.phase === "recovering"));
    if (flood) { eventCenter.hide(); focusWorldEvent(flood, false); }
  }
  if (plan.family === "repair") {
    let repair = recommendedRepairDistrict(managed,
      state.planning.areas.filter(a => !plan.areaId || a.id === plan.areaId), size);
    if (!repair && automatic && !plan.areaId) {
      repair = recommendedRepairDistrict(managed, [freePlacementArea], size);
      if (repair && !state.planning.areas.some(area => area.id === repair!.area.id)) {
        state.planning.areas.push(repair.area);
        updateAreas();
      }
    }
    if (!repair) {
      openPlanningView("district");
      notice("Survey a district containing the damaged buildings.");
      return;
    }
    if (areaState()?.id !== repair.area.id) selectArea(repair.area.id);
    plan = { ...plan, target: repair.target };
  }
  if (!areaState() && state.planning.areas.length)
    selectArea(state.planning.areas[0].id);
  if (!areaState()) {
    openPlanningView("district");
    notice("Select or capture a district first.");
    return;
  }
  if (managed.treasury <= managed.committed) {
    notice("No uncommitted funds are available.");
    return;
  }
  chooseDirective(plan.family);
  if (automatic) {
    el("privateGrowth").checked = false;
    el("reserveService").checked = false;
    setSliderValue(el("starterJobs"), 0);
  }
  if (plan.service) setOptionValue(el("directiveService"), plan.service);
  if (plan.utility) setOptionValue(el("directiveUtility"), plan.utility);
  if (automatic || plan.levels) setOptionValue(el("directiveDensity"), String(plan.levels??2));
  renderBuildConfiguration(true);
  const spec = buildSpec(plan.family,
    el("directiveService").value as ServiceKind, el("directiveUtility").value);
  if (plan.target !== undefined)
    setSliderValue(el("directiveTarget"), Math.min(100000, Math.ceil(plan.target)));
  else setSliderValue(el("directiveTarget"), spec.presets[1]);
  const priority = el("directivePriority").value;
  if (plan.priority) setOptionValue(el("directivePriority"), String(plan.priority));
  el("assessDirective").click();
  if (plan.priority) setOptionValue(el("directivePriority"), priority);
}
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-quick-family]")) {
  button.onclick = () => {
    if (!managed) return;
    const family = button.dataset.quickFamily as Family;
    prepareQuickPlan(family === "utility" ? recommendedUtility(managed) : { family });
  };
}
on("quickServices", () => {
  if (managed) prepareQuickPlan(recommendedService(managed));
});
on("overviewHome", () => {
  expansionFocused = false;
  openPlanningView("district");
});
on("overviewPlans", () => openPlanningView("reports"));
on("overviewFinance", () => el("financeTool").click());
on("overviewLayers", () => {
  el("planningLayers").click();
  revealPanelElement(el("layerOptions"));
});
on("overviewAdvanced", () => {
  expansionFocused = true;
  if (!el("directiveForm").hidden) {
    showPlanSettings("advanced");
    refreshManagement();
  } else if (!el("urbanExpansionPanel").hidden) {
    revealPanelElement(el("urbanExpansionPanel"));
    updateAdvisor(true);
  } else openCategory("mapToolGroup");
});
for (const id of ["expansionMode", "expansionDirection", "expansionExtent", "showMasterPlan"])
  el(id).addEventListener("change", () => {
    expansionFocused = true;
    updateAdvisor(true);
  });

const toolCategories = document.querySelectorAll<HTMLButtonElement>(
  "#planningRail .category-toggle[data-catalog]",
);
const categoryNames: Record<string, string> = {
  mapToolGroup: "District & map",
  buildToolGroup: "Zoning templates",
  architectureToolGroup: "Building catalog",
  networkToolGroup: "Transport",
  utilityToolGroup: "Utilities",
  serviceToolGroup: "Public services",
  safetyToolGroup: "Safety & maintenance",
  manageToolGroup: "City management",
};
function renderCategoryCatalog() {
  el("planningPanel").hidden = !planningMode || panelCollapsed;
  document.body.classList.toggle(
    "planning-panel-collapsed",
    planningMode && panelCollapsed,
  );
  el("categoryCatalog").hidden = !catalogOpen || !!proposal;
  const overview = panelView === "district" && !catalogOpen && !proposal &&
    !portfolioOpen && !impactOpen && !logisticsOpen && !utilityOpen &&
    !transitOpen && !servicesOpen && !financeOpen;
  el("activeCategoryTitle").textContent = overview && managed?.founded
    ? "City overview"
    : categoryNames[activeCategory];
  el("activeCategoryLabel").hidden = overview;
  el("activeCategoryLabel").textContent = catalogOpen
    ? "CHOOSE A TOOL"
    : proposal
      ? "PLAN REVIEW"
      : "CITY TOOLS";
  el("categoryBack").hidden = catalogOpen || !!proposal || !managed;
  for (const toggle of toolCategories) {
    const selected = toggle.id === activeCategory + "Toggle";
    toggle.setAttribute("aria-pressed", String(selected && !panelCollapsed));
    toggle.setAttribute("aria-expanded", String(selected && !panelCollapsed));
    el(toggle.dataset.catalog!).hidden = !selected || !catalogOpen;
  }
}
const architectureCategory = el("architectureCategory") as unknown as HTMLSelectElement;
const architectureStyle = el("architectureStyle") as unknown as HTMLSelectElement;
const districtArchitectureStyle = el("districtArchitectureStyle") as unknown as HTMLSelectElement;
for (const category of architectureCategories) architectureCategory.add(new Option(category, category));
for (const style of architectureStyles) {
  architectureStyle.add(new Option(style, style));
  districtArchitectureStyle.add(new Option(style, style));
}
districtArchitectureStyle.addEventListener("change", () => {
  const district = areaState();
  if (!district) return;
  const styles = state.planning.architectureStyles ??= {};
  if (districtArchitectureStyle.value)
    styles[district.id] = districtArchitectureStyle.value as ArchitectureStyle;
  else delete styles[district.id];
  notice("Architecture style saved for new buildings in " + district.name);
  queueProfileSave();
});
function refreshArchitectureCatalog() {
  const district = areaState();
  el("districtArchitectureName").textContent = district ? district.name : "Select a district";
  districtArchitectureStyle.disabled = !district;
  districtArchitectureStyle.value = district ? state.planning.architectureStyles?.[district.id] ?? "" : "";
  const count = renderArchitectureCatalog(el("architectureList"), architectureCategory.value,
    el("architectureEra").value, architectureStyle.value, el("architectureSearch").value, managed, !!campaign?.colonies[managed?.id ?? ""], startArchitecturePlacement);
  el("architectureCount").textContent = count + " designs";
}
architectureCategory.addEventListener("change", refreshArchitectureCatalog);
el("architectureEra").addEventListener("change", refreshArchitectureCatalog);
architectureStyle.addEventListener("change", refreshArchitectureCatalog);
el("architectureSearch").addEventListener("input", refreshArchitectureCatalog);

function openCategory(category: string) {
  if (busy || proposal || (!managed?.founded && category !== "mapToolGroup"))
    return;
  closeReports();
  panelCollapsed = false;
  if (quickZone || directBuilding || activeDraftTool) clearProjectDraft();
  activeCategory = category;
  catalogOpen = true;
  if (category === "architectureToolGroup") refreshArchitectureCatalog();
  panelView = category === "mapToolGroup" ? "district" : "build";
  refreshManagement();
  resetPanelPages(el("planningPanel"));
  draw();
}
for (const toggle of toolCategories)
  toggle.addEventListener("click", () => {
    const category = toggle.id.replace("Toggle", "");
    if (category === activeCategory) {
      panelCollapsed = !panelCollapsed;
      placementPointer = undefined;
      canvas.style.cursor =
        !panelCollapsed && (quickZone || directBuilding) ? "crosshair" : "";
      renderCategoryCatalog();
      draw();
    } else openCategory(category);
  });
on("categoryBack", () => openCategory(activeCategory));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && (quickZone || directBuilding) && !busy) {
    clearProjectDraft();
    draw();
  }
});
for (const button of document.querySelectorAll(
  "#categoryCatalog .tool-group-buttons button",
))
  button.addEventListener("click", () => {
    catalogOpen = false;
    if (
      quickZone &&
      !busy &&
      !(button as HTMLElement).hasAttribute("data-zone-density")
    )
      clearProjectDraft();
    renderCategoryCatalog();
  });
on("paletteGrade", () => chooseDirective("grade"));
on("paletteStreetscape", () => chooseDirective("streetscape"));
on("paletteRecovery", () => chooseDirective("recovery"));
on("paletteStreets", () => {
  if (busy) return;
  chooseDirective("transport", true);
  document.querySelector<HTMLDetailsElement>("#advancedPlanSettings")!.open =
    true;
  setDraftTool("roads");
  freeRoadDraft = true;
  updateBoundary();
  refreshManagement();
  el("toolHint").textContent =
    "Drag along street alignments anywhere in the city, then review the road plan.";
  draw();
});
on("paletteBus", () => chooseDirective("transit"));
on("paletteWaste", () => startBuildingPlacement("waste"));
on("paletteRepair", () => chooseDirective("repair"));
on("paletteEmergency", () => {
  if (!servicesOpen) el("servicesTool").click();
});
for (const [id, network] of [
  ["palettePower", "power"],
  ["paletteWater", "water"],
]) {
  on(id, () => {
    chooseDirective("utility");
    setOptionValue(el("directiveUtility"), network);
    renderBuildConfiguration(true);
  });
}
for (const [id, service] of [
  ["paletteSchool", "school"],
  ["paletteClinic", "clinic"],
  ["paletteFire", "fire"],
  ["palettePolice", "police"],
  ["palettePark", "park"],
  ["paletteMaintenance", "maintenance"],
]) {
  on(id, () => {
    startBuildingPlacement("service", service as ServiceKind);
  });
}
on("palettePaint", () => {
  const current = el("directiveFamily").value as Family;
  chooseDirective(
    ["residential", "employment", "industry"].includes(current)
      ? current
      : "residential",
  );
  document.querySelector<HTMLDetailsElement>("#advancedPlanSettings")!.open =
    true;
  setDraftTool("zones");
});
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-zone-density]",
)) {
  button.addEventListener("click", () =>
    startZoneBrush(
      button.dataset.zoneFamily as Family,
      Number(button.dataset.zoneDensity),
    ),
  );
}
on("cancelBrush", () => {
  if (!busy) {
    clearProjectDraft();
    draw();
  }
});
on("buildHomes", () => chooseDirective("residential"));
on("buildJobs", () => chooseDirective("employment"));
on("buildIndustry", () => chooseDirective("industry"));
on("paletteWarehouse", () => startBuildingPlacement("logistics"));
on("utilityDirective", () => {
  chooseDirective("utility");
  setOptionValue(el("directiveUtility"), utilityNetwork);
  renderBuildConfiguration(true);
});
on("wasteDirective", () => chooseDirective("waste"));
on("repairDirective", () => chooseDirective("repair"));
on("transitDirective", () => chooseDirective("transit"));
on("transitTool", () => {
  financeOpen = false;
  transitOpen = !transitOpen;
  utilityOpen =
    logisticsOpen =
    portfolioOpen =
    impactOpen =
    servicesOpen =
      false;
  refreshManagement();
  draw();
});
function renderTransit() {
  const specialist = managed?.specializations?.mobility?.routes ?? [];
  showSpecialtyRoutes(specialist, transitOpen && !!managed);
  if (!transitOpen || !managed) return;
  const routes = managed.buses.routes;
  const specialty = managed.specializations?.mobility;
  const activeRiders = Object.values(specialty?.rides ?? {});
  const facilityNames = managed.specializations?.facilities ?? {};
  renderMetricCards("transitSummary", [
    ["Shuttle routes", routes.length, "bus"],
    ["Specialized routes", specialist.length, "transport"],
    ["Specialized passengers", activeRiders.length, "staff"],
    ["Specialized journeys", specialist.reduce((total,route)=>total+route.completed,0), "goals"],
    ["Specialized cargo", specialist.reduce((total,route)=>total+route.cargo,0), "transport"],
    [
      "Waiting",
      routes.reduce(
        (sum, r) => sum + r.queues[0].length + r.queues[1].length,
        0,
      ),
      "staff",
    ],
    [
      "Journeys completed",
      routes.reduce((sum, r) => sum + r.completed, 0),
      "goals",
    ],
    ["Transfers", managed.buses.transfers, "transport"],
  ]);
  el("transitRoutes").replaceChildren(
    ...routes.map((route) => {
      const row = document.createElement("article"),
        title = document.createElement("strong"),
        detail = document.createElement("p"),
        button = document.createElement("button");
      title.textContent = `Shuttle ${Math.floor((route.id - 100001) / 3) + 1}`;
      detail.textContent = `Stops ${route.stops.map((n) => n + 1).join(" → ")} · ${route.capacity} seats · every ${(route.headway * 0.4).toFixed(0)} min · ${route.onboard.length} onboard${route.blocked ? " · route interrupted" : ""}`;
      button.textContent = "Follow bus";
      button.onclick = () => {
        centerJunction(route.stops[route.at]);
        state.zoom = 4;
        following = true;
        trackedCar = route.id;
        trackedShipment = route.id;
        draw();
      };
      row.append(title, detail, button);
      return row;
    }),
    ...specialist.map(route=>{
      const row=document.createElement("article"), title=document.createElement("strong"), detail=document.createElement("p"), button=document.createElement("button");
      const origin=architectures[facilityNames[String(route.key.site)]?.design]?.name ?? "Terminal";
      const destination=route.key.peer===null ? "Connected junction" : architectures[facilityNames[String(route.key.peer)]?.design]?.name ?? "Terminal";
      title.textContent=route.mode.replaceAll("_"," ")+" · "+origin+" → "+destination;
      detail.textContent=`${route.capacity} seats · ${(route.headway*.4).toFixed(0)} min interval · ${route.completed} completed · ${route.cargo} cargo units`+(route.lighthouse!==null?" · navigation beacon":"");
      button.textContent="Focus route";
      button.onclick=()=>{centerJunction(route.key.nodes[0]);state.zoom=3;draw();};
      row.append(title,detail,button);
      return row;
    })
  );
}
on("servicesTool", () => {
  financeOpen = false;
  servicesOpen = !servicesOpen;
  utilityOpen =
    transitOpen =
    logisticsOpen =
    portfolioOpen =
    impactOpen =
      false;
  refreshManagement();
  void queryArea();
  draw();
});
on("serviceDirective", () => chooseDirective("service"));
function renderServices() {
  if (!servicesOpen || !managed?.services) {
    serviceOverlay.set();
    return;
  }
  const service = managed.services;
  const maintenance = Object.values(service.facilities).filter((facility) => facility.kind === "maintenance");
  renderMetricCards("serviceSummary", [
    ["Students", observed?.students ?? service.students, "staff"],
    [
      "School capacity",
      observed?.school_capacity ??
        Object.values(service.facilities)
          .filter((f) => f.kind === "school")
          .reduce((sum, f) => sum + f.staffed_capacity, 0),
      "education",
    ],
    [
      "School visits",
      observed?.school_visits ?? service.school_visits,
      "education",
    ],
    [
      "Clinic visits",
      observed?.clinic_visits ?? service.clinic_visits,
      "services",
    ],
    ["Health", observed?.average_health ?? 0, "health"],
    ["Satisfaction", observed?.satisfaction ?? 0, "satisfaction"],
    ...(maintenance.length ? [
      ["Maintenance capacity", maintenance.reduce((sum, facility) => sum + facility.staffed_capacity, 0), "repair"],
      ["Repairs completed", maintenance.reduce((sum, facility) => sum + facility.visits, 0), "repair"],
    ] as MetricCard[] : []),
  ]);
  const facilities = Object.values(service.facilities);
  el("facilityList").replaceChildren(
    ...facilities.map((f) => {
      const article = document.createElement("article"),
        title = document.createElement("strong"),
        detail = document.createElement("span");
      title.textContent = `${f.kind === "maintenance" ? "Maintenance center" : f.kind} · Plot ${f.site + 1}`;
      detail.textContent = f.kind === "maintenance"
        ? `${f.staff} staff · ${f.staffed_capacity} repairs/day · ${f.visits} completed repairs`
        : `${f.staff} staff · ${f.bookings}/${f.staffed_capacity} booked · ${f.visits} completed visits`;
      article.append(title, detail);
      article.onclick = () => {
        const [x, z] = coords(f.site, size);
        state.x = (x + 0.5) * pitch;
        state.y = (z + 0.5) * pitch;
        selectMaintenanceRange(f.site);
        draw();
      };
      return article;
    }),
  );
  el("incidentList").replaceChildren(
    ...service.incidents
      .slice(-10)
      .reverse()
      .map((incident) => {
        const article = document.createElement("article");
        article.textContent = `${incident.kind} · Plot ${incident.site + 1} · ${incident.status}${incident.response_ticks === null ? "" : " · " + incident.response_ticks + " ticks"}`;
        return article;
      }),
  );
  if (!service.incidents.length)
    el("incidentList").textContent = "No recorded incidents";
  serviceOverlay.set(service.facilities, managed.sites);
}
on("financeTool", () => {
  financeOpen = !financeOpen;
  portfolioOpen =
    impactOpen =
    logisticsOpen =
    utilityOpen =
    transitOpen =
    servicesOpen =
      false;
  shownPolicy = "";
  refreshManagement();
  draw();
});
for (const tab of ["budget", "policy", "goal"] as const)
  on(tab + "Tab", () => {
    financeTab = tab === "goal" ? "goals" : tab;
    renderFinance();
    resetPanelPages(el("planningPanel"));
  });
function renderFinance() {
  if (!financeOpen || !managed) return;
  const strategy = managed.strategy;
  el("budgetView").hidden = financeTab !== "budget";
  el("policyView").hidden = financeTab !== "policy";
  el("goalsView").hidden = financeTab !== "goals";
  el("budgetTab").setAttribute("aria-pressed", String(financeTab === "budget"));
  el("policyTab").setAttribute("aria-pressed", String(financeTab === "policy"));
  el("goalTab").setAttribute("aria-pressed", String(financeTab === "goals"));
  const history = strategy.history.slice(-30),
    last = history.at(-1);
  const sum = history.reduce(
    (result, day) => [result[0] + day.income, result[1] + day.expenses],
    [0, 0],
  );
  renderMetricCards("financeMetrics", [
    ["Treasury", managed.treasury, "treasury"],
    ["Committed", managed.committed, "construction"],
    ["Available", Math.max(0, managed.treasury - managed.committed), "finance"],
    ["Debt", strategy.principal + strategy.interest_due, "debt"],
    ["30-day income", sum[0], "income"],
    ["30-day expenses", sum[1], "expenses"],
    ["Net cashflow", sum[0] - sum[1], "cashflow"],
    ["30-day forecast", strategy.forecast_30_days, "forecast"],
  ]);
  const recent = history.slice(-12),
    max = Math.max(
      1,
      ...recent.map((day) => Math.abs(day.income - day.expenses)),
    );
  el("financeHistory").replaceChildren(
    ...recent.map((day) => {
      const bar = document.createElement("span");
      const net = day.income - day.expenses;
      bar.style.height = 20 + (Math.abs(net) / max) * 60 + "px";
      bar.style.background = net >= 0 ? "var(--ui-success)" : "var(--ui-danger)";
      bar.title =
        "Day " + Math.floor(day.tick / 3600) + " · " + net.toLocaleString();
      return bar;
    }),
  );
  el("financeAlert").textContent =
    managed.treasury < managed.committed
      ? "Treasury below commitments"
      : strategy.forecast_30_days < 0
        ? "Recent cashflow projects a deficit · review priorities"
        : "Cash forecast based on recent actual daily cashflow.";
  const unlocked = strategy.stage !== "settlement";
  setSliderBounds(
    el("loanAmount"),
    1,
    unlocked ? Math.min(200000, strategy.bank, 500000 - strategy.principal) : 0,
  );
  setSliderBounds(
    el("repayAmount"),
    1,
    Math.min(
      strategy.principal + strategy.interest_due,
      managed.treasury - managed.committed,
    ),
  );
  el("borrowLoan").disabled = el("loanAmount").disabled;
  el("repayLoan").disabled = el("repayAmount").disabled;
  el("creditHint").textContent = unlocked
    ? "Up to 200,000 per loan · 1% monthly interest"
    : "Earn town progression to unlock municipal financing.";
  const serialized = JSON.stringify(strategy.policy);
  if (serialized !== shownPolicy) {
    const p = strategy.policy;
    setSliderValue(el("taxRate"), String(p.tax_rate));
    setSliderValue(el("rentCap"), String(p.rent_cap));
    setSliderValue(el("transitFare"), String(p.transit_fare));
    setSliderValue(el("emissionLimit"), String(p.emission_limit));
    el("rentCap").disabled =
      el("transitFare").disabled =
      el("emissionLimit").disabled =
        !unlocked;
    el("allocationEnabled").checked = p.allocation_enabled;
    el("policyAllocations").replaceChildren(
      ...["Housing", "Employment", "Infrastructure", "Services"].map(
        (label, index) => {
          const row = document.createElement("div"),
            name = document.createElement("span");
          name.textContent = label;
          const share = document.createElement("input");
          share.type = "range";
          share.min = "0";
          share.max = "100";
          share.value = String(p.allocations[index]);
          share.id = "allocation" + index;
          share.setAttribute("aria-label", label + " budget percentage");
          const priority = document.createElement("input");
          priority.type = "range";
          priority.min = "1";
          priority.max = "5";
          priority.value = String(p.priorities[index]);
          priority.id = "priority" + index;
          priority.setAttribute("aria-label", label + " priority");
          const shareLabel = document.createElement("label");
          shareLabel.textContent = "Share (%)";
          shareLabel.append(share);
          const priorityLabel = document.createElement("label");
          priorityLabel.textContent = "Priority";
          priorityLabel.append(priority);
          row.append(name, shareLabel, priorityLabel);
          installSlider(share);
          installSlider(priority);
          return row;
        },
      ),
    );
    shownPolicy = serialized;
  }
  el("cityStage").textContent = "Stage · " + strategy.stage;
  const goals: [string, number, number, string][] = [
    ["Town residents", last?.residents ?? population.count, 64, "staff"],
    ["Occupied homes", last?.occupied ?? 0, 32, "home"],
    ["Employed residents", last?.employed ?? 0, 16, "jobs"],
    ["Utility coverage", last?.service_percent ?? 0, 90, "utilities"],
    ["City residents", last?.residents ?? 0, 200, "staff"],
    ["City occupied homes", last?.occupied ?? 0, 100, "home"],
    ["School visits", managed.services.school_visits, 1, "education"],
    ["Clinic visits", managed.services.clinic_visits, 1, "services"],
    ["Metropolis residents", last?.residents ?? 0, 750, "staff"],
    ["Metropolis employed", last?.employed ?? 0, 375, "jobs"],
    ["Satisfaction", last?.satisfaction ?? 0, 55, "satisfaction"],
  ];
  el("goalList").replaceChildren(
    ...goals.map(([name, value, target, icon]) => {
      const row = document.createElement("div"),
        label = document.createElement("span"),
        count = document.createElement("strong"),
        bar = document.createElement("progress");
      label.textContent = String(name);
      count.textContent = String(value) + " / " + String(target);
      bar.max = Number(target);
      bar.value = Number(value);
      row.append(makeUiIcon(icon), label, count, bar);
      return row;
    }),
  );
  el("milestoneList").textContent = strategy.milestones.length
    ? strategy.milestones
        .map((m) => m.stage + " earned · grant " + m.grant.toLocaleString())
        .join(" • ")
    : "Found and grow your settlement to earn new capabilities.";
}
on("financePlans", () => {
  financeOpen = false;
  portfolioOpen = true;
  refreshManagement();
  draw();
});
on("applyPolicy", () => {
  if (!managed || busy) return;
  const policy: Policy = {
    tax_rate: Number(el("taxRate").value),
    rent_cap: Number(el("rentCap").value),
    transit_fare: Number(el("transitFare").value),
    emission_limit: Number(el("emissionLimit").value),
    allocation_enabled: el("allocationEnabled").checked,
    allocations: [0, 1, 2, 3].map((i) =>
      Number(el("allocation" + i).value),
    ) as Policy["allocations"],
    priorities: [0, 1, 2, 3].map((i) =>
      Number(el("priority" + i).value),
    ) as Policy["priorities"],
  };
  busy = true;
  el("applyPolicy").disabled = true;
  void population
    .command<ManagedCity>({
      command: "policy",
      revision: managed.revision,
      policy,
    })
    .then((city) => {
      managed = city;
      shownPolicy = "";
      refreshManagement();
      draw();
    })
    .catch((error) => notice(String(error)))
    .finally(() => {
      busy = false;
      el("applyPolicy").disabled = false;
    });
});
for (const command of ["borrow", "repay"] as const)
  on(command + "Loan", () => {
    const amount = el(command === "borrow" ? "loanAmount" : "repayAmount");
    if (!managed || busy || amount.disabled) return;
    busy = true;
    void population
      .command<ManagedCity>({ command, amount: amount.valueAsNumber })
      .then((city) => {
        managed = city;
        refreshManagement();
        draw();
      })
      .catch((error) => notice(String(error)))
      .finally(() => {
        busy = false;
      });
  });
type PlanSettingsPage =
  "plan" | "layout" | "layout-details" | "type" | "advanced" | "placement";
function showPlanSettings(page: PlanSettingsPage) {
  el("directiveForm").dataset.settingsPage = page;
  el("planSettingsTab").setAttribute("aria-pressed", String(page === "plan"));
  el("layoutSettingsTab").setAttribute(
    "aria-pressed",
    String(page === "layout"),
  );
  el("layoutDetailsTab").setAttribute(
    "aria-pressed",
    String(page === "layout-details"),
  );
  el("typeSettingsTab").setAttribute("aria-pressed", String(page === "type"));
  el("advancedSettingsTab").setAttribute(
    "aria-pressed",
    String(page === "advanced" || page === "placement"),
  );
  el("investmentSettingsTab").setAttribute(
    "aria-pressed",
    String(page === "advanced"),
  );
  el("placementSettingsTab").setAttribute(
    "aria-pressed",
    String(page === "placement"),
  );
  (el("projectTypePicker") as unknown as HTMLDetailsElement).open =
    page === "type";
  (el("advancedPlanSettings") as unknown as HTMLDetailsElement).open =
    page === "advanced" || page === "placement";
  resetPanelPages(el("planningPanel"));
}
on("planSettingsTab", () => showPlanSettings("plan"));
on("layoutSettingsTab", () => showPlanSettings("layout"));
on("layoutDetailsTab", () => showPlanSettings("layout-details"));
on("typeSettingsTab", () => showPlanSettings("type"));
on("advancedSettingsTab", () => showPlanSettings("advanced"));
on("investmentSettingsTab", () => showPlanSettings("advanced"));
on("placementSettingsTab", () => showPlanSettings("placement"));
function clearProjectDraft() {
  showPlanSettings("plan");
  urbanAdviceFailure = undefined;
  proposal = undefined;
  proposalError = undefined;
  directiveBudgetLimit = undefined;
  layoutCandidates = [];
  selectedLayout = 0;
  layoutRequest = undefined;
  layoutContext = {};
  setOptionValue(el("layoutStyle"), "");
  resumeReview();
  draftRoads = [];
  draftZone = [];
  quickZone = false;
  directBuilding = false;
  selectedArchitecture = undefined;
  freeRoadDraft = false;
  zoneStart = null;
  activeDraftTool = null;
  canvas.style.cursor = "";
  el("mapBrushStatus").hidden = true;
  el("draftRoads").classList.remove("active");
  el("draftZones").classList.remove("active");
  el("toolHint").textContent = "";
  updateBoundary();
  refreshManagement();
}
function startZoneBrush(family: Family, density: number) {
  if (!managed?.founded || busy) return;
  chooseDirective(family, true);
  setOptionValue(el("directiveDensity"), String(density));
  el("reserveService").checked = false;
  setSliderValue(el("starterJobs"), "0");
  el("privateGrowth").checked = false;
  setDraftTool("zones");
  quickZone = true;
  canvas.style.cursor = "crosshair";
  el("mapBrushStatus").hidden = false;
  el("brushLabel").textContent =
    `${family === "employment" ? "Commercial" : family === "industry" ? "Industrial" : "Residential"} · ${density === 1 ? "Low" : density === 2 ? "Medium" : "High"} density`;
  el("brushFeedback").textContent =
    "Drag across empty plots anywhere on the map.";
  updateBoundary();
  refreshManagement();
  draw();
}
function startBuildingPlacement(family: Family, service?: ServiceKind) {
  if (!managed?.founded || busy) return;
  chooseDirective(family, true);
  if (service) {
    setOptionValue(el("directiveService"), service);
    renderBuildConfiguration(true);
  }
  const singleCapacity: Partial<Record<Family, number>> = {
    logistics: 24,
    research: 40,
    spaceport: 12,
    life_support: 12,
  };
  if (singleCapacity[family])
    setSliderValue(el("directiveTarget"), String(singleCapacity[family]));
  setSliderValue(el("starterJobs"), "0");
  el("reserveService").checked = false;
  el("privateGrowth").checked = false;
  setDraftTool("zones");
  directBuilding = true;
  canvas.style.cursor = "crosshair";
  updateBoundary();
  refreshManagement();
  draw();
}
function startArchitecturePlacement(design: Architecture) {
  const role = architectureRole(design);
  if (!role || !managed?.founded || busy) return;
  if (!architectureAllowed(design, managed.strategy.stage)) {
    notice("Requires " + architectureEra(design) + " progression");
    return;
  }
  if (role.family === "life_support" && !campaign?.colonies[managed.id]) {
    notice("Life-support facilities are available in colonies.");
    return;
  }
  startBuildingPlacement(role.family, role.service);
  selectedArchitecture = design;
  if (role.utility) setOptionValue(el("directiveUtility"), role.utility);
  setOptionValue(el("directiveDensity"), String(architectureLevels(design)));
  setSliderValue(el("directiveTarget"), String(role.target));
  activeCategory = "architectureToolGroup";
  renderBuildConfiguration();
  refreshManagement();
  draw();
}
on("planDistrictInstead", () => {
  if (!busy) chooseDirective(el("directiveFamily").value as Family);
});
on("finishDirectPlacement", () => {
  if (!busy) {
    if (selectedArchitecture) {
      openCategory("architectureToolGroup");
      return;
    }
    clearProjectDraft();
    updateBoundary();
    draw();
  }
});
function paintZoneRectangle(x: number, z: number) {
  if (zoneStart === null || zoneStart < 0 || !managed) return;
  const end = projectOverlay.pickLot(x, z);
  if (end < 0) {
    draftZone = [];
    updateProjectOverlay();
    draw();
    return;
  }
  if (directBuilding && selectedArchitecture?.parcels) {
    const campus = architectureFootprint(end, size, selectedArchitecture);
    const rules = currentPlacement("zones");
    draftZone = rules && campus.every((id) => !rules.plotReason(id)) ? campus : [];
    updateProjectOverlay();
    draw();
    return;
  }
  const start = directBuilding ? end : zoneStart;
  const minX = Math.min(start % size, end % size);
  const maxX = Math.max(start % size, end % size);
  const minZ = Math.min(Math.floor(start / size), Math.floor(end / size));
  const maxZ = Math.max(Math.floor(start / size), Math.floor(end / size));
  const rules = currentPlacement("zones");
  if (!rules) return;
  draftZone = [];
  let blocked = 0;
  for (let row = minZ; row <= maxZ; row++) {
    for (let col = minX; col <= maxX; col++) {
      const id = row * size + col;
      if (!rules.plotReason(id)) draftZone.push(id);
      else blocked++;
    }
  }
  if (quickZone)
    el("brushFeedback").textContent =
      `${draftZone.length} available plots${blocked ? " · " + blocked + " blocked" : ""} · release to build`;
  updateProjectOverlay();
  draw();
}
async function commitZoneBrush() {
  const design = directBuilding ? selectedArchitecture : undefined;
  const role = design ? architectureRole(design) : undefined;
  const area = design ? { ...freePlacementArea, id: "free-placement/design/" + design.id, name: design.name } : freePlacementArea;
  if (!managed || !draftZone.length || busy) return;
  if (el("directiveBudget").disabled) {
    notice("No uncommitted funds are available for construction.");
    return;
  }
  const family = el("directiveFamily").value as Family;
  const levels = Number(el("directiveDensity").value);
  const target = role ? role.target : directBuilding
    ? Number(el("directiveTarget").value)
    : draftZone.length *
      (family === "industry"
        ? 24
        : (family === "residential" ? 6 : 8) * levels);
  if (!directBuilding) setSliderValue(el("directiveTarget"), String(target));
  if (!Number.isFinite(target) || target < 1) {
    notice("Choose a valid building capacity.");
    draftZone = [];
    updateProjectOverlay();
    draw();
    return;
  }
  const directive: Directive = {
    area,
    family,
    target,
    starter_jobs: 0,
    private_growth: false,
    levels,
    budget: Number(el("directiveBudget").value),
    priority: Number(el("directivePriority").value),
    reserve_service: false,
    zone: draftZone.slice(),
    roads: [],
    road_mode: 0,
    service: el("directiveService").value as ServiceKind,
    utility: role?.utility,
  };
  busy = true;
  const wasPaused = state.paused;
  if (!wasPaused) {
    state.paused = true;
    population.pause(true);
  }
  try {
    const result = await population.command<Proposal>({
      command: "assess",
      directive,
    });
    if (result.blockers.length) {
      draftZone = [];
      const reason = result.blockers.join(" · ");
      if (quickZone) el("brushFeedback").textContent = reason;
      notice(reason);
      return;
    }
    managed = await population.command<ManagedCity>({
      command: "approve",
      proposal: result,
    });
    draftZone = [];
    if (!state.planning.areas.some((a) => a.id === freePlacementArea.id)) {
      state.planning.areas.push(freePlacementArea);
      updateAreas();
    }
    if (quickZone)
      el("brushFeedback").textContent =
        `Approved for ◈ ${result.cost.toLocaleString()} · drag to zone more`;
    notice(`Development approved · ◈ ${result.cost.toLocaleString()}`);
  } catch (error) {
    draftZone = [];
    el("brushFeedback").textContent = String(error);
    notice(String(error));
  } finally {
    if (!proposal && !wasPaused) {
      state.paused = false;
      population.pause(false);
    }
    busy = false;
    refreshManagement();
    draw();
  }
}
function pickProjectDraft(x: number, z: number, toggle = true, quiet = false) {
  const mode = activeDraftTool;
  if (!mode) return;
  const rules = currentPlacement(mode);
  if (!rules) return;
  const values = mode === "roads" ? draftRoads : draftZone;
  const id =
    mode === "roads"
      ? projectOverlay.pickRoad(x, z)
      : projectOverlay.pickLot(x, z);
  const index = values.indexOf(id);
  if (index >= 0) {
    if (!toggle) return;
    values.splice(index, 1);
  } else {
    const reason =
      mode === "roads" ? rules.roadReason(id) : rules.plotReason(id);
    if (reason) {
      if (!quiet) notice(reason);
      return;
    }
    values.push(id);
  }
  if (
    activeDraftTool === "roads" &&
    el("directiveFamily").value === "transport" &&
    draftRoads.length
  )
    setSliderValue(el("directiveTarget"), String(draftRoads.length));
  el("toolHint").textContent =
    `${draftRoads.length} road segments · ${draftZone.length} zoned plots`;
  updateProjectOverlay();
  draw();
}
function setDraftTool(tool: "roads" | "zones") {
  quickZone = false;
  directBuilding = false;
  freeRoadDraft = false;
  canvas.style.cursor = "";
  el("mapBrushStatus").hidden = true;
  activeDraftTool = activeDraftTool === tool ? null : tool;
  roadTool.close();
  el("draftRoads").classList.toggle("active", activeDraftTool === "roads");
  el("draftZones").classList.toggle("active", activeDraftTool === "zones");
  el("toolHint").textContent =
    activeDraftTool === "roads"
      ? "Click grid street alignments to include in the draft."
      : activeDraftTool === "zones"
        ? "Click vacant parcels to paint the selected land use."
        : "Draft retained. Generate a plan to review.";
}
function renderProposalStatus() {
  if (!proposal) return;
  const available = availableFunds();
  const stale = managed !== undefined && managed.revision > proposal.revision;
  const fundingChanged = managed !== undefined && managed.revision >= proposal.revision &&
    available < proposal.cost && !proposal.blockers.some(reason => reason.includes("uncommitted treasury"));
  const blockers = [...proposal.blockers];
  if (proposalError) blockers.push(proposalError);
  else if (stale) blockers.push("City changed since assessment. Refresh the proposal.");
  if (fundingChanged) blockers.push(`Available construction funds fell to ${available.toLocaleString()}. Refresh the proposal.`);
  if (!proposal.projects.length && !blockers.length) blockers.push("No eligible construction projects in this proposal.");
  const needsRefresh = stale || !!proposalError || fundingChanged;
  el("reviewReady").textContent = needsRefresh ? "Needs reassessment" : blockers.length ? "Needs revision" : "Ready to build";
  el("reviewReady").classList.toggle("warning-text", blockers.length > 0);
  el("proposalBlockers").textContent = blockers.join(" • ");
  el("proposalFunding").textContent = `Available ${formatMoney(available)} · Budget limit ${formatMoney(proposal.directive.budget)} · Committed ${formatMoney(managed?.committed ?? 0)}`;
  el("proposalFunding").title = `${available.toLocaleString()} available · ${proposal.directive.budget.toLocaleString()} limit · ${(managed?.committed ?? 0).toLocaleString()} committed`;
  el("useAvailableBudget").hidden = proposal.cost <= proposal.directive.budget || proposal.cost > available;
  el("refreshProposal").hidden = !needsRefresh;
  el("approveProposal").disabled = blockers.length > 0;
}
function renderProposal() {
  if (!proposal) return;
  const alternatives = el("layoutAlternatives");
  alternatives.hidden = layoutCandidates.length === 0;
  el("masterPlanActions").hidden = layoutCandidates.length === 0;
  alternatives.replaceChildren(
    ...layoutCandidates.map((candidate, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "layout-variant";
      button.id = `layout-variant-${index}`;
      button.setAttribute("aria-pressed", String(index === selectedLayout));
      const title = document.createElement("strong");
      title.textContent = `Variant ${index + 1}`;
      const detail = document.createElement("small");
      detail.textContent = candidate.proposal.blockers.length
        ? "Needs revision"
        : `${candidate.new_roads} streets · ◈ ${candidate.proposal.cost.toLocaleString()}`;
      button.append(
        layoutThumbnail(
          candidate,
          projectOverlay.streets,
          new Set(managed?.serviced),
        ),
        title,
        detail,
      );
      button.onclick = () => {
        if (busy) return;
        selectedLayout = index;
        proposal = candidate.proposal;
        proposalError = undefined;
        renderProposal();
      };
      return button;
    }),
  );
  const spec = buildSpec(
    proposal.directive.family,
    proposal.directive.service ?? "school",
    proposal.directive.utility ?? "both",
  );
  el("reviewTitle").textContent = spec.title;
  const reviewImage = document.querySelector<HTMLImageElement>("#reviewImage")!;
  const image = buildImage(spec, proposal.directive.levels);
  reviewImage.hidden = !image;
  if (image && reviewImage.getAttribute("src") !== image) reviewImage.src = image;
  const housing = proposal.projects
    .filter((p) => p.work === "housing")
    .reduce((sum, p) => sum + p.capacity, 0);
  const jobs = proposal.projects
    .filter((p) => ["employment", "workshop", "warehouse"].includes(p.work))
    .reduce((sum, p) => sum + p.capacity, 0);
  const metrics: MetricCard[] = [
    ["New homes", housing, "home"],
    ["New jobs", jobs, "jobs"],
    ["Estimated cost", proposal.cost, "finance"],
    ["Projects", proposal.projects.length, "construction"],
  ];
  if (proposal.directive.family === "transport")
    metrics.splice(0, 2, ["Road segments", proposal.capacity, "road"]);
  if (proposal.directive.family === "utility")
    metrics.splice(
      0,
      2,
      [
        "Power kW",
        proposal.projects.reduce((a, p) => a + p.power_capacity, 0),
        "utilities",
      ],
      [
        "Water m³/h",
        proposal.projects.reduce((a, p) => a + p.water_capacity, 0),
        "water",
      ],
    );
  if (proposal.directive.family === "service")
    metrics.splice(0, 2, proposal.directive.service === "maintenance"
      ? ["Repairs/day", proposal.capacity, "repair"]
      : ["Service capacity", proposal.capacity, "services"]);
  if (proposal.directive.family === "waste")
    metrics.splice(0, 2, ["Waste/day", proposal.capacity, "waste"]);
  if (proposal.directive.family === "grade")
    metrics.splice(0, 2, ["Graded parcels", proposal.capacity, "grade"]);
  if (proposal.directive.family === "recovery")
    metrics.splice(0, 2, ["Recovery works", proposal.capacity, "recovery"]);
  if (proposal.directive.family === "repair")
    metrics.splice(0, 2, ["Repairs", proposal.capacity, "repair"]);
  if (proposal.directive.family === "transit")
    metrics.splice(0, 2, [
      "Departure interval (min)",
      proposal.capacity * 0.4,
      "clock",
    ]);
  renderMetricCards("proposalNumbers", metrics);
  el("proposalNotes").textContent = proposal.notes.join(" • ");
  el("proposalNotes").hidden = !proposal.notes.length;
  const grouped = new Map<string, Project[]>();
  for (const project of proposal.projects) {
    if (!grouped.has(project.work)) grouped.set(project.work, []);
    grouped.get(project.work)!.push(project);
  }
  el("proposalProjects").replaceChildren(
    ...Array.from(grouped, ([work, projects]) => {
      const item = document.createElement("li");
      const cost = projects.reduce((sum, project) => sum + project.cost, 0);
      const days = Math.max(
        ...projects.map((project) => Math.ceil(project.duration / 3600)),
      );
      const power = projects.reduce((sum, p) => sum + p.power_capacity, 0),
        water = projects.reduce((sum, p) => sum + p.water_capacity, 0);
      item.textContent = `${projects.length} × ${work} · ${cost.toLocaleString()} · ${days} day${days === 1 ? "" : "s"} each${power || water ? ` · +${power} kW / +${water} m³/h` : ""}`;
      return item;
    }),
  );
  renderProposalStatus();
  refreshManagement();
  resetPanelPages(el("planningPanel"));
  updateAdvisor(true);
  draw();
}
on("foundSettlement", () => {
  if(activeProfile&&!managed?.founded){void openRegion("planet").then(()=>beginFreeFounding());return;}
  const area = areaState();
  if (!area || busy) return;
  const autoAction = advisorAutoDispatching;
  busy = true;
  void population
    .command<ManagedCity>({
      command: "found",
      name: el("settlementName").value,
      budget: Number(el("startingBudget").value),
      area,
    })
    .then(async (city) => {
      managed = city;
      if (city.terrain && activeProfile && normalizeRules(activeProfile.profile.rules).events.disasters) {
        managed = await population.command<ManagedCity>({ command: "event_automatic_floods", enabled: true });
      }
      panelView = "build";
      activeCategory = "buildToolGroup";
      catalogOpen = false;
      setOptionValue(el("directiveFamily"), "residential");
      setSliderBounds(el("directiveTarget"), 1, 100000);
      setSliderValue(el("directiveTarget"), "48");
      setSliderValue(el("starterJobs"), "32");
      (el("advancedPlanSettings") as unknown as HTMLDetailsElement).open =
        false;
      refreshManagement();
      draw();
    })
    .catch((error) => notice(String(error)))
    .finally(() => {
      busy = false;
      if (autoAction) finishAdvisorAutoAction();
    });
});
on("draftRoads", () => setDraftTool("roads"));
on("draftZones", () => setDraftTool("zones"));
on("clearTools", () => {
  clearProjectDraft();
  draw();
});
function renderBuildConfiguration(resetTarget = false) {
  const family = el("directiveFamily").value as Family;
  const service = el("directiveService").value as ServiceKind;
  const utility = el("directiveUtility").value;
  const density = Number(el("directiveDensity").value);
  const spec = buildSpec(family, service, utility);
  setSliderBounds(el("directiveTarget"), 1,
    family === "grade" ? 9 : family === "launch" ? 100 : 100000);
  el("buildHeader").title = spec.description;
  const fixedPlacement =
    !!selectedArchitecture || (directBuilding &&
    ["logistics", "research", "spaceport", "life_support"].includes(family));
  const targetVisible =
    family !== "corridor" && family !== "recovery" && !fixedPlacement;
  const zoning = ["residential", "employment", "industry"].includes(family);
  el("layoutControls").hidden =
    !managed?.greenfield ||
    !areaState() ||
    directBuilding ||
    quickZone ||
    freeRoadDraft ||
    (!zoning &&
      !["transport", "research", "spaceport", "life_support"].includes(family));
  el("layoutSettingsTab").hidden = el("layoutControls").hidden;
  const terrainNeeds: Record<string, string> = {
    canal_city: "canals",
    archipelago: "archipelago",
    hillside_terraces: "hillside",
    canyon: "canyon",
    crater_habitat: "crater",
  };
  for (const option of (el("layoutStyle") as unknown as HTMLSelectElement)
    .options) {
    const needs = terrainNeeds[option.value];
    const disabled = needs
      ? !managed?.terrain || managed.urban?.survey !== needs
      : ["waterfront", "organic"].includes(option.value) && !managed?.terrain;
    if (option.disabled !== disabled) option.disabled = disabled;
  }
  const layoutDetails = !!el("layoutStyle").value;
  el("layoutDetailsTab").hidden = el("layoutControls").hidden || !layoutDetails;
  if (
    el("layoutControls").hidden &&
    ["layout", "layout-details"].includes(
      el("directiveForm").dataset.settingsPage ?? "plan",
    )
  )
    showPlanSettings("plan");
  else if (
    !layoutDetails &&
    el("directiveForm").dataset.settingsPage === "layout-details"
  )
    showPlanSettings("layout");
  el("layoutParameters").hidden = !layoutDetails;
  el("hybridFields").hidden = el("layoutStyle").value !== "hybrid";
  const parcelPlacement =
    zoning ||
    [
      "logistics",
      "service",
      "waste",
      "grade",
      "research",
      "spaceport",
      "life_support",
    ].includes(family);
  const streetPlacement =
    ["transport", "utility", "transit", "streetscape"].includes(family) ||
    (parcelPlacement && family !== "grade");
  el("projectTypePicker").hidden = directBuilding;
  el("directiveTargetField").hidden = !targetVisible || family === "transit";
  el("busIntervalField").hidden = family !== "transit";
  el("capacityTemplates").hidden = !targetVisible;
  el("densityField").hidden = !zoning || !!selectedArchitecture;
  el("densityLabel").textContent =
    family === "industry" ? "Factory height" : "Building density";
  el("densityHelp").textContent =
    family === "industry"
      ? "Each factory provides 24 jobs at any height."
      : "Higher density fits more capacity on each plot.";
  el("utilityField").hidden = family !== "utility" || !!selectedArchitecture;
  el("serviceField").hidden = family !== "service" || !!selectedArchitecture;
  el("busCapacityField").hidden = family !== "transit";
  el("privateGrowthField").hidden = !["residential", "employment"].includes(
    family,
  );
  el("reserveServiceField").hidden = !zoning;
  el("roadModeField").hidden = !(family === "transport" || zoning);
  el("draftRoads").hidden = !streetPlacement;
  el("draftZones").hidden = !parcelPlacement;
  el("draftTools").hidden =
    directBuilding || (!streetPlacement && !parcelPlacement);
  el("layoutSettingsTitle").hidden =
    directBuilding || (!streetPlacement && !parcelPlacement);
  el("clearTools").hidden =
    directBuilding || (!streetPlacement && !parcelPlacement);
  el("toolHint").hidden = !streetPlacement && !parcelPlacement;
  el("buildCategory").textContent = selectedArchitecture?.category ?? spec.category;
  el("buildTitle").textContent = selectedArchitecture?.name ?? spec.title;
  el("buildDescription").textContent = selectedArchitecture
    ? (architectureRole(selectedArchitecture)?.label ?? "") + " · One surveyed parcel"
    : spec.description;
  el("directiveTargetLabel").textContent =
    layoutContext.expansion === "demolition"
      ? "Vacant houses to clear"
      : spec.target;
  const preview = document.querySelector<HTMLImageElement>("#buildPreview")!;
  const image = selectedArchitecture ? architectureImage(selectedArchitecture.id) : buildImage(spec, density);
  preview.hidden = !image;
  if (image && preview.getAttribute("src") !== image) {
    preview.src = image;
    preview.alt = "Example " + spec.title.toLowerCase();
  }
  el("buildSymbol").hidden = !!image;
  if (!image) setUiIcon("buildSymbol", spec.icon ?? "zoning");
  const defaultTarget: Partial<Record<Family, number>> = {
    residential: 48,
    employment: 32,
    industry: 24,
    logistics: 24,
    repair: 5,
    grade: 6,
    corridor: 1,
    recovery: 100,
    research: 40,
    spaceport: 12,
    life_support: 12,
    transit: 120,
  };
  if (resetTarget)
    setSliderValue(el("directiveTarget"), defaultTarget[family] ?? spec.presets[1]);
  if (family === "transit" && document.activeElement !== el("busInterval"))
    setSliderValue(el("busInterval"), Number(el("directiveTarget").value) * 0.4);
  const key = [family, service, utility].join("/");
  if (renderedTemplateKey !== key) {
    renderedTemplateKey = key;
    el("templateChoices").replaceChildren(
      ...spec.presets.map((value, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "capacity-template";
        button.dataset.target = String(value);
        const label = document.createElement("strong");
        label.textContent = ["Small", "Standard", "Large"][index];
        if (family === "transit")
          label.textContent = ["Frequent", "Regular", "Infrequent"][index];
        if (family === "grade")
          label.textContent = ["Low", "Medium", "High"][index];
        const units = document.createElement("small");
        units.textContent =
          family === "transit"
            ? String(value * 0.4) + " min"
            : value.toLocaleString() + " " + spec.unit;
        button.append(label, units);
        button.onclick = () => {
          setSliderValue(el("directiveTarget"), String(value));
          el("directiveTarget").dispatchEvent(new Event("input"));
        };
        return button;
      }),
    );
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "#templateChoices button",
  ))
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.target === el("directiveTarget").value),
    );
  if (quickZone) {
    const brushPreview =
      document.querySelector<HTMLImageElement>("#brushPreview")!;
    if (brushPreview.getAttribute("src") !== image) brushPreview.src = image;
    el("brushPanelTitle").textContent =
      spec.title +
      " · " +
      (density === 1 ? "Low" : density === 2 ? "Medium" : "High");
    const perPlot =
      family === "industry" ? 24 : (family === "residential" ? 6 : 8) * density;
    el("brushPanelCapacity").textContent =
      perPlot + " " + spec.unit + " per plot";
  }
}
el("directiveFamily").onchange = () => {
  const family = el("directiveFamily").value as Family;
  if (el("directiveForm").dataset.settingsPage === "type")
    showPlanSettings("plan");
  if (!["residential", "employment"].includes(family))
    el("privateGrowth").checked = false;
  if (!["residential", "employment", "industry"].includes(family))
    el("reserveService").checked = false;
  if (!["residential", "employment", "industry", "transport"].includes(family))
    setOptionValue(el("directiveRoadMode"), "0");
  activeCategory = categoryForFamily(family);
  setOptionValue(el("directiveDensity"), "2");
  renderBuildConfiguration(true);
  refreshManagement();
};
el("directiveService").onchange = () => renderBuildConfiguration(true);
el("directiveUtility").onchange = () => renderBuildConfiguration(true);
el("directiveDensity").onchange = () => renderBuildConfiguration();
el("busInterval").onchange = () => {
  setSliderValue(el("directiveTarget"), Math.round(Number(el("busInterval").value) * 2.5));
  renderBuildConfiguration();
};
el("directiveTarget").addEventListener("input", () =>
  renderBuildConfiguration(),
);
const layoutFamilies: [string, string[]][] = [
  [
    "Core urban patterns",
    [
      "classic_grid",
      "cross",
      "bagua",
      "ring_radial",
      "diagonal_boulevards",
      "hexagonal_honeycomb",
      "linear_transit_spine",
      "waterfront",
      "organic",
      "garden_city",
      "polycentric",
      "hybrid",
    ],
  ],
  [
    "Geometric tessellations",
    [
      "rotated_diamond_grid",
      "triangular_mesh",
      "staggered_brick_grid",
      "superblocks",
      "herringbone",
      "octagon_square_lattice",
    ],
  ],
  [
    "Monumental and symmetrical",
    [
      "concentric_squares",
      "star_citadel",
      "radial_fan",
      "spiral_boulevard",
      "rotational_pinwheel",
      "twin_rings",
    ],
  ],
  [
    "Corridor and branching",
    [
      "trident_avenues",
      "fishbone",
      "ladder_avenues",
      "crescent",
      "green_finger",
      "braided_corridors",
    ],
  ],
  [
    "Terrain and planetary",
    [
      "canal_city",
      "archipelago",
      "hillside_terraces",
      "canyon",
      "crater_habitat",
      "spaceport_industrial_spine",
    ],
  ],
];
for (const [label, values] of layoutFamilies) {
  const group = document.createElement("optgroup");
  group.label = label;
  if (label === "Core urban patterns") {
    const first = (el("layoutStyle") as unknown as HTMLSelectElement)
      .options[0];
    if (first?.value === "") group.append(first);
  }
  for (const value of values) {
    const name = layoutStyles.find(([style]) => style === value)?.[1] ?? value;
    group.append(new Option(name, value));
  }
  el("layoutStyle").append(group);
}
for (const [index, [value, name]] of layoutStyles.entries()) {
  if (index < 27) {
    (el("hybridFirst") as unknown as HTMLSelectElement).add(
      new Option(name, value),
    );
    (el("hybridSecond") as unknown as HTMLSelectElement).add(
      new Option(name, value),
    );
  }
}
setOptionValue(el("hybridFirst"), "bagua");
setOptionValue(el("hybridSecond"), "classic_grid");
el("layoutStyle").onchange = () => {
  if (el("layoutStyle").value && draftRoads.length) {
    setOptionValue(el("layoutStyle"), "");
    notice("Clear the manual road draft before generating a layout.");
  }
  renderBuildConfiguration();
};
function openSuggestedLayout(
  suggestion: ExpansionSuggestion,
  family: Family = "residential",
) {
  const area = suggestion.area;
  const index = state.planning.areas.findIndex((a) => a.id === area.id);
  if (index >= 0) state.planning.areas[index] = area;
  else state.planning.areas.push(area);
  selectArea(area.id);
  chooseDirective(family);
  if (
    (family === "transport" &&
      suggestion.settings.expansion === "redevelopment") ||
    suggestion.settings.expansion === "demolition"
  )
    setSliderValue(el("directiveTarget"), "1");
  layoutContext = { ...suggestion.settings };
  setOptionValue(el("layoutStyle"), suggestion.settings.style);
  setOptionValue(el("layoutBlockSize"), String(suggestion.settings.block_size));
  setOptionValue(el("layoutRotation"), String(suggestion.settings.rotation));
  setSliderValue(el("layoutSeed"), String(suggestion.settings.seed));
  if (suggestion.settings.hybrid) {
    setOptionValue(el("hybridFirst"), suggestion.settings.hybrid[0]);
    setOptionValue(el("hybridSecond"), suggestion.settings.hybrid[1]);
  }
  renderBuildConfiguration();
  showPlanSettings("layout");
  draw();
}
function renderMasterPlans() {
  const entries = managed?.urban?.future ?? [];
  const key = JSON.stringify([
    managed?.id,
    entries.map((p) => [
      p.id,
      p.area.name,
      p.settings.style,
      p.reserved.length,
    ]),
  ]);
  if (key === masterViewKey) return;
  masterViewKey = key;
  const root = el("urbanMasterEntries");
  root.replaceChildren(
    ...entries.map((entry) => {
      const item = document.createElement("article");
      const title = document.createElement("strong");
      title.textContent = entry.area.name;
      const description = document.createElement("small");
      description.textContent = `${layoutStyles.find(([style]) => style === entry.settings.style)?.[1] ?? entry.settings.style} · ${entry.reserved.length} reserved plots`;
      const edit = document.createElement("button");
      edit.type = "button";
      edit.id = `master-review-${entry.id}`;
      edit.textContent = "Review layout";
      edit.onclick = () => {
        if (!busy)
          openSuggestedLayout(
            {
              area: entry.area,
              settings: { ...entry.settings, master: entry.id },
            },
            entry.family,
          );
      };
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Release plan";
      remove.onclick = () => removeMasterPlan(entry);
      item.append(title, description, edit, remove);
      return item;
    }),
  );
  if (!entries.length) root.textContent = "No future plans saved";
}
function removeMasterPlan(entry: MasterEntry) {
  if (!managed || busy) return;
  busy = true;
  void population
    .command<ManagedCity>({
      command: "remove_master_plan",
      id: entry.id,
      revision: managed.revision,
    })
    .then((city) => {
      managed = city;
      refreshManagement();
      draw();
    })
    .catch((error) => notice(String(error)))
    .finally(() => {
      busy = false;
    });
}
on("surveyExpansion", () => {
  expansionFocused = true;
  const source = areaState();
  if (!managed || !source || busy) return;
  const reportFailure = beginUrbanAdviceRequest();
  busy = true;
  void population
    .command<ExpansionSuggestion>({
      command: "survey_expansion",
      source,
      mode:
        el("expansionMode").value === "road_redevelopment"
          ? "redevelopment"
          : el("expansionMode").value,
      direction: el("expansionDirection").value,
      extent: Number(el("expansionExtent").value),
    })
    .then((suggestion) => {
      busy = false;
      openSuggestedLayout(
        suggestion,
        el("expansionMode").value === "road_redevelopment"
          ? "transport"
          : "residential",
      );
    })
    .catch((error) => {
      reportFailure(error);
      notice(String(error));
    })
    .finally(() => {
      busy = false;
    });
});
el("showMasterPlan").onchange = () => {
  updateProjectOverlay();
  draw();
};
on("saveMasterPlan", () => {
  const candidate = layoutCandidates[selectedLayout];
  if (!managed || !candidate || !layoutRequest || busy) return;
  const reportFailure = beginUrbanAdviceRequest();
  busy = true;
  void population
    .command<ManagedCity>({
      command: "save_master_plan",
      ...layoutRequest,
      candidate,
      reserve: el("reserveFutureLand").checked,
    })
    .then((city) => {
      managed = city;
      clearProjectDraft();
      panelView = "district";
      expansionFocused = true;
      refreshManagement();
      draw();
    })
    .catch((error) => {
      reportFailure(error);
      notice(String(error));
    })
    .finally(() => {
      busy = false;
    });
});
async function assessProject(directive: Directive, settings?: LayoutSettings, preferredSeed?: number) {
  if (settings) {
    const candidates = await population.command<LayoutCandidate[]>({ command: "generate_layout", directive, settings });
    layoutCandidates = candidates;
    selectedLayout = Math.max(0, candidates.findIndex(candidate => candidate.seed === preferredSeed));
    layoutRequest = { directive, settings };
    return candidates[selectedLayout].proposal;
  }
  const assessment = await population.command<Proposal>({ command: "assess", directive });
  layoutCandidates = [];
  selectedLayout = 0;
  layoutRequest = undefined;
  return assessment;
}
on("assessDirective", () => {
  const area = freeRoadDraft ? freePlacementArea : areaState();
  if (!area || busy || el("directiveBudget").disabled) return;
  if (freeRoadDraft && !draftRoads.length) {
    notice("Draw at least one street alignment on the map.");
    return;
  }
  if (el("directiveFamily").value === "transit") {
    if (!el("busInterval").reportValidity()) return;
    setSliderValue(el("directiveTarget"), Math.round(Number(el("busInterval").value) * 2.5));
  }
  const autoAssessment = advisorAutoDispatching;
  if (autoAssessment) advisorAutoRetries = 0;
  const directive: Directive = {
    area,
    family: el("directiveFamily").value as Family,
    target: Number(el("directiveTarget").value),
    private_growth: el("directiveFamily").value === "streetscape" ? false : el("privateGrowth").checked,
    service: el("directiveService").value as ServiceKind,
    bus_capacity: Number(el("busCapacity").value),
    utility:
      el("directiveUtility").value === "both"
        ? null
        : (el("directiveUtility").value as "power" | "water"),
    starter_jobs: el("starterJobsField").hidden
      ? 0
      : Number(el("starterJobs").value),
    levels: el("directiveFamily").value === "streetscape" ? finishTier(managed?.strategy.stage) + 1 : Number(el("directiveDensity").value),
    budget: Number(el("directiveBudget").value),
    priority: Number(el("directivePriority").value),
    reserve_service: el("directiveFamily").value === "streetscape" ? false : el("reserveService").checked,
    zone: draftZone,
    roads: draftRoads,
    road_mode: Number(el("directiveRoadMode").value),
  };
  const reportFailure = beginUrbanAdviceRequest();
  busy = true;
  activeDraftTool = null;
  reviewResume = !state.paused;
  if (reviewResume) {
    state.paused = true;
    population.pause(true);
  }
  const style = el("layoutControls").hidden ? "" : el("layoutStyle").value;
  const settings: LayoutSettings = {
    ...layoutContext,
    style,
    seed: Number(el("layoutSeed").value),
    block_size: Number(el("layoutBlockSize").value),
    rotation: Number(el("layoutRotation").value),
    variants: 3,
    hybrid:
      style === "hybrid"
        ? [el("hybridFirst").value, el("hybridSecond").value]
        : undefined,
  };
  if (
    layoutContext.master &&
    settings.style === layoutContext.style &&
    settings.seed === layoutContext.seed &&
    settings.block_size === layoutContext.block_size &&
    settings.rotation === layoutContext.rotation &&
    JSON.stringify(settings.hybrid ?? null) ===
      JSON.stringify(layoutContext.hybrid ?? null)
  ) {
    settings.variants = 1;
  } else if (
    settings.style !== layoutContext.style ||
    settings.seed !== layoutContext.seed
  ) {
    settings.selected_seed = undefined;
  }
  void assessProject(directive, style ? settings : undefined)
    .then((value) => {
      proposal = value;
      proposalError = undefined;
      advisorAutoProposal = autoAssessment ? value : undefined;
      renderProposal();
    })
    .catch((error) => {
      reportFailure(error);
      resumeReview();
      refreshManagement();
      notice(String(error));
    })
    .finally(() => {
      busy = false;
      if (autoAssessment) finishAdvisorAutoAction();
    });
});
on("reviseProposal", () => {
  urbanAdviceFailure = undefined;
  proposal = undefined;
  proposalError = undefined;
  layoutCandidates = [];
  selectedLayout = 0;
  layoutRequest = undefined;
  resumeReview();
  refreshManagement();
  draw();
});
function resolveAutoProposal() {
  if (!managed || !proposal || proposal !== advisorAutoProposal || busy) return;
  if (advisorAutoRetries < 3) {
    advisorAutoRetries++;
    const feasible = layoutCandidates.findIndex(candidate => canAutoApprove(managed!, candidate.proposal));
    if (feasible >= 0) {
      selectedLayout = feasible;
      proposal = advisorAutoProposal = layoutCandidates[feasible].proposal;
      proposalError = undefined;
      renderProposal();
      return;
    }
    if (!el("refreshProposal").hidden || !el("useAvailableBudget").hidden) {
      void reassessProposal(true);
      return;
    }
    if (automaticFundingPolicy(managed, proposal)) {
      void reassessProposal(true, undefined, true);
      return;
    }
    const directive = layoutRequest?.directive ?? proposal.directive;
    if (directive.target > 1 && (proposal.cost > availableFunds() ||
        (proposal.capacity > 0 && proposal.capacity < directive.target))) {
      const target = Math.max(1, Math.min(Math.floor(directive.target / 2), proposal.capacity || directive.target));
      void reassessProposal(true, target);
      return;
    }
  }
  // Release review pause and let income, deliveries and other districts make
  // progress. Do not repeatedly assess the same blocked investment every frame.
  advisorAutoFailures.set(autoIntent(managed, proposal.directive), (population.latest?.tick ?? 0) + 7200);
  if (noAutomaticPlacement(proposal)) {
    const intent = autoIntent(managed, proposal.directive);
    const day = Math.floor((population.latest?.tick ?? 0) / 3600);
    if (advisorAutoSurveyedIntent === intent)
      advisorAutoDistrictFailures.record(intent, proposal.directive.area, size, day);
    else advisorAutoPlacementFailures.set(intent, automaticPlacementState(managed));
  }
  notice("PEXI postponed a blocked project. It will reconsider after the city advances.");
  clearProjectDraft();
  openPlanningView("district");
}

async function reassessProposal(useAvailable: boolean, target?: number, adjustAllocation = false) {
  if (!proposal || busy) return;
  const directive = layoutRequest?.directive ?? proposal.directive;
  const settings = layoutRequest?.settings;
  const seed = layoutCandidates[selectedLayout]?.seed;
  const auto = proposal === advisorAutoProposal;
  const automatic = advisorAutoDispatching;
  busy = true;
  try {
    managed = await population.command<ManagedCity>({ command: "ui_state" });
    if (automatic && !advisorAutoEnabled) return;
    if (adjustAllocation) {
      const policy = automaticFundingPolicy(managed, proposal);
      if (policy) managed = await population.command<ManagedCity>({ command: "policy", revision: managed.revision, policy });
    }
    if (useAvailable) directiveBudgetLimit = undefined;
    refreshDirectiveBudget();
    const budget = Math.max(1, el("directiveBudget").valueAsNumber);
    const updated = await assessProject({ ...directive, budget,
      target: target ?? directive.target,
      starter_jobs: target === undefined ? directive.starter_jobs : Math.min(directive.starter_jobs, Math.floor(target * 2 / 3)),
    }, settings, seed);
    proposal = updated;
    proposalError = undefined;
    advisorAutoProposal = auto ? updated : undefined;
    renderProposal();
  } catch (error) {
    proposalError = String(error);
    renderProposalStatus();
    notice(proposalError);
  } finally {
    busy = false;
    if (automatic) finishAdvisorAutoAction();
  }
}
on("useAvailableBudget", () => { void reassessProposal(true); });
on("refreshProposal", () => { void reassessProposal(false); });
on("approveProposal", () => {
  if (!proposal || busy || el("approveProposal").disabled) return;
  const autoAction = advisorAutoDispatching;
  const reportFailure = beginUrbanAdviceRequest();
  busy = true;
  const candidate = layoutCandidates[selectedLayout];
  const approval =
    candidate && layoutRequest
      ? { command: "approve_layout", ...layoutRequest, candidate }
      : { command: "approve", proposal };
  void (async () => {
    if (autoAction) {
      const fresh = await population.command<ManagedCity>({ command: "ui_state" });
      managed = fresh;
      if (!advisorAutoEnabled) return;
      if (!proposal || !canAutoApprove(fresh, proposal)) {
        throw Error("PEXI funding or city state changed. Refresh the assessment before approval.");
      }
    }
    return population.command<ManagedCity>(approval);
  })()
    .then((city) => {
      if (!city) return;
      managed = city;
      if (
        proposal?.directive.area.id === freePlacementArea.id &&
        !state.planning.areas.some((a) => a.id === freePlacementArea.id)
      ) {
        state.planning.areas.push(freePlacementArea);
        updateAreas();
      }
      clearProjectDraft();
      portfolioOpen = true;
      refreshManagement();
      draw();
    })
    .catch((error) => {
      reportFailure(error);
      proposalError = String(error);
      renderProposalStatus();
      notice(proposalError);
    })
    .finally(() => {
      busy = false;
      if (autoAction) finishAdvisorAutoAction();
    });
});
on("planPortfolio", () => {
  financeOpen = false;
  impactOpen = false;
  portfolioOpen = !portfolioOpen;
  logisticsOpen = utilityOpen = transitOpen = servicesOpen = false;
  refreshManagement();
  draw();
});
function renderImpact() {
  const area = areaState();
  if (!area || !observed) return;
  const baseline = managed?.plans.find(
    (p) => p.directive.area.id === area.id,
  )?.baseline;
  const rows: [string, keyof Metrics, string][] = [
    ["Residents", "residents", "staff"],
    ["Homes", "housing", "home"],
    ["Occupied homes", "occupied", "home"],
    ["Jobs", "jobs", "jobs"],
    ["Filled jobs", "filled_jobs", "jobs"],
    ["Accessible jobs", "accessible_jobs", "transport"],
    ["Completed commutes", "trips", "bus"],
    ["Students", "students", "staff"],
    ["School capacity", "school_capacity", "education"],
    ["School visits", "school_visits", "education"],
    ["Clinic visits", "clinic_visits", "services"],
    ["Average skill", "average_skill", "education"],
    ["Health", "average_health", "health"],
    ["Satisfaction", "satisfaction", "satisfaction"],
    ["Noise", "noise", "noise"],
    ["Land value", "land_value", "treasury"],
  ];
  const metrics: MetricCard[] = rows.map(([label, key, icon]) => [
    label,
    baseline
      ? `${baseline[key].toLocaleString()} → ${observed![key].toLocaleString()}`
      : observed![key].toLocaleString(),
    icon,
  ]);
  metrics.push([
    "Average commute",
    observed.trips
      ? (((observed.travel_ticks / observed.trips) * 1440) / 3600).toFixed(1) +
        " min"
      : "—",
    "clock",
  ]);
  renderMetricCards("impactMetrics", metrics);
}
async function queryArea() {
  const area = areaState();
  if (!area || !managed?.founded) return;
  try {
    const result = await population.command<Metrics>({
      command: "query",
      area,
    });
    if (areaState()?.id === area.id) {
      observed = result;
      showAreaMetrics();
      renderImpact();
      renderServices();
    }
  } catch (error) {
    notice(String(error));
  }
}
let lastVacancyDay = "";
// A seriously deteriorated empty residential or employment parcel uses a
// visibly dark, unlit finish. The occupancy count comes from the active worker.
async function refreshVacancyVisuals() {
  if (!managed?.founded || !managed.sites.some(site => [0,1,3,5].includes(site.kind) && site.condition < 40)) return;
  const city = managed.id;
  const day = Math.floor((population.latest?.tick ?? 0) / 3600);
  const key = city + "/" + day;
  if (key === lastVacancyDay) return;
  const counts = await population.lotCounts();
  if (managed?.id !== city || !planningMode) return;
  lastVacancyDay = key;
  for (const [id, site] of managed.sites.entries()) {
    const vacancy = site.condition < 40 && [0,1,3,5].includes(site.kind) &&
      counts[id * 2 + ([0,5].includes(site.kind) ? 0 : 1)] === 0 ? true : undefined;
    const lot = state.lots[id];
    if (lot.visualVacant === vacancy) continue;
    state.lots[id] = {...lot, visualVacant: vacancy};
    tiles.remove(id);
  }
}
async function pollManagement() {
  if (
    !planningMode ||
    !managed ||
    querying ||
    (!criticalRefresh && (performance.now() - lastManagementPoll < 250 ||
      (population.latest?.tick ?? 0) - lastManagementTick < 60))
  )
    return;
  querying = true;
  lastManagementPoll = performance.now();
  lastManagementTick = population.latest?.tick ?? 0;
  try {
    const summary = await population.command<{
      revision: number;
      treasury: number;
    }>({ command: "summary" });
    if (
      !managed ||
      criticalRefresh || summary.revision !== managed.revision ||
      summary.treasury !== managed.treasury
    ) {
      managed = await population.command<ManagedCity>({ command: "ui_state" });
      criticalRefresh = false;
      refreshManagement();
    }
    eventCenter.update(managed, areaState(), population.latest?.tick ?? 0, planningMode && state.mapScale === "city", activeProfile?.profile.rules?.events.disasters !== false);
    await refreshVacancyVisuals();
    await queryArea();
    if (el("dataLayer").value !== "none") {
      selectedCounts = await population.lotCounts();
      updateMetricLayer();
    }
    if (state.paused) draw();
  } catch (error) {
    notice(String(error));
  } finally {
    querying = false;
  }
}
on("showImpact", () => {
  financeOpen = false;
  impactOpen = true;
  portfolioOpen =
    logisticsOpen =
    utilityOpen =
    transitOpen =
    servicesOpen =
      false;
  refreshManagement();
  void queryArea();
});
on("backToDirective", () => openPlanningView("build"));
on("followResident", () => el("follow").click());
function setSimulationRate(rate: 0 | 1 | 2 | 4, automatic = false) {
  if (proposal || (busy && reviewResume)) return;
  emergencyPaused = false;
  if (!automatic) advisorAutoManualSpeed = true;
  if (rate) gameSpeed = rate;
  state.paused = rate === 0;
  applyGameSpeed();
  population.pause(state.paused);
  if (planningMode) renderFirstCityGuide();
  draw();
  setUiIcon("playIcon", state.paused ? "play" : "pause");
  queueProfileSave();
}
el("nextDay").onclick = async () => {
  if (busy || proposal || !managed?.founded) return;
  emergencyPaused = false;
  advisorAutoManualSpeed = true;
  busy = true;
  el("nextDay").disabled = true;
  el("nextDayText").textContent = "Advancing…";
  state.paused = true;
  population.pause(true);
  try {
    await population.advanceDay();
    if (campaign && state.mapScale !== "city") {
      campaign = await population.command<Campaign>({
        command: "campaign_state",
      });
      renderRegion();
    }
    managed = await population.command<ManagedCity>({ command: "ui_state" });
    refreshManagement();
    await queryArea();
    draw();
  } catch (error) {
    notice(String(error));
  } finally {
    busy = false;
    el("nextDay").disabled = false;
    el("nextDayText").textContent = "Skip day";
  }
};

let draft: Point[] = [];
let drawing = false;
let selectedCounts: Uint32Array | undefined;
let labels: {
  id: string;
  element: HTMLButtonElement;
  caption: HTMLSpanElement;
  x: number;
  z: number;
}[] = [];
const areaState = () =>
  state.planning.areas.find((a) => a.id === state.planning.selected);
function clampPoint([x, z]: Point): Point {
  const low = (1 - size / 2) * pitch,
    high = low + size * pitch;
  return [T.MathUtils.clamp(x, low, high), T.MathUtils.clamp(z, low, high)];
}
function groundAt(x: number, y: number) {
  const ray = new T.Raycaster();
  ray.setFromCamera(
    new T.Vector2((2 * x) / innerWidth - 1, 1 - (2 * y) / innerHeight),
    cam,
  );
  const point = ray.ray.intersectPlane(
    new T.Plane(new T.Vector3(0, 1, 0), -1.17),
    new T.Vector3(),
  );
  return point ? ([point.x, point.z] as Point) : undefined;
}
function updateBoundary() {
  areaOverlay.set(
    el("showBoundary").checked &&
      !quickZone &&
      !directBuilding &&
      !freeRoadDraft
      ? drawing || draft.length
        ? draft
        : areaState()?.polygon
      : undefined,
    !!draft.length,
  );
}
function updateDraft() {
  el("draftControls").hidden = !drawing && !draft.length;
  el("confirmArea").disabled = !validPolygon(draft);
  el("draftHint").textContent = drawing
    ? `${draft.length} points · click map to add`
    : "Review captured boundary";
}
function cancelDraft() {
  draft = [];
  drawing = false;
  if (planningMode) {
    updateDraft();
    updateBoundary();
    draw();
  }
}
function selectArea(id: string | null) {
  selectedMaintenanceRange = undefined;
  maintenanceCoverage = undefined;
  expansionFocused = false;
  financeOpen = false;
  state.planning.selected = id;
  observed = undefined;
  impactOpen = false;
  clearProjectDraft();
  portfolioOpen = false;
  logisticsOpen = utilityOpen = transitOpen = servicesOpen = false;
  draft = [];
  drawing = false;
  updateAreas();
  draw();
}
function updateAreas() {
  const select = el("areaPicker") as unknown as HTMLSelectElement;
  select.replaceChildren(new Option("No district", ""));
  el("placeLabels").replaceChildren();
  labels = state.planning.areas.map((area) => {
    const option = new Option(area.name, area.id);
    option.dataset.summary = `${areaLots(area, size).length} plots · Planning district`;
    select.add(option);
    const element = document.createElement("button");
    const caption = document.createElement("span");
    caption.textContent = area.name;
    element.append(makeUiIcon("map"), caption);
    element.onclick = () => {
      if (!panelCollapsed) selectArea(area.id);
    };
    el("placeLabels").append(element);
    const x =
      area.polygon.reduce((sum, p) => sum + p[0], 0) / area.polygon.length;
    const z =
      area.polygon.reduce((sum, p) => sum + p[1], 0) / area.polygon.length;
    return { id: area.id, element, caption, x, z };
  });
  setOptionValue(select, state.planning.selected ?? "");
  updateDraft();
  updateBoundary();
  showAreaMetrics();
  refreshManagement();
  void queryArea();
  if (planningMode)
    void population
      .lotCounts()
      .then((counts) => {
        selectedCounts = counts;
        showAreaMetrics();
        updateMetricLayer();
      })
      .catch(() => {});
}
function showAreaMetrics() {
  const area = areaState();
  el("areaTitle").textContent =
    area?.name ??
    (state.planning.undeveloped
      ? "Establish a settlement"
      : "Explore the city");
  el("areaMode").textContent = managed?.founded ? "DISTRICT" : "TERRAIN SURVEY";
  const metrics = area
    ? areaMetrics(area, size, state.lots, selectedCounts)
    : undefined;
  const values: MetricCard[] =
    observed && area
      ? [
          ["Residents", observed.residents, "staff"],
          ["Occupied homes", observed.occupied, "home"],
          [
            "Available homes",
            Math.max(0, observed.housing - observed.occupied),
            "home",
          ],
          [
            "Open jobs",
            Math.max(0, observed.jobs - observed.filled_jobs),
            "jobs",
          ],
        ]
      : metrics
        ? [
            ["Residents", metrics.residents, "staff"],
            ["Work assignments", metrics.jobs, "jobs"],
            ["Residential plots", metrics.residential, "zoning"],
            ["Vacant plots", metrics.undeveloped, "vacant"],
          ]
        : [
            ["Residents", population.count, "staff"],
            ["Survey plots", size * size, "map"],
          ];
  renderMetricCards("areaMetrics", values);
  el("planningHint").textContent = area
    ? "The teal boundary marks the selected land."
    : "Select a place on the map, or draw a new planning area.";
}
function hideBuildingStatusTooltip() {
  statusTooltipAnchor?.removeAttribute("aria-describedby");
  statusTooltipAnchor = undefined;
  el("buildingStatusTooltip").hidden = true;
}

function refreshBuildingStatusTooltip() {
  const anchor = statusTooltipAnchor;
  if (!anchor) return;
  const tooltip = el("buildingStatusTooltip");
  const label = anchor.closest<HTMLElement>(".building-status");
  const issues = statusIssues.get(Number(label?.dataset.site));
  if (!anchor.isConnected || !issues || el("buildingStatusLabels").hidden) {
    hideBuildingStatusTooltip();
    return;
  }
  const index = Number(anchor.dataset.issueIndex);
  const selectedIssues =
    anchor.dataset.issue === "more"
      ? issues.slice(3)
      : issues.slice(index, index + 1);
  if (!selectedIssues.length) {
    hideBuildingStatusTooltip();
    return;
  }
  const content = JSON.stringify(selectedIssues);
  if (tooltip.dataset.content !== content) {
    tooltip.dataset.content = content;
    tooltip.replaceChildren(
      ...selectedIssues.map((issue) => {
        const item = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = issue.message;
        const remedyLabel = document.createElement("small");
        remedyLabel.textContent = "How to fix";
        const remedy = document.createElement("p");
        remedy.textContent = issue.remedy;
        item.append(title, remedyLabel, remedy);
        return item;
      }),
    );
  }
  tooltip.hidden = false;
  const bounds = anchor.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = tooltip;
  const rightEdge = innerWidth - width - 10;
  const leftEdge = Math.min(
    rightEdge,
    !panelCollapsed && innerWidth > 760
      ? el("planningPanel").getBoundingClientRect().right + 10
      : 10,
  );
  const above = bounds.top - height - 8;
  let left = bounds.left + bounds.width / 2 - width / 2;
  let top = above;
  if (above < 64) {
    // Near the top of the screen, keep the building visible beside the tooltip.
    const group = label?.getBoundingClientRect() ?? bounds;
    if (group.right + 8 <= rightEdge) {
      left = group.right + 8;
      top = bounds.top;
    } else if (group.left - width - 8 >= leftEdge) {
      left = group.left - width - 8;
      top = bounds.top;
    } else {
      top = bounds.bottom + 8;
    }
  }
  tooltip.style.left = Math.max(leftEdge, Math.min(left, rightEdge)) + "px";
  tooltip.style.top =
    Math.max(64, Math.min(top, innerHeight - height - 10)) + "px";
}

function showBuildingStatusTooltip(anchor: HTMLButtonElement) {
  if (statusTooltipAnchor !== anchor) hideBuildingStatusTooltip();
  statusTooltipAnchor = anchor;
  anchor.setAttribute("aria-describedby", "buildingStatusTooltip");
  refreshBuildingStatusTooltip();
}

const buildingStatusIcons: Record<BuildingIssue["kind"], string> = {
  power: "utilities",
  water: "water",
  road: "road",
  staff: "staff",
  repair: "repair",
  flood: "recovery",
  goods: "logistics",
  waste: "safety",
  construction: "construction",
};

function makeBuildingStatusButton(
  issue: BuildingIssue | undefined,
  index: number,
) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.issue = issue?.kind ?? "more";
  button.dataset.issueIndex = String(index);
  if (issue) button.append(makeUiIcon(buildingStatusIcons[issue.kind]));
  button.onpointerenter = button.onfocus = () =>
    showBuildingStatusTooltip(button);
  button.onpointerleave = button.onblur = () => {
    if (statusTooltipAnchor === button) hideBuildingStatusTooltip();
  };
  return button;
}

function updateBuildingStatuses() {
  const layer = el("buildingStatusLabels");
  layer.hidden = !planningMode || !managed?.founded;
  const city = managed;
  if (!city?.founded || !planningMode) {
    hideBuildingStatusTooltip();
    return;
  }
  if (statusCity !== city) {
    statusCity = city;
    statusIssues = buildingIssues(city, size);
  }
  const visible = new Set<number>();
  const panelEdge =
    !panelCollapsed && innerWidth > 760
      ? el("planningPanel").offsetWidth + 25
      : 20;
  const projection = new T.Vector3();
  cam.updateMatrixWorld();
  for (const [site, issues] of statusIssues) {
    const [a, b] = coords(site, size);
    const x = (a + 0.5) * pitch,
      z = (b + 0.5) * pitch;
    const mesh = tiles.active.get(site);
    if (city.sites[site]?.kind >= 0 && !mesh) continue;
    let height = 5;
    if (mesh) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      height = (mesh.geometry.boundingBox?.max.y ?? 8) + 5;
    }
    projection.set(x, height, z).project(cam);
    const sx = ((projection.x + 1) * innerWidth) / 2,
      sy = ((1 - projection.y) * innerHeight) / 2;
    if (
      sx < panelEdge ||
      sx > innerWidth - 25 ||
      sy < 70 ||
      sy > innerHeight - 72
    )
      continue;
    if (visible.size >= 180) break;
    visible.add(site);
    let label = statusLabels.get(site);
    if (!label) {
      label = document.createElement("div");
      label.className = "building-status";
      label.dataset.site = String(site);
      label.setAttribute("role", "group");
      statusLabels.set(site, label);
      layer.append(label);
    }
    const description = issues.map((issue) => issue.message).join(" · ");
    const signature = issues.map((issue) => issue.kind).join("/");
    if (label.dataset.signature !== signature) {
      label.dataset.signature = signature;
      label.replaceChildren(
        ...issues.slice(0, 3).map(makeBuildingStatusButton),
      );
      if (issues.length > 3)
        label.append(makeBuildingStatusButton(undefined, 3));
    }
    if (label.getAttribute("aria-label") !== description) {
      label.setAttribute("aria-label", description);
      const buttons = label.querySelectorAll("button");
      issues.slice(0, 3).forEach((issue, i) => {
        buttons[i].setAttribute("aria-label", issue.message);
      });
      if (issues.length > 3) {
        const more = buttons[3];
        more.textContent = "+" + (issues.length - 3);
        more.setAttribute(
          "aria-label",
          issues
            .slice(3)
            .map((issue) => issue.message)
            .join(" · "),
        );
      }
    }
    label.style.left = sx + "px";
    label.style.top = sy + "px";
  }
  for (const [id, label] of statusLabels)
    if (!visible.has(id)) {
      label.remove();
      statusLabels.delete(id);
    }
  refreshBuildingStatusTooltip();
}
function updatePlanningView() {
  const tick = population.latest?.tick ?? 0;
  const days = Math.floor(tick / 3600);
  const minutes = Math.floor(((tick % 3600) * 1440) / 3600);
  el("clockTimeValue").textContent =
    `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  el("calendarYear").textContent = String(Math.floor(days / 365) + 1);
  el("calendarDay").textContent = String((days % 365) + 1);
  el("cityResidentsValue").textContent =
    (population.latest?.count ?? population.count).toLocaleString();
  setUiIcon("planPauseIcon", state.paused ? "play" : "pause");
  const rate = state.paused ? 0 : gameSpeed;
  el("planPause").dataset.rate = String(rate);
  el("planPauseText").textContent = rate ? `${rate}×` : "Pause";
  el("planPause").setAttribute("aria-label", `Simulation ${rate ? `${rate}×` : "paused"} · Click to change speed`);
  const occupiedLabels: [number, number][] = [];
  for (const { id, element, caption, x, z } of labels
    .slice()
    .sort(
      (a, b) =>
        Number(b.id === state.planning.selected) -
        Number(a.id === state.planning.selected),
    )) {
    const p = new T.Vector3(x, 12, z).project(cam);
    const screenX = ((p.x + 1) * innerWidth) / 2,
      screenY = ((1 - p.y) * innerHeight) / 2;
    element.hidden =
      !el("showLabels").checked ||
      screenX <
        (innerWidth > 760 ? el("planningPanel").offsetWidth + 36 : 30) ||
      screenX > innerWidth - 65 ||
      screenY < 75 ||
      screenY > innerHeight - 70 ||
      occupiedLabels.some(
        ([x, y]) => Math.abs(screenX - x) < 145 && Math.abs(screenY - y) < 36,
      );
    if (!element.hidden) occupiedLabels.push([screenX, screenY]);
    element.style.left = screenX + "px";
    element.style.top = screenY + "px";
    element.classList.toggle("active", id === state.planning.selected);
    const area = state.planning.areas.find((a) => a.id === id);
    const plans =
      managed?.plans.filter(
        (p) =>
          p.directive.area.id === id &&
          p.projects.some(
            (project) => !["complete", "cancelled"].includes(project.status),
          ),
      ) ?? [];
    const total = plans.flatMap((plan) => plan.projects);
    const progress = total.length
      ? Math.round(
          (total.filter((p) => p.status === "complete").length / total.length) *
            100,
        )
      : 0;
    if (area) {
      const text =
        area.name +
        ((portfolioOpen || financeOpen) && total.length
          ? " · " + progress + "%"
          : "");
      if (caption.textContent !== text) caption.textContent = text;
    }
  }
}
function syncPlanningMode() {
  applyGameSpeed();
  document.body.classList.toggle("planning", planningMode);
  const autosaveStatus = el("autosaveStatus");
  if (planningMode) el("locationMenu").after(autosaveStatus);
  else el("sandboxTitle").append(autosaveStatus);
  for (const id of [
    "planningBar",
    "planningRail",
    "planningPanel",
    "placeLabels",
  ])
    el(id).hidden = !planningMode;
  el("planningPanel").hidden = !planningMode || panelCollapsed;
  el("planningEntry").hidden = planningMode;
  el("organicLink").hidden = !!managed?.terrain;
  el("showTraffic").disabled =
    state.planning.undeveloped && !managed?.serviced.length;
  el("planRoads").disabled = !managed?.founded;
  updateLocationTitle();
}
el("areaPicker").onchange = () => selectArea(el("areaPicker").value || null);
on("captureArea", () => {
  drawing = false;
  const right = innerWidth - 30;
  const left = innerWidth > 760 ? el("planningPanel").offsetWidth + 30 : 30;
  draft = clipToGrid(
    [
      [left, 75],
      [right, 75],
      [right, innerHeight - 70],
      [left, innerHeight - 70],
    ]
      .map(([x, y]) => groundAt(x, y))
      .filter((p): p is Point => !!p),
    size,
  );
  updateDraft();
  updateBoundary();
  draw();
});
on("drawArea", () => {
  draft = [];
  drawing = true;
  updateDraft();
  updateBoundary();
  draw();
});
on("discardArea", cancelDraft);
on("confirmArea", () => {
  if (draft.length < 3) return;
  const area = {
    id: crypto.randomUUID(),
    name: el("areaName").value.trim() || "Survey area",
    polygon: draft,
  };
  if (!validPolygon(draft)) {
    notice("Draw a simple boundary with a nonzero area.");
    return;
  }
  state.planning.areas.push(area);
  selectArea(area.id);
});
on("exploreArea", () => {
  if (busy || proposal) return;
  openPlanningView("district");
  el("layerOptions").hidden = true;
  el("planningLayers").setAttribute("aria-pressed", "false");
});
on("planningLayers", () => {
  if (busy || proposal) return;
  openPlanningView("district");
  el("layerOptions").hidden = false;
  el("planningLayers").setAttribute("aria-pressed", "true");
});
el("showBoundary").onchange = () => {
  updateBoundary();
  draw();
};
el("showLabels").onchange = draw;
el("showTraffic").onchange = () => {
  roadTool.heat();
  draw();
};
function updateMetricLayer() {
  const layer = el("dataLayer").value;
  const fields = managed?.services.fields;
  let peak = 0;
  if (["none", "residents", "jobs"].includes(layer))
    peak = metricOverlay.set(selectedCounts, layer);
  else if (fields) {
    const values = new Uint32Array(size * size * 2);
    for (let id = 0; id < fields.length; id++)
      values[id * 2] = Number(
        fields[id][layer as keyof (typeof fields)[number]],
      );
    peak = metricOverlay.set(
      values,
      "residents",
      ["pollution", "noise"].includes(layer),
    );
  }
  el("dataLegend").textContent =
    layer === "none" ? "" : `Actual ${layer.replace("_", " ")} · 0–${peak}`;
}
el("dataLayer").onchange = async () => {
  if (["residents", "jobs"].includes(el("dataLayer").value))
    selectedCounts = await population.lotCounts();
  updateMetricLayer();
  draw();
};
on("planPause", () => setSimulationRate(state.paused ? 1 : gameSpeed === 1 ? 2 : gameSpeed === 2 ? 4 : 0));
el("planSave").onclick = saveProject;
on("planLoad", () => el("open").click());
on("planUndo", () => el("undo").click());
on("planRoads", () => {
  chooseDirective("transport");
  if (managed?.serviced.length || !managed?.greenfield) el("roads").click();
});
if (activeProfile) {
  el("settlementName").value = activeProfile.profile.cityName;
  setSliderValue(el("startingBudget"), activeProfile.profile.budget);
}
if (emptyStart) {
  state.lots = Array.from({ length: size * size }, () => ({
    kind: -1,
    levels: 1,
    variant: 0,
    locked: false,
  }));
  state.zoom = 3;
  const survey = {
    id: "survey",
    name: "Survey area",
    polygon: [
      [-100, -100],
      [200, -100],
      [200, 200],
      [-100, 200],
    ] as Point[],
  };
  state.planning.areas.push(survey);
  state.planning.selected = survey.id;
  refresh(true);
} else {
  if (planningMode) state.zoom = 2;
  generate(state.seed);
}
syncPlanningMode();
managedReady = initializeManagement();
updateAreas();
on("play", () => {
  if (proposal || (busy && reviewResume)) return;
  emergencyPaused = false;
  advisorAutoManualSpeed = true;
  state.paused = !state.paused;
  population.pause(state.paused);
  if (planningMode) renderFirstCityGuide();
  draw();
  setUiIcon("playIcon", state.paused ? "play" : "pause");
  queueProfileSave();
});
let menuPausedSimulation = false;
let savingProfile: Promise<boolean> | undefined;
function updateAutosaveStatus(
  state: "loading" | "saving" | "saved" | "error",
  label: string,
) {
  if (!activeProfile) return;
  const status = el("autosaveStatus");
  const time = document.querySelector<HTMLTimeElement>("#autosaveTime")!;
  status.hidden = false;
  status.dataset.state = state;
  el("autosaveState").textContent = label;
  const date = new Date(activeProfile.profile.updatedAt);
  const lastSaved = activeProfile.profile.revision > 0 && Number.isFinite(date.getTime());
  time.hidden = !lastSaved;
  el("autosaveNever").hidden = lastSaved;
  if (lastSaved) {
    time.dateTime = date.toISOString();
    time.textContent = date.toLocaleString([], {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  } else {
    time.removeAttribute("datetime");
    time.textContent = "";
  }
  if (status.matches(":hover, :focus-visible")) positionAutosaveTooltip();
}
function positionAutosaveTooltip() {
  const status = el("autosaveStatus");
  const tooltip = el("autosaveTooltip");
  const left = status.getBoundingClientRect().left;
  const fit = Math.max(8, Math.min(left, innerWidth - tooltip.offsetWidth - 8));
  status.style.setProperty("--autosave-tooltip-offset", `${fit - left}px`);
}
el("autosaveStatus").addEventListener("pointerenter", positionAutosaveTooltip);
el("autosaveStatus").addEventListener("focus", positionAutosaveTooltip);
window.addEventListener("resize", positionAutosaveTooltip);
function autosaveProfile(): Promise<boolean> {
  if (!activeProfile) return Promise.resolve(true);
  if (savingProfile) return savingProfile;
  if (!profileReady || busy) return Promise.resolve(false);
  clearTimeout(profileSaveTimer);
  busy = true;
  updateAutosaveStatus("saving", "Autosave · Saving…");
  savingProfile = (async () => {
    try {
      const { project, summary, rules } = await captureProject(menuPausedSimulation ? false : state.paused);
      let thumbnail: string | undefined;
      if (canvas.width && canvas.height && !tiles.needsFrame) {
        const preview = document.createElement("canvas");
        preview.width = 320;
        preview.height = 180;
        preview.getContext("2d")?.drawImage(canvas, 0, 0, preview.width, preview.height);
        try { thumbnail = preview.toDataURL("image/jpeg", 0.68); } catch { /* Preview is optional; the simulation still saves. */ }
      }
      await storeProfileProject(project, { ...summary, thumbnail }, rules);
      updateAutosaveStatus("saved", "Autosave · Saved");
      return true;
    } catch (error) {
      updateAutosaveStatus("error", "Autosave · Failed");
      notice(`Autosave failed: ${String(error)}`);
      return false;
    } finally {
      busy = false;
    }
  })().finally(() => { savingProfile = undefined; });
  return savingProfile;
}
async function initializeProfileSession() {
  if (!activeProfile) return;
  updateAutosaveStatus("loading", "Autosave · Loading…");
  if (activeProfile.project) busy = true;
  try {
    await managedReady;
    if (activeProfile.project) await restoreProject(activeProfile.project);
    if (planningMode && managed?.founded && !managed.territory) {
      campaign=await population.command<Campaign>({command:"campaign_migrate_territories"});
      managed=await population.command<ManagedCity>({command:"ui_state"});
      const location=campaign.locations.find(item=>item.city===managed?.id);
      if(location)state.regionSite=location.id;
      refreshManagement();
    }
    profileReady = true;
    if(managed?.territory?.auto)setAdvisorAuto(true);
  } catch (error) {
    updateAutosaveStatus("error", "Autosave · Restore failed");
    notice(`Could not restore profile: ${String(error)}`);
    // Do not replace the stored snapshot when restoration has failed.
  } finally {
    busy = false;
  }
  if (!profileReady) return;
  if (planningMode && managed && !managed.founded) {
    await openRegion("planet");
    if (state.mapScale !== "city") beginFreeFounding();
  }
  await autosaveProfile();
  window.setInterval(() => { void autosaveProfile(); }, 15000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void autosaveProfile();
  });
}
void initializeProfileSession();
for (const link of document.querySelectorAll<HTMLAnchorElement>("#worldMenu a")) {
  link.addEventListener("click", async (event) => {
    if (!activeProfile || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (await autosaveProfile()) location.assign(link.href);
    else notice("Please wait for your profile to save before changing worlds.");
  });
}
connectGameMenu(
  () => {
    if (busy) {
      notice("Please wait for the current operation to finish.");
      return false;
    }
    menuPausedSimulation = !state.paused;
    if (menuPausedSimulation) setSimulationRate(0, true);
    return true;
  },
  () => {
    if (menuPausedSimulation && state.paused) setSimulationRate(gameSpeed, true);
    menuPausedSimulation = false;
  },
  async (preference, value) => {
    if (preference === "resolution") resize();
    else if (preference === "advisor") setAdvisorMinimized(isAdvisorMinimized());
    else if (preference === "building-damage") {
      if (savingProfile) await savingProfile;
      if (busy) throw Error("Wait for the current city operation to finish.");
      busy = true;
      try {
        const enabled = value ?? buildingDamageEnabled();
        await population.setBuildingDamage(enabled);
        setBuildingDamagePreference(enabled);
        if (planningMode && managed) {
          managed = await population.command<ManagedCity>({ command: "ui_state" });
          if (!buildingDamageEnabled() &&
              (proposal?.directive.family === "repair" ||
                (panelView === "build" && el("directiveFamily").value === "repair"))) {
            menuPausedSimulation ||= reviewResume;
            reviewResume = false;
            clearProjectDraft();
            panelView = "district";
            catalogOpen = false;
          }
          refreshManagement();
          updateAdvisor(true);
          draw();
        }
      } finally {
        busy = false;
        queueProfileSave();
      }
    }
    else {
      repaintThemeThumbnails();
      if (planningMode) {
        updateBoundary();
        updateProjectOverlay();
        renderTerrain();
      } else if (sandboxPreview) {
        urbanOverlay.set(managed, sandboxPreview.candidate, false);
      }
      renderRegion();
      draw();
    }
  },
  async () => {
    if (!activeProfile) return window.confirm("Leave this session? Export a backup first to keep progress.");
    const saved = await autosaveProfile();
    return saved || window.confirm("The profile could not be saved. Leave without the latest progress?");
  },
);
let last = performance.now();
function frame(now: number) {
  if (deferredExit && !busy) {
    const resume = deferredExit === managed?.id && state.mapScale === "city" && state.zoom === 0;
    deferredExit = undefined;
    if (resume) void openRegion("region", false, true);
  }
  regionalMap.frame(now);
  let renderMotion = !!arrival && state.mapScale === "city";
  if (cityZoomMotion && state.mapScale === "city") {
    const progress = Math.min(1, (now - cityZoomMotion.started) / 240);
    cityZoomMotion.value = Math.exp(T.MathUtils.lerp(cityZoomMotion.from, cityZoomMotion.to, progress * progress * (3 - 2 * progress)));
    if (progress === 1) cityZoomMotion = undefined;
    renderMotion = true;
  }
  if (now - last >= 15) {
    if (planningMode && (busy || criticalRefresh)) void pollManagement();
    if (state.mapScale !== "city") void pollCampaign();
    if (!state.paused && !drag) {
      state.seconds += Math.min(0.2, (now - last) / 1000) * gameSpeed;
      renderMotion = true;
    } else if (tiles.needsFrame || (planningMode && busy)) renderMotion = true;
    last = now;
  }
  if (renderMotion) draw();
  cashEffects.update(now, planningMode && managed?.founded && state.mapScale === "city" && !document.body.classList.contains("clean") ? managed.id : undefined, managed?.revision ?? 0, population.latest?.tick ?? 0, visibleCashSites, cashPosition);
  updateAdvisor();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
