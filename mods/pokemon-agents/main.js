// Pokémon agents: every agent is a pixel-art Pokémon roaming a strip at the bottom of the window.
// Working ones walk around, idle ones stroll and nap, blocked ones stop and call for you.
// A new one arrives in a Poké Ball: it drops in, wobbles until its sprite is ready, then pops open
// (for an agent started while Herdr runs, with sound: the throw, a click on each rock, the ball opening, then its cry;
// not for the ones already running when Herdr starts).
// All cries are softened (sprites.js): the games' are loud and some are startling.
// Click one to go to its agent; right-click to choose which it is (any of the
// 1025 up to Generation IX with a walking sprite: pick.js), and which cries
// they all use: Off (the default here: shared "pokemon-agents.cries-off" is not false; no cries, chirps
// or ball sounds, and Herdr's own blocked/done sounds play as usual), Let's Go or Showdown (shared
// "pokemon-agents.cries"), and the scenery
// behind the strip: a route from one of the games, Red/Blue to Emerald (scenes.js; shared
// "pokemon-agents.scene": "off" by default here, "shuffle" or a game id), dimmed so the Pokémon stand out.
// When an agent starts waiting on you (blocked), its Pokémon cries; when it finishes while you weren't
// looking (done), it chirps (its cry, higher and softer). Point Herdr's own "blocked" and "done" sounds
// at mods/pokemon-agents/silent.mp3 in settings.json and these are the only sounds.
// It also fetches what the sidebar list (pokemon-agents-list) draws: PMDCollab portraits per agent
// (shared "pokemon-agents.portraits": dex number -> the expressions it has) and, as a fallback, the
// menu icons (shared "pokemon-agents.icons").
import { View, div, image } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { agents, terminals, machines, theme, settings, run, props, shared, setShared, openOverlay, closeOverlay, nextCommand, notify, exec, playSound, checking } from "herdr";
import { NAMES, nameOf, dexNo } from "./names.js";
import { ballFor } from "./balls.js";
import { freePick, isShown, matches } from "./pick.js";
import { GAMES, sceneFor, sceneChoiceOf, ensureScene } from "./scenes.js";
import { syncCloud, takeWon, thisHost } from "./cloud.js";
import { identify, isHere } from "./merge.js";
import * as P from "./progress.js";
import { KEY, GITHUB_KEY, savedPicks, rawGame, game, commit, tabsById, labelsByAddress, tagOf } from "./game.js";
import { initPc, renderPc, PC_SIZE } from "./pc.js";
import { loadSprite, ensureIcons, iconPath, imageMagick, ensureCry, ensureChirp, ensurePortraits, CRY_SETS, crySetOf, ensureBall, BALL, ensureSfx } from "./sprites.js";

const SLOT = 128; // width of one Pokémon's column (sprite + name tag)
const LABEL_H = 18; // name tag under the feet
const FEET = 24; // ground line, px above the strip's bottom
const SPEED = { working: 70, idle: 32 }; // px per second
const SLEEP_AFTER = 3 * 60 * 1000; // idle this long: fall asleep
const CRY_KEY = "pokemon-agents.cries"; // shared: which cry set every Pokémon uses
const crySet = () => crySetOf(shared(CRY_KEY));
const CRIES_OFF_KEY = "pokemon-agents.cries-off"; // shared: true silences every cry, chirp and ball sound (the set is kept)
// Local change: cries start off (Herdr's own sounds already play); picking a cry set turns them on.
const criesOff = () => shared(CRIES_OFF_KEY) !== false;
const SCENE_KEY = "pokemon-agents.scene"; // shared: which scenery is behind the strip
const sceneChoice = () => sceneChoiceOf(shared(SCENE_KEY));
const SCENE_DIM = 0.5; // how much of the theme's chrome lies over the scene, so the Pokémon stand out
// A theme color with an alpha ("cc"); colors that aren't #rrggbb are left as they are.
const alpha = (c, a) => (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c + a : c);
const CLOUD_EVERY = 5000; // how often to see whether sharing the game is due (cloud.js)
const SYNC_EVERY = 1000; // how often finished turns are looked for
const BOX_AFTER = 60000; // an agent gone this long hands its Pokémon to the box
const LEVEL_SHOWN = 5000; // how long "Lv 12!" stays over a Pokémon
const MERGED_EVERY = 30 * 60 * 1000; // how often GitHub is asked for merged pull requests
const TOAST_LINES = 5;
const CRY_GAP = 1500; // at most one cry this often, when several agents block at once
// The entrance, in ms: several arriving together come one after another; the ball falls, wobbles at
// least this long (longer while the sprite downloads), then is open while the Pokémon grows out of it.
const ENTER = { stagger: 220, seed: 70, drop: 700, wobble: 1300, pop: 1000 };
const MOVE = { duration: 380, easing: "ease-out" };
// The wobble, over and over from the moment the ball lands: rest, rock one way, rock the other.
// [frame (sprites.js ensureBall), ms]; a rock starts (and clicks) at the frames in ROCKS.
const WOBBLE = [["still", 600], ["l1", 70], ["l2", 120], ["l1", 70], ["still", 70], ["r1", 70], ["r2", 120], ["r1", 70], ["still", 300]];
const WOBBLE_CYCLE = WOBBLE.reduce((n, [, ms]) => n + ms, 0);
const ROCKS = new Set([1, 5]);
// Which wobble frame is up `ms` into the wobble, and how long it has left.
function wobbleAt(ms) {
  let t = Math.max(0, ms) % WOBBLE_CYCLE;
  for (let i = 0; i < WOBBLE.length; i++) {
    if (t < WOBBLE[i][1]) return { i, left: WOBBLE[i][1] - t };
    t -= WOBBLE[i][1];
  }
  return { i: 0, left: WOBBLE[0][1] };
}
const MAX_WOBBLE = 15000; // the longest a ball waits for its sprite before it opens anyway
const SETTLE = 5000; // agents seen this soon after the strip starts were already running: no sounds
const CRY_AFTER_OPEN = 350; // the cry comes in under the opening chime

// Where an entrance is: "wait" (its turn hasn't come), "drop", "wobble", "pop" or "done".
function stageOf(e, now) {
  const t = now - e.at;
  if (t < 0) return "wait";
  if (!e.pop) return t < ENTER.drop ? "drop" : "wobble";
  return now - e.pop < ENTER.pop ? "pop" : "done";
}

