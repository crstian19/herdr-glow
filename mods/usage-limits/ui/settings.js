import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { SESSION_TITLE, iconButton, providerIcon, rule } from "./kit.js";
import { panelShell } from "./panel.js";
import { inPanel, isOnBar } from "../lib/prefs.js";
import { settingsRows } from "../lib/settings.js";
import { allowanceOf, budgetFor, steppedBudget } from "../lib/budget.js";
import { planName } from "../providers/nan.js";

const PANEL_BOX_W = 40;
const WINDOW_INDENT = 21;
const SESSION_NUMBERS = ["Context", "Calls", "Compactions"];
const DATA_NOTE = "Data: claude, codex, agy, opencode, opencode go and pi, from their local files and OpenCode's usage endpoint.";

function checkBox(on, t) {
  return div().size(13).rounded(3).border(1).border_color(on ? t.accent : t.input).bg(on ? t.accent : t.popover)
    .flex().items_center().justify_center().text_size(9).text_color(t.accent_foreground).child(on ? "✓" : "");
}

function toggling(onToggle) {
  return (_e, cx) => {
    onToggle();
    cx.notify();
  };
}

function withBox(row, { on, label, extra, onToggle }, t) {
  return row.gap(8).items_center().py(3).cursor_pointer()
    .on_click(toggling(onToggle))
    .child(checkBox(on, t))
    .children(label)
    .when(extra != null, (e) => e.child(div().text_color(t.dim).truncate().child(extra)));
}

function panelBox({ id, on, onToggle, inRow = false }, t) {
  return div().id(id).w(PANEL_BOX_W).flex_none().flex().justify_end().when(inRow, (e) => e.items_center().py(3)).cursor_pointer()
    .on_click(toggling(onToggle))
    .child(checkBox(on, t));
}

function check(box, t) {
  const { id, indent = 0, panel = null } = box;
  if (panel == null) return withBox(h_flex().id(id).pl(indent).rounded(4).hover((s) => s.bg(t.hover)), box, t);
  return h_flex().id(id).items_stretch().pl(indent).rounded(4)
    .hover((s) => s.bg(t.hover))
    .child(withBox(h_flex().id(`${id}-bar`).flex_1().min_w(0), box, t))
    .child(panelBox({ id: `${id}-panel`, on: panel.on, onToggle: panel.onToggle, inRow: true }, t));
}

const text = (content, color) => div().text_color(color).child(content);

const SIDE_LABELS = [["left", "Left"], ["right", "Right"]];

function sideButton([side, label], current, onPick, t) {
  const on = side === current;
  return div().id(`opt-position-${side}`).px(8).py(2).rounded(4).cursor_pointer().text_size(11)
    .bg(on ? t.accent : t.popover).text_color(on ? t.accent_foreground : t.muted)
    .when(!on, (e) => e.hover((s) => s.bg(t.hover)))
    .on_click(toggling(() => onPick(side)))
    .child(label);
}

function stepButton(id, label, onPress, t) {
  return div().id(id).w(22).h(20).flex().items_center().justify_center().rounded(4).cursor_pointer()
    .text_color(t.foreground).hover((s) => s.bg(t.hover))
    .on_click(toggling(onPress))
    .child(label);
}

function budgetChoice(prefs, states, act, t) {
  const allowance = allowanceOf(states.nan);
  if (allowance == null) return null;
  const budget = budgetFor(prefs, "nan");
  const value = budget ? planName(budget) : `plan · ${planName(allowance)}`;
  const step = (direction) => () => act.setBudget("nan", steppedBudget(budget, allowance, direction));
  return h_flex().items_center().gap(8).py(3)
    .child(div().flex_1().text_color(t.foreground).child("NaN credit budget"))
    .child(h_flex().items_center().gap(2).p(2).rounded(5).border(1).border_color(t.input)
      .child(stepButton("opt-budget-down", "−", step(-1), t))
      .child(div().id("opt-budget-value").min_w(96).flex().justify_center().text_size(11).text_color(budget ? t.foreground : t.dim).child(value))
      .child(stepButton("opt-budget-up", "+", step(1), t)))
    .when(budget != null, (e) => e.child(div().id("opt-budget-reset").px(6).py(2).rounded(4).cursor_pointer().text_size(11).text_color(t.dim)
      .hover((s) => s.bg(t.hover)).on_click(toggling(() => act.setBudget("nan", null))).child("plan")));
}

