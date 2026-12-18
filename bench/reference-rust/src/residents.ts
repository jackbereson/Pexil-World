import { createEngine } from "./engine.ts";
export type Census = {
  count: number;
  seed: number;
  kinds: Int8Array;
  size: number;
};
export const periodMs = 100;
export function residents({ count, seed, kinds, size }: Census) {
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
  return () => {
    const report = engine.tick_population();
    const [tick, count, work, moving, home, peak, net, bytes] =
      new Float64Array(engine.memory.buffer, report, 8);
    return { tick, count, work, moving, home, peak, net, bytes };
  };
}
export type Report = ReturnType<ReturnType<typeof residents>> & {
  ms: number;
  elapsed: number;
  late: number;
};
