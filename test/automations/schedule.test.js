import { test } from "node:test";
import assert from "node:assert/strict";
import { dueRun, nextDue, parseCron } from "../../mods/automations/schedule.js";

const MIN = 60_000;
const at = (h, m, day = 5) => new Date(2027, 0, day, h, m).getTime();
const daily = { kind: "daily", time: "09:00" };
const every = { kind: "interval", minutes: 10 };

const CASES = [
  ["before the time", daily, { since: at(8, 58), now: at(8, 59) }, null],
  ["on time", daily, { since: at(8, 59), now: at(9, 0) }, { missed: false }],
  ["not twice for the same time", daily, { since: at(9, 0), now: at(9, 0) + 2000, lastFired: at(9, 0) }, null],
  ["slept through it", daily, { since: at(8, 0), now: at(11, 0) }, { missed: true }],
  ["slept through several days: 1 run", daily, { since: at(8, 0, 5), now: at(11, 0, 9) }, { missed: true }],
  ["clock set back an hour after the run", daily, { since: at(8, 30), now: at(8, 31), lastFired: at(9, 0) }, null],
  ["clock set back, the old time comes round again", daily, { since: at(8, 59), now: at(9, 0) + 1000, lastFired: at(9, 0) + 2000 }, null],
  ["the last tick is in the future", daily, { since: at(12, 0), now: at(8, 59) }, null],
  ["a mark from a clock days ahead is dropped", daily, { since: at(8, 59), now: at(9, 0), lastFired: at(9, 0, 25) }, { missed: false }],
  ["interval not yet", every, { since: at(9, 5), now: at(9, 9), lastFired: at(9, 0) }, null],
  ["interval due", every, { since: at(9, 9), now: at(9, 10), lastFired: at(9, 0) }, { missed: false }],
  ["interval after a restart does not repeat itself", every, { since: at(9, 0), now: at(9, 1), lastFired: at(9, 0) }, null],
  ["interval counts from the last save", every, { since: at(9, 9), now: at(9, 10), savedAt: at(9, 0) }, { missed: false }],
];

for (const [name, schedule, clock, expected] of CASES) {
  test(`schedule: ${name}`, () => assert.deepEqual(dueRun(schedule, clock), expected));
}

test("a runner that ticks every 2 s through a day starts a daily schedule once", () => {
  let lastFired;
  let since = at(0, 0);
  let fired = 0;
  for (let now = since; now < at(23, 59); now += MIN / 2) {
    if (dueRun(daily, { since, now, lastFired })) { fired += 1; lastFired = now; }
    since = now;
  }
  assert.equal(fired, 1);
});

test("cron fields: valid and invalid", () => {
  assert.ok(parseCron("*/15 9-17 * * 1-5"));
  for (const bad of ["", "* * * *", "60 * * * *", "*/0 * * * *", "5-1 * * * *", "a * * * *"]) assert.equal(parseCron(bad), null, bad);
  assert.equal(nextDue({ kind: "cron", cron: "nope" }, at(9, 0)), null);
});
