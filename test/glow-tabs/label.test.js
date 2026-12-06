import { test } from "node:test";
import assert from "node:assert/strict";
import { agentNames, label, remember, leadOf, endedAgents, loadTitles, MAX_REMEMBERED } from "../../mods/glow-tabs/label.js";

const CODEX = { key: "codex", name: "Codex", agent: true };
const OMP = { key: "omp", name: "oh-my-pi", agent: true };
const ZSH = { key: "shell", name: "zsh", shell: true, agent: false };
const NAMES = agentNames([[CODEX, OMP]]);

const tab = (name, named = true) => ({ id: "tb1", name, named });
const agentLead = (title, program = CODEX) => ({ terminal: "t1", title, program, status: "working", cwd: "/home/me/Dev/web" });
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

const space = (tabs) => ({ id: "sp1", tabs });
const pane = (tabId, lead) => ({ ...lead, tab: tabId });

test("once its agent ends, a tab named after it shows the agent's last title, not the folder", () => {
  const memory = remember({}, [space([tab("Codex")])], [pane("tb1", agentLead("✳ Fix the login form"))], NAMES);
  assert.deepEqual(memory, { tb1: "Fix the login form" });
  assert.equal(label(tab("Codex"), shellLead(), NAMES, memory.tb1), "Fix the login form");
});

test("an unnamed tab whose agent ended also keeps the agent's last title", () => {
  const memory = remember({}, [space([tab("2", false)])], [pane("tb1", agentLead("⠋ Ship the release"))], NAMES);
  assert.equal(label(tab("2", false), shellLead(), NAMES, memory.tb1), "Ship the release");
});

test("a newer agent title replaces the remembered one; an untelling title keeps it", () => {
  let memory = remember({}, [space([tab("Codex")])], [pane("tb1", agentLead("✳ First task"))], NAMES);
  memory = remember(memory, [space([tab("Codex")])], [pane("tb1", agentLead("✳ Second task"))], NAMES);
  assert.equal(memory.tb1, "Second task");
  const same = remember(memory, [space([tab("Codex")])], [pane("tb1", agentLead("Codex"))], NAMES);
  assert.equal(same, memory);
});

test("nothing is remembered for a tab the person named", () => {
  assert.deepEqual(remember({}, [space([tab("Shorts")])], [pane("tb1", agentLead("✳ Fix it"))], NAMES), {});
});

test("tabs missing from spaces() keep their title: a restart or offline machine hides them a while", () => {
  const memory = { remote: "Old task", tb1: "Keep" };
  assert.equal(remember(memory, [], [], NAMES), memory);
  assert.equal(remember(memory, [space([tab("Codex")])], [pane("tb1", shellLead())], NAMES), memory);
});

test("past the limit, the oldest remembered titles go first", () => {
  const memory = Object.fromEntries(Array.from({ length: MAX_REMEMBERED }, (_, i) => [`old${i}`, `t${i}`]));
  const next = remember(memory, [space([tab("Codex")])], [pane("tb1", agentLead("✳ Newest"))], NAMES);
  assert.equal(Object.keys(next).length, MAX_REMEMBERED);
  assert.equal(next.tb1, "Newest");
  assert.ok(!("old0" in next));
});

test("an unchanged memory comes back as the same object, so it is not saved again", () => {
  const memory = { tb1: "Fix the login form" };
  assert.equal(remember(memory, [space([tab("Codex")])], [pane("tb1", agentLead("✳ Fix the login form"))], NAMES), memory);
  assert.equal(remember(memory, [space([tab("Codex")])], [pane("tb1", shellLead())], NAMES), memory);
});

test("a remembered title never beats a running agent or a name the person gave", () => {
  assert.equal(label(tab("Codex"), agentLead("✳ New work"), NAMES, "Old task"), "New work");
  assert.equal(label(tab("Shorts"), shellLead(), NAMES, "Old task"), "Shorts");
});

test("a new agent in the tab shows its own name until it sets a title, not the old task", () => {
  assert.equal(label(tab("Codex"), agentLead("Codex"), NAMES, "Old task"), "Codex");
});

test("a killed agent the pane still lists reads as ended once herdr-core sees a shell there", () => {
  const ended = endedAgents([{ address: "t1", program: ZSH }, { address: "t2", program: CODEX }, { address: "t3" }]);
  assert.deepEqual([...ended], ["t1"]);
  const killed = agentLead("~/Dev/web");
  assert.equal(label(tab("Codex"), killed, NAMES, "Fix the login form", ended), "Fix the login form");
  assert.equal(label(tab("Codex"), killed, NAMES, null, ended), "web");
});

test("an agent that reports no status is still live: its title shows and is remembered", () => {
  const quiet = { ...agentLead("✳ Fix login"), status: null };
  assert.equal(label(tab("Codex"), quiet, NAMES, "Old task"), "Fix login");
  assert.equal(remember({}, [space([tab("Codex")])], [pane("tb1", quiet)], NAMES).tb1, "Fix login");
});

test("a new agent with no status or title yet shows its name, not the old task", () => {
  assert.equal(label(tab("Codex"), { ...agentLead("Codex"), status: null }, NAMES, "Old task"), "Codex");
});

test("the lead is a live agent over a killed one in the same tab", () => {
  const dead = pane("tb1", { ...agentLead("~/x"), terminal: "t1" });
  const live = pane("tb1", { ...agentLead("✳ Deploy", OMP), terminal: "t2" });
  const ended = new Set(["t1"]);
  assert.equal(leadOf("tb1", [dead, live], ended).terminal, "t2");
  assert.equal(remember({}, [space([tab("Codex")])], [dead, live], NAMES, ended).tb1, "Deploy");
});

test("another program started where the agent ended shows itself, not the old title", () => {
  const HTOP = { key: "htop", name: "htop", agent: false, shell: false };
  assert.equal(label(tab("2", false), shellLead({ program: HTOP, title: "htop" }), NAMES, "Ship the release"), "htop");
});

test("saved titles keep only non-empty strings; anything else loads as empty", () => {
  assert.deepEqual(loadTitles('{"a":"Task","b":{"x":1},"c":"","d":3}'), { a: "Task" });
  for (const raw of [null, "", "nope", "[]", "null", "5"]) assert.deepEqual(loadTitles(raw), {}, String(raw));
});
