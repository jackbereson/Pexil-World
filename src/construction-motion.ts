// Procedural work cycles are sampled from project time, so no behavior changes
// when revisiting a site, pausing the simulation or loading a snapshot.
function random(seed: number, key: number) {
  let n = (seed ^ Math.imul(key + 1, 0x9e3779b1)) >>> 0;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 0x100000000;
}

function ramp(phase: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (phase - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

function cycle(seed: number, elapsed: number, duration: number) {
  const period = duration * (0.76 + random(seed, 0) * 0.58);
  const time = elapsed / period + random(seed, 1);
  return {
    phase: time % 1,
    variation: (key: number) => random(seed, Math.floor(time) * 13 + key + 2),
  };
}

function shuttle(seed: number, elapsed: number, duration: number) {
  const { phase, variation } = cycle(seed, elapsed, duration);
  const leave = 0.05 + variation(0) * 0.14;
  const arrived = leave + 0.15 + variation(1) * 0.08;
  const returnAt = 0.65 + variation(2) * 0.1;
  const returned = 0.88 + variation(3) * 0.08;
  const outbound = ramp(phase, leave, arrived);
  const inbound = ramp(phase, returnAt, returned);
  const work =
    ramp(phase, arrived, arrived + 0.1) - ramp(phase, returnAt - 0.1, returnAt);
  const walk = Math.sin(outbound * Math.PI) + Math.sin(inbound * Math.PI);
  return {
    travel: outbound - inbound,
    work,
    load:
      1 -
      ramp(phase, arrived + 0.05, returnAt - 0.08) +
      ramp(phase, returned, 1),
    moving: walk,
    turn:
      Math.PI *
      (ramp(phase, returnAt - 0.1, returnAt) - ramp(phase, returned, 1)),
    distance: 0.65 + variation(4) * 0.35,
  };
}

export type WorkerMotion = {
  distance: number;
  stride: number;
  turn: number;
  work: number;
};

function worker(seed: number, elapsed: number): WorkerMotion {
  const state = shuttle(seed, elapsed, 1600);
  const steps = elapsed / (13 + random(seed, 21) * 8);
  return {
    distance: state.travel * state.distance * 4.5,
    stride: Math.sin(steps) * state.moving * 0.45,
    turn: state.turn,
    work: state.work * (0.5 + 0.5 * Math.sin(steps * 0.18)),
  };
}

function crane(seed: number, elapsed: number) {
  const { phase, variation } = cycle(seed, elapsed, 3600);
  const liftStart = 0.08 + variation(0) * 0.08;
  const liftEnd = liftStart + 0.15;
  const slewEnd = 0.46 + variation(1) * 0.09;
  const dropAt = 0.65 + variation(2) * 0.08;
  const returnAt = 0.8 + variation(3) * 0.06;
  const reach = ramp(phase, liftEnd, slewEnd) - ramp(phase, returnAt, 0.98);
  const pickup =
    ramp(phase, 0.015, liftStart) - ramp(phase, liftStart, liftEnd);
  const drop = ramp(phase, slewEnd, dropAt) - ramp(phase, dropAt, returnAt);
  const direction = variation(4) < 0.5 ? -1 : 1;
  return {
    angle:
      random(seed, 20) * Math.PI * 2 +
      reach * direction * (0.75 + variation(5) * 1.3),
    trolley: 7.5 + reach * (3 + variation(6) * 6),
    hoist: 0.24 + pickup * 0.57 + drop * 0.36,
    carrying: phase >= liftStart && phase < dropAt,
  };
}

/** Independent, deterministic animation samples for one construction crew. */
export function constructionMotion(
  elapsed: number,
  projectId: number,
  site: number,
  road = false,
) {
  const seed =
    (Math.imul(projectId + 1, 0x85ebca6b) ^
      Math.imul(site + 2, 0xc2b2ae35) ^
      (road ? 0x6d2b79f5 : 0)) >>>
    0;
  const truck = shuttle(seed ^ 0x1a3f, elapsed, 2600);
  const roller = shuttle(seed ^ 0x5e91, elapsed, 1900);
  const digger = shuttle(seed ^ 0x278b, elapsed, 1250);
  return {
    crane: crane(seed ^ 0x243f, elapsed),
    truck: {
      travel: truck.travel * truck.distance,
      unload: truck.work,
      load: truck.load,
    },
    roller: roller.travel * roller.distance,
    excavator: {
      travel: digger.travel * digger.distance,
      swing:
        (digger.travel - digger.work * 0.4) * (0.45 + random(seed, 38) * 0.65),
      lift: 0.25 + digger.work * 1.4 + digger.travel * 0.5,
    },
    workers: [
      worker(seed ^ 0x57c2, elapsed),
      worker(seed ^ 0x4b27, elapsed),
    ] as const,
  };
}

export type ConstructionMotion = ReturnType<typeof constructionMotion>;
