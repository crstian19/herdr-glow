import assert from "node:assert/strict";
import { mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";
import * as kit from "./_kit.mjs";

const { at, hcInfo, PR, readIn, tempHome } = kit;

const tasks = (state) => state.tasks.map((task) => [task.text, task.status, task.startedAt, task.finishedAt]);
const helpers = (state) => state.helpers.map((helper) => [helper.text, Boolean(helper.finishedAt)]);
const prs = (state) => state.prs.map((pr) => pr.label);

describe("Claude Code", () => {
  const home = tempHome();
  kit.claudeFile(home, "claude-0001", kit.CLAUDE);
  const info = hcInfo("claude", { labels: { "focus-resume.agent": "claude", "focus-resume.session": "claude-0001" } });

  it("shows goal, tasks with times, sub-agents, the PR and the open question", async () => {
    const state = await readIn(home, info);
    assert.equal(state.agent, "claude");
    assert.equal(state.title, "Login redirect fix");
    assert.equal(state.request, "Fix the login redirect");
    assert.equal(state.latest.text, "Fix the login redirect");
    assert.equal(state.recap, "The guard is fixed and the PR is open.");
    assert.deepEqual(tasks(state), [["Write the failing test", "completed", at(3), at(8)], ["Fix the guard", "in_progress", at(8), undefined]]);
    assert.deepEqual(helpers(state), [["Review the guard", true], ["Look for other redirects", false]]);
    assert.deepEqual(prs(state), ["demo-app#17"]);
    assert.equal(state.status, "asking");
    assert.equal(state.question, "Merge it now?");
  });

  it("keeps its cache private", () => {
    assert.equal(statSync(join(home, ".local/state/pi-crstian/mission/agents/t7.json")).mode & 0o777, 0o600);
  });

  const extra = async (id, lines) => {
    kit.claudeFile(home, id, lines);
    return readIn(home, hcInfo("claude", { argv: ["claude", "--resume", id] }), "t8");
  };

  it("keeps the name the person gave over later AI titles", async () => {
    const state = await extra("claude-0002", [{ type: "custom-title", customTitle: "My name" }, { type: "ai-title", aiTitle: "Its name" }]);
    assert.equal(state.title, "My name");
  });

  it("takes a request that starts with a tag of the person's own", async () => {
    const say = (content) => ({ type: "user", timestamp: kit.iso(1), message: { content } });
    const state = await extra("claude-0003", [say('<div class="x"> renders twice, why?')]);
    assert.equal(state.latest.text, '<div class="x"> renders twice, why?');
    const pasted = await extra("claude-0004", [{ type: "queue-operation", operation: "remove", reason: "absorbed_mid_turn", content: '<pasted_content id="1">a stack trace</pasted_content>', timestamp: kit.iso(2) }]);
    assert.equal(pasted.latest.text, "a stack trace");
  });

  it("drops a question the person interrupted", async () => {
    const state = await extra("claude-0005", [
      kit.claudeCall(1, "q9", "AskUserQuestion", { questions: [{ question: "Sure?" }] }),
      { type: "user", timestamp: kit.iso(2), message: { content: [{ type: "text", text: "[Request interrupted by user for tool use]" }] } },
    ]);
    assert.equal(state.question, undefined);
    assert.equal(state.latest, undefined);
  });

  it("drops a question and a running sub-agent left by an earlier process", async () => {
    const lines = [kit.claudeCall(1, "q9", "AskUserQuestion", { questions: [{ question: "Old?" }] }), kit.claudeCall(1, "a9", "Agent", { description: "Old helper" })];
    kit.claudeFile(home, "claude-0006", lines);
    const state = await readIn(home, hcInfo("claude", { argv: ["claude", "--resume", "claude-0006"], state: "idle" }), "t9", at(30));
    assert.equal(state.question, undefined);
    assert.equal(state.status, "idle");
    assert.deepEqual(state.helpers, []);
  });
});

it("Codex: goal, plan, sub-agent, a PR from a command that kept running, and a question", async () => {
  const home = tempHome();
  kit.codexFile(home, kit.CODEX);
  const state = await readIn(home, hcInfo("codex"));
  assert.equal(state.goal, "Ship /healthz with a test");
  assert.equal(state.title, "Health endpoint");
  assert.equal(state.latest.text, "Add a health endpoint");
  assert.deepEqual(tasks(state), [["Write handler", "completed", at(3), at(6)], ["Add test", "in_progress", at(6), undefined]]);
  assert.deepEqual(helpers(state), [["Check the router", true]]);
  assert.deepEqual(prs(state), ["demo-app#17"]);
  assert.equal(state.question, "Which port?");
});

it("Codex: an aborted turn takes its question with it", async () => {
  const home = tempHome();
  kit.codexFile(home, [...kit.CODEX, { timestamp: kit.iso(13), type: "event_msg", payload: { type: "turn_aborted" } }]);
  assert.equal((await readIn(home, hcInfo("codex"))).question, undefined);
});

it("pi: title, tasks, PR and question from the transcript", async () => {
  const home = tempHome();
  kit.piFile(home, kit.PI);
  const state = await readIn(home, hcInfo("pi"));
  assert.equal(state.title, "Faster image build");
  assert.equal(state.latest.text, "Speed up the image build");
  assert.deepEqual(tasks(state), [["Measure", "completed", at(3), at(7)], ["Cache layers", "in_progress", at(7), undefined]]);
  assert.deepEqual(prs(state), ["demo-app#17"]);
  assert.equal(state.question, "Drop the old stage?");
});

it("pi: what it told its mission tool, from the transcript once it is over", async () => {
  const home = tempHome();
  const update = { goal: "Ship it", needs_you: [{ title: "Merge app#3", text: "Ready" }], done: [{ title: "Login", text: "Works again" }] };
  kit.piFile(home, [...kit.PI, kit.piCall(20, "m9", "mission", update), kit.piResult(20, "m9", "mission", { update })]);
  const { list } = await readIn(home, hcInfo("pi"));
  assert.deepEqual([list.title, list.items.map((item) => `${item.section}: ${item.title}. ${item.text}`)], ["Ship it", ["needs: Merge app#3. Ready", "done: Login. Works again"]]);
});

describe("pi with its extension", () => {
  const home = tempHome();
  kit.piFile(home, kit.PI);
  const own = (updatedAt) => kit.write(join(home, ".local/state/pi-crstian/mission/t7.json"), JSON.stringify({ version: 1, session: "s-pi001", status: "idle", updatedAt, goal: "From the extension", needsYou: [], tasks: [], prs: [] }));

  it("lets its state win, with the last request from the transcript", async () => {
    own(at(5));
    const state = await readIn(home, hcInfo("pi"));
    assert.equal(state.goal, "From the extension");
    assert.equal(state.latest.text, "Speed up the image build");
    assert.equal(state.agent, "pi");
  });

  it("ignores a state written before this process started", async () => {
    own(at(-500));
    assert.equal((await readIn(home, hcInfo("pi"))).goal, undefined);
  });

  it("ignores the state of another session", async () => {
    own(at(5));
    const state = await readIn(home, hcInfo("pi", { labels: { "focus-resume.agent": "pi", "focus-resume.session": join(home, ".pi/agent/sessions/other/x.jsonl") } }));
    assert.equal(state, undefined);
  });
});

it("omp: a folder named after the path inside the home, header title, tasks, sub-agents of its task tool, PR and question", async () => {
  const home = tempHome();
  kit.ompFile(home, kit.OMP);
  const state = await readIn(home, hcInfo("omp", { cwd: join(home, "work/demo-app") }));
  assert.equal(state.title, "Dark mode");
  assert.equal(state.latest.text, "Speed up the image build");
  assert.deepEqual(tasks(state), [["Pick colours", "completed", at(3), at(5)]]);
  assert.deepEqual(helpers(state), [["Contrast check", true], ["Icon sweep", false]]);
  assert.deepEqual(prs(state), ["demo-app#17"]);
  assert.equal(state.question, "Keep the light theme?");
});

it("Antigravity: the request inside its wrapper, steps and the PR of one of two commands", async () => {
  const home = tempHome();
  kit.agyFiles(home, kit.AGY);
  const state = await readIn(home, hcInfo("agy"));
  assert.equal(state.request, "Rename the config file");
  assert.equal(state.latest.text, "Rename the config file");
  assert.deepEqual(tasks(state), [["Move file", "completed", at(2), at(5)]]);
  assert.deepEqual(prs(state), ["demo-app#17"]);
});

it("Gemini CLI: summary, todos, PR and question", async () => {
  const home = tempHome();
  kit.geminiFiles(home, kit.GEMINI);
  const state = await readIn(home, hcInfo("gemini", { argv: ["node", "/usr/bin/gemini"] }));
  assert.equal(state.title, "Release notes");
  assert.equal(state.latest.text, "Write the release notes");
  assert.deepEqual(tasks(state), [["Collect commits", "completed", at(2), at(4)]]);
  assert.deepEqual(prs(state), ["demo-app#17"]);
  assert.equal(state.question, "Which version?");
});

it("Kimi: title from state.json, todos, PR, sub-agent and question", async () => {
  const home = tempHome();
  kit.kimiFiles(home, kit.KIMI);
  const state = await readIn(home, hcInfo("kimi"));
  assert.equal(state.title, "Log noise");
  assert.equal(state.latest.text, "Trim the log noise");
  assert.deepEqual(tasks(state), [["Find the source", "completed", at(2), at(4)]]);
  assert.deepEqual(helpers(state), [["Scan the other services", false]]);
  assert.deepEqual(prs(state), ["demo-app#17"]);
  assert.equal(state.question, "Drop debug logs?");
});

function opencodeDb(home) {
  mkdirSync(join(home, ".local/share/opencode"), { recursive: true });
  const db = new DatabaseSync(join(home, ".local/share/opencode/opencode.db"));
  db.exec(`CREATE TABLE session (id TEXT, parent_id TEXT, directory TEXT, title TEXT, time_updated INTEGER);
    CREATE TABLE message (id TEXT, data TEXT);
    CREATE TABLE part (id TEXT, message_id TEXT, session_id TEXT, time_created INTEGER, data TEXT);
    CREATE TABLE todo (session_id TEXT, content TEXT, status TEXT, position INTEGER);`);
  db.prepare("INSERT INTO session VALUES (?,?,?,?,?)").run("ses-000001", null, kit.CWD, "Pagination", at(20));
  db.prepare("INSERT INTO session VALUES (?,?,?,?,?)").run("ses-child1", "ses-000001", kit.CWD, "Child", at(30));
  let n = 0;
  const add = (role, minute, part) => {
    n += 1;
    db.prepare("INSERT INTO message VALUES (?,?)").run(`m${n}`, JSON.stringify({ role }));
    db.prepare("INSERT INTO part VALUES (?,?,?,?,?)").run(`p${n}`, `m${n}`, "ses-000001", at(minute), JSON.stringify(part));
  };
  const tool = (minute, name, callID, input, status, output, time) => add("assistant", minute, { type: "tool", tool: name, callID, state: { status, input, output, time } });
  add("user", 1, { type: "text", text: "Paginate the list" });
  add("user", 1, { type: "text", text: "injected file", synthetic: true });
  tool(2, "todowrite", "o1", { todos: [{ content: "Add cursor", status: "in_progress" }] }, "completed", "");
  tool(4, "todowrite", "o2", { todos: [{ content: "Add cursor", status: "completed" }] }, "completed", "");
  tool(5, "task", "o3", { description: "Check the queries" }, "completed", "ok", { start: at(5), end: at(6) });
  tool(7, "bash", "o4", { command: "gh pr create" }, "completed", PR);
  tool(8, "question", "o5", { questions: [{ question: "Page size?" }] }, "running");
  db.close();
}

it("OpenCode: title, todos, sub-agent, PR and question from its database", async () => {
  const home = tempHome();
  opencodeDb(home);
  const state = await readIn(home, hcInfo("opencode"));
  assert.equal(state.title, "Pagination");
  assert.equal(state.latest.text, "Paginate the list");
  assert.deepEqual(tasks(state), [["Add cursor", "completed", at(2), at(4)]]);
  assert.deepEqual(helpers(state), [["Check the queries", true]]);
  assert.deepEqual(prs(state), ["demo-app#17"]);
  assert.equal(state.question, "Page size?");
  assert.equal(state.updatedAt, at(20));
});

it("Crush: title, todos, sub-agent and PR from the project database, found from a folder below", async () => {
  const home = tempHome();
  const project = join(home, "project");
  mkdirSync(join(project, ".crush"), { recursive: true });
  mkdirSync(join(project, "api"));
  const db = new DatabaseSync(join(project, ".crush/crush.db"));
  db.exec(`CREATE TABLE sessions (id TEXT, parent_session_id TEXT, title TEXT, updated_at INTEGER, todos TEXT);
    CREATE TABLE messages (session_id TEXT, role TEXT, parts TEXT, created_at INTEGER);`);
  const seconds = (minute) => Math.floor(at(minute) / 1000);
  db.prepare("INSERT INTO sessions VALUES (?,?,?,?,?)").run("cr-000001", null, "Rate limit", seconds(20), null);
  const add = (role, minute, ...parts) => db.prepare("INSERT INTO messages VALUES (?,?,?,?)").run("cr-000001", role, JSON.stringify(parts), seconds(minute));
  const call = (id, name, input) => ({ type: "tool_call", data: { id, name, input: JSON.stringify(input) } });
  const result = (id, name, content) => ({ type: "tool_result", data: { tool_call_id: id, name, content } });
  add("user", 1, { type: "text", data: { text: "Add a rate limit" } });
  add("assistant", 2, call("r1", "todos", { todos: [{ content: "Middleware", status: "in_progress" }] }));
  add("assistant", 3, call("r2", "agent", { prompt: "Find the handlers" }));
  add("tool", 4, result("r2", "agent", "three"));
  add("assistant", 5, call("r3", "bash", { command: "gh pr create" }));
  add("tool", 6, result("r3", "bash", PR));
  db.close();
  const state = await readIn(home, hcInfo("crush", { cwd: join(project, "api") }));
  assert.equal(state.title, "Rate limit");
  assert.equal(state.latest.text, "Add a rate limit");
  assert.deepEqual(tasks(state).map((task) => task.slice(0, 2)), [["Middleware", "in_progress"]]);
  assert.deepEqual(helpers(state), [["Find the handlers", true]]);
  assert.deepEqual(prs(state), ["demo-app#17"]);
});

it("says nothing for a database agent without a database", async () => {
  const home = tempHome();
  assert.equal(await readIn(home, hcInfo("opencode")), undefined);
  assert.equal(await readIn(home, hcInfo("crush", { cwd: home })), undefined);
});
