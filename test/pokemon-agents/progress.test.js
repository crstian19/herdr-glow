import { test } from "node:test";
import assert from "node:assert/strict";
import { AVAILABLE, NO_SPRITE } from "../../mods/pokemon-agents/names.js";
import { generationOf, isShown } from "../../mods/pokemon-agents/pick.js";
import { BASES, basesFor, LEGENDARY, REGIONS, MEDAL_TURNS, evolutionsOf, isFinal, isLegend, lineOf, typesOf } from "../../mods/pokemon-agents/dex.js";
import * as P from "../../mods/pokemon-agents/progress.js";

const NOON = new Date(2026, 11, 23, 12).getTime(); // a Wednesday
const DAY = 86400e3;
const agent = (n, more = {}) => ({ address: `t${n}`, pane: `p${n}`, status: "idle", app: "claude-code", space: "dev", ...more });
const term = (n, turn, more = {}) => ({ address: `t${n}`, created_ms: NOON + 1, turn, parent: null, ...more });
const game = () => P.newSave(NOON);
const own = (save, pane) => save.mons[save.panes[pane]];
function play(save, turns, { now = NOON, ms = 0, sub = false, pane = "p1" } = {}) {
  const events = [];
  for (let i = 0; i < turns; i++) P.finishTurn(save, save.panes[pane], { now, ms, sub }, events);
  return events;
}
function started(id, turns = 0) {
  const save = game();
  P.sync(save, { agents: [agent(1)], terminals: [term(1, 0)], now: NOON });
  own(save, "p1").id = id;
  own(save, "p1").xp = turns;
  return save;
}

test("species: every shown one has types; evolutions climb and only lead to ones with a sprite", () => {
  for (const id of AVAILABLE) {
    assert.ok(typesOf(id).length >= 1, `#${id}`);
    for (const [next, level] of evolutionsOf(id)) {
      assert.ok(isShown(next) && !NO_SPRITE.has(next));
      assert.ok(level > 1 && level <= 64, `#${id} -> #${next} at ${level}`);
      for (const [, later] of evolutionsOf(next)) assert.ok(later > level, `#${id} -> #${next}`);
    }
  }
  assert.deepEqual(evolutionsOf(1), [[2, 16]]);
  assert.deepEqual(evolutionsOf(172), [[25, 12]]);
  assert.deepEqual(lineOf(5).map((s) => s.map((x) => x.id)), [[4], [5], [6]]);
});

test("new Pokémon are first stages, and legendaries never come with a new agent", () => {
  for (const id of BASES) assert.ok(!isLegend(id));
  assert.ok(BASES.includes(4) && !BASES.includes(5) && !BASES.includes(150));
  for (let gen = 1; gen <= 9; gen++) {
    assert.ok(BASES.some((id) => generationOf(id) === gen));
    assert.ok(LEGENDARY.some((id) => generationOf(id) === gen), `a champion's prize in gen ${gen}`);
  }
});

test("each of the nine regions has eight medals with their own art", () => {
  assert.equal(REGIONS.length, 9);
  const art = REGIONS.flatMap((r) => { assert.equal(r.medals.length, 8, r.name); return r.medals.map((m) => m.art); });
  assert.equal(new Set(art).size, 72);
  assert.equal(MEDAL_TURNS.length, 8);
});

test("levels only go up with turns, from 5 to 100, and xpFor is where each starts", () => {
  assert.equal(P.levelOf(0), 5);
  assert.equal(P.levelOf(1e6), 100);
  for (let xp = 1; xp < 2000; xp++) assert.ok(P.levelOf(xp) >= P.levelOf(xp - 1));
  for (let level = 8; level <= 100; level++) {
    assert.equal(P.levelOf(P.xpFor(level)), level);
    assert.equal(P.levelOf(P.xpFor(level) - 1), level - 1);
  }
  for (let xp = 0; xp < 1500; xp++) {
    const { part, left, level } = P.levelProgress(xp);
    assert.ok(part >= 0 && part <= 1);
    assert.ok(level === 100 ? left === 0 : left > 0);
  }
});

