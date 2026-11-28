import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { PROVIDERS } from "../providers/index.js";
import { MOD } from "../lib/mod.js";
import { cellCount, litCells, ramp } from "../lib/glow.js";

export const NO_READING = "—";
export const SESSION_TITLE = "This session";
export const DIMMED = 0.55;
export const LEFT_COLUMN_W = 48;
export const PERCENT_COLUMN_W = 36;
export const ICON_SIZE = 13;

export const modIcon = (name) => `mods/${MOD}/icons/${name}.svg`;

const ONE_COLOR_GLYPHS = new Set(PROVIDERS.filter((p) => p.oneColorGlyph).map((p) => p.id));

export function providerIcon(id, path, color) {
  return ONE_COLOR_GLYPHS.has(id) ? svg(path).size(ICON_SIZE).text_color(color) : image(path).size(ICON_SIZE);
}

export function levelColor(level, t) {
  if (level === "hot") return t.ansi1 ?? t.blocked;
  if (level === "warn") return t.blocked;
  return t.foreground;
}

export function sessionNumberColor(level, text, t) {
  if (level !== "ok") return levelColor(level, t);
  return text === NO_READING ? t.dim : t.foreground;
}

export const limitNumberColor = (level, text, t) => (text === NO_READING ? t.dim : levelColor(level, t));

const CELL_W = 3;
const CELL_GAP = 1;
const CELL_H = 6;
const TICK_OVERHANG = 2;

function cellColors(count, level, t) {
  return level === "ok" ? ramp(count, t.accent, t.solid) : Array(count).fill(levelColor(level, t));
}

export function usageBar(width, fill, tick, level, t) {
  const count = cellCount(width, CELL_W, CELL_GAP);
  const lit = litCells(count, fill);
  const colors = cellColors(count, level, t);
  const cells = colors.map((c, i) => div().w(CELL_W).h(CELL_H).rounded(1).flex_none().bg(i < lit ? c : t.border));
  return h_flex().relative().gap(CELL_GAP).items_center().flex_none().children(cells)
    .when(tick != null, (b) => b.child(div().absolute().top(-TICK_OVERHANG).left(Math.round(width * tick)).w(1).h(CELL_H + 2 * TICK_OVERHANG).bg(t.foreground).opacity(0.75)));
}

const ACTIVE_ACCOUNT_DOT_SIZE = 6;
export const activeAccountDot = (t) => div().size(ACTIVE_ACCOUNT_DOT_SIZE).rounded(ACTIVE_ACCOUNT_DOT_SIZE / 2).bg(t.accent).flex_none();

export const divider = (t) => div().flex_none().text_color(t.dim).child("•");

export const rule = (t) => div().h(1).bg(t.border).flex_none();

export function iconButton({ id, icon, label, enabled, onClick }, t) {
  return div().id(id).size(24).rounded(5).flex().items_center().justify_center().tooltip(label)
    .when(enabled, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => onClick(cx)))
    .child(svg(modIcon(icon)).size(14).text_color(enabled ? t.muted : t.dim));
}

export function numberCell(width, text) {
  return div().w(width).flex_none().flex().justify_end().whitespace_nowrap().child(text);
}
