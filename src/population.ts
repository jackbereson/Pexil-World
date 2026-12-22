import type { Lot } from "./world";
import type { MotionReport, Report, View } from "./residents";
import { presetRules, simulationRules, type SimulationRules } from "./profile-rules";

type Response = {
  revision?: number;
  snapshot?: Uint8Array;
  counts?: Uint32Array;
  value?: unknown;
  count?: number;
  management?: unknown;
  tick?: number;
  size?: number;
};

export class Population {
  onCriticalEvent?: () => void;
  latest?: Report;
  priorReport?: Report;
  private ambient?: MotionReport;
  private priorAmbient?: MotionReport;
  get motion() {
    return this.ambient ?? this.latest;
  }
  get priorMotion() {
    return this.ambient ? this.priorAmbient : this.priorReport;
  }
  received = 0;
  private view?: View;
  private worker?: Worker;
  private times: number[] = [];
  private cursor = 0;
  private requestId = 0;
  private revision = 0;
  private requests = new Map<
    number,
    { resolve: (data: Response) => void; reject: (error: Error) => void }
  >();
  private ready: Promise<unknown> = Promise.resolve();
  private send(command: object) {
    const id = ++this.requestId;
    return new Promise<Response>((resolve, reject) => {
      if (!this.worker) {
        reject(Error("Simulation not initialized"));
        return;
      }
      this.requests.set(id, { resolve, reject });
      this.worker.postMessage({ ...command, id });
    });
  }
  constructor(
    public count: number,
    private size: number,
    private buildingDamage = true,
    private rules: SimulationRules = simulationRules(presetRules()),
  ) {}
  private heat = false;
  setHeat(enabled: boolean) {
    this.heat = enabled;
    this.worker?.postMessage({ heat: enabled });
  }
  reset(
    lots: Lot[],
    seed: number,
    paused: boolean,
    roads: number[] = [],
    snapshot?: Uint8Array,
    count = this.count,
    profile?: { buildingDamage: boolean; rules: SimulationRules },
  ) {
    if (!this.worker) {
      const worker = new Worker(
        new URL("./population.worker.ts", import.meta.url),
        { type: "module" },
      );
      this.worker = worker;
      worker.onmessage = ({ data }) => {
        if ("id" in data) {
          const request = this.requests.get(data.id);
          if (!request) return;
          this.requests.delete(data.id);
          if (data.error) request.reject(Error(data.error));
          else request.resolve(data);
          return;
        }
        this.priorReport = this.latest;
        if (data.motion !== undefined) {
          this.priorAmbient = data.motionReset ? undefined : this.ambient;
          this.ambient = data.motion ?? undefined;
        }
        this.received = performance.now();
        this.latest = data;
        this.count = data.count;
        this.times[this.cursor++ % 600] = data.ms;
        if (data.criticalEvent) this.onCriticalEvent?.();
      };
      worker.onerror = (event) => {
        for (const request of this.requests.values())
          request.reject(Error(event.message));
        this.requests.clear();
      };
    }
    const kinds = Int8Array.from(lots, (l) => l.kind);
    const previous = this.ready;
    // Serialize resets after prior requests have been queued. In particular
    // a regeneration undo captures the worker before the replacement census.
    const attempt = previous
      .then(() =>
        this.send({
          reset: { roads, kinds, seed, count, size: this.size },
          paused,
          snapshot,
          buildingDamage: profile?.buildingDamage ?? this.buildingDamage,
          rules: profile?.rules ?? this.rules,
        }),
      )
      .then(({ revision }) => {
        this.revision = revision!;
        this.count = count;
        if (profile) {
          this.buildingDamage = profile.buildingDamage;
          this.rules = profile.rules;
        }
        this.times = [];
        this.cursor = 0;
      });
    this.ready = attempt.catch(() => previous);
    this.setHeat(this.heat);
    return attempt;
  }
  async applyRoads(roads: number[]) {
    await this.ready;
    const { revision } = await this.send({ roads, revision: this.revision });
    this.revision = revision!;
  }
  async applyLots(lots: Lot[]) {
    await this.ready;
    const { revision } = await this.send({
      kinds: Int8Array.from(lots, (l) => l.kind),
      revision: this.revision,
    });
    this.revision = revision!;
  }
  async command<T>(management: object): Promise<T> {
    await this.ready;
    const result=await this.send({ management });
    if(result.size!==undefined)this.size=result.size;
    if(result.revision!==undefined)this.revision=result.revision;
    return result.value as T;
  }
  async setBuildingDamage(enabled: boolean) {
    await this.ready;
    await this.send({ buildingDamage: enabled });
    this.buildingDamage = enabled;
  }
  async snapshot(): Promise<{
    bytes: Uint8Array;
    count: number;
    tick: number;
    management?: unknown;
  }> {
    await this.ready;
    const result = await this.send({ snapshot: true });
    return {
      bytes: result.snapshot!,
      count: result.count!,
      tick: result.tick!,
      management: result.management,
    };
  }
  speed(multiplier: number, accelerated: boolean) {
    this.worker?.postMessage({ speed: multiplier, accelerated });
  }
  async advanceDay() {
    await this.ready;
    await this.send({ advanceDay: true });
  }
  async lotCounts(): Promise<Uint32Array> {
    await this.ready;
    return (await this.send({ lotCounts: true })).counts!;
  }
  pause(paused: boolean) {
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
      hz: this.latest.elapsed
        ? (1000 * (this.latest.tick - this.latest.warmup)) / this.latest.elapsed
        : 0,
      avgMs: sorted.reduce((a, b) => a + b, 0) / sorted.length,
      p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
      maxMs: sorted[sorted.length - 1],
    };
  }
}
