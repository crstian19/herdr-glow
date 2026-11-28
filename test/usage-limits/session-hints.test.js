import "./stubs/hooks.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { nodeOf } from "./stubs/host.mjs";
import { sessionOnBar } from "../../mods/usage-limits/lib/session.js";
import { effectivePrefs } from "../../mods/usage-limits/lib/prefs.js";

const { statusBar } = await import("../../mods/usage-limits/ui/bar.js");

const allOnBar = effectivePrefs(null, { sessionOnBar: ["context", "calls", "compactions"] });
const session = (over = {}) => ({ app: "claude", tokens: 483000, window: 1000000, calls: 9, compactions: 0, last: null, ...over });
const hints = (s) => Object.fromEntries(sessionOnBar(s, allOnBar).map((n) => [n.id, n.hint]));

test("each session number explains itself with the session's own figures", () => {
  const h = hints(session());
  assert.match(h.context, /^Context in the focused session: 483k of 1M tokens \(48%\)/);
  assert.equal(h.calls, "Model calls in the focused session: 9.");
  assert.equal(h.compactions, "Compactions in the focused session: 0. Times the conversation was summarised to free context.");
});

test("a context without a known window and a past compaction say so", () => {
  const h = hints(session({ window: null, compactions: 2, last: { trigger: "auto", pre: 180000, post: 40000 } }));
  assert.match(h.context, /483k tokens\. The agent doesn't report its window size\./);
  assert.match(h.compactions, /: 2\./);
  assert.match(h.compactions, /\nLast: auto, 180k → 40k tokens\.$/);
});

test("the session numbers only show tooltips: no data panel opens over them", () => {
  const numbers = sessionOnBar(session(), allOnBar);
  const groups = [{ providerId: "nan", icon: "x.svg", tag: null, dim: false, active: null, mark: null, segments: [], spend: null }];
  const tree = nodeOf(statusBar({ model: { empty: false, groups }, numbers, density: 0, panel: () => "PANEL", position: "left", onResize() {}, onHover() {} }, new Proxy({}, { get: (_t, k) => `theme.${String(k)}` })));
  const content = tree.calls.find(([n]) => n === "child")[1][0];
  const items = content.calls.filter(([n]) => n === "child").map(([, args]) => args[0]);
  const cards = items.filter((node) => node.kind === "HoverCard").map((card) => card.args[0]);
  assert.deepEqual(cards, ["ul-panel-nan"], "only provider groups open the panel");
  const sessionBlock = items.find((node) => node.kind === "h_flex" && JSON.stringify(node).includes("ul-session-context"));
  assert.ok(sessionBlock, "the session numbers sit directly in the bar");
});

test("the bar shows each hint as a tooltip on its number", () => {
  const numbers = sessionOnBar(session(), allOnBar);
  const tree = nodeOf(statusBar({ model: { empty: true, groups: [] }, numbers, density: 0, panel: () => null, position: "left", onResize() {}, onHover() {} }, new Proxy({}, { get: (_t, k) => `theme.${String(k)}` })));
  const tooltips = [];
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    for (const [name, args] of node.calls ?? []) {
      if (name === "tooltip") tooltips.push(args[0]);
      for (const a of args.flat()) walk(a);
    }
  };
  walk(tree);
  assert.deepEqual(tooltips, numbers.map((n) => n.hint));
});
