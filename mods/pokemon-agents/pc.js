// The Pokémon PC: a dialog with every Pokémon you have, the Pokédex, the medals, the achievements
// and the numbers. main.js opens it with props { pc: true, uid?, tab? }; it draws what the strip saves.
import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, theme, props, run, shared, setShared, closeOverlay, checking, pickFolder } from "herdr";
import { NAMES, nameOf, dexNo } from "./names.js";
import { MEDAL_TURNS, REGIONS, isLegend, lineOf, speciesIn, typesOf } from "./dex.js";
import { BALLS, ballFor } from "./balls.js";
import * as P from "./progress.js";
import * as S from "./summary.js";
import { ensureBall, ensureEgg, ensureFront, ensureIcons, ensureMedal, iconPath, FRONT } from "./sprites.js";
import { CONFIG, FILE, cloud, syncCloud, syncFolder } from "./cloud.js";
import { GITHUB_KEY, commit, game, tagOf, tabsById } from "./game.js";

export const PC_SIZE = { width: 1080, height: 720 };
const TABS = [["box", "PC"], ["dex", "Pokédex"], ["medals", "Medals"], ["goals", "Achievements"], ["stats", "Stats"], ["settings", "Settings"]];
const CLEAR = "#00000000";
const UNSEEN = 0.13;
const RETRY = 60000;

export function initPc(v, cx) {
  const p = props() ?? {};
  Object.assign(v, { tab: p.tab ?? "box", uid: p.uid ?? null, sort: "recent", gen: 1, icons: false, art: {}, giving: false });
  if (checking()) return;
  cx.spawn(async (cx) => { try { await ensureIcons(); v.icons = true; } catch {} cx.notify(); });
  cx.timer.every(1000, (cx) => { if (shared(P.SAVE_KEY) !== v.drawn || (v.tab === "settings" && JSON.stringify(cloud) !== v.cloud)) cx.notify(); });
}

// A picture made on first use; null until it's there. A failed one is tried again after a minute.
function art(v, cx, key, make) {
  const cur = v.art[key];
  if (typeof cur === "string") return cur;
  if (!(cur?.at > Date.now() - RETRY) && !checking()) {
    v.art[key] = { at: Infinity };
    cx.spawn(async (cx) => {
      try { v.art[key] = await make(); } catch { v.art[key] = { at: Date.now() }; }
      cx.notify();
    });
  }
  return null;
}

const text = (s, size, color) => div().text_size(size).text_color(color).child(String(s));
const label = (t, s) => text(s, 10.5, t.dim);
const card = (t) => v_flex().min_w(0).p(14).gap(10).rounded(10).bg(t.canvas ?? t.background).border_1().border_color(t.border);
const cardTitle = (t, title, note) => h_flex().w_full().items_center().justify_between().gap(8)
  .child(div().text_size(13).font_semibold().text_color(t.foreground).child(title))
  .when(!!note, (el) => el.child(div().min_w(0).truncate().text_size(11).text_color(t.muted).child(note)));

function bar(t, part, color = t.accent, h = 5) {
  const pct = Math.max(0, Math.min(1, part)) * 100;
  return div().w_full().h(h).rounded(h / 2).overflow_hidden().bg(t.raised)
    .child(div().h(h).rounded(h / 2).w(`${pct}%`).bg(color));
}

function chip(t, id, name, on, click) {
  return div().id(id).px(10).h(26).flex_none().flex().items_center().rounded(6).text_size(11.5).cursor_pointer()
    .bg(on ? t.selected : CLEAR).text_color(on ? t.foreground : t.muted)
    .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
    .on_click((_e, cx) => { click(cx); cx.notify(); })
    .child(name);
}

const icon = (v, id, w = 80, h = 60) => (v.icons ? image(iconPath(id)).w(w).h(h).flex_none() : div().w(w).h(h).flex_none());
const typePill = (type) => div().px(8).h(18).flex().items_center().rounded(4).bg(type.color).text_size(10).font_semibold().text_color("#ffffff").child(type.name);
const starred = (m) => `${m.shiny ? "★ " : ""}${nameOf(m.id)}`;

// ---- PC -------------------------------------------------------------------------