test("startGame keeps each agent's Pokémon at the level its turns give, and celebrates nothing", () => {
  const picks = { p1: 147, p2: 133, old: 25 };
  const save = P.startGame({ agents: [agent(1), agent(2), agent(3)], terminals: [term(1, 513), term(2, 0), term(3, 9)], picks, now: NOON });
  assert.equal(own(save, "p1").id, 147);
  assert.equal(P.levelOf(own(save, "p1").xp), 63);
  assert.equal(P.levelOf(own(save, "p2").xp), 5);
  assert.deepEqual(Object.keys(save.dex).map(Number).sort((a, b) => a - b), [25, 133, 147]);
  assert.ok(save.done["turns-100"], "what the past already earned is marked, not announced later");
  const events = P.sync(save, { agents: [agent(1), agent(2), agent(3)], terminals: [term(1, 513), term(2, 0), term(3, 9)], now: NOON });
  assert.equal(own(save, "p1").xp, 513, "turns before the game started count once");
  assert.ok(!events.some((e) => ["level", "evolve", "medal"].includes(e.type)));
});

test("a finished turn counts once, whoever asks and however often", () => {
  const save = started(4);
  const world = { agents: [agent(1)], terminals: [term(1, 3)], now: NOON };
  assert.ok(P.needsSync(save, world));
  P.sync(save, world);
  assert.equal(own(save, "p1").xp, 3);
  assert.ok(!P.needsSync(save, world));
  P.sync(save, world);
  const again = P.readSave(JSON.parse(JSON.stringify(save))); // Herdr restarted
  assert.ok(!P.needsSync(again, world));
  P.sync(again, { ...world, terminals: [term(1, 5)] });
  assert.equal(own(again, "p1").xp, 5, "turns finished while it was closed");
});

test("turns are not lost while a starting Herdr lists terminals before their agents", () => {
  const save = started(4);
  const early = { agents: [], terminals: [term(1, 4)], now: NOON };
  assert.ok(!P.needsSync(save, early));
  P.sync(save, early);
  P.sync(save, { agents: [agent(1)], terminals: [term(1, 4)], now: NOON });
  assert.equal(own(save, "p1").xp, 4);
});

test("a counter that went back (another terminal with that address) takes nothing away", () => {
  const save = started(4);
  P.sync(save, { agents: [agent(1)], terminals: [term(1, 8)], now: NOON });
  P.sync(save, { agents: [agent(1)], terminals: [term(1, 2)], now: NOON });
  P.sync(save, { agents: [agent(1)], terminals: [term(1, 3)], now: NOON });
  assert.equal(own(save, "p1").xp, 9);
});

test("a sub-agent's turns, however deep, train the Pokémon of the agent that started it", () => {
  const save = started(4);
  const terminals = [term(1, 0), term(2, 2, { parent: "t1" }), term(3, 1, { parent: "t2" }), term(4, 5, { parent: "gone" })];
  P.sync(save, { agents: [agent(1), agent(2, { pane: null })], terminals, now: NOON });
  assert.equal(own(save, "p1").xp, 3);
  assert.equal(save.stats.sub, 3);
  const loop = [term(1, 0), term(5, 1, { parent: "t6" }), term(6, 1, { parent: "t5" })];
  P.sync(save, { agents: [agent(1)], terminals: loop, now: NOON });
  assert.equal(own(save, "p1").xp, 3);
});

test("evolves at its level, keeps its past, and says so", () => {
  const save = started(4, P.xpFor(16) - 1);
  const events = play(save, 1);
  assert.equal(own(save, "p1").id, 5);
  assert.deepEqual(own(save, "p1").past.map((p) => p.id), [4]);
  assert.ok(events.some((e) => e.type === "evolve" && e.from === 4 && e.to === 5));
  assert.equal(save.stats.evolved, 1);
  assert.ok(save.dex[5]);
});

test("a Pokémon already past its level evolves at its next level, one stage at a time", () => {
  const save = started(4, 513);
  const stages = new Set();
  for (let i = 0; i < 60; i++) { play(save, 1); stages.add(own(save, "p1").id); }
  assert.deepEqual([...stages], [4, 5, 6]);
});

