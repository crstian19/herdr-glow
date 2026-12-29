import { test } from "node:test";
import assert from "node:assert/strict";
import { nextWaiting } from "../../mods/glow-tabs/waiting.js";

const agent = (address, status, seq, focused = false) => ({ address, status, seq, focused });

// Presses the key as Herdr does: the agent you land on gets focus, and a finished one turns idle.
function walk(agents, presses) {
  let list = agents, visited = [];
  return Array.from({ length: presses }, () => {
    const result = nextWaiting(list, visited);
    visited = result.visited;
    const to = result.next?.address ?? null;
    if (to) list = list.map((a) => ({ ...a, focused: a.address === to, status: a.address === to && a.status === "done" ? "idle" : a.status }));
    return to;
  });
}

test("the one waiting longest for you comes first, before the finished ones", () => {
  const agents = [agent("done", "done", 1), agent("new", "blocked", 9), agent("old", "blocked", 3), agent("busy", "working", 0)];
  assert.equal(nextWaiting(agents).next.address, "old");
});

test("pressing it again walks through every one, finished ones included, then starts over", () => {
  const agents = [agent("a", "blocked", 1), agent("b", "blocked", 2), agent("c", "done", 3), agent("d", "done", 4)];
  assert.deepEqual(walk(agents, 6), ["a", "b", "c", "d", "a", "b"]);
});

test("starting from one that waits goes on to the others", () => {
  assert.deepEqual(walk([agent("a", "blocked", 1, true), agent("b", "blocked", 2), agent("c", "done", 3)], 3), ["b", "c", "a"]);
});

test("an agent that asks again after you saw it is new", () => {
  const { visited } = nextWaiting([agent("a", "blocked", 1), agent("b", "blocked", 5)]);
  assert.equal(nextWaiting([agent("a", "blocked", 3), agent("b", "blocked", 5)], visited).next.address, "a");
});

test("nothing to go to when no agent waits, or only the one you're in", () => {
  assert.equal(nextWaiting([]).next, null);
  assert.equal(nextWaiting([agent("a", "working", 1), agent("b", "idle", 2)]).next, null);
  assert.equal(nextWaiting([agent("a", "blocked", 1, true), agent("b", "working", 2)]).next, null);
});
