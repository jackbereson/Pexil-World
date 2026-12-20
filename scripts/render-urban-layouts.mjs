// Render authentic road skeletons from the Rust/Wasm layout candidates.
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { createEngine } from "../src/engine.ts";
import { fixture, settingsFor, styles } from "../bench/urban-fixtures.mjs";
const output = new URL("../public/urban-layouts/", import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  const engine = createEngine(),
    size = 32;
  const address = engine.street_layout(size);
  const grid = new Int32Array(
    engine.memory.buffer,
    address,
    size * (size / 2 - 1) * 5,
  ).slice();
  for (const style of styles) {
    const { run, directive, area } = fixture(style);
    const candidate = run
      .command({
        command: "generate_layout",
        directive,
        settings: settingsFor(style, 1842, 3),
      })
      .find((c) => c.proposal.blockers.length === 0);
    if (!candidate) throw Error(`No eligible thumbnail for ${style}`);
    const roads =
      candidate.geometry?.streets.map((s) => ({
        a: s.points[0],
        b: s.points[2],
        kind: s.class,
      })) ??
      candidate.roads.map((id) => ({
        a: Array.from(grid.subarray(id * 5, id * 5 + 2)),
        b: Array.from(grid.subarray(id * 5 + 2, id * 5 + 4)),
        kind: "local",
      }));
    const surveyed = run.command({ command: "state" }).terrain;
    const png = await page.evaluate(
      ({ roads, surveyed, area, size }) => {
        const canvas = document.createElement("canvas");
        canvas.width = 192;
        canvas.height = 134;
        const ctx = canvas.getContext("2d");
        const xs = area.polygon.map((p) => p[0]),
          zs = area.polygon.map((p) => p[1]);
        const x0 = Math.min(...xs),
          x1 = Math.max(...xs),
          z0 = Math.min(...zs),
          z1 = Math.max(...zs);
        const scale = Math.min(178 / (x1 - x0), 120 / (z1 - z0));
        const project = (x, z) => [
          96 + (x - (x0 + x1) / 2) * scale,
          67 + (z - (z0 + z1) / 2) * scale,
        ];
        ctx.fillStyle = "#1d2630";
        ctx.fillRect(0, 0, 192, 134);
        if (surveyed) {
          const low = (1 - size / 2) * 50;
          for (let id = 0; id < surveyed.cells.length; id++) {
            const c = surveyed.cells[id];
            if (!c.water && !c.protected) continue;
            const [x, y] = project(
              low + (id % size) * 50,
              low + Math.floor(id / size) * 50,
            );
            ctx.fillStyle = c.water ? "#315770" : "#505d4a";
            ctx.fillRect(x, y, 50 * scale + 0.2, 50 * scale + 0.2);
          }
        }
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (const road of roads) {
          ctx.strokeStyle =
            road.kind === "bridge"
              ? "#f4c98a"
              : road.kind === "arterial"
                ? "#79eee0"
                : "#6bbaac";
          ctx.lineWidth =
            road.kind === "arterial" ? 2.7 : road.kind === "bridge" ? 2.3 : 1.6;
          ctx.beginPath();
          ctx.moveTo(...project(...road.a));
          ctx.lineTo(...project(...road.b));
          ctx.stroke();
        }
        ctx.strokeStyle = "#49616d";
        ctx.lineWidth = 1;
        ctx.strokeRect(0.5, 0.5, 191, 133);
        return canvas.toDataURL("image/png").split(",")[1];
      },
      { roads, surveyed, area, size },
    );
    await writeFile(
      new URL(`${style}.png`, output),
      Buffer.from(png, "base64"),
    );
  }
  console.log(`Rendered ${styles.length} authentic layout thumbnails`);
} finally {
  await browser.close();
}
