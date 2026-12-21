import assert from "node:assert/strict";
import { test } from "node:test";
import * as T from "three";
import {
  orbitalStation,
  stationAtlasScale,
} from "../src/universal-map/orbital-station.ts";

test("orbital station is detailed at inspection scale and visible in the atlas", () => {
  const detail = orbitalStation(1, new T.Vector3());
  const atlas = orbitalStation(stationAtlasScale, new T.Vector3(4, 0, 0));
  const size = new T.Box3().setFromObject(detail).getSize(new T.Vector3());
  const atlasSize = new T.Box3().setFromObject(atlas).getSize(new T.Vector3());
  assert(size.x > 9 && size.z > 13);
  assert(Math.abs(atlasSize.x / (size.x * stationAtlasScale) - 1) < 0.05);
  // Terra is 3.1 atlas units wide. The station must be readily identifiable.
  assert(atlasSize.x / 3.1 > 0.13 && atlasSize.x / 3.1 < 0.25);
  assert(detail.children.length >= 12);
  assert.equal(atlas.children.length, 0);
  assert(detail.geometry.index.count / 3 < 75000);
  assert(atlas.geometry.index.count / 3 < 1000);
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
