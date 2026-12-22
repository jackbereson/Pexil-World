// Rust owns these offsets. Never retain a typed view across a call that
// allocates, or transfer an instance's backing memory to another worker.
type Engine = {
  memory: WebAssembly.Memory;
  natural_sample(seed: number, x: number, z: number, zone: number): number;
  seed_for(id: number, seed: number): number;
  make_lot(
    id: number,
    size: number,
    seed: number,
    density: number,
    limit: number,
  ): number;
  palette_ptr(): number;
  plot(
    kind: number,
    levels: number,
    variant: number,
    seed: number,
    x: number,
    y: number,
    step: number,
    omitStreets: boolean,
  ): number;
  plot_streetscape(kind: number, levels: number, variant: number, seed: number, x: number, y: number, step: number, omitStreets: boolean, role: number, tier: number, outdoorPlanting: boolean, destruction: number): number;
  deck_begin(step: number): void;
  deck_piece(kind: number, x: number, y: number, span: number, transpose: boolean): void;
  deck_finish(): number;
  fractures_ptr(): number;
  fractures_len(): number;
  positions_ptr(): number;
  normals_ptr(): number;
  indices_ptr(): number;
  colors_ptr(): number;
  plan_ptr(size: number): number;
  street_layout(size: number): number;
  check_plan(size: number, install: boolean): number;
  lane_loads(): number;
  snapshot_save(): number;
  motion_snapshot_save(): number;
  motion_layout(): bigint;
  snapshot_ptr(length: number): number;
  snapshot_load(size: number, count: number): number;
  population_report(): number;
  population_size(): number;
  event_alert_revision(): number;
  command_ptr(length: number): number;
  management_command(): number;
  road_draining(): number;
  lot_counts(): number;
  kinds_ptr(size: number): number;
  apply_lots(): number;
  init_population(count: number, seed: number, size: number): void;
  set_building_damage(enabled: boolean): void;
  set_profile_rules(frequency: number, severity: number, support: number, wear: number, disasters: boolean, incidents: boolean, eventGroups: number): void;
  tick_population(x: number, y: number, w: number, h: number): number;
  tick_motion(x: number, y: number, w: number, h: number): number;
  vehicles_ptr(): number;
  crossings_ptr(): number;
  grades_ptr(): number;
  heights_ptr(): number;
  walkers_ptr(): number;
  trains_ptr(): number;
};
const url = new URL("./pixel_core.wasm", import.meta.url);
async function compile() {
  if (url.protocol === "file:") {
    // Node's test runner loads the same artifact as Vite.
    const fs = "node:fs/promises";
    const { readFile } = await import(/* @vite-ignore */ fs);
    return WebAssembly.compile(await readFile(url));
  }
  const response = await fetch(url);
  if (!response.ok)
    throw new Error("Cannot load Pixel City core: " + response.status);
  return response.headers.get("content-type")?.split(";")[0] ===
    "application/wasm"
    ? WebAssembly.compileStreaming(response)
    : WebAssembly.compile(await response.arrayBuffer());
}
const module = await compile();
export const createEngine = () =>
  new WebAssembly.Instance(module).exports as unknown as Engine;
