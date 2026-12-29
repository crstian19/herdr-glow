import { test } from "node:test";
import assert from "node:assert/strict";
import { blank, looksLikeFile, normalize } from "../../mods/automations/model.js";
import { claimCommand, freshRequests } from "../../mods/automations/requests.js";

const OLD = {
  id: "a1", name: "Nightly", enabled: true, agent: "codex", folder: "/w", prompt: "Review",
  trigger: { type: "schedule", schedule: { kind: "daily", time: "03:00" } },
  check: { cmd: "scripts/check.sh" }, pre: { cmd: "git log -5 --oneline" }, updatedAt: 42, extra: { keep: true },
};

test("old data keeps every value it had and gains the missing ones", () => {
  const a = normalize(OLD);
  assert.equal(a.id, "a1");
  assert.equal(a.updatedAt, 42);
  assert.equal(a.enabled, true);
  assert.deepEqual(a.extra, { keep: true });
  assert.equal(a.trigger.schedule.time, "03:00");
  assert.deepEqual(a.trigger.schedule.days, [1, 2, 3, 4, 5]);
  assert.equal(a.check.kind, "file");
  assert.equal(a.pre.kind, "inline");
  assert.equal(a.post.kind, "none");
  assert.equal(a.overlap, "skip");
});

test("normalizing twice changes nothing: a save does not rewrite an automation", () => {
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(normalize(OLD)))), normalize(OLD));
});

test("a new automation is manual: nothing starts by itself", () => {
  assert.equal(blank().trigger.type, "manual");
  assert.equal(blank().catchUp, false);
});

test("only 1 path reads as a script file", () => {
  assert.ok(looksLikeFile('"my scripts/a.ps1"'));
  assert.equal(looksLikeFile("git log -5"), false);
});

test("a command every copy receives is taken by the first only", () => {
  const stamp = claimCommand(undefined, "run-a1", 5000);
  assert.deepEqual(stamp, { command: "run-a1", at: 5000 });
  assert.equal(claimCommand(stamp, "run-a1", 5100), null);
  assert.ok(claimCommand(stamp, "run-a2", 5100));
  assert.ok(claimCommand(stamp, "run-a1", 7000));
});

test("waiting requests run once each, and old ones never", () => {
  const list = [{ id: "a", at: 1000 }, { id: "a", at: 1100 }, { id: "b", at: 1000 }, {}];
  assert.deepEqual(freshRequests(list, 2000).map((q) => q.id), ["a", "b"]);
  assert.deepEqual(freshRequests(list, 1000 + 3_600_000), []);
});
