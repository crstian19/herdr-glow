import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { problemsIn } from "../../tools/modules/manifest.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const KEYS = JSON.parse(read("keys.json"));
const bindings = Object.entries(KEYS["layout:herdr-glow"]);

// Herdr 0.1.21's own keys: this layout adds to them and never takes one.
const HERDR = ["b", "n", "t", "k", "p", "o", "e", "w", "x", "z", "l", "m", "c", "v", "f"].map((letter) => `ctrl-shift-${letter}`);

test("the keys only apply while this layout shows", () => {
  assert.deepEqual(Object.keys(KEYS), ["layout:herdr-glow"]);
});

test("no key takes one of Herdr's, nor a plain ctrl+letter that programs need", () => {
  for (const [key] of bindings) {
    assert.ok(!HERDR.includes(key), key);
    assert.doesNotMatch(key, /^ctrl-[a-z[]$/);
    assert.doesNotMatch(key, /ctrl-alt|alt-ctrl/, "that is AltGr on Windows");
  }
});

test("every key that asks one of these mods for something names a command it answers", () => {
  const answers = { "glow-tabs": "mods/glow-tabs/main.js", insights: "mods/insights/main.js" };
  const asked = bindings.map(([, action]) => action).filter((action) => typeof action === "string" && /^(glow-|insights)/.test(action));
  assert.ok(asked.length > 0);
  for (const action of asked) {
    const [mod, command] = action.split(".");
    assert.match(read(answers[mod]), new RegExp(`=== "${command}"`), action);
  }
});

const PRESET = JSON.parse(read("presets/herdr-glow.json"));
const GLOW = JSON.parse(read("layouts/herdr-glow.json"));
const manifest = (mod) => JSON.parse(read(`mods/${mod}/module.json`));

const blockOf = (node, mod) => (node.content?.mod === mod ? node.id : (node.children ?? []).map((child) => blockOf(child, mod)).find(Boolean));

const actionsOf = (mod) => {
  const spec = manifest(mod);
  return Object.entries(spec.keys).map(([key, value]) => {
    const action = typeof value === "string" || value.command ? value : value[spec.default];
    return [key, typeof action === "string" ? action.replace("{block}", blockOf(GLOW, mod)) : action];
  });
};

const modOf = (action) => (typeof action === "string" ? /^(?:mod\.open:)?([a-z0-9-]+)(?:\.|$)/.exec(action)?.[1] : null);

test("the preset lists every module its layout shows", () => {
  const shown = [...JSON.stringify(GLOW).matchAll(/"(?:mod|toast)":"([a-z0-9-]+)"/g)].map((match) => match[1]);
  const inRepo = [...new Set(shown)].filter((mod) => existsSync(new URL(`../../mods/${mod}/mod.json`, import.meta.url)));
  for (const mod of inRepo) assert.ok(PRESET.modules.includes(mod), mod);
});

test("a module's keys are the preset's keys", () => {
  for (const mod of PRESET.modules) {
    for (const [key, action] of actionsOf(mod)) assert.deepEqual(KEYS["layout:herdr-glow"][key], action, `${mod} ${key}`);
  }
});

test("a key of the preset that asks a module for something is in its module.json", () => {
  for (const [key, action] of bindings) {
    const mod = modOf(action);
    if (PRESET.modules.includes(mod)) assert.ok(actionsOf(mod).some(([bound]) => bound === key), `${mod} ${key}`);
  }
});

test("no module takes one of Herdr's keys, and no two modules take the same one", () => {
  const taken = new Map();
  for (const mod of readdirSync(new URL("../../mods", import.meta.url))) {
    if (!existsSync(new URL(`../../mods/${mod}/module.json`, import.meta.url))) continue;
    assert.deepEqual(problemsIn(manifest(mod)), [], mod);
    for (const key of Object.keys(manifest(mod).keys ?? {})) {
      assert.ok(!HERDR.includes(key), `${mod} ${key}`);
      assert.equal(taken.get(key), undefined, `${mod} and ${taken.get(key)} take ${key}`);
      taken.set(key, mod);
    }
  }
});

test("every mod a key opens is in the repo", () => {
  for (const [, action] of bindings) {
    const mod = /^mod\.open:(.+)$/.exec(action)?.[1];
    if (mod) assert.ok(existsSync(new URL(`../../mods/${mod}/mod.json`, import.meta.url)), mod);
  }
});