function positionChoice(prefs, act, t) {
  return h_flex().items_center().gap(8).py(3)
    .child(div().flex_1().text_color(t.foreground).child("Bar position"))
    .child(h_flex().gap(2).p(2).rounded(5).border(1).border_color(t.input)
      .children(SIDE_LABELS.map((entry) => sideButton(entry, prefs.position, act.setPosition, t))));
}

function providerChecks(row, act, t) {
  const p = row.provider;
  const color = row.dim ? t.dim : t.foreground;
  const panel = { on: row.inPanel, onToggle: () => act.togglePanel(p.id) };
  const onToggle = row.kind === "spend" ? () => act.toggleSpendBar(p.id) : () => act.toggleProvider(p.id);
  const head = check({ id: `p-${p.id}`, on: row.on, label: [providerIcon(p.id, p.icon, color), text(p.name, color)], onToggle, extra: row.reason, panel }, t);
  const windows = row.windows.map((w) => check({
    id: `w-${p.id}-${w.id}`, on: w.on, label: [text(w.long, row.on ? t.muted : t.dim)], onToggle: () => act.toggleWindow(p.id, w.id, w.offBarByDefault), indent: WINDOW_INDENT,
  }, t));
  return [head, ...windows];
}

function header(canGoBack, act, t) {
  return h_flex().gap(6).items_center().h(24)
    .when(canGoBack, (e) => e.child(iconButton({ id: "ul-back", icon: "back", label: "Back to limits", enabled: true, onClick: (cx) => act.show("limits", cx) }, t)))
    .child(div().font_semibold().child("Settings"));
}

function sessionChecks(prefs, act, t) {
  return v_flex().gap(1)
    .child(h_flex().items_center().pb(3)
      .child(div().flex_1().font_semibold().child(SESSION_TITLE))
      .child(panelBox({ id: "panel-session", on: inPanel(prefs, "session"), onToggle: () => act.togglePanel("session") }, t)))
    .children(SESSION_NUMBERS.map((name) => {
      const id = name.toLowerCase();
      return check({ id: `s-${id}`, on: isOnBar(prefs, id), label: [text(name, t.foreground)], onToggle: () => act.toggleOnBar(id) }, t);
    }));
}

export function settingsPanel(canGoBack, states, panel) {
  const { t, act, prefs } = panel;
  return panelShell(panel)
    .child(header(canGoBack, act, t))
    .child(h_flex().items_center().text_size(11).text_color(t.dim)
      .child(div().child("Bar")).child(div().flex_1()).child(div().child("Panel")))
    .child(v_flex().gap(1).children(settingsRows(prefs, states, panel.providers).flatMap((row) => providerChecks(row, act, t))))
    .child(rule(t))
    .child(check({ id: "opt-reset-time", on: prefs.showResetTime, label: [text("Always show time to reset", t.foreground)], onToggle: act.toggleResetTime }, t))
    .child(check({ id: "opt-bars", on: prefs.showBars, label: [text("Show bars", t.foreground)], onToggle: act.toggleBars }, t))
    .child(positionChoice(prefs, act, t))
    .when(allowanceOf(states.nan) != null, (e) => e.child(budgetChoice(prefs, states, act, t)))
    .child(rule(t))
    .child(sessionChecks(prefs, act, t))
    .child(div().text_size(10.5).text_color(t.dim).child(DATA_NOTE));
}
