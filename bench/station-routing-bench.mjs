import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";
const size = 12;
const run = residents({
  size,
  seed: 1842,
  count: 0,
  kinds: new Int8Array(size * size).fill(-1),
});
run.command({
  command: "initialize",
  id: "neon",
  founded: false,
  levels: Array(size * size).fill(1),
  locks: Array(size * size).fill(false),
});
run.command({
  command: "found",
  name: "Neon Bay",
  budget: 1000000,
  area: {
    id: "initial",
    name: "Neon Bay",
    polygon: rectangle(-100, -100, 200, 200),
  },
});
const v = [44, 44, 500, 500],
  deck = (level = 0) => run.command({ command: "station_deck", deck: level });
const act = (action, level = 0) =>
  run.command({
    command: "station_deck",
    deck: level,
    request: { revision: deck(level).revision, action },
  });
const order = (order) => act({ type: "operate", order });
act({ type: "launch" });
run.advance(v, false, 40);
act({ type: "add_deck" });
run.advance(v, false, 40);
act({ type: "batch_install", district: 0, kind: 1, count: 5 }, 1);
act({ type: "batch_install", district: 0, kind: 7, count: 3 }, 1);
act({ type: "batch_install", district: 0, kind: 6, count: 1 }, 1);
run.advance(v, false, 10);
order({ type: "fund", amount: 100000 });
order({ type: "charter", cargo: "support", quantity: 100 });
order({ type: "charter", cargo: "material", quantity: 30 });
run.advance(v, false, 3780);
for (const target of [12, 64]) {
  order({ type: "set_crew_target", target });
  const result = deck();
  if (result.stationCrew !== target)
    throw new Error(
      JSON.stringify({
        target,
        actual: result.stationCrew,
        capacity: result.capacity,
        operations: result.operations,
      }),
    );
  const dt = [];
  for (let i = 0; i < 40; i++) {
    const start = performance.now();
    deck(i % 2);
    dt.push(performance.now() - start);
  }
  dt.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      target,
      modules: deck().hulls.length + deck(1).hulls.length,
      p50: dt[20],
      p95: dt[38],
      max: dt[39],
    }),
  );
}
