import type { residents, Census, View } from "./residents";
let view: View = [44, 44, 240, 145];
const module = import("./residents");
let periodMs: number;
let heat = false;
let warmup = 0;
let timer: number | undefined;
let run: ReturnType<typeof residents> | undefined;
let last = 0,
  due = 0,
  elapsed = 0,
  late = 0;
function step() {
  if (!run) return;
  const start = performance.now();
  const report = run(view, heat);
  const end = performance.now();
  if (start - due > periodMs) late++;
  elapsed += start - last;
  last = start;
  self.postMessage(
    { ...report, ms: end - start, elapsed, late, warmup },
    {
      transfer: [
        ...(report.loads ? [report.loads.buffer] : []),
        report.cars.buffer,
        report.grades.buffer,
        report.crossings.buffer,
        report.trains.buffer,
        report.people.buffer,
        report.heights.buffer,
      ],
    },
  );
  due += periodMs;
  if (due < end - periodMs) due = end + periodMs;
  timer = self.setTimeout(step, Math.max(0, due - end));
}
self.onmessage = async ({
  data,
}: MessageEvent<
  { reset?: Census; paused: boolean } | { view: View } | { heat: boolean }
>) => {
  if ("heat" in data) {
    heat = data.heat;
    return;
  }
  if ("view" in data) {
    view = data.view;
    return;
  }
  const core = await module;
  periodMs = core.periodMs;
  clearTimeout(timer);
  if (data.reset) {
    run = core.residents(data.reset);
    // Start small live cities during a shift, after passengers have reached stations.
    warmup = data.reset.size === 12 && data.reset.count <= 3000 ? 400 : 0;
    for (let i = 0; i < warmup; i++) run(view);
    elapsed = late = 0;
  }
  if (!data.paused) {
    last = performance.now();
    due = last + periodMs;
    timer = self.setTimeout(step, periodMs);
  }
};