// ---- who is which Pokémon -------------------------------------------------------

const slotOf = (a) => a.pane || a.address;

function savePicks(update) {
  const next = { ...savedPicks(), ...update };
  const keys = Object.keys(next);
  for (let i = 0; i < keys.length - 300; i++) delete next[keys[i]]; // forget the oldest panes
  setShared(KEY, { panes: next });
}

// Saved picks first. Once the game runs it gives each new pane its Pokémon (tick), so an agent it
// hasn't seen yet has none for a moment; sub-agents have no pane and get one nobody on screen has.
function assign(list) {
  const playing = !!rawGame();
  const saved = savedPicks();
  const ids = {};
  const fresh = {};
  const used = new Set();
  for (const a of list) {
    const id = saved[slotOf(a)];
    if (isShown(id)) { ids[a.address] = id; used.add(id); }
  }
  for (const a of list) {
    if (ids[a.address] || (playing && a.pane)) continue;
    const id = freePick(P.hash(slotOf(a)), used, rawGame()?.off);
    ids[a.address] = id;
    if (a.pane) fresh[a.pane] = id; // only remember agents that have a pane (sub-agents don't)
    used.add(id);
  }
  return { ids, fresh };
}

// Each agent's own Pokémon from the save: { uid, id, xp, shiny?, ... }; none for sub-agents.
function monsOf(list) {
  const save = rawGame();
  const out = {};
  for (const a of list) {
    const uid = a.pane && save?.panes[a.pane];
    if (uid && save.mons[uid]) out[a.address] = { uid, ...save.mons[uid] };
  }
  return out;
}
const spriteKey = (id, mon) => (mon?.shiny && mon.id === id ? `${id}s` : String(id));

// What the Pokémon is doing: walks while working, strolls while idle, sleeps when idle long.
function moodOf(a, tabs, now) {
  if (a.status === "blocked") return "blocked";
  if (a.status === "done") return "done";
  if (a.status === "working") return "working";
  // changed_at is null when nothing in the tab changed since the app started: idle all along.
  const changed = tabs[a.tab]?.changed_at;
  return changed == null || now - changed > SLEEP_AFTER ? "sleep" : "idle";
}

const withSpace = (a) => ({ address: a.address, pane: a.pane, status: a.status, app: a.program?.name ?? a.app, space: a.space_name ?? null });

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const zoom = () => (Number(settings()?.zoom) > 0 ? Number(settings().zoom) : 1);

// ---- the view -------------------------------------------------------------------

export default class PokemonAgents extends View {
  init(_p, cx) {
    this.picker = !!props()?.picker;
    if (this.picker) return this.initPicker(cx);
    this.pc = !!props()?.pc;
    if (this.pc) return initPc(this, cx);
    this.width = 900;
    this.height = 112;
    this.mons = {}; // address -> { x, from, target, dir, moving, start, dur, pauseUntil, mood }
    this.homes = {}; // pane -> its machine (null: this computer)
    this.missing = {}; // pane -> since when its agent is gone
    this.began = {}; // address -> when its turn started
    this.took = {}; // address -> how long its last turn was, ms
    this.synced = 0;
    this.sprites = {}; // spriteKey -> meta | "loading" | { error }
    this.hover = null;
    this.magick = null; // null: not checked yet
    this.scenes = {}; // scene key -> "loading" | path | { error, at }
    this.sceneKey = null; // the scene drawn last
    this.cries = {}; // "<set>:<dex number>" -> "loading" | { cry, chirp } | { error, at }
    this.portraits = {}; // dex number -> "loading" | expressions | { error, at }
    this.seen = {}; // address -> its status at the last tick (no cry for one already blocked)
    this.cried = 0;
    this.startedAt = Date.now();
    this.host = null; // which computer this is (cloud.js); no turn is counted before knowing
    this.sfx = {}; // the ball's sounds: { throw?, open? }
    this.ball = null; // Poké Ball art: null loading, meta, or false (none: Pokémon just appear)
    this.balls = {}; // the other balls' art, by kind (balls.js): null loading, else meta
    // Local change: during `herdr-app check`, don't download or probe for ImageMagick.
    if (checking()) return;
    cx.spawn(async () => { this.host = await thisHost(); });
    cx.spawn(async () => { try { this.sfx = await ensureSfx(); } catch {} });
    cx.spawn(async (cx) => {
      try { this.ball = await ensureBall(); } catch { this.ball = false; }
      cx.notify();
    });
    cx.spawn(async () => {
      try { await ensureIcons(); if (!shared("pokemon-agents.icons")) setShared("pokemon-agents.icons", true); } catch {}
    });
    cx.spawn(async (cx) => {
      this.magick = !!(await imageMagick());
      cx.notify();
    });
    cx.timer.every(250, (cx) => this.tick(cx));
    cx.timer.after(SETTLE + 2 * SYNC_EVERY, (cx) => this.countMerged(cx));
    cx.timer.every(MERGED_EVERY, (cx) => this.countMerged(cx));
    cx.timer.every(CLOUD_EVERY, (cx) => cx.spawn(async (cx) => {
      await syncCloud();
      const events = rawGame() ? takeWon() : [];
      if (events.length) this.celebrate(game(), events, agents(), Date.now());
      cx.notify();
    }));
    // keys.json: "alt-shift-p": "pokemon-agents.pick" chooses the focused agent's Pokémon.
    cx.spawn(async () => {
      for (;;) {
        const c = await nextCommand();
        const tab = /^pc(?:-(\w+))?$/.exec(c); // "pc", or one of its tabs: "pc-medals"
        if (tab) this.openPc(null, tab[1]);
        if (c !== "pick") continue;
        const list = agents();
        const a = list.find((x) => x.focused) ?? list[0];
        if (a && assign(list).ids[a.address]) this.openPicker(a, assign(list).ids[a.address], tagOf(a, tabsById()));
      }
    });
  }

  // Loads one Pokémon's sprites in the background; a failed one retries after a minute.
  want(id, mon, cx) {
    const key = spriteKey(id, mon);
    const cur = this.sprites[key];
    if (cur === "loading" || (cur && !cur.error && cur.zoom === zoom())) return;
    if (cur?.error && Date.now() - cur.at < 60000) return;
    this.sprites[key] = "loading";
    cx.spawn(async (cx) => {
      try {
        this.sprites[key] = await loadSprite(id, key !== String(id));
      } catch (e) {
        this.sprites[key] = { error: String(e?.message ?? e), at: Date.now() };
      }
      cx.notify();
    });
  }

