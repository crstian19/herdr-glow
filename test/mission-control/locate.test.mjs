import assert from "node:assert/strict";
import { closeSync, openSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { identify, openFiles, transcript } from "../../mods/mission-control/reader/locate.mjs";
import { elapsed } from "../../mods/mission-control/reader/read.mjs";
import * as kit from "./_kit.mjs";

const { CWD, hcInfo, readIn, tempHome, write } = kit;

describe("identify", () => {
  const session = (agent, ...argv) => identify(hcInfo(agent, { argv: [agent, ...argv] })).session;

  it("reads the flag that names a session for each agent", () => {
    assert.equal(session("claude", "--resume", "abc-123456"), "abc-123456");
    assert.equal(session("claude", "--resume=abc-123456"), "abc-123456");
    assert.equal(session("codex", "resume", "0199-aaaa"), "0199-aaaa");
    assert.equal(session("opencode", "-s", "ses_01abc"), "ses_01abc");
  });

  it("does not take another flag or a search word for a session", () => {
    assert.equal(session("codex", "-s", "workspace-write1"), undefined);
    assert.equal(session("gemini", "--resume", "latest"), undefined);
    assert.equal(session("claude", "-r", "login"), undefined);
    assert.equal(session("claude", "--resume", "--verbose"), undefined);
  });

  it("ignores a session labelled for another agent", () => {
    const place = identify(hcInfo("codex", { labels: { "focus-resume.agent": "claude", "focus-resume.session": "claude-0001" } }));
    assert.equal(place.agent, "codex");
    assert.equal(place.session, undefined);
  });

  it("knows an agent from its script and an ended one from its label", () => {
    assert.equal(identify({ foreground: { name: "MainThread", argv: ["node", "/x/bin/gemini.js"], pid: 1 } }).agent, "gemini");
    const ended = identify({ foreground: { name: "zsh", argv: ["zsh"], pid: 2 }, labels: { "focus-resume.agent": "claude" } });
    assert.deepEqual([ended.agent, ended.pid], ["claude", undefined]);
    assert.equal(identify({ foreground: { name: "zsh", argv: ["zsh", "claude"] } }), undefined);
  });
});

describe("never outside the agent's folder", () => {
  const home = tempHome();
  const outside = write(join(home, "secret.jsonl"), "{}\n");
  kit.claudeFile(home, "claude-0001", []);
  const find = (session) => transcript({ agent: "claude", session, cwd: CWD }, home, 0);

  for (const session of [outside, join(home, ".claude/projects/../../secret.jsonl"), "../../secret", "a/../../../secret", "/etc/passwd"]) {
    it(`refuses ${session}`, () => assert.equal(find(session), undefined));
  }

  it("takes the file of the session, by id or by path", () => {
    const file = join(home, ".claude/projects/-work-demo-app/claude-0001.jsonl");
    assert.equal(find("claude-0001"), file);
    assert.equal(find(file), file);
  });

  it("is not fooled by a folder outside given as the agent's cwd", () => {
    assert.equal(transcript({ agent: "claude", cwd: "/../.." }, home, 0), undefined);
  });

  it("refuses a terminal id that is not one", async () => {
    for (const id of ["../t7", "t7/..", "x"]) assert.equal(await readIn(home, hcInfo("claude"), id), undefined);
  });
});

describe("two agents in one folder", () => {
  const place = (home, extra) => ({ agent: "claude", cwd: CWD, ...extra, home });
  const later = () => new Date(Date.now() + 1000);

  it("gives the newer agent the session born after it, however busy the older one is", async () => {
    const home = tempHome();
    const older = kit.claudeFile(home, "older-0001", []);
    await sleep(30);
    const since = Date.now();
    await sleep(30);
    const mine = kit.claudeFile(home, "newer-0001", []);
    utimesSync(older, later(), later());
    assert.equal(transcript(place(home), home, since, () => []), mine);
  });

  it("prefers the file the agent's process holds open", () => {
    const home = tempHome();
    const held = kit.claudeFile(home, "held-00001", []);
    const other = kit.claudeFile(home, "other-0001", []);
    utimesSync(other, later(), later());
    assert.equal(transcript(place(home), home, 0, () => [held]), held);
  });

  it("finds the open files of a process", { skip: process.platform !== "linux" }, () => {
    const file = write(join(tempHome(), "open.jsonl"), "");
    const fd = openSync(file, "r");
    try {
      assert.ok(openFiles(process.pid).includes(file));
    } finally {
      closeSync(fd);
    }
  });

  it("leaves a Codex sub-agent's own session alone", async () => {
    const home = tempHome();
    kit.codexFile(home, kit.CODEX);
    kit.codexFile(home, [{ type: "session_meta", payload: { id: "child", cwd: CWD, thread_source: "subagent" } }], "rollout-2026-01-01T11-00-00-child-001");
    assert.equal((await readIn(home, hcInfo("codex"))).title, "Health endpoint");
  });
});

it("does not guess a session when the start of the agent is unknown", async () => {
  const home = tempHome();
  kit.claudeFile(home, "claude-0001", kit.CLAUDE);
  assert.equal(await readIn(home, hcInfo("claude"), "t7", 0), undefined);
});

it("shows an ended agent only its labelled session", async () => {
  const home = tempHome();
  kit.claudeFile(home, "claude-0001", kit.CLAUDE);
  const info = { foreground: { name: "zsh", argv: ["zsh"], cwd: CWD, pid: 1 }, labels: { "focus-resume.agent": "claude", "focus-resume.session": "claude-0001" } };
  const state = await readIn(home, info);
  assert.equal(state.status, "ended");
});

it("reads the elapsed time ps prints", () => {
  assert.equal(elapsed("  00:07\n"), 7);
  assert.equal(elapsed("01:02:03"), 3723);
  assert.equal(elapsed("2-00:00:01"), 172_801);
  assert.equal(elapsed(""), undefined);
});
