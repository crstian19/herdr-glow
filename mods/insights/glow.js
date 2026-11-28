// Glow palette: the heatmap and the model chart drawn from the Herdr theme's
// own colours, walking accent to solid in OKLab like the herdr-glow layout.
const HEX = /^#[0-9a-f]{6}/i;

const TO_LMS = [
  [0.4122214708, 0.5363325363, 0.0514459929],
  [0.2119034982, 0.6806995451, 0.1073969566],
  [0.0883024619, 0.2817188376, 0.6299787005],
];
const LMS_TO_LAB = [
  [0.2104542553, 0.793617785, -0.0040720468],
  [1.9779984951, -2.428592205, 0.4505937099],
  [0.0259040371, 0.7827717662, -0.808675766],
];
const LAB_TO_LMS = [
  [1, 0.3963377774, 0.2158037573],
  [1, -0.1055613458, -0.0638541728],
  [1, -0.0894841775, -1.291485548],
];
const LMS_TO_RGB = [
  [4.0767416621, -3.3077115913, 0.2309699292],
  [-1.2684380046, 2.6097574011, -0.3413193965],
  [-0.0041960863, -0.7034186147, 1.707614701],
];

const times = (m, v) => m.map((row) => row.reduce((sum, k, i) => sum + k * v[i], 0));
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const byte = (c) => Math.round(Math.min(1, Math.max(0, toGamma(c))) * 255).toString(16).padStart(2, "0");

export const isHex = (color) => typeof color === "string" && HEX.test(color);

function toLab(color) {
  const rgb = [1, 3, 5].map((i) => toLinear(Number.parseInt(color.slice(i, i + 2), 16) / 255));
  return times(LMS_TO_LAB, times(TO_LMS, rgb).map(Math.cbrt));
}

function fromLab(lab) {
  return `#${times(LMS_TO_RGB, times(LAB_TO_LMS, lab).map((c) => c ** 3)).map(byte).join("")}`;
}

/** `n` colours from `from` to `to` in OKLab; non-hex input repeats `from`. */
export function ramp(n, from, to) {
  if (!isHex(from) || !isHex(to)) return Array(n).fill(from);
  const [a, b] = [toLab(from), toLab(to)];
  return Array.from({ length: n }, (_, i) => fromLab(a.map((v, k) => v + (b[k] - v) * (n === 1 ? 0 : i / (n - 1)))));
}

/** Four heatmap levels: faint accent over the empty cell, accent, midpoint, solid. */
export function glowHeatColors(c) {
  const faint = ramp(3, c.muted, c.accent)[1];
  const middle = ramp(3, c.accent, c.primary)[1];
  return [faint, c.accent, middle, c.primary];
}

/** Model chart series in the theme's charmtone colours, with a dim "Other". */
export function glowChartColors(t, fallback, fallbackOther) {
  const series = [t?.accent, t?.solid, t?.ansi6, t?.done, t?.ansi11, t?.blocked, t?.ansi9];
  if (!series.every(isHex)) return { series: fallback, other: fallbackOther };
  return { series, other: isHex(t.ansi12) ? t.ansi12 : t.dim };
}