  // Makes the scene's picture in the background; a failed one retries after a minute.
  wantScene(scene, cx) {
    if (!scene || this.magick === false) return;
    const cur = this.scenes[scene.key];
    if (cur === "loading" || typeof cur === "string") return;
    if (cur?.error && Date.now() - cur.at < 60000) return;
    this.scenes[scene.key] = "loading";
    cx.spawn(async (cx) => {
      try { this.scenes[scene.key] = await ensureScene(scene); }
      catch (e) { this.scenes[scene.key] = { error: String(e?.message ?? e), at: Date.now() }; }
      cx.notify();
    });
  }

  // The scene to draw now, with its picture, or null (off, or not made yet).
  sceneNow(now = Date.now()) {
    const scene = sceneFor(sceneChoice(), now);
    const path = scene && this.scenes[scene.key];
    return typeof path === "string" ? { ...scene, path } : null;
  }

  // Fetches a Pokémon's cry ahead of time, so it plays the moment its agent blocks (local change:
  // only while cries are on).
  // A Let's Go cry that can't be had (no ffmpeg, download failed) falls back to Showdown's.
  wantCry(id, set, cx) {
    const key = `${set}:${id}`;
    const cur = this.cries[key];
    if (cur === "loading" || cur?.cry) return;
    if (cur?.error && Date.now() - cur.at < 60000) return;
    this.cries[key] = "loading";
    cx.spawn(async () => {
      const load = async (s) => {
        const cry = await ensureCry(id, nameOf(id), s);
        return { cry, chirp: (await ensureChirp(id, nameOf(id), s)) ?? cry };
      };
      try {
        this.cries[key] = await load(set);
      } catch (e) {
        try { if (set === "showdown") throw e; this.cries[key] = await load("showdown"); }
        catch (e2) { this.cries[key] = { error: String(e2?.message ?? e2), at: Date.now() }; }
      }
    });
  }

  // Fetches a Pokémon's portraits and tells the sidebar which faces it has.
  wantPortraits(id, cx) {
    const cur = this.portraits[id];
    if (cur === "loading" || Array.isArray(cur)) return;
    if (cur?.error && Date.now() - cur.at < 60000) return;
    this.portraits[id] = "loading";
    cx.spawn(async () => {
      try {
        const have = await ensurePortraits(id);
        this.portraits[id] = have;
        const all = shared("pokemon-agents.portraits") ?? {};
        if (JSON.stringify(all[id]) !== JSON.stringify(have)) setShared("pokemon-agents.portraits", { ...all, [id]: have });
      } catch (e) {
        this.portraits[id] = { error: String(e?.message ?? e), at: Date.now() };
      }
    });
  }

  // An agent that has just started waiting on you cries; one that just finished unseen chirps (once each).
  cry(list, ids, now) {
    const set = crySet();
    const live = new Set();
    for (const a of list) {
      live.add(a.address);
      const was = this.seen[a.address];
      this.seen[a.address] = a.status;
      if (was === undefined || was === a.status || (a.status !== "blocked" && a.status !== "done")) continue;
      const sound = this.cries[`${set}:${ids[a.address]}`];
      const path = criesOff() ? null : a.status === "blocked" ? sound?.cry : sound?.chirp;
      if (path && now - this.cried >= CRY_GAP) {
        playSound(path);
        this.cried = now;
      }
    }
    for (const k of Object.keys(this.seen)) if (!live.has(k)) delete this.seen[k];
  }

  // Brings the saved game up to date: who joined or left, and every turn finished since last time.
  play(list, now) {
    if (this.host === null) return;
    P.timeTurns(list, this.began, this.took, now);
    for (const a of list) if (a.pane) this.homes[a.pane] = a.address.includes("/") ? a.address.split("/")[0] : null;
    const raw = rawGame();
    const newcomer = raw && list.some((a) => a.pane && !raw.panes[a.pane]);
    // The game starts once Herdr has listed the agents already running: they keep their Pokémon.
    if (now - this.startedAt < SETTLE || (!newcomer && now - this.synced < SYNC_EVERY)) return;
    this.synced = now;
    const world = { agents: list, terminals: terminals(), now };
    if (!raw) { commit(P.startGame({ ...world, agents: list.map(withSpace), picks: savedPicks() })); return; }
    if (!isHere(raw, this.host)) {
      const save = game();
      identify(save, this.host);
      commit(save);
      return;
    }
    const here = new Set(list.map((a) => a.pane).filter(Boolean));
    const gone = P.gonePanes({ panes: raw.panes, here, missing: this.missing, homes: this.homes, machines: machines() ?? [], now, after: BOX_AFTER });
    if (!P.needsSync(raw, { ...world, gone })) return;
    const save = game();
    const events = P.sync(save, { ...world, agents: list.map(withSpace), gone, took: this.took });
    commit(save);
    this.celebrate(save, events, list, now);
  }

  // Pull requests merged since the game started, through the GitHub CLI you're signed in to.
  countMerged(cx) {
    const raw = rawGame();
    if (!raw || shared(GITHUB_KEY) === false || Date.now() - raw.prs.at < MERGED_EVERY / 2) return;
    cx.spawn(async (cx) => {
      const since = Math.max(raw.at, (raw.prs.at || raw.at) - 86400e3);
      const r = await exec("gh", ["search", "prs", "--author=@me", "--merged", `--merged-at=>=${new Date(since).toISOString().slice(0, 10)}`,
        "--limit", "300", "--json", "repository,number,closedAt"], { timeout: 60000 }).catch(() => null);
      if (r?.code !== 0) return; // no gh, not signed in or no network: asked again next time
      const save = game();
      if (!save) return;
      const merged = JSON.parse(r.stdout).filter((p) => Date.parse(p.closedAt) >= save.at).map((p) => `${p.repository.nameWithOwner}#${p.number}`);
      const events = P.addMerged(save, merged, Date.now());
      commit(save);
      this.celebrate(save, events, agents(), Date.now());
      cx.notify();
    });
  }

