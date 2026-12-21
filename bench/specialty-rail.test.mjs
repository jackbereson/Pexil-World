import { test } from "node:test";
import assert from "node:assert/strict";
import { residents } from "../src/residents.ts";
import { commissionRailCity } from "./specialty-rail-fixture.mjs";

test("funded station pair carries real residents and preserves active service state through Wasm snapshots", () => {
  const { run, state, census, view } = commissionRailCity();
  const route = state.specializations.mobility.routes.find(
    (r) => r.mode === "rail",
  );
  assert(route.completed > 0);
  const bytes = run.snapshot();
  const restored = residents(census, bytes);
  assert.deepEqual(restored.command({ command: "state" }), state);
  assert.deepEqual(
    restored.advance(view, false, 600),
    run.advance(view, false, 600),
  );
  assert.deepEqual(
    restored.command({ command: "state" }),
    run.command({ command: "state" }),
  );
});