test("Eevee becomes what its habits say", () => {
  const at = (h) => new Date(2026, 11, 23, h).getTime();
  const cases = [["Umbreon at night", 197, { now: at(23) }], ["Espeon in the morning", 196, { now: at(7) }],
    ["Sylveon leading sub-agents", 700, { sub: true }], ["Vaporeon with long turns", 134, { ms: 11 * 60e3 }],
    ["Jolteon with quick turns", 135, { ms: 5e3 }], ["Flareon when steady", 136, { ms: 2 * 60e3 }]];
  for (const [name, id, how] of cases) {
    const save = started(133);
    play(save, 70, how);
    assert.equal(own(save, "p1").id, id, name);
  }
});

test("a closed agent's Pokémon waits in the box and comes back with the next one", () => {
  const save = started(4, 40);
  const uid = save.panes.p1;
  P.sync(save, { agents: [], terminals: [], gone: ["p1"], now: NOON });
  assert.equal(P.paneOf(save, uid), null);
  P.sync(save, { agents: [agent(1)], terminals: [term(1, 0)], now: NOON });
  assert.equal(save.panes.p1, uid, "the same pane gets its own back");
  P.sync(save, { agents: [], terminals: [], gone: ["p1"], now: NOON });
  let back = 0;
  for (let i = 0; i < 40; i++) {
    const copy = P.readSave(save);
    P.sync(copy, { agents: [agent(100 + i)], terminals: [], now: NOON });
    if (copy.panes[`p${100 + i}`] === uid) back += 1;
  }
  assert.ok(back > 20 && back < 40, `mostly old friends, sometimes a new one (${back}/40)`);
});

test("a fully evolved Lv 60 rests in the box until you take it out", () => {
  const save = started(6, 700);
  const uid = save.panes.p1;
  P.sync(save, { agents: [], terminals: [], gone: ["p1"], now: NOON });
  for (let i = 2; i < 30; i++) P.sync(save, { agents: [agent(i)], terminals: [], now: NOON });
  assert.equal(P.paneOf(save, uid), null);
  P.assignTo(save, "p2", uid, NOON);
  assert.equal(save.panes.p2, uid);
});

test("property: no Pokémon is ever lost, duplicated or without its species in the Pokédex", () => {
  let seed = 7;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return Math.floor((seed / 2 ** 31) * n); };
  let save = game();
  const turns = {};
  let open = [];
  let count = 0;
  let total = 0;
  for (let step = 0; step < 600; step++) {
    const now = NOON + step * 3600e3;
    let gone = [];
    const act = rand(6);
    if (act === 0 || !open.length) { const n = 1 + rand(500); if (!open.includes(n)) { open.push(n); turns[n] ??= 0; } }
    else if (act === 1) { const [n] = open.splice(rand(open.length), 1); gone = [`p${n}`]; }
    else if (act === 2) { const uids = Object.keys(save.mons); if (uids.length && save.panes[`p${open[0]}`]) P.assignTo(save, `p${open[0]}`, uids[rand(uids.length)], now); }
    else if (act === 3) { if (save.panes[`p${open[0]}`]) P.chooseSpecies(save, `p${open[0]}`, AVAILABLE[rand(AVAILABLE.length)], now); }
    else { const n = open[rand(open.length)]; const k = 1 + rand(8); turns[n] += k; total += k; }
    P.sync(save, { agents: open.map((n) => agent(n)), terminals: open.map((n) => term(n, turns[n])), gone, now });
    assert.ok(Object.keys(save.mons).length >= count);
    count = Object.keys(save.mons).length;
    const uids = Object.values(save.panes);
    assert.equal(new Set(uids).size, uids.length, "one agent per Pokémon");
    for (const n of open) assert.ok(own(save, `p${n}`), "every agent has one");
    for (const m of Object.values(save.mons)) assert.ok(isShown(m.id) && save.dex[m.id]);
    assert.equal(Object.values(save.mons).reduce((n, m) => n + m.xp, 0), total, "every turn is one Pokémon's experience");
    assert.ok(save.eggs.length <= P.EGG_SLOTS);
    assert.deepEqual(P.readSave(JSON.parse(JSON.stringify(save))), JSON.parse(JSON.stringify(save)));
    save = P.readSave(save);
  }
  assert.ok(save.stats.hatched > 0 && save.stats.evolved > 0);
});

