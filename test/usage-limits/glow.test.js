import "./stubs/hooks.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { nodeOf } from "./stubs/host.mjs";
import { DEFAULT_MONO, cellCount, isHexColor, litCells, ramp, withMono } from "../../mods/usage-limits/lib/glow.js";

const { usageBar, divider, levelColor } = await import("../../mods/usage-limits/ui/kit.js");

const VIOLET = "#6B50FF";
const PINK = "#FF60FF";
const GLOW = { accent: VIOLET, solid: PINK, border: "#3A3943", foreground: "#ECEBF0", blocked: "#FF985A", ansi1: "#FF577D", dim: "#858392" };

const bgOf = (node) => node.calls.find(([name]) => name === "bg")?.[1][0];
const cellsOf = (bar) => nodeOf(bar).calls.find(([name]) => name === "children")[1][0];

test("ramp: the ends are the two colours, in between moves through OKLab", () => {
  const colors = ramp(5, VIOLET, PINK);
  assert.equal(colors.length, 5);
  assert.equal(colors[0].toLowerCase(), VIOLET.toLowerCase());
  assert.equal(colors[4].toLowerCase(), PINK.toLowerCase());
  assert.ok(colors.every(isHexColor));
  assert.equal(new Set(colors).size, 5);
});

test("ramp: one cell takes the first colour; a colour that is not hex fills every cell with the first", () => {
  assert.deepEqual(ramp(1, VIOLET, PINK).map((c) => c.toLowerCase()), [VIOLET.toLowerCase()]);
  assert.deepEqual(ramp(3, "theme.accent", PINK), ["theme.accent", "theme.accent", "theme.accent"]);
});

test("cells: as many as fit the width, never none", () => {
  assert.deepEqual([cellCount(30, 3, 1), cellCount(110, 3, 1), cellCount(2, 3, 1)], [7, 27, 1]);
});

test("lit cells: none for nothing used, at least one for any use, all and no more when full", () => {
  assert.deepEqual([0, 0.01, 0.5, 1, 1.4, Number.NaN].map((f) => litCells(10, f)), [0, 1, 5, 10, 10, 0]);
});

test("withMono: adds the mono font and keeps every theme colour", () => {
  const t = withMono(GLOW, "Geist Mono");
  assert.equal(t.mono, "Geist Mono");
  assert.equal(t.accent, VIOLET);
  assert.equal(withMono(GLOW, undefined).mono, DEFAULT_MONO);
});

test("usageBar: a calm limit lights its cells along the violet-to-pink ramp, the rest stay border", () => {
  const cells = cellsOf(usageBar(30, 0.5, null, "ok", GLOW));
  const colors = cells.map(bgOf);
  const full = ramp(7, VIOLET, PINK);
  assert.deepEqual(colors, [...full.slice(0, 4), GLOW.border, GLOW.border, GLOW.border]);
});

test("usageBar: warn and hot limits light every cell in their alarm colour", () => {
  assert.ok(cellsOf(usageBar(30, 0.8, null, "warn", GLOW)).slice(0, 6).every((c) => bgOf(c) === GLOW.blocked));
  assert.ok(cellsOf(usageBar(30, 0.95, null, "hot", GLOW)).every((c) => bgOf(c) === GLOW.ansi1));
});

test("numbers: calm in the text colour, warn and hot in their alarm colour", () => {
  assert.deepEqual(["ok", "warn", "hot"].map((l) => levelColor(l, GLOW)), [GLOW.foreground, GLOW.blocked, GLOW.ansi1]);
});

test("divider: a dim bullet like the glow header, not a line", () => {
  const calls = nodeOf(divider(GLOW)).calls;
  assert.deepEqual(calls.find(([n]) => n === "child")[1], ["•"]);
  assert.deepEqual(calls.find(([n]) => n === "text_color")[1], [GLOW.dim]);
});
