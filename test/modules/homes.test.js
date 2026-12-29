import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { add } from "../../tools/modules/install.mjs";
import { addPreset, removePreset } from "../../tools/modules/preset.mjs";
import { remove } from "../../tools/modules/uninstall.mjs";
import { contextFor, homeWith, layout, repoWith, snapshot } from "./kit.js";

const RUNS = 120;
const repo = repoWith();
const shipped = (rel) => readFileSync(join(repo, rel), "utf8");
const MODS = ["bar", "meter", "strip", "lists"];
const SAME_OR_MINE = ["themes/look.json", "layouts/look.json", ...MODS.flatMap((name) => ["mod.json", "main.js", "module.json"].map((file) => `mods/${name}/${file}`))];

function seeded(seed) {
  let state = seed * 7919;
  const next = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  const int = (n) => Math.floor(next() * n);
  return { int, chance: (p) => next() < p, pick: (list) => list[int(list.length)] };
}

function startingFiles(r) {
  const files = { "layouts/mine.json": layout("main"), "keys.json": { global: { f5: "tab.new" } } };
  if (r.chance(0.3)) files["mods/meter/notes.txt"] = "mine\n";
  for (const rel of SAME_OR_MINE) {
    const roll = r.int(10);
    if (roll < 2) files[rel] = shipped(rel);
    else if (roll === 2 && !rel.endsWith("module.json")) files[rel] = rel.endsWith(".json") ? '{"id":"mine"}\n' : "mine\n";
  }
  return files;
}

const STEPS = {
  add: (context, r) => add(context, [r.pick(MODS)], { layout: "mine" }),
  addPreset: (context) => addPreset(context, "look"),
  remove: (context, r) => remove(context, [r.pick(MODS)]),
  removePreset: (context) => removePreset(context, "look"),
};

const allowRefusal = (promise) => promise.catch((error) => {
  if (!error.refused) throw error;
});

const meaning = (files) => Object.fromEntries(Object.entries(files)
  .filter(([rel]) => rel !== "data/herdr-modules.json")
  .map(([rel, text]) => [rel, rel === "keys.json" || rel === "layouts/mine.json" ? JSON.parse(text) : text]));

test("any home, any sequence of add and remove, ends with your files as they started", async () => {
  for (let seed = 1; seed <= RUNS; seed++) {
    const r = seeded(seed);
    const home = homeWith(startingFiles(r));
    const before = meaning(snapshot(home));
    const context = contextFor(repo, home);
    const done = [];
    for (let i = r.int(7); i >= 0; i--) {
      const step = r.pick(Object.keys(STEPS));
      done.push(step);
      await allowRefusal(STEPS[step](context, r));
    }
    await allowRefusal(removePreset(context, "look"));
    for (const name of MODS) await allowRefusal(remove(context, [name]));
    assert.deepEqual(meaning(snapshot(home)), before, `seed ${seed}: ${done.join(" ")}`);
  }
});
