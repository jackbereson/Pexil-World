import type { Lot } from "./world";
import type { Report } from "./residents";

export class Population {
  latest?: Report;
  private worker?: Worker;
  private times: number[] = [];
  private cursor = 0;
  constructor(
    readonly count: number,
    private size: number,
  ) {}
  reset(lots: Lot[], seed: number, paused: boolean) {
    if (!this.count) return;
    this.worker?.terminate();
    this.latest = undefined;
    this.times = [];
    this.cursor = 0;
    const worker = new Worker(
      new URL("./population.worker.ts", import.meta.url),
      { type: "module" },
    );
    this.worker = worker;
    worker.onmessage = ({ data }: MessageEvent<Report>) => {
      if (worker !== this.worker) return;
      this.latest = data;
      this.times[this.cursor++ % 600] = data.ms;
    };
    const kinds = Int8Array.from(lots, (l) => l.kind);
    worker.postMessage(
      { reset: { kinds, seed, count: this.count, size: this.size }, paused },
      [kinds.buffer],
    );
  }
  pause(paused: boolean) {
    this.worker?.postMessage({ paused });
  }
  summary() {
    if (!this.latest) return null;
    const sorted = this.times.slice().sort((a, b) => a - b);
    return {
      ...this.latest,
      hz: (1000 * this.latest.tick) / this.latest.elapsed,
      avgMs: sorted.reduce((a, b) => a + b, 0) / sorted.length,
      p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
      maxMs: sorted[sorted.length - 1],
    };
  }
}
