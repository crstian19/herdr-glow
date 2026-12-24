// One game on several computers: what they share and how two copies become one. Pure, like
// progress.js.
//
// Every count is kept apart by the computer that made it, and only that computer raises it. The
// total is the sum, and joining two copies takes the larger number for each computer. So a copy can
// arrive by a server or in a file, twice, late or out of order, and nothing counts twice or goes
// down.
//
// Which agent has which Pokémon, turn counts of terminals and project names stay on each computer.
import * as P from "./progress.js";

const DAYS_KEPT = 400;
const VERSION = 2; // of the copies that travel
const BEFORE = "before"; // what was shared by version 1, which didn't tell computers apart
const BEAT = 12 * 3600e3; // a computer says it's still there this often
const STATS = ["turns", "ms", "night", "sub"]; // the other stats are records, or follow from the Pokémon

const copy = (x) => JSON.parse(JSON.stringify(x));
const num = (x) => (Number.isFinite(x) && x > 0 ? x : 0);
const keysOf = (...all) => [...new Set(all.flatMap((o) => Object.keys(o ?? {})))];
const most = (a, b) => Math.max(num(a), num(b));
const least = (a, b) => Math.min(a ?? Infinity, b ?? Infinity);
const each = (keys, f) => Object.fromEntries(keys.map((k) => [k, f(k)]));

export function same(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  return keysOf(a, b).every((k) => same(a[k], b[k]));
}

// ---- counts: { "day|20261224": 12, "mon|<uid>|xp": 40, ... } -------------------------

function countsOf(save) {
  const out = {};
  const put = (kind, all) => { for (const [k, n] of Object.entries(all ?? {})) if (num(n)) out[`${kind}|${k}`] = n; };
  put("stat", each(STATS, (k) => save.stats[k]));
  put("day", save.days);
  put("hour", save.hours);
  put("gen", save.gens);
  put("app", save.apps);
  put("mark", { turns: save.marks.turns });
  put("dex", each(Object.keys(save.dex), (id) => save.dex[id].n));
  put("egg", Object.fromEntries(save.eggs.map((e) => [P.eggKey(e), e.n])));
  for (const [uid, m] of Object.entries(save.mons)) {
    put(`mon|${uid}`, { xp: m.xp, ms: m.ms });
    put(`habit|${uid}`, m.habits);
  }
  return out;
}

function setCounts(save, counts) {
  const eggs = new Map(save.eggs.map((e) => [P.eggKey(e), e]));
  const set = {
    stat: (k, n) => { if (STATS.includes(k)) save.stats[k] = n; },
    day: (k, n) => { save.days[k] = n; },
    hour: (k, n) => { if (k < save.hours.length) save.hours[k] = n; },
    gen: (k, n) => { if (k < save.gens.length) save.gens[k] = n; },
    app: (k, n) => { save.apps[k] = n; },
    mark: (k, n) => { if (k === "turns") save.marks[k] = n; },
    dex: (k, n) => { if (save.dex[k]) save.dex[k].n = n; },
    egg: (k, n) => { if (eggs.has(k)) eggs.get(k).n = n; },
    mon: (k, n) => { const [uid, f] = k.split("|"); if (save.mons[uid]) save.mons[uid][f] = n; },
    habit: (k, n) => { const [uid, f] = k.split("|"); if (save.mons[uid]) (save.mons[uid].habits ??= {})[f] = n; },
  };
  for (const [key, n] of Object.entries(counts)) {
    const cut = key.indexOf("|");
    set[key.slice(0, cut)]?.(key.slice(cut + 1), n);
  }
}

const larger = (a, b) => each(keysOf(a, b), (k) => most(a?.[k], b?.[k]));

function sumOf(list) {
  const out = {};
  for (const counts of list) for (const [k, n] of Object.entries(counts)) out[k] = num(out[k]) + num(n);
  return out;
}

// What this computer did: the totals less what the others did.
function ownCounts(save) {
  const theirs = sumOf(Object.values(save.others ?? {}).map((d) => d.counts));
  return Object.fromEntries(Object.entries(countsOf(save)).map(([k, n]) => [k, n - num(theirs[k])]).filter(([, n]) => n > 0));
}

// Old days, and the warmth of eggs that already hatched, aren't needed any more.
function prune(all, mons) {
  const days = new Set(keysOf(...all).filter((k) => k.startsWith("day|")).sort().slice(-DAYS_KEPT));
  const keep = (k) => (k.startsWith("day|") ? days.has(k) : !(k.startsWith("egg|") && mons[`egg.${k.slice(4)}`]));
  return all.map((counts) => Object.fromEntries(Object.entries(counts).filter(([k]) => keep(k))));
}

