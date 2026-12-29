// Herdr's tabs mod (0.1.18), with the tab label from label.js: a tab named after its agent
// shows the agent's live title, and its last title once the agent ends (kept in
// localStorage "titles" across restarts), else the folder.
import { View, div, svg, image } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, terminals, run, openOverlay, theme, window, shared, layout, settings, knownAgents, agents, checking, keys, nextCommand, props } from "herdr";
import { label, agentNames, remember, leadOf, endedAgents, loadTitles } from "./label.js";
import { hiddenTabs, pageTarget } from "./strip.js";
import { nextWaiting } from "./waiting.js";
import { current, findPanels, isDrawer, lightsPadding, isShown, pathTo, restore, showing, toggle } from "./panels.js";

// Agents people start, as the + menu last saw them on every machine.
const KNOWN = "new-menu.agents";
const TAB_GAP = 3;
const NEW_MENU = { mod: "new-menu", width: 250, height: 512 };
const ICONS_ONLY_BELOW = 460;

// The key bound to an action, as people write it ("Ctrl+Shift+S"), or "".
function shortcut(action) {
  const bound = keys().find(k => k.action === action)?.keys ?? "";
  return bound.split("-").map(part => part.charAt(0).toUpperCase() + part.slice(1)).join("+");
}

const enabledPanels = () => shared("workspace.panels") ?? ["files", "changes"];

const apply = (commands) => { for (const [name, args] of commands) run(name, args); };

// The side panel's Files or Changes: shown if it wasn't, else hidden.
const togglePanel = (mod) => apply(toggle(findPanels(layout()), mod));

export default class Tabs extends View {
  init(_props, cx) {
    this.pressed = null;
    this.known = [];
    if (!checking()) cx.spawn(async cx => {
      try { this.known = await knownAgents(); cx.notify(); } catch { this.known = []; }
    });
    this.scroll = ScrollHandle.new();
    try { this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}"); } catch { this.panels = {}; }
    if (!this.panels || typeof this.panels !== "object" || Array.isArray(this.panels)) this.panels = {};
    this.titles = loadTitles(localStorage.getItem("titles"));
    this.titlesDirty = false;
    // Titles change often while agents work: save at most every 2 s, never during a check.
    if (!checking()) cx.timer.every(2000, () => {
      if (!this.titlesDirty) return;
      this.titlesDirty = false;
      localStorage.setItem("titles", JSON.stringify(this.titles));
    });
    // Whether the strip keeps the active tab in view: until you scroll away, and again on the next switch.
    this.follow = true;
    this.widths = new Map();
    this.counters = 0;
    this.visited = [];
    this.shown = [];
    this.hidden = { left: 0, right: 0 };
    this.barWidth = 0;
    this.block = props()?.block;
    if (!checking()) cx.spawn(async cx => {
      for (;;) {
        let name;
        try { name = await nextCommand(); } catch { return; }
        cx.notify(); // Ends the loop of a copy a reload replaced, before it acts.
        this.command(name);
      }
    });
  }

  command(name) {
    if (name === "files" || name === "changes") { if (enabledPanels().includes(name)) togglePanel(name); }
    else if (name === "new") openOverlay({ ...NEW_MENU, kind: "dialog" });
    else if (name === "next-waiting") {
      const { next, visited } = nextWaiting(agents(), this.visited);
      this.visited = visited;
      if (next) run(next.pane ? "pane.focus" : "agent.focus", next.pane ? { pane: next.pane } : { terminal: next.address });
    }
  }

  reveal(index, cx) {
    this.scroll.scroll_to_item(index);
    this.measure(cx);
    cx.notify();
  }