function monCell(v, t, { uid, mon, pane }, status) {
  const on = uid === v.uid;
  return v_flex().id(`mon-${uid}`).relative().w(88).h(94).flex_none().items_center().justify_center().rounded(8)
    .border_1().border_color(on ? t.accent : CLEAR).bg(on ? t.selected : CLEAR).cursor_pointer()
    .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
    .on_click((_e, cx) => { v.uid = uid; v.giving = false; cx.notify(); })
    .child(icon(v, mon.id, 72, 54))
    .child(div().w_full().px(3).text_center().truncate().text_size(10.5).text_color(mon.shiny ? t.solid : t.foreground).child(starred(mon)))
    .child(text(`Lv ${P.levelOf(mon.xp)}`, 10, t.muted))
    .when(!!pane, (el) => el.child(div().absolute().top(6).right(8).size(7).rounded_full().bg(t[status] ?? t.idle)));
}

const fact = (t, name, value) => v_flex().w(94).flex_none().gap(2).child(label(t, name))
  .child(div().truncate().text_size(12).text_color(t.foreground).child(String(value)));

function evolutionLine(v, t, save, mon) {
  const stages = lineOf(mon.id);
  if (stages.length < 2) return label(t, "It doesn't evolve.");
  const own = new Set([mon.id, mon.met.id, ...(mon.past ?? []).map((p) => p.id)]);
  const stage = (list, i) => h_flex().items_center().gap(4)
    .when(i > 0, (el) => el.child(v_flex().items_center().child(text("→", 12, t.dim)).child(text(`Lv ${list[0].level}`, 9.5, t.dim))))
    .child(h_flex().flex_wrap().max_w(list.length > 1 ? 160 : 60).children(list.map(({ id }) => div()
      .id(`line-${id}`).opacity(own.has(id) ? 1 : save.dex[id] ? 0.55 : UNSEEN).tooltip(save.dex[id] ? nameOf(id) : "???").child(icon(v, id, 48, 36)))));
  return h_flex().w_full().flex_wrap().items_center().gap(4).children(stages.map(stage));
}

function waitingText(save, uid, mon) {
  if (P.isAway(save, uid, Date.now())) return "Out with an agent on another computer.";
  if (!P.wants(save, mon.id)) return "In the box: its generation is off in Settings.";
  return P.isResting(mon) ? "Resting in the box. It only comes out if you ask it to." : "Waiting in the box for your next agent.";
}