// ---- the rest ------------------------------------------------------------------------

const dates = (l, r) => each(keysOf(l, r), (k) => least(l[k], r[k]));
const newer = (l, r, at) => (num(l[at]) === num(r[at]) ? null : num(l[at]) > num(r[at]) ? l : r);

function joinMon(l, r) {
  if (!l || !r) return copy(l ?? r);
  const rank = (m) => [m.past?.length ?? 0, -num(m.met.at), -m.id];
  const [a, b] = [rank(l), rank(r)];
  const i = a.findIndex((x, k) => x !== b[k]);
  const first = i >= 0 && a[i] > b[i] ? l : r;
  const m = { ...copy(l), ...copy(first) };
  if (l.shiny || r.shiny) m.shiny = true;
  for (const k of ["longest", "last", "out"]) if (l[k] || r[k]) m[k] = most(l[k], r[k]);
  return m;
}

const joinDex = (l, r) => ({ ...l, ...r, at: least(l?.at, r?.at), ...(l?.shiny || r?.shiny ? { shiny: true } : {}) });

const joinDevice = (a, b) => (!a || !b ? a ?? b : { ...(a.at > b.at ? a : b), counts: larger(a.counts, b.counts) });

function devicesIn(doc) {
  return Object.fromEntries(Object.entries(doc.devices).filter(([, d]) => d && typeof d === "object").map(([id, d]) => [id, {
    at: num(d.at), out: Array.isArray(d.out) ? d.out.map(String) : [],
    counts: Object.fromEntries(Object.entries(d.counts ?? {}).filter(([, n]) => num(n))),
  }]));
}

// Brings another copy of the game into this computer's save. Gives what to celebrate.
export function join(save, doc, now) {
  const r = P.readSave({ ...doc, v: 1 });
  if (!r || !doc.devices || typeof doc.devices !== "object") throw new Error("That isn't a saved Pokémon game.");
  const devices = devicesIn(doc);
  if (doc.v === 1) devices[BEFORE] = { at: 0, out: [], counts: countsOf(r) };
  const own = larger(ownCounts(save), devices[save.me]?.counts);
  delete devices[save.me];
  const others = each(keysOf(save.others, devices), (id) => joinDevice(save.others?.[id], devices[id]));

  if (r.gid) save.gid = keysOf(save.others).length && save.gid < r.gid ? save.gid : r.gid;
  save.since ??= save.at; // `at` becomes the start of the oldest copy
  save.at = least(save.at, r.at);
  const mine = save.mons;
  save.mons = each(keysOf(r.mons, mine), (uid) => joinMon(mine[uid], r.mons[uid]));
  for (const uid of Object.values(save.panes)) delete save.mons[uid].out;
  save.dex = each(keysOf(r.dex, save.dex), (id) => joinDex(save.dex[id], r.dex[id]));
  for (const k of ["medals", "champions", "done"]) save[k] = dates(save[k], r[k]);
  const eggs = new Map();
  for (const e of [...r.eggs, ...save.eggs]) eggs.set(P.eggKey(e), { ...e, at: least(e.at, eggs.get(P.eggKey(e))?.at) });
  const order = (e) => `${e.at}|${P.eggKey(e)}`; // the oldest hatches first, on every computer
  save.eggs = [...eggs.values()].filter((e) => !save.mons[P.eggUid(e)]).sort((a, b) => (order(a) < order(b) ? -1 : 1));
  const seen = new Set(r.prs.seen);
  save.prs = { seen: [...r.prs.seen, ...save.prs.seen.filter((id) => !seen.has(id))], at: most(save.prs.at, r.prs.at) };
  Object.assign(save.marks, { prs: most(save.marks.prs, r.marks.prs), streak: most(save.marks.streak, r.marks.streak), paid: larger(save.marks.paid, r.marks.paid) });
  const off = newer(save, r, "offAt") ?? (save.off.length > r.off.length ? save : r);
  Object.assign(save, { off: [...off.off], ...(off.offAt ? { offAt: off.offAt } : {}) });

  const ids = Object.keys(others);
  const [mineNow, ...theirs] = prune([own, ...ids.map((id) => others[id].counts)], save.mons);
  save.others = Object.fromEntries(ids.map((id, i) => [id, { ...others[id], counts: theirs[i] }]));
  save.days = {};
  setCounts(save, sumOf([mineNow, ...theirs]));

  const mons = Object.values(save.mons);
  const st = save.stats;
  for (const k of ["longest", "team"]) st[k] = most(st[k], r.stats[k]);
  st.prs = Math.max(st.prs, r.stats.prs, save.prs.seen.length);
  st.hatched = Math.max(st.hatched, mons.filter((x) => x.met.how === "egg").length);
  st.shinies = Math.max(st.shinies, mons.filter((x) => x.shiny).length);
  st.evolved = Math.max(st.evolved, mons.reduce((n, x) => n + (x.past?.length ?? 0), 0));
  return P.settle(save, now);
}

