import { test } from "node:test";
import assert from "node:assert/strict";
import { agentNames, label } from "../../mods/glow-tabs/label.js";

const CODEX = { key: "codex", name: "Codex", agent: true };
const OMP = { key: "omp", name: "oh-my-pi", agent: true };
const ZSH = { key: "shell", name: "zsh", shell: true, agent: false };
const NAMES = agentNames([[CODEX, OMP]]);

const tab = (name, named = true) => ({ id: "tb1", name, named });
const agentLead = (title, program = CODEX) => ({ terminal: "t1", title, program, cwd: "/home/me/Dev/web" });
const shellLead = (over = {}) => ({ terminal: "t1", title: "zsh", program: ZSH, cwd: "/home/me/Dev/web", ...over });

test("a running agent's tab named after it shows the agent's live title", () => {
  assert.equal(label(tab("Codex"), agentLead("✳ Fix the login form"), NAMES), "Fix the login form");
});

test("a tab named after the agent's key follows the live title too", () => {
  assert.equal(label(tab("omp"), agentLead("⠋ Ship the release", OMP), NAMES), "Ship the release");
});

test("once the agent ends, its tab shows the terminal's folder, not the agent's name", () => {
  assert.equal(label(tab("Codex"), shellLead(), NAMES), "web");
  assert.equal(label(tab("omp"), shellLead({ cwd: "/home/me/Dev/m3u/" }), NAMES), "m3u");
  assert.equal(label(tab("oh-my-pi"), shellLead(), NAMES), "web");
});

test("with no folder known, an ended agent's tab shows the program it runs now", () => {
  assert.equal(label(tab("Codex"), shellLead({ cwd: null }), NAMES), "zsh");
  assert.equal(label(tab("Codex"), undefined, NAMES), "Terminal");
});

test("a name the person gave stays, agent running or not", () => {
  assert.equal(label(tab("Shorts"), agentLead("✳ Fix the login form"), NAMES), "Shorts");
  assert.equal(label(tab("Shorts"), shellLead(), NAMES), "Shorts");
});

test("an unnamed tab behaves as Herdr's: the live title for an agent, else the program", () => {
  assert.equal(label(tab("2", false), agentLead("✳ Fix the login form"), NAMES), "Fix the login form");
  assert.equal(label(tab("2", false), shellLead(), NAMES), "zsh");
  assert.equal(label(tab("2", false), undefined, NAMES), "Terminal");
});

test("a running agent with nothing telling in its title keeps the tab's name", () => {
  for (const title of ["Codex", "codex", "~/Dev/web", "me@host", "t1", ""]) {
    assert.equal(label(tab("Codex"), agentLead(title), NAMES), "Codex", title);
  }
});

test("agent names are matched without case and from every list", () => {
  const names = agentNames([[CODEX], null, [{ key: "pi", name: "Pi" }]]);
  assert.deepEqual([...names].sort(), ["codex", "pi"]);
  assert.equal(label(tab("CODEX"), shellLead(), names), "web");
});
