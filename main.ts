import { cityAdvice, type Advice } from "./src/advisor.ts";
import { RegionalMap, type Campaign, type MapScale } from "./src/campaign";
import { TerrainOverlay } from "./src/terrain";
import { ConstructionOverlay } from "./src/construction";
import { buildingIssues, type BuildingIssue } from "./src/building-status";
import {
  PlacementOverlay,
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
  type LayoutCandidate,
  type LayoutSettings,
  type ExpansionSuggestion,
  type MasterEntry,
  UrbanOverlay,
} from "./src/urban-layout";
import { roadEditor } from "./src/road-editor";
import { installOptionGrid, setOptionValue } from "./src/option-grid";
import {
  installPanelPages,
  resetPanelPages,
  revealPanelElement,
  isOnPanelPage,
} from "./src/panel-pages";
import * as T from "three";
import { Population } from "./src/population";
import { monitor } from "./src/monitor";
import { traffic } from "./traffic";
import { streets } from "./src/streets";
import { transit } from "./src/transit";
import "@fontsource/space-grotesk/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "./style.css";
import {
  types,
  sizes,
  districtLot,
  firstComplex,
  footprint,
  intact,
  placeDistricts,
  seedFor,
  cameraBounds,
  pitch,
  coords,
  type Lot,
} from "./src/world";
import { environment } from "./src/lighting";
import { TileCache } from "./src/tiles";
const el = (id: string) => document.getElementById(id) as HTMLInputElement;
document.querySelectorAll("select").forEach(installOptionGrid);
for (const id of ["planningPanel", "regionalPanel", "roadPanel", "edit"])
  installPanelPages(el(id));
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
      amount.textContent =
        typeof value === "number" ? value.toLocaleString() : value;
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
const renderer = new T.WebGLRenderer({ canvas, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.BasicShadowMap;
renderer.shadowMap.autoUpdate = false;
const scene = new T.Scene(),
  cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 2500);
const sizeParam = Number(new URLSearchParams(location.search).get("size"));
const size = sizes.find((n) => n === sizeParam) ?? 12;
const bounds = cameraBounds(size);
const { material, sky, sun, evening, undeveloped } = environment(scene, size);
const cityGeometry = new T.Group();
scene.add(cityGeometry);
const animate = traffic(cityGeometry, size);
const infrastructureGeometry = new T.Group();
cityGeometry.add(infrastructureGeometry);
const tiles = new TileCache(cityGeometry, material, size);
const streetArt = streets(infrastructureGeometry, size);
const transport = transit(infrastructureGeometry, size);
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
  seed: 1842,
  density: 86,
  limit: 5,
  zoom: 3,
  x: 12,
  y: 12,
  time: new URLSearchParams(location.search).get("time") === "night" ? 2 : 0,
  seconds: 0,
  paused: false,
  lots: [] as Lot[],
  planning: initialPlanning(size, emptyStart),
  campaignViews: {} as Record<string, CityView>,
  mapScale: "city" as MapScale,
  regionSite: "neon-bay",
  sandboxPreset: undefined as string | undefined,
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
const levels = [0.55, 0.75, 1, 1.5, 2, 3, 4];
let following = false;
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
  const zoom =
    levels[state.zoom] * (managed?.terrain && state.zoom === 0 ? 0.62 : 1);
  const W = canvas.width,
    H = canvas.height;
  unit = zoom * Math.SQRT2 * (W < 660 ? 0.5 : W > 1680 ? 1.5 : 1);
  const w = W / unit / 2,
    h = H / unit / 2;
  cityGeometry.visible =
    !state.planning.undeveloped ||
    !!managed?.serviced.length ||
    hasManagedBuildings;
  infrastructureGeometry.visible =
    !state.planning.undeveloped && !sandboxPreview;
  undeveloped.value = Number(state.planning.undeveloped);
  if (
    cityGeometry.visible &&
    tiles.update({ ...state, sparse: state.planning.undeveloped }, w, h)
  ) {
    rebuildStreets();
    const dx = Math.round(state.x / 100) * 100 - sun.target.position.x;
    const dz = Math.round(state.y / 100) * 100 - sun.target.position.z;
    sun.position.x += dx;
    sun.position.z += dz;
    sun.target.position.x += dx;
    sun.target.position.z += dz;
    renderer.shadowMap.needsUpdate = true;
  }
  // Plan against the destination frustum immediately. Expand the visible
  // frustum with the incoming rings rather than exposing empty terrain.
  if (targetWidth !== w) {
    fromWidth = displayWidth || w;
    targetWidth = w;
    initialBacklog = tiles.pending;
  }
  if (w > fromWidth && initialBacklog > 70 && tiles.pending) {
    const progress = Math.max(
      0.035,
      Math.min(1, (1 - tiles.pending / initialBacklog) * 1.15),
    );
    displayWidth = Math.max(
      displayWidth,
      fromWidth + (w - fromWidth) * progress,
    );
  } else {
    displayWidth = w;
    fromWidth = w;
  }
  const displayHeight = (h * displayWidth) / w;
  unit = W / (2 * displayWidth);
  const panelOffset =
    planningMode && innerWidth > 760 && !el("planningPanel").hidden
      ? -(el("planningPanel").offsetWidth + 14) / (2 * unit)
      : 0;
  Object.assign(cam, {
    left: -displayWidth + panelOffset,
    right: displayWidth + panelOffset,
    top: displayHeight,
    bottom: -displayHeight,
  });
  const distance = managed?.terrain ? Math.max(600, displayHeight * 1.25) : 600;
  cam.far = managed?.terrain ? distance * 5 : 2500;
  cam.position.set(
    state.x + distance,
    (490 / 600) * distance,
    state.y + distance,
  );
  cam.lookAt(state.x, 0, state.y);
  cam.updateProjectionMatrix();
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
  if (planningMode) {
    const tick = r?.tick ?? 0;
    const priorTick = population.priorReport?.tick ?? tick;
    const visualTick = state.paused
      ? tick
      : T.MathUtils.lerp(
          Math.min(tick, priorTick),
          tick,
          Math.min(1, (performance.now() - population.received) / 100),
        );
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
  renderer.render(scene, cam);
  canvas.dataset.pending = String(tiles.pending + Number(undoPending));
  el("export").disabled = tiles.pending > 0;
  reportFrame();
  el("scale").textContent = Math.round(zoom * 50) + "%";
  el("in").disabled = state.zoom === levels.length - 1;
  el("out").disabled = !state.zoom;
}
function resize() {
  if (state.mapScale !== "city" && campaign) renderRegion();
  const factor = innerWidth < 2100 ? 1 : 2;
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
  el("undo").disabled = false;
}
function sync() {
  setUiIcon("playIcon", state.paused ? "play" : "pause");
  el("seed").value = String(state.seed);
  for (const id of ["density", "limit"] as const) {
    el(id).value = String(state[id]);
    el(id + "Text").textContent = state[id] + (id === "density" ? "%" : "");
  }
  el("undo").disabled = !history.length;
  light();
}
function refresh(reset = false) {
  follow(false);
  sync();
  if (reset)
    void population
      .reset(state.lots, state.seed, state.paused, state.roads)
      .catch((error) => notice(String(error)));
  tiles.clear();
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
    return districtLot(i, size, state);
  });
  placeDistricts(state.lots, size, state);
  close();
  refresh(true);
}
function close() {
  selected = -1;
  el("edit").hidden = true;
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
  const group = footprint(i, size, l.kind);
  if (group.length > 1)
    el("name").textContent = "Plots " + group.map((j) => j + 1).join(" · ");
  for (const option of el("kind").querySelectorAll("option")) {
    option.disabled =
      +option.value >= firstComplex &&
      footprint(i, size, +option.value).some(
        (j) =>
          !group.includes(j) &&
          (state.lots[j].locked ||
            state.lots[j].kind >= firstComplex ||
            [11, 12, 18].includes(state.lots[j].kind)),
      );
  }
  el("lock").checked = l.locked;
  setOptionValue(el("kind"), String(l.kind));
  el("floor").max = String(l.kind === 1 ? 2 : l.kind === 5 ? 4 : 7);
  el("floor").value = String(l.levels);
  el("floorText").textContent = el("floor").value;
  el("floorLabel").hidden = ![0, 1, 5].includes(l.kind);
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
    const group = footprint(selected, size, l.kind);
    if (id === "lock")
      for (const j of group) state.lots[j].locked = el(id).checked;
    if (id === "floor") l.levels = +el(id).value;
    if (id === "kind" || id === "reroll") {
      const next = id === "kind" ? +el(id).value : (l.kind + 1) % firstComplex;
      if (id === "reroll") l.variant++;
      const target = footprint(selected, size, next);
      for (const j of group) if (!target.includes(j)) state.lots[j].kind = 9;
      for (const j of target) {
        state.lots[j].kind = next;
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
  el("seed").value = String(newSeed());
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
function zoom(d: number) {
  state.zoom = T.MathUtils.clamp(state.zoom + d, 0, levels.length - 1);
  draw();
}
on("in", () => zoom(1));
on("out", () => zoom(-1));
on("home", () => {
  follow(false);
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
let placementPointer: Point | undefined;
canvas.onpointerdown = (e) => {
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
canvas.onpointercancel = () => {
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
async function saveProject() {
  if (busy) return;
  busy = true;
  try {
    await managedReady;
    const snapshot = await population.snapshot();
    if (snapshot.management && planningMode) {
      managed = snapshot.management as ManagedCity;
      refreshManagement();
    }
    rememberCityView();
    const city = {
      ...state,
      version: 2,
      mode: planningMode ? "planning" : "sandbox",
      simulation: {
        count: snapshot.count,
        data: encodeSnapshot(snapshot.bytes),
        hash: await hashSnapshot(snapshot.bytes),
      },
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(city)], { type: "application/json" }),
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
    ...layout
  } = state;
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ ...layout, version: 1 })], {
      type: "application/json",
    }),
  );
  download(url, "json");
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
el("saveSimulation").onclick = saveProject;
on("open", () => el("file").click());
el("file").onchange = async () => {
  const file = el("file").files?.[0];
  if (!file || busy) return;
  busy = true;
  try {
    const next: typeof state & {
      mode?: string;
      simulation?: { count: number; data: string; hash: string };
    } = JSON.parse(await file.text());
    if (next.roads === undefined) next.roads = [];
    next.campaignViews ??= {};
    if (
      typeof next.campaignViews !== "object" ||
      Array.isArray(next.campaignViews)
    )
      throw Error("Invalid campaign views");
    for (const [id, view] of Object.entries(next.campaignViews)) {
      if (
        !view ||
        view.planning?.cityId !== id ||
        !validPlanning(view.planning, size) ||
        !Array.isArray(view.lots) ||
        view.lots.length !== size * size ||
        !Number.isInteger(view.zoom) ||
        view.zoom < 0 ||
        view.zoom > 6 ||
        ![view.x, view.y].every(
          (v) => Number.isFinite(v) && v >= bounds.min && v <= bounds.max,
        )
      )
        throw Error("Invalid campaign city view");
    }
    next.mapScale = ["region", "planet"].includes(next.mapScale)
      ? next.mapScale
      : "city";
    next.regionSite ??= "neon-bay";
    const num = (x: number, a: number, b: number) =>
      Number.isInteger(x) && x >= a && x <= b;
    if (
      ![1, 2].includes(next.version) ||
      !Number.isFinite(next.seconds) ||
      typeof next.paused !== "boolean" ||
      !num(next.seed, 0, 999999999) ||
      !num(next.zoom, 0, 6) ||
      !num(next.time, 0, 2) ||
      !num(next.density, 20, 100) ||
      !num(next.limit, 1, 7) ||
      ![next.x, next.y].every(
        (v) => Number.isFinite(v) && v >= bounds.min && v <= bounds.max,
      ) ||
      next.lots.length !== size * size ||
      !next.lots.every(
        (l) =>
          num(l.kind, -1, types.length - 1) &&
          num(l.levels, 1, 7) &&
          num(l.variant, 0, 1e8) &&
          typeof l.locked === "boolean" &&
          (l.originalSeed === undefined ||
            num(l.originalSeed, 0, 4294967295)) &&
          (l.urbanYaw === undefined || num(l.urbanYaw, 0, 359)),
      ) ||
      (next.sandboxPreset !== undefined &&
        (next.mode !== "sandbox" ||
          !layoutStyles.some(([style]) => style === next.sandboxPreset))) ||
      !roadTool.valid(next.roads) ||
      !intact(next.lots, size)
    )
      throw Error();
    let bytes: Uint8Array | undefined;
    let loadedCount = count;
    if (next.version === 2) {
      if (
        !next.simulation ||
        !num(next.simulation.count, 0, 100000) ||
        !validPlanning(next.planning, size)
      )
        throw Error("Invalid managed city");
      bytes = decodeSnapshot(next.simulation.data);
      if ((await hashSnapshot(bytes)) !== next.simulation.hash)
        throw Error("Invalid snapshot checksum");
      loadedCount = next.simulation.count;
    } else next.planning = initialPlanning(size, false);
    await population.reset(
      next.lots,
      next.seed,
      next.paused,
      next.roads,
      bytes,
      loadedCount,
    );
    history.length = 0;
    planningMode = next.mode === "planning";
    delete next.simulation;
    delete next.mode;
    state = next;
    campaign = undefined;
    close();
    syncPlanningMode();
    await initializeManagement(Boolean(bytes));
    if (state.mapScale !== "city") await openRegion(state.mapScale);
    else syncRegion();
    updateAreas();
    refresh();
  } catch {
    el("notice").hidden = false;
    el("notice").textContent = "Invalid Pixel City project";
    setTimeout(() => (el("notice").hidden = true), 2500);
  }
  busy = false;
  el("file").value = "";
};
const areaOverlay = new AreaOverlay(scene);
const projectOverlay = new ProjectOverlay(scene, size);
const placementOverlay = new PlacementOverlay(
  scene,
  size,
  projectOverlay.streets,
);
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
const terrainOverlay = new TerrainOverlay(scene, size);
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
let hasManagedBuildings = false;
let managedReady: Promise<void> = Promise.resolve();
let proposal: Proposal | undefined;
let layoutCandidates: LayoutCandidate[] = [];
let selectedLayout = 0;
let layoutRequest:
  { directive: Directive; settings: LayoutSettings } | undefined;
let layoutContext: Partial<LayoutSettings> = {};
let masterViewKey = "";
let reviewResume = false;
let gameSpeed = 1;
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
async function initializeManagement(restore = false) {
  panelView = "district";
  activeCategory = "mapToolGroup";
  catalogOpen = false;
  panelCollapsed = false;
  placementContext = undefined;
  placementPointer = undefined;
  placementOverlay.clear();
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
      terrainOverlay.set(null);
      urbanOverlay.set();
    }
    return;
  }
  try {
    if (restore) {
      managed = await population.command<ManagedCity>({ command: "ui_state" });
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
function refreshManagement() {
  applyGameSpeed();
  if (!planningMode) return;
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
    quickZone || directBuilding || freeRoadDraft;
  el("freePlacementScope").hidden =
    !quickZone && !directBuilding && !freeRoadDraft;
  el("directPlacementInstructions").hidden = !directBuilding;
  el("assessDirective").hidden = directBuilding;
  el("finishDirectPlacement").hidden = !directBuilding;
  el("planDistrictInstead").hidden = !directBuilding;
  el("areaMode").textContent = managed?.founded ? "DISTRICT" : "SURVEY";
  el("buildEmpty").hidden =
    !building ||
    !!areaState() ||
    !!proposal ||
    quickZone ||
    directBuilding ||
    freeRoadDraft;
  el("zoneBrushPanel").hidden = !building || !quickZone || !!proposal;
  el("cityTitle").textContent = managed?.founded
    ? managed.name.toUpperCase()
    : managed?.terrain
      ? "NEON BAY · SURVEY"
      : "UNDEVELOPED WORLD";
  el("showTraffic").disabled =
    state.planning.undeveloped && !managed?.serviced.length;
  el("planRoads").disabled = !managed?.founded;
  el("cityTreasury").hidden = !managed?.founded;
  el("denseOption").disabled =
    !managed || managed.strategy.stage === "settlement";
  el("towerOption").disabled =
    !managed || ["settlement", "town"].includes(managed.strategy.stage);
  el("cityTreasuryText").textContent = managed
    ? managed.treasury.toLocaleString()
    : "";
  el("foundingForm").hidden = !managed || managed.founded || !areaState();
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
    for (let i = 0; i < managed.sites.length; i++) {
      const site = managed.sites[i];
      if (site.kind >= 0) hasManagedBuildings = true;
      const lot = state.lots[i];
      const urbanYaw = managed.urban?.parcels[i]?.yaw;
      if (
        site.kind !== lot.kind ||
        site.levels !== lot.levels ||
        lot.urbanYaw !== urbanYaw
      ) {
        state.lots[i] = {
          ...lot,
          kind: site.kind,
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
  el("regionTool").hidden = !managed?.founded;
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
    return;
  }
  const rules = currentPlacement(mode);
  if (!rules || !placementPointer) {
    placementOverlay.hideHover();
    hint.hidden = true;
    return;
  }
  cam.updateMatrixWorld();
  const ground = groundAt(...placementPointer);
  const id = ground
    ? mode === "zones"
      ? projectOverlay.pickLot(...ground)
      : projectOverlay.pickRoad(...ground)
    : -1;
  const reason = mode === "zones" ? rules.plotReason(id) : rules.roadReason(id);
  placementOverlay.show(mode, id, reason);
  hint.hidden = false;
  hint.dataset.valid = String(!reason);
  el("placementCursorTitle").textContent =
    reason ??
    (mode === "roads" ? "Available street alignment" : "Available plot");
  el("placementCursorDetail").textContent = reason
    ? "Cannot select here"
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
function updateProjectOverlay() {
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
      ? 0x6dacf4
      : el("directiveFamily").value === "industry"
        ? 0xe9bc56
        : 0x78cf71,
  );
  terrainOverlay.set(
    managed?.terrain,
    managed?.sites,
    managed?.serviced,
    [...approved, ...(proposal?.projects ?? [])],
    managed?.road_modes,
    managed?.urban,
  );
  urbanOverlay.set(
    managed,
    layoutCandidates[selectedLayout],
    el("showMasterPlan").checked,
    projectOverlay.streets,
  );
}
let advisorMinimized = false;
try {
  advisorMinimized = localStorage.getItem("pexi-minimized") === "true";
} catch {
  // Guidance remains available when browser storage is disabled.
}
let advisorTarget: HTMLElement | undefined;
let advisorAdvice: Advice | undefined;
let lastAdvisorUpdate = -Infinity;
function advisorVisible(id: string): HTMLElement | undefined {
  const target = document.getElementById(id);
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
  if (innerWidth > 900) {
    document.body.style.removeProperty("--compact-panel-top");
    document.body.style.removeProperty("--compact-panel-bottom");
    return;
  }
  const bar = el("planningBar").getBoundingClientRect();
  const advisor = el("pexiAdvisor").getBoundingClientRect();
  const dock = el("planningRail").getBoundingClientRect();
  const top = Math.max(75, bar.bottom + 7, advisor.bottom + 8);
  const bottom = dock.height ? innerHeight - dock.top + 7 : 12;
  document.body.style.setProperty("--compact-panel-top", `${top}px`);
  document.body.style.setProperty("--compact-panel-bottom", `${bottom}px`);
}
const compactPanelResize = new ResizeObserver(updateCompactPanelSpace);
for (const id of ["planningBar", "planningRail", "pexiAdvisor"])
  compactPanelResize.observe(el(id));
window.addEventListener("resize", updateCompactPanelSpace);
function positionAdvisor() {
  const advisor = el("pexiAdvisor");
  const top = Math.max(
    66,
    el("planningBar").getBoundingClientRect().bottom + 7,
  );
  advisor.style.top = top + "px";
  updateCompactPanelSpace();
}
function updateAdvisor(force = false) {
  const now = performance.now();
  if (!force && now - lastAdvisorUpdate < 200) return;
  lastAdvisorUpdate = now;
  const active = planningMode && !!managed;
  el("pexiAdvisor").hidden = !active;
  if (!active || !managed) {
    advisorTarget?.removeAttribute("data-pexi-target");
    advisorTarget = undefined;
    updateAdvisorMarker();
    return;
  }
  positionAdvisor();
  const next = cityAdvice({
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
  });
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
  el("pexiLocate").hidden = !advisorTarget;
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
  el("pexiBubble").hidden = advisorMinimized;
  el("pexiToggle").setAttribute("aria-expanded", String(!advisorMinimized));
  updateAdvisorMarker();
}
function setAdvisorMinimized(minimized: boolean) {
  advisorMinimized = minimized;
  try {
    localStorage.setItem("pexi-minimized", String(minimized));
  } catch {
    // Keep the in-memory preference.
  }
  updateAdvisor(true);
}
on("pexiToggle", () => setAdvisorMinimized(!advisorMinimized));
on("pexiMinimize", () => setAdvisorMinimized(true));
on("pexiLocate", () => {
  if (advisorTarget) revealPanelElement(advisorTarget);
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
  el("directiveTarget").value = "48";
  el("starterJobs").value = "32";
  setOptionValue(el("directiveDensity"), "2");
  el("directiveBudget").value = "150000";
  setOptionValue(el("directivePriority"), "3");
  el("privateGrowth").checked = false;
  el("reserveService").checked = false;
  setOptionValue(el("directiveRoadMode"), "0");
  el("assessDirective").click();
});
let campaign: Campaign | undefined;
let campaignQuery = false,
  lastCampaignPoll = 0;
const regionalMap = new RegionalMap(
  document.getElementById("regionalCanvas") as HTMLCanvasElement,
);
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
  const open = planningMode && state.mapScale !== "city";
  if (open && campaign?.world_locations[state.regionSite])
    state.mapScale = "planet";
  document.body.classList.toggle("regional", open);
  el("regionalCanvas").hidden = el("regionalPanel").hidden = !open;
  setUiIcon("regionIcon", open ? "city" : "region");
  el("regionToolText").textContent = open ? "City" : "Region";
  el("regionTool").setAttribute(
    "aria-label",
    open ? "Return to city" : "Open region map",
  );
  if (open && campaign) renderRegion();
}
async function openRegion(scale: MapScale = "region") {
  if (!managed?.founded) return;
  try {
    campaign = await population.command<Campaign>({
      command: "campaign_state",
    });
    state.mapScale = scale;
    syncRegion();
    draw();
  } catch (error) {
    notice(String(error));
  }
}
function closeRegion() {
  state.mapScale = "city";
  syncRegion();
  draw();
}
function regionSelect(id: string) {
  resetPanelPages(el("regionalPanel"));
  state.regionSite = id;
  if (campaign?.world_locations[id]) state.mapScale = "planet";
  const location = campaign?.locations.find((l) => l.id === id);
  if (location) el("regionName").value = location.name;
  renderRegion();
}
function renderRegion() {
  if (!campaign || state.mapScale === "city") return;
  el("campaignOverview").textContent =
    `${campaign.cities.length} settlements · ${campaign.cities.reduce((sum, city) => sum + city.residents, 0).toLocaleString()} residents`;
  el("regionScale").setAttribute(
    "aria-pressed",
    String(state.mapScale === "region"),
  );
  el("planetScale").setAttribute(
    "aria-pressed",
    String(state.mapScale === "planet"),
  );
  regionalMap.draw(campaign, state.regionSite, state.mapScale);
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
  setOptionValue(picker, location.id);
  el("regionTitle").textContent = location.name;
  const city = campaign.cities.find((c) => c.id === location.city);
  const active = campaign.cities.find((c) => c.id === campaign!.active)!;
  const world = campaign.world_locations[location.id];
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
  el("regionFound").disabled =
    !!world && (!licensed || stock < 100 || kits < 40);
  (el("regionSpecies") as unknown as HTMLSelectElement).options[1].disabled =
    !campaign.licenses.includes("tide_garden");
  (el("regionSpecies") as unknown as HTMLSelectElement).options[2].disabled =
    !campaign.licenses.includes("stone_ring");
  renderMetricCards("regionSummary", stats);
  el("regionFounding").hidden = !!city;
  el("regionCity").hidden = !city;
  if (!city && !el("regionName").value) el("regionName").value = location.name;
  const route =
    city &&
    campaign.routes.find(
      (r) =>
        (r.from === active.id && r.to === city.id) ||
        (r.to === active.id && r.from === city.id),
    );
  el("regionConnect").hidden =
    !city || city.id === active.id || !!route || !sameWorld;
  el("regionTrade").hidden = !route?.complete;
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
  el("launchMission").disabled =
    research < 8 || (program?.pad_staff ?? 0) < 2 || active.production === 0;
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
on("regionScale", () => {
  if (campaign?.world_locations[state.regionSite])
    state.regionSite = campaign.locations[0].id;
  state.mapScale = "region";
  syncRegion();
});
on("planetScale", () => {
  state.mapScale = "planet";
  syncRegion();
});
on("regionReturn", closeRegion);
el("regionLocation").onchange = () => regionSelect(el("regionLocation").value);
el("regionalCanvas").onclick = (event) => {
  const id = regionalMap.pick(event.clientX, event.clientY);
  if (id) regionSelect(id);
};
on("regionFound", () => {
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
  void regionalCommand({
    command: "campaign_launch",
    target: el("launchTarget").value,
    payload: Number(el("launchPayload").value),
    cargo: el("launchCargo").value,
  });
});
on("regionEnter", () => {
  const id = campaign?.locations.find((l) => l.id === state.regionSite)?.city;
  if (!id || busy) return;
  if (id === managed?.id) {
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
    .then((result) => {
      campaign = result.campaign;
      managed = result.city;
      const previous = state.campaignViews[id];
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
      state.time = previous?.time ?? 0;
      state.mapScale = "city";
      history.length = 0;
      selectedCounts = undefined;
      population.priorReport = undefined;
      clearProjectDraft();
      syncRegion();
      updateAreas();
      refresh();
      lastManagementTick = -60;
    })
    .catch((error) => notice(String(error)))
    .finally(() => {
      busy = false;
    });
});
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
    context.font = "10px monospace";
    context.fillStyle = "#d0b4a0";
    context.fillText("10 m", 5, 13);
    context.fillText("0 m", 12, 74);
    context.fillText("A", 31, 84);
    context.fillText("B", 240, 84);
    context.strokeStyle = "#655e68";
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
      "#f0c9a2",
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
        "#65ebd6",
      );
    }
    el("terrainProfileLegend").textContent = grading
      ? "Existing terrain · Proposed target · 8% earthwork limit"
      : "Existing terrain elevation · A–B";
  }
  el("floodEvent").disabled =
    !managed?.founded || !area || !!terrain.water_level;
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
  if (["transport", "transit", "corridor"].includes(family))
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
const toolCategories = document.querySelectorAll<HTMLButtonElement>(
  "#planningRail .category-toggle",
);
const categoryNames: Record<string, string> = {
  mapToolGroup: "District & map",
  buildToolGroup: "Zoning templates",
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
  el("activeCategoryTitle").textContent = categoryNames[activeCategory];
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
function openCategory(category: string) {
  if (busy || proposal || (!managed?.founded && category !== "mapToolGroup"))
    return;
  closeReports();
  panelCollapsed = false;
  if (quickZone || directBuilding || activeDraftTool) clearProjectDraft();
  activeCategory = category;
  catalogOpen = true;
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
  if (!transitOpen || !managed) return;
  const routes = managed.buses.routes;
  renderMetricCards("transitSummary", [
    ["Shuttle routes", routes.length, "bus"],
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
  ]);
  const facilities = Object.values(service.facilities);
  el("facilityList").replaceChildren(
    ...facilities.map((f) => {
      const article = document.createElement("article"),
        title = document.createElement("strong"),
        detail = document.createElement("span");
      title.textContent = `${f.kind} · Plot ${f.site + 1}`;
      detail.textContent = `${f.staff} staff · ${f.bookings}/${f.staffed_capacity} booked · ${f.visits} completed visits`;
      article.append(title, detail);
      article.onclick = () => {
        const [x, z] = coords(f.site, size);
        state.x = (x + 0.5) * pitch;
        state.y = (z + 0.5) * pitch;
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
      bar.style.background = net >= 0 ? "#64e4bb" : "#ff825f";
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
  el("borrowLoan").disabled = !unlocked;
  el("repayLoan").disabled = strategy.principal + strategy.interest_due === 0;
  el("creditHint").textContent = unlocked
    ? "Up to 200,000 per loan · 1% monthly interest"
    : "Earn town progression to unlock municipal financing.";
  const serialized = JSON.stringify(strategy.policy);
  if (serialized !== shownPolicy) {
    const p = strategy.policy;
    el("taxRate").value = String(p.tax_rate);
    el("rentCap").value = String(p.rent_cap);
    el("transitFare").value = String(p.transit_fare);
    el("emissionLimit").value = String(p.emission_limit);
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
          share.type = "number";
          share.min = "0";
          share.max = "100";
          share.value = String(p.allocations[index]);
          share.id = "allocation" + index;
          share.setAttribute("aria-label", label + " budget percentage");
          const priority = document.createElement("input");
          priority.type = "number";
          priority.min = "1";
          priority.max = "5";
          priority.value = String(p.priorities[index]);
          priority.id = "priority" + index;
          priority.setAttribute("aria-label", label + " priority");
          row.append(name, share, priority);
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
    if (!managed || busy) return;
    busy = true;
    void population
      .command<ManagedCity>({ command, amount: Number(el("loanAmount").value) })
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
  proposal = undefined;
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
  el("starterJobs").value = "0";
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
    el("directiveTarget").value = String(singleCapacity[family]);
  el("starterJobs").value = "0";
  el("reserveService").checked = false;
  el("privateGrowth").checked = false;
  setDraftTool("zones");
  directBuilding = true;
  canvas.style.cursor = "crosshair";
  updateBoundary();
  refreshManagement();
  draw();
}
on("planDistrictInstead", () => {
  if (!busy) chooseDirective(el("directiveFamily").value as Family);
});
on("finishDirectPlacement", () => {
  if (!busy) {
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
  const area = freePlacementArea;
  if (!managed || !draftZone.length || busy) return;
  const family = el("directiveFamily").value as Family;
  const levels = Number(el("directiveDensity").value);
  const target = directBuilding
    ? Number(el("directiveTarget").value)
    : draftZone.length *
      (family === "industry"
        ? 24
        : (family === "residential" ? 6 : 8) * levels);
  if (!directBuilding) el("directiveTarget").value = String(target);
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
    budget: Math.min(managed.treasury, Number(el("directiveBudget").value)),
    priority: Number(el("directivePriority").value),
    reserve_service: false,
    zone: draftZone.slice(),
    roads: [],
    road_mode: 0,
    service: el("directiveService").value as ServiceKind,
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
    if (!state.planning.areas.some((a) => a.id === area.id)) {
      state.planning.areas.push(area);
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
    el("directiveTarget").value = String(draftRoads.length);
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
  el("reviewTitle").textContent = "Review " + spec.title.toLowerCase();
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
    metrics.splice(0, 2, ["Service capacity", proposal.capacity, "services"]);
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
  el("proposalBlockers").textContent = [
    ...proposal.blockers,
    ...proposal.notes,
  ].join(" • ");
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
  el("approveProposal").disabled = proposal.blockers.length > 0;
  refreshManagement();
  resetPanelPages(el("planningPanel"));
  draw();
}
on("foundSettlement", () => {
  const area = areaState();
  if (!area || busy) return;
  busy = true;
  void population
    .command<ManagedCity>({
      command: "found",
      name: el("settlementName").value,
      budget: Number(el("startingBudget").value),
      area,
    })
    .then((city) => {
      managed = city;
      panelView = "build";
      activeCategory = "buildToolGroup";
      catalogOpen = false;
      setOptionValue(el("directiveFamily"), "residential");
      el("directiveTarget").value = "48";
      el("starterJobs").value = "32";
      (el("advancedPlanSettings") as unknown as HTMLDetailsElement).open =
        false;
      refreshManagement();
      draw();
    })
    .catch((error) => notice(String(error)))
    .finally(() => {
      busy = false;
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
  el("buildHeader").title = spec.description;
  const fixedPlacement =
    directBuilding &&
    ["logistics", "research", "spaceport", "life_support"].includes(family);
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
    ["transport", "utility", "transit"].includes(family) ||
    (parcelPlacement && family !== "grade");
  el("projectTypePicker").hidden = directBuilding;
  el("directiveTargetField").hidden = !targetVisible || family === "transit";
  el("busIntervalField").hidden = family !== "transit";
  el("capacityTemplates").hidden = !targetVisible;
  el("densityField").hidden = !zoning;
  el("densityLabel").textContent =
    family === "industry" ? "Factory height" : "Building density";
  el("densityHelp").textContent =
    family === "industry"
      ? "Each factory provides 24 jobs at any height."
      : "Higher density fits more capacity on each plot.";
  el("utilityField").hidden = family !== "utility";
  el("serviceField").hidden = family !== "service";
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
  el("buildCategory").textContent = spec.category;
  el("buildTitle").textContent = spec.title;
  el("buildDescription").textContent = spec.description;
  el("directiveTargetLabel").textContent =
    layoutContext.expansion === "demolition"
      ? "Vacant houses to clear"
      : spec.target;
  const preview = document.querySelector<HTMLImageElement>("#buildPreview")!;
  const image = buildImage(spec, density);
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
    el("directiveTarget").value = String(
      defaultTarget[family] ?? spec.presets[1],
    );
  if (family === "transit" && document.activeElement !== el("busInterval"))
    el("busInterval").value = String(Number(el("directiveTarget").value) * 0.4);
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
          el("directiveTarget").value = String(value);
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
  el("directiveTarget").value = String(
    Math.round(Number(el("busInterval").value) * 2.5),
  );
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
    el("directiveTarget").value = "1";
  layoutContext = { ...suggestion.settings };
  setOptionValue(el("layoutStyle"), suggestion.settings.style);
  setOptionValue(el("layoutBlockSize"), String(suggestion.settings.block_size));
  setOptionValue(el("layoutRotation"), String(suggestion.settings.rotation));
  el("layoutSeed").value = String(suggestion.settings.seed);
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
  const source = areaState();
  if (!managed || !source || busy) return;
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
    .catch((error) => notice(String(error)))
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
      refreshManagement();
      draw();
    })
    .catch((error) => notice(String(error)))
    .finally(() => {
      busy = false;
    });
});
on("assessDirective", () => {
  const area = freeRoadDraft ? freePlacementArea : areaState();
  if (!area || busy) return;
  if (freeRoadDraft && !draftRoads.length) {
    notice("Draw at least one street alignment on the map.");
    return;
  }
  if (el("directiveFamily").value === "transit") {
    if (!el("busInterval").reportValidity()) return;
    el("directiveTarget").value = String(
      Math.round(Number(el("busInterval").value) * 2.5),
    );
  }
  const directive: Directive = {
    area,
    family: el("directiveFamily").value as Family,
    target: Number(el("directiveTarget").value),
    private_growth: el("privateGrowth").checked,
    service: el("directiveService").value as ServiceKind,
    bus_capacity: Number(el("busCapacity").value),
    utility:
      el("directiveUtility").value === "both"
        ? null
        : (el("directiveUtility").value as "power" | "water"),
    starter_jobs: el("starterJobsField").hidden
      ? 0
      : Number(el("starterJobs").value),
    levels: Number(el("directiveDensity").value),
    budget: Number(el("directiveBudget").value),
    priority: Number(el("directivePriority").value),
    reserve_service: el("reserveService").checked,
    zone: draftZone,
    roads: draftRoads,
    road_mode: Number(el("directiveRoadMode").value),
  };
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
  layoutRequest = style ? { directive, settings } : undefined;
  const assessment = style
    ? population
        .command<LayoutCandidate[]>({
          command: "generate_layout",
          directive,
          settings,
        })
        .then((candidates) => {
          layoutCandidates = candidates;
          selectedLayout = 0;
          return candidates[0].proposal;
        })
    : population.command<Proposal>({ command: "assess", directive });
  void assessment
    .then((value) => {
      proposal = value;
      renderProposal();
    })
    .catch((error) => {
      resumeReview();
      refreshManagement();
      notice(String(error));
    })
    .finally(() => {
      busy = false;
    });
});
on("reviseProposal", () => {
  proposal = undefined;
  layoutCandidates = [];
  selectedLayout = 0;
  layoutRequest = undefined;
  resumeReview();
  refreshManagement();
  draw();
});
on("approveProposal", () => {
  if (!proposal || busy) return;
  busy = true;
  const candidate = layoutCandidates[selectedLayout];
  const approval =
    candidate && layoutRequest
      ? { command: "approve_layout", ...layoutRequest, candidate }
      : { command: "approve", proposal };
  void population
    .command<ManagedCity>(approval)
    .then((city) => {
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
    .catch((error) => notice(String(error)))
    .finally(() => {
      busy = false;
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
async function pollManagement() {
  if (
    !planningMode ||
    !managed ||
    querying ||
    performance.now() - lastManagementPoll < 250 ||
    (population.latest?.tick ?? 0) - lastManagementTick < 60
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
      summary.revision !== managed.revision ||
      summary.treasury !== managed.treasury
    ) {
      managed = await population.command<ManagedCity>({ command: "ui_state" });
      refreshManagement();
    }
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
for (const multiplier of [1, 2, 4])
  on("speed" + multiplier, () => {
    gameSpeed = multiplier;
    applyGameSpeed();
    for (const value of [1, 2, 4])
      el("speed" + value).setAttribute(
        "aria-pressed",
        String(value === multiplier),
      );
  });
el("nextDay").onclick = async () => {
  if (busy || proposal || !managed?.founded) return;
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
  el("clockTime").textContent =
    `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  el("calendar").textContent =
    `Year ${Math.floor(days / 365) + 1} · Day ${(days % 365) + 1}`;
  el("cityResidents").textContent =
    (population.latest?.count ?? population.count).toLocaleString() +
    " residents";
  setUiIcon("planPauseIcon", state.paused ? "play" : "pause");
  el("planPauseText").textContent = state.paused ? "Play" : "Pause";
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
  el("cityTitle").textContent = managed?.founded
    ? managed.name.toUpperCase()
    : state.planning.undeveloped
      ? "UNDEVELOPED WORLD"
      : "NEON BAY";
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
on("planPause", () => el("play").click());
el("planSave").onclick = saveProject;
on("planLoad", () => el("open").click());
on("planUndo", () => el("undo").click());
on("planRoads", () => {
  chooseDirective("transport");
  if (managed?.serviced.length || !managed?.greenfield) el("roads").click();
});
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
  state.paused = !state.paused;
  population.pause(state.paused);
  if (planningMode) renderFirstCityGuide();
  draw();
  setUiIcon("playIcon", state.paused ? "play" : "pause");
});
let last = performance.now();
function frame(now: number) {
  if (now - last >= 15) {
    if (planningMode && busy) void pollManagement();
    if (state.mapScale !== "city") void pollCampaign();
    if (!state.paused && !drag) {
      state.seconds += Math.min(0.2, (now - last) / 1000) * gameSpeed;
      draw();
    } else if (tiles.needsFrame || (planningMode && busy)) draw();
    last = now;
  }
  updateAdvisor();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
