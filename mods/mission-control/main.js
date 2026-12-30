// Mission control: goal, what waits on you, tasks and pull requests of the focused agent.
// `props().part`: none is the panel, "strip" the panel as columns, "status" one line.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { agents, appHome, closeOverlay, exec, focused, keys, layout, nextCommand, props, readTextFile, run, terminals, theme, window } from "herdr";
import { bundle, READER_FILES } from "./reader/bundle.js";
import { fetchState } from "./fetch.js";
import { clock, findBlock, isWebLink, keyAction, locate, onScreen, parseMission, sections, shortcut, summaryLine } from "./view.js";

const MOD = "mission-control";
const REFRESH_MS = 3000;
const CLOCK_MS = 30_000;
const EMPTY = "Nothing tracked for this agent yet. The panel follows the agent you focus.";

const STATUS = {
  working: { label: "Working", color: "working" },
  asking: { label: "Needs you", color: "blocked" },
  idle: { label: "Idle", color: "idle" },
  ended: { label: "Ended", color: "dim" },
};

const openLink = (url) => {
  if (isWebLink(url)) exec(window()?.platform === "macos" ? "open" : "xdg-open", [url]).catch(() => null);
};

let bundled = null;
async function readerSource() {
  if (!bundled) {
    const files = await Promise.all(READER_FILES.map((name) => readTextFile(`${appHome()}/mods/mission-control/reader/${name}.mjs`)));
    bundled = bundle(files);
  }
  return bundled;
}

const part = () => props()?.part ?? "";
const overlay = () => props()?.overlay ?? null;
const ownBlock = () => (overlay() ? null : (props()?.block ?? findBlock(layout(), MOD, (other) => other === part())));

/** Gives the keyboard back to the pane it came from. */
function focusPane() {
  const pane = focused()?.pane;
  if (pane) run("pane.focus", { pane });
  else run("pane.go", { direction: "left" });
}

function row(t, { mark, color, text, detail, note, strong = false, url }, index, selected) {
  return h_flex().id(`mission-row-${index}`).items_start().flex_none().gap(8).px(6).py(3).mx(-6).rounded(6).text_size(12.5)
    .when(selected, (el) => el.bg(t.selected))
    .when(Boolean(url), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => openLink(url)))
    .child(div().w(10).flex_none().text_color(t[color]).child(mark))
    .child(v_flex().flex_1().min_w(0).gap(1)
      .child(h_flex().items_start().gap(8)
        .child(div().flex_1().min_w(0).text_color(url ? t.accent : strong ? t.foreground : t.muted).when(Boolean(detail), (el) => el.font_semibold()).child(text))
        .when(Boolean(note), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(note))))
      .when(Boolean(detail), (el) => el.child(div().text_size(12).text_color(t.muted).child(detail))));
}

const heading = (t, { title, color }) => div().flex_none().pt(12).pb(3).text_size(11).font_semibold().text_color(t[color]).child(title);

function progressBar(t, { closed, total }) {
  return h_flex().items_center().gap(8)
    .child(h_flex().flex_1().h(4).rounded(2).bg(t.border)
      .child(div().h(4).rounded(2).bg(t.accent).w(`${(100 * closed) / total}%`)))
    .child(div().flex_none().text_size(11).text_color(t.dim).child(`${closed}/${total}`));
}

function summary(t, mission, now) {
  const quiet = (text) => div().text_size(12).text_color(t.muted).child(text);
  return v_flex().flex_none().gap(8)
    .child(div().text_size(14).font_semibold().text_color(t.foreground).child(mission.goal || "No goal yet"))
    .children([
      mission.recap ? quiet(mission.recap) : null,
      mission.latest ? quiet(`Last asked ${clock(mission.latest.at, now)}: ${mission.latest.text}`) : null,
      mission.progress.total ? progressBar(t, mission.progress) : null,
    ].filter(Boolean))
    .child(div().text_size(11).text_color(t.dim).child(`Updated ${clock(mission.updatedAt, now)}`));
}

export default class MissionControl extends View {
  init(_props, cx) {
    Object.assign(this, { address: null, raw: null, mission: null, problem: null, reading: false, at: 0, links: [], places: [], keyboard: false });
    this.scrolls = Array.from({ length: 6 }, () => ScrollHandle.new());
    this.handle = cx.focus_handle();
    cx.timer.every(REFRESH_MS, (cx) => this.refresh(cx));
    cx.timer.every(CLOCK_MS, (cx) => cx.notify());
    this.refresh(cx);
    if (part() === "status") return;
    if (overlay()) {
      this.keyboard = true;
      this.handle.focus();
      // A slow first open can lose the first one.
      cx.timer.after(600, () => this.handle.focus());
    }
    // pane.go gives the panel the keyboard with this command.
    cx.spawn(async (cx) => {
      for (;;) {
        if ((await nextCommand()) !== "focus") continue;
        this.keyboard = true;
        this.handle.focus();
        cx.notify();
      }
    });
  }

  key(event, cx) {
    const { control, alt, platform } = event.modifiers;
    if (control || alt || platform) return;
    const action = keyAction(event.key, { at: this.at, links: this.links });
    if (!action) return;
    cx.stop_propagation();
    if (action.type === "select") {
      this.at = action.to;
      // From the first row the goal above it comes back too.
      const [column, item] = this.places[action.to] ?? [0, 0];
      this.scrolls[column].scroll_to_item(action.to === 0 ? 0 : item);
      cx.notify();
    } else if (action.type === "open") openLink(action.url);
    else this.dismiss(action.type);
  }

