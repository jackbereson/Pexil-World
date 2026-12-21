import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import {
  celestial,
  objectById,
  bodies,
  bodyInfo,
  isGenerated,
  materialFor,
  extraWorlds,
  orbitSpacing,
  outerBelt,
  bodyView,
  minimumZoom,
  validUniversalView,
} from "../src/universal-map/catalog.ts";

test("planet picker matches the Wasm atlas and tile boundaries", () => {
  const run = residents({
    size: 12,
    seed: 1842,
    count: 0,
    kinds: new Int8Array(144).fill(-1),
  });
  run.command({
    command: "initialize",
    id: "atlas",
    founded: true,
    levels: Array(144).fill(1),
    locks: Array(144).fill(false),
  });
  const found = new Set();
  const visited = new Set();
  const before = run.command({ command: "campaign_state" });
  const generated = new Set(),
    kinds = new Set();
  for (let sector = 0; sector < 64; sector++) {
    const atlas = run.command({ command: "campaign_atlas", sector });
    assert.equal(atlas.systems.length, 32);
    assert.equal(
      atlas.sectors[sector].known,
      atlas.systems.filter(
        (s) => s.bodies.some((id) => !isGenerated(id)) || s.objects.length,
      ).length,
    );
    for (const system of atlas.systems) {
      for (const id of system.objects) {
        const o = objectById(id);
        assert(o);
        assert(!visited.has(id));
        visited.add(id);
        assert.equal(o.sector, sector);
        assert.equal(o.system, system.id);
        if (o.parent) assert.equal(objectById(o.parent).system, o.system);
        const saved = {
          ...bodyView("terra", "planet"),
          system: system.id,
          sector,
          object: id,
        };
        assert(validUniversalView(JSON.parse(JSON.stringify(saved))));
        for (const bad of [
          { object: "invalid" },
          { sector: sector + 1 },
          { system: "s9-3" },
          { zoom: 1 },
        ]) {
          assert(!validUniversalView({ ...saved, ...bad }));
        }
        assert.throws(() =>
          run.command({
            command: "campaign_surface_tile",
            body: id,
            face: 0,
            depth: 0,
            x: 0,
            y: 0,
          }),
        );
      }
      assert(system.bodies.length);
      for (const id of system.bodies) {
        if (isGenerated(id)) {
          assert.equal(bodyInfo(id).system, system.id);
          assert.equal(bodyInfo(id).sector, sector);
          assert(validUniversalView(bodyView(id, "planet")));
          generated.add(system.id);
          const kind = materialFor(id).kind;
          if (kinds.has(kind)) continue;
          kinds.add(kind);
        } else {
          assert.equal(bodies[id].system, system.id);
          assert.equal(bodies[id].sector, sector);
          assert(!found.has(id));
          found.add(id);
        }
        if (id === "earth_orbit") continue;
        assert(validUniversalView(bodyView(id, "planet")));
        assert.equal(
          validUniversalView(bodyView(id, "region")),
          minimumZoom(id) <= 1,
        );
        const tile = (face, x) =>
          run.command({
            command: "campaign_surface_tile",
            body: id,
            face,
            depth: 2,
            x,
            y: 1,
          }).cells;
        const a = tile(4, 3),
          b = tile(0, 0);
        assert.equal(a.length, 729);
        for (let y = 1; y <= 25; y++)
          assert.equal(a[27 * y + 25], b[27 * y + 1], id);
      }
    }
  }
  assert.equal(generated.size, 2041);
  assert.equal(kinds.size, 43);
  assert.equal(visited.size, 24);
  assert.equal(new Set(celestial.map((o) => o.family)).size, 8);
  for (const family of new Set(celestial.map((o) => o.family))) {
    assert.deepEqual(
      celestial.filter((o) => o.family === family).map((o) => o.variant),
      [0, 1, 2],
    );
  }
  assert.deepEqual(run.command({ command: "campaign_state" }), before);
  assert.deepEqual(found, new Set(Object.keys(bodies)));
});

test("Sol debris stays beyond Neptune with Morrow inside the outer belt", () => {
  const [orbit, , radius] = extraWorlds.neptune.orbit;
  const distance = (id) => Math.hypot(...objectById(id).position);
  assert(outerBelt.inner > orbit * orbitSpacing + radius);
  assert(
    distance("carbon") > outerBelt.inner &&
      distance("carbon") < outerBelt.outer,
  );
  assert(distance("spark") > outerBelt.outer);
  assert.equal(objectById("carbon").parent, "main-belt");
});
