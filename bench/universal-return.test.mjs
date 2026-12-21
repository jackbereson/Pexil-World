import { test } from "node:test";
import assert from "node:assert/strict";
import { bodyView, validUniversalView } from "../src/universal-map/catalog.ts";

test("V1 accepts old Galaxy views and validates optional return coordinates", () => {
  const view = bodyView("terra", "galaxy");
  assert(validUniversalView(view));
  const route = {
    site: "prism-coast",
    x: -20.5,
    y: 84,
    u: 0.75,
    v: 0.5,
    pointer: [0.33, 0.45],
  };
  assert(validUniversalView({ ...view, cityReturn: route }));
  for (const bad of [
    null,
    { ...route, site: 3 },
    { ...route, x: Infinity },
    { ...route, y: NaN },
    { ...route, v: 2 },
    { ...route, pointer: [-1, 0] },
    { ...route, pointer: [0.5] },
  ]) {
    assert.equal(validUniversalView({ ...view, cityReturn: bad }), false);
  }
});
