// copied from shared/anim.js: edit it there, then run node tools/shared.mjs
// Crush's thinking animation (charmbracelet/crush internal/ui/anim, FSL-1.1-MIT: https://github.com/charmbracelet/crush/blob/main/LICENSE.md), drawn natively:
// cells cycling random runes over a fixed gradient at 20 fps, and its 400 ms ellipsis.
// Every cell animates with .frames(), so no timer redraws the window.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { settings } from "herdr";

const RUNES = [..."0123456789abcdefABCDEF~!@#$£€%^&*()+=_"];
export const ELLIPSIS = [".", "..", "...", ""];
export const mono = () => String(settings().font ?? "JetBrains Mono");

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function toLab(rgb) {
  const [r, g, b] = rgb.map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromLab([L, A, B]) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return `#${rgb.map((c) => Math.round(Math.min(1, Math.max(0, gam(c))) * 255).toString(16).padStart(2, "0")).join("")}`;
}
export function ramp(n, a, b) {
  if (!/^#[0-9a-f]{6}/i.test(a) || !/^#[0-9a-f]{6}/i.test(b)) return Array(n).fill(a);
  const [la, lb] = [toLab(hex(a)), toLab(hex(b))];
  return Array.from({ length: n }, (_, i) => fromLab(la.map((v, k) => v + (lb[k] - v) * (n === 1 ? 0 : i / (n - 1)))));
}

// Seeded per agent so each row scrambles differently but stays stable across redraws.
function rng(key) {
  let s = 2166136261;
  for (const ch of String(key)) s = Math.imul(s ^ ch.charCodeAt(0), 16777619) >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

// n cells, gradient from `a` (Charple: accent) to `b` (Dolly: solid), 10 prerendered frames at 50 ms.
export function scramble(key, n, a, b, size = 11) {
  const next = rng(key);
  return h_flex().flex_none().font_family(mono()).text_size(size).children(
    ramp(n, a, b).map((c) => div().text_color(c).frames(Array.from({ length: 10 }, () => RUNES[Math.floor(next() * RUNES.length)]), 50)));
}

export const ellipsis = (color) => div().flex_none().w(14).text_color(color).frames(ELLIPSIS, 400);
