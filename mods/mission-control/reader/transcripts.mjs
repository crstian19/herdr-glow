// One reader per agent that keeps its session as JSON lines. Each takes one line and folds
// what the panel shows into the track. They only read what the agent already saved.
import { claude } from "./claude.mjs";
import { codex } from "./codex.mjs";
import { applyTool, textOf } from "./mission.mjs";
import { args, asked, endHelpers, finished, interrupted, isRecord, isWaiting, plain, ranCommand, record, records, retitle, setTasks, startHelper, string, userSaid } from "./track.mjs";

const when = (value) => {
  if (typeof value === "number") return value < 1e12 ? value * 1000 : value;
  return Date.parse(string(value)) || 0;
};

// --- pi and omp ----------------------------------------------------------------------

/** omp's `task` tool starts one sub-agent, or a list of them. */
function ompTask(track, call, input, at) {
  const tasks = records(input.tasks).length ? records(input.tasks) : [input];
  tasks.forEach((task, i) => {
    const text = string(task.name) || string(task.task);
    if (text) startHelper(track, `${call}#${i}`, text, at, call);
  });
}

function ompTaskResult(track, call, details, at) {
  const running = record(details.async).state === "running";
  if (!running) return endHelpers(track, (helper) => helper.call === call, at);
  const progress = records(details.progress);
  track.helpers.filter((helper) => helper.call === call).forEach((helper, i) => {
    helper.job = string(progress[i]?.id) || string(details.async.jobId);
  });
}

function piCalls(track, message, at) {
  for (const part of records(message.content)) {
    if (part.type !== "toolCall") continue;
    const input = record(part.arguments);
    if (part.name === "bash") ranCommand(track, string(part.id), string(input.command));
    else if (string(part.name).startsWith("ask")) asked(track, string(part.id), input, at);
    else if (part.name === "task") ompTask(track, string(part.id), input, at);
  }
  if (message.stopReason === "aborted") interrupted(track);
}

function piResult(track, message, at) {
  const id = string(message.toolCallId);
  if (isWaiting(track, id)) finished(track, id, textOf(message.content), at);
  const toolName = string(message.toolName);
  if (toolName === "todo" || toolName === "mission") {
    track.mission = applyTool(track.mission, { toolName, details: message.details, isError: message.isError === true }, at);
  } else if (toolName === "task") ompTaskResult(track, id, record(message.details), at);
}

const pi = {
  fold(track, line, at) {
    if (line.type === "session_info") retitle(track, line.name);
    else if (line.type === "title" || line.type === "title_change") retitle(track, line.title);
    else if (line.type === "custom_message" && line.customType === "async-result") {
      const done = records(record(line.details).jobs).map((job) => string(job.jobId));
      endHelpers(track, (helper) => done.includes(helper.job ?? ""), at);
    }
    if (line.type !== "message") return;
    const message = record(line.message);
    if (message.role === "user") userSaid(track, textOf(message.content), at);
    else if (message.role === "assistant") piCalls(track, message, at);
    else if (message.role === "toolResult") piResult(track, message, at);
  },
};

// --- Antigravity ---------------------------------------------------------------------

const USER_REQUEST = /<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/;

const antigravity = {
  fold(track, line, at) {
    if (line.type === "USER_INPUT") {
      if (line.source && line.source !== "USER_EXPLICIT") return;
      return userSaid(track, (USER_REQUEST.exec(string(line.content))?.[1] ?? string(line.content)).trim(), at);
    }
    if (line.type !== "PLANNER_RESPONSE") return finished(track, "command", string(line.content), at, true);
    track.commands = {};
    const commands = [];
    for (const call of records(line.tool_calls)) {
      const input = args(call.args);
      if (call.name === "update_steps") setTasks(track, input.steps, at);
      else if (call.name === "run_command") commands.push(string(input.CommandLine));
    }
    // Results carry no call id: the ones until the next answer belong to these commands.
    ranCommand(track, "command", commands.join("\n"));
  },
};

// --- Gemini CLI ----------------------------------------------------------------------

const GEMINI_DONE = new Set(["success", "error", "cancelled"]);

function geminiCall(track, call, at) {
  const id = string(call.id);
  const input = record(call.args);
  const done = GEMINI_DONE.has(call.status);
  if (call.name === "write_todos" && call.status === "success") setTasks(track, input.todos, at);
  else if (call.name === "run_shell_command") ranCommand(track, id, string(input.command));
  else if (call.name === "ask_user" && !done) asked(track, id, input, at);
  if (done) finished(track, id, plain(call.result), at);
}

const gemini = {
  fold(track, line, at) {
    retitle(track, line.summary ?? record(line.$set).summary);
    if (line.type === "user") userSaid(track, plain(line.content).trim(), at);
    for (const call of records(line.toolCalls)) geminiCall(track, call, at);
  },
};

// --- Kimi ----------------------------------------------------------------------------

function kimiCall(track, data, at) {
  const { name, arguments: raw } = record(data.function);
  const input = args(raw);
  if (name === "SetTodoList") setTasks(track, input.todos, at);
  else if (name === "Shell") ranCommand(track, string(data.id), string(input.command));
  else if (name === "Task") startHelper(track, string(data.id), string(input.description), at);
}

const kimi = {
  fold(track, line, at) {
    const { type, payload } = record(line.message);
    const data = record(payload);
    if (type === "TurnBegin") userSaid(track, plain(data.user_input), at);
    else if (type === "TurnEnd" || type === "StepInterrupted") interrupted(track);
    else if (type === "ToolCall") kimiCall(track, data, at);
    else if (type === "QuestionRequest") asked(track, string(data.tool_call_id), data, at);
    else if (type === "ToolResult") {
      const id = string(data.tool_call_id);
      finished(track, id, plain(data.return_value), at);
      endHelpers(track, (helper) => helper.id === id, at);
    }
  },
};

export const TRANSCRIPTS = { claude, codex, pi, omp: pi, agy: antigravity, gemini, kimi };

/** Folds one raw line. One that is not JSON (an agent killed mid-write) or has a shape nobody expected is skipped. */
export function foldLine(reader, track, raw) {
  if (!raw || (reader.wants && !reader.wants(raw, track))) return;
  try {
    const line = JSON.parse(raw);
    if (isRecord(line)) reader.fold(track, line, when(line.timestamp ?? line.created_at));
  } catch {
    // Throwing here would stop the reader at this line for good.
  }
}
