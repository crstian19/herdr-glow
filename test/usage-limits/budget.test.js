import "./stubs/hooks.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { host, nodeOf, resetHost } from "./stubs/host.mjs";
import { BUDGET_STEP, allowanceOf, applyBudgets, budgetFor, steppedBudget } from "../../mods/usage-limits/lib/budget.js";
import { effectivePrefs, setBudget } from "../../mods/usage-limits/lib/prefs.js";
import { barModel } from "../../mods/usage-limits/lib/view.js";
import nan from "../../mods/usage-limits/providers/nan.js";
import { NOW } from "./_util.js";

const { settingsPanel } = await import("../../mods/usage-limits/ui/settings.js");
const { viewActions, KEY_PREFS } = await import("../../mods/usage-limits/actions.js");

const report = (used, allowance = 20000) => nan.parse(JSON.stringify({ credits: {
  period_start: "2026-11-17T08:04:11Z", period_end: "2026-12-17T08:04:11Z", allowance, used, remaining: allowance - used, pack_credits: 0, frozen: false,
} }), NOW);
const states = (used) => ({ nan: { report: report(used), lastGood: report(used), installed: true } });
const credits = (st) => st.nan.report.windows[0];

test("without a budget the NaN window keeps the plan percent", () => {
  const st = states(1637.6);
  assert.equal(applyBudgets(st, effectivePrefs(null, null)), st);
  assert.equal(credits(st).percent, 8);
});

test("a budget recomputes the percent from used credits, caps at 100 and names the budget", () => {
  const prefs = setBudget(effectivePrefs(null, null), "nan", 5000);
  const st = applyBudgets(states(1637.6), prefs);
  assert.equal(credits(st).percent, 33);
  assert.equal(credits(st).long, "Credits · budget 5k of 20k");
  assert.equal(st.nan.lastGood.windows[0].percent, 33, "the last good reading follows too");
  assert.equal(credits(applyBudgets(states(6000), prefs)).percent, 100);
  assert.equal(credits(states(1637.6)).percent, 8, "the stored state is not mutated");
});

test("the bar warns against the budget, not the plan", () => {
  const prefs = setBudget(effectivePrefs(null, null), "nan", 2000);
  const groups = barModel(applyBudgets(states(1637.6), prefs), prefs, NOW, [nan]).groups;
  const segment = groups[0].segments[0];
  assert.equal(segment.level, "warn");
  assert.match(segment.text, /^82%/);
});

test("budget prefs: positive numbers only; clearing goes back to the plan", () => {
  const p = setBudget(effectivePrefs(null, null), "nan", 7000);
  assert.equal(budgetFor(p, "nan"), 7000);
  assert.equal(budgetFor(setBudget(p, "nan", null), "nan"), null);
  assert.equal(budgetFor(setBudget(p, "nan", -5), "nan"), null);
  assert.equal(budgetFor(effectivePrefs(null, { budgets: { nan: 3000 } }), "nan"), 3000, "a layout preset works too");
});

test("steps move in whole thousands from the budget, or from the plan total the first time, never below one step", () => {
  assert.equal(steppedBudget(null, 20000, -1), 19000);
  assert.equal(steppedBudget(5000, 20000, 1), 6000);
  assert.equal(steppedBudget(5400, 20000, -1), 4000);
  assert.equal(steppedBudget(BUDGET_STEP, 20000, -1), BUDGET_STEP);
  assert.equal(allowanceOf(states(10).nan), 20000);
  assert.equal(allowanceOf({}), null);
});

const theme = new Proxy({}, { get: (_t, k) => `theme.${String(k)}` });
const findId = (node, id) => {
  if (node?.calls?.some(([name, args]) => name === "id" && args[0] === id)) return node;
  for (const [, args] of node?.calls ?? []) for (const a of args.flat()) { const hit = a && typeof a === "object" && findId(a, id); if (hit) return hit; }
  return null;
};

test("settings show the budget stepper once NaN has a reading, and its buttons save the budget", () => {
  resetHost();
  const view = { prefs: () => effectivePrefs(host.shared[KEY_PREFS], null), providers: [nan] };
  const act = viewActions(view);
  const draw = (st) => nodeOf(settingsPanel(true, st, { t: theme, act, prefs: view.prefs(), providers: [nan], hovered: null, cooling: false }));
  assert.equal(findId(draw({ nan: { report: null, lastGood: null, installed: true } }), "opt-budget-down"), null);
  const down = findId(draw(states(10)), "opt-budget-down");
  assert.ok(down);
  down.handlers.on_click(null, { notify() {} });
  assert.equal(host.shared[KEY_PREFS].budgets.nan, 19000);
  findId(draw(states(10)), "opt-budget-reset").handlers.on_click(null, { notify() {} });
  assert.equal(host.shared[KEY_PREFS].budgets.nan, undefined);
});
