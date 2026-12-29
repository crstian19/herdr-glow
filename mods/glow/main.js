// Herdr Glow: the sidebar logo and the one-line header.
// props.role: "logo" (sidebar top) or "header" (bar above the tabs).
// logo.png is "herdr" in the FIGlet font Future (Sam Hocevar, WTFPL), drawn in JetBrains Mono
// with the charmtone gradient Dolly #FF60FF → Charple #6B50FF. It's a picture because one text
// element per character leaves gaps between the box-drawing glyphs.
import { View, div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, spaces, theme, settings, props } from "herdr";
import { gradient } from "./contrast.js";
import { LOGO, headerShowsPlace, logoIsMark } from "./fit.js";

const mono = () => String(settings().font ?? "JetBrains Mono");

// Blend two #rrggbb colours in OKLab, n steps, so the middle of the gradient stays bright.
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
  return "#" + rgb.map((c) => Math.round(Math.min(1, Math.max(0, gam(c))) * 255).toString(16).padStart(2, "0")).join("");
}
function ramp(n, a, b) {
  if (!/^#[0-9a-f]{6}/i.test(a) || !/^#[0-9a-f]{6}/i.test(b)) return Array(n).fill(a);
  const [la, lb] = [toLab(hex(a)), toLab(hex(b))];
  return Array.from({ length: n }, (_, i) => fromLab(la.map((v, k) => v + (lb[k] - v) * (n === 1 ? 0 : i / (n - 1)))));
}

// Text where each character takes the next colour of the gradient.
function gradText(text, a, b) {
  const chars = [...text];
  const colors = ramp(chars.length, a, b);
  return h_flex().flex_none().font_weight(700).children(chars.map((ch, i) => div().text_color(colors[i]).child(ch)));
}

export default class HerdrGlow extends View {
  init() {
    this.width = 0;
    this.height = 0;
  }

  measured(size, cx) {
    if (Math.abs(size.width - this.width) <= 1 && Math.abs(size.height - this.height) <= 1) return;
    this.width = size.width;
    this.height = size.height;
    cx.notify();
  }

  render() {
    return props()?.role === "logo" ? this.logo() : this.header();
  }

  logo() {
    const t = theme();
    const root = v_flex().id("glow-logo").size_full().justify_center().overflow_hidden()
      .on_size_change((size, cx) => this.measured(size, cx));
    // Folded sidebar or a low block: just an H in the gradient.
    const [accent, solid] = gradient(t, t.chrome);
    if (logoIsMark(this)) return root.items_center().font_family(mono()).text_size(20).child(gradText("H", solid, accent));
    return root.px(16).child(image("mods/glow/logo.png").w(LOGO.w).h(LOGO.h));
  }

  // "HERDR ━━━━━ space • branch • agents": the heavy line echoes the logo's strokes.
  header() {
    const t = theme();
    const list = agents();
    const blocked = list.filter((a) => a.status === "blocked").length;
    const space = spaces().find((s) => s.active);
    const dot = () => div().flex_none().text_color(t.dim).child(" • ");
    const [accent, solid] = gradient(t, t.chrome);
    const place = headerShowsPlace(this.width);
    return h_flex().id("glow-header").size_full().items_center().px(12).bg(t.chrome).overflow_hidden()
      .font_family(mono()).text_size(12)
      .on_size_change((size, cx) => this.measured(size, cx))
      .child(gradText("HERDR", solid, accent))
      .child(div().flex_1().min_w(24).mx(8).whitespace_nowrap().overflow_hidden().text_color(t.accent).child("━".repeat(400)))
      .child(h_flex().flex_none().items_center().text_color(t.dim)
        .when(place, (el) => el.child(div().max_w(200).truncate().child(space?.name ?? "")))
        .when(place && Boolean(space?.branch), (el) => el.child(dot()).child(div().max_w(200).truncate().child(space.branch)))
        .when(place, (el) => el.child(dot()))
        .child(div().child(`${list.length} ${list.length === 1 ? "agent" : "agents"}`))
        .when(blocked > 0, (el) => el.child(dot()).child(div().text_color(t.blocked).child(`${blocked} need${blocked === 1 ? "s" : ""} you`))));
  }
}
