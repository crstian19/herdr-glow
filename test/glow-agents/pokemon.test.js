import { test } from "node:test";
import assert from "node:assert/strict";
import { pokemonOf, hasStrip } from "../../mods/glow-agents/pokemon.js";

const strip = { panes: { p1: 25 } };
const agent = (status, pane = "p1") => ({ pane, status });
const ALL = ["Normal", "Determined", "Worried", "Happy"];

test("the face follows the agent: determined working, worried blocked, happy done, else normal", () => {
  const face = (status) => pokemonOf(agent(status), strip, { 25: ALL }, true).path;
  assert.equal(face("working"), "data/pokemon-agents/portraits/0025/Determined.png");
  assert.equal(face("blocked"), "data/pokemon-agents/portraits/0025/Worried.png");
  assert.equal(face("done"), "data/pokemon-agents/portraits/0025/Happy.png");
  assert.equal(face("idle"), "data/pokemon-agents/portraits/0025/Normal.png");
});

test("a Pokémon without that face shows Normal, else the first face it has", () => {
  assert.equal(pokemonOf(agent("blocked"), strip, { 25: ["Normal", "Happy"] }, true).path, "data/pokemon-agents/portraits/0025/Normal.png");
  assert.equal(pokemonOf(agent("blocked"), strip, { 25: ["Sad"] }, true).path, "data/pokemon-agents/portraits/0025/Sad.png");
});

test("with no portraits the menu icon shows, once the strip has fetched the icons", () => {
  assert.deepEqual(pokemonOf(agent("working"), strip, {}, true), { kind: "icon", path: "data/pokemon-agents/icons/25.png" });
  assert.equal(pokemonOf(agent("working"), strip, { 25: [] }, false), null);
});

test("without the strip, or for an agent it hasn't named, the program icon stays", () => {
  for (const s of [undefined, null, {}, { panes: {} }, { panes: { p1: 0 } }, { panes: { p1: 1026 } }, { panes: { p1: "25" } }]) {
    assert.equal(pokemonOf(agent("working"), s, { 25: ALL }, true), null, JSON.stringify(s));
  }
  assert.equal(pokemonOf(agent("working", null), strip, { 25: ALL }, true), null);
});

test("faces need the strip in the layout, wherever it sits in the tree", () => {
  assert.equal(hasStrip({ id: "root", children: [{ id: "main", children: [{ type: "block", content: { mod: "pokemon-agents" } }] }] }), true);
  for (const tree of [null, undefined, {}, { children: [] }, { children: [{ content: { mod: "agents" } }] }, "pokemon-agents"]) {
    assert.equal(hasStrip(tree), false, JSON.stringify(tree));
  }
});
