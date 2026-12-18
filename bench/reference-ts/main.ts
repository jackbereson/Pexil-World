import * as T from "three";
import { Population } from "./src/population";
import { monitor } from "./src/monitor";
import { traffic } from "./traffic";
import {
  createIcons,
  Undo2,
  FolderOpen,
  Save,
  Maximize,
  Minimize,
  Download,
  Dices,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  Sunset,
  Moon,
  Minus,
  Plus,
  Scan,
  X,
} from "lucide";
import "@fontsource/space-grotesk/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "./style.css";
import { types, sizes, make, cameraBounds, type Lot } from "./src/world";
import { environment } from "./src/lighting";
import { TileCache } from "./src/tiles";
createIcons({
  icons: {
    Undo2,
    FolderOpen,
    Save,
    Maximize,
    Minimize,
    Download,
    Dices,
    RefreshCw,
    SlidersHorizontal,
    Sun,
    Sunset,
    Moon,
    Minus,
    Plus,
    Scan,
    X,
  },
});
const el = (id: string) => document.getElementById(id) as HTMLInputElement;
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
const animate = traffic(scene);
const sizeParam = Number(new URLSearchParams(location.search).get("size"));
const size = sizes.find((n) => n === sizeParam) ?? 12;
const bounds = cameraBounds(size);
const { material, sky, sun, evening } = environment(scene, size);
const tiles = new TileCache(scene, material, size);
const count = Number(new URLSearchParams(location.search).get("population"));
const population = new Population(
  Number.isInteger(count) && count > 0 && count <= 100000 ? count : 0,
  size,
);
const reportFrame = monitor(renderer, tiles, size, population);
for (const side of sizes) {
  const link = document.createElement("a");
  link.textContent = String(side);
  link.href = "?size=" + side + "&perf&population=" + population.count;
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
let state = {
  version: 1,
  seed: 1842,
  density: 86,
  limit: 5,
  zoom: 4,
  x: 44,
  y: 44,
  time: 0,
  seconds: 0,
  paused: false,
  lots: [] as Lot[],
};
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
let unit = 1;
let targetWidth = 0,
  displayWidth = 0,
  fromWidth = 0,
  initialBacklog = 0;
function draw() {
  const zoom = levels[state.zoom];
  const W = canvas.width,
    H = canvas.height;
  unit = zoom * Math.SQRT2 * (W < 660 ? 0.5 : W > 1680 ? 1.5 : 1);
  const w = W / unit / 2,
    h = H / unit / 2;
  if (tiles.update(state, w, h)) {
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
  Object.assign(cam, {
    left: -displayWidth,
    right: displayWidth,
    top: displayHeight,
    bottom: -displayHeight,
  });
  cam.position.set(state.x + 600, 490, state.y + 600);
  cam.lookAt(state.x, 0, state.y);
  cam.updateProjectionMatrix();
  animate(state.seconds, tiles.refineries, state.time === 2, size);
  renderer.render(scene, cam);
  canvas.dataset.pending = String(tiles.pending);
  el("export").disabled = tiles.pending > 0;
  reportFrame();
  el("scale").textContent = Math.round(zoom * 50) + "%";
  el("in").disabled = state.zoom === levels.length - 1;
  el("out").disabled = !state.zoom;
}
function resize() {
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
const history: string[] = [];
function record() {
  history.push(JSON.stringify(state));
  if (history.length > 40) history.shift();
  el("undo").disabled = false;
}
function sync() {
  el("play").textContent = state.paused ? "▶" : "Ⅱ";
  el("seed").value = String(state.seed);
  for (const id of ["density", "limit"] as const) {
    el(id).value = String(state[id]);
    el(id + "Text").textContent = state[id] + (id === "density" ? "%" : "");
  }
  el("undo").disabled = !history.length;
  light();
}
function refresh() {
  sync();
  population.reset(state.lots, state.seed, state.paused);
  tiles.clear();
  resize();
}
function generate(seed: number) {
  const before = state.seed;
  state.seed = seed;
  state.lots = Array.from({ length: size * size }, (_, i) => {
    const old = state.lots[i];
    if (old?.locked) {
      if (before !== seed)
        old.originalSeed ??=
          ((before ^ Math.imul(i + 1, 0x9e3779b9)) * 131) >>> 0;
      return old;
    }
    return make(i, size, state);
  });
  close();
  refresh();
}
function close() {
  selected = -1;
  el("edit").hidden = true;
}
function panel(i: number) {
  selected = i;
  el("edit").hidden = false;
  el("citySettings").hidden = i >= 0;
  el("lotSettings").hidden = i < 0;
  el("name").textContent =
    i < 0 ? "City settings" : "Plot " + String(i + 1).padStart(3, "0");
  if (i < 0) return;
  const l = state.lots[i];
  el("lock").checked = l.locked;
  el("kind").value = String(l.kind);
  el("floor").max = String(l.kind === 1 ? 2 : l.kind === 5 ? 4 : 7);
  el("floor").value = String(l.levels);
  el("floorText").textContent = el("floor").value;
  el("floorLabel").hidden = ![0, 1, 5].includes(l.kind);
}
el("kind").innerHTML = ["Bare rock", ...types]
  .map((v, i) => '<option value="' + (i - 1) + '">' + v + "</option>")
  .join("");
for (const id of ["kind", "lock", "floor", "reroll"]) {
  const edit = () => {
    record();
    const l = state.lots[selected];
    if (id === "lock") l.locked = el(id).checked;
    if (id === "kind") l.kind = +el(id).value;
    if (id === "floor") l.levels = +el(id).value;
    if (id === "reroll") {
      l.variant++;
      l.kind = (l.kind + 1) % types.length;
    }
    if (id !== "lock") tiles.remove(selected);
    if (id === "kind" || id === "reroll")
      population.reset(state.lots, state.seed, state.paused);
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
    record();
    state[id] = +el(id).value;
    generate(state.seed);
    panel(-1);
  };
}
on("close", close);
on("settings", () =>
  !el("edit").hidden && selected < 0 ? close() : panel(-1),
);
on("undo", () => {
  if (history.length) {
    state = JSON.parse(history.pop()!);
    close();
    refresh();
  }
});
function newSeed() {
  return Math.floor(Math.random() * 99999999);
}
on("dice", () => {
  el("seed").value = String(newSeed());
});
on("generate", () => {
  if (!el("seed").reportValidity()) return;
  record();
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
  state.x = state.y = 44;
  state.zoom = 4;
  close();
  draw();
});
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom(-Math.sign(e.deltaY));
};
let drag: number[] | null = null;
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  drag = [e.clientX, e.clientY, state.x, state.y];
};
canvas.onpointermove = (e) => {
  if (!drag) return;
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
canvas.onpointercancel = () => (drag = null);
canvas.onpointerup = (e) => {
  if (drag && Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) < 5) {
    const ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        (2 * e.clientX) / innerWidth - 1,
        1 - (2 * e.clientY) / innerHeight,
      ),
      cam,
    );
    const hit = ray.intersectObjects(Array.from(tiles.active.values()))[0];
    if (hit) panel(hit.object.userData.plotId);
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
  if (e.key === "Escape") close();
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
on("save", () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(state)]));
  download(url, "json");
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
on("open", () => el("file").click());
el("file").onchange = async () => {
  const file = el("file").files?.[0];
  if (!file) return;
  try {
    const next: typeof state = JSON.parse(await file.text());
    const num = (x: number, a: number, b: number) =>
      Number.isInteger(x) && x >= a && x <= b;
    if (
      next.version !== 1 ||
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
          (l.originalSeed === undefined || num(l.originalSeed, 0, 4294967295)),
      )
    )
      throw Error();
    record();
    state = next;
    close();
    refresh();
  } catch {
    el("notice").hidden = false;
    el("notice").textContent = "Invalid Pixel City project";
    setTimeout(() => (el("notice").hidden = true), 2500);
  }
  el("file").value = "";
};
generate(state.seed);
on("play", () => {
  state.paused = !state.paused;
  population.pause(state.paused);
  el("play").textContent = state.paused ? "▶" : "Ⅱ";
});
let last = performance.now();
function frame(now: number) {
  if (now - last >= 15) {
    if (!state.paused && !drag) {
      state.seconds += Math.min(0.2, (now - last) / 1000);
      draw();
    } else if (tiles.needsFrame) draw();
    last = now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
