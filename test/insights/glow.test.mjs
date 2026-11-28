import test from "node:test";
import assert from "node:assert/strict";
import { glowChartColors, glowHeatColors, isHex, ramp } from "../../mods/insights/glow.js";
import { DEFAULT_CONFIG, defaultConfig, normalizeConfig as normalizeCollectorConfig } from "../../mods/insights/core/config.mjs";
import { PALETTES, normalizeConfig } from "../../mods/insights/analytics.js";

const GLOW_THEME = {
  accent: "#6B50FF", solid: "#FF60FF", done: "#00FFB2", blocked: "#FF985A", dim: "#858392",
  ansi6: "#00A4FF", ansi9: "#FF6DAA", ansi11: "#E8FE96", ansi12: "#7272FF",
};
const GLOW_TOKENS = { muted: "#3A3943", accent: "#6B50FF", primary: "#FF60FF" };
const FALLBACK = ["#111111", "#222222"];

test("ramp: ends are the inputs, every step is distinct hex; non-hex repeats the first colour", () => {
  const colors = ramp(5, "#6B50FF", "#FF60FF").map((c) => c.toLowerCase());
  assert.equal(colors[0], "#6b50ff");
  assert.equal(colors[4], "#ff60ff");
  assert.ok(colors.every(isHex));
  assert.equal(new Set(colors).size, 5);
  assert.deepEqual(ramp(1, "#6B50FF", "#FF60FF").map((c) => c.toLowerCase()), ["#6b50ff"]);
  assert.deepEqual(ramp(2, "accent", "#FF60FF"), ["accent", "accent"]);
});

test("heatmap levels climb from a faint accent through accent to the theme's solid", () => {
  const levels = glowHeatColors(GLOW_TOKENS);
  assert.equal(levels.length, 4);
  assert.equal(levels[1], GLOW_TOKENS.accent);
  assert.equal(levels[3], GLOW_TOKENS.primary);
  assert.ok(levels.every(isHex));
  assert.notEqual(levels[0], GLOW_TOKENS.muted, "level 1 must stand out from an empty day");
  assert.notEqual(levels[2], levels[1]);
});

test("chart series come from the theme; a theme without hex colours keeps the fallback", () => {
  const glow = glowChartColors(GLOW_THEME, FALLBACK, "#333333");
  assert.deepEqual(glow.series, ["#6B50FF", "#FF60FF", "#00A4FF", "#00FFB2", "#E8FE96", "#FF985A", "#FF6DAA"]);
  assert.equal(glow.other, "#7272FF");
  assert.equal(glowChartColors({ ...GLOW_THEME, ansi12: undefined }, FALLBACK, "#333333").other, GLOW_THEME.dim);
  assert.deepEqual(glowChartColors({ ...GLOW_THEME, ansi6: undefined }, FALLBACK, "#333333"), { series: FALLBACK, other: "#333333" });
  assert.deepEqual(glowChartColors(null, FALLBACK, "#333333"), { series: FALLBACK, other: "#333333" });
});

test("glow is the default palette and a valid choice next to blue, green and purple", () => {
  assert.equal(DEFAULT_CONFIG.palette, "glow");
  assert.equal(defaultConfig().palette, "glow");
  assert.deepEqual(PALETTES, ["glow", "blue", "green", "purple"]);
  assert.equal(normalizeConfig({}).palette, "glow");
  assert.equal(normalizeConfig({ palette: "nope" }).palette, "glow");
  assert.equal(normalizeConfig({ palette: "blue" }).palette, "blue");
  assert.equal(normalizeCollectorConfig({ ...DEFAULT_CONFIG, palette: "glow" }).palette, "glow");
  assert.throws(() => normalizeCollectorConfig({ ...DEFAULT_CONFIG, palette: "red" }), /glow, blue, green, or purple/);
});