function details(v, t, cx, save, entry, list) {
  const { uid, mon, pane } = entry;
  const now = Date.now();
  const { level, part, left } = P.levelProgress(mon.xp);
  const nature = P.personalityOf(mon);
  const front = art(v, cx, `front-${mon.id}-${!!mon.shiny}`, () => ensureFront(mon.id, !!mon.shiny));
  const kind = ballFor(uid, mon);
  const ball = art(v, cx, `ball-${kind}`, async () => (await ensureBall(kind)).still);
  const agent = pane && list.find((a) => a.pane === pane);
  const tabs = tabsById();
  const others = list.filter((a) => a.pane && a.pane !== pane && save.panes[a.pane]);
  const button = (id, name, click) => div().id(id).px(12).h(28).flex().items_center().rounded(7).text_size(11.5).cursor_pointer()
    .bg(t.raised).border_1().border_color(t.border).text_color(t.foreground).hover((s) => s.bg(t.hover)).on_click((_e, cx) => click(cx)).child(name);
  return v_flex().id("details").w(330).h_full().flex_none().min_h(0).overflow_y_scrollbar().pr(6).gap(12)
    .child(div().relative().w_full().h(FRONT).flex_none().rounded(10).bg(t.canvas ?? t.background).border_1().border_color(t.border)
      .flex().items_center().justify_center()
      .child(front ? image(front).w(FRONT).h(FRONT) : div())
      .child(div().absolute().top(10).left(12).text_size(11).text_color(t.dim).child(dexNo(mon.id)))
      .when(!!ball, (el) => el.child(div().id("ball").absolute().bottom(2).right(2).tooltip(BALLS[kind]).child(image(ball).size(45))))
      .when(!!mon.shiny, (el) => el.child(div().absolute().top(10).right(12).text_size(12).text_color(t.solid).child("★ Shiny"))))
    .child(h_flex().w_full().items_center().justify_between().gap(8)
      .child(div().min_w(0).truncate().text_size(18).font_semibold().text_color(t.foreground).child(nameOf(mon.id)))
      .child(h_flex().flex_none().gap(4).children(typesOf(mon.id).map(typePill))))
    .child(v_flex().w_full().gap(5)
      .child(h_flex().w_full().justify_between()
        .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child(`Lv ${level}`))
        .child(label(t, left ? `${left} turn${left === 1 ? "" : "s"} to Lv ${level + 1}` : "Top level")))
      .child(bar(t, part, t.solid, 6)))
    .when(!v.giving, (el) => el
      .child(h_flex().w_full().flex_wrap().gap(10)
        .child(fact(t, "Turns", S.thousands(mon.xp)))
        .child(fact(t, "Time working", S.duration(mon.ms)))
        .child(fact(t, "Longest turn", S.duration(mon.longest)))
        .child(fact(t, "Night turns", mon.habits?.night ?? 0))
        .child(fact(t, "Sub-agent turns", mon.habits?.sub ?? 0))
        .child(fact(t, "Last turn", mon.last ? S.ago(mon.last, now) : "—")))
      .child(v_flex().w_full().gap(3).child(label(t, "Personality"))
        .child(text(nature ? `${nature}: ${P.PERSONALITIES[nature]}` : "Still getting to know it", 12, t.foreground)))
      .child(v_flex().w_full().gap(3).child(label(t, "Origin"))
        .child(text(`${S.originOf(mon)} on ${S.dateOf(mon.met.at)}${mon.met.id === mon.id ? "" : `, as ${nameOf(mon.met.id)}`} · ${S.regionOf(mon.id)} · ${BALLS[kind]}`, 12, t.foreground)))
      .child(v_flex().w_full().gap(4).child(label(t, "Evolution")).child(evolutionLine(v, t, save, mon))))
    .child(v_flex().w_full().gap(8)
      .child(text(agent ? `Working on: ${tagOf(agent, tabs)}` : waitingText(save, uid, mon), 11.5, t.muted))
      .child(h_flex().flex_wrap().gap(6)
        .when(!!agent, (el) => el.child(button("go", "Go to its agent", () => { closeOverlay(props().overlay); run("pane.focus", { pane }); })))
        .when(others.length > 0, (el) => el.child(button("give", v.giving ? "Cancel" : agent ? "Swap with…" : "Give to an agent…", (cx) => { v.giving = !v.giving; cx.notify(); })))))
    .when(v.giving, (el) => el.child(v_flex().w_full().gap(2).children(others.map((a) => h_flex()
        .id(`to-${a.pane}`).w_full().h(32).px(6).gap(6).items_center().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => {
          const next = game();
          if (next) { P.assignTo(next, a.pane, uid, Date.now()); commit(next); }
          v.giving = false;
          cx.notify();
        })
        .child(icon(v, save.mons[save.panes[a.pane]].id, 36, 27))
        .child(div().min_w(0).flex_1().truncate().text_size(11.5).text_color(t.foreground).child(tagOf(a, tabs)))))));
}

function boxTab(v, t, cx, save) {
  const { team, box } = S.roster(save, v.sort);
  const list = agents();
  const status = Object.fromEntries(list.map((a) => [a.pane, a.status]));
  const entry = [...team, ...box].find((m) => m.uid === v.uid)
    ?? team.find((m) => list.find((a) => a.pane === m.pane)?.focused) ?? team[0] ?? box[0];
  if (!entry) return text("No Pokémon yet. Start an agent and one will join you.", 12.5, t.muted);
  v.uid = entry.uid;
  const grid = (items) => h_flex().w_full().flex_wrap().gap(4).children(items.map((m) => monCell(v, t, m, status[m.pane])));
  return h_flex().size_full().min_h(0).items_start().gap(16)
    .child(details(v, t, cx, save, entry, list))
    .child(v_flex().id("boxes").flex_1().min_w(0).h_full().overflow_y_scrollbar().gap(12)
      .child(cardTitle(t, "With your agents", `${team.length}`))
      .child(grid(team))
      .child(h_flex().w_full().items_center().justify_between()
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child(`In the box · ${box.length}`))
        .child(h_flex().gap(2).children(S.SORT_LABELS.map(([key, name]) => chip(t, `sort-${key}`, name, v.sort === key, () => { v.sort = key; })))))
      .child(box.length ? grid(box) : text("Empty. When you close an agent, its Pokémon waits here with its level.", 12, t.muted)));
}

