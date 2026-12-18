export type Census = {
  count: number;
  seed: number;
  kinds: Int8Array;
  size: number;
};
export const periodMs = 100;
const day = 360;
// One junction per 2x2 block. Commutes follow a shortest Manhattan route.
// Traffic at the previous tick controls speed on each departure junction.
export function residents({ count, seed, kinds, size }: Census) {
  const side = size / 2;
  const housing: number[] = [],
    jobs: number[] = [],
    occupied: number[] = [];
  kinds.forEach((kind, i) => {
    if (kind < 0) return;
    const node = Math.floor(i / size / 2) * side + Math.floor((i % size) / 2);
    occupied.push(node);
    if (kind === 0 || kind === 5) housing.push(node);
    else if (kind !== 9) jobs.push(node);
  });
  if (!occupied.length) occupied.push(0);
  const starts = housing.length ? housing : occupied,
    ends = jobs.length ? jobs : occupied;
  const home = new Uint16Array(count),
    work = new Uint16Array(count),
    at = new Uint16Array(count);
  const phase = new Uint16Array(count),
    progress = new Uint16Array(count);
  const balance = new Int32Array(count);
  let traffic = new Uint32Array(side * side),
    next = new Uint32Array(side * side);
  const pick = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  };
  for (let i = 0; i < count; i++) {
    home[i] = starts[pick(starts.length)];
    work[i] = ends[pick(ends.length)];
    phase[i] = pick(day);
    at[i] = phase[i] < day / 2 ? home[i] : work[i];
  }
  let tick = 0;
  const bytes = [
    home,
    work,
    at,
    phase,
    progress,
    balance,
    traffic,
    next,
  ].reduce((sum, a) => sum + a.byteLength, 0);
  return () => {
    let working = 0,
      moving = 0,
      peak = 0,
      net = 0;
    next.fill(0);
    for (let i = 0; i < count; i++) {
      const onShift = (tick + phase[i]) % day < day / 2;
      const target = onShift ? work[i] : home[i];
      const node = at[i];
      if (node !== target) {
        moving++;
        const load = ++next[node];
        if (load > peak) peak = load;
        progress[i] += Math.max(32, Math.floor(2560 / (10 + traffic[node])));
        if (progress[i] >= 256) {
          progress[i] -= 256;
          const dx = (target % side) - (node % side);
          const dy = Math.floor(target / side) - Math.floor(node / side);
          at[i] +=
            dx && (!dy || i % 2 === 0) ? Math.sign(dx) : side * Math.sign(dy);
        }
        balance[i]--;
      } else if (onShift) {
        working++;
        balance[i] += 4;
      } else balance[i]--;
      net += balance[i];
    }
    const old = traffic;
    traffic = next;
    next = old;
    return {
      tick: ++tick,
      count,
      work: working,
      moving,
      home: count - working - moving,
      peak,
      net,
      bytes,
    };
  };
}
export type Report = ReturnType<ReturnType<typeof residents>> & {
  ms: number;
  elapsed: number;
  late: number;
};
