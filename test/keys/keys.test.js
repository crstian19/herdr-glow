import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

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

test("every mod a key opens is in the repo", () => {
  for (const [, action] of bindings) {
    const mod = /^mod\.open:(.+)$/.exec(action)?.[1];
    if (mod) assert.ok(existsSync(new URL(`../../mods/${mod}/mod.json`, import.meta.url)), mod);
  }
});
