import assert from "node:assert/strict";
import { test } from "node:test";
import * as T from "three";
import {
  orbitalStation,
  stationAtlasScale,
} from "../src/universal-map/orbital-station.ts";

test("orbital station is detailed at inspection scale and visible in the atlas", () => {
  const hulls = Array.from({ length: 34 }, (_, id) => ({
    id,
    kind: 3,
    axis: id % 2,
    rect: [(id % 7) * 20 - 60, Math.floor(id / 7) * 30 - 120, 14, 18],
    ready: true,
  }));
  const layout = {
    preview: true,
    moduleCount: hulls.length,
    levels: [
      {
        index: 0,
        ready: true,
        safe: true,
        hulls,
        passages: [
          [-60, -120, 120, 14],
          [-60, -120, 14, 140],
        ],
      },
    ],
  };
  const detail = orbitalStation(1, new T.Vector3(), layout);
  const atlas = orbitalStation(
    stationAtlasScale,
    new T.Vector3(4, 0, 0),
    layout,
  );
  const size = new T.Box3().setFromObject(detail).getSize(new T.Vector3());
  const atlasSize = new T.Box3().setFromObject(atlas).getSize(new T.Vector3());
  assert(size.x > 4 && size.z > 4);
  assert(Math.abs(atlasSize.x / (size.x * stationAtlasScale) - 1) < 0.05);
  // Terra is 3.1 atlas units wide. The station must be readily identifiable.
  assert(atlasSize.x / 3.1 > 0.06 && atlasSize.x / 3.1 < 0.25);
  assert(detail.children.length > 1);
  assert.equal(atlas.children.length, 0);
  assert(detail.geometry.index.count / 3 < 75000);
  assert(atlas.geometry.index.count / 3 < 3000);
  const colors = () =>
    detail.children.map((lamp) => lamp.material.color.getHex());
  assert(detail.updateLights(0, false));
  const first = colors();
  assert(!detail.updateLights(100, false));
  assert(detail.updateLights(840, false));
  assert.notDeepEqual(colors(), first);
  assert(detail.updateLights(840, true));
  const steady = colors();
  assert(!detail.updateLights(1680, true));
  assert.deepEqual(colors(), steady);
});

test("constructed station exterior follows hull rectangles and stacked deck bounds", () => {
  const base = {
    index: 0,
    ready: true,
    safe: true,
    hulls: [{ id: 0, kind: 0, axis: 0, rect: [8, -7, 12, 14], ready: true }],
    passages: [],
  };
  const make = (levels) =>
    orbitalStation(1, new T.Vector3(), {
      preview: false,
      moduleCount: levels.reduce((n, l) => n + l.hulls.length, 0),
      levels,
    });
  const initial = make([base]);
  const firstBox = new T.Box3().setFromObject(initial);
  const extension = {
    id: 1,
    kind: 0,
    axis: 0,
    rect: [20, -7, 12, 14],
    ready: true,
  };
  const expanded = make([{ ...base, hulls: [...base.hulls, extension] }]);
  const secondBox = new T.Box3().setFromObject(expanded);
  assert.ok(Math.abs(secondBox.max.x - firstBox.max.x - 0.48) < 0.03);
  const stacked = make([
    { ...base, hulls: [...base.hulls, extension] },
    { ...base, index: 1 },
  ]);
  const thirdBox = new T.Box3().setFromObject(stacked);
  assert.ok(thirdBox.max.y > secondBox.max.y + 0.5);
  assert(stacked.geometry.index.count / 3 < 10000);
  const isolated = make([{ ...base, safe: false }]);
  assert.notDeepEqual(
    Array.from(isolated.geometry.attributes.color.array),
    Array.from(initial.geometry.attributes.color.array),
  );
});