// ---- Pokédex ----------------------------------------------------------------------

function dexTab(v, t, save) {
  const regions = S.dexByRegion(save).filter((r) => P.wantsGen(save, r.gen));
  const now = regions.find((r) => r.gen === v.gen) ?? regions[0];
  v.gen = now.gen;
  const mine = new Map(Object.entries(save.mons).sort((a, b) => a[1].xp - b[1].xp).map(([uid, m]) => [m.id, uid]));
  const seen = regions.reduce((n, r) => n + r.seen, 0);
  return v_flex().size_full().min_h(0).gap(12)
    .child(h_flex().w_full().flex_wrap().gap(4).children(regions.map((r) => chip(t, `gen-${r.gen}`, `${r.name} ${r.seen}/${r.total}`, r.gen === v.gen, () => { v.gen = r.gen; }))))
    .child(v_flex().w_full().gap(6)
      .child(text(`${now.name}: ${now.seen} of ${now.total} · ${seen} of ${regions.reduce((n, r) => n + r.total, 0)} in all`, 11.5, t.muted))
      .child(bar(t, now.seen / now.total, t.solid)))
    .child(div().id(`dex-${v.gen}`).flex_1().min_h(0).overflow_y_scrollbar().child(h_flex().flex_wrap().gap(4)
      .children(speciesIn(v.gen).map((id) => {
        const known = save.dex[id];
        const uid = mine.get(id);
        return v_flex().id(`sp-${id}`).w(92).h(92).flex_none().items_center().justify_center().rounded(8)
          .when(!!uid, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { v.uid = uid; v.tab = "box"; cx.notify(); }))
          .when(!!known, (el) => el.tooltip(`First met ${S.dateOf(known.at)}${known.shiny ? " · ★ shiny" : ""}${uid ? "\nClick to see yours" : ""}`))
          .child(div().opacity(known ? 1 : UNSEEN).child(icon(v, id, 72, 54)))
          .child(text(dexNo(id), 9.5, t.dim))
          .child(div().w_full().px(3).text_center().truncate().text_size(10.5).text_color(known ? t.foreground : t.dim)
            .child(known ? `${known.shiny ? "★ " : ""}${NAMES[id - 1]}` : isLegend(id) ? "Legendary" : "???"));
      }))));
}

// ---- medals -----------------------------------------------------------------------

function regionRow(v, t, cx, save, region) {
  const { gen } = region;
  const turns = save.gens[gen - 1];
  const won = MEDAL_TURNS.filter((_, k) => save.medals[P.medalKey(gen, k)]).length;
  const goal = MEDAL_TURNS[won];
  return card(t).w_full().flex_none()
    .child(cardTitle(t, save.champions[gen] ? `♛ ${region.name} Champion` : region.name,
      goal ? `${won} of 8 · ${S.thousands(turns)} of ${goal} turns to the ${region.medals[won].name}` : `All 8 · ${S.thousands(turns)} turns`))
    .child(h_flex().w_full().justify_between().children(region.medals.map((m, k) => {
      const at = save.medals[P.medalKey(gen, k)];
      const path = art(v, cx, m.art, () => ensureMedal(m.art));
      return v_flex().id(`medal-${gen}-${k}`).w(112).items_center().gap(5)
        .tooltip(at ? `Won ${S.dateOf(at)}` : `${MEDAL_TURNS[k]} turns by ${region.name} Pokémon`)
        .child(path ? image(path).size(46).opacity(at ? 1 : UNSEEN) : div().size(46).rounded_full().bg(t.raised).opacity(0.5))
        .child(div().w_full().text_center().truncate().text_size(10.5).text_color(at ? t.foreground : t.dim).child(m.name));
    })))
    .child(bar(t, goal ? turns / goal : 1, goal ? t.accent : t.solid));
}

const medalsTab = (v, t, cx, save) => v_flex().id("medals").size_full().min_h(0).overflow_y_scrollbar().gap(10)
  .child(text("Every turn a Pokémon finishes counts for the region it comes from. Win a region's eight medals and a legendary joins you.", 11.5, t.muted))
  .children(S.regionsOn(save).map((r) => regionRow(v, t, cx, save, r)));

// ---- achievements -------------------------------------------------------------------

