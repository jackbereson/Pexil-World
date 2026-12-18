import { build, preview } from "vite";
import { chromium } from "playwright-core";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const before = process.argv.includes("--baseline");
const root = resolve(before ? ".baseline" : ".");
const outDir = resolve("node_modules/.bench-build");
const options = {
  root,
  logLevel: "error",
  build: { outDir, emptyOutDir: true },
};
await build({
  ...options,
  plugins: [
    {
      name: "measure",
      enforce: "pre",
      transform(code, id) {
        if (id !== root.replaceAll("\\", "/") + "/main.ts") return;
        if (before)
          code = code.replace(
            "const size = 12;",
            'const size = Number(new URLSearchParams(location.search).get("size"));',
          );
        return (
          code
            .replaceAll("\r", "")
            .replace(
              'generate(state.seed);\non("play"',
              'const started=performance.now();generate(state.seed);\non("play"',
            ) +
          `
 state.paused=true;
 const gl=renderer.getContext()
 let initial
 async function complete(){
  const limit=performance.now()+15000
  while(${before ? "false" : "tiles.pending"}){
   if(performance.now()>limit)throw Error("Mesh timeout")
   await new Promise(resolve=>requestAnimationFrame(resolve))
  }
  gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
 }
 const gpu=gl.getExtension('WEBGL_debug_renderer_info')
 window.sample=async(mode)=>{
  if(initial===undefined){await complete();initial=performance.now()-started}
  const tick=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now())))
  const frames=[]
  const start=performance.now()
  if(mode==='far'){
    state.zoom=0
    draw()
    await complete()
  }
  const switchMs=Math.round(performance.now()-start)
  let prev=await tick()
  for(let i=0;i<70;i++){
   if(mode==='pan')state.x=44+Math.sin(i*.1)*110
   if(mode==='fast')state.x=44+i*30; if(mode==='far')state.x=2114-i*10; state.seconds=i/60
   draw()
   const now=await tick()
   if(i>=10)frames.push(now-prev)
   prev=now
  }
  if(gl.isContextLost())throw Error('context lost')
  const loaded=${before ? "meshes" : "Array.from(tiles.active.values())"}
  let bytes=0
  for(const m of loaded)for(const attr of [...Object.values(m.geometry.attributes),m.geometry.index])bytes+=attr.array.byteLength
  const round=n=>Math.round(n*10)/10
  return {mode,switchMs,lots:state.lots.length,resident:loaded.length,geometryMiB:round(bytes/1048576),initialMs:round(initial),fps:round(60000/frames.reduce((a,b)=>a+b)),p95Ms:round(frames.sort((a,b)=>a-b)[56]),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,gpu:gpu?gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL):null}
 }
 `
        );
      },
    },
  ],
});
const server = await preview({
  ...options,
  preview: { host: "127.0.0.1", port: 5197, open: false },
});
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const result = { chrome: browser.version(), measurements: [] };
try {
  for (const size of before ? [12, 24, 32] : [12, 24, 32, 64, 128]) {
    const p = await browser.newPage({ viewport: { width: 1360, height: 820 } });
    p.on("pageerror", console.error);
    await p.goto(server.resolvedUrls.local[0] + "?population=0&size=" + size);
    await p.waitForFunction(() => typeof window.sample === "function");
    for (const mode of size === 128
      ? ["still", "pan", "fast", "far"]
      : ["still", "pan"]) {
      const row = await p.evaluate((m) => window.sample(m), mode);
      console.log(
        size,
        mode,
        row.fps,
        row.p95Ms,
        row.switchMs,
        row.geometryMiB,
      );
      result.measurements.push(row);
    }
    await p.close();
    await writeFile(
      "bench/" + (before ? "before" : "streamed") + ".json",
      JSON.stringify(result, null, 2),
    );
  }
} finally {
  await browser.close();
  await server.close();
}
