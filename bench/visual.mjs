import { build, preview } from "vite";
import { chromium } from "playwright-core";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const views = [
  [12, 4, 0, "day"],
  [12, 6, 1, "sunset"],
  [12, 3, 2, "night"],
  [128, 4, 0, "large"],
  [128, 0, 0, "wide"],
  [128, 2, 2, "large-night"],
];
const result = [];
const roads = process.argv.includes("--roads");
const directory = roads ? "bench/lanes-visual" : "bench/traffic-visual";
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const version of roads ? ["before", "after"] : ["typescript", "rust"]) {
    const root = resolve(
      version === "before"
        ? ".baseline/before-lanes"
        : version === "typescript"
          ? "bench/reference-ts"
          : ".",
    );
    const options = {
      root,
      logLevel: "error",
      build: {
        outDir: resolve("node_modules/.visual-test"),
        emptyOutDir: true,
      },
    };
    await build({
      ...options,
      plugins: [
        {
          name: "canvas-parity",
          enforce: "pre",
          transform(code, id) {
            if (id !== root.replaceAll("\\", "/") + "/main.ts") return;
            // Compare both geometry engines under the same lighting and street
            // overlays. Keep the original smoke code and exclude moving vehicles.
            if (version === "typescript")
              code = code
                .replace('from "./src/lighting"', 'from "../../src/lighting"')
                .replace(
                  "const tiles = new TileCache(scene, material, size);",
                  `import { streets } from "../../src/streets";
                 import { transit } from "../../src/transit";
                 const streetArt = streets(scene,size);
                 const transport = transit(scene,size);
                 const tiles = new TileCache(scene, material, size);`,
                )
                .replace(
                  "renderer.render(scene, cam);",
                  `
                streetArt.rebuild(tiles.active,state.lots);
                streetArt.update(state.seconds,state.time,Math.floor(state.seconds*10)+1);
                transport.rebuild(tiles.active,state.lots);
                transport.update(state.seconds,state.x,state.y,displayWidth,displayHeight);
                renderer.render(scene,cam);`,
                )
                .replace(
                  "const animate = traffic(scene);",
                  "const animate = traffic(scene); scene.children[0].visible=false;",
                );
            // The archived engine only supports the original eleven recipes.
            else if (!roads)
              code = code
                .replaceAll("districtLot", "make")
                .replace("placeDistricts(state.lots, size, state);", "");
            return (
              code.slice(0, code.lastIndexOf("let last = performance.now()")) +
              `
 state.paused=true
 const drones=scene.getObjectByName("courier-drones")
 if(drones)drones.visible=false
 window.capture=async([zoom,time])=>{
  state.x=state.y=44;state.zoom=zoom;state.time=time;state.seconds=12.5
  light()
  const deadline=performance.now()+15000
  do{
   if(performance.now()>deadline)throw Error('Render timeout')
   await new Promise(resolve=>requestAnimationFrame(resolve))
   draw()
  }while(tiles.pending||tiles.needsFrame)
  if(!tiles.workerCount)throw Error('Mesh workers did not load')
  const gl=renderer.getContext()
  const data=new Uint8Array(canvas.width*canvas.height*4)
  gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,data)
  if(gl.isContextLost()||!data.some(b=>b))throw Error('Empty frame')
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data))).map(n=>n.toString(16).padStart(2,'0')).join('')
  return {hash,png:canvas.toDataURL()}
 }
 `
            );
          },
        },
      ],
    });
    const server = await preview({
      ...options,
      preview: { host: "127.0.0.1", port: 5199, open: false },
    });
    try {
      const p = await browser.newPage({
        viewport: { width: 1360, height: 820 },
      });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      let current;
      for (const [size, zoom, time, name] of views) {
        if (current !== size)
          await p.goto(
            server.resolvedUrls.local[0] + "?population=0&size=" + size,
          );
        await p.waitForFunction(() => typeof window.capture === "function");
        current = size;
        const { hash, png } = await p.evaluate(
          (args) => window.capture(args),
          [zoom, time],
        );
        const data = Buffer.from(png.split(",")[1], "base64");
        await writeFile(directory + "/" + version + "-" + name + ".png", data);
        if (version === "typescript" || version === "before")
          result.push({
            name,
            size,
            zoom,
            time,
            [version]: hash,
            png: createHash("sha256").update(data).digest("hex"),
          });
        else {
          const ref = result.find((s) => s.name === name);
          ref[version] = hash;
          ref.equal = ref[roads ? "before" : "typescript"] === hash;
          console.log(name, ref.equal);
        }
      }
      assert.deepEqual(errors, []);
      await p.close();
    } finally {
      await server.close();
    }
  }
  await writeFile(directory + ".json", JSON.stringify(result, null, 2));
  assert.ok(result.every((row) => row.equal));
} finally {
  await browser.close();
}
