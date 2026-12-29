import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { digitPick, openingOrder, rows } from "../../mods/glow-switcher/list.js";

const agent = (title, status, seq, space_name = "dev", program = "Claude Code") => ({ address: title, title, status, seq, space_name, program: { name: program } });
const names = (agents, filter = "") => rows(agents, filter, (a) => a.title, openingOrder(agents)).map((row) => row.name);

const AGENTS = [
  agent("Fix login", "idle", 9),
  agent("Upgrade chart", "working", 1, "cluster", "pi"),
  agent("Old question", "blocked", 2),
  agent("New question", "blocked", 8),
  agent("Write docs", "done", 3),
];

test("the ones that need you come first, then finished, working and idle; the latest first in each", () => {
  assert.deepEqual(names(AGENTS), ["New question", "Old question", "Write docs", "Upgrade chart", "Fix login"]);
});

test("rows stay put while the list is open, and an agent started since goes last", () => {
  const order = openingOrder(AGENTS);
  const later = [agent("Just started", "blocked", 99), ...AGENTS.map((a) => (a.title === "Fix login" ? { ...a, status: "blocked", seq: 50 } : a))];
  assert.deepEqual(rows(later, "", (a) => a.title, order).map((row) => row.name), [...order, "Just started"]);
});

test("typing filters by title, space, program and state, in any order", () => {
  assert.deepEqual(names(AGENTS, "LOGIN"), ["Fix login"]);
  assert.deepEqual(names(AGENTS, "pi cluster"), ["Upgrade chart"]);
  assert.deepEqual(names(AGENTS, "needs you old"), ["Old question"]);
  assert.deepEqual(names(AGENTS, "nothing like it"), []);
});

test("an agent is found by its live title even when its tab goes by another name", () => {
  assert.equal(rows(AGENTS, "upgrade", () => "Release", []).length, 1);
});

test("an agent with no space, program or known state still gets a row", () => {
  assert.deepEqual(names([{ title: "bare", status: null, seq: 0 }]), ["bare"]);
});

test("a lone digit picks a row that exists; a digit inside a filter is text", () => {
  assert.equal(digitPick("", "1", 3), 0);
  assert.equal(digitPick("", "4", 3), null);
  assert.equal(digitPick("", "0", 3), null);
  assert.equal(digitPick("v", "v2", 3), null);
  assert.equal(digitPick("12", "1", 3), null);
});

test("the switcher names agents exactly as their tabs do: both mods carry the same label.js", () => {
  const read = (mod) => readFileSync(new URL(`../../mods/${mod}/label.js`, import.meta.url), "utf8");
  assert.equal(read("glow-switcher"), read("glow-tabs"));
});
