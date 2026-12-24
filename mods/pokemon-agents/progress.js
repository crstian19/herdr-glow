// The saved game: which Pokémon you own, how they grew, eggs, medals and achievements. Pure: no
// herdr imports, every function takes the save (a private copy) and changes it, and `events` gets
// what the strip should celebrate.
//
// The one unit of work is a finished turn: herdr-core counts them per terminal (`turn` goes up when
// an agent stops working), so turns finished while Herdr was closed still count, and none twice.
import { generationOf } from "./pick.js";
import { nameOf } from "./names.js";
import { typesOf, evolutionsOf, isFinal, basesFor, LEGENDARY, REGIONS, MEDAL_TURNS, speciesIn } from "./dex.js";

export const SAVE_KEY = "pokemon-agents.save";
export const START_LEVEL = 5;
export const MAX_LEVEL = 100;
export const REST_LEVEL = 60; // fully evolved and this strong: stays in the box unless you take it out
export const EGG_TURNS = 30; // turns to hatch the egg in the incubator
export const EGG_SLOTS = 6;
const EGG_EVERY = { turns: 100, prs: 20, streak: 7 };
export const SHINY_ODDS = 50;
export const SHINY_ODDS_STREAK = 25; // with a week's streak
const SHINY_ODDS_EGG = 20;
const LONG_TURN = 10 * 60 * 1000;
const QUICK_TURN = 45 * 1000;
const HABIT_TURNS = 10; // turns before a Pokémon shows a personality
const TURNS_KEPT = 800; // terminals whose turn count is remembered
const DAYS_KEPT = 400;
const PRS_KEPT = 20000;

// ---- levels ---------------------------------------------------------------------

// Quick at first (Lv 11 after 10 turns), slow later (Lv 21 at 50, 62 at 500, 100 around 1300).
export const levelOf = (xp) => Math.min(MAX_LEVEL, START_LEVEL + Math.floor(2 * Math.max(0, xp) ** 0.54 + 1e-9));
export const xpFor = (level) => (level <= START_LEVEL ? 0 : Math.ceil(((level - START_LEVEL) / 2) ** (1 / 0.54) - 1e-9));
// How far into its level, 0..1, and the turns left to the next one.
export function levelProgress(xp) {
  const level = levelOf(xp);
  if (level >= MAX_LEVEL) return { level, part: 1, left: 0 };
  const from = xpFor(level);
  const to = xpFor(level + 1);
  return { level, part: (xp - from) / Math.max(1, to - from), left: to - xp };
}

