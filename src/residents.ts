import { createEngine } from "./engine.ts";
export type Census = {
  roads?: number[];
  count: number;
  seed: number;
  kinds: Int8Array;
  size: number;
};
export const periodMs = 100;
export function residents(
  { roads, count, seed, kinds, size }: Census,
  snapshot?: Uint8Array,
) {
  if (
    !Number.isInteger(count) ||
    count < 0 ||
    count > 100000 ||
    !Number.isInteger(size) ||
    size < 2 ||
    size > 128 ||
    size % 2 ||
    kinds.length !== size * size
  )
    throw new RangeError("Invalid census");
  const engine = createEngine();
  let mapSize = size;
  const ptr = engine.kinds_ptr(size);
  new Int8Array(engine.memory.buffer, ptr, kinds.length).set(kinds);
  function applyRoads(roads: number[]) {
    const segments = mapSize * (mapSize / 2 - 1);
    if (!roads.length) roads = Array(segments).fill(0);
    if (
      roads.length !== segments ||
      !roads.every((m) => Number.isInteger(m) && m >= 0 && m <= 5)
    )
      throw Error("Invalid roads");
    const address = engine.plan_ptr(mapSize);
    new Uint8Array(engine.memory.buffer, address, segments).set(roads);
    if (!engine.check_plan(mapSize, true)) throw Error("Disconnected streets");
  }
  if (snapshot) {
    if (!snapshot.length || snapshot.length > 128 * 1024 * 1024)
      throw Error("Invalid snapshot");
    const address = engine.snapshot_ptr(snapshot.length);
    new Uint8Array(engine.memory.buffer, address, snapshot.length).set(
      snapshot,
    );
    if (!engine.snapshot_load(size, count)) throw Error("Invalid snapshot");
  } else {
    engine.init_population(count, seed, size);
    if (roads?.length) applyRoads(roads);
  }
  function sample(view: View, heat: boolean, advance: boolean) {
    mapSize = engine.population_size();
    const segments = mapSize * (mapSize / 2 - 1);
    const report = advance
      ? engine.tick_population(...view)
      : engine.population_report();
    const [
      tick,
      count,
      work,
      moving,
      home,
      peak,
      net,
      bytes,
      nodes,
      lanes,
      searches,
      completed,
      waiting,
      stopped,
      reroutes,
      unreachable,
      travelTicks,
      visible,
      dayTicks,
      peopleCount,
      trainCount,
      railActive,
      railWaiting,
      onboard,
      boarded,
      alighted,
      railJobs,
      railCompleted,
      railTicks,
      elevated,
      rider,
      stage,
      rx,
      rz,
      ry,
      from,
      to,
      line,
      transfers,
      throughJobs,
      waitingRed,
      crossed,
      yields,
      ramps,
      freightActive,
      freightDelivered,
      freightBlocked,
      cargoUnits,
      busWaiting,
      busOnboard,
      busCompleted,
      busRoutes,
    ] = new Float64Array(engine.memory.buffer, report, 52);
    const grades = new Float32Array(
      engine.memory.buffer,
      engine.grades_ptr(),
      visible,
    ).slice();
    const crossings = new Uint8Array(
      engine.memory.buffer,
      engine.crossings_ptr(),
      (mapSize * mapSize) / 4,
    ).slice();
    const people = new Float32Array(
      engine.memory.buffer,
      engine.walkers_ptr(),
      peopleCount * 5,
    ).slice();
    const trains = new Float32Array(
      engine.memory.buffer,
      engine.trains_ptr(),
      trainCount * 5,
    ).slice();
    const heights = new Float32Array(
      engine.memory.buffer,
      engine.heights_ptr(),
      visible,
    ).slice();
    const cars = new Float32Array(
      engine.memory.buffer,
      engine.vehicles_ptr(),
      visible * 5,
    ).slice();
    const heatPtr = heat ? engine.lane_loads() : 0;
    const loads = heat
      ? new Uint8Array(engine.memory.buffer, heatPtr, segments * 2).slice()
      : undefined;
    return {
      loads,
      draining: Boolean(engine.road_draining()),
      tick,
      count,
      work,
      moving,
      home,
      peak,
      net,
      bytes,
      nodes,
      lanes,
      searches,
      completed,
      waiting,
      stopped,
      reroutes,
      unreachable,
      travelTicks,
      visible,
      dayTicks,
      people,
      trains,
      heights,
      railActive,
      railWaiting,
      onboard,
      boarded,
      alighted,
      railJobs,
      railCompleted,
      railTicks,
      elevated,
      rider,
      stage,
      rx,
      rz,
      ry,
      from,
      to,
      line,
      transfers,
      throughJobs,
      waitingRed,
      crossed,
      yields,
      ramps,
      freightActive,
      freightDelivered,
      freightBlocked,
      cargoUnits,
      busWaiting,
      busOnboard,
      busCompleted,
      busRoutes,
      crossings,
      grades,
      cars,
    };
  }
  return Object.assign(
    (view: View = [44, 44, 240, 145], heat = false) => sample(view, heat, true),
    {
      inspect: (view: View, heat: boolean) => sample(view, heat, false),
      advance: (view: View, heat: boolean, ticks: number, stop?: () => boolean) => {
        for (let i = 0; i < ticks; i++) {
          engine.tick_population(...view);
          if (stop?.()) break;
        }
        return sample(view, heat, false);
      },
      eventAlertRevision: () => engine.event_alert_revision(),
      advanceMotion: (view: View, ticks: number) => {
        for (let i = 0; i < ticks; i++) engine.tick_motion(...view);
        return sample(view, false, false);
      },
      motionLayout: () => engine.motion_layout(),
      size: () => engine.population_size(),
      motionSnapshot: () => {
        const length = engine.motion_snapshot_save();
        const address = engine.snapshot_ptr(length);
        return new Uint8Array(engine.memory.buffer, address, length).slice();
      },
      applyRoads,
      setBuildingDamage: (enabled: boolean) => engine.set_building_damage(enabled),
      setProfileRules: (rules: import("./profile-rules").SimulationRules) => engine.set_profile_rules(rules.frequency, rules.severity, rules.support, rules.wear, rules.disasters, rules.incidents, rules.eventGroups),
      command: (command: object) => {
        const bytes = new TextEncoder().encode(JSON.stringify(command));
        const address = engine.command_ptr(bytes.length);
        new Uint8Array(engine.memory.buffer, address, bytes.length).set(bytes);
        const length = engine.management_command();
        const resultAddress = engine.command_ptr(length);
        const result = JSON.parse(
          new TextDecoder().decode(
            new Uint8Array(engine.memory.buffer, resultAddress, length),
          ),
        );
        if (result.error) throw Error(result.error);
        mapSize = engine.population_size();
        return result.value;
      },
      applyLots: (kinds: Int8Array) => {
        if (kinds.length !== mapSize * mapSize) throw Error("Invalid lot update");
        const address = engine.kinds_ptr(mapSize);
        new Int8Array(engine.memory.buffer, address, kinds.length).set(kinds);
        if (!engine.apply_lots()) throw Error("Invalid lot update");
      },
      snapshot: () => {
        const length = engine.snapshot_save();
        const address = engine.snapshot_ptr(length);
        return new Uint8Array(engine.memory.buffer, address, length).slice();
      },
      lotCounts: () => {
        const address = engine.lot_counts();
        return new Uint32Array(
          engine.memory.buffer,
          address,
          mapSize * mapSize * 2,
        ).slice();
      },
    },
  );
}
export type View = [number, number, number, number];
type PopulationSample = ReturnType<ReturnType<typeof residents>>;
export type MotionReport = Pick<
  PopulationSample,
  | "tick"
  | "cars"
  | "grades"
  | "heights"
  | "crossings"
  | "people"
  | "trains"
  | "rider"
  | "stage"
  | "rx"
  | "ry"
  | "rz"
  | "from"
  | "to"
  | "line"
>;
export type Report = PopulationSample & {
  ms: number;
  elapsed: number;
  late: number;
  warmup: number;
  motion?: MotionReport | null;
  motionReset?: boolean;
  criticalEvent?: boolean;
};