test("choosing a species takes out the one you own, else brings a new Lv 5; the other goes to the box", () => {
  const save = started(4, 40);
  const uid = save.panes.p1;
  P.chooseSpecies(save, "p1", 25, NOON);
  assert.equal(own(save, "p1").id, 25);
  assert.equal(P.levelOf(own(save, "p1").xp), 5);
  P.chooseSpecies(save, "p1", 4, NOON);
  assert.equal(save.panes.p1, uid);
  assert.equal(own(save, "p1").xp, 40);
});

test("taking another agent's Pokémon swaps the two", () => {
  const save = game();
  P.sync(save, { agents: [agent(1), agent(2)], terminals: [], now: NOON });
  const { p1, p2 } = save.panes;
  P.assignTo(save, "p1", p2, NOON);
  assert.deepEqual(save.panes, { p1: p2, p2: p1 });
});

test("eggs come from turns, merged pull requests and streaks, and hatch one at a time", () => {
  const save = started(1);
  const world = (n) => ({ agents: [agent(1)], terminals: [term(1, n)], now: NOON });
  assert.ok(P.sync(save, world(100)).some((e) => e.type === "egg" && e.why === "turns"));
  const prs = Array.from({ length: 19 }, (_, i) => `a#${i}`);
  P.addMerged(save, [...prs, "a#3"], NOON);
  assert.equal(save.eggs.length, 1);
  P.addMerged(save, ["a#4", "b#4"], NOON);
  assert.equal(save.stats.prs, 20);
  assert.deepEqual(save.eggs.map((e) => e.why), ["turns", "prs"]);
  const before = Object.keys(save.mons).length;
  const events = P.sync(save, world(100 + P.EGG_TURNS));
  const hatch = events.find((e) => e.type === "hatch");
  assert.equal(Object.keys(save.mons).length, before + 1);
  assert.equal(save.mons[hatch.uid].met.how, "egg");
  assert.equal(save.eggs.length, 1);
  assert.equal(save.eggs[0].n, 0);
});

test("a full nest keeps one egg waiting instead of losing it or piling them up", () => {
  const save = started(1);
  save.eggs = Array.from({ length: P.EGG_SLOTS }, () => ({ n: 0, why: "turns", at: NOON }));
  save.stats.turns = 1000;
  P.sync(save, { agents: [], terminals: [], now: NOON });
  assert.equal(save.eggs.length, P.EGG_SLOTS);
  save.eggs.shift();
  P.sync(save, { agents: [], terminals: [], now: NOON });
  assert.equal(save.eggs.length, P.EGG_SLOTS);
  save.eggs.shift();
  P.sync(save, { agents: [], terminals: [], now: NOON });
  assert.equal(save.eggs.length, P.EGG_SLOTS - 1);
});

test("a region's Pokémon win its medals in order, then its title and a legendary", () => {
  const save = started(143); // Snorlax, no evolution
  const events = play(save, 600);
  assert.deepEqual(events.filter((e) => e.type === "medal").map((e) => [e.gen, e.i]), [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [1, i]));
  const title = events.filter((e) => e.type === "champion");
  assert.equal(title.length, 1);
  assert.ok(isLegend(save.mons[title[0].uid].id) && generationOf(save.mons[title[0].uid].id) === 1);
});

test("streaks: today can still be empty, free weekends don't break them, a missed workday does", () => {
  const days = {};
  const worked = (...back) => back.forEach((d) => { days[P.dayKey(NOON - d * DAY)] = 3; });
  worked(1, 2); // Tuesday, Monday
  assert.equal(P.streakOf(days, NOON), 2);
  worked(5, 6); // Friday, Thursday, with the weekend off
  assert.equal(P.streakOf(days, NOON), 4);
  worked(8); // Tuesday: Wednesday was missed
  assert.equal(P.streakOf(days, NOON), 4);
  assert.equal(P.streakOf({}, NOON), 0);
});

test("achievements unlock once, and every one of them can be read and described", () => {
  const save = started(143);
  const events = [];
  play(save, 100);
  P.checkAchievements(save, NOON, events);
  P.checkAchievements(save, NOON, events);
  assert.equal(events.filter((e) => e.id === "turns-100").length, 1);
  assert.equal(new Set(P.ACHIEVEMENTS.map((a) => a.id)).size, P.ACHIEVEMENTS.length);
  for (const a of P.ACHIEVEMENTS) {
    assert.ok(Number.isFinite(a.value(save, NOON)) && a.goal > 0 && a.text && a.name, a.id);
    assert.match(P.messageFor(save, { type: "achievement", id: a.id }).title, /Achievement/);
  }
});

