import { residents } from "../src/residents.ts";
import {
  architectureRole,
  architectureLevels,
  architectures,
} from "../src/architectures.ts";
import { rectangle } from "../src/planning.ts";
import assert from "node:assert/strict";

export function commissionRailCity(id = "specialty-rail-test") {
  const size = 12,
    seed = 1842,
    view = [44, 44, 700, 700];
  const kinds = new Int8Array(size * size).fill(-1);
  const levels = Array(size * size).fill(1);
  for (const home of [28, 29, 31]) {
    kinds[home] = 0;
    levels[home] = 4;
  }
  const census = { size, seed, count: 0, kinds };
  const run = residents(census);
  run.command({
    command: "initialize",
    id,
    founded: true,
    levels,
    locks: Array(size * size).fill(false),
  });
  for (const [design, site] of [
    [57, 30],
    [71, 34],
  ]) {
    const entry = architectures[design],
      role = architectureRole(entry);
    const quote = run.command({
      command: "assess",
      directive: {
        area: {
          id: "free-placement/design/" + design,
          name: entry.name,
          polygon: rectangle(-250, -250, 350, 350),
        },
        family: role.family,
        target: role.target,
        levels: architectureLevels(entry),
        budget: 100000,
        priority: 3,
        starter_jobs: 0,
        private_growth: false,
        reserve_service: false,
        zone: [site],
        roads: [],
        road_mode: 0,
      },
    });
    assert.deepEqual(quote.blockers, []);
    run.command({ command: "approve", proposal: quote });
  }
  let state, report;
  for (let day = 0; day < 20; day++) {
    report = run.advance(view, false, 3600);
    state = run.command({ command: "state" });
    if (
      state.specializations?.mobility.routes.some(
        (r) => r.mode === "rail" && r.completed > 0,
      )
    )
      break;
  }
  assert(
    state.specializations?.mobility.routes.some(
      (r) => r.mode === "rail" && r.completed > 0,
    ),
    "two commissioned stations must have completed real journeys",
  );
  assert(report.count > 0);
  return {
    run,
    state,
    report,
    census: { ...census, count: report.count },
    view,
  };
}
