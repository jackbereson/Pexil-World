import * as T from "three";
import { themePalette } from "./theme.ts";
import { createEngine } from "./engine";
import type { Population } from "./population";
import { setOptionValue } from "./option-grid";

const modes = [
  "Two-way",
  "Both forward",
  "Both reverse",
  "Closed",
  "Forward only",
  "Reverse only",
];
const directions = [
  [1, -1],
  [1, 1],
  [-1, -1],
  [0, 0],
  [1, 0],
  [0, -1],
];
const el = (id: string) => document.getElementById(id)!;

// Draw both physical strips in one call. The map is visible through tall
// buildings while editing. Outside the tool only modified markings remain.
function markings(count: number) {
  const road = themePalette().road;
  // This shader writes display RGB directly, so use the palette's sRGB color values.
  const rgb = (value: string) => ({ value: new T.Color(value).convertLinearToSRGB() });
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: {
      emptyColor: rgb(road.empty),
      lightColor: rgb(road.light),
      mediumColor: rgb(road.medium),
      heavyColor: rgb(road.heavy),
      closedColor: rgb(road.closed),
      blockedColor: rgb(road.blocked),
      arrowColor: rgb(road.arrow),
      selectedColor: rgb(road.selected),
    },
    vertexShader: `
 varying vec2 p; varying vec3 data;
 void main(){p=uv;data=instanceColor;
 gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);}`,
    fragmentShader: `
 varying vec2 p; varying vec3 data;
 uniform vec3 emptyColor,lightColor,mediumColor,heavyColor;
 uniform vec3 closedColor,blockedColor,arrowColor,selectedColor;
 void main(){
 float load=data.r;
 vec3 color=load<0.01?emptyColor:load<.35?lightColor:load<.65?mediumColor:heavyColor;
 float alpha=.94;
 float x=fract(p.x*3.)-.5;
 float y=abs(p.y-.5);
 if(data.g>.5){
   color=closedColor;
   if(abs(abs(x)*5.-y)<.12) color=blockedColor;
 }else if(abs(x+y*.23-.04)<.055 && y<.41){
   color=arrowColor;alpha=1.;
 }else if(data.b<.1){discard;}
 if(data.b>1.5 && (y>.35 || abs(p.x-.5)>.47)) color=selectedColor;
 gl_FragColor=vec4(color,alpha);
 }`,
  });
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), mat, count * 2);
  mat.forceSinglePass = true;
  mesh.setColorAt(0, new T.Color());
  mesh.frustumCulled = false;
  mesh.renderOrder = 100;
  mesh.count = 0;
  return mesh;
}
export function roadEditor(
  size: number,
  scene: T.Scene,
  population: Population,
  read: () => number[],
  commit: (plan: number[]) => Promise<void>,
  redraw: () => void,
  commissioned: (id: number) => boolean = () => true,
) {
  const core = createEngine();
  const count = size * (size / 2 - 1);
  const address = core.street_layout(size);
  const coords = new Int32Array(core.memory.buffer, address, 5 * count).slice();
  const mesh = markings(count);
  scene.add(mesh);
  const matrix = new T.Matrix4(),
    color = new T.Color();
  let selected = -1,
    open = false,
    heat = false,
    dirty = true;
  let lastPlan: number[] | undefined, lastLoads: Uint8Array | undefined;
  const picker = el("roadMode") as HTMLSelectElement;
  const info = el("roadInfo"),
    hint = el("roadHint");
  const apply = el("roadApply") as HTMLButtonElement;
  function valid(plan: number[]) {
    if (!Array.isArray(plan)) return false;
    if (!plan.length) return true;
    if (
      plan.length !== count ||
      !plan.every((m) => Number.isInteger(m) && m >= 0 && m < modes.length)
    )
      return false;
    const ptr = core.plan_ptr(size);
    new Uint8Array(core.memory.buffer, ptr, count).set(plan);
    return !!core.check_plan(size, false);
  }
  function selection() {
    const i = selected * 5;
    const names =
      coords[i] === coords[i + 2] ? ["SW ↙", "NE ↗"] : ["SE ↘", "NW ↖"];
    picker.replaceChildren(
      ...[
        "Two-way",
        "2 lanes · " + names[0],
        "2 lanes · " + names[1],
        "Close road",
        "1 lane · " + names[0],
        "1 lane · " + names[1],
      ].map((s, k) => new Option(s, String(k))),
    );
    picker.disabled = apply.disabled = selected < 0;
    setOptionValue(picker, String(read()[selected] ?? 0));
    hint.textContent =
      selected < 0
        ? "Select a street between junctions."
        : "Live edit · occupied lanes drain before reversing.";
    dirty = true;
  }
  function toggle(edit: boolean, map: boolean) {
    open = edit;
    heat = map;
    el("roadPanel").hidden = !open && !heat;
    el("roadControls").hidden = !open;
    el("roadLegend").hidden = !heat;
    el("roads").setAttribute("aria-pressed", String(open));
    el("heat").setAttribute("aria-pressed", String(heat));
    population.setHeat(heat || open);
    mesh.material.depthTest = !(open || heat);
    selected = -1;
    selection();
    redraw();
  }
  async function change(plan: number[]) {
    if (!valid(plan)) {
      hint.textContent = "Blocked · every junction needs a route both ways.";
      return;
    }
    if (
      plan.some((m, i) => m !== (read()[i] ?? 0)) ||
      (!plan.length && read().length)
    ) {
      apply.disabled = true;
      await commit(plan.some(Boolean) ? plan : []);
    }
    selection();
    redraw();
  }
  apply.onclick = () => {
    if (selected < 0) return;
    const plan = read().length ? read().slice() : Array(count).fill(0);
    plan[selected] = +picker.value;
    change(plan);
  };
  el("roadReset").onclick = () => change([]);
  el("roadClose").onclick = () => toggle(false, false);
  function pick(x: number, z: number) {
    if (!open && !heat) return false;
    let nearest = -1,
      best = 14;
    for (let k = 0; k < count; k++) {
      if (!commissioned(k)) continue;
      const i = k * 5;
      const dx = x - T.MathUtils.clamp(x, coords[i], coords[i + 2]);
      const dz = z - T.MathUtils.clamp(z, coords[i + 1], coords[i + 3]);
      const d = Math.hypot(dx, dz);
      if (d < best) {
        best = d;
        nearest = k;
      }
    }
    selected = nearest;
    selection();
    redraw();
    return true;
  }
  function update() {
    const plan = read(),
      loads = population.latest?.loads;
    const active = open || heat;
    if (lastPlan !== plan) {
      lastPlan = plan;
      selection();
    }
    if (!dirty && (!active || lastLoads === loads)) return;
    const geometryChanged = dirty;
    dirty = false;
    lastLoads = loads;
    mesh.count = 0;
    mesh.visible = active || !!plan.length;
    if (!mesh.visible) return;
    if (active) {
      info.textContent =
        selected < 0
          ? loads
            ? population.latest?.draining
              ? "Draining lanes…"
              : "Surface lanes"
            : "No live data · run simulation"
          : "Street " +
            (selected + 1) +
            " · " +
            (loads
              ? [0, 1]
                  .map((j) =>
                    directions[plan[selected] ?? 0][j]
                      ? loads[2 * selected + j] + "/" + coords[5 * selected + 4]
                      : "off",
                  )
                  .join("  |  ")
              : modes[plan[selected] ?? 0]);
    }
    for (let k = 0; k < count; k++) {
      if (!commissioned(k)) continue;
      const mode = plan[k] ?? 0;
      if (!active && !mode) continue;
      const i = 5 * k,
        x = coords[i],
        z = coords[i + 1],
        dx = coords[i + 2] - x,
        dz = coords[i + 3] - z;
      const len = dx + dz,
        ux = dx / len,
        uz = dz / len;
      for (let j = 0; j < 2; j++) {
        const dir = directions[mode][j],
          sign = dir || 1,
          side = j ? -2.65 : 2.65;
        const width = active ? 5.1 : 4.5;
        if (geometryChanged) {
          matrix.set(
            ux * sign * (len - 16),
            -uz * width,
            0,
            x + dx / 2 - uz * side,
            0,
            0,
            1,
            1.17,
            uz * sign * (len - 16),
            ux * width,
            0,
            z + dz / 2 + ux * side,
            0,
            0,
            0,
            1,
          );
          mesh.setMatrixAt(mesh.count, matrix);
        }
        const load = heat && loads ? loads[k * 2 + j] / coords[i + 4] : 0;
        mesh.setColorAt(
          mesh.count++,
          color.setRGB(
            load,
            dir ? 0 : 1,
            active ? (k === selected ? 2 : 1) : 0,
          ),
        );
      }
    }
    if (geometryChanged) mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }
  return {
    pick,
    valid,
    update,
    close: () => {
      if (open || heat) toggle(false, false);
    },
    edit: () => toggle(!open, heat),
    heat: () => toggle(open, !heat),
  };
}
