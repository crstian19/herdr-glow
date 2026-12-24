// One game on several computers: what they share and how two versions become one. Pure, like
// progress.js.
//
// A computer keeps `base`, the version it last shared. What it adds is `local - base`, so counts
// from two computers add up and none is counted twice. Nothing ever goes down: a restored or
// emptied server can't take turns, Pokémon or medals away.
//
// Which agent has which Pokémon, turn counts of terminals and project names stay on each computer.
import * as P from "./progress.js";

const AWAY_FOR = 3 * 86400e3; // a computer silent for this long no longer holds its Pokémon
const PRS_KEPT = 1000;
const FIELDS = ["v", "at", "mons", "dex", "days", "hours", "gens", "apps", "stats", "medals", "champions", "done", "eggs", "marks", "prs", "off"];
const PEAKS = new Set(["longest", "team"]);

const copy = (x) => JSON.parse(JSON.stringify(x));
const num = (x) => (Number.isFinite(x) ? x : 0);
const keysOf = (...all) => [...new Set(all.flatMap((o) => Object.keys(o ?? {})))];
const least = (a, b) => Math.min(a ?? Infinity, b ?? Infinity);
const each = (keys, f) => Object.fromEntries(keys.map((k) => [k, f(k)]).filter(([, v]) => v !== undefined));

export function same(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const keys = keysOf(a, b);
  return keys.every((k) => same(a[k], b[k]));
}

export function sharedPart(save) {
  const out = copy(Object.fromEntries(FIELDS.map((k) => [k, save[k]])));
  for (const m of Object.values(out.mons)) { delete m.pane; delete m.space; }
  return out;
}

const added = (b, l, r) => Math.max(num(l), num(r) + Math.max(0, num(l) - num(b)));
const sums = (b, l, r) => each(keysOf(l, r), (k) => (PEAKS.has(k) ? Math.max(num(l?.[k]), num(r?.[k])) : added(b?.[k], l?.[k], r?.[k])));
const lists = (b, l, r) => r.map((n, i) => added(b?.[i], l[i], n));
const dates = (l, r) => each(keysOf(l, r), (k) => least(l[k], r[k]));
const changed = (b, l, r) => (b === undefined || same(l, b) ? r : l);
const mark = (b, l, r) => (l === b ? r : r === b ? l : Math.max(l, r));

function mergeMon(b, l, r) {
  if (!l || !r) return copy(l ?? r);
  const ahead = (l.past?.length ?? 0) > (r.past?.length ?? 0) ? l : r;
  const m = { ...copy(r), id: ahead.id, xp: added(b?.xp, l.xp, r.xp), ms: added(b?.ms, l.ms, r.ms), habits: sums(b?.habits, l.habits, r.habits) };
  if (ahead.past) m.past = copy(ahead.past);
  if (l.shiny) m.shiny = true;
  for (const k of ["longest", "last", "out"]) if (l[k] || r[k]) m[k] = Math.max(num(l[k]), num(r[k]));
  return m;
}

function mergeEggs(b, l, r, mons) {
  const byKey = (list) => new Map((list ?? []).map((e) => [P.eggKey(e), e]));
  const [was, mine, theirs] = [byKey(b), byKey(l), byKey(r)];
  return [...new Set([...theirs.keys(), ...mine.keys()])].flatMap((k) => {
    const [e, m, t] = [was.get(k), mine.get(k), theirs.get(k)];
    if (mons[P.eggUid(t ?? m)]) return []; // it hatched on one of them
    return [{ ...copy(t ?? m), n: added(e?.n, m?.n, t?.n) }];
  });
}

// Pull requests are the account's, so two computers count the same ones: only new ids add up.
function mergePrs(b, l, r) {
  const [was, theirs] = [new Set(b?.prs.seen), new Set(r.prs.seen)];
  const missing = l.prs.seen.filter((id) => !theirs.has(id));
  const fresh = missing.filter((id) => !was.has(id));
  const full = r.prs.seen.length >= PRS_KEPT; // then what's missing there is just too old
  return { prs: { seen: [...r.prs.seen, ...(full ? fresh : missing)].slice(-PRS_KEPT), at: Math.max(l.prs.at, r.prs.at) }, n: Math.max(num(l.stats.prs), num(r.stats.prs) + fresh.length) };
}

// `base` is null the first time a computer joins: everything it has is new.
export function merge(base, local, remote) {
  const b = base ?? {};
  const mons = each(keysOf(remote.mons, local.mons), (uid) => mergeMon(b.mons?.[uid], local.mons[uid], remote.mons[uid]));
  const { prs, n } = mergePrs(base, local, remote);
  const stats = { ...sums(b.stats, local.stats, remote.stats), prs: n };
  const twice = Object.keys(local.mons).filter((uid) => remote.mons[uid] && !b.mons?.[uid]); // one egg, hatched on both
  const both = (f) => twice.filter((uid) => f(local.mons[uid]) && f(remote.mons[uid])).length;
  stats.hatched = Math.max(local.stats.hatched, remote.stats.hatched, stats.hatched - (base ? both((m) => m.met.how === "egg") : 0));
  stats.shinies = Math.max(local.stats.shinies, remote.stats.shinies, stats.shinies - (base ? both((m) => m.shiny) : 0));
  return {
    v: 1, at: least(local.at, remote.at), mons, stats, prs,
    dex: each(keysOf(remote.dex, local.dex), (id) => {
      const [l, r] = [local.dex[id], remote.dex[id]];
      return { ...l, ...r, at: least(l?.at, r?.at), n: added(b.dex?.[id]?.n, l?.n, r?.n), ...(l?.shiny || r?.shiny ? { shiny: true } : {}) };
    }),
    days: sums(b.days, local.days, remote.days), apps: sums(b.apps, local.apps, remote.apps),
    hours: lists(b.hours, local.hours, remote.hours), gens: lists(b.gens, local.gens, remote.gens),
    medals: dates(local.medals, remote.medals), champions: dates(local.champions, remote.champions), done: dates(local.done, remote.done),
    eggs: mergeEggs(b.eggs, local.eggs, remote.eggs, mons),
    marks: { turns: added(b.marks?.turns, local.marks.turns, remote.marks.turns), prs: Math.max(local.marks.prs, remote.marks.prs), streak: mark(b.marks?.streak, local.marks.streak, remote.marks.streak) },
    off: copy(changed(b.off, local.off, remote.off)),
  };
}

