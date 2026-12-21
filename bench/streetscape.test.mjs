import { test } from "node:test";
import assert from "node:assert/strict";
import { plot } from "../city.ts";
import { architectures, architectureLevels } from "../src/architectures.ts";
import { residents } from "../src/residents.ts";
import { rectangle } from "../src/planning.ts";

test("all architecture meshes support native ground and valid finish geometry", () => {
  for (const design of architectures) {
    const lot = {kind:design.base, design:design.id, levels:architectureLevels(design),variant:0,locked:false,finish:3};
    for (const step of [1,2]) {
      const mesh = plot(lot,1842,0,0,step,true,{body:"moon",site:"moon-base",seed:1842});
      assert(mesh.positions.length > 0, design.name);
      assert.equal(mesh.positions.length, mesh.colors.length, design.name);
      for (const i of mesh.indices) assert(i < mesh.positions.length / 3,design.name);
      assert(mesh.colors.every(Number.isFinite),design.name);
    }
  }
  const lot = {kind:0,levels:1,variant:0,locked:false,finish:0};
  const surface = {site:"neon-bay",seed:1842};
  const terra = plot(lot,1842,0,0,1,true,{...surface,body:"terra"});
  const moon = plot(lot,1842,0,0,1,true,{...surface,body:"moon"});
  const mars = plot(lot,1842,0,0,1,true,{...surface,body:"mars"});
  assert.notDeepEqual(terra.colors,moon.colors);
  assert.notDeepEqual(moon.colors,mars.colors);
  assert.deepEqual(terra.colors,plot(lot,1842,0,0,1,true,{...surface,body:"terra"}).colors);
  assert.notDeepEqual(terra.colors,plot({...lot,finish:3},1842,0,0,1,true,{...surface,body:"terra"}).colors);
});

test("earned Town unlocks funded street finishes without altering existing roads before commissioning", () => {
  const census = {size:12,count:0,seed:1842,kinds:new Int8Array(144).fill(-1)};
  const run = residents(census);
  const area = {id:"town",name:"Town",polygon:rectangle(-100,-100,250,250)};
  run.command({command:"initialize",id:"streetscape",founded:false,levels:Array(144).fill(1),locks:Array(144).fill(false)});
  run.command({command:"found",name:"Neon Bay",budget:500000,area});
  const directive = {area,family:"residential",target:48,levels:2,starter_jobs:32,priority:3,budget:200000,private_growth:false,reserve_service:false,zone:[],roads:[],road_mode:0};
  const founding = run.command({command:"assess",directive});
  assert.deepEqual(founding.blockers,[]);
  run.command({command:"approve",proposal:founding});
  const upgrade = {...directive, family:"streetscape", target:3, levels:2,starter_jobs:0};
  assert.throws(()=>run.command({command:"assess",directive:upgrade}));
  let summary;
  for (let day=0;day<12;day++) summary=run.advance([44,44,700,700],true,3600);
  let city=run.command({command:"ui_state"});
  assert.equal(city.strategy.stage,"town");
  const quoted=run.command({command:"assess",directive:upgrade});
  assert.deepEqual(quoted.blockers,[]);
  assert(quoted.projects.length>0);
  const prior=city.streetscape;
  const modes=city.road_modes;
  run.command({command:"approve",proposal:quoted});
  assert.deepEqual(run.command({command:"ui_state"}).streetscape,prior);
  const saved=run.snapshot();
  const restored=residents({...census,count:summary.count},saved);
  assert.deepEqual(restored.command({command:"ui_state"}).streetscape,prior);
  for (let day=0;day<8;day++) {
    summary=run.advance([44,44,700,700],true,3600);
    restored.advance([44,44,700,700],true,3600);
    city=run.command({command:"ui_state"});
    if (quoted.projects.every(p=>city.plans.flatMap(p=>p.projects).find(q=>q.id===p.id)?.status==="complete")) break;
  }
  for (const project of quoted.projects) {
    assert.equal(city.plans.flatMap(p=>p.projects).find(p=>p.id===project.id).status,"complete");
    for (const road of project.roads) assert.equal(city.streetscape.roads[road],1);
    if (project.site!==null) assert.equal(city.streetscape.parcels[project.site],1);
  }
  assert.deepEqual(city.road_modes,modes);
  assert.deepEqual(restored.command({command:"ui_state"}).streetscape,city.streetscape);
});