const FIELDS = ["v", "gid", "at", "mons", "dex", "days", "hours", "gens", "apps", "stats", "medals", "champions", "done", "eggs", "marks", "prs", "off", "offAt"];

// The copy of the game that leaves this computer.
export function pack(save, now) {
  const out = copy(Object.fromEntries(FIELDS.filter((k) => save[k] !== undefined).map((k) => [k, save[k]])));
  for (const m of Object.values(out.mons)) { delete m.pane; delete m.space; }
  out.v = VERSION;
  out.devices = { ...copy(save.others ?? {}), [save.me]: { at: now, out: Object.values(save.panes).sort(), counts: ownCounts(save) } };
  return out;
}

// Whether a copy already says all this one does. When a Pokémon last went back to the box is each
// computer's own, and a computer that did nothing new only has to say it's there now and then.
function says(doc, mine, me) {
  const plain = (d) => {
    const c = copy(Object.fromEntries([...FIELDS, "devices"].filter((k) => d[k] !== undefined).map((k) => [k, d[k]])));
    for (const m of Object.values(c.mons)) delete m.out;
    delete c.prs.at;
    delete c.devices[me]?.at;
    return c;
  };
  return mine.devices[me].at - num(doc.devices?.[me]?.at) < BEAT && same(plain(doc), plain(mine));
}

// ---- which computer this is ------------------------------------------------------------

export const isHere = (save, host) => !!save.me && !!save.others && (save.host === host || !host);

// Numbers like "1" exist on every computer: before sharing, this one's get its own prefix. `was`
// keeps what the old number decided (its ball, how it evolves). If the whole save was copied from
// another computer, this one starts its own count from there. So it's done before
// any turn is counted, sharing or not.
export function identify(save, host, random = Math.random) {
  if (save.me && !save.others) { // from version 1
    const base = P.readSave(save.cloud?.base);
    save.others = base ? { [BEFORE]: { at: 0, out: [], counts: countsOf(base) } } : {};
    Object.assign(save, { host, gid: BEFORE });
    delete save.cloud;
    delete save.away;
  }
  if (isHere(save, host)) return;
  const me = Math.floor(random() * 36 ** 8).toString(36).padStart(8, "0");
  if (save.me) save.others = { ...save.others, [save.me]: { at: 0, out: [], counts: ownCounts(save) } };
  else {
    const to = (uid) => `${me}.${uid}`;
    save.mons = Object.fromEntries(Object.entries(save.mons).map(([uid, m]) => [to(uid), { ...m, was: m.was ?? uid }]));
    save.panes = Object.fromEntries(Object.entries(save.panes).map(([pane, uid]) => [pane, to(uid)]));
    save.eggs.forEach((e, i) => { e.mark = `${me}${i}`; });
  }
  Object.assign(save, { me, host, others: save.others ?? {} });
  save.gid ??= me; // the game's own name, until it joins another
}

// Without sharing, no Pokémon is out elsewhere.
export function freeOthers(save) {
  for (const d of Object.values(save.others ?? {})) d.out = [];
}

// One round with a place that keeps a copy, a server or a file. `get()` gives { rev, doc } (doc null
// when there's none yet); `put(doc, rev)` gives false when someone else wrote first. The game goes
// on during the waits, so the save is read again after each. What arrives is saved here at once.
export async function exchange({ read, write, get, put, now, host = "", random = Math.random, won = () => {} }) {
  for (let tries = 0; tries < 5; tries++) {
    const { rev, doc } = await get();
    if (doc && doc.v !== 1 && doc.v !== VERSION) throw new Error(doc.v > VERSION ? "This game was saved by a newer version. Update the mod here too." : "That isn't a saved Pokémon game.");
    const save = read();
    if (!save) return { state: "waiting" };
    const before = copy(save);
    identify(save, host, random);
    const events = doc ? join(save, doc, now) : [];
    if (!same(save, before)) write(save);
    won(events);
    const mine = pack(save, now);
    const computers = Object.keys(mine.devices).length;
    if (doc && says(doc, mine, save.me)) return { state: "same", computers };
    if (await put(mine, rev)) return { state: "sent", computers };
  }
  throw new Error("Other computers are saving at the same time. Trying again soon.");
}