  // Shows what happened: "Lv 12!" over the Pokémon, its evolution out of a ball, and one notification.
  celebrate(save, events, list, now) {
    const addressOf = (uid) => list.find((a) => a.pane && save.panes[a.pane] === uid)?.address;
    for (const e of events) {
      const m = this.mons[addressOf(e.uid)];
      if (!m) continue;
      if (e.type === "level") m.up = { level: e.level, until: now + LEVEL_SHOWN };
      if (e.type === "evolve" && this.ball) m.enter = { at: now - ENTER.drop, pop: 0, stage: null, seed: null, sounds: true };
    }
    const said = events.map((e) => P.messageFor(save, e)).filter(Boolean);
    if (!said.length) return;
    const [first] = said;
    const rest = said.slice(1, TOAST_LINES).map((m) => m.title);
    if (said.length > TOAST_LINES) rest.push(`and ${said.length - TOAST_LINES} more`);
    const icon = said.find((m) => m.icon)?.icon;
    notify({
      title: first.title,
      body: [first.body, ...rest].filter(Boolean).join("\n"),
      level: "success",
      timeout: 8000,
      ...(icon ? { icon: iconPath(icon) } : {}),
      action: { name: "pokemon-agents.pc" },
    });
  }

  tick(cx) {
    const now = Date.now();
    const list = agents();
    this.play(list, now);
    const own = monsOf(list);
    const tabs = tabsById();
    const { ids, fresh } = assign(list);
    if (Object.keys(fresh).length) savePicks(fresh); // keeps new agents' Pokémon stable
    if (this.magick) for (const a of list) if (ids[a.address]) this.want(ids[a.address], own[a.address], cx);
    const set = crySet();
    for (const id of new Set(Object.values(ids))) { if (!criesOff()) this.wantCry(id, set, cx); this.wantPortraits(id, cx); }
    this.cry(list, ids, now);
    if (this.magick) this.wantScene(sceneFor(sceneChoice(), now), cx);

    const lo = SLOT / 2;
    const hi = Math.max(lo, this.width - SLOT / 2);
    let changed = false;
    const live = new Set();
    let arriving = 0;
    list.forEach((a, i) => {
      if (!ids[a.address]) return;
      live.add(a.address);
      let m = this.mons[a.address];
      if (!m) {
        const x = clamp(((i + 0.5) / list.length) * this.width + rand(-20, 20), lo, hi);
        m = this.mons[a.address] = { x, from: x, target: x, dir: Math.random() < 0.5 ? "l" : "r", moving: false, start: 0, dur: 0, pauseUntil: now + rand(300, 2500), mood: null };
        m.enter = { at: now + arriving++ * ENTER.stagger, pop: 0, stage: null, seed: null, sounds: now - this.startedAt > SETTLE };
        changed = true;
      }
      if (m.enter && this.enter(m, ids[a.address], own[a.address], now, cx)) changed = true;
      if (m.up && now >= m.up.until) { delete m.up; changed = true; }
      const mood = moodOf(a, tabs, now);
      if (mood !== m.mood) { m.mood = mood; changed = true; }
      if (m.moving) {
        const f = clamp((now - m.start) / m.dur, 0, 1);
        if (m.target < lo || m.target > hi) {
          // The strip got narrower mid-walk: stop inside it instead of walking off the edge.
          m.x = m.target = clamp(m.from + (m.target - m.from) * f, lo, hi);
          m.moving = false;
          m.dur = 150;
          m.pauseUntil = now + rand(1000, 3000);
          changed = true;
        } else if (f >= 1) {
          m.moving = false;
          m.x = m.target;
          m.pauseUntil = now + (mood === "working" ? rand(300, 1800) : rand(4000, 12000));
          changed = true;
        } else if (mood !== "working" && mood !== "idle") {
          // Stop where it is: something needs the person, or it fell asleep.
          m.x = m.target = m.from + (m.target - m.from) * f;
          m.moving = false;
          m.dur = 150;
          changed = true;
        }
      } else if (!m.enter && (mood === "working" || mood === "idle") && now >= m.pauseUntil && hi > lo) {
        let target = rand(lo, hi);
        if (Math.abs(target - m.x) < 60) target = m.x + (target >= m.x ? 60 : -60);
        target = clamp(target, lo, hi);
        if (Math.abs(target - m.x) >= 8) {
          m.from = m.x;
          m.target = target;
          m.dir = target > m.x ? "r" : "l";
          m.start = now;
          m.dur = (Math.abs(target - m.x) / (SPEED[mood] * P.paceOf(own[a.address]))) * 1000;
          m.moving = true;
          changed = true;
        } else {
          m.pauseUntil = now + rand(1000, 3000);
        }
      }
      if (!m.moving && (m.x < lo || m.x > hi)) { m.x = m.target = clamp(m.x, lo, hi); m.dur = 150; changed = true; }
    });
    for (const k of Object.keys(this.mons)) if (!live.has(k)) {
      if (this.mons[k].enter) this.mons[k].enter.gone = true; // stops its wobble timer
      delete this.mons[k];
      changed = true;
    }
    const sceneKey = this.sceneNow(now)?.key ?? null; // the shuffle moved on, or a scene finished loading
    if (sceneKey !== this.sceneKey) { this.sceneKey = sceneKey; changed = true; }
    if (changed) cx.notify();
  }

  // Moves an entrance along; true when what's drawn changes. A stage that animates ("drop", "pop")
  // is drawn once at its start values (e.seed), then at its end values, so the transitions run.
  enter(m, id, mon, now, cx) {
    const e = m.enter;
    if (this.ball === false) { delete m.enter; return true; } // no ball art: appear as before
    e.art ??= this.ballArt(ballFor(mon?.uid ?? id, mon ?? { id }), cx);
    if (!e.art) e.at = Math.max(e.at, now + 1); // ball art still loading
    // It opens once it's wobbled long enough, its sprite is ready, and it's at rest between rocks.
    const at = wobbleAt(now - e.at - ENTER.drop).i;
    const rest = at === 0 || at === WOBBLE.length - 1; // not the beat between the two rocks
    // Local change: a sprite that can't come (failed, no ImageMagick) or is too slow doesn't keep
    // the ball wobbling forever; it opens anyway and the Pokémon shows as its name tag.
    const sprite = this.sprites[spriteKey(id, mon)];
    const ready = sprite?.walkR || sprite?.error || this.magick === false || now - e.at >= ENTER.drop + MAX_WOBBLE;
    if (!e.pop && now - e.at >= ENTER.drop + ENTER.wobble && rest && ready) {
      e.pop = now;
      if (e.sounds) {
        if (this.sfx.open && !criesOff()) playSound(this.sfx.open);
        cx.timer.after(this.sfx.open ? CRY_AFTER_OPEN : 0, () => {
          const path = this.cries[`${crySet()}:${id}`]?.cry;
          if (path && !criesOff() && Date.now() - this.cried >= CRY_GAP) { playSound(path); this.cried = Date.now(); }
        });
      }
    }
    const stage = stageOf(e, now);
    if (stage === "done") {
      delete m.enter;
      m.pauseUntil = now + rand(800, 2500);
      return true;
    }
    if (stage === e.stage) return false;
    e.stage = stage;
    if (stage === "drop" && e.sounds && this.sfx.throw && !criesOff()) playSound(this.sfx.throw);
    if (stage === "wobble") this.rock(e, cx);
    if (stage === "drop" || stage === "pop") {
      e.seed = stage;
      cx.timer.after(ENTER.seed, (cx) => { if (e.seed === stage) e.seed = null; cx.notify(); });
    }
    return true;
  }

