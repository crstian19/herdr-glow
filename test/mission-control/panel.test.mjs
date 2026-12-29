import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fakeCx, host, reset } from "./_host.mjs";
import * as kit from "./_kit.mjs";
import { fetchState, NO_NODE } from "../../mods/mission-control/fetch.js";
import { bundle, READER_FILES } from "../../mods/mission-control/reader/bundle.js";
import { locate, STATE_VERSION } from "../../mods/mission-control/view.js";

const READER = new URL("../../mods/mission-control/reader/", import.meta.url);
const SOURCE = bundle(READER_FILES.map((name) => readFileSync(new URL(`${name}.mjs`, READER), "utf8")));

describe("the reader sent to another machine", () => {
  it("joins every file of the reader", () => {
    const files = readdirSync(READER).filter((name) => name.endsWith(".mjs")).map((name) => name.slice(0, -4));
    assert.deepEqual([...READER_FILES].sort(), files.sort());
  });

  it("fits in one argument", () => assert.ok(Buffer.byteLength(SOURCE) < 100_000));

  it("reads a session as the installed one does", { skip: process.platform === "win32" }, () => {
    const home = kit.tempHome();
    kit.claudeFile(home, "claude-0001", kit.CLAUDE);
    const info = { ...kit.hcInfo("claude", { pid: process.pid }), labels: { "focus-resume.agent": "claude", "focus-resume.session": "claude-0001" } };
    kit.write(join(home, "bin/hc"), `#!/bin/sh\ncat <<'END'\n${JSON.stringify(info)}\nEND\n`);
    execFileSync("chmod", ["+x", join(home, "bin/hc")]);
    const env = { ...process.env, HOME: home, PATH: `${join(home, "bin")}:${process.env.PATH}` };
    const sent = execFileSync(process.execPath, ["--input-type=module", "-e", SOURCE, "t7"], { env, encoding: "utf8" });
    const installed = execFileSync(process.execPath, [new URL("main.mjs", READER).pathname, "t7"], { env, encoding: "utf8" });
    assert.equal(JSON.parse(sent).title, "Login redirect fix");
    assert.equal(sent, installed);
  });
});

describe("fetching the state", () => {
  const local = locate("t7");
  const remote = locate("box/t7");
  const given = { script: "/app/main.mjs", source: async () => "SOURCE" };
  const calls = [];
  const exec = (answers) => async (command, args, options) => {
    calls.push([command, args, options.on]);
    const answer = answers[command];
    if (answer instanceof Error) throw answer;
    return answer;
  };

  it("runs the installed reader here", async () => {
    calls.length = 0;
    assert.deepEqual(await fetchState(exec({ node: { code: 0, stdout: "{}" } }), local, given), { raw: "{}" });
    assert.deepEqual(calls, [["node", ["/app/main.mjs", "t7"], undefined]]);
  });

  it("says in one line that Node is missing here", async () => {
    assert.equal((await fetchState(exec({ node: new Error("No such file or directory") }), local, given)).problem, NO_NODE);
    assert.equal((await fetchState(exec({ node: { code: 127, stdout: "" } }), local, given)).problem, NO_NODE);
  });

  it("keeps what it had after a timeout or a failed run", async () => {
    assert.equal(await fetchState(exec({ node: new Error("command timed out") }), local, given), null);
    assert.equal(await fetchState(exec({ node: { code: 1, stdout: "" } }), local, given), null);
  });

  it("sends the reader to another machine", async () => {
    calls.length = 0;
    await fetchState(exec({ node: { code: 0, stdout: "{}" } }), remote, given);
    assert.deepEqual(calls, [["node", ["--input-type=module", "-e", "SOURCE", "t7"], "box"]]);
  });

  it("falls back to pi's file where there is no Node", async () => {
    const answers = { node: new Error("not found"), cat: { code: 0, stdout: "PI" } };
    assert.deepEqual(await fetchState(exec(answers), remote, given), { raw: "PI" });
    assert.deepEqual(await fetchState(exec({ ...answers, cat: { code: 1, stdout: "" } }), remote, given), { raw: "" });
    assert.equal(await fetchState(exec({ node: new Error("unreachable"), cat: new Error("unreachable") }), remote, given), null);
  });
});

describe("the panel", () => {
  const STATE = JSON.stringify({ version: STATE_VERSION, agent: "codex", goal: "Ship it", status: "working", needsYou: [], tasks: [{ text: "one", status: "pending" }], prs: [] });
  const start = async (extra) => {
    const { default: Panel } = await import("../../mods/mission-control/main.js");
    reset({ focused: { terminal: "t7", pane: "p1" }, agents: [{ address: "t7" }], exec: async () => ({ code: 0, stdout: STATE }), ...extra });
    const view = new Panel();
    const cx = fakeCx();
    view.init({}, cx);
    return { view, cx };
  };
  const open = async (extra) => {
    const { view, cx } = await start(extra);
    await cx.pending[0];
    host.texts.length = 0;
    view.render();
    return { view, cx };
  };
  const press = (view, cx, key) => view.key({ key, modifiers: {} }, cx);

  for (const part of [undefined, "strip"]) {
    it(`draws the ${part ?? "panel"} form`, async () => {
      await open({ props: { part } });
      for (const text of ["Ship it", "one", "codex", "Working"]) assert.ok(host.texts.includes(text), text);
    });
  }

  it("says the empty text without naming an agent", async () => {
    await open({ exec: async () => ({ code: 0, stdout: "" }) });
    assert.ok(host.texts.includes("Nothing tracked for this agent yet. The panel follows the agent you focus."));
  });

  it("never runs two reads at once", async () => {
    let running = 0;
    const { view, cx } = await start({ exec: () => { running += 1; return new Promise(() => {}); } });
    view.refresh(cx);
    assert.equal(running, 1);
  });

  it("closes a popup on Escape", async () => {
    const { view, cx } = await open({ props: { overlay: "o1" } });
    press(view, cx, "escape");
    assert.deepEqual(host.closed, ["o1"]);
  });

  it("hides the block that shows it, found by what it shows", async () => {
    const { view, cx } = await open({ layout: { children: [{ id: "b7", content: { mod: "mission-control" } }] } });
    press(view, cx, "q");
    assert.deepEqual(host.runs, [["layout.hide", { id: "b7" }]]);
  });

  it("toggles the panel from the one line form, or opens the popup without one", async () => {
    await open({ props: { part: "status" }, layout: { id: "s", content: { mod: "mission-control", props: { part: "status" } } } });
    host.handlers.on_click?.();
    await open({ props: { part: "status" }, exec: async () => ({ code: 0, stdout: STATE }) });
    assert.ok(host.texts.includes("0/1"));
    host.handlers.on_click();
    assert.deepEqual(host.runs, [["mod.open", { name: "mission-control" }]]);
  });
});