// The merged game back into this computer's save.
export function adopt(save, merged) {
  const mine = save.mons;
  save.since ??= save.at; // `at` becomes the start of the oldest game joined
  Object.assign(save, copy(merged));
  for (const [uid, m] of Object.entries(save.mons)) {
    for (const k of ["pane", "space"]) if (mine[uid]?.[k]) m[k] = mine[uid][k];
  }
  for (const uid of Object.values(save.panes)) delete save.mons[uid].out;
}

// Pokémon that are out on other computers, so they aren't handed to an agent here too.
// Each with the time it's free again if that computer stays silent.
export const awayOf = (devices, me, now) => Object.fromEntries(Object.entries(devices ?? {})
  .filter(([id, d]) => id !== me && num(d?.at) > now - AWAY_FOR && Array.isArray(d?.out))
  .flatMap(([, d]) => d.out.map((uid) => [String(uid), d.at + AWAY_FOR])));

// Numbers like "1" exist on every computer: before sharing, this one's get its own prefix. `was`
// keeps what the old number decided (its ball, how it evolves).
export function claim(save, me) {
  const to = (uid) => `${me}.${uid}`;
  save.me = me;
  save.mons = Object.fromEntries(Object.entries(save.mons).map(([uid, m]) => [to(uid), { ...m, was: m.was ?? uid }]));
  save.panes = Object.fromEntries(Object.entries(save.panes).map(([pane, uid]) => [pane, to(uid)]));
  save.eggs.forEach((e, i) => { e.mark = `${me}${i}`; });
}

const SENT_KEPT = 4; // tries in a row without an answer

// One round with the server. `get()` gives { rev, doc } (doc null when there's none yet), `put(doc,
// rev)` true, or false when another computer wrote first. The game goes on meanwhile, so the save
// is read again after every wait. Before sending, the save remembers what it sends: if the answer
// is lost, the server's own copy tells next time whether it arrived. `game` names the shared game,
// so moving it to another address doesn't add it to itself.
export async function exchange({ read, write, get, put, now, random = Math.random }) {
  for (let tries = 0; tries < 5; tries++) {
    const { rev, doc } = await get();
    if (doc && doc.v !== 1) throw new Error("This game was saved by a newer version. Update the mod here too.");
    const save = read();
    if (!save) return { state: "waiting", events: [] };
    if (!save.me) claim(save, Math.floor(random() * 36 ** 8).toString(36).padStart(8, "0"));
    const id = doc?.game ?? save.cloud?.game ?? Math.floor(random() * 2 ** 48).toString(36);
    if (save.cloud?.game !== id) save.cloud = { game: id, base: null, sent: [] };
    const devices = doc?.devices ?? {};
    const arrived = save.cloud.sent.find((s) => s.token === devices[save.me]?.token);
    if (arrived) save.cloud.base = arrived.part;
    save.cloud.sent = save.cloud.sent.filter((s) => s !== arrived && s.rev === rev); // the others can't arrive any more
    const { base } = save.cloud;
    const mine = sharedPart(save);
    const theirs = doc && sharedPart(P.readSave(doc) ?? P.newSave(now));
    const next = P.readSave({ ...P.newSave(now), ...(theirs ? merge(base, mine, theirs) : mine), me: save.me });
    const events = P.settle(next, now);
    const merged = sharedPart(next);
    const out = Object.values(save.panes).sort();
    const finish = (base) => {
      const cur = read();
      if (!cur) return;
      const before = copy(cur);
      adopt(cur, merge(mine, sharedPart(cur), merged));
      cur.me = save.me;
      cur.away = awayOf(devices, save.me, now);
      cur.cloud = { game: id, base, sent: [] };
      if (!same(cur, before)) write(cur);
    };
    const device = devices[save.me];
    if (theirs && same(merged, theirs) && same(out, device?.out) && now - num(device?.at) < AWAY_FOR / 6) {
      finish(merged);
      return { state: "same", computers: Object.keys(devices).length, events };
    }
    const token = Math.floor(random() * 2 ** 48).toString(36);
    save.cloud.sent = [...save.cloud.sent, { token, rev, part: mine }].slice(-SENT_KEPT);
    write(save);
    const all = { ...devices, [save.me]: { at: now, out, token } };
    if (await put({ ...merged, game: id, devices: all }, rev)) {
      finish(merged);
      return { state: "sent", computers: Object.keys(all).length, events };
    }
  }
  throw new Error("Other computers are saving at the same time. Trying again soon.");
}