  // The art of a kind of ball; null while it loads. One that can't be made is a plain Poké Ball.
  ballArt(kind, cx) {
    if (!this.ball || kind === "poke") return this.ball || null;
    if (this.balls[kind] === undefined) {
      this.balls[kind] = null;
      cx.spawn(async () => { this.balls[kind] = await ensureBall(kind).catch(() => this.ball); });
    }
    return this.balls[kind];
  }

  // Steps a wobbling ball through its frames on time (the 250 ms tick is too coarse), clicking on each rock.
  rock(e, cx) {
    const step = (cx) => {
      if (e.gone || e.stage !== "wobble" || e.pop) return;
      const { i, left } = wobbleAt(Date.now() - e.at - ENTER.drop);
      if (i !== e.frame) {
        e.frame = i;
        if (ROCKS.has(i) && e.sounds && this.sfx.shake && !criesOff()) playSound(this.sfx.shake);
        cx.notify();
      }
      cx.timer.after(Math.max(16, Math.ceil(left)), step);
    };
    step(cx);
  }

  // The Poké Ball: falls in on a spring, wobbles, then (open) hops up and fades behind its Pokémon.
  ballOf(a, stage, seed, ground) {
    const e = this.mons[a.address]?.enter;
    const b = e?.art ?? this.ball;
    const frame = b.frames?.[WOBBLE[e?.frame ?? 0][0]] ?? b.still;
    const src = stage === "drop" ? b.still : stage === "wobble" ? frame : b.open;
    const gone = stage === "pop" && seed !== "pop";
    const shadow = Math.round(BALL.ball * 0.7);
    return div()
      .child(div().absolute().left(SLOT / 2 - shadow / 2).top(ground - 2).w(shadow).h(6).rounded_full().bg("#00000030")
        .id(`ballshadow-${a.address}`).opacity(gone ? 0 : 1).transition("opacity", { duration: 300 }))
      .child(div()
        .id(`ball-${a.address}`)
        .absolute().left(SLOT / 2 - BALL.cx).top(seed === "drop" ? -BALL.h - 12 : ground - BALL.feet).w(BALL.w).h(BALL.h)
        .spring("top", { response: 460, damping: 0.42 })
        .child(div()
          .id(`ballhop-${a.address}`)
          .absolute().left(0).top(gone ? -16 : 0).w(BALL.w).h(BALL.h)
          .opacity(gone ? 0 : 1)
          .transition("top", MOVE)
          .transition("opacity", { duration: 380, delay: 260, easing: "ease-in" })
          .child(image(src).w(BALL.w).h(BALL.h))));
  }

  // A shiny one throws a second, wider ring of stars.
  glitterOf(a, start, mouth) {
    const fly = { duration: 900, easing: "ease-out" };
    return Array.from({ length: 12 }, (_, i) => {
      const ang = ((i * 30 - 180) * Math.PI) / 180;
      const d = start ? 8 : i % 2 ? 62 : 46;
      const size = i % 2 ? 11 : 16;
      return div()
        .id(`glitter-${a.address}-${i}`)
        .absolute().left(SLOT / 2 + Math.cos(ang) * d - size / 2).top(mouth - 14 + Math.sin(ang) * d - size / 2)
        .text_size(size).text_color(i % 3 ? "#ffe066" : "#ffffff").opacity(start ? 1 : 0)
        .transition("left", fly).transition("top", fly)
        .transition("opacity", { duration: 950, easing: "ease-in" })
        .child("★");
    });
  }

  // Popping out: a white flash and sparks from the ball's mouth, and the Pokémon growing from it.
  popOf(a, s, seed, ground, shiny) {
    const start = seed === "pop";
    const mouth = ground - 16;
    const k = start ? 0.15 : 1;
    const fx = s.box.x + s.box.w / 2;
    const fy = s.box.y + s.box.h;
    const pokemon = div()
      .id(`grow-${a.address}`)
      .absolute()
      .left(SLOT / 2 - fx * k).top((start ? mouth : ground) - fy * k).w(s.w * k).h(s.h * k)
      .opacity(start ? 0.3 : 1)
      .transition("left", MOVE).transition("top", MOVE).transition("width", MOVE).transition("height", MOVE)
      .transition("opacity", { duration: 220 })
      .child(image(s.path).size_full());
    const r = start ? 4 : 32;
    const flash = div()
      .id(`flash-${a.address}`)
      .absolute().left(SLOT / 2 - r).top(mouth - r).w(2 * r).h(2 * r).rounded_full().bg("#ffffff")
      .opacity(start ? 0.85 : 0)
      .transition("left", MOVE).transition("top", MOVE).transition("width", MOVE).transition("height", MOVE)
      .transition("opacity", { duration: 460, easing: "ease-in" });
    const sparks = [0, 1, 2, 3, 4, 5].map((i) => {
      const ang = ((i * 60 - 90) * Math.PI) / 180;
      const d = start ? 3 : 36;
      return div()
        .id(`spark-${a.address}-${i}`)
        .absolute().left(SLOT / 2 + Math.cos(ang) * d - 5).top(mouth + Math.sin(ang) * d - 7)
        .text_size(10).text_color("#fff1a0").opacity(start ? 1 : 0)
        .transition("left", { duration: 480, easing: "ease-out" }).transition("top", { duration: 480, easing: "ease-out" })
        .transition("opacity", { duration: 520, easing: "ease-in" })
        .child("✦");
    });
    const shadowW = Math.max(14, Math.round(s.box.w * 0.7));
    return div()
      .child(div().absolute().left(SLOT / 2 - shadowW / 2).top(ground - 2).w(shadowW).h(6).rounded_full().bg("#00000030"))
      .child(pokemon)
      .child(flash)
      .children(sparks)
      .when(shiny, (el) => el.children(this.glitterOf(a, start, mouth)));
  }

