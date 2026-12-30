import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after } from "node:test";
import { read } from "../../mods/mission-control/reader/read.mjs";

export const CWD = "/work/demo-app";
export const START = Date.now() - 60 * 60_000;
export const at = (minute) => START + minute * 60_000;
export const iso = (minute) => new Date(at(minute)).toISOString();
export const PR = "https://github.com/acme/demo-app/pull/17";

export function tempHome() {
  const home = mkdtempSync(join(tmpdir(), "mission-"));
  after(() => rmSync(home, { recursive: true, force: true }));
  return home;
}

export function write(file, content) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  return file;
}

export const jsonl = (lines) => lines.map((line) => `${JSON.stringify(line)}\n`).join("");

export const hcInfo = (agent, { argv = [agent], labels = {}, state = "working", cwd = CWD, pid = 4242, msg } = {}) => ({
  foreground: { name: agent, argv, cwd, pid },
  labels,
  status: { state, msg },
  cwd,
});

export const readIn = (home, info, terminal = "t7", since = START - 1000) => read(terminal, info, home, { startOf: (pid) => (pid ? since : 0), others: () => false });

const claudeText = (minute, content, extra) => ({ type: "user", timestamp: iso(minute), message: { role: "user", content }, ...extra });
export const claudeCall = (minute, id, name, input) => ({ type: "assistant", timestamp: iso(minute), message: { role: "assistant", content: [{ type: "tool_use", id, name, input }] } });
export const claudeResult = (minute, id, content, toolUseResult) => ({ ...claudeText(minute, [{ type: "tool_result", tool_use_id: id, content }]), toolUseResult });

export const CLAUDE = [
  claudeText(1, "Fix the login redirect"),
  claudeText(1, '<hc from="t9">the other agent finished</hc>', { origin: { kind: "human" } }),
  claudeText(1, "<command-name>/model</command-name>"),
  claudeText(1, "continue the summary", { isMeta: true }),
  { type: "ai-title", aiTitle: "Login redirect fix" },
  claudeCall(2, "c1", "TaskCreate", { subject: "Write the failing test" }),
  claudeResult(2, "c1", "Task #1 created successfully", { task: { id: "1" } }),
  claudeCall(2, "c2", "TaskCreate", { subject: "Fix the guard" }),
  claudeResult(2, "c2", "Task #2 created successfully", { task: { id: "2" } }),
  claudeCall(3, "u1", "TaskUpdate", { taskId: "1", status: "in_progress" }),
  claudeCall(8, "u2", "TaskUpdate", { taskId: "1", status: "completed" }),
  claudeCall(8, "u3", "TaskUpdate", { taskId: "2", status: "in_progress" }),
  claudeCall(9, "a1", "Agent", { description: "Review the guard" }),
  claudeResult(9, "a1", "launched", { isAsync: true, status: "async_launched", agentId: "ag1" }),
  claudeCall(9, "a2", "Agent", { description: "Look for other redirects" }),
  claudeResult(9, "a2", "launched", { isAsync: true, status: "async_launched", agentId: "ag2" }),
  { type: "queue-operation", operation: "enqueue", timestamp: iso(10), content: "<task-notification>\n<task-id>ag1</task-id>\n<status>completed</status>\n</task-notification>" },
  claudeCall(11, "b1", "Bash", { command: "git push && gh pr create --fill" }),
  claudeResult(11, "b1", `Creating pull request\n${PR}\n`),
  { type: "system", subtype: "away_summary", timestamp: iso(12), content: "The guard is fixed and the PR is open. (turn off recaps in /config)" },
  claudeCall(13, "q1", "AskUserQuestion", { questions: [{ question: "Merge it now?" }] }),
];
export const claudeFile = (home, id, lines) => write(join(home, ".claude/projects/-work-demo-app", `${id}.jsonl`), jsonl(lines));

const codexLine = (minute, type, payload) => ({ timestamp: iso(minute), type, payload });
const codexEvent = (minute, type, fields) => codexLine(minute, "event_msg", { type, ...fields });
const codexCall = (minute, id, name, input) => codexLine(minute, "response_item", { type: "function_call", call_id: id, name, arguments: JSON.stringify(input) });
const codexOutput = (minute, id, output) => codexLine(minute, "response_item", { type: "function_call_output", call_id: id, output });

