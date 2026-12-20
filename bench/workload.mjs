import { build, preview } from "vite";
import { chromium } from "playwright-core";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const edited = process.argv.includes("--lanes");
const before = process.argv.includes("--before");
const reference = process.argv.includes("--typescript");
const previous = process.argv.includes("--pre-traffic");
const root = resolve(
  previous
    ? "bench/reference-rust"
    : reference
      ? "bench/reference-ts"
      : before
        ? ".baseline/pre-workers"
        : ".",
);
const options = {
  root,
  logLevel: "error",
  build: { outDir: resolve("node_modules/.workload"), emptyOutDir: true },
};
// Only the benchmark build gets direct camera controls. A single RAF driver
// replaces the app loop; worker clocks keep running independently.
await build({
  ...options,
  plugins: [
    {
      name: "workload",
      enforce: "pre",
      transform(code, id) {
        if (id !== root.replaceAll("\\", "/") + "/main.ts") return;
        if (edited) {
          code = code.replace(
            /^  generate\(state.seed\);/m,
            `
          state.roads=Array(8064).fill(0)
          state.roads[4001]=1;state.roads[4003]=3;state.roads[4128]=2;
          generate(state.seed);
          roadTool.heat();
          `,
          );
        }
        const entry = code.lastIndexOf("let last = performance.now()");
        if (entry < 0) throw Error("Missing animation loop");
        return (
          code.slice(0, entry) +
          `
 const gl=renderer.getContext()
 const gpu=gl.getExtension('WEBGL_debug_renderer_info')
 const syncGpu=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
 const tick=()=>new Promise(ok=>requestAnimationFrame(()=>ok(performance.now())))
 window.measure=async(mode)=>{
 const zoom=mode==='zoom'||mode==='in'
 const frames=[],cpu=[]
 const stats=${before ? "null" : "population"}
 const startTicks=stats?.latest?.tick??0
 const start=await tick()
 let prev=start,first=0,settled=0,backlog=0
 for(let i=0;i<(zoom?180:mode==='day'?1800:120);i++){
  if(zoom) state.zoom=mode==='in'?4:0
  if(mode==='day')state.x=924+Math.cos(i*.006)*850
  if(mode==='pan') state.x=44+110*Math.sin(i*.1)
  if(mode==='fast') state.x=44+i*17.4
  if(mode==='wide') state.x=2114-i*10
  state.seconds+=1/60
  const t=performance.now()
  draw()
  cpu.push(performance.now()-t)
  const pending=${before ? "0" : "tiles.pending"}
  backlog=Math.max(backlog,pending)
  if(!pending&&!settled){
   if(zoom)syncGpu()
   settled=performance.now()-start
  }
  const now=await tick()
  frames.push(now-prev)
  if(i===0)first=now-prev
  prev=now
  if(zoom&&settled&&i>=29)break
 }
 if(zoom&&!settled)throw Error('Zoom timed out')
 const pct=(a,p)=>a.slice().sort((a,b)=>a-b)[Math.ceil(a.length*p)-1]
 const r=x=>Math.round(x*10)/10
 if(gl.isContextLost())throw Error('WebGL context lost')
 return {mode,frames:frames.length,fps:r(frames.length*1000/(prev-start)),p95:r(pct(frames,.95)),max:r(Math.max(...frames)),over50:frames.filter(f=>f>50).length,firstMs:r(first),firstCpuMs:r(cpu[0]),cpuP95:r(pct(cpu,.95)),settledMs:zoom?r(settled):undefined,resident:tiles.active.size,geometryMiB:r(tiles.bytes()/1048576),backlog,ticks:(stats?.latest?.tick??0)-startTicks}
 }
 window.ready=async()=>{
 const deadline=performance.now()+15000
 for(let i=0;i<30||${before ? "false" : "tiles.pending||population.count&&!population.latest"};i++){
 if(performance.now()>deadline)throw Error('Startup timed out')
 draw();await tick()
 }
 syncGpu()
 return {renderer:gpu?gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL):null,workers:${before ? "0" : "tiles.workerCount"}}
 }
 window.heatCheck=()=>population.latest?.loads?.length===16128 && population.latest.lanes===17226
 window.summary=()=>${before ? "null" : "population.summary()"}
 `
        );
      },
    },
  ],
});
const server = await preview({
  ...options,
  preview: { host: "127.0.0.1", port: 5198, open: false },
});
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const results = { chrome: browser.version(), runs: [] };
  for (const count of before ? [0] : [0, 100000]) {
    const page = await browser.newPage({
      viewport: { width: 1360, height: 820 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.goto(
      server.resolvedUrls.local[0] + "?size=128&population=" + count,
    );
    await page.waitForFunction(() => typeof window.ready === "function");
    const info = await page.evaluate(() => window.ready());
    const samples = [];
    if (!before && !info.workers) throw Error("Geometry workers unavailable");
    for (const mode of [
      "still",
      "pan",
      "fast",
      "zoom",
      "wide",
      "in",
      "zoom",
      "in",
      "zoom",
      ...(count ? ["day"] : []),
    ]) {
      const sample = await page.evaluate((m) => window.measure(m), mode);
      console.log(
        count,
        mode,
        sample.fps,
        sample.p95,
        sample.max,
        sample.firstMs,
        sample.settledMs,
      );
      samples.push(sample);
    }
    if (edited && count) {
      const check = await page.evaluate(() => window.heatCheck());
      if (!check) throw Error("Lane workload missing");
    }
    const summary = await page.evaluate(() => window.summary());
    if (
      count &&
      (!summary ||
        summary.count !== count ||
        summary.tick < 360 ||
        summary.home + summary.work + summary.moving !== count)
    )
      throw Error("Invalid population result");
    if (errors.length) throw Error(errors.join("\n"));
    results.runs.push({ count, ...info, samples, summary });
    await page.close();
  }
  await writeFile(
    "bench/" +
      (previous
        ? "pre-traffic"
        : before
          ? "sync"
          : reference
            ? "typescript-100k"
            : edited
              ? "lanes-heat-100k"
              : "lanes-100k") +
      ".json",
    JSON.stringify(results, null, 2),
  );
} finally {
  await browser.close();
  await server.close();
}
