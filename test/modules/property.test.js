import { test } from "node:test";
import assert from "node:assert/strict";
import { alreadyShown, place } from "../../tools/modules/place.mjs";
import { forget, unplace } from "../../tools/modules/unplace.mjs";
import { nodes } from "../../tools/modules/tree.mjs";
import { MODULES } from "./kit.js";

const RUNS = 3000;
const PLACES = Object.entries(MODULES).flatMap(([name, spec]) => Object.keys(spec.places).filter((p) => p !== "popup").map((p) => [name, p]));

function seeded(seed) {
  let state = seed;
  const next = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  const int = (n) => Math.floor(next() * n);
  return { int, chance: (p) => next() < p, pick: (list) => list[int(list.length)] };
}

const MODS = ["agents", "tabs", "files", "company-agents", "sheet-tabs", "workspace-status"];

function leaf(r, id) {
  const node = { id: `${id}`, type: "block", content: { mod: r.pick(MODS) } };
  if (r.chance(0.4)) node.size = { px: r.pick([24, 28, 40, 42, 300]) };
  return node;
}

function tree(r, depth, count) {
  count.n += 1;
  const id = `n${count.n}`;
  if (depth > 3 || r.chance(0.3)) return leaf(r, id);
  const node = { id, type: r.pick(["row", "column", "stack"]), children: [] };
  for (let i = r.int(3); i >= 0; i--) node.children.push(tree(r, depth + 1, count));
  if (node.type === "stack") node.active = node.children[0].id;
  if (r.chance(0.3)) node.size = { px: r.pick([28, 200]) };
  if (r.chance(0.2)) node.min = 44;
  return node;
}

function layoutFrom(r) {
  const root = tree(r, 0, { n: 0 });
  const panes = r.pick(nodes(root).filter((node) => node.type === "block"));
  if (panes) panes.content = { tab: "active", ...(r.chance(0.5) ? { pane: { header: { content: { mod: "pane" }, height: 30 } } } : {}) };
  if (r.chance(0.5)) root.theme = "graphite";
  if (r.chance(0.3)) root.toast = "toast";
  return root;
}

function tryPlace(state, name, where) {
  const job = { name, place: where, manifest: MODULES[name], spec: MODULES[name].places[where] };
  if (alreadyShown(state.layout, job, new Set(state.installs.filter((i) => i.module === name && i.where !== where).map((i) => i.placement.block)))) return false;
  const stale = state.installs.find((i) => i.module === name && i.where === where);
  state.installs = state.installs.filter((i) => i !== stale);
  if (stale) forget(state.installs, stale);
  try {
    const result = place(state.layout, state.containers, job);
    Object.assign(state, { layout: result.layout, containers: result.containers });
    state.installs.push({ module: name, where, placement: result.placement });
    return true;
  } catch (error) {
    if (!error.refused) throw error;
    return false;
  }
}

function takeOut(state, install) {
  state.installs = state.installs.filter((other) => other !== install);
  forget(state.installs, install);
  const result = unplace(state.layout, state.containers, install.module, install.placement);
  Object.assign(state, { layout: result.layout, containers: result.containers });
}

function removeAll(state, r) {
  while (state.installs.length) takeOut(state, r.pick(state.installs));
}

const addSome = (state, r) => {
  const asked = [];
  for (let i = r.int(6); i >= 0; i--) {
    const [name, where] = r.pick(PLACES);
    if (tryPlace(state, name, where)) asked.push([name, where]);
  }
  return asked;
};

test("adding modules to any tree and removing them in any order gives it back", () => {
  let placed = 0;
  for (let seed = 1; seed <= RUNS; seed++) {
    const r = seeded(seed);
    const before = layoutFrom(r);
    const state = { layout: structuredClone(before), containers: [], installs: [] };
    const asked = addSome(state, r);
    placed += asked.length;
    removeAll(state, r);
    assert.deepEqual(state.layout, before, `seed ${seed}: ${JSON.stringify(asked)}`);
    assert.deepEqual(state.containers, [], `seed ${seed}`);
  }
  assert.ok(placed > RUNS, "the generator must build layouts modules fit in");
});

test("adding twice is adding once", () => {
  for (let seed = 1; seed <= RUNS; seed++) {
    const r = seeded(seed);
    const state = { layout: layoutFrom(r), containers: [], installs: [] };
    const asked = addSome(state, r);
    const once = structuredClone(state.layout);
    for (const [name, where] of asked) {
      const replaced = ["tabs", "agents", "header", "toast"].includes(where);
      if (!replaced) assert.equal(tryPlace(state, name, where), false, `seed ${seed}: ${name} at ${where}`);
    }
    assert.deepEqual(state.layout, once, `seed ${seed}`);
  }
});
