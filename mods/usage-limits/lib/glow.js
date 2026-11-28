const HEX_COLOR = /^#[0-9a-f]{6}/i;
const CHANNEL_OFFSETS = [1, 3, 5];
const SRGB_KNEE = 0.04045;
const LINEAR_KNEE = 0.0031308;
const SRGB_SLOPE = 12.92;
const SRGB_GAMMA = 2.4;
const SRGB_OFFSET = 0.055;
const BYTE = 255;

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

const times = (matrix, v) => matrix.map((row) => row.reduce((sum, k, i) => sum + k * v[i], 0));
const toLinear = (c) => (c <= SRGB_KNEE ? c / SRGB_SLOPE : ((c + SRGB_OFFSET) / (1 + SRGB_OFFSET)) ** SRGB_GAMMA);
const toGamma = (c) => (c <= LINEAR_KNEE ? SRGB_SLOPE * c : (1 + SRGB_OFFSET) * c ** (1 / SRGB_GAMMA) - SRGB_OFFSET);
const clamp01 = (c) => Math.min(1, Math.max(0, c));
const toByteHex = (c) => Math.round(clamp01(toGamma(c)) * BYTE).toString(16).padStart(2, "0");

export const isHexColor = (c) => typeof c === "string" && HEX_COLOR.test(c);

function toLab(color) {
  const rgb = CHANNEL_OFFSETS.map((i) => toLinear(parseInt(color.slice(i, i + 2), 16) / BYTE));
  return times(LMS_TO_LAB, times(TO_LMS, rgb).map(Math.cbrt));
}

function fromLab(lab) {
  const rgb = times(LMS_TO_RGB, times(LAB_TO_LMS, lab).map((c) => c ** 3));
  return `#${rgb.map(toByteHex).join("")}`;
}

export function ramp(n, from, to) {
  if (!isHexColor(from) || !isHexColor(to)) return Array(n).fill(from);
  const [a, b] = [toLab(from), toLab(to)];
  const step = (i) => (n === 1 ? 0 : i / (n - 1));
  return Array.from({ length: n }, (_, i) => fromLab(a.map((v, k) => v + (b[k] - v) * step(i))));
}

export function cellCount(width, cellW, gap) {
  return Math.max(1, Math.floor((width + gap) / (cellW + gap)));
}

export function litCells(count, fill) {
  if (!Number.isFinite(fill) || fill <= 0) return 0;
  return Math.min(count, Math.max(1, Math.round(count * fill)));
}

export const DEFAULT_MONO = "JetBrains Mono";

export function withMono(theme, font) {
  return Object.create(theme, { mono: { value: String(font ?? DEFAULT_MONO) } });
}
