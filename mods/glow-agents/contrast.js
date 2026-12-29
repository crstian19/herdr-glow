// copied from shared/contrast.js: edit it there, then run node tools/shared.mjs
// A light theme can put accent or solid almost on the background: text in them is pulled
// towards the foreground until it reads.

const HEX = /^#[0-9a-f]{6}/i;
const STEPS = 5;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

function luminance(color) {
  const [r, g, b] = rgb(color).map((c) => linear(c / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

export function legible(color, background, ink, min = 2) {
  if (![color, background, ink].every((c) => HEX.test(c))) return color;
  const from = rgb(color);
  const to = rgb(ink);
  for (let step = 0; step < STEPS; step++) {
    const mixed = `#${from.map((v, i) => Math.round(v + ((to[i] - v) * step) / STEPS).toString(16).padStart(2, "0")).join("")}`;
    if (contrast(mixed, background) >= min) return step ? mixed : color;
  }
  return ink;
}

/** The two ends of the theme's gradient, accent then solid, readable on `background`. */
export const gradient = (t, background) => [t.accent, t.solid].map((c) => legible(c, background, t.foreground));
