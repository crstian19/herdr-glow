import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { realpathSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fetchState } from "../../mods/mission-control/fetch.js";
import { anotherRuns, transcript } from "../../mods/mission-control/reader/locate.mjs";
import { read } from "../../mods/mission-control/reader/read.mjs";
import * as kit from "./_kit.mjs";

const { CWD, START, hcInfo, tempHome, write } = kit;
const SHARED = /^Another claude runs in this folder/;
const said = (text) => [{ type: "ai-title", aiTitle: text }];
const later = () => new Date(Date.now() + 60_000);
const look = (home, { info = hcInfo("claude"), shared = true } = {}) =>
  read("t7", info, home, { startOf: (pid) => (pid ? START : 0), others: () => shared });
const registry = (home, sessionId, more = {}) =>
  write(join(home, ".claude/sessions/4242.json"), JSON.stringify({ pid: 4242, sessionId, cwd: CWD, startedAt: START + 1000, ...more }));

function twoSessions() {
  const home = tempHome();
  kit.claudeFile(home, "mine-000001", said("Mine"));
  utimesSync(kit.claudeFile(home, "theirs-0001", said("Theirs")), later(), later());
  return home;
}

describe("two live agents in one folder", () => {
  it("shows no session, and why, rather than guess", async () => {
    const state = await look(twoSessions());
    assert.match(state.problem, SHARED);
    assert.equal(state.title, undefined);
  });

  it("does not show the other's only session before this one has written", async () => {
    const home = tempHome();
    kit.claudeFile(home, "theirs-0001", said("Theirs"));
    assert.match((await look(home)).problem, SHARED);
  });

  it("takes the session Claude registered for this process, also after /clear", async () => {
    const home = twoSessions();
    registry(home, "mine-000001");
    assert.equal((await look(home)).title, "Mine");
    const resumed = hcInfo("claude", { argv: ["claude", "--resume", "theirs-0001"] });
    assert.equal((await look(home, { info: resumed })).title, "Mine");
  });

  it("shows nothing for a registered session that has not been written", async () => {
    const home = twoSessions();
    registry(home, "cleared-0001");
    assert.equal(await look(home), undefined);
  });

  it("lets the terminal's label win over the registry", async () => {
    const home = twoSessions();
    registry(home, "mine-000001");
    const labels = { "focus-resume.agent": "claude", "focus-resume.session": "theirs-0001" };
    assert.equal((await look(home, { info: hcInfo("claude", { labels }) })).title, "Theirs");
  });

  it("ignores what an earlier process of the same number registered", async () => {
    const home = twoSessions();
    registry(home, "theirs-0001", { startedAt: START - 60_000 });
    assert.match((await look(home)).problem, SHARED);
    registry(home, "theirs-0001", { pid: 7 });
    assert.match((await look(home)).problem, SHARED);
  });

  it("takes the file the process holds open", () => {
    const home = twoSessions();
    const mine = join(home, ".claude/projects/-work-demo-app/mine-000001.jsonl");
    assert.equal(transcript({ agent: "claude", cwd: CWD, pid: 4242 }, home, 0, () => [mine], () => true), mine);
  });

  it("does not guess from a database either", async () => {
    const state = await look(tempHome(), { info: hcInfo("opencode") });
    assert.match(state.problem, /^Another opencode runs/);
  });
});

it("still gives a single agent the newest session, as after /clear", async () => {
  assert.equal((await look(twoSessions(), { shared: false })).title, "Theirs");
});

describe("another agent in the folder", () => {
  const processes = [
    { pid: 10, ppid: 1, args: "claude --resume abc" },
    { pid: 11, ppid: 10, args: "claude -p helper" },
    { pid: 20, ppid: 1, args: "node /x/bin/codex.js" },
    { pid: 21, ppid: 20, args: "/x/vendor/codex" },
    { pid: 30, ppid: 1, args: "/opt/bin/claude" },
    { pid: 40, ppid: 1, args: "vim claude" },
    { pid: 50, ppid: 1, args: "claude mcp serve" },
  ];
  const at = (folders) => ({ list: () => processes, folderOf: (pid) => folders[pid] });

  it("is one of the same kind, live, in that folder, and not part of this one", () => {
    assert.equal(anotherRuns("claude", CWD, 10, at({ 30: CWD })), true);
    assert.equal(anotherRuns("claude", CWD, 10, at({ 30: "/elsewhere", 11: CWD, 40: CWD, 50: CWD })), false);
    assert.equal(anotherRuns("codex", CWD, 10, at({ 30: CWD })), false);
    assert.equal(anotherRuns("codex", CWD, 20, at({ 20: CWD, 21: CWD })), false);
    assert.equal(anotherRuns("codex", CWD, 21, at({ 20: CWD, 21: CWD })), false);
  });

  it("is found among the real processes", { skip: process.platform === "win32" }, async () => {
    const folder = realpathSync(tempHome());
    const script = write(join(folder, "pi.js"), "process.stdout.write('up'); setInterval(() => {}, 1000);\n");
    const child = spawn(process.execPath, [script], { cwd: folder, stdio: ["ignore", "pipe", "ignore"] });
    try {
      await once(child.stdout, "data");
      assert.equal(anotherRuns("pi", folder, 0), true);
      assert.equal(anotherRuns("pi", folder, child.pid), false);
    } finally {
      child.kill();
    }
  });
});

it("hands the panel the reason", async () => {
  const exec = async () => ({ code: 0, stdout: JSON.stringify({ problem: "Another claude runs here." }) });
  assert.deepEqual(await fetchState(exec, { id: "t7" }, { script: "s" }), { raw: "", problem: "Another claude runs here." });
});