function eggsCard(v, t, cx, save) {
  const path = art(v, cx, "egg", ensureEgg);
  return card(t).w_full().flex_none()
    .child(cardTitle(t, "Eggs", "One every 100 turns, 20 merged pull requests or 7-day streak"))
    .child(h_flex().w_full().gap(10).children(Array.from({ length: P.EGG_SLOTS }, (_, i) => {
      const egg = save.eggs[i];
      return v_flex().flex_1().min_w(0).h(104).items_center().justify_center().gap(5).rounded(8).border_1().border_color(t.border)
        .child(path ? image(path).size(42).opacity(egg ? 1 : UNSEEN) : div().h(42))
        .child(text(!egg ? "Empty" : i === 0 ? `${egg.n} of ${P.EGG_TURNS} turns` : "Up next", 10.5, egg ? t.foreground : t.dim))
        .child(div().w(90).child(bar(t, egg ? egg.n / P.EGG_TURNS : 0, t.solid, 4)));
    })))
    .child(text("The first egg hatches with your turns. It holds a Pokémon you haven't met, from the region you know least, and is more likely to be shiny.", 11, t.muted));
}

function goalsTab(v, t, cx, save) {
  const now = Date.now();
  const list = P.ACHIEVEMENTS.map((a) => ({ ...a, at: save.done[a.id], now: Math.min(a.goal, a.value(save, now)) }));
  return v_flex().id("goals").size_full().min_h(0).overflow_y_scrollbar().gap(12)
    .child(eggsCard(v, t, cx, save))
    .child(div().text_size(13).font_semibold().text_color(t.foreground).child(`Achievements · ${list.filter((a) => a.at).length} of ${list.length}`))
    .child(h_flex().w_full().flex_wrap().gap(10).children(list.map((a) => card(t).w(338).flex_none().gap(6)
      .border_color(a.at ? t.accent : t.border)
      .child(h_flex().w_full().justify_between().gap(8)
        .child(div().min_w(0).truncate().text_size(12.5).font_semibold().text_color(a.at ? t.foreground : t.muted).child(a.name))
        .child(div().flex_none().text_size(10.5).text_color(a.at ? t.done : t.dim).child(a.at ? `✓ ${S.dateOf(a.at)}` : `${S.thousands(a.now)} / ${S.thousands(a.goal)}`)))
      .child(div().truncate().text_size(11).text_color(t.muted).child(a.text))
      .child(bar(t, a.at ? 1 : a.now / a.goal, a.at ? t.solid : t.accent, 4)))));
}

// ---- stats --------------------------------------------------------------------------

function columns(t, id, data, every) {
  const top = Math.max(1, ...data.map((d) => d.value));
  return v_flex().w_full().gap(5)
    .child(h_flex().w_full().h(110).items_end().gap(3).children(data.map((d, i) => div()
      .id(`${id}-${i}`).flex_1().h_full().flex().items_end().rounded(3).hover((s) => s.bg(t.hover)).tooltip(`${d.label}: ${S.thousands(d.value)} turn${d.value === 1 ? "" : "s"}`)
      .child(div().w_full().rounded(3).h(d.value ? Math.max(3, (d.value / top) * 110) : 2).bg(d.value ? t.accent : t.raised)))))
    .child(h_flex().w_full().justify_between().children(data.filter((_, i) => i % every === 0 || i === data.length - 1).map((d) => label(t, d.label))));
}

function ranks(t, items) {
  const top = Math.max(1, ...items.map((x) => x.value));
  return v_flex().w_full().gap(6).children(items.map((x) => h_flex().w_full().items_center().gap(8)
    .child(div().w(92).flex_none().truncate().text_size(11).text_color(t.foreground).child(x.name))
    .child(div().flex_1().min_w(0).child(bar(t, x.value / top, x.color ?? t.accent, 7)))
    .child(div().w(46).flex_none().text_right().text_size(11).text_color(t.muted).child(S.thousands(x.value)))));
}

