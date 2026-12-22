import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";

export const millennium = 3600 * 365 * 1000;

// Supported full-state snapshots begin with the version and Population.tick.
// Restoring immediately before a calendar boundary exercises the real daily
// settlement through Wasm without simulating 1.314 billion unrelated ticks.
export function beforeMillennium(run, census, view, number = 1) {
  const bytes = Buffer.from(run.snapshot());
  assert([24, 32, 33].includes(bytes.readUInt32LE(0)));
  const tick = number * millennium - 1;
  assert(bytes.readUInt32LE(4) < tick);
  bytes.writeUInt32LE(tick, 4);
  return residents({ ...census, count: run.inspect(view, false).count }, bytes);
}
