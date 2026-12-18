import { createEngine } from "./engine.ts";
export type Census = {
  roads?: number[];
  count: number;
  seed: number;
  kinds: Int8Array;
  size: number;
};
export const periodMs = 100;
export function residents({ roads, count, seed, kinds, size }: Census) {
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
  const ptr = engine.kinds_ptr(size);
  new Int8Array(engine.memory.buffer, ptr, kinds.length).set(kinds);
  engine.init_population(count, seed, size);
  const segments = size * (size / 2 - 1);
  if (roads?.length) {
    if (
      roads.length !== segments ||
      !roads.every((m) => Number.isInteger(m) && m >= 0 && m <= 5)
    )
      throw Error("Invalid roads");
    const address = engine.plan_ptr(size);
    new Uint8Array(engine.memory.buffer, address, segments).set(roads);
    if (!engine.check_plan(size, true)) throw Error("Disconnected streets");
  }
  return (view: View = [44, 44, 240, 145], heat = false) => {
    const report = engine.tick_population(...view);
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
    ] = new Float64Array(engine.memory.buffer, report, 44);
    const grades = new Float32Array(
      engine.memory.buffer,
      engine.grades_ptr(),
      visible,
    ).slice();
    const crossings = new Uint8Array(
      engine.memory.buffer,
      engine.crossings_ptr(),
      (size * size) / 4,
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
      crossings,
      grades,
      cars,
    };
  };
}
export type View = [number, number, number, number];
export type Report = ReturnType<ReturnType<typeof residents>> & {
  ms: number;
  elapsed: number;
  late: number;
  warmup: number;
};
