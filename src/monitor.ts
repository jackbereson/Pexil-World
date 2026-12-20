import type { WebGLRenderer } from "three";
import type { TileCache } from "./tiles";
import type { Population } from "./population";

// Report rendered frames, not the refresh rate of an idle browser tab.
export function monitor(
  renderer: WebGLRenderer,
  tiles: TileCache,
  size: number,
  population: Population,
) {
  const hud = document.createElement("output");
  hud.id = "perf";
  hud.className = "panel";
  hud.hidden = !new URLSearchParams(location.search).has("perf");
  document.body.append(hud);
  let start = performance.now();
  let frames = 0;
  let previous = start;
  let durations: number[] = [];
  function reset() {
    start = previous = performance.now();
    frames = 0;
    durations = [];
  }
  window.addEventListener("keydown", (event) => {
    if (
      event.key.toLowerCase() !== "p" ||
      event.target instanceof HTMLInputElement
    )
      return;
    hud.hidden = !hud.hidden;
    reset();
  });
  document.addEventListener("visibilitychange", reset);
  return () => {
    if (hud.hidden) return;
    const now = performance.now();
    durations.push(now - previous);
    previous = now;
    frames++;
    if (now - start < 750) return;
    const p95 = durations.sort((a, b) => a - b)[Math.ceil(frames * 0.95) - 1];
    const { calls, triangles } = renderer.info.render;
    const sim = population.summary();
    hud.textContent = [
      ((1000 * frames) / (now - start)).toFixed(1) +
        " FPS   p95 " +
        p95.toFixed(1) +
        " ms",
      tiles.active.size + " / " + size * size + " plots loaded",
      calls + " calls   " + triangles.toLocaleString() + " triangles",
      (tiles.bytes() / 1048576).toFixed(1) + " MiB plot geometry",
      tiles.workerCount + " mesh workers   " + tiles.pending + " pending",
      ...(sim
        ? [
            sim.count.toLocaleString("en-US") +
              " residents   " +
              sim.hz.toFixed(1) +
              " Hz",
            "Tick p95 " + sim.p95Ms.toFixed(2) + " ms",
            sim.nodes + " nodes   " + sim.lanes + " lanes",
            sim.searches + " A*   " + sim.reroutes + " reroutes",
            sim.moving -
              sim.railActive -
              sim.waiting +
              sim.freightActive +
              " driving   " +
              sim.visible +
              " drawn",
            sim.waiting + " joining   " + sim.stopped + " stopped",
            sim.elevated + " on expressway",
            sim.freightActive + " freight · " + sim.cargoUnits + " cargo units",
            sim.railActive -
              sim.railWaiting -
              sim.onboard +
              " walking   " +
              sim.railWaiting +
              " at stations",
            sim.onboard + " on trains   " + sim.alighted + " alighted",
            sim.transfers +
              " transfers   " +
              sim.throughJobs +
              " jobs via transfer",
            sim.waitingRed + " at curb   " + sim.crossed + " crossings",
            sim.yields + " yield ticks   " + sim.ramps + " ramp entries",
            sim.railJobs + " reached work by rail",
            sim.completed + sim.railCompleted + " trips completed",
          ]
        : []),
    ].join("\n");
    reset();
  };
}
