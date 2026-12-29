import { test } from "node:test";
import assert from "node:assert/strict";
import { nextWaiting } from "../../mods/glow-tabs/waiting.js";

const agent = (address, status, seq, focused = false) => ({ address, status, seq, focused });

test("the one waiting longest for you comes first, before the finished ones", () => {
  const agents = [agent("done", "done", 1), agent("new", "blocked", 9), agent("old", "blocked", 3), agent("busy", "working", 0)];
  assert.equal(nextWaiting(agents).address, "old");
});

test("pressing it again walks through all of them and starts over", () => {
  const base = [["a", "blocked", 1], ["b", "blocked", 2], ["c", "done", 3]];
  const from = (here) => nextWaiting(base.map(([address, status, seq]) => agent(address, status, seq, address === here))).address;
  assert.deepEqual([from("a"), from("b"), from("c")], ["b", "c", "a"]);
});

test("nothing to go to when no agent waits, or only the one you're in", () => {
  assert.equal(nextWaiting([]), null);
  assert.equal(nextWaiting([agent("a", "working", 1), agent("b", "idle", 2)]), null);
  assert.equal(nextWaiting([agent("a", "blocked", 1, true), agent("b", "working", 2)]), null);
});
