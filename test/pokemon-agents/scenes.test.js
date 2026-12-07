import "../usage-limits/stubs/hooks.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
const { sceneChoiceOf, sceneFor, GAMES, SHUFFLE_MS } = await import("../../mods/pokemon-agents/scenes.js");

test("the scenery is off unless someone picked shuffle or a game", () => {
  for (const v of [undefined, null, "", "nope", 3, {}]) assert.equal(sceneChoiceOf(v), "off", String(v));
  assert.equal(sceneFor(undefined), null);
  assert.equal(sceneChoiceOf("shuffle"), "shuffle");
  assert.equal(sceneChoiceOf(GAMES[0].id), GAMES[0].id);
});

test("shuffle moves to another scene every SHUFFLE_MS", () => {
  const a = sceneFor("shuffle", 0), b = sceneFor("shuffle", SHUFFLE_MS);
  assert.ok(a && b);
  assert.notEqual(a.key, b.key);
});