export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15; // FNV's low bits follow the last characters closely
  h = Math.imul(h, 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

// ---- the save -------------------------------------------------------------------

const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const num = (v) => (Number.isFinite(v) ? v : 0);
const STATS = ["turns", "ms", "longest", "night", "sub", "evolved", "hatched", "shinies", "team", "prs"];

export function newSave(now) {
  return {
    v: 1, at: now, next: 1, mons: {}, panes: {}, turns: {}, dex: {}, days: {}, hours: Array(24).fill(0),
    gens: Array(REGIONS.length).fill(0), apps: {}, stats: Object.fromEntries(STATS.map((k) => [k, 0])),
    medals: {}, champions: {}, done: {}, eggs: [], marks: { turns: 0, prs: 0, streak: 0, paid: {} }, prs: { seen: [], at: 0 }, off: [],
  };
}

// A private, complete copy of what's stored; null when there is no usable save yet.
export function readSave(raw) {
  if (!raw || typeof raw !== "object" || raw.v !== 1 || !(raw.at > 0)) return null;
  const s = JSON.parse(JSON.stringify(raw));
  const base = newSave(s.at);
  for (const k of ["mons", "panes", "turns", "dex", "days", "apps", "medals", "champions", "done"]) s[k] = obj(s[k]);
  s.stats = Object.fromEntries(STATS.map((k) => [k, num(obj(s.stats)[k])]));
  s.marks = { ...base.marks, ...obj(s.marks), paid: obj(s.marks?.paid) };
  s.prs = { seen: Array.isArray(s.prs?.seen) ? s.prs.seen : [], at: num(s.prs?.at) };
  for (const k of ["hours", "gens"]) s[k] = base[k].map((_, i) => num(s[k]?.[i]));
  s.prs.seen = s.prs.seen.map((id) => (String(id).includes("#") ? prKey(id) : id));
  s.eggs = Array.isArray(s.eggs) ? s.eggs : [];
  s.off = REGIONS.map((_, i) => i + 1).filter((gen) => Array.isArray(s.off) && s.off.includes(gen));
  if (s.off.length === REGIONS.length) s.off = [];
  for (const [uid, m] of Object.entries(s.mons)) if (!(Number.isInteger(m?.id) && m.id >= 1)) delete s.mons[uid];
  for (const [pane, uid] of Object.entries(s.panes)) if (!s.mons[uid]) delete s.panes[pane];
  s.next = Math.max(num(s.next), 1, ...Object.keys(s.mons).map((k) => Number(k) + 1 || 1));
  return s;
}

const pad2 = (n) => String(n).padStart(2, "0");
export function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

// Days in a row with work, up to today. Today without work yet doesn't break it, nor does a free weekend.
export const streakOf = (days, now) => streakIn(days, now).n;

function streakIn(days, now) {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  let n = 0, from = "";
  for (let i = 0; i < DAYS_KEPT; i++) {
    const key = dayKey(d.getTime());
    if (days[key] > 0) { n += 1; from = key; }
    else if (i > 0 && d.getDay() % 6 !== 0) break;
    d.setDate(d.getDate() - 1);
  }
  return { n, from };
}

// ---- the generations you play with ------------------------------------------------

export const wantsGen = (save, gen) => !(save.off ?? []).includes(gen);
export const wants = (save, id) => wantsGen(save, generationOf(id));
const basesOf = (save) => basesFor((gen) => wantsGen(save, gen));

// Turns a generation on or off. The last one stays on: somebody has to come.
export function toggleGen(save, gen, now = Date.now()) {
  save.offAt = now;
  if (!wantsGen(save, gen)) save.off = save.off.filter((g) => g !== gen);
  else if (save.off.length < REGIONS.length - 1) save.off = [...save.off, gen].sort((a, b) => a - b);
}

export const unwantedPanes = (save) => Object.keys(save.panes).filter((pane) => !wants(save, save.mons[save.panes[pane]].id));

// Sends every working Pokémon of a generation that's off to the box, and brings its agent another.
export function swapUnwanted(save, now, events) {
  for (const pane of unwantedPanes(save)) {
    const { space } = save.mons[save.panes[pane]];
    toBox(save, pane, now);
    joinTeam(save, { pane, space }, now, events);
  }
}

// ---- who a Pokémon is -----------------------------------------------------------

export const PERSONALITIES = {
  Leader: "sends sub-agents to do the work",
  "Night owl": "works at night",
  Marathoner: "takes long turns",
  "Early bird": "works early in the morning",
  Sprinter: "takes quick turns",
  Steady: "a bit of everything",
};
// How it works, from its habits; null until it has done enough turns to tell.
export function personalityOf(m) {
  const h = m.habits ?? {};
  const n = num(h.n);
  if (n < HABIT_TURNS) return null;
  if (num(h.sub) / n >= 0.3) return "Leader";
  if (num(h.night) / n >= 0.4) return "Night owl";
  if (num(h.long) / n >= 0.3) return "Marathoner";
  if (num(h.early) / n >= 0.4) return "Early bird";
  if (num(h.quick) / n >= 0.5) return "Sprinter";
  return "Steady";
}
export const paceOf = (m) => ({ Sprinter: 1.4, Marathoner: 0.75 })[m && personalityOf(m)] ?? 1;

const EEVEE = 133;
const EEVEE_BY = { "Night owl": 197, "Early bird": 196, Leader: 700, Marathoner: 134, Sprinter: 135, Steady: 136 };

// What it evolves into at its level, or null. Eevee follows its personality; any other with a
// choice takes a form you haven't registered yet. Never one of a generation that's off.
export function evolutionFor(save, uid) {
  const m = save.mons[uid];
  const options = evolutionsOf(m.id).filter(([id, level]) => level <= levelOf(m.xp) && wants(save, id)).map(([id]) => id);
  if (!options.length) return null;
  if (m.id === EEVEE && options.includes(EEVEE_BY[personalityOf(m)])) return EEVEE_BY[personalityOf(m)];
  const fresh = options.filter((id) => !save.dex[id]);
  const from = fresh.length ? fresh : options;
  return from[hash(`${m.was ?? uid}:${m.id}`) % from.length];
}

const register = (save, id, now, shiny) => {
  const cur = save.dex[id];
  save.dex[id] = { at: cur?.at ?? now, n: (cur?.n ?? 0) + 1, ...(cur?.shiny || shiny ? { shiny: true } : {}) };
};

function addMon(save, id, now, more) {
  // With several computers sharing the game, each names its own; the rest of the name says what it
  // came from, so an egg that hatches on two of them is one Pokémon.
  const n = String(save.next++);
  const own = save.me ? `${save.me}.${n}.${now.toString(36)}` : n;
  const uid = save.me && more.from && !save.mons[more.from] ? more.from : own;
  save.mons[uid] = { id, xp: 0, met: { at: now, id, how: more.how ?? "agent" }, ...(more.shiny ? { shiny: true } : {}), ...(more.space ? { space: more.space } : {}) };
  register(save, id, now, more.shiny);
  if (more.shiny) save.stats.shinies += 1;
  return uid;
}

export const paneOf = (save, uid) => Object.keys(save.panes).find((p) => save.panes[p] === uid) ?? null;
export const isResting = (m) => isFinal(m.id) && levelOf(m.xp) >= REST_LEVEL;
// Out with an agent on another computer that shares this game.
// A computer silent for this long no longer holds its Pokémon.
const AWAY_FOR = 3 * 86400e3;
export const isAway = (save, uid, now) => !paneOf(save, uid)
  && Object.values(obj(save.others)).some((d) => d.at > now - AWAY_FOR && d.out.includes(uid));
const used = (save) => new Set(Object.values(save.panes).map((uid) => save.mons[uid].id));

// A species nobody has met yet, from `pool`; one you know when they all are.
function newcomer(save, pool, seed, taken = new Set()) {
  const free = pool.filter((id) => !taken.has(id));
  const fresh = free.filter((id) => !save.dex[id]);
  const from = fresh.length ? fresh : free.length ? free : pool;
  return from[seed % from.length];
}

const OLD_FRIENDS = 4; // one new agent in this many brings a new Pokémon even with others waiting in the box

// Gives a new agent its Pokémon: the one its pane had, else one waiting in the box (a hatchling
// first, then one from the same space, then the last put away), else a new one.
export function joinTeam(save, a, now, events) {
  const boxed = Object.keys(save.mons).filter((uid) => !paneOf(save, uid) && !isAway(save, uid, now) && wants(save, save.mons[uid].id));
  const back = boxed.find((uid) => save.mons[uid].pane === a.pane);
  const taken = used(save);
  const waiting = hash(`${a.pane}:new`) % OLD_FRIENDS === 0 ? [] : boxed.filter((uid) => !isResting(save.mons[uid]) && !taken.has(save.mons[uid].id));
  const score = (uid) => {
    const m = save.mons[uid];
    return (m.met.how === "egg" && !m.xp ? 4e15 : 0) + (a.space && m.space === a.space ? 2e15 : 0) + num(m.out);
  };
  let uid = back ?? waiting.sort((x, y) => score(y) - score(x))[0];
  if (!uid) {
    const odds = streakOf(save.days, now) >= EGG_EVERY.streak ? SHINY_ODDS_STREAK : SHINY_ODDS;
    const shiny = hash(`${a.pane}:${now}:shiny`) % odds === 0;
    uid = addMon(save, newcomer(save, basesOf(save), hash(a.pane), taken), now, { shiny, space: a.space });
    if (shiny) events.push({ type: "shiny", uid });
  }
  save.panes[a.pane] = uid;
  delete save.mons[uid].out;
  if (a.space) save.mons[uid].space = a.space;
  return uid;
}

export function toBox(save, pane, now) {
  const uid = save.panes[pane];
  if (!uid) return;
  delete save.panes[pane];
  for (const m of Object.values(save.mons)) if (m.pane === pane) delete m.pane; // only the last one comes back to it
  Object.assign(save.mons[uid], { pane, out: now });
}

// You choose who works with an agent. A Pokémon with another agent swaps places with this one.
export function assignTo(save, pane, uid, now) {
  if (!save.mons[uid] || save.panes[pane] === uid) return;
  const other = paneOf(save, uid);
  const mine = save.panes[pane];
  if (other && mine) save.panes[other] = mine;
  else if (other) delete save.panes[other];
  else toBox(save, pane, now);
  save.panes[pane] = uid;
  delete save.mons[uid].out;
}

// The picker: a species for this agent. One you own keeps its level; otherwise a new one at Lv 5.
export function chooseSpecies(save, pane, id, now) {
  const mine = save.mons[save.panes[pane]];
  if (mine?.id === id) return;
  const own = Object.keys(save.mons).filter((uid) => save.mons[uid].id === id && !paneOf(save, uid) && !isAway(save, uid, now));
  const uid = own.sort((a, b) => save.mons[b].xp - save.mons[a].xp)[0] ?? addMon(save, id, now, { how: "chosen", space: mine?.space });
  assignTo(save, pane, uid, now);
}

// ---- eggs -----------------------------------------------------------------------

export const EGG_WHY = { turns: "100 turns together", prs: "20 merged pull requests", streak: "a 7-day streak" };
// The same egg on every computer that shares the game (`gid`): all of them count the same pull
// requests and the same streak. In a game that grew apart, it's another egg.
export const eggKey = (e) => {
  const when = { prs: () => "", streak: () => dayKey(e.at) }[e.why]?.() ?? e.at;
  return [e.why, e.gid ?? "", e.mark ?? e.at, when].filter((x) => x !== "").join(".");
};

export const eggUid = (e) => `egg.${eggKey(e)}`;

// What's due after joining what two computers did: eggs, medals, champions and achievements.
export function settle(save, now) {
  const events = [];
  REGIONS.forEach((_, i) => winMedals(save, i + 1, now, events));
  eggsDue(save, now, events);
  checkAchievements(save, now, events);
  return events;
}

// Eggs already given, counted in what earned them. A streak's go by the day it began: a computer
// that missed a day sees a shorter streak, and must not pay the long one again once they're joined.
function eggMarks(save, run) {
  const { paid } = save.marks;
  if (save.marks.streak) { // a save from before this was kept by day
    if (run.n >= save.marks.streak) paid[run.from] = save.marks.streak;
    save.marks.streak = 0;
  }
  const streak = Math.max(0, ...Object.keys(paid).filter((day) => run.n && day >= run.from).map((day) => paid[day]));
  return { turns: save.marks.turns, prs: save.marks.prs, streak };
}

function eggsDue(save, now, events) {
  const run = streakIn(save.days, now);
  const at = { turns: save.stats.turns, prs: save.stats.prs, streak: run.n };
  const marks = eggMarks(save, run);
  const mark = (why, n) => {
    marks[why] = n;
    if (why !== "streak") save.marks[why] = n;
    else if (n > 0) save.marks.paid[run.from] = n;
  };
  for (const why of Object.keys(EGG_EVERY)) {
    while (at[why] - marks[why] >= EGG_EVERY[why]) {
      if (save.eggs.length >= EGG_SLOTS) { mark(why, at[why] - EGG_EVERY[why]); break; } // one waits for a free slot
      mark(why, marks[why] + EGG_EVERY[why]);
      save.eggs.push({ n: 0, why, at: now, mark: marks[why], ...(save.gid ? { gid: save.gid } : {}) });
      events.push({ type: "egg", why });
    }
  }
}

// The generation you know least of, among the ones that are on and still have someone new: that's where the next egg comes from.
function leastKnown(save) {
  const bases = basesOf(save);
  const fresh = new Set(bases.filter((id) => !save.dex[id]).map(generationOf));
  const part = REGIONS.map((_, i) => {
    if (!(fresh.size ? fresh.has(i + 1) : wantsGen(save, i + 1))) return Infinity;
    const all = speciesIn(i + 1);
    return all.filter((id) => save.dex[id]).length / all.length;
  });
  return part.indexOf(Math.min(...part)) + 1;
}

function warmEgg(save, now, events) {
  const egg = save.eggs[0];
  if (!egg || ++egg.n < EGG_TURNS) return;
  save.eggs.shift();
  const gen = leastKnown(save);
  const seed = hash(`egg:${egg.at}:${save.next}`);
  const id = newcomer(save, basesOf(save).filter((b) => generationOf(b) === gen), seed);
  const shiny = hash(`egg:${egg.at}:${save.next}:shiny`) % SHINY_ODDS_EGG === 0;
  const uid = addMon(save, id, now, { how: "egg", shiny, from: eggUid(egg) });
  save.mons[uid].out = now;
  save.stats.hatched += 1;
  events.push({ type: "hatch", uid });
}

// ---- medals and achievements ------------------------------------------------------

export const medalKey = (gen, i) => `${gen}-${i}`;
function winMedals(save, gen, now, events) {
  MEDAL_TURNS.forEach((need, i) => {
    const key = medalKey(gen, i);
    if (save.gens[gen - 1] < need || save.medals[key]) return;
    save.medals[key] = now;
    events.push({ type: "medal", gen, i });
  });
  if (save.champions[gen] || save.gens[gen - 1] < MEDAL_TURNS.at(-1)) return;
  save.champions[gen] = now;
  const legends = LEGENDARY.filter((id) => generationOf(id) === gen);
  const uid = addMon(save, newcomer(save, legends, hash(`champion:${gen}:${save.at}`)), now, { how: "champion", from: `champion.${save.gid}.${gen}` });
  save.mons[uid].out = now;
  events.push({ type: "champion", gen, uid });
}

const best = (save) => Math.max(0, ...Object.values(save.mons).map((m) => levelOf(m.xp)));
const met = (save) => Object.keys(save.dex).map(Number);
const HOUR = 3600 * 1000;
const tiers = (id, text, value, list) => list.map(([goal, name]) => ({ id: `${id}-${goal}`, name, text: text(goal).replace(/\d{4,}/, (n) => n.replace(/\B(?=(\d{3})+$)/g, ",")), goal, value }));
const s = (n) => (n === 1 ? "" : "s");
export const ACHIEVEMENTS = [
  ...tiers("turns", (n) => `Finish ${n} turns`, (g) => g.stats.turns, [[100, "Rookie Trainer"], [1000, "Ace Trainer"], [5000, "Veteran"], [20000, "Pokémon Master"]]),
  ...tiers("level", (n) => `Raise a Pokémon to Lv ${n}`, best, [[25, "Growing up"], [50, "Battle ready"], [75, "Elite"], [100, "Maxed out"]]),
  ...tiers("evolved", (n) => `Evolve ${n} Pokémon`, (g) => g.stats.evolved, [[1, "What? It's evolving!"], [10, "Evolution Lab"], [50, "Professor"]]),
  ...tiers("dex", (n) => `Register ${n} species`, (g) => met(g).length, [[10, "Field notes"], [50, "Collector"], [151, "The original number"], [500, "Living encyclopedia"]]),
  ...tiers("gens", (n) => `Meet Pokémon of ${n} generations`, (g) => new Set(met(g).map(generationOf)).size, [[9, "World tour"]]),
  ...tiers("types", (n) => `Meet all ${n} types`, (g) => new Set(met(g).flatMap((id) => typesOf(id).map((t) => t.id))).size, [[18, "Type expert"]]),
  ...tiers("hatched", (n) => `Hatch ${n} egg${s(n)}`, (g) => g.stats.hatched, [[1, "Oh?"], [10, "Day Care"], [50, "Breeder"]]),
  ...tiers("shinies", (n) => `Meet ${n} shiny Pokémon`, (g) => g.stats.shinies, [[1, "Sparkle"], [5, "Shiny hunter"]]),
  ...tiers("prs", (n) => `Get ${n} pull request${s(n)} merged`, (g) => g.stats.prs, [[1, "Shipped"], [100, "Release train"], [1000, "Mainline"]]),
  ...tiers("streak", (n) => `Work ${n} days in a row (free weekends don't break it)`, (g, now) => streakOf(g.days, now), [[7, "One good week"], [30, "On a roll"]]),
  ...tiers("night", (n) => `Finish ${n} turns at night`, (g) => g.stats.night, [[100, "Night shift"]]),
  ...tiers("longest", () => "Finish a turn of an hour or more", (g) => Math.floor(g.stats.longest / HOUR), [[1, "Marathon"]]),
  ...tiers("team", (n) => `Have ${n} agents working at once`, (g) => g.stats.team, [[3, "Double battle"], [6, "Full party"]]),
  ...tiers("sub", (n) => `Finish ${n} sub-agent turns`, (g) => g.stats.sub, [[10, "Delegation"], [100, "Gym Leader"]]),
  ...tiers("medals", (n) => `Win ${n} medals`, (g) => Object.keys(g.medals).length, [[8, "Medal case"], [36, "Halfway there"], [72, "Every last one"]]),
  ...tiers("champions", (n) => `Become Champion of ${n} region${s(n)}`, (g) => Object.keys(g.champions).length, [[1, "Champion"], [9, "World Champion"]]),
];

export function checkAchievements(save, now, events) {
  for (const a of ACHIEVEMENTS) {
    if (save.done[a.id] || a.value(save, now) < a.goal) continue;
    save.done[a.id] = now;
    events.push({ type: "achievement", id: a.id });
  }
}

// ---- turns ------------------------------------------------------------------------

const isNight = (h) => h >= 22 || h < 6;
const isEarly = (h) => h >= 6 && h < 9;

// One finished turn by the Pokémon `uid`. `ms`: how long it took, when known; `sub`: a sub-agent did it.
export function finishTurn(save, uid, { now, ms = 0, sub = false, app = null }, events) {
  const m = save.mons[uid];
  const before = levelOf(m.xp);
  const hour = new Date(now).getHours();
  const bump = (o, k, n = 1) => { o[k] = num(o[k]) + n; };
  m.xp += 1;
  m.ms = num(m.ms) + ms;
  m.longest = Math.max(num(m.longest), ms);
  m.last = now;
  m.habits ??= {};
  bump(m.habits, "n");
  if (sub) bump(m.habits, "sub");
  if (isNight(hour)) bump(m.habits, "night");
  if (isEarly(hour)) bump(m.habits, "early");
  if (ms >= LONG_TURN) bump(m.habits, "long");
  if (ms > 0 && ms < QUICK_TURN) bump(m.habits, "quick");
  const day = dayKey(now);
  bump(save.days, day);
  for (const old of Object.keys(save.days).sort().slice(0, -DAYS_KEPT)) delete save.days[old];
  save.hours[hour] += 1;
  if (app) bump(save.apps, app);
  save.stats.turns += 1;
  save.stats.ms += ms;
  save.stats.longest = Math.max(save.stats.longest, ms);
  if (isNight(hour)) save.stats.night += 1;
  if (sub) save.stats.sub += 1;

  const gen = generationOf(m.id);
  save.gens[gen - 1] += 1;
  const level = levelOf(m.xp);
  if (level > before) events.push({ type: "level", uid, level });
  if (level > before || level === MAX_LEVEL) { // at the top there's no next level to wait for
    const next = evolutionFor(save, uid);
    if (next) {
      (m.past ??= []).push({ id: m.id, level, at: now });
      events.push({ type: "evolve", uid, from: m.id, to: next });
      m.id = next;
      register(save, next, now, m.shiny);
      save.stats.evolved += 1;
    }
  }
  winMedals(save, gen, now, events);
  warmEgg(save, now, events);
}

// Panes whose agent has been gone for `after` ms. `missing` (pane -> since when) is kept up to date
// here. An agent on a machine that's out of reach isn't gone; nor, while any machine is, one whose
// machine isn't known (`homes`: pane -> machine, null for this computer).
export function gonePanes({ panes, here, missing, homes, machines, now, after }) {
  const away = new Set(machines.filter((m) => m.layout !== "ready").map((m) => m.name));
  const held = (pane) => (pane in homes ? away.has(homes[pane]) : away.size > 0);
  for (const pane of Object.keys(missing)) if (here.has(pane) || !panes[pane] || held(pane)) delete missing[pane];
  for (const pane of Object.keys(panes)) if (!here.has(pane) && !held(pane)) missing[pane] ??= now;
  return Object.keys(missing).filter((pane) => now - missing[pane] >= after);
}

// Times each stretch of work: `began` and `took` (address -> ms) are kept up to date here. An agent
// that's gone takes its unfinished stretch with it.
export function timeTurns(list, began, took, now) {
  const live = new Set(list.map((a) => a.address));
  for (const o of [began, took]) for (const address of Object.keys(o)) if (!live.has(address)) delete o[address];
  for (const a of list) {
    if (a.status === "working") began[a.address] ??= a.since ?? now;
    else if (began[a.address]) {
      took[a.address] = Math.max(0, now - began[a.address]);
      delete began[a.address];
    }
  }
}

const termKey = (t) => `${t.address}@${t.created_ms ?? 0}`;

// Starts the game from what's already running: each agent keeps the Pokémon it had, at the level
// its turns so far give it, and every species seen before is in the Pokédex. Nothing to celebrate.
export function startGame({ agents, terminals, picks, now }) {
  const save = newSave(now);
  for (const id of new Set(Object.values(obj(picks)))) if (id >= 1) register(save, id, now, false);
  const turns = Object.fromEntries(terminals.map((t) => [t.address, num(t.turn)]));
  for (const t of terminals) save.turns[termKey(t)] = num(t.turn);
  for (const a of agents) {
    const id = picks?.[a.pane];
    if (!a.pane || !(id >= 1)) continue;
    const known = !!save.dex[id];
    const uid = addMon(save, id, now, { space: a.space });
    if (known) save.dex[id].n -= 1;
    const xp = turns[a.address] ?? 0;
    save.mons[uid].xp = xp;
    save.panes[a.pane] = uid;
    save.gens[generationOf(id) - 1] += xp;
    save.stats.turns += xp;
  }
  REGIONS.forEach((_, i) => winMedals(save, i + 1, now, []));
  save.marks.turns = save.stats.turns;
  checkAchievements(save, now, []);
  return save;
}

// The paned agent a terminal works for: itself, or whoever started it, however far up.
function bossOf(t, byAddress, paned) {
  const seen = new Set();
  for (let cur = t; cur && !seen.has(cur.address); cur = byAddress.get(cur.parent)) {
    seen.add(cur.address);
    if (paned.has(cur.address)) return cur.address;
  }
  return null;
}

// Which agent's Pokémon each terminal works for, and how many turns it has finished that aren't
// counted yet. A terminal older than the game that it never saw starts counting now; a new one,
// from its first turn. One with no agent behind it (yet) is left for later, so nothing is lost
// while Herdr is still starting.
function owedTurns(save, agents, terminals) {
  const byAddress = new Map(terminals.map((t) => [t.address, t]));
  const paned = new Map(agents.filter((a) => a.pane).map((a) => [a.address, a]));
  return terminals.flatMap((t) => {
    const boss = bossOf(t, byAddress, paned);
    if (!boss) return [];
    const count = num(t.turn);
    const known = save.turns[termKey(t)] ?? (t.created_ms > (save.since ?? save.at) ? 0 : count);
    return [{ t, count, known, owner: paned.get(boss), sub: boss !== t.address }];
  });
}

// Whether the world moved since the save, without copying it: cheap enough for every tick.
export function needsSync(save, { agents, terminals, gone = [] }) {
  return gone.some((p) => save.panes[p])
    || agents.some((a) => a.pane && !save.panes[a.pane])
    || agents.filter((a) => a.status === "working").length > save.stats.team
    || owedTurns(save, agents, terminals).some(({ t, count }) => count !== (save.turns[termKey(t)] ?? 0));
}

// Brings the save up to the world: new agents get a Pokémon, closed ones (`gone` panes) hand theirs to
// the box, and every turn finished since last time counts. `took`: address -> ms of its last turn.
export function sync(save, { agents, terminals, gone = [], took = {}, now }) {
  const events = [];
  for (const pane of gone) toBox(save, pane, now);
  for (const a of agents) if (a.pane && !save.panes[a.pane]) joinTeam(save, a, now, events);
  save.stats.team = Math.max(save.stats.team, agents.filter((a) => a.status === "working").length);
  for (const { t, count, known, owner, sub } of owedTurns(save, agents, terminals)) {
    for (let i = known; i < count; i++) {
      finishTurn(save, save.panes[owner.pane], { now, ms: i === count - 1 ? num(took[t.address]) : 0, sub, app: owner.app }, events);
    }
    delete save.turns[termKey(t)]; // the most recently changed go last, so the oldest are the ones forgotten
    save.turns[termKey(t)] = count;
  }
  const live = new Set(terminals.map(termKey));
  for (const key of Object.keys(save.turns).filter((k) => !live.has(k)).slice(0, Math.max(0, Object.keys(save.turns).length - TURNS_KEPT))) delete save.turns[key];
  eggsDue(save, now, events);
  checkAchievements(save, now, events);
  return events;
}

// Pull requests merged since the game started, once each.
// Only a fingerprint is kept: the names of your repositories aren't needed to tell them apart.
const prKey = (id) => hash(id).toString(36) + hash(`${id}:2`).toString(36);

export function addMerged(save, ids, now) {
  const events = [];
  const seen = new Set(save.prs.seen);
  const fresh = [...new Set(ids.map(prKey))].filter((id) => !seen.has(id));
  save.prs = { seen: [...save.prs.seen, ...fresh].slice(-PRS_KEPT), at: now };
  save.stats.prs += fresh.length;
  if (fresh.length) events.push({ type: "merged", n: fresh.length });
  eggsDue(save, now, events);
  checkAchievements(save, now, events);
  return events;
}

// The pane -> dex number map the strip and the agents list draw from.
export const picksOf = (save) => Object.fromEntries(Object.entries(save.panes).map(([pane, uid]) => [pane, save.mons[uid].id]));

// ---- what to say about it -----------------------------------------------------------

export function messageFor(save, e) {
  const mon = save.mons[e.uid];
  const name = mon && `${mon.shiny ? "★ " : ""}${nameOf(mon.id)}`;
  switch (e.type) {
    case "evolve": return { title: `${nameOf(e.from)} evolved into ${nameOf(e.to)}!`, icon: e.to };
    case "hatch": return { title: `An egg hatched: ${name}!`, body: "It's waiting in the PC for your next agent.", icon: mon.id };
    case "shiny": return { title: `A shiny ${nameOf(mon.id)} joined your team!`, icon: mon.id };
    case "egg": return { title: "You got an egg!", body: `For ${EGG_WHY[e.why]}. It hatches after ${EGG_TURNS} turns.` };
    case "medal": return { title: `You won the ${REGIONS[e.gen - 1].medals[e.i].name}!`, body: `${REGIONS[e.gen - 1].name}, ${e.i + 1} of 8` };
    case "champion": return { title: `Champion of ${REGIONS[e.gen - 1].name}!`, body: `${name} came to meet you.`, icon: mon.id };
    case "achievement": {
      const a = ACHIEVEMENTS.find((x) => x.id === e.id);
      return { title: `Achievement: ${a.name}`, body: a.text };
    }
    default: return null;
  }
}
