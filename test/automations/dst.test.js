import { test } from "node:test";
import assert from "node:assert/strict";
import { dueRun, nextDue } from "../../mods/automations/schedule.js";

process.env.TZ = "Europe/Madrid";

const MIN = 60_000;
const FALL = Date.parse("2026-10-25T01:50:00+02:00");
const SPRING = Date.parse("2026-03-29T01:50:00+01:00");
const clock = (ms) => `${new Date(ms).getHours()}:${String(new Date(ms).getMinutes()).padStart(2, "0")}`;
const cron = (expr) => ({ kind: "cron", cron: expr });

function runner(schedule, from, minutes) {
  const fired = [];
  let since = from;
  let lastFired;
  for (let now = from; now <= from + minutes * MIN; now += 3000) {
    const due = dueRun(schedule, { since, now, lastFired, savedAt: from });
    if (due) {
      lastFired = now;
      fired.push({ at: now, clock: clock(now), missed: due.missed });
    }
    since = now;
  }
  return fired;
}

test("repeated hour: a cron runs each wall-clock time once", () => {
  const fired = runner(cron("*/15 * * * *"), FALL, 140);
  assert.deepEqual(fired.map((f) => f.clock), ["2:00", "2:15", "2:30", "2:45", "3:00"]);
  assert.equal(fired.some((f) => f.missed), false);
});

test("repeated hour: a daily time runs once", () => {
  assert.deepEqual(runner({ kind: "daily", time: "02:30" }, FALL, 200).map((f) => f.clock), ["2:30"]);
});

test("repeated hour: a runner that starts in the second 02:xx finds nothing due again", () => {
  const second = Date.parse("2026-10-25T02:10:00+01:00");
  assert.deepEqual(runner({ kind: "daily", time: "02:30" }, second, 40), []);
});

test("repeated hour: an interval keeps its real-time pace", () => {
  const fired = runner({ kind: "interval", minutes: 30 }, FALL, 180);
  assert.equal(fired.length, 6);
  for (let i = 1; i < fired.length; i++) assert.ok(fired[i].at - fired[i - 1].at >= 30 * MIN);
});

test("skipped hour: a cron runs once for the times that do not exist, then goes on", () => {
  assert.deepEqual(runner(cron("*/15 * * * *"), SPRING, 40).map((f) => f.clock), ["3:00", "3:15", "3:30"]);
});

test("skipped hour: a daily time inside it runs once, right after the jump", () => {
  const fired = runner({ kind: "daily", time: "02:30" }, SPRING, 200);
  assert.deepEqual(fired.map((f) => [f.clock, f.missed]), [["3:00", false]]);
  assert.equal(clock(nextDue({ kind: "daily", time: "02:30" }, fired[0].at)), "2:30");
});

test("skipped hour: an interval keeps its real-time pace", () => {
  assert.equal(runner({ kind: "interval", minutes: 30 }, SPRING, 180).length, 6);
});

test("the next time is always after the time asked about", () => {
  for (const expr of ["*/15 * * * *", "30 2 * * *", "0 * * * *", "* 2 * * *"]) {
    for (const start of [FALL, SPRING]) {
      for (let after = start; after < start + 150 * MIN; after += 7 * MIN + 1234) {
        assert.ok(nextDue(cron(expr), after) > after, `${expr} after ${new Date(after).toISOString()}`);
      }
    }
  }
});
