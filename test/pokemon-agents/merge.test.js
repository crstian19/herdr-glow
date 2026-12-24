import { test } from "node:test";
import assert from "node:assert/strict";
import * as P from "../../mods/pokemon-agents/progress.js";
import { adopt, awayOf, claim, exchange, merge, same, sharedPart } from "../../mods/pokemon-agents/merge.js";
import { ballFor } from "../../mods/pokemon-agents/balls.js";

const NOON = new Date(2026, 11, 23, 12).getTime();
const DAY = 86400e3;

function dice(seed) {
  let x = seed * 7919 + 1;
  const next = () => { x = (Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return (x ^ (x >>> 13)) >>> 0; };
  return Object.assign((n) => next() % n, { real: () => next() / 2 ** 32 });
}

function server() {
  const s = { rev: 0, doc: null };
  return {
    s,
    get: async () => ({ rev: s.rev, doc: s.doc && JSON.parse(s.doc) }),
    put: async (doc, rev) => { if (rev !== s.rev) return false; s.rev++; s.doc = JSON.stringify(doc); return true; },
  };
}

function computer(name, rand) {
  const c = { name, raw: null, now: NOON, turns: 0, n: 0, open: [] };
  c.read = () => P.readSave(c.raw);
  c.write = (save) => { c.raw = JSON.parse(JSON.stringify(save)); };
  c.edit = (f) => { const save = c.read(); f(save); c.write(save); };
  c.agent = () => { const id = `${name}${c.n++}`; c.open.push(id); c.edit((s) => P.joinTeam(s, { pane: id, space: `secret-${name}` }, c.now, [])); };
  c.close = () => { const id = c.open.shift(); if (id) c.edit((s) => P.toBox(s, id, c.now)); };
  c.work = (n = 1) => { if (!c.open.length) c.agent(); c.edit((s) => { for (let i = 0; i < n; i++) P.finishTurn(s, s.panes[c.open[i % c.open.length]], { now: c.now, ms: 1000 }, []); }); c.turns += n; };
  c.sync = (srv, more = {}) => exchange({ read: c.read, write: c.write, get: srv.get, put: srv.put, now: c.now, random: rand.real, ...more });
  c.write(P.newSave(NOON));
  return c;
}

const sum = (list) => list.reduce((a, b) => a + b, 0);
// When a Pokémon went back to the box doesn't matter while an agent here has it.
function common(save) {
  const part = sharedPart(save);
  for (const m of Object.values(part.mons)) delete m.out;
  return part;
}
const xpOf = (save) => sum(Object.values(save.mons).map((m) => m.xp));

test("two computers that played apart end up with one game, and nothing lost", async () => {
  const srv = server(), rand = dice(1);
  const [a, b] = [computer("a", rand), computer("b", rand)];
  a.work(120);
  b.work(45);
  const before = [a.read(), b.read()].flatMap((s) => Object.values(s.mons).map((m) => m.id)).sort();
  await a.sync(srv);
  await b.sync(srv);
  await a.sync(srv);
  assert.ok(same(common(a.read()), common(b.read())));
  assert.equal(a.read().stats.turns, 165);
  assert.equal(xpOf(a.read()), 165);
  assert.deepEqual(Object.values(a.read().mons).map((m) => m.id).sort(), before);
  assert.deepEqual(Object.keys(a.read().panes), ["a0"], "each computer keeps its own agents");
});

test("whatever happens on the way, every turn counts once and every computer ends the same", async () => {
  for (let seed = 1; seed <= 120; seed++) {
    const rand = dice(seed), srv = server(), prs = new Set();
    const all = ["a", "b", "c"].map((n) => computer(n, rand));
    for (let step = 0; step < 60; step++) {
      const c = all[rand(3)];
      for (const x of all) x.now += rand(4) * 1000e3;
      const act = rand(10);
      if (act < 4) c.work(1 + rand(25));
      else if (act === 4) c.agent();
      else if (act === 5) c.close();
      else if (act === 6) { // both see the account's pull requests, at different times
        for (let i = rand(6); i > 0; i--) prs.add(`me/repo#${prs.size}`);
        c.edit((s) => P.addMerged(s, [...prs], c.now));
      } else {
        const how = rand(6), had = c.read();
        let closed = false; // Herdr quits right after sending, before saving the result
        const put = async (doc, rev) => {
          if (how === 1) throw new Error("lost before it arrived");
          if (rand(2)) c.work(1 + rand(3)); // the game goes on meanwhile
          if (how === 2) await all[(all.indexOf(c) + 1) % 3].sync(srv); // another one gets in first
          const ok = await srv.put(doc, rev);
          if (how === 4 && ok) closed = true;
          if (how === 3) throw new Error("the answer was lost");
          return ok;
        };
                const write = (s) => { if (!closed) c.write(s); };
        await c.sync(srv, { put, write }).catch(() => null);
        for (const [uid, m] of Object.entries(had.mons)) {
          const name = had.me ? uid : `${c.read().me}.${uid}`;
          if (c.read().me) assert.ok(c.read().mons[name].xp >= m.xp, "never less than before");
        }
      }
      const s = c.read();
      const out = Object.values(s.panes);
      assert.equal(new Set(out).size, out.length);
      for (const uid of out) assert.ok(s.mons[uid]);
    }
    for (let round = 0; round < 3; round++) for (const c of all) await c.sync(srv);
    const [a, b, c] = all.map((x) => x.read());
    const turns = sum(all.map((x) => x.turns));
    for (const s of [a, b, c]) {
      assert.ok(same(common(s), common(a)), `seed ${seed}: all the same`);
      assert.equal(s.stats.turns, turns, `seed ${seed}`);
      assert.equal(xpOf(s), turns, `seed ${seed}: xp`);
      assert.equal(sum(Object.values(s.days)), turns);
      assert.equal(sum(s.hours), turns);
      assert.equal(sum(s.gens), turns);
      assert.ok(s.stats.prs <= prs.size);
      assert.equal(s.stats.prs, s.prs.seen.length);
      assert.equal(s.stats.hatched, Object.values(s.mons).filter((m) => m.met.how === "egg").length, `seed ${seed}: eggs`);
      for (const m of Object.values(s.mons)) assert.ok(s.dex[m.id], "in the Pokédex");
    }
    const rev = srv.s.rev;
    for (const x of all) assert.equal((await x.sync(srv)).state, "same");
    assert.equal(srv.s.rev, rev, "nothing new, nothing sent");
  }
});

test("an emptied, restored or changed server takes nothing away", async () => {
  const srv = server(), rand = dice(3), a = computer("a", rand);
  a.work(60);
  await a.sync(srv);
  const old = { ...srv.s };
  a.work(80);
  await a.sync(srv);
  const check = (n) => { assert.equal(a.read().stats.turns, n); assert.equal(xpOf(a.read()), n); };
  Object.assign(srv.s, old);
  await a.sync(srv);
  check(140);
  Object.assign(srv.s, { rev: 0, doc: null });
  await a.sync(srv);
  check(140);
  assert.equal(JSON.parse(srv.s.doc).stats.turns, 140);
});

test("moving the game to another server doesn't add it to itself", async () => {
  const old = server(), rand = dice(9);
  const [a, b] = [computer("a", rand), computer("b", rand)];
  a.work(40);
  b.work(30);
  for (const c of [a, b, a]) await c.sync(old);
  const fresh = server();
  a.work(5);
  b.work(7);
  for (const c of [a, b, a]) await c.sync(fresh);
  for (const c of [a, b]) assert.deepEqual([c.read().stats.turns, xpOf(c.read())], [82, 82]);
});

test("a restored server loses no egg and counts no pull request again", async () => {
  const srv = server(), a = computer("a", dice(10));
  a.work(10);
  a.edit((s) => P.addMerged(s, ["r#1"], NOON));
  await a.sync(srv);
  const old = { ...srv.s };
  a.work(95);
  a.edit((s) => P.addMerged(s, ["r#1", "r#2", "r#3"], NOON));
  await a.sync(srv);
  assert.equal(a.read().eggs.length, 1);
  Object.assign(srv.s, old);
  await a.sync(srv);
  assert.equal(a.read().eggs.length, 1);
  a.edit((s) => P.addMerged(s, ["r#1", "r#2", "r#3"], NOON));
  assert.equal(a.read().stats.prs, 3);
});

test("one streak gives one egg, however many computers saw it", async () => {
  const srv = server(), rand = dice(11);
  const [a, b] = [computer("a", rand), computer("b", rand)];
  const week = (s) => { for (let d = 1; d <= 6; d++) s.days[P.dayKey(NOON - d * DAY)] = 1; };
  a.edit(week);
  await a.sync(srv);
  await b.sync(srv);
  b.now += 3600e3;
  for (const c of [a, b]) c.work(1);
  for (const c of [a, b, a]) await c.sync(srv);
  assert.deepEqual(a.read().eggs.map((e) => e.why), ["streak"]);
  const other = server(), c = computer("c", rand), d = computer("d", rand);
  c.work(1);
  await c.sync(other);
  d.edit((s) => { week(s); s.marks.streak = 7; });
  d.work(1);
  await d.sync(other);
  assert.equal(d.read().eggs.length, 0, "already paid before joining");
});

test("joining an older game doesn't credit old turns of a terminal seen late", () => {
  const save = P.newSave(NOON);
  adopt(save, { ...sharedPart(save), at: NOON - 60 * DAY });
  assert.equal(save.at, NOON - 60 * DAY);
  P.sync(save, { agents: [{ address: "t1", pane: "p1", status: "idle" }], terminals: [{ address: "t1", created_ms: NOON - DAY, turn: 300 }], now: NOON });
  assert.equal(save.stats.turns, 0);
});

test("names of projects, repositories and agents are never sent", async () => {
  const srv = server(), a = computer("a", dice(4));
  a.work(10);
  a.agent();
  a.close();
  a.edit((s) => { P.addMerged(s, ["acme/private-repo#7"], NOON); s.turns["t1@5"] = 3; });
  await a.sync(srv);
  assert.doesNotMatch(srv.s.doc, /secret-|acme|private-repo|t1@5|"pane|"space|"a0"/);
  assert.equal(a.read().mons[Object.values(a.read().panes)[0]].space, "secret-a", "they stay here");
});

test("a pull request counts once, also when the save still has its name", () => {
  const save = { ...P.newSave(NOON) };
  save.prs.seen = ["acme/shop#7"];
  save.stats.prs = 1;
  const read = P.readSave(save);
  P.addMerged(read, ["acme/shop#7", "acme/shop#8"], NOON);
  assert.equal(read.stats.prs, 2);
  assert.doesNotMatch(JSON.stringify(read.prs), /acme/);
});

test("a Pokémon out on another computer isn't handed out here, until that one goes quiet", async () => {
  const srv = server(), rand = dice(5);
  const [a, b] = [computer("a", rand), computer("b", rand)];
  a.work(5);
  await a.sync(srv);
  await b.sync(srv);
  const [uid] = Object.values(a.read().panes);
  assert.ok(P.isAway(b.read(), uid, NOON));
  for (let i = 0; i < 20; i++) b.agent();
  assert.ok(!Object.values(b.read().panes).includes(uid));
  const { devices } = JSON.parse(srv.s.doc);
  assert.deepEqual(Object.keys(awayOf(devices, b.read().me, NOON)), [uid]);
  assert.deepEqual(awayOf(devices, b.read().me, NOON + 4 * DAY), {});
  assert.ok(!P.isAway(b.read(), uid, NOON + 4 * DAY), "also when the server can't be reached");
});

test("sharing the game changes no Pokémon's ball or evolution", () => {
  for (let i = 0; i < 300; i++) {
    const save = P.newSave(NOON + i);
    save.next = i + 1;
    const uid = P.joinTeam(save, { pane: `p${i}` }, NOON + i, []);
    Object.assign(save.mons[uid], { id: 133, xp: 900 });
    const before = [ballFor(uid, save.mons[uid]), P.evolutionFor(save, uid)];
    claim(save, "abc");
    const now = save.panes[`p${i}`];
    assert.deepEqual([ballFor(now, save.mons[now]), P.evolutionFor(save, now)], before);
  }
});

test("an egg that hatches on two computers is one Pokémon, with the turns of both", async () => {
  const srv = server(), rand = dice(6);
  const [a, b] = [computer("a", rand), computer("b", rand)];
  a.work(P.EGG_TURNS * 4);
  await a.sync(srv);
  await b.sync(srv);
  assert.equal(b.read().eggs.length, 1);
  a.work(P.EGG_TURNS);
  b.work(P.EGG_TURNS);
  for (const c of [a, b, a]) await c.sync(srv);
  const eggs = Object.values(a.read().mons).filter((m) => m.met.how === "egg");
  assert.equal(eggs.length, 1);
  assert.equal(a.read().stats.hatched, 1);
  assert.equal(a.read().eggs.length, 0);
});

test("the same egg, already hatched on the other computer, doesn't hatch again over that Pokémon", async () => {
  const srv = server(), rand = dice(8);
  const [a, b] = [computer("a", rand), computer("b", rand)];
  const prs = Array.from({ length: 20 }, (_, i) => `me/repo#${i}`);
  await a.sync(srv);
  await b.sync(srv);
  for (const c of [a, b]) c.edit((s) => P.addMerged(s, prs, NOON));
  a.work(P.EGG_TURNS);
  await a.sync(srv);
  await b.sync(srv);
  assert.deepEqual([b.read().eggs.length, b.read().stats.prs, b.read().stats.hatched], [0, 20, 1]);
  const [uid] = Object.keys(b.read().mons).filter((k) => k.startsWith("egg."));
  let met;
  b.edit((s) => { s.mons[uid].xp = 12; ({ met } = s.mons[uid]); s.eggs = [{ n: P.EGG_TURNS - 1, why: "prs", at: NOON, mark: 20 }]; });
  b.work(1);
  assert.ok(b.read().mons[uid].xp >= 12);
  assert.equal(b.read().mons[uid].met.at, met.at, "a new Pokémon never takes another's place");
});

test("the newer choice of generations wins, and the last one to change it", () => {
  const base = sharedPart(P.newSave(NOON));
  const off = (list) => ({ ...sharedPart(P.newSave(NOON)), off: list });
  assert.deepEqual(merge(base, off([9]), off([])).off, [9]);
  assert.deepEqual(merge(base, off([]), off([8])).off, [8]);
  assert.deepEqual(merge(null, off([9]), off([8])).off, [8], "joining takes what's there");
});

test("a save from a newer version is left alone", async () => {
  const srv = server(), a = computer("a", dice(7));
  srv.s.doc = JSON.stringify({ v: 2, mons: {} });
  await assert.rejects(a.sync(srv), /newer version/);
  assert.equal(JSON.parse(srv.s.doc).v, 2);
});

test("adopting a merged game keeps what belongs to this computer", () => {
  const save = P.newSave(NOON);
  const uid = P.joinTeam(save, { pane: "p1", space: "dev" }, NOON, []);
  const other = sharedPart(save);
  other.mons[uid].out = 5;
  adopt(save, other);
  assert.equal(save.panes.p1, uid);
  assert.equal(save.mons[uid].space, "dev");
  assert.equal(save.mons[uid].out, undefined);
});
