import type { residents, Census, MotionReport, View } from "./residents";
import type { BackgroundAdvisor } from "./background-advisor";

let view: View = [44, 44, 240, 145];
const module = import("./residents");
const advisorModule = import("./background-advisor");
let periodMs = 100;
let heat = false;
let warmup = 0;
let timer: number | undefined;
let run: ReturnType<typeof residents> | undefined;
let coreResidents: typeof residents;
let census: Census | undefined;
let motionRun: ReturnType<typeof residents> | undefined;
let motionLayout: bigint | undefined;
let paused = true;
let speed = 1;
let accelerated = false;
const cityClockMultiplier = 30;
let tickMs = 1;
let fastForward = false;
let criticalPause = false;
let criticalRevision = 0;
let revision = 0;
let backgroundAdvisor:BackgroundAdvisor|undefined,backgroundDay=-1;
let last = 0,
  due = 0,
  elapsed = 0,
  late = 0;

function publish(advance: boolean, ticks = 1) {
  if (!run) return;
  const simulation = run;
  let criticalEvent = false;
  const checkCritical = () => {
    const revision = simulation.eventAlertRevision();
    criticalEvent = criticalPause && revision !== criticalRevision;
    criticalRevision = revision;
    return criticalEvent;
  };
  const start = performance.now();
  const report = advance
    ? ticks === 1
      ? run(view, heat)
      : run.advance(view, heat, ticks, criticalPause ? checkCritical : undefined)
    : run.inspect(view, heat);
  if (advance && (ticks === 1 || !criticalPause)) checkCritical();
  if(advance && Math.floor(report.tick/3600)>backgroundDay){
    backgroundDay=Math.floor(report.tick/3600);
    if(backgroundDay>0)backgroundAdvisor?.advance(command=>simulation.command(command),backgroundDay);
  }
  if (criticalEvent) paused = true;
  const end = performance.now();
  let motion: MotionReport | null | undefined;
  let motionReset = false;
  if (accelerated && !fastForward && census) {
    // Keep consecutive visual frames on the same streets. Refresh the copy
    // when the city's network, population or transit layout changes.
    const layout = run.motionLayout();
    if (!motionRun || layout !== motionLayout) {
      motionRun = coreResidents(
        { ...census, count: report.count },
        run.motionSnapshot(),
      );
      motionLayout = layout;
      motionReset = true;
    }
    motion =
      advance && !motionReset
        ? motionRun.advanceMotion(view, speed)
        : motionRun.inspect(view, false);
  } else if (!accelerated) {
    motionRun = undefined;
    motionLayout = undefined;
    motion = null;
  }
  if (advance) {
    if (start - due > periodMs) late++;
    tickMs = tickMs * 0.7 + ((end - start) / ticks) * 0.3;
    elapsed += start - last;
    last = start;
  }
  self.postMessage(
    { ...report, motion, motionReset, criticalEvent, ms: end - start, elapsed, late, warmup },
    {
      transfer: [
        ...(report.loads ? [report.loads.buffer] : []),
        report.cars.buffer,
        report.grades.buffer,
        report.crossings.buffer,
        report.trains.buffer,
        report.people.buffer,
        report.heights.buffer,
        ...(motion
          ? [
              motion.cars.buffer,
              motion.grades.buffer,
              motion.crossings.buffer,
              motion.trains.buffer,
              motion.people.buffer,
              motion.heights.buffer,
            ]
          : []),
      ],
    },
  );
  return criticalEvent;
}
function step() {
  if (!run || paused) return;
  const ticks = speed * (accelerated ? cityClockMultiplier : 1);
  if (publish(true, Math.min(ticks, Math.max(1, Math.floor(45 / tickMs))))) return;
  due += periodMs;
  const end = performance.now();
  if (due < end - periodMs) due = end + periodMs;
  timer = self.setTimeout(step, Math.max(0, due - end));
}

type Command =
  | { id: number; reset: Census; paused: boolean; snapshot?: Uint8Array; buildingDamage: boolean; rules: import("./profile-rules").SimulationRules }
  | { id: number; roads: number[]; revision: number }
  | { id: number; kinds: Int8Array; revision: number }
  | { id: number; snapshot: true }
  | { id: number; lotCounts: true }
  | { id: number; management: object }
  | { id: number; buildingDamage: boolean }
  | { id: number; advanceDay: true }
  | { speed: number; accelerated: boolean }
  | { paused: boolean }
  | { view: View }
  | { heat: boolean };

