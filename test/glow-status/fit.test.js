import { test } from "node:test";
import assert from "node:assert/strict";
import { sizedByWidth } from "../../mods/glow-status/fit.js";

const tree = (type) => ({ type: "column", children: [{ id: "p", type, children: [{ id: "s", type: "block" }] }] });

test("a block takes its content's width only in a row", () => {
  assert.equal(sizedByWidth(tree("row"), "s"), true);
  assert.equal(sizedByWidth(tree("column"), "s"), false);
  assert.equal(sizedByWidth(tree("stack"), "s"), false);
  assert.equal(sizedByWidth(null, "s"), true);
});
