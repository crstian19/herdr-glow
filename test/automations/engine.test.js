import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { host, reset, fakeCx } from "./_host.mjs";

const { Engine } = await import("../../mods/automations/engine.js");
const S = await import("../../mods/automations/store.js");

const ARGV = ["claude", "--skip", "Review"];
const AUTO = { id: "a1", name: "Nightly", folder: "/repo", prompt: "Review", mode: "interactive" };
const mine = { address: "t901", argv: ARGV, cwd: "/repo", state: "live" };
const foreign = { address: "t900", argv: ["claude", "--skip", "other work"], cwd: "/other", state: "live" };

beforeEach(reset);

const defsFile = () => join(host.home, "data", "automations.json");
const define = (...automations) => writeFileSync(defsFile(), JSON.stringify({ automations }));
const history = async (id = "a1") => (await S.loadRuns()).index[id] ?? [];
const running = () => host.shared.get(S.KEY.running) ?? [];
const did = (name) => host.runs.filter(([n]) => n === name);
const hcDid = (verb) => host.hcCalls.filter((args) => args[0] === verb);

async function booted(automation = AUTO) {
  define(automation);
  const engine = new Engine("c1");
  const cx = fakeCx();
  await engine.boot(cx);
  return { engine, cx };
}

async function launch(appear, automation = AUTO) {
  const { engine, cx } = await booted(automation);
  host.onRun = (name) => {
    if (name === "tab.new" || name === "space.new") host.terminals = [...host.terminals, ...appear];
  };
  engine.fire(cx, engine.defs[0], "manual", {});
  await cx.settle();
  return { engine, cx };
}

async function assertNotAdopted(reason) {
  const [rec] = await history();
  assert.equal(rec.status, "failed");
  assert.match(rec.reason, reason);
  assert.deepEqual(running(), []);
  assert.deepEqual(hcDid("label"), []);
  assert.deepEqual([...did("tab.close"), ...did("terminal.kill")], []);
}

test("interactive: a terminal someone else opened first is left alone", async () => {
  await launch([foreign, mine]);
  assert.equal(running()[0].address, "t901");
  assert.deepEqual(hcDid("label").map((a) => a[1]), ["t901"]);
});

test("interactive: an agent started through a login shell is recognised", async () => {
  const argv = ["/bin/zsh", "-lic", "\"$@\"; exec \"$0\" -li", "/bin/zsh", ...ARGV];
  await launch([foreign, { ...mine, argv }]);
  assert.equal(running()[0].address, "t901");
});

const NOT_OURS = [
  ["another folder", { ...mine, cwd: "/elsewhere" }],
  ["another prompt", { ...mine, argv: ["claude", "--skip", "mine"] }],
  ["a sub-agent", { ...mine, parent: "t5" }],
  ["another machine", { ...mine, address: "box/t1" }],
  ["a plain shell", { ...mine, argv: ["/bin/zsh"] }],
];

for (const [name, terminal] of NOT_OURS) {
  test(`interactive: ${name} is not adopted`, async () => {
    await launch([terminal]);
    await assertNotAdopted(/did not start/);
  });
}

test("interactive: two terminals that could be ours fail the run", async () => {
  await launch([mine, { ...mine, address: "t902" }]);
  await assertNotAdopted(/cannot tell/i);
});

test("interactive: two automations started together each take their own terminal", async () => {
  define(AUTO, { ...AUTO, id: "a2", name: "Other" });
  const engine = new Engine("c1");
  const cx = fakeCx();
  await engine.boot(cx);
  let next = 901;
  host.onRun = () => { host.terminals = [...host.terminals, { ...mine, address: `t${next++}` }]; };
  for (const a of engine.defs) engine.fire(cx, a, "manual", {});
  await cx.settle();
  assert.deepEqual(running().map((r) => r.address).sort(), ["t901", "t902"]);
});

const endTab = async (panes) => {
  const { engine, cx } = await launch([mine], { ...AUTO, tabEnd: "close" });
  host.panes = panes;
  host.terminals = [{ ...mine, status: "done", turn: 1 }];
  await engine.tick(cx);
  await cx.settle();
  assert.equal((await history())[0].status, "ok");
};

test("tab end: the tab of the run closes", async () => {
  await endTab([{ tab: "b1", terminal: "t901" }]);
  assert.deepEqual(did("tab.close"), [["tab.close", { id: "b1", confirmed: true }]]);
});