export const CODEX = [
  codexLine(0, "session_meta", { id: "0199-aaaa", cwd: CWD, source: "cli", thread_source: "user" }),
  codexEvent(1, "user_message", { message: "<environment_context>\n</environment_context>" }),
  codexEvent(1, "user_message", { message: "Add a health endpoint" }),
  codexEvent(1, "thread_name_updated", { thread_name: "Health endpoint" }),
  codexEvent(2, "thread_goal_updated", { goal: { objective: "Ship /healthz with a test" } }),
  codexCall(3, "p1", "update_plan", { plan: [{ step: "Write handler", status: "in_progress" }, { step: "Add test", status: "pending" }] }),
  codexCall(6, "p2", "update_plan", { plan: [{ step: "Write handler", status: "completed" }, { step: "Add test", status: "in_progress" }] }),
  codexCall(7, "s1", "spawn_agent", { message: "Check the router" }),
  codexOutput(7, "s1", '{"agent_id":"sub-1","nickname":"Ada"}'),
  codexCall(8, "w1", "wait_agent", { targets: ["sub-1"] }),
  codexOutput(9, "w1", '{"status":{"sub-1":{"completed":"ok"}},"timed_out":false}'),
  codexCall(10, "x1", "exec_command", { cmd: "gh pr create --fill" }),
  codexOutput(10, "x1", "Process running with session ID 55"),
  codexCall(11, "x2", "write_stdin", { session_id: 55, chars: "" }),
  codexOutput(11, "x2", `${PR}\nProcess exited with code 0`),
  codexCall(12, "r1", "request_user_input", { questions: [{ question: "Which port?" }] }),
];
export const codexFile = (home, lines, name = "rollout-2026-01-01T10-00-00-0199-aaaa") => write(join(home, ".codex/sessions/2026/01/01", `${name}.jsonl`), jsonl(lines));

const piMessage = (minute, message) => ({ type: "message", timestamp: iso(minute), message });
const piText = (text) => [{ type: "text", text }];
const piCall = (minute, id, name, input, extra) => piMessage(minute, { role: "assistant", content: [{ type: "toolCall", id, name, arguments: input }], ...extra });
const piResult = (minute, toolCallId, toolName, details, text = "") => piMessage(minute, { role: "toolResult", toolCallId, toolName, details, content: piText(text) });
const phases = (...tasks) => [{ name: "Tasks", tasks: tasks.map(([content, status]) => ({ content, status })) }];
export { piCall, piResult };

export const PI = [
  { type: "session", id: "s-pi", cwd: CWD, timestamp: iso(0) },
  piMessage(1, { role: "user", content: piText("Speed up the image build") }),
  piMessage(1, { role: "user", content: piText('<hc from="t3">done</hc>') }),
  piMessage(1, { role: "user", content: piText("[timebox] half of your time is gone") }),
  { type: "session_info", name: "Faster image build", timestamp: iso(2) },
  piResult(3, "d1", "todo", { op: "init", phases: phases(["Measure", "in_progress"], ["Cache layers", "pending"]) }),
  piResult(7, "d2", "todo", { op: "done", phases: phases(["Measure", "completed"], ["Cache layers", "in_progress"]) }),
  piCall(8, "b1", "bash", { command: "gh pr create --fill" }),
  piResult(8, "b1", "bash", undefined, PR),
  piCall(9, "a1", "ask_user_question", { questions: [{ question: "Drop the old stage?" }] }),
];
export const piFile = (home, lines) => write(join(home, ".pi/agent/sessions/--work-demo-app--", "2026-01-01T10-00-00_s-pi001.jsonl"), jsonl(lines));

export const OMP = [
  { type: "title", v: 1, title: "Dark mode" },
  ...PI.slice(1, 4),
  piResult(3, "d1", "todo", { op: "init", phases: phases(["Pick colours", "in_progress"]) }),
  piResult(5, "d2", "todo", { op: "done", phases: phases(["Pick colours", "completed"]) }),
  piCall(6, "k1", "task", { tasks: [{ name: "Contrast check", task: "…" }, { name: "Icon sweep", task: "…" }] }),
  piResult(6, "k1", "task", { async: { state: "running", jobId: "Contrast" }, progress: [{ id: "Contrast" }, { id: "Icons" }] }),
  { type: "custom_message", customType: "async-result", timestamp: iso(9), details: { jobs: [{ jobId: "Contrast", status: "completed" }] } },
  piCall(10, "b1", "bash", { command: "gh pr create" }),
  piResult(10, "b1", "bash", undefined, PR),
  piCall(11, "a1", "ask", { questions: [{ question: "Keep the light theme?" }] }),
];
export const ompFile = (home, lines) => write(join(home, ".omp/agent/sessions/-work-demo-app", "2026-01-01T10-00-00_s-omp001.jsonl"), jsonl(lines));

