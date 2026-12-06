import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { notice, notifySendArgs, command, WAIT_FOR_CLICK_DETACHED } from "../../mods/glow-notify/notice.js";

const CLAUDE = { key: "claude-code", name: "Claude Code", agent: true, icon: "icons/claude.svg" };
const agent = (over = {}) => ({
  address: "t2d", pane: "p1", space_name: "dev", tab_name: "Claude Code",
  title: "✳ Fix the login form", pane_name: null, program: CLAUDE, ...over,
});
const finished = { title: "Claude Code finished", level: "success", action: { name: "agent.focus", args: { terminal: "t2d" } } };

test("a finished agent's notification is titled with its task, not the agent's name", () => {
  const n = notice(finished, [agent()], []);
  assert.equal(n.summary, "Fix the login form");
  assert.equal(n.body, "Claude Code finished · dev");
});

test("a pane name someone gave wins over the live title", () => {
  assert.equal(notice(finished, [agent({ pane_name: "login bug" })], []).summary, "login bug");
});

test("when the title only says the agent's name, the tab name or folder is used", () => {
  assert.equal(notice(finished, [agent({ title: "✳ Claude Code", tab_name: "auth refactor" })], []).summary, "auth refactor");
  const panes = [{ pane: "p1", cwd: "/home/me/Dev/web/" }];
  assert.equal(notice(finished, [agent({ title: "Claude Code" })], panes).summary, "web");
});

test("shell prompt titles are skipped, task titles with @ or a slash command are kept", () => {
  const panes = [{ pane: "p1", cwd: "/home/me/Dev/web" }];
  for (const title of ["me@box: ~/Dev/web", "me@box", "~/Dev/web", "/home/me/Dev/web"]) {
    assert.equal(notice(finished, [agent({ title, tab_name: "Claude Code" })], panes).summary, "web", title);
  }
  assert.equal(notice(finished, [agent({ title: "✳ Fix @auth/login.ts" })], []).summary, "Fix @auth/login.ts");
  assert.equal(notice(finished, [agent({ title: "✳ /review PR 12" })], []).summary, "/review PR 12");
});

test("a notification with no known agent keeps Herdr's own text", () => {
  const n = notice({ title: "Update ready", body: "Restart to apply", level: "info" }, [], []);
  assert.equal(n.summary, "Update ready");
  assert.equal(n.body, "Restart to apply");
  assert.equal(n.focus, null);
});

test("without a terminal in the action, the last-changed agent named in the title is used", () => {
  const older = agent({ address: "t1", seq: 3, title: "✳ Old task" });
  const newer = agent({ address: "t2", seq: 9, title: "✳ New task" });
  assert.equal(notice({ title: "Claude Code finished" }, [older, newer], []).summary, "New task");
  assert.equal(notice({ title: "Codex finished" }, [older, newer], []).summary, "Codex finished");
});

test("a named terminal that is gone keeps Herdr's text, never another agent's task", () => {
  const busy = agent({ address: "t5", seq: 99, title: "⠋ Refactor DB" });
  assert.equal(notice(finished, [busy], []).summary, "Claude Code finished");
});

test("click action, urgency and timeout follow the notification", () => {
  assert.deepEqual(notice(finished, [agent()], []).focus, finished.action);
  assert.equal(notice({ ...finished, level: "error" }, [agent()], []).urgency, "critical");
  assert.equal(notice({ title: "x", level: "info" }, [], []).urgency, "normal");
  assert.ok(notifySendArgs(notice({ title: "x", timeout: 0 }, [], [])).includes("--expire-time=0"));
  assert.ok(!notifySendArgs(notice({ title: "x" }, [], [])).some((a) => a.startsWith("--expire-time")));
});

test("the icon is made absolute against the app folder, and an odd icon is dropped", () => {
  assert.equal(notice(finished, [agent()], [], "/home/me/.config/herdr-app").icon, "/home/me/.config/herdr-app/icons/claude.svg");
  assert.equal(notice({ title: "x", icon: "/abs/i.png" }, [], [], "/h").icon, "/abs/i.png");
  assert.equal(notice({ title: "x", icon: { svg: 1 } }, [], [], "/h").icon, null);
});

test("property: any text, flag-looking or shell-looking, comes out as exact positional arguments after --", () => {
  const nasty = ["-", "--icon=/etc/passwd", "$(id)", "`id`", "'", '"', "\\", ";", "\n", "&&", "|", "*", " ", "ñ✳", "%s"];
  let seed = 7;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % n; };
  const text = () => Array.from({ length: rand(6) + 1 }, () => nasty[rand(nasty.length)]).join("");
  for (let i = 0; i < 500; i++) {
    const focus = i % 2 ? { name: "agent.focus", args: { terminal: text() } } : null;
    const n = { summary: text(), body: text(), urgency: "normal", icon: null, timeout: null, focus };
    const [, args] = command(n);
    const dash = args.lastIndexOf("--");
    assert.deepEqual(args.slice(dash + 1), [n.summary, n.body]);
    if (focus) assert.deepEqual(JSON.parse(args[6]), focus.args);
  }
});

test("the click waiter returns at once: it closes its stdio before waiting", () => {
  const script = WAIT_FOR_CLICK_DETACHED.replace(/^notify-send --help.*$/m, "").replace('notify-send --wait --action=default=Open "$@"', "sleep 30");
  const started = Date.now();
  execFileSync("setsid", ["-f", "sh", "-c", script, "sh", "x", "{}"], { timeout: 5000 });
  assert.ok(Date.now() - started < 2000);
});

test("without --action support, the waiter still shows the notification", () => {
  const dir = execFileSync("mktemp", ["-d"]).toString().trim();
  execFileSync("sh", ["-c", `printf '#!/bin/sh\\n[ "$1" = --help ] && exit 0\\necho "$@" > "${dir}/out"\\n' > "${dir}/notify-send"; chmod +x "${dir}/notify-send"`]);
  execFileSync("sh", ["-c", WAIT_FOR_CLICK_DETACHED, "sh", "agent.focus", "{}", "--", "Title", "Body"], { env: { ...process.env, PATH: `${dir}:${process.env.PATH}` } });
  assert.equal(execFileSync("cat", [`${dir}/out`]).toString().trim(), "-- Title Body");
  execFileSync("rm", ["-r", dir]);
});
