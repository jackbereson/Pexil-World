import type { residents, Census } from "./residents";
const module = import("./residents");
let periodMs: number;
let timer: number | undefined;
let run: ReturnType<typeof residents> | undefined;
let last = 0,
  due = 0,
  elapsed = 0,
  late = 0;
function step() {
  if (!run) return;
  const start = performance.now();
  const report = run();
  const end = performance.now();
  if (start - due > periodMs) late++;
  elapsed += start - last;
  last = start;
  self.postMessage({ ...report, ms: end - start, elapsed, late });
  due += periodMs;
  if (due < end - periodMs) due = end + periodMs;
  timer = self.setTimeout(step, Math.max(0, due - end));
}
self.onmessage = async ({
  data,
}: MessageEvent<{ reset?: Census; paused: boolean }>) => {
  const core = await module;
  periodMs = core.periodMs;
  clearTimeout(timer);
  if (data.reset) {
    run = core.residents(data.reset);
    elapsed = late = 0;
  }
  if (!data.paused) {
    last = performance.now();
    due = last + periodMs;
    timer = self.setTimeout(step, periodMs);
  }
};
