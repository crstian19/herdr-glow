import { test } from "node:test";
import assert from "node:assert/strict";
import { AVAILABLE } from "../../mods/pokemon-agents/names.js";
import { BALLS, ballFor } from "../../mods/pokemon-agents/balls.js";

const NOON = new Date(2026, 11, 23, 12).getTime();
const NIGHT = new Date(2026, 11, 23, 23).getTime();
const mon = (id, more = {}, met = {}) => ({ id, met: { id, at: NOON, how: "agent", ...met }, ...more });
const share = (kind, make) => {
  let n = 0;
  for (let uid = 0; uid < 2000; uid++) if (ballFor(String(uid), make(uid)) === kind) n++;
  return n / 2000;
};

test("every Pokémon has a ball that exists, and every ball turns up", () => {
  const seen = new Set();
  for (const id of AVAILABLE) {
    for (let n = 0; n < 5; n++) seen.add(ballFor(`${id}-${n}`, mon(id)));
    seen.add(ballFor("1", mon(id, { shiny: true }))).add(ballFor("1", mon(id, {}, { how: "egg" })));
    assert.ok(BALLS[ballFor(String(id), { id })], `#${id}, a sub-agent's`);
  }
  assert.deepEqual([...seen].sort(), Object.keys(BALLS).sort());
});

test("legendaries come in a Master Ball, shinies in a Cherish Ball, hatchlings in a Dream Ball", () => {
  assert.equal(ballFor("1", mon(150)), "master");
  assert.equal(ballFor("1", mon(144, {}, { how: "champion" })), "master");
  assert.equal(ballFor("1", mon(25, { shiny: true })), "cherish");
  assert.equal(ballFor("1", mon(25, {}, { how: "egg" })), "dream");
});

test("it keeps its ball when it evolves and as it trains", () => {
  for (let uid = 0; uid < 200; uid++) {
    const before = mon(133);
    assert.equal(ballFor(uid, before), ballFor(uid, { ...before, id: 134, xp: 900 }));
  }
});

test("a lucky Master Ball is rare, and the night brings Dusk Balls", () => {
  const master = share("master", () => mon(16));
  assert.ok(master > 0.015 && master < 0.05, `${master}`);
  assert.equal(share("dusk", () => mon(16)), 0);
  assert.ok(share("dusk", () => mon(16, {}, { at: NIGHT })) > 0.05);
});
