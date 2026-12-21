import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const output=process.argv[2]??".scratch/streetscape";
const browser=await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader"]});
try {
  for(const [body,title,city] of [["terra","TERRA","NEON BAY"],["moon","MOON","LUNA"],["mars","MARS","MARS"],["tide_garden","TIDE GARDEN","TIDE GARDEN"],["stone_ring","STONE RING","STONE RING"]]) {
    if(process.argv[3] && process.argv[3]!==body) continue;
    const fixture=await fs.readFile(`${output}/${body}.json`);
    const data=JSON.parse(fixture);
    const page=await browser.newPage({viewport:{width:1440,height:960}});
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.goto("http://localhost:5194/?mode=planning&size=32");
    await page.waitForSelector("#foundSettlement");
    await page.waitForFunction(()=>document.querySelector("canvas[data-pending]")?.dataset.nature==="ready",null,{timeout:30000});
    await page.waitForTimeout(500);
    await page.setInputFiles("#file",{name:`${body}.json`,mimeType:"application/json",buffer:fixture});
    await page.waitForFunction(()=>!document.querySelector("#file").value);
    try {
      await page.waitForFunction(([title,city])=>document.querySelector("#worldTitle").textContent===title && document.querySelector("#cityTitle").textContent===city,[title,city],{timeout:30000});
    } catch(error) {
      console.error(await page.evaluate(()=>({world:document.querySelector("#worldTitle").textContent,city:document.querySelector("#cityTitle").textContent,notice:document.querySelector("#notice")?.textContent})));
      await page.screenshot({path:`${output}/game-${body}-failure.png`});
      throw error;
    }
    await page.waitForSelector('canvas[data-pending="0"]');
    await page.waitForFunction(()=>document.querySelector("canvas[data-pending]")?.dataset.nature==="ready",null,{timeout:30000});
    const founded=data.lots.filter(lot=>lot.kind>=0).length;
    assert(founded>0);
    await page.screenshot({path:`${output}/game-${body}.png`});
    assert.deepEqual(errors,[]);
    console.log(`PASS actual ${title} settlement loaded: ${founded} commissioned parcels`);
    await page.close();
  }
} finally {await browser.close();}
