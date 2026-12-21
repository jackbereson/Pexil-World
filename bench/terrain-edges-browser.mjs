import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { Vector3 } from "three";
import { residents } from "../src/residents.ts";
import {
  surfacePoint,
  localPoint,
  padRadius,
  siteWidth,
} from "../src/universal-map/geography.ts";

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  await page.routeWebSocket("**/*", () => {});
  await page.goto("http://localhost:5194/?mode=planning&size=12");
  const results = await page.evaluate(async () => {
    const worker = new Worker("/src/nature.worker.ts?worker_file&type=module", {
      type: "module",
    });
    const run = (size, regional, site) =>
      new Promise((resolve, reject) => {
        const edges = new Map();
        const half = size * 25;
        worker.onerror = (e) => reject(Error(e.message));
        worker.onmessage = ({ data }) => {
          if (!data) {
            resolve(edges);
            return;
          }
          const { vertices: v, colors: c, indices } = data;
          for (const id of indices) {
            const k = id * 3,
              x = v[k] - 50,
              z = v[k + 2] - 50;
            if (Math.max(Math.abs(x), Math.abs(z)) !== half) continue;
            const key = [x, z].join("/");
            const value = [v[k + 1], c[k], c[k + 1], c[k + 2]].join("/");
            if (edges.has(key) && edges.get(key) !== value)
              reject(Error("cracked tile " + key));
            edges.set(key, value);
          }
          worker.postMessage(null);
        };
        worker.postMessage({
          seed: 1842,
          size,
          site,
          regional,
          revisions: {},
          clearance: { plots: [0, size * size - 1], grid: [], paths: [] },
        });
      });
    const results = [];
    for (const size of [12, 24, 32, 64, 128]) {
      const site = size === 12 ? "neon-bay" : "prism-coast";
      const city = await run(size, false, site),
        region = await run(size, true, site);
      const mismatches = [...city].filter(
        ([k, v]) => region.get(k) !== v,
      ).length;
      results.push({ size, city: city.size, region: region.size, mismatches });
    }
    worker.terminate();
    return results;
  });
  // Exercise the real river survey, city overlay and streamed globe vertices.
  for (const size of [12, 24, 32, 64, 128]) {
    const seed = 1842;
    const run = residents({
      size,
      count: 0,
      seed,
      kinds: new Int8Array(size * size).fill(-1),
    });
    run.command({
      command: "initialize",
      id: "edge-city",
      founded: false,
      locks: Array(size * size).fill(false),
      levels: Array(size * size).fill(1),
    });
    const { terrain } = run.command({ command: "survey_terrain", seed });
    const stats = await page.evaluate(
      async ({ terrain, size, padRadius, siteWidth }) => {
        const { TerrainOverlay } = await import("/src/terrain.ts");
        const city = new TerrainOverlay({ add() {} }, size);
        city.set(terrain);
        const heights = city.heights;
        const grid = heights.length - 1;
        const worker = new Worker(
          "/src/universal-map/terrain.worker.ts?worker_file&type=module",
          { type: "module" },
        );
        const scale = siteWidth / (size * 50);
        const report = {
          surveyed: true,
          side: size,
          roads: [],
          clearances: [],
          waterway: terrain.waterway,
          cells: terrain.cells.map(
            (c) =>
              c.elevation |
              (Number(c.water) << 8) |
              (Number(c.protected) << 9) |
              (Number(c.floodplain) << 28),
          ),
        };
        const points = new Set();
        for (const i of [0, grid / 4, grid / 2, (3 * grid) / 4, grid])
          for (const j of [0, grid]) {
            points.add(i + "," + j);
            points.add(j + "," + i);
          }
        for (const row of [0, grid]) {
          const bank =
            terrain.waterway[row === 0 ? 0 : terrain.waterway.length - 1][0];
          for (let i = 0; i <= grid; i++)
            if (Math.abs((i / grid - 0.5) * size * 50 + 50 - bank) < 55)
              points.add(i + "," + row);
        }
        let maxHeight = 0,
          maxPosition = 0,
          maxRiver = 0;
        for (const key of points) {
          const [i, j] = key.split(",").map(Number);
          const x = (i / grid - 0.5) * siteWidth,
            z = (j / grid - 0.5) * siteWidth;
          // Orient the site so face 4's central vertex samples this exact edge.
          const t = z / padRadius,
            h = 1 / Math.hypot(t, 1),
            a = (-x * h) / padRadius;
          const nz = h / Math.hypot(a, 1);
          const normal = [a * nz, t * h, nz];
          worker.postMessage({ sites: [{ normal, size, report }] });
          const v = await new Promise((resolve, reject) => {
            worker.onerror = (e) => reject(Error(e.message));
            worker.onmessage = (e) => resolve(e.data.packed);
            worker.postMessage({
              id: 1,
              address: { face: 4, depth: 8, x: 128, y: 128 },
              data: { cells: Array(729).fill(100) },
            });
          });
          const height = (v[2] - padRadius / nz) / scale;
          maxHeight = Math.max(maxHeight, Math.abs(height - heights[j][i]));
          maxPosition = Math.max(
            maxPosition,
            Math.abs(v[9] - 50 - x / scale),
            Math.abs(v[10] - 50 - z / scale),
          );
          if (j === 0 || j === grid) {
            const bank =
              terrain.waterway[j === 0 ? 0 : terrain.waterway.length - 1][0];
            maxRiver = Math.max(
              maxRiver,
              Math.abs(v[14] - (50 + x / scale - bank)),
            );
          }
        }
        worker.terminate();
        return { size, points: points.size, maxHeight, maxPosition, maxRiver };
      },
      { terrain, size, padRadius, siteWidth },
    );
    console.log(stats);
    assert(
      stats.maxHeight < 0.01 &&
        stats.maxPosition < 0.001 &&
        stats.maxRiver < 0.001,
    );
  }
  console.table(results);
  for (const { size, city, region, mismatches } of results) {
    assert.equal(city, 16 * size);
    assert.equal(region, city);
    assert.equal(mismatches, 0);
    const normal = new Vector3(0.43, 0.28, -0.84).normalize();
    const half = size * 25;
    for (let i = -half; i <= half; i += 12.5)
      for (const side of [-half, half])
        for (const [a, b] of [
          [i, side],
          [side, i],
        ]) {
          const point = surfacePoint(normal, size, 50 + a, 50 + b);
          const hit = localPoint(point.normalize(), normal, size);
          assert(Math.hypot(hit.x - 50 - a, hit.y - 50 - b) < 1e-8);
        }
  }
} finally {
  await browser.close();
}