  // "leave" gives the keyboard back, "hide" also takes the panel away; a popup does both by closing.
  dismiss(type) {
    if (overlay()) return closeOverlay(overlay());
    const block = ownBlock();
    // Hiding it with the keyboard in it would leave the keys nowhere.
    if (type === "leave" || this.handle.is_focused()) {
      this.keyboard = false;
      focusPane();
    }
    if (type === "hide" && block) run("layout.hide", { id: block });
  }

  // A focused shell or file panel keeps the last agent on screen; a sub-agent shows itself.
  follow() {
    const address = onScreen(focused(), layout());
    const isAgent = agents().some((agent) => agent.address === address) || terminals().some((t) => t.address === address && t.program?.agent);
    return isAgent ? address : this.address;
  }

  refresh(cx) {
    // Hidden, it reads only once: enough to have something to show when the window comes back.
    if (window()?.visible === false && this.raw !== null) return;
    if (this.keyboard && !this.handle.is_focused()) {
      this.keyboard = false; // Left with another key or a click elsewhere.
      cx.notify();
    }
    const address = this.follow();
    if (address !== this.address) {
      Object.assign(this, { address, raw: null, mission: null, problem: null, at: 0 });
      cx.notify();
    }
    const place = locate(address);
    if (!place || this.reading) return;
    this.reading = true;
    cx.spawn(async (cx) => {
      let found = null;
      try {
        found = await fetchState(exec, place, { script: `${appHome()}/mods/mission-control/reader/main.mjs`, source: readerSource });
      } finally {
        this.reading = false;
      }
      if (address !== this.address) return this.refresh(cx); // The focus moved on meanwhile.
      if (!found || (found.raw === this.raw && (found.problem ?? null) === this.problem)) return;
      Object.assign(this, { raw: found.raw, problem: found.problem ?? null, mission: parseMission(found.raw) });
      cx.notify();
    });
  }

  header(t) {
    const { mission } = this;
    const status = STATUS[mission?.status] ?? STATUS.idle;
    const block = ownBlock();
    const tip = overlay() ? "Close  Esc" : ["Hide", shortcut(keys(), `layout.toggle:${block}`)].filter(Boolean).join("  ");
    return h_flex().h(30).px(12).flex_none().items_center().gap(8).border_b(1).border_color(t.border).text_size(12)
      .child(div().flex_1().min_w(0).truncate().font_semibold().text_color(t.foreground).child("Mission control"))
      .when(Boolean(mission?.agent), (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child(mission.agent)))
      .when(Boolean(mission), (el) => el.child(div().flex_none().text_size(11).text_color(t[status.color]).child(status.label)))
      .when(Boolean(block || overlay()), (el) => el.child(div().id("mission-hide").size(20).flex_none().flex().items_center().justify_center().rounded(5).text_color(t.dim)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(tip)
        .on_click(() => this.dismiss("hide")).child("×")));
  }

  // One column that scrolls, or in a low strip one per section side by side.
  body(t, mission) {
    const now = Date.now();
    const groups = sections(mission, now);
    const strip = part() === "strip";
    this.links = [];
    this.places = [];
    const items = groups.map((group, g) => group.rows.map((entry, r) => {
      const index = this.links.push(entry.url ?? null) - 1;
      // Child 0 of the one column is the goal; a strip's column starts with its title.
      const before = groups.slice(0, g).reduce((sum, other) => sum + other.rows.length + 1, 0);
      this.places.push(strip ? [g + 1, r + 1] : [0, before + r + 2]);
      return row(t, entry, index, this.keyboard && index === this.at);
    }));
    this.at = Math.max(0, Math.min(this.at, this.links.length - 1));
    const column = (id, i) => v_flex().id(id).min_h(0).min_w(0).overflow_y_scrollbar().track_scroll(this.scrolls[i]).p(12);
    if (!strip) {
      return column("mission-body", 0).flex_1().child(summary(t, mission, now))
        .children(groups.flatMap((group, g) => [heading(t, group), ...items[g]]));
    }
    return h_flex().flex_1().min_h(0).items_stretch()
      .child(column("mission-col-0", 0).flex_1().child(summary(t, mission, now)))
      .children(groups.map((group, g) => column(`mission-col-${g + 1}`, g + 1).flex_1().child(heading(t, group)).children(items[g])));
  }

  statusLine(t) {
    const pieces = summaryLine(this.mission);
    return h_flex().id("mission-status").size_full().px(8).gap(6).items_center().justify_center().text_size(11.5)
      .bg(t.chrome).border_t(1).border_color(t.border)
      .when(pieces.length > 0, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => {
        const panel = findBlock(layout(), MOD, (other) => other !== "status");
        if (panel) run("layout.toggle", { id: panel });
        else run("mod.open", { name: MOD });
      }))
      .children(pieces.flatMap((piece, i) => [
        ...(i ? [div().text_color(t.dim).child("·")] : []),
        div().flex_none().text_color(t[piece.color]).child(piece.text),
      ]));
  }

  render() {
    const t = theme();
    if (part() === "status") return this.statusLine(t);
    const { mission } = this;
    if (!mission) Object.assign(this, { links: [], places: [] });
    return v_flex().id("mission-control").track_focus(this.handle).on_key_down((event, cx) => this.key(event, cx))
      // A click here must not take the keyboard from the terminal you were typing in.
      .on_mouse_up("left", () => { if (!overlay() && this.handle.is_focused()) this.dismiss("leave"); })
      .size_full().min_h(0).bg(t.background).border(1).border_color(t.border).focus((el) => el.border_color(t.accent)).rounded(10).overflow_hidden()
      .child(this.header(t))
      .child(mission ? this.body(t, mission) : div().p(12).text_size(12.5).text_color(t.dim).child(this.problem ?? EMPTY));
  }
}
