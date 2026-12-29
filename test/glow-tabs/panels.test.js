import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { current, findPanels, isDrawer, lightsPadding, isShown, pathTo, restore, toggle } from "../../mods/glow-tabs/panels.js";

const block = (id, mod, over = {}) => ({ id, type: "block", content: { mod }, ...over });
const tabs = { id: "main", type: "block", content: { tab: "active" } };
const row = (id, children, over = {}) => ({ id, type: "row", children, ...over });
const column = (id, children, over = {}) => ({ id, type: "column", children, ...over });
const stack = (id, active, children, over = {}) => ({ id, type: "stack", active, children, ...over });

const GLOW = JSON.parse(readFileSync(join(import.meta.dirname, "../../layouts/herdr-glow.json"), "utf8"));
const glow = (over) => {
  const root = structuredClone(GLOW);
  const panel = pathTo(root, (n) => n.id === "panel").at(-1);
  Object.assign(panel, { hidden: over.hidden });
  panel.children[0].active = over.active;
  return root;
};
const select = (s, child) => ["layout.select", { stack: s, child }];
const show = (id) => ["layout.show", { id }];
const hide = (id) => ["layout.hide", { id }];

test("Herdr Glow: a closed panel opens with the same commands as before", () => {
  const panels = findPanels(glow({ hidden: true, active: "files" }));
  assert.deepEqual(toggle(panels, "changes"), [select("panel-body", "changes"), show("panel")]);
  assert.equal(isShown(panels.files), false);
  assert.ok(isDrawer(panels));
});

test("Herdr Glow: the shown panel hides the whole side panel, the other one is selected", () => {
  const panels = findPanels(glow({ hidden: false, active: "files" }));
  assert.deepEqual(toggle(panels, "files"), [hide("panel")]);
  assert.deepEqual(toggle(panels, "changes"), [select("panel-body", "changes"), show("panel")]);
  assert.equal(current(panels), "files");
  assert.deepEqual(restore(panels, null), [hide("panel")]);
});

test("panels are found by their mod under any id", () => {
  const panels = findPanels(row("root", [tabs, stack("x", "y", [block("y", "changes"), block("z", "files")], { hidden: true })]));
  assert.deepEqual(toggle(panels, "files"), [select("x", "z"), show("x")]);
});

test("a layout without the panels has none, and nothing to toggle", () => {
  const panels = findPanels(row("root", [tabs]));
  assert.deepEqual(panels, {});
  assert.deepEqual(toggle(panels, "files"), []);
  assert.equal(isDrawer(panels), false);
  assert.deepEqual(findPanels(null), {});
});

test("plain blocks side by side close 1 at a time and are not remembered per space", () => {
  const panels = findPanels(row("root", [tabs, column("side", [block("f", "files"), block("c", "changes")])]));
  assert.deepEqual(toggle(panels, "files"), [hide("f")]);
  assert.equal(isShown(panels.changes), true);
  assert.equal(isDrawer(panels), false);
});

test("in a stack with other mods, closing shows the other mod", () => {
  const panels = findPanels(row("root", [tabs, stack("s", "f", [block("f", "files"), block("m", "mission-control")])]));
  assert.deepEqual(toggle(panels, "files"), [select("s", "m")]);
});

test("a plain block in a hidden column opens every hidden node around it", () => {
  const panels = findPanels(row("root", [tabs, column("side", [block("f", "files", { hidden: true }), block("n", "notes")], { hidden: true })]));
  assert.deepEqual(toggle(panels, "files"), [show("side"), show("f")]);
});

test("the window buttons get room only when the bar is under them", () => {
  const root = (above) => ({ ...row("root", [column("side", [], { size: { px: 30 } }), column("work", [...above, block("t", "glow-tabs")])]), traffic_lights: [12, 16] });
  const at = (r) => lightsPadding(r, pathTo(r, (n) => n.id === "t"), 1);
  assert.equal(at(root([])), 46);
  assert.equal(at(root([block("h", "glow", { size: { px: 30 } })])), 10);
  assert.equal(lightsPadding(GLOW, pathTo(GLOW, (n) => n.content?.mod === "glow-tabs"), 1), 10);
});
