import type { Lot } from "./world";
import type { Report, View } from "./residents";

export class Population {
  latest?: Report;
  previous?: Float32Array;
  priorReport?: Report;
  received = 0;
  private paused = false;
  private view?: View;
  private worker?: Worker;
  private times: number[] = [];
  private cursor = 0;
  constructor(
    readonly count: number,
    private size: number,
  ) {}
  private heat = false;
  setHeat(enabled: boolean) {
    this.heat = enabled;
    this.worker?.postMessage({ heat: enabled });
  }
  reset(lots: Lot[], seed: number, paused: boolean, roads: number[] = []) {
    if (!this.count) return;
    this.worker?.terminate();
    this.latest = undefined;
    this.previous = undefined;
    this.priorReport = undefined;
    this.view = undefined;
    this.paused = paused;
    this.times = [];
    this.cursor = 0;
    const worker = new Worker(
      new URL("./population.worker.ts", import.meta.url),
      { type: "module" },
    );
    this.worker = worker;
    worker.onmessage = ({ data }: MessageEvent<Report>) => {
      if (worker !== this.worker || this.paused) return;
      this.previous = this.latest?.cars;
      this.priorReport = this.latest;
      this.received = performance.now();
      this.latest = data;
      this.times[this.cursor++ % 600] = data.ms;
    };
    const kinds = Int8Array.from(lots, (l) => l.kind);
    worker.postMessage(
      {
        reset: { roads, kinds, seed, count: this.count, size: this.size },
        paused,
      },
      [kinds.buffer],
    );
    this.setHeat(this.heat);
  }
  pause(paused: boolean) {
    this.paused = paused;
    this.worker?.postMessage({ paused });
  }
  setCamera(x: number, y: number, w: number, h: number) {
    if (!this.worker) return;
    const old = this.view;
    if (
      old &&
      Math.abs(x - old[0]) < 20 &&
      Math.abs(y - old[1]) < 20 &&
      Math.abs(w - old[2]) < 10 &&
      Math.abs(h - old[3]) < 10
    )
      return;
    this.view = [x, y, w, h];
    this.worker.postMessage({ view: this.view });
  }
  summary() {
    if (!this.latest) return null;
    // Paused undo restores a report before the new worker has sampled a tick.
    const sorted = this.times.length
      ? this.times.slice().sort((a, b) => a - b)
      : [this.latest.ms];
    const {
      loads: _loads,
      cars: _cars,
      trains: _trains,
      people: _people,
      heights: _heights,
      grades: _grades,
      crossings: _crossings,
      ...stats
    } = this.latest;
    return {
      ...stats,
      hz:
        (1000 * (this.latest.tick - this.latest.warmup)) / this.latest.elapsed,
      avgMs: sorted.reduce((a, b) => a + b, 0) / sorted.length,
      p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
      maxMs: sorted[sorted.length - 1],
    };
  }
}