self.onmessage = async ({ data }: MessageEvent<Command>) => {
  if ("heat" in data) {
    heat = data.heat;
    return;
  }
  if ("speed" in data) {
    speed = [1, 2, 4].includes(data.speed) ? data.speed : 1;
    const clockChanged = accelerated !== data.accelerated;
    accelerated = data.accelerated;
    if (clockChanged && paused && run) publish(false);
    return;
  }
  if ("view" in data) {
    view = data.view;
    return;
  }
  const core = await module;
  coreResidents = core.residents;
  periodMs = core.periodMs;
  try {
    if ("reset" in data) {
      // Build and validate before replacing the current simulation.
      const next = core.residents(data.reset, data.snapshot);
      next.setProfileRules(data.rules);
      next.setBuildingDamage(data.buildingDamage);
      clearTimeout(timer);
      run = next;
      criticalPause = data.rules.criticalPause;
      criticalRevision = next.eventAlertRevision();
      census = data.reset;
      motionRun = undefined;
      motionLayout = undefined;
      revision = 0;
      const {BackgroundAdvisor}=await advisorModule;
      backgroundAdvisor=new BackgroundAdvisor();backgroundDay=-1;
      tickMs = 1;
      warmup =
        !data.snapshot &&
        data.reset.size === 12 &&
        data.reset.count > 0 &&
        data.reset.count <= 3000
          ? 400
          : 0;
      for (let i = 0; i < warmup; i++) run(view);
      elapsed = late = 0;
      paused = data.paused;
      publish(false);
      self.postMessage({ id: data.id, revision });
    } else if ("buildingDamage" in data) {
      if (!run) throw Error("Simulation not initialized");
      run.setBuildingDamage(data.buildingDamage);
      self.postMessage({ id: data.id });
      return;
    } else if ("roads" in data || "kinds" in data) {
      if (!run || data.revision !== revision)
        throw Error("Road network changed; retry the command");
      if ("roads" in data) run.applyRoads(data.roads);
      else run.applyLots(data.kinds);
      self.postMessage({ id: data.id, revision: ++revision });
      publish(false);
      return;
    } else if ("advanceDay" in data) {
      if (!run || fastForward) throw Error("Simulation is already advancing");
      clearTimeout(timer);
      paused = true;
      fastForward = true;
      let remaining = 3600;
      function batch() {
        const ticks = Math.min(60, remaining);
        if (!run) return;
        const interrupted = publish(true, ticks);
        remaining = interrupted ? 0 : remaining - ticks;
        if (remaining) self.setTimeout(batch, 0);
        else {
          fastForward = false;
          if (!interrupted) publish(false);
          self.postMessage({ id: (data as { id: number }).id });
        }
      }
      batch();
      return;
    } else if ("management" in data) {
      if (!run) throw Error("Simulation not initialized");
      const value = run.command({ ...data.management, view_only: true });
      criticalRevision = run.eventAlertRevision();
      const command = data.management as {
        command?: string;
        candidate?: unknown;
      };
      if (
        command.command === "campaign_switch" ||
        command.command === "approve_territory" ||
        command.command === "commission_territory" ||
        command.command === "campaign_found_at" ||
        (command.command === "sandbox_layout" && command.candidate)
      ) {
        if (census && census.size !== run.size()) {
          census = { ...census, size: run.size(), kinds: new Int8Array(run.size() * run.size()).fill(-1) };
          revision++;
        }
        motionRun = undefined;
        motionLayout = undefined;
        publish(false);
      }
      self.postMessage({ id: data.id, value, size:run.size(), revision });
      return;
    } else if ("snapshot" in data) {
      if (!run) throw Error("Simulation not initialized");
      const snapshot = run.snapshot();
      let management;
      try {
        management = run.command({ command: "ui_state" });
      } catch {
        /* Sandbox layout. */
      }
      const report = run.inspect(view, false);
      self.postMessage(
        {
          id: data.id,
          snapshot,
          count: report.count,
          tick: report.tick,
          management,
        },
        { transfer: [snapshot.buffer] },
      );
      return;
    } else if ("lotCounts" in data) {
      if (!run) throw Error("Simulation not initialized");
      const counts = run.lotCounts();
      self.postMessage({ id: data.id, counts }, { transfer: [counts.buffer] });
      return;
    } else {
      paused = data.paused;
      clearTimeout(timer);
      if (fastForward) {
        paused = true;
        return;
      }
    }
    if (!paused) {
      last = performance.now();
      due = last + periodMs;
      timer = self.setTimeout(step, periodMs);
    }
  } catch (error) {
    if ("id" in data) self.postMessage({ id: data.id, error: String(error) });
  }
};
