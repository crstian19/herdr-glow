import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isRail, ownColumn } from "../../mods/glow-agents/column.js";

const agents = { id: "a", type: "block", content: { mod: "glow-agents" }, size: { weight: 1 } };
const GLOW = JSON.parse(readFileSync(join(import.meta.dirname, "../../layouts/herdr-glow.json"), "utf8"));

test("Herdr Glow: the column is still the sidebar", () => {
  const column = ownColumn(GLOW);
  assert.equal(column.id, "sidebar");
  assert.equal(isRail(column, 40), false);
});

test("in any other layout the column is found by the block, under any id", () => {
  const root = { type: "column", children: [{ type: "row", children: [{ id: "nav", type: "column", size: { px: 44 }, children: [agents] }] }] };
  assert.equal(ownColumn(root, "a").id, "nav");
  assert.equal(isRail(ownColumn(root), 300), true);
});

test("without a px width the measured width decides", () => {
  const root = { type: "row", children: [agents] };
  assert.equal(isRail(ownColumn(root), 0), false);
  assert.equal(isRail(ownColumn(root), 120), true);
  assert.equal(ownColumn(null), null);
});
