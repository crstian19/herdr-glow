import { test } from "node:test";
import assert from "node:assert/strict";
import { headerShowsPlace, logoIsMark } from "../../mods/glow/fit.js";

test("the logo folds to its mark when the block is narrow or low", () => {
  assert.equal(logoIsMark({ width: 268, height: 112 }), false);
  assert.equal(logoIsMark({ width: 0, height: 0 }), false);
  assert.equal(logoIsMark({ width: 44, height: 112 }), true);
  assert.equal(logoIsMark({ width: 300, height: 28 }), true);
});

test("a narrow header keeps only the agents", () => {
  assert.equal(headerShowsPlace(1000), true);
  assert.equal(headerShowsPlace(300), false);
});