  openPicker(a, id, tag) {
    openOverlay({
      mod: "pokemon-agents",
      kind: "dialog",
      width: 640,
      height: 620,
      props: { picker: true, slot: slotOf(a), current: id, tag },
    });
  }

  openPc(uid, tab) {
    if (this.pcOverlay) closeOverlay(this.pcOverlay); // one at a time
    this.pcOverlay = openOverlay({ mod: "pokemon-agents", kind: "dialog", ...PC_SIZE, props: { pc: true, uid, tab } });
  }

  // The way into the PC, with the egg being hatched beside it.
  pcButton(t) {
    const egg = rawGame()?.eggs?.[0];
    // The item icon is 30x30 with the 18px ball in its middle: only the ball shows.
    const ball = this.ball && div().relative().size(18).flex_none().overflow_hidden()
      .child(image(this.ball.still).absolute().left(-6).top(-6).size(30));
    return h_flex().id("open-pc").absolute().top(6).right(10).h(28).px(9).gap(7).items_center().rounded(8)
      .bg(t.accent).border_1().border_color(t.solid).cursor_pointer().hover((s) => s.opacity(0.85))
      .tooltip("Your Pokémon, the Pokédex, medals and achievements")
      .on_click(() => this.openPc())
      .when(!!ball, (el) => el.child(ball))
      .child(div().text_size(12).font_semibold().text_color("#ffffff").child("PC"))
      .when(!!egg, (el) => el.child(div().text_size(10.5).text_color("#ffffff").child(`Egg ${egg.n}/${P.EGG_TURNS}`)));
  }

  render(cx) {
    if (this.pc) return renderPc(this, cx);
    return this.picker ? this.renderPicker(cx) : this.renderStrip(cx);
  }

