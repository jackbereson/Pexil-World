import type { Job, GeometryData } from "./geometry";

// At most one batch per worker is in flight. A new camera plan replaces
// queued jobs; old responses are checked by identity before upload.
export class MeshPool {
  private workers = new Set<Worker>();
  private idle = new Set<Worker>();
  private queue: Job[] = [];
  private cursor = 0;
  private busy = new Set<Job>();
  private fallback = false;
  constructor(private receive: (job: Job, data: GeometryData) => void) {
    const n = Math.max(
      1,
      Math.min(4, (navigator.hardwareConcurrency || 4) - 2),
    );
    for (let i = 0; i < n; i++) {
      try {
        const worker = new Worker(
          new URL("./geometry.worker.ts", import.meta.url),
          { type: "module" },
        );
        this.workers.add(worker);
        this.idle.add(worker);
      } catch {
        break;
      }
    }
  }
  get size() {
    return this.workers.size;
  }
  plan(requests: Job[]) {
    this.queue = requests.filter((job) => !this.busy.has(job));
    this.cursor = 0;
    this.dispatch();
  }
  private dispatch() {
    while (this.cursor < this.queue.length) {
      const worker = this.idle.values().next().value;
      if (!worker) {
        if (!this.size && !this.fallback) void this.local();
        return;
      }
      const batch = this.queue.slice(this.cursor, this.cursor + 12);
      this.cursor += batch.length;
      for (const job of batch) this.busy.add(job);
      this.idle.delete(worker);
      worker.onmessage = ({ data }: MessageEvent<GeometryData[]>) => {
        this.idle.add(worker);
        batch.forEach((job, i) => {
          this.busy.delete(job);
          this.receive(job, data[i]);
        });
        this.dispatch();
      };
      worker.onerror = () => {
        worker.terminate();
        this.workers.delete(worker);
        for (const job of batch) {
          this.busy.delete(job);
          this.queue.push(job);
        }
        this.dispatch();
      };
      worker.postMessage(batch);
    }
  }
  private async local() {
    this.fallback = true;
    const { plot } = await import("../city");
    while (this.cursor < this.queue.length) {
      const deadline = performance.now() + 4;
      do {
        const job = this.queue[this.cursor++];
        this.receive(
          job,
          plot(job.lot, job.seed, job.a, job.b, job.step, job.omitStreets, job.surface),
        );
      } while (this.cursor < this.queue.length && performance.now() < deadline);
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    this.fallback = false;
  }
}
