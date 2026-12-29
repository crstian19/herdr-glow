import { test } from "node:test";
import assert from "node:assert/strict";
import { addKeys, bindingsFor, normalKey, removeKeys } from "../../tools/modules/keys.mjs";
import { MODULES } from "./kit.js";

const CLASHES = [
  { name: "a free key", keys: {}, added: 1, conflicts: 0 },
  { name: "taken in global", keys: { global: { "ctrl-shift-g": "tab.new" } }, added: 0, conflicts: 1 },
  { name: "taken in the layout", keys: { "layout:mine": { "ctrl-shift-g": "tab.new" } }, added: 0, conflicts: 1 },
  { name: "taken with the modifiers the other way", keys: { global: { "shift-ctrl-g": "tab.new" } }, added: 0, conflicts: 1 },
  { name: "already the same action", keys: { global: { "ctrl-shift-g": "mod.open:meter" } }, added: 0, conflicts: 0 },
  { name: "taken only in another layout", keys: { "layout:other": { "ctrl-shift-g": "tab.new" } }, added: 1, conflicts: 0 },
];

test("a key in use is never replaced", async (t) => {
  for (const { name, keys, added, conflicts } of CLASHES) {
    await t.test(name, () => {
      const input = structuredClone(keys);
      const result = addKeys(keys, { "ctrl-shift-g": "mod.open:meter" }, { layout: "mine" });
      assert.deepEqual([result.added.length, result.conflicts.length], [added, conflicts]);
      assert.deepEqual(keys, input);
      assert.deepEqual(removeKeys(result.keys, result.added).keys, input);
    });
  }
});

test("remove keeps a key the person changed, and one that was theirs", () => {
  const { keys, added } = addKeys({ global: { f5: "tab.new" } }, { "ctrl-shift-g": "mod.open:meter", f5: "tab.new" }, {});
  keys.global["ctrl-shift-g"] = "tab.close";
  const result = removeKeys(keys, added);
  assert.deepEqual(result, { keys: { global: { f5: "tab.new", "ctrl-shift-g": "tab.close" } }, changed: ["ctrl-shift-g"] });
});

test("the action of a key is the one for the place, with the block filled in", () => {
  assert.deepEqual(bindingsFor(MODULES.meter, "side", "meter-2"), { "ctrl-shift-g": "layout.toggle:meter-2" });
  assert.deepEqual(bindingsFor(MODULES.meter, "popup"), { "ctrl-shift-g": "mod.open:meter" });
  assert.deepEqual(bindingsFor(MODULES.meter, "status", "meter"), {});
  const object = { keys: { f5: { command: "layout.resize", args: { id: "{block}" } } } };
  assert.deepEqual(bindingsFor(object, "side", "a"), { f5: { command: "layout.resize", args: { id: "a" } } });
});

test("modifiers in any order are one key", () => {
  assert.equal(normalKey("Shift-Ctrl--"), normalKey("ctrl-shift--"));
  assert.notEqual(normalKey("ctrl-g"), normalKey("alt-g"));
});
