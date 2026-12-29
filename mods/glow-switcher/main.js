// Go to an agent: every open agent of every space, the ones that need you first.
// 1-9 picks a row, typing filters, ↑/↓ and Enter go, Esc leaves.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { agents, closeOverlay, knownAgents, panes, props, run, shared, spaces, terminals, theme } from "herdr";
import { digitPick, openingOrder, rows, STATUS } from "./list.js";
import { agentNames, clean, endedAgents, label, leadOf } from "./label.js";

const KNOWN = "new-menu.agents";
const ROW_H = 34;

export default class Switcher extends View {
  init(_props, cx) {
    this.filter = "";
    this.at = 0;
    this.known = [];
    this.order = openingOrder(agents());
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: "1-9 to go, or type to filter…" });
    this.input.on("change", (_e, cx) => this.typed(cx));
    this.input.on("submit", () => this.go(this.rows()[this.at]));
    this.input.focus();
    // As Herdr's own popups do: a slow first open can lose the first one.
    cx.timer.after(600, () => this.input.focus());
    cx.spawn(async (cx) => {
      try { this.known = await knownAgents(); } catch { return; }
      cx.notify();
    });
  }

  rows() {
    const all = panes(), ended = endedAgents(terminals());
    const names = agentNames([this.known, agents().map((a) => a.program), ...Object.values(shared(KNOWN) ?? {})]);
    const tabs = new Map(spaces().flatMap((space) => space.tabs).map((tab) => [tab.id, tab]));
    const nameOf = (agent) => {
      const tab = tabs.get(agent.tab), lead = leadOf(agent.tab, all, ended);
      // Only the tab's first agent goes by the tab's name; the others by their own title.
      if (tab && lead?.terminal === agent.address && lead.program?.agent) return label(tab, lead, names, null, ended);
      return agent.pane_name || clean(agent.title) || agent.program?.name || agent.address;
    };
    return rows(agents(), this.filter, nameOf, this.order);
  }

  typed(cx) {
    const now = this.input.value(), list = this.rows();
    const pick = digitPick(this.filter, now, list.length);
    if (pick !== null) return this.go(list[pick]);
    this.filter = now;
    this.at = 0;
    this.scroll.scroll_to_item(0);
    cx.notify();
  }

  go(row) {
    if (!row) return;
    closeOverlay(props().overlay);
    if (row.agent.pane) run("pane.focus", { pane: row.agent.pane });
    else run("agent.focus", { terminal: row.agent.address });
  }

  move(step, count, cx) {
    if (!count) return;
    this.at = (this.at + step + count) % count;
    this.scroll.scroll_to_item(this.at);
    cx.notify();
  }

  row(t, row, i) {
    const { agent, name, space } = row;
    const { program } = agent;
    return h_flex().id(`go-${agent.address}`).h(ROW_H).px(10).gap(10).flex_none().items_center().rounded(7).cursor_pointer()
      .when(i === this.at, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click(() => this.go(row))
      .child(div().w(12).flex_none().text_size(11).text_color(t.dim).child(i < 9 && !this.filter ? String(i + 1) : ""))
      .child(div().size(14).flex_none().when(Boolean(program?.icon), (el) => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14))))
      .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).when(agent.focused, (el) => el.font_semibold()).child(name))
      .child(div().flex_none().max_w(160).truncate().text_size(11.5).text_color(t.dim).child(space))
      .child(div().w(66).flex_none().text_right().text_size(11.5).text_color(t[agent.status] ?? t.dim).child(STATUS[agent.status] ?? ""));
  }

  render() {
    const t = theme(), list = this.rows();
    this.at = Math.max(0, Math.min(this.at, list.length - 1));
    return v_flex().id("glow-switcher").track_focus(this.handle).size_full().min_h(0).p(14).gap(10).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        if (e.key === "escape") closeOverlay(props().overlay);
        else if (e.key === "down") this.move(1, list.length, cx);
        else if (e.key === "up") this.move(-1, list.length, cx);
        else return;
        cx.stop_propagation();
      })
      .child(h_flex().h(36).flex_none().px(10).items_center().rounded(9).border_1().border_color(t.accent).bg(t.background)
        .child(Input.new(this.input).flex_1().h_full().text_size(12.8).text_color(t.foreground)))
      .child(v_flex().id("glow-switcher-list").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll)
        .children(list.map((row, i) => this.row(t, row, i)))
        .when(!list.length, (el) => el.child(div().p(10).text_color(t.dim).child(this.filter ? "No agent matches." : "No agents open."))));
  }
}