function statsTab(v, t, save) {
  const now = Date.now();
  const st = save.stats;
  const tile = (name, value, note) => card(t).flex_1().gap(3).child(label(t, name))
    .child(div().truncate().text_size(20).font_semibold().text_color(t.foreground).child(String(value))).child(label(t, note));
  const mons = Object.values(save.mons);
  const apps = Object.entries(save.apps).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, 6);
  const regions = REGIONS.map((r, i) => ({ name: r.name, value: save.gens[i] })).filter((r) => r.value).sort((a, b) => b.value - a.value);
  const half = (title, note, body) => card(t).flex_1().child(cardTitle(t, title, note)).child(body);
  return v_flex().id("stats").size_full().min_h(0).overflow_y_scrollbar().gap(10)
    .child(h_flex().w_full().flex_none().gap(10)
      .child(tile("Turns", S.thousands(st.turns), `${st.sub} by sub-agents`))
      .child(tile("Time working", S.duration(st.ms), `longest turn ${S.duration(st.longest)}`))
      .child(tile("Streak", `${P.streakOf(save.days, now)} days`, "free weekends don't break it"))
      .child(tile("Pokémon", mons.length, `${st.evolved} evolved · ${st.hatched} hatched · ${st.shinies} shiny`))
      .child(tile("Medals", `${Object.keys(save.medals).length} / 72`, `${st.prs} pull requests merged`)))
    .child(h_flex().w_full().flex_none().items_start().gap(10)
      .child(half("Turns per day", `Since ${S.dateOf(save.at)}`, columns(t, "day", S.lastDays(save, 30, now), 7)))
      .child(half("Turns by hour", null, columns(t, "hour", save.hours.map((value, h) => ({ label: `${h}:00`, value })), 6))))
    .child(h_flex().w_full().flex_none().items_start().gap(10)
      .child(half("Strongest", "turns", ranks(t, S.strongest(save, 8).map(({ mon }) => ({ name: starred(mon), value: mon.xp, color: t.solid })))))
      .child(half("By type", "turns", ranks(t, S.turnsByType(save).slice(0, 8))))
      .child(half("By region", "turns", ranks(t, regions)))
      .when(apps.length > 0, (el) => el.child(half("By program", "turns", ranks(t, apps)))));
}

// ---- settings -----------------------------------------------------------------------

const change = (edit) => {
  const next = game();
  if (next) { edit(next); commit(next); }
};

function genCell(v, t, save, region) {
  const on = P.wantsGen(save, region.gen);
  const first = speciesIn(region.gen)[0];
  return h_flex().id(`set-gen-${region.gen}`).w(326).h(72).flex_none().px(10).gap(10).items_center().rounded(8).cursor_pointer()
    .border_1().border_color(on ? t.accent : t.border).bg(on ? t.selected : CLEAR)
    .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
    .on_click((_e, cx) => { change((next) => P.toggleGen(next, region.gen)); cx.notify(); })
    .child(div().opacity(on ? 1 : 0.35).child(icon(v, first, 72, 54)))
    .child(v_flex().flex_1().min_w(0).gap(3)
      .child(div().text_size(12.5).font_semibold().text_color(on ? t.foreground : t.muted).child(`Generation ${region.gen}`))
      .child(text(`${region.name} · ${region.total} Pokémon`, 11, t.muted)))
    .child(text(on ? "✓ On" : "Off", 11, on ? t.done : t.dim));
}

function cloudCard(v, t) {
  v.cloud = JSON.stringify(cloud);
  const { state, at, computers, error } = cloud;
  const note = {
    off: `Off. To play the same game on several computers, write the address of your CouchDB in ${CONFIG}. The guide tells how.`,
    starting: "Connecting…",
    on: `Synced ${S.ago(at, Date.now())} · ${computers} computer${computers === 1 ? "" : "s"}. Project names and conversations are never sent.`,
    error: `${error} Your game goes on here, and it tries again every few minutes.`,
  }[state];
  return card(t).w_full().flex_none()
    .child(h_flex().w_full().items_center().justify_between().gap(10)
      .child(v_flex().min_w(0).flex_1().gap(3)
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Sync between computers"))
        .child(text(note, 11.5, state === "error" ? t.blocked : t.muted)))
      .child(chip(t, "sync-now", state === "off" ? "Check again" : "Sync now", true, (cx) => cx.spawn(async (cx) => { await syncCloud(true); cx.notify(); }))));
}