  renderStrip(cx) {
    const t = theme();
    const now = Date.now();
    const list = agents();
    const tabs = tabsById();
    const labels = labelsByAddress(); // once per render, not once per name tag
    const { ids } = assign(list);
    const own = monsOf(list);
    const levelOf = (a) => (own[a.address] ? `Lv ${P.levelOf(own[a.address].xp)}` : "");
    const nameFor = (a) => nameOf(ids[a.address]);
    const isShiny = (a) => !!own[a.address]?.shiny; // a star on its tag
    const ground = this.height - FEET;
    const scene = this.sceneNow(now);
    this.sceneKey = scene?.key ?? null;

    const root = div()
      .id("pokemon-strip")
      .relative()
      .size_full()
      .overflow_hidden()
      .bg(t.chrome)
      .on_size_change((size, cx) => {
        // The size comes in zoomed px, but everything here is drawn in unzoomed units.
        const width = size.width / zoom();
        const height = size.height / zoom();
        if (Math.abs(width - this.width) > 1 || Math.abs(height - this.height) > 1) {
          this.width = width;
          this.height = height;
          cx.notify();
        }
      })
      ;
    if (scene) {
      // The route, its foot on the strip's foot, under a veil of the theme's chrome; a strip taller
      // than the scene fades into the chrome above it.
      const top = this.height - scene.h;
      root
        .child(image(scene.path).absolute().left(0).top(top).w(scene.w).h(scene.h))
        .child(div().absolute().inset_0().bg(t.chrome).opacity(SCENE_DIM))
        .children([0.8, 0.55, 0.3, 0.12].map((o, i) => // a stepped fade (bg takes colors, not gradients)
          div().absolute().left(0).right(0).top(Math.max(0, top) + i * 6).h(6).bg(t.chrome).opacity(o)))
        .child(div().absolute().top(5).left(10).text_size(9.5).text_color(t.muted).opacity(0.85)
          .child(`${scene.label} · ${scene.route}`));
    } else {
      // the ground: a faint line the Pokémon stand on
      root.child(div().absolute().left(0).right(0).top(ground + 4).h(1).bg(t.border));
    }

    if (list.length === 0) {
      return root.child(
        div().absolute().inset_0().flex().items_center().justify_center()
          .text_size(12).text_color(t.dim)
          .child("No agents yet. Each agent you start shows up here as a Pokémon."),
      );
    }
    if (this.magick === false) {
      root.child(
        div().absolute().top(10).right(140).text_size(11).text_color(t.muted)
          .child("Install ImageMagick (magick) to see the Pokémon"),
      );
    }

    const shown = list.filter((a) => ids[a.address]);
    const order = [...shown].sort((a, b) => (this.mons[a.address]?.x ?? 0) - (this.mons[b.address]?.x ?? 0));
    // Name tags never overlap: the ones that matter most (hovered, needs you, focused) win.
    const rank = (a) => (this.hover === a.address ? 0 : a.status === "blocked" ? 1 : a.status === "done" ? 2 : a.focused ? 3 : 4);
    const placed = [];
    const showTag = new Set();
    for (const a of [...shown].sort((x, y) => rank(x) - rank(y))) {
      const m = this.mons[a.address];
      const f = m?.moving ? clamp((now - m.start) / m.dur, 0, 1) : 1;
      const cx0 = m ? m.from + ((m.moving ? m.target : m.x) - m.from) * f : this.width / 2;
      const text = this.hover === a.address ? `${nameFor(a)} · ${tagOf(a, tabs, labels)}` : tagOf(a, tabs, labels);
      const half = Math.min(SLOT - 8, (text.length + levelOf(a).length + (isShiny(a) ? 2 : 0)) * 6 + 22) / 2;
      if (placed.every(([l, r]) => cx0 + half + 6 < l || cx0 - half - 6 > r)) {
        placed.push([cx0 - half, cx0 + half]);
        showTag.add(a.address);
      }
    }
    for (const a of order) {
      const id = ids[a.address];
      const m = this.mons[a.address] ?? { x: this.width / 2, target: this.width / 2, dir: "r", moving: false, dur: 0 };
      const mood = m.mood ?? moodOf(a, tabs, now);
      const meta = this.sprites[spriteKey(id, own[a.address])];
      const tag = tagOf(a, tabs, labels);
      const hovered = this.hover === a.address;
      const x = m.moving ? m.target : m.x;

      let body;
      let headY = ground - 40;
      const e = m.enter && this.ball !== false ? m.enter : null;
      const stage = e ? (e.art ? stageOf(e, now) : "wait") : null;
      if (stage === "wait") {
        body = div();
      } else if (stage === "drop" || stage === "wobble" || (stage === "pop" && !meta?.walkR)) {
        body = this.ballOf(a, stage === "pop" ? "wobble" : stage, e.seed, ground);
        headY = ground - BALL.ball;
      } else if (stage === "pop") {
        const s = m.dir === "r" ? meta.idleR : meta.idleL;
        body = div().child(this.ballOf(a, stage, e.seed, ground)).child(this.popOf(a, s, e.seed, ground, !!own[a.address]?.shiny));
        headY = ground - s.box.h;
      } else if (meta && meta.walkR) {
        const s = mood === "sleep" ? meta.sleep
          : m.moving ? (m.dir === "r" ? meta.walkR : meta.walkL)
          : (m.dir === "r" ? meta.idleR : meta.idleL);
        // Stand the sprite's visible feet on the ground line, centered on its visible body.
        // On whole screen pixels, so the GIF (made at the screen's pixels) isn't resampled.
        const z = zoom();
        const left = Math.round((SLOT / 2 - (s.box.x + s.box.w / 2)) * z) / z;
        const top = Math.round((ground - (s.box.y + s.box.h)) * z) / z;
        headY = ground - s.box.h;
        const shadowW = Math.max(14, Math.round(s.box.w * 0.7));
        body = div()
          .child(div().absolute().left(SLOT / 2 - shadowW / 2).top(ground - 2).w(shadowW).h(6).rounded_full().bg("#00000030"))
          .child(image(s.path).absolute().left(left).top(top).w(s.w).h(s.h));
      } else {
        // Loading (or no ImageMagick): a little Poké Ball waits in its place.
        const r = 9;
        headY = ground - 2 * r;
        body = div()
          .absolute().left(SLOT / 2 - r).top(ground - 2 * r).size(2 * r)
          .rounded_full().overflow_hidden().border_1().border_color(t.foreground)
          .when(meta === "loading" || meta === undefined, (el) => el.loop("opacity", { from: 0.35, to: 1, period: 1200 }))
          .child(div().absolute().left(0).top(0).w(2 * r).h(r).bg("#e3350d"))
          .child(div().absolute().left(0).top(r).w(2 * r).h(r).bg("#f4f4f4"))
          .child(div().absolute().left(r - 3).top(r - 3).size(6).rounded_full().bg("#f4f4f4").border_1().border_color(t.foreground));
      }

      const bubble =
        m.up && mood !== "blocked" ? div().px(6).rounded(7).bg(t.solid).text_color(t.solid_foreground ?? "#ffffff").font_bold().child(`Lv ${m.up.level}!`)
        : mood === "blocked" ? div().px(6).rounded(7).bg(t.blocked).text_color("#ffffff").font_bold().child("!")
            .loop("opacity", { from: 0.7, to: 1, period: 900 })
        : mood === "done" ? div().px(6).rounded(7).bg(t.done).text_color("#ffffff").font_bold().child("✓")
        : mood === "sleep" ? div().text_color(t.muted).frames(["z", "zZ", "zZz", "zZ"], 700)
        : null;

      const name = hovered ? `${nameFor(a)} · ${tag}` : tag;
      root.child(
        div()
          .id(`mon-${a.address}`)
          .absolute()
          .top(0)
          .h_full()
          .w(SLOT)
          .left(Math.round((x - SLOT / 2) * zoom()) / zoom())
          .transition("left", { duration: Math.max(1, Math.round(m.moving ? m.dur : m.dur || 150)), easing: "linear" })
          .cursor_pointer()
          .on_hover((h, cx) => {
            const next = h ? a.address : this.hover === a.address ? null : this.hover;
            if (next !== this.hover) { this.hover = next; cx.notify(); }
          })
          .on_click(() => (a.pane ? run("pane.focus", { pane: a.pane }) : run("agent.focus", { terminal: a.address })))
          .on_mouse_down("right", (_e, cx) => {
            cx.stop_propagation();
            this.openPicker(a, id, tag);
          })
          .child(body)
          .when(!!bubble, (el) =>
            el.child(h_flex().absolute().left(0).w(SLOT).top(Math.max(2, headY - 22)).justify_center().text_size(12.5).child(bubble)))
          .when(showTag.has(a.address), (el) => el.child(
            h_flex()
              .absolute().left(4).w(SLOT - 8).top(ground + 6).h(LABEL_H)
              .justify_center().items_center()
              .child(
                // Over a scene the tag sits on a pill of the chrome, so it reads on grass and water alike.
                h_flex().min_w(0).h(LABEL_H).px(scene ? 6 : 0).gap(4).items_center().rounded(LABEL_H / 2)
                  .when(!!scene, (p) => p.bg(alpha(t.chrome, "d9")))
                  .child(div().flex_none().size(6).rounded_full().bg(t[a.status] ?? t.idle))
                  .when(isShiny(a), (p) => p.child(div().flex_none().text_size(11).text_color("#ffe066").child("★")))
                  .when(!!levelOf(a), (p) => p.child(div().flex_none().text_size(9.5).text_color(t.solid).child(levelOf(a))))
                  .child(
                    div().min_w(0).truncate().text_size(10.5)
                      .text_color(hovered || a.focused ? t.foreground : scene ? t.foreground : t.muted)
                      .child(name),
                  ),
              ),
          )),
      );
    }
    return root.child(this.pcButton(t));
  }

  // ---- the picker (opened as a dialog with props { picker, slot, current, tag }) ----

  initPicker(cx) {
    this.filter = "";
    this.icons = "loading";
    this.input = InputState.new({ placeholder: "Search by name, number or gen 1–9…" });
    this.input.on("change", (_e, cx) => { this.filter = this.input.value(); cx.notify(); });
    this.input.on("submit", () => {
      const shown = matches(this.input.value());
      if (shown.length === 1) this.choose(shown[0]);
    });
    this.input.focus();
    cx.timer.after(300, () => this.input.focus());
    cx.spawn(async (cx) => {
      try {
        await ensureIcons();
        this.icons = "ready";
      } catch {
        this.icons = "failed";
      }
      cx.notify();
    });
  }