const agyLine = (minute, type, fields) => ({ type, created_at: iso(minute), ...fields });
export const AGY = [
  agyLine(1, "USER_INPUT", { source: "USER_EXPLICIT", content: "<USER_REQUEST>\nRename the config file\n</USER_REQUEST>\n<ADDITIONAL_METADATA>x</ADDITIONAL_METADATA>" }),
  agyLine(1, "USER_INPUT", { source: "SYSTEM", content: "Keep going" }),
  agyLine(2, "PLANNER_RESPONSE", { tool_calls: [{ name: "update_steps", args: { steps: [{ title: "Move file", status: "in_progress" }] } }] }),
  agyLine(5, "PLANNER_RESPONSE", {
    tool_calls: [
      { name: "update_steps", args: { steps: [{ title: "Move file", status: "done" }] } },
      { name: "run_command", args: { CommandLine: "gh pr create --fill" } },
      { name: "run_command", args: { CommandLine: "ls" } },
    ],
  }),
  agyLine(6, "GENERIC", { content: `The command is running` }),
  agyLine(6, "GENERIC", { content: PR }),
];
export function agyFiles(home, lines, id = "conv-000001") {
  const base = join(home, ".gemini/antigravity-cli");
  write(join(base, "history.jsonl"), jsonl([{ display: "Rename", workspace: CWD, conversationId: id }]));
  return write(join(base, "brain", id, ".system_generated/logs/transcript_full.jsonl"), jsonl(lines));
}

const geminiCall = (minute, id, name, input, status, result) => ({ type: "gemini", timestamp: iso(minute), toolCalls: [{ id, name, args: input, status, result }] });
export const GEMINI = [
  { sessionId: "gem-12345678", startTime: iso(0) },
  { type: "user", timestamp: iso(1), content: [{ text: "Write the release notes" }] },
  { type: "user", timestamp: iso(1), content: [{ text: "<system-reminder>be brief</system-reminder>" }] },
  { $set: { summary: "Release notes" } },
  geminiCall(2, "g1", "write_todos", { todos: [{ description: "Collect commits", status: "in_progress" }] }, "success"),
  geminiCall(4, "g2", "write_todos", { todos: [{ description: "Collect commits", status: "completed" }] }, "success"),
  geminiCall(5, "g3", "run_shell_command", { command: "gh pr create" }, "success", [{ functionResponse: { response: { output: PR } } }]),
  geminiCall(6, "g4", "ask_user", { questions: [{ question: "Which version?" }] }, "executing"),
];
export function geminiFiles(home, lines) {
  write(join(home, ".gemini/projects.json"), JSON.stringify({ projects: { [CWD]: "demo-app" } }));
  return write(join(home, ".gemini/tmp/demo-app/chats", "session-2026-01-01T10-00-gem-1234.jsonl"), jsonl(lines));
}

const kimiLine = (minute, type, payload) => ({ timestamp: at(minute) / 1000, message: { type, payload } });
const kimiTool = (minute, id, name, input) => kimiLine(minute, "ToolCall", { id, function: { name, arguments: JSON.stringify(input) } });
export const KIMI = [
  { type: "metadata", protocol_version: "1" },
  kimiLine(1, "TurnBegin", { user_input: "Trim the log noise" }),
  kimiTool(2, "k1", "SetTodoList", { todos: [{ title: "Find the source", status: "in_progress" }] }),
  kimiTool(4, "k2", "SetTodoList", { todos: [{ title: "Find the source", status: "done" }] }),
  kimiTool(5, "k3", "Shell", { command: "gh pr create" }),
  kimiLine(5, "ToolResult", { tool_call_id: "k3", return_value: { output: PR } }),
  kimiTool(6, "k4", "Task", { description: "Scan the other services" }),
  kimiLine(7, "QuestionRequest", { tool_call_id: "k5", questions: [{ question: "Drop debug logs?" }] }),
];
export function kimiFiles(home, lines, id = "kimi-000001") {
  const dir = join(home, ".kimi/sessions", createHash("md5").update(CWD).digest("hex"), id);
  write(join(dir, "state.json"), JSON.stringify({ custom_title: "Log noise" }));
  return write(join(dir, "wire.jsonl"), jsonl(lines));
}
