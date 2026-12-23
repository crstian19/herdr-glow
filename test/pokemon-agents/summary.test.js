import { test } from "node:test";
import assert from "node:assert/strict";
import * as P from "../../mods/pokemon-agents/progress.js";
import * as S from "../../mods/pokemon-agents/summary.js";

const NOW = new Date(2026, 2, 30, 9).getTime(); // the day after Europe's clocks change
const mon = (id, xp, more = {}) => ({ id, xp, met: { at: NOW, id, how: "agent" }, ...more });
function save() {
  const s = P.newSave(NOW);
  s.mons = { 1: mon(4, 50), 2: mon(7, 90, { out: 5 }), 3: mon(1, 10, { out: 9 }), 4: mon(6, 400) };
  s.panes = { p1: "1", p4: "4" };
  s.dex = { 4: { at: NOW, n: 1 }, 152: { at: NOW, n: 1 } };
  return s;
}

test("durations read naturally, and an unknown one is a dash", () => {
  const min = 60e3;
  assert.deepEqual([0, undefined, 5e3, 9 * min, 75 * min, 50 * 60 * min].map(S.duration), ["—", "—", "<1m", "9m", "1h 15m", "2d 2h"]);
  assert.equal(S.thousands(1234567), "1,234,567");
  assert.deepEqual([10e3, 5 * min, 3 * 60 * min, 72 * 60 * min].map((ms) => S.ago(NOW - ms, NOW)), ["just now", "5m ago", "3h ago", "3d ago"]);
});

test("the last days end today, one each, also across a clock change", () => {
  const s = save();
  s.days[P.dayKey(NOW)] = 7;
  const days = S.lastDays(s, 30, NOW);
  assert.equal(new Set(days.map((d) => d.label)).size, 30);
  assert.deepEqual(days.at(-1), { label: "30 Mar", value: 7 });
  assert.equal(days[0].label, "1 Mar");
});

test("the PC lists the team by strength and the box in the order you choose", () => {
  const ids = (sort) => S.roster(save(), sort).box.map((m) => m.uid);
  assert.deepEqual(S.roster(save()).team.map((m) => [m.uid, m.pane]), [["4", "p4"], ["1", "p1"]]);
  assert.deepEqual([ids("recent"), ids("level"), ids("dex"), ids("nonsense")], [["3", "2"], ["2", "3"], ["3", "2"], ["3", "2"]]);
  assert.deepEqual(S.strongest(save(), 2).map((m) => m.uid), ["4", "2"]);
});

test("a Pokémon's turns count for each of its types, and regions show how much is known", () => {
  const types = Object.fromEntries(S.turnsByType(save()).map((t) => [t.name, t.value]));
  assert.deepEqual(types, { Fire: 450, Flying: 400, Water: 90, Grass: 10, Poison: 10 });
  const [kanto, johto, hoenn] = S.dexByRegion(save());
  assert.deepEqual([kanto.seen, kanto.total, johto.seen, hoenn.seen], [1, 151, 1, 0]);
  assert.match(S.originOf(mon(1, 0, { met: { how: "egg" } })), /egg/);
});
