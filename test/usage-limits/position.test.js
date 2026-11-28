import "./stubs/hooks.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, nodeOf, resetHost } from "./stubs/host.mjs";
import { effectivePrefs, setPosition } from "../../mods/usage-limits/lib/prefs.js";

const { statusBar } = await import("../../mods/usage-limits/ui/bar.js");
const { viewActions, KEY_PREFS } = await import("../../mods/usage-limits/actions.js");

const block = (id, mod) => ({ id, type: "block", content: { mod } });
const statusRow = (...children) => ({ id: "status-row", type: "row", children });
const window = (row) => ({ id: "root", type: "column", children: [block("work", "tabs"), row] });

test("position defaults to right, can come from layout props and is saved by setPosition", () => {
  assert.equal(effectivePrefs(null, null).position, "right");
  assert.equal(effectivePrefs(null, { position: "left" }).position, "left");
  assert.equal(effectivePrefs(null, { position: "middle" }).position, "right");
  assert.equal(setPosition(effectivePrefs(null, null), "left").position, "left");
  assert.equal(setPosition(effectivePrefs(null, null), "up").position, "right");
});

const group = (providerId) => ({ providerId, icon: "x.svg", tag: null, dim: false, active: null, mark: null, segments: [], spend: null });
let panels = 0;
const barTree = (position, groups = [group("claude"), group("nan")]) => {
  panels = 0;
  const panel = () => { panels += 1; return null; };
  return nodeOf(statusBar({ model: { empty: false, groups }, numbers: [], density: 0, panel, position, onResize() {}, onHover() {} }, new Proxy({}, { get: (_t, k) => `theme.${String(k)}` })));
};
const calls = (node) => node.calls.map(([name]) => name);
const content = (root) => root.calls.find(([name]) => name === "child")[1][0];
const items = (root) => content(root).calls.filter(([name]) => name === "child").map(([, args]) => args[0]);
const textOf = (node) => node.calls.find(([n]) => n === "child")?.[1][0];

test("on the left the bar continues herdr's status with the same bullet gap, with no padding of its own", () => {
  const left = barTree("left");
  assert.equal(textOf(items(left)[0]), "•");
  assert.ok(!calls(left).includes("pl") && !calls(left).includes("px"), "herdr's status already pads 14px");
  assert.ok(calls(left).includes("justify_start"));
  const right = barTree("right");
  assert.notEqual(textOf(items(right)[0]), "•");
  assert.ok(calls(right).includes("pl") && calls(right).includes("justify_end"));
});

test("every group opens the panel centred over itself, so it shows up where the pointer is", () => {
  const cards = items(barTree("left")).filter((node) => node.kind === "HoverCard");
  assert.deepEqual(cards.map((card) => card.args[0]), ["ul-panel-claude", "ul-panel-nan"]);
  for (const card of cards) assert.deepEqual(card.calls.find(([n]) => n === "anchor")[1], ["bottom_center"]);
  assert.equal(panels, 1, "only one card carries the full panel");
});

test("the card under the pointer carries the panel; before any hover the first one does", () => {
  const withKey = (panelKey) => {
    panels = 0;
    const tree = nodeOf(statusBar({ model: { empty: false, groups: [group("claude"), group("nan")] }, numbers: [], density: 0, panel: () => { panels += 1; return "PANEL"; }, panelKey, position: "left", onResize() {}, onHover() {} }, new Proxy({}, { get: (_t, k) => `theme.${String(k)}` })));
    return items(tree).filter((node) => node.kind === "HoverCard").map((card) => card.calls.find(([n]) => n === "content")[1][0]);
  };
  assert.deepEqual(withKey(null).map((c) => c === "PANEL"), [true, false]);
  assert.deepEqual(withKey("nan").map((c) => c === "PANEL"), [false, true]);
  assert.deepEqual(withKey("gone").map((c) => c === "PANEL"), [true, false]);
});

test("hovering a group makes it the panel's group and redraws once", () => {
  const view = { panelKey: null };
  let notified = 0;
  const act = viewActions(view);
  act.hoverGroup("nan", true, { notify: () => { notified += 1; } });
  act.hoverGroup("nan", true, { notify: () => { notified += 1; } });
  act.hoverGroup("claude", false, { notify: () => { notified += 1; } });
  assert.deepEqual([view.panelKey, notified], ["nan", 1]);
});

test("choosing a side only saves it: the layout is left as the person arranged it", () => {
  resetHost();
  host.layout = window(statusRow(block("status", "glow-status"), block("usage", "usage-limits"), block("hint", "glow-status")));
  const view = { prefs: () => effectivePrefs(host.shared[KEY_PREFS], null), providers: [] };
  const act = viewActions(view);
  act.setPosition("left");
  assert.equal(host.shared[KEY_PREFS].position, "left");
  act.setPosition("right");
  assert.equal(host.shared[KEY_PREFS].position, "right");
  assert.deepEqual(host.runs, [], "no layout writes");
});
