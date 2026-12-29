import { test } from "node:test";
import assert from "node:assert/strict";
import { headerFit } from "../../mods/glow-pane/fit.js";

test("a narrow pane header drops the label, then the folder", () => {
  assert.deepEqual(headerFit(0), { label: true, folder: true });
  assert.deepEqual(headerFit(600), { label: true, folder: true });
  assert.deepEqual(headerFit(300), { label: false, folder: true });
  assert.deepEqual(headerFit(200), { label: false, folder: false });
});