  // The scroll position settles after layout: count the tabs out of view a moment after the last
  // change, and again after each new count, until it stays the same.
  measure(cx) {
    this.measuring?.cancel();
    this.measuring = cx.timer.after(30, cx => {
      this.measuring = null;
      const next = hiddenTabs(this.shown.map(id => this.widths.get(id) ?? 0), TAB_GAP, this.scroll.offset().x, this.scroll.viewport_size().width, this.hidden.left + this.hidden.right > 0 ? this.counters : 0);
      if (next.left === this.hidden.left && next.right === this.hidden.right) return;
      this.hidden = next;
      cx.notify();
      this.measure(cx);
    });
  }

  // The side panel is remembered per space: switching shows that space's choice
  // (closed if it never had one), and opening or closing it records it.
  syncPanel(space, panels, enabled) {
    if (!space || !isDrawer(panels)) return;
    const now = current(panels);
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!(first && !(space.id in this.panels))) {
        const stored = this.panels[space.id] ?? null, want = enabled.includes(stored) && panels[stored] ? stored : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          apply(restore(panels, want));
          return;
        }
      }
    }
    // Until the restore lands (or something else won), the old state isn't a choice.
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[space.id] === now) return;
    this.panels[space.id] = now;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  render(cx) {
    const t = theme();
    const space = spaces().find(p => p.active);
    const shown = space?.tabs ?? [];
    const active = shown.findIndex(tab => tab.active);
    const selected = shown[active]?.id;
    if (selected !== this.selected || active !== this.selectedIndex) {
      this.selected = selected;
      this.selectedIndex = active;
      this.follow = true;
      if (active >= 0) this.scroll.scroll_to_item(active);
    }
    this.shown = shown.map(tab => tab.id);
    const shape = `${this.shown}|${selected}`;
    if (shape !== this.shape) {
      this.shape = shape;
      for (const id of this.widths.keys()) if (!this.shown.includes(id)) this.widths.delete(id);
      this.measure(cx);
    }
    const stop = (_e, cx) => cx.stop_propagation();
    const button = (id, label, action) => div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", stop).on_click(action).child(label);
    // How many tabs are off that side; a click shows the next page of them.
    const page = side => {
      const count = this.hidden[side];
      return h_flex().id(`more-${side}`).h(22).px(7).flex_none().items_center().rounded(11).text_size(11.5).font_medium()
        .text_color(count ? t.muted : t.border).when(count > 0, el => el.bg(t.raised).hover(s => s.bg(t.hover).text_color(t.foreground))
          .tooltip(`${count} more ${count === 1 ? "tab" : "tabs"}`)
          .on_click((_e, cx) => { this.follow = false; this.reveal(pageTarget(side, this.hidden, shown.length), cx); }))
        .on_mouse_down("left", stop)
        .child(side === "left" ? `‹ ${count}` : `${count} ›`);
    };
    const names = agentNames([this.known, agents().map(a => a.program), ...Object.values(shared(KNOWN) ?? {})]);
    const all = panes();
    const ended = endedAgents(terminals());
    const titles = checking() ? this.titles : remember(this.titles, spaces(), all, names, ended);
    if (titles !== this.titles) {
      this.titles = titles;
      this.titlesDirty = true;
    }
    const item = (c, i) => {
      const lead = leadOf(c.id, all, ended);
      const program = lead?.program;
      const name = label(c, lead, names, titles[c.id], ended);
      return h_flex().id(`tab-${c.id}`).h(29).px(10).gap(7).rounded(7).items_center().flex_none().text_size(12.8)
        // A rename or status dot on this or an earlier tab can push the active one out.
        .on_size_change((size, cx) => {
          this.widths.set(c.id, size.width / settings().zoom);
          if (this.follow && i <= active) this.reveal(active, cx);
          else this.measure(cx);
        })
        .tooltip(shortcut(`tab.select:${i + 1}`) ? `${name}  ${shortcut(`tab.select:${i + 1}`)}` : name)
        .border(1).border_color(c.active ? t.border : t.chrome).bg(c.active ? t.raised : t.chrome).text_color(c.active ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover))
        .on_mouse_down("left", (e, cx) => { cx.stop_propagation(); this.pressed = i; if (e.click_count === 2) run("tab.rename", { id: c.id }); })
        .on_mouse_up("left", () => {
          const from = this.pressed; this.pressed = null;
          if (from !== null && from !== i) run("tab.move", { id: shown[from].id, index: space.tabs.findIndex(x => x.id === c.id) + 1 });
          else run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14)))
        .child(div().max_w(170).truncate().child(c.zoomed ? `${name} Z` : name))
        .when(c.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
        .when(c.status === "blocked" || c.status === "done", el => el.child(div().size(6).rounded(3).bg(t[c.status])))
        .when(c.active, el => el.child(div().id(`close-${c.id}`).text_color(t.dim).on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); }).child(svg("mods/pane/close.svg").size(12))));
    };
    const root = layout(), w = window();
    // Old saved rails and a dragged-narrow sidebar can be smaller than the window buttons.
    const own = pathTo(root, (n) => Boolean(this.block) && n.id === this.block) ?? pathTo(root, showing("glow-tabs"));
    const leftPadding = w?.platform === "macos" && w.titlebar === "none" && !w.fullscreen
      ? lightsPadding(root, own, settings().zoom)
      : 10;
    const panels = findPanels(root);
    const enabled = enabledPanels();
    this.syncPanel(space, panels, enabled);
    const panelButton = (id, label, icon) => {
      const on = isShown(panels[id]);
      const wide = this.barWidth === 0 || this.barWidth >= ICONS_ONLY_BELOW;
      return h_flex().id(`panel-${id}`).h(26).px(8).gap(5).flex_none().items_center().rounded(6)
        .text_size(12).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
        .tooltip([label, shortcut(`glow-tabs.${id}`)].filter(Boolean).join("  "))
        .on_click(() => togglePanel(id)).child(svg(icon).size(14)).when(wide, el => el.child(label));
    };
    return h_flex().size_full().min_w(0).px(10).pl(leftPadding)
      .on_size_change((size, cx) => { const width = size.width / settings().zoom; if (Math.abs(width - this.barWidth) > 1) { this.barWidth = width; cx.notify(); } }).gap(3).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .on_mouse_up("left", () => { this.pressed = null; })
      .child(h_flex().id("tab-scroll").flex_1().min_w(0).h_full().items_center().gap(TAB_GAP).overflow_x_scroll().track_scroll(this.scroll)
        // The strip scrolls by itself, sideways or with a plain wheel: this only notes that you took over.
        .on_scroll_wheel((_e, cx) => { if (this.hidden.left + this.hidden.right > 0) this.follow = false; this.measure(cx); })
        .on_size_change((_size, cx) => { if (this.follow && active >= 0) this.reveal(active, cx); else this.measure(cx); })
        .children(shown.map(item)))
      .when(this.hidden.left + this.hidden.right > 0, el => el.child(h_flex().flex_none().gap(TAB_GAP)
        .on_size_change((size, cx) => { this.counters = size.width / settings().zoom + TAB_GAP; this.measure(cx); })
        .child(page("left")).child(page("right"))))
      .child(button("tab-new", "+", () => openOverlay({ ...NEW_MENU, kind: "popup" })))
      .when(enabled.includes("files") && Boolean(panels.files), el => el.child(panelButton("files", "Files", "mods/files/file.svg")))
      .when(enabled.includes("changes") && Boolean(panels.changes), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))
      .when(w?.buttons, el => el.child(button("minimize", w.platform === "windows" ? svg("mods/glow-tabs/win-min.svg").size(16) : "−", () => run("window.minimize")))
        .child(button("maximize", w.platform === "windows" ? svg(`mods/glow-tabs/${w.maximized ? "win-restore" : "win-max"}.svg`).size(16) : "□", () => run("window.maximize")))
        .child(button("close-window", w.platform === "windows" ? svg("mods/glow-tabs/win-close.svg").size(16) : svg("mods/pane/close.svg").size(13), () => run("window.close"))));
  }
}