test("a save that isn't one starts over; a damaged one keeps what it can", () => {
  for (const bad of [null, undefined, 3, "x", [], {}, { v: 2, at: 1 }]) assert.equal(P.readSave(bad), null);
  const save = P.readSave({ v: 1, at: NOON, mons: { 3: { id: 4, xp: 2, met: {} }, 4: {} }, panes: { p1: "3", p2: "9" }, stats: { turns: "x" }, hours: [1] });
  assert.deepEqual(save.panes, { p1: "3" });
  assert.deepEqual(Object.keys(save.mons), ["3"]);
  assert.equal(save.stats.turns, 0);
  assert.equal(save.hours.length, 24);
  assert.equal(save.next, 4, "a new Pokémon never takes an old one's number");
});

test("generations: whatever is on, only its Pokémon join, hatch and evolve", () => {
  const all = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const picks = [...all.map((g) => [g]), [1, 2], [4, 9], [2, 3, 7]];
  for (const on of picks) {
    const save = game();
    save.off = all.filter((g) => !on.includes(g));
    for (let n = 1; n <= 12; n++) P.sync(save, { agents: [agent(n)], terminals: [], now: NOON });
    save.eggs = Array.from({ length: P.EGG_SLOTS }, () => ({ n: 0, why: "turns", at: NOON }));
    for (let n = 1; n <= 12; n++) play(save, 150, { pane: `p${n}` });
    const legends = Object.values(save.mons).filter((m) => m.met.how === "champion").length;
    assert.ok(save.stats.hatched > 0 && save.stats.evolved > 0, `gens ${on}`);
    assert.ok(Object.keys(save.dex).length > 12 + legends);
    for (const id of Object.keys(save.dex).map(Number)) assert.ok(on.includes(generationOf(id)), `#${id} with only ${on}`);
  }
});

test("generations: a baby from one that's off doesn't hide its parent, and Eevee keeps to the ones on", () => {
  const kanto = basesFor((g) => g === 1);
  assert.ok(kanto.includes(25) && kanto.includes(143) && !kanto.includes(26) && !kanto.includes(150));
  assert.ok(!BASES.includes(25) && BASES.includes(172));
  assert.ok(!basesFor((g) => g === 2).includes(169), "Crobat still needs its Zubat");
  const save = started(133, 200);
  save.off = [2, 3, 4, 5, 6, 7, 8, 9];
  own(save, "p1").habits = { n: 20, night: 20 }; // would be Umbreon
  assert.ok([134, 135, 136].includes(P.evolutionFor(save, save.panes.p1)));
});

test("generations: turning one off keeps its Pokémon in the box, until you want it back", () => {
  const save = started(1, 40);
  P.toggleGen(save, 1);
  assert.deepEqual([save.off, P.unwantedPanes(save)], [[1], ["p1"]]);
  const bulbasaur = save.panes.p1;
  P.swapUnwanted(save, NOON, []);
  assert.notEqual(save.panes.p1, bulbasaur);
  assert.deepEqual(P.unwantedPanes(save), []);
  assert.equal(save.mons[bulbasaur].xp, 40, "nothing is lost");
  P.toBox(save, "p1", NOON);
  for (let n = 2; n < 12; n++) P.joinTeam(save, agent(n), NOON, []);
  assert.equal(P.paneOf(save, bulbasaur), null);
  P.toggleGen(save, 1);
  P.joinTeam(save, agent(1), NOON, []);
  assert.deepEqual(save.off, []);
  for (const g of [1, 2, 3, 4, 5, 6, 7, 8, 9]) P.toggleGen(save, g);
  assert.equal(save.off.length, 8, "one always stays on");
  assert.deepEqual(P.readSave({ ...save, off: [2, "x", 99] }).off, [2]);
  assert.deepEqual(P.readSave({ ...save, off: [1, 2, 3, 4, 5, 6, 7, 8, 9] }).off, []);
  assert.deepEqual(P.readSave({ ...save, off: undefined }).off, [], "saves from before the setting");
});

