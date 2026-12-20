import assert from "node:assert/strict";
import { fixture, settingsFor } from "./urban-fixtures.mjs";
const results = [];
const view = [44, 44, 1200, 800];
function percentiles(times) {
  times.sort((a, b) => a - b);
  return {
    p50Ms: times[Math.floor(times.length / 2)],
    p95Ms: times[Math.ceil(times.length * 0.95) - 1],
  };
}
for (const size of [12, 32, 64, 128]) {
  const style = "hybrid",
    { run, directive } = fixture(style, 1842, size);
  if (size === 12)
    directive.area = {
      ...directive.area,
      polygon: [
        [-215, -215],
        [295, -215],
        [295, 295],
        [-215, 295],
      ],
    };
  directive.starter_jobs = 16;
  const times = [];
  let candidate, settings;
  for (let i = 0; i < 20; i++) {
    settings = settingsFor(style, i + 1, 3);
    const start = performance.now();
    const candidates = run.command({
      command: "generate_layout",
      directive,
      settings,
    });
    times.push(performance.now() - start);
    candidate = candidates.find((c) => !c.proposal.blockers.length);
    assert(
      candidate,
      `${size}: ${JSON.stringify(candidates.map((c) => c.proposal.blockers))}`,
    );
  }
  run.command({ command: "approve_layout", directive, settings, candidate });
  let report;
  for (let day = 0; day < 80; day++) {
    report = run.advance(view, false, 3600);
    if (
      day % 5 === 0 &&
      run
        .command({ command: "state" })
        .plans.every((p) => p.projects.every((p) => p.status === "complete"))
    )
      break;
  }
  const city = run.command({ command: "state" });
  assert(city.urban.streets.every((s) => s.commissioned));
  assert(report.count > 0);
  const motion = [];
  for (let i = 0; i < 300; i++) {
    const start = performance.now();
    report = run(view, false);
    motion.push(performance.now() - start);
  }
  results.push({
    size,
    preview: percentiles(times),
    tick: percentiles(motion),
    streets: city.urban.streets.length,
    nodes: city.urban.nodes.length,
    parcels: Object.keys(city.urban.parcels).length,
    residents: report.count,
    snapshotBytes: run.snapshot().byteLength,
    candidateBytes: JSON.stringify(candidate).length,
  });
  console.log(JSON.stringify(results.at(-1)));
}