function fileCard(v, t) {
  const pick = (cx) => cx.spawn(async (cx) => {
    try {
      const folder = await pickFolder({ prompt: "Use this folder" });
      if (!folder) return;
      const { path, computers } = await syncFolder(folder);
      v.file = { text: `Done: ${path} has the game of ${computers} computer${computers === 1 ? "" : "s"}, and so do you.` };
    } catch (e) {
      v.file = { text: String(e?.message ?? e), bad: true };
    }
    cx.notify();
  });
  return card(t).w_full().flex_none()
    .child(h_flex().w_full().items_center().justify_between().gap(10)
      .child(v_flex().min_w(0).flex_1().gap(3)
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Carry it in a file"))
        .child(text(v.file?.text ?? `Choose a folder, like a USB stick: your game is saved there in ${FILE}, joined with the one it has. Do the same on the other computer. Nothing is lost or counted twice, however often you do it.`, 11.5, v.file?.bad ? t.blocked : t.muted)))
      .child(chip(t, "file-sync", "Choose a folder…", true, pick)));
}

function settingsTab(v, t, save) {
  const github = shared(GITHUB_KEY) !== false;
  const stray = P.unwantedPanes(save).length;
  const regions = S.dexByRegion(save);
  return v_flex().id("settings").size_full().min_h(0).overflow_y_scrollbar().gap(12)
    .child(card(t).w_full().flex_none()
      .child(cardTitle(t, "Generations", `${regions.length - save.off.length} of ${regions.length} on`))
      .child(text("New agents, eggs and evolutions only bring Pokémon of the generations that are on, and the Pokédex and medals show only those. Nothing is lost: the others wait in the box, with their levels and medals, until you turn theirs back on. At least one stays on.", 11.5, t.muted))
      .child(h_flex().w_full().flex_wrap().gap(8).children(regions.map((r) => genCell(v, t, save, r))))
      .when(stray > 0, (el) => el.child(h_flex().w_full().items_center().justify_between().gap(10)
        .child(text(`${stray} of your agents still ${stray === 1 ? "has" : "have"} a Pokémon of a generation that's off. ${stray === 1 ? "It stays" : "They stay"} until the agent ends.`, 11.5, t.foreground))
        .child(chip(t, "swap-stray", "Change now", true, () => change((next) => P.swapUnwanted(next, Date.now(), [])))))))
    .child(card(t).w_full().flex_none()
      .child(h_flex().w_full().items_center().justify_between().gap(10)
        .child(v_flex().min_w(0).gap(3)
          .child(div().text_size(13).font_semibold().text_color(t.foreground).child("Merged pull requests"))
          .child(text("Asks GitHub every 30 minutes, through the gh command you're signed in to. They count for eggs and achievements.", 11.5, t.muted)))
        .child(h_flex().flex_none().gap(2)
          .child(chip(t, "gh-on", "On", github, () => setShared(GITHUB_KEY, true)))
          .child(chip(t, "gh-off", "Off", !github, () => setShared(GITHUB_KEY, false))))))
    .child(cloudCard(v, t))
    .child(fileCard(v, t))
    .child(text("Cries and the scenery behind the strip are in the picker: right-click any Pokémon on the strip.", 11.5, t.dim));
}

// ---- the dialog ---------------------------------------------------------------------

export function renderPc(v, cx) {
  const t = theme();
  const raw = shared(P.SAVE_KEY);
  v.drawn = raw;
  if (v.read?.raw !== raw) v.read = { raw, save: P.readSave(raw) };
  const { save } = v.read;
  const body = !save ? text("Your Pokémon are getting ready. Open this again in a few seconds.", 12.5, t.muted)
    : v.tab === "dex" ? dexTab(v, t, save)
    : v.tab === "medals" ? medalsTab(v, t, cx, save)
    : v.tab === "goals" ? goalsTab(v, t, cx, save)
    : v.tab === "stats" ? statsTab(v, t, save)
    : v.tab === "settings" ? settingsTab(v, t, save)
    : boxTab(v, t, cx, save);
  return v_flex().id("pokemon-pc").size_full().min_h(0).p(18).gap(14).bg(t.popover)
    .child(h_flex().w_full().flex_none().items_center().justify_between()
      .child(h_flex().gap(2).p(2).rounded(8).bg(t.canvas ?? t.background).border_1().border_color(t.border)
        .children(TABS.map(([key, name]) => chip(t, `tab-${key}`, name, v.tab === key, () => { v.tab = key; }))))
      .child(text("Esc", 11, t.dim)))
    .child(div().flex_1().min_h(0).w_full().child(body));
}
