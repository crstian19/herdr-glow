import { planName } from "../providers/nan.js";

export const BUDGET_STEP = 1000;
const BUDGETED_WINDOW = { nan: "credits" };

const isPositive = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;

export function budgetFor(prefs, providerId) {
  const value = prefs?.budgets?.[providerId];
  return isPositive(value) ? value : null;
}

function budgetedWindow(w, budget) {
  if (!isPositive(w.used) && w.used !== 0) return w;
  const percent = Math.round(Math.min(100, (w.used / budget) * 100));
  const of = isPositive(w.allowance) ? ` of ${planName(w.allowance).replace(" credits", "")}` : "";
  return { ...w, percent, budget, long: `${w.long} · budget ${planName(budget).replace(" credits", "")}${of}` };
}

function budgetedReport(report, windowId, budget) {
  if (!report?.windows?.length) return report;
  return { ...report, windows: report.windows.map((w) => (w.id === windowId ? budgetedWindow(w, budget) : w)) };
}

export function applyBudgets(states, prefs) {
  let out = states;
  for (const [providerId, windowId] of Object.entries(BUDGETED_WINDOW)) {
    const budget = budgetFor(prefs, providerId);
    const state = states?.[providerId];
    if (!budget || !state) continue;
    out = { ...out, [providerId]: { ...state, report: budgetedReport(state.report, windowId, budget), lastGood: budgetedReport(state.lastGood, windowId, budget) } };
  }
  return out;
}

export function allowanceOf(state, windowId = "credits") {
  const reading = state?.report?.status === "ok" ? state.report : state?.lastGood;
  return reading?.windows?.find((w) => w.id === windowId)?.allowance ?? null;
}

export function steppedBudget(current, allowance, direction) {
  const base = current ?? (isPositive(allowance) ? allowance : BUDGET_STEP * 10);
  const next = Math.round((base + direction * BUDGET_STEP) / BUDGET_STEP) * BUDGET_STEP;
  return Math.max(BUDGET_STEP, next);
}