test("tab end: a tab that also holds other panes stays, only the agent ends", async () => {
  await endTab([{ tab: "b1", terminal: "t901" }, { tab: "b1", terminal: "t7" }]);
  assert.deepEqual(did("tab.close"), []);
  assert.deepEqual(did("terminal.kill"), [["terminal.kill", { terminal: "t901" }]]);
});

async function headless(answer, deadline = Date.now() + 3_600_000) {
  const { engine, cx } = await booted({ ...AUTO, mode: "headless" });
  await S.ensureDir(S.runDir("r1"));
  host.shared.set(S.KEY.running, [{ runId: "r1", automationId: "a1", phase: "agent", mode: "headless", address: "t5", deadline }]);
  host.onHc = (args) => (args[0] === "get" ? answer() : { code: 0, stdout: "", stderr: "" });
  await engine.tick(cx);
  await cx.settle();
}

const NO_ANSWER = [
  ["a failed call", () => ({ code: 1, stdout: "", stderr: "cannot reach herdr-core" })],
  ["output that is not JSON", () => ({ code: 0, stdout: "garbage", stderr: "" })],
  ["an unknown machine", () => ({ code: 4, stdout: "", stderr: "" })],
  ["a call that throws", () => { throw new Error("core restarting"); }],
];

for (const [name, answer] of NO_ANSWER) {
  test(`headless: ${name} keeps the run waiting`, async () => {
    await headless(answer);
    assert.equal(running()[0].phase, "agent");
    assert.deepEqual(hcDid("rm"), []);
  });

  test(`headless: the deadline still ends a run after ${name}`, async () => {
    await headless(answer, Date.now() - 1);
    assert.deepEqual(running(), []);
    assert.equal((await history())[0].status, "timed out");
    assert.equal(hcDid("kill").length, 1);
  });
}

test("headless: no such terminal means finished", async () => {
  await headless(() => ({ code: 3, stdout: "", stderr: "{\"error\":{\"kind\":\"not_found\"}}" }));
  assert.deepEqual(running(), []);
  assert.equal((await history())[0].status, "failed");
});

test("headless: an exit means finished", async () => {
  await headless(() => ({ code: 0, stdout: "{\"state\":\"finished\",\"exit_code\":0}", stderr: "" }));
  assert.equal((await history())[0].status, "ok");
});

test("interactive: a terminal missing from the list is checked before the run ends", async () => {
  const { engine, cx } = await launch([mine]);
  host.terminals = [];
  host.onHc = () => ({ code: 1, stdout: "", stderr: "cannot reach herdr-core" });
  await engine.tick(cx);
  await cx.settle();
  assert.equal(running()[0].phase, "agent");
  host.onHc = () => ({ code: 3, stdout: "", stderr: "" });
  await engine.tick(cx);
  await cx.settle();
  assert.match((await history())[0].reason, /closed/);
});

const HAND = { name: "hand", folder: "/repo" };

test("an automation written by hand without an id keeps one id", async () => {
  define(HAND, HAND, { folder: "/x" });
  const before = readFileSync(defsFile(), "utf8");
  const first = (await S.loadDefs()).list.map((a) => a.id);
  writeFileSync(defsFile(), before);
  assert.deepEqual((await S.loadDefs()).list.map((a) => a.id), first);
  assert.equal(new Set(first).size, 3);

  const saved = JSON.parse(readFileSync(defsFile(), "utf8")).automations;
  saved[0].name = "renamed";
  define({ name: "new on top", folder: "/y" }, ...saved);
  assert.deepEqual((await S.loadDefs()).list.map((a) => a.id).slice(1), first);
});

test("writing the ids keeps what the person wrote and adds nothing else", async () => {
  define({ ...HAND, note: "mine" });
  const [{ id }] = (await S.loadDefs()).list;
  assert.deepEqual(JSON.parse(readFileSync(defsFile(), "utf8")), { automations: [{ id, ...HAND, note: "mine" }] });
});

test("a queued trigger runs once after the runner restarts", async () => {
  define({ ...AUTO, mode: "headless", folder: "", overlap: "queue" });
  host.shared.set(S.KEY.running, [{ runId: "r0", automationId: "a1", phase: "pre" }]);
  host.shared.set(S.KEY.queue, { a1: { trigger: "queued one", vars: {} } });
  const engine = new Engine("c1");
  const cx = fakeCx();
  await engine.boot(cx);
  for (let i = 0; i < 3; i++) {
    await engine.tick(cx);
    await cx.settle();
  }
  assert.deepEqual((await history()).filter((r) => r.trigger === "queued one").length, 1);
  assert.deepEqual(host.shared.get(S.KEY.queue), {});
});
