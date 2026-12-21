import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const output = process.argv[2] ?? ".scratch/streetscape";
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 760 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  // The fixture uses the running Vite server and production mesh workers,
  // with an isolated document so main-menu navigation cannot replace the canvas.
  const fixture = "http://localhost:5194/streetscape-review.html";
  await page.route(fixture, route => route.fulfill({contentType:"text/html",body:"<!doctype html><html><head><title>Streetscape review</title></head><body></body></html>"}));
  await page.goto(fixture);
  await page.evaluate(async () => {
    const T = await import("/node_modules/three/build/three.module.js");
    const { MeshPool } = await import("/src/pool.ts");
    const { cityMaterial } = await import("/src/lighting.ts");
    const { architectures, architectureLevels } = await import("/src/architectures.ts");
    const { nativeGround } = await import("/src/surface-materials.ts");
    let requests = new Map();
    const pool = new MeshPool((job, geometry) => requests.get(job.id)?.(geometry));
    const renderer = new T.WebGLRenderer({ preserveDrawingBuffer: true, antialias: false });
    renderer.setSize(1000, 760);
    renderer.domElement.id = "streetscape-review";
    renderer.domElement.style.cssText = "position:fixed;inset:0;z-index:2147483647";
    document.body.append(renderer.domElement);
    const camera = new T.OrthographicCamera(-150,150,114,-114,1,1200);
    camera.position.set(290,240,310);
    camera.lookAt(75,29,50);
    const scene = new T.Scene();
    const material = cityMaterial().material;
    const light = new T.DirectionalLight(0xfff4df, 2.3);
    light.position.set(-75,220,110);
    scene.add(light, new T.HemisphereLight(0xc9dfff,0x9d8c80,1.7));
    const group = new T.Group();
    scene.add(group);
    window.renderStreetscape = async (body, era, tier, site) => {
      for (const child of group.children.slice()) { group.remove(child); child.geometry.dispose(); }
      const roles = ["residential", "employment", "industry", "school", "park", "power"];
      const jobs = roles.map((role, i) => {
        const design = architectures.find(a => a.era === era && a.role === role && !a.parcels) ?? architectures.find(a => a.role === role && !a.parcels);
        return { id: i, lot: {kind:design.base,design:design.id,levels:architectureLevels(design),variant:0,locked:false,finish:tier}, seed:1842+i*119, a:i%3+1,b:Math.floor(i/3)+1,step:1,omitStreets:false,surface:{body,site,seed:1842} };
      });
      const pending = jobs.map(job => new Promise(resolve => requests.set(job.id, resolve)));
      pool.plan(jobs);
      const results = await Promise.all(pending);
      requests = new Map();
      const sums = [];
      for (const [i,data] of results.entries()) {
        const geometry = new T.BufferGeometry();
        geometry.setAttribute("position",new T.BufferAttribute(data.positions,3));
        geometry.setAttribute("normal",new T.BufferAttribute(data.normals,3));
        geometry.setAttribute("color",new T.BufferAttribute(data.colors,3));
        geometry.setIndex(new T.BufferAttribute(data.indices,1));
        const mesh = new T.Mesh(geometry,material);
        mesh.position.set((i%3)*50,0,Math.floor(i/3)*50);
        group.add(mesh);
        sums.push(data.indices.length);
      }
      scene.background = new T.Color(nativeGround(body, site === "prism-coast" ? 180 : 110));
      renderer.render(scene,camera);
      return sums;
    };
  });
  for (const [body,site] of [["terra","prism-coast"],["terra","iron-ridge"],["moon","moon-base"],["mars","mars-base"],["tide_garden","tide-garden"],["stone_ring","stone-ring"]]) {
    for (const [tier,era] of ["Settlement","Town","City","Metropolis"].entries()) {
      const meshes = await page.evaluate(([body,era,tier,site]) => window.renderStreetscape(body,era,tier,site),[body,era,tier,site]);
      assert.equal(meshes.length, 6);
      assert(meshes.every(count => count > 100));
      const path = `${output}/${body}-${site}-${era.toLowerCase()}.png`;
      await page.locator("#streetscape-review").screenshot({path});
      console.log(`PASS ${body} / ${site} / ${era}: ${meshes.reduce((sum,v)=>sum+v,0)} indices`);
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