  // Switches every Pokémon's cries and plays the agent's Pokémon in the new set, as a preview.
  setCries(set, cx) {
    if (set === "off") { setShared(CRIES_OFF_KEY, true); this.previewing = null; cx.notify(); return; }
    setShared(CRIES_OFF_KEY, false);
    setShared(CRY_KEY, set);
    this.previewing = set;
    cx.notify();
    const id = props()?.current;
    if (!(id >= 1)) return;
    cx.spawn(async (cx) => {
      let path = null;
      try { path = await ensureCry(id, nameOf(id), set); if (this.cryFailed === set) this.cryFailed = null; } catch { this.cryFailed = set; }
      if (this.previewing === set) { this.previewing = null; cx.notify(); }
      if (path && crySet() === set) playSound(path);
    });
  }

  cryToggle(t, cx) {
    const off = criesOff();
    const on = off ? "off" : crySet();
    const opts = [...CRY_SETS, { id: "off", label: "Off" }];
    return h_flex().items_center().gap(10).flex_none()
      .child(div().text_size(11.5).text_color(t.muted).child("Cries"))
      .child(h_flex().p(2).gap(2).rounded(8).bg(t.background).border_1().border_color(t.border)
        .children(opts.map((s) => div()
          .id(`cries-${s.id}`)
          .px(10).h(24).flex().items_center().rounded(6).text_size(11.5).cursor_pointer()
          .bg(s.id === on ? t.selected : "#00000000")
          .text_color(s.id === on ? t.foreground : t.muted)
          .hover((el) => el.bg(t.hover))
          .on_click((_e, cx) => this.setCries(s.id, cx))
          .child(s.label))))
      .child(div().text_size(11).text_color(t.dim).child(
        off ? "Herdr's usual alert sounds instead"
          : this.previewing ? "Fetching the cry…"
          : this.cryFailed === on ? "Couldn't fetch that cry here"
          : "for every Pokémon · plays a preview"));
  }

  // Which scenery is behind the strip: Shuffle (every game in turn), one game, or Off.
  sceneToggle(t) {
    const on = sceneChoice();
    const opts = [{ id: "shuffle", label: "Shuffle" }, ...GAMES.map((g) => ({ id: g.id, label: g.label })), { id: "off", label: "Off" }];
    return h_flex().items_start().gap(10).flex_none()
      .child(div().w(36).pt(5).flex_none().text_size(11.5).text_color(t.muted).child("Scene"))
      .child(h_flex().flex_1().min_w(0).flex_wrap().gap(4)
        .children(opts.map((o) => div()
          .id(`scene-${o.id}`)
          .px(9).h(24).flex().items_center().rounded(6).text_size(11.5).cursor_pointer()
          .border_1().border_color(o.id === on ? t.border : "#00000000")
          .bg(o.id === on ? t.selected : "#00000000")
          .text_color(o.id === on ? t.foreground : t.muted)
          .hover((el) => el.bg(t.hover))
          .on_click((_e, cx) => { setShared(SCENE_KEY, o.id); cx.notify(); })
          .child(o.label))));
  }

  choose(id) {
    const p = props();
    const save = game();
    if (save?.panes[p.slot]) { P.chooseSpecies(save, p.slot, id, Date.now()); commit(save); }
    else savePicks({ [p.slot]: id });
    closeOverlay(p.overlay);
  }

  renderPicker(cx) {
    const t = theme();
    const p = props() ?? {};
    const shown = matches(this.filter);
    return v_flex()
      .id("pokemon-picker")
      .size_full()
      .min_h(0)
      .p(18)
      .gap(12)
      .bg(t.popover)
      .child(
        h_flex().items_center().justify_between()
          .child(
            v_flex().min_w(0).gap(2)
              .child(div().text_size(15).font_semibold().text_color(t.foreground).child("Choose a Pokémon"))
              .child(div().text_size(11.5).text_color(t.muted).truncate().child(`for ${p.tag ?? "this agent"} · now ${nameOf(p.current)}`)),
          )
          .child(h_flex().flex_none().items_center().gap(12)
            .when(!!rawGame()?.panes[p.slot], (el) => el.child(div().id("see-in-pc").px(10).h(26).flex().items_center().rounded(6).cursor_pointer()
              .bg(t.raised).border_1().border_color(t.border).text_size(11.5).text_color(t.foreground).hover((s) => s.bg(t.hover))
              .on_click(() => { closeOverlay(p.overlay); this.openPc(rawGame()?.panes[p.slot]); })
              .child("See it in the PC")))
            .child(div().text_size(11).text_color(t.dim).child("Esc"))),
      )
      .child(div().text_size(11).text_color(t.muted).child("One you have in the box comes with its level; a new one starts at Lv 5. The one it has now goes to the box."))
      .child(this.cryToggle(t, cx))
      .child(this.sceneToggle(t))
      .child(
        Input.new(this.input).h(34).flex_none().px(10).rounded(8).border_1().border_color(t.accent)
          .bg(t.background).text_size(12.5).text_color(t.foreground),
      )
      .when(this.icons === "failed", (el) =>
        el.child(div().text_size(11).text_color(t.muted).child("Couldn't download the icons; names only.")))
      .child(
        div().flex_1().min_h(0).overflow_y_scrollbar().child(
          h_flex().flex_wrap().gap(6).children(
            shown.map((id) => {
              const current = id === p.current;
              return v_flex()
                .id(`pick-${id}`)
                .w(92).h(96).flex_none()
                .items_center().justify_center().gap(2)
                .rounded(8).border_1()
                .border_color(current ? t.accent : "#00000000")
                .bg(current ? t.selected : "#00000000")
                .hover((s) => s.bg(t.hover))
                .cursor_pointer()
                .on_click(() => this.choose(id))
                .child(
                  this.icons === "ready"
                    ? image(iconPath(id)).w(80).h(60).flex_none()
                    : div().w(80).h(60).flex_none(),
                )
                .child(div().text_size(9.5).text_color(t.dim).child(dexNo(id)))
                .child(div().w_full().px(2).text_center().truncate().text_size(11).text_color(t.foreground).child(NAMES[id - 1]));
            }),
          ),
        ),
      );
  }
}
