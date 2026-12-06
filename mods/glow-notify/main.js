import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, agents, panes, appHome, exec, run, theme, window, checking } from "herdr";
import { notice, command } from "./notice.js";

const DOT = { error: "blocked", warning: "working", success: "done", info: "accent" };

export default class GlowNotify extends View {
  init(_props, cx) {
    this.p = props() ?? {};
    this.toast = false;
    if (checking()) return;
    if (window()?.platform !== "linux") { this.toast = true; return; }
    cx.spawn(async (cx) => {
      try {
        const [bin, args] = command(notice(this.p, agents(), panes(), appHome()));
        const r = await exec(bin, args, { timeout: 5000 });
        if (r.code !== 0) throw new Error(r.stderr.trim() || `exit ${r.code}`);
        closeOverlay(this.p.overlay);
      } catch (e) {
        console.error(`glow-notify: desktop notification failed, showing it here: ${e}`);
        this.toast = true;
        cx.notify();
      }
    });
  }

  render() {
    if (!this.toast) return div();
    const t = theme();
    const p = this.p;
    return h_flex().id("glow-notify").size_full().px(18).gap(12).items_center()
      .bg(t.popover).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click(() => {
        if (p.action?.name) run(p.action.name, p.action.args ?? {});
        closeOverlay(p.overlay);
      })
      .child(div().size(8).rounded(4).flex_none().bg(t[DOT[p.level] ?? "accent"]))
      .child(v_flex().flex_1().overflow_hidden()
        .child(div().truncate().font_semibold().text_size(13).text_color(t.foreground).child(p.title ?? ""))
        .when(Boolean(p.body), (el) => el.child(div().truncate().text_size(12).text_color(t.muted).child(String(p.body).split("\n", 1)[0]))));
  }
}