test("the Pokémon that comes back to a pane is the last one that worked there", () => {
  const save = started(1);
  P.chooseSpecies(save, "p1", 25, NOON);
  const pikachu = save.panes.p1;
  P.toBox(save, "p1", NOON);
  P.joinTeam(save, agent(1), NOON, []);
  assert.equal(save.panes.p1, pikachu);
});

test("one that starts at the top level still evolves, a stage per turn", () => {
  const save = started(4, 5000);
  const events = play(save, 3);
  assert.equal(own(save, "p1").id, 6);
  assert.deepEqual(events.filter((e) => e.type === "evolve").map((e) => e.to), [5, 6]);
  assert.ok(!events.some((e) => e.type === "level"));
});

test("eggs skip a region with nobody new left, even the least known one", () => {
  const save = started(1);
  for (const id of BASES.filter((b) => generationOf(b) === 1)) save.dex[id] = { at: NOON, n: 1 };
  for (const id of AVAILABLE.filter((a) => generationOf(a) > 1 && !BASES.includes(a))) save.dex[id] = { at: NOON, n: 1 };
  for (const gen of [2, 3, 4, 5, 6, 7, 8, 9]) for (const id of BASES.filter((b) => generationOf(b) === gen).slice(3)) save.dex[id] = { at: NOON, n: 1 };
  const known = new Set(Object.keys(save.dex).map(Number));
  save.eggs = [{ n: P.EGG_TURNS - 1, why: "turns", at: NOON }];
  play(save, 1);
  assert.ok(!known.has(Object.values(save.mons).find((m) => m.met.how === "egg").met.id));
});

test("an agent is gone after a minute away, unless its machine is out of reach", () => {
  const missing = {};
  const at = (now, layout, homes) => P.gonePanes({
    panes: { p1: "1", p2: "2" }, here: new Set(["p1"]), missing, homes, now, after: 60e3,
    machines: [{ name: null, layout: "ready" }, { name: "box", layout }],
  });
  assert.deepEqual(at(0, "ready", { p2: "box" }), []);
  assert.deepEqual(at(50e3, "unavailable", { p2: "box" }), []);
  assert.deepEqual(at(500e3, "unavailable", { p2: "box" }), []);
  assert.deepEqual(at(500e3, "loading", {}), [], "not seen since Herdr opened: its machine may still be connecting");
  assert.deepEqual(at(510e3, "ready", { p2: "box" }), [], "back in reach: the minute starts again");
  assert.deepEqual(at(570e3, "ready", { p2: "box" }), ["p2"]);
  delete missing.p2;
  assert.deepEqual(at(0, "unavailable", { p2: null }), []);
  assert.deepEqual(at(60e3, "unavailable", { p2: null }), ["p2"], "another machine's trouble doesn't matter here");
});

test("a turn cut short isn't charged to the next agent in that terminal", () => {
  const began = {}, took = {};
  P.timeTurns([agent(5, { status: "working" })], began, took, 1000);
  P.timeTurns([], began, took, 2000);
  P.timeTurns([agent(5)], began, took, 54000000);
  assert.deepEqual([began, took], [{}, {}]);
  P.timeTurns([agent(5, { status: "working" })], began, took, 54001000);
  P.timeTurns([agent(5, { status: "blocked" })], began, took, 54031000);
  assert.deepEqual(took, { t5: 30000 });
});

test("shinies: about one in 50 new Pokémon, twice that with a week's streak", () => {
  const share = (days) => {
    const save = game();
    for (let d = 0; d < days; d++) save.days[P.dayKey(NOON - d * DAY)] = 1;
    let shiny = 0;
    for (let n = 0; n < 6000; n++) {
      save.mons = {};
      save.panes = {};
      if (save.mons[P.joinTeam(save, agent(n), NOON, [])].shiny) shiny++;
    }
    return shiny / 6000;
  };
  const usual = share(1), streak = share(7);
  assert.ok(Math.abs(usual - 1 / P.SHINY_ODDS) < 0.007, `${usual}`);
  assert.ok(Math.abs(streak - 1 / P.SHINY_ODDS_STREAK) < 0.01, `${streak}`);
});
