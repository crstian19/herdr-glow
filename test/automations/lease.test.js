import { test } from "node:test";
import assert from "node:assert/strict";
import { alive, beat, idle, release, BEAT_MS, STALE_MS } from "../../mods/automations/lease.js";

function world(...names) {
  const w = { lease: undefined, copies: new Map(names.map((n) => [n, { state: idle(), runner: false }])) };
  w.beat = (name, now) => {
    const copy = w.copies.get(name);
    const step = beat(copy.state, w.lease, { copy: name, kind: "status" }, now);
    copy.state = step.state;
    if (step.write) w.lease = step.write;
    if (step.action === "boot") { copy.runner = true; copy.since = step.state.since; }
    if (step.action === "stop") copy.runner = false;
    return step.action;
  };
  w.run = (from, to, who = names, order = who) => {
    for (let now = from; now <= to; now += BEAT_MS) {
      for (const name of order) w.beat(name, now);
      const runners = who.filter((n) => w.copies.get(n).runner);
      assert.ok(runners.length <= 1, `two runners at ${now}: ${runners}`);
    }
  };
  w.runners = () => names.filter((n) => w.copies.get(n).runner);
  return w;
}

test("1 copy runs after its second beat", () => {
  const w = world("a");
  assert.equal(w.beat("a", 1000), "wait");
  assert.equal(w.beat("a", 3000), "boot");
  assert.equal(w.beat("a", 5000), "run");
});

test("copies that start together end with 1 runner", () => {
  const w = world("a", "b", "c");
  w.run(0, 120_000);
  assert.equal(w.runners().length, 1);
});

test("a holder that renews keeps the lease from the others", () => {
  const w = world("a", "b");
  w.run(0, 300_000);
  assert.deepEqual(w.runners(), ["a"]);
  assert.ok(alive(w.lease, 300_000));
});

test("a dead holder's lease goes stale and the next copy knows when it last lived", () => {
  const w = world("a", "b");
  w.run(0, 20_000);
  const seen = w.lease.at;
  w.run(22_000, seen + STALE_MS + 3 * BEAT_MS, ["b"]);
  assert.equal(w.copies.get("b").runner, true);
  assert.equal(w.copies.get("b").since, seen);
});

test("a closed holder frees the lease at once", () => {
  const w = world("a", "b");
  w.run(0, 20_000);
  w.lease = release(w.lease, { copy: "a" }, 20_000);
  assert.equal(alive(w.lease, 20_000), false);
  w.run(22_000, 26_000, ["b"]);
  assert.equal(w.copies.get("b").runner, true);
  assert.equal(w.copies.get("b").since, 20_000);
});

test("release leaves another copy's lease alone", () => {
  assert.equal(release({ copy: "a", at: 1 }, { copy: "b" }, 2), null);
});

test("after sleep the holder stays, even when another copy beats first", () => {
  const w = world("a", "b");
  w.run(0, 20_000);
  const wake = 20_000 + 3_600_000;
  w.run(wake, wake + 60_000, ["a", "b"], ["b", "a"]);
  assert.deepEqual(w.runners(), ["a"]);
});

test("after sleep a holder that is gone is still replaced", () => {
  const w = world("a", "b");
  w.run(0, 20_000);
  const wake = 20_000 + 3_600_000;
  w.run(wake, wake + 10_000, ["b"]);
  assert.equal(w.copies.get("b").runner, true);
});

test("a clock set back keeps 1 runner and renews at once", () => {
  const w = world("a", "b");
  w.run(1_000_000, 1_020_000);
  w.run(500_000, 600_000);
  assert.deepEqual(w.runners(), ["a"]);
  assert.ok(alive(w.lease, 600_000));
});

test("a clock set back does not keep a dead lease alive for hours", () => {
  const w = world("b");
  w.lease = { copy: "gone", at: 10_000_000 };
  w.run(1_000_000, 1_006_000);
  assert.equal(w.copies.get("b").runner, true);
  assert.ok(w.copies.get("b").since <= 1_002_000);
});

test("the lease of the original mod is honored while fresh and taken once stale", () => {
  const w = world("a");
  w.lease = { copy: "cold", build: "bold", at: 1000 };
  w.run(2000, 40_000);
  assert.equal(w.copies.get("a").runner, false);
  w.run(42_000, 60_000);
  assert.equal(w.copies.get("a").runner, true);
  assert.equal(w.copies.get("a").since, 1000);
});

test("a holder that finds another copy's lease stops", () => {
  const w = world("a");
  w.run(0, 10_000);
  w.lease = { copy: "other", at: 12_000 };
  assert.equal(w.beat("a", 12_000), "stop");
});
