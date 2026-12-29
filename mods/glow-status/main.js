// herdr's workspace-status split in two so other blocks can sit between its
// halves: role "items" draws the machine, branch and agent count; role "hint"
// draws the command palette key. Each copy sizes its own layout block to its
// content (layout.resize on props.block), because layouts only size by px or
// weight. Derived from Herdr's shipped workspace-status mod.
import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, agents, theme, run, window, keys, props, settings, layout } from "herdr";
import { sizedByWidth } from "./fit.js";

const PAD = 14;
const SLACK_PX = 1;

export default class GlowStatus extends View {
  init() {
    this.fitted = 0;
  }

  // The palette key as actually bound, as workspace-status shows it.
  hint() {
    const mac = window()?.platform === "macos";
    const mod = { cmd: mac ? "⌘" : "Ctrl+", ctrl: mac ? "⌃" : "Ctrl+", shift: mac ? "⇧" : "Shift+", alt: mac ? "⌥" : "Alt+", option: mac ? "⌥" : "Alt+" };
    const b = keys().find((k) => k.section === "global" && k.action === "app.palette");
    const parts = b && b.keys.endsWith("--") ? [...b.keys.slice(0, -2).split("-"), "-"] : b?.keys.split("-");
    const key = parts && parts.map((p) => mod[p.toLowerCase()] ?? p.toUpperCase()).join("");
    return key ? `${key}  commands` : "commands";
  }

  // Resize this copy's block to its content; skip sub-pixel jitter so a
  // resize never feeds another one. Measured sizes include the window zoom,
  // layout px do not.
  fit(size) {
    const block = props()?.block;
    if (typeof block !== "string" || !block || !sizedByWidth(layout(), block)) return;
    const zoom = Number(settings()?.zoom) || 1;
    const want = Math.ceil(size.width / zoom) + PAD * 2;
    if (Math.abs(want - this.fitted) <= SLACK_PX) return;
    this.fitted = want;
    run("layout.resize", { id: block, px: want });
  }

  items(t) {
    const space = spaces().find((s) => s.active);
    const list = agents();
    const needs = list.filter((a) => a.status === "blocked").length;
    const label = (icon, text) => h_flex().gap(6).items_center().child(svg(`mods/workspace-chrome/${icon}.svg`).size(13)).child(text);
    return [
      label(space?.machine ? "server" : "monitor", space?.machine ?? "This computer"),
      ...(space?.branch ? [label("branch", space.branch)] : []),
      h_flex().gap(6).items_center().child(div().size(6).rounded(3).bg(t.dim)).child(`${list.length} ${list.length === 1 ? "agent" : "agents"}`)
        .when(needs > 0, (el) => el.child(div().text_color(t.blocked).child(`· ${needs} ${needs === 1 ? "needs" : "need"} you`))),
    ];
  }

  render() {
    const t = theme();
    const hint = props()?.role === "hint";
    const content = h_flex().flex_none().gap(16).items_center().on_size_change((size) => this.fit(size))
      .children(hint ? [div().id("palette").text_color(t.dim).on_click(() => run("app.palette")).child(this.hint())] : this.items(t));
    return h_flex().size_full().min_w(0).px(PAD).items_center().when(hint, (el) => el.justify_end()).overflow_hidden()
      .bg(t.chrome).border_t(1).border_color(t.border).text_size(11.8).text_color(t.muted)
      .child(content);
  }
}
