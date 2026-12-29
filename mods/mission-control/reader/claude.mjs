import { addPrs, textOf } from "./mission.mjs";
import { asked, endHelpers, finished, interrupted, plain, ranCommand, record, records, retitle, setTasks, startHelper, string, summarize, userSaid } from "./track.mjs";

const CLAUDE_LINES = /"type":"(?:ai-title|custom-title|pr-link)"|"subtype":"away_summary"|"operation":"(?:enqueue|remove)"|"name":"(?:TodoWrite|TaskCreate|TaskUpdate|AskUserQuestion|ExitPlanMode|Agent|Task)"|\b(?:gh\s+pr|glab\s+mr)\s+create\b/;
// A notice names the call that started the sub-agent, or only the sub-agent's own id.
const NOTIFIED = /<(tool-use-id|task-id)>([\w-]+)<\//g;

const claudeTasks = (track, at) =>
  setTasks(track, Object.entries(track.taskIds).filter(([id]) => !id.startsWith("call:")).map(([, task]) => task), at);

const notified = (track, content, at) => {
  const ids = [...content.matchAll(NOTIFIED)].map((match) => match[2]);
  endHelpers(track, (helper) => ids.includes(helper.id) || ids.includes(helper.job ?? ""), at);
};

function claudeResult(track, part, line, at) {
  const id = string(part.tool_use_id);
  const output = plain(part.content);
  finished(track, id, output, at);
  const create = track.taskIds[`call:${id}`];
  if (create) {
    delete track.taskIds[`call:${id}`];
    const task = record(record(line.toolUseResult).task).id ?? /^Task #(\S+) created/.exec(output)?.[1];
    if (task !== undefined && part.is_error !== true) {
      track.taskIds[String(task)] = create;
      claudeTasks(track, at);
    }
  }
  const { isAsync, status, agentId } = record(line.toolUseResult);
  if (isAsync !== true && status !== "async_launched") return endHelpers(track, (helper) => helper.id === id, at);
  const helper = track.helpers.find((item) => item.id === id);
  if (helper) helper.job = string(agentId) || undefined;
}

function updateTask(track, input, at) {
  const task = track.taskIds[String(input.taskId)];
  if (!task) return;
  if (input.status === "deleted") delete track.taskIds[String(input.taskId)];
  else Object.assign(task, { content: string(input.subject) || task.content, status: string(input.status) || task.status });
  claudeTasks(track, at);
}

const CALLS = {
  Bash: (track, id, input) => ranCommand(track, id, string(input.command)),
  TodoWrite: (track, _id, input, at) => setTasks(track, input.todos, at),
  AskUserQuestion: (track, id, input, at) => asked(track, id, input, at),
  ExitPlanMode: (track, id, _input, at) => asked(track, id, { question: "Approve the plan?" }, at),
  TaskCreate: (track, id, input) => {
    track.taskIds[`call:${id}`] = { content: string(input.subject), status: "pending" };
  },
  TaskUpdate: (track, _id, input, at) => updateTask(track, input, at),
  Agent: (track, id, input, at) => startHelper(track, id, string(input.description), at),
  Task: (track, id, input, at) => startHelper(track, id, string(input.description), at),
};

function claudeUser(track, line, at) {
  const { content } = record(line.message);
  for (const part of records(content)) if (part.type === "tool_result") claudeResult(track, part, line, at);
  const text = textOf(content).trim();
  if (text.startsWith("<task-notification>")) notified(track, text, at);
  if (text.startsWith("[Request interrupted")) interrupted(track);
  if (line.isMeta === true || line.isCompactSummary === true) return;
  const { kind } = record(line.origin);
  if (kind === undefined || kind === "human") userSaid(track, text, at);
}

function queued(track, line, at) {
  const content = plain(line.content);
  if (content.startsWith("<task-notification>")) notified(track, content, at);
  else if (line.reason === "absorbed_mid_turn") userSaid(track, content, at);
}

export const claude = {
  wants(raw, track) {
    if (CLAUDE_LINES.test(raw)) return true;
    if (!raw.includes('"type":"user"')) return false;
    if (!raw.includes('"type":"tool_result"')) return true;
    const running = track.helpers.filter((item) => !item.finishedAt).map((item) => item.id);
    const created = Object.keys(track.taskIds).filter((id) => id.startsWith("call:")).map((id) => id.slice(5));
    return [...Object.keys(track.commands), ...Object.keys(track.questions), ...running, ...created].some((id) => raw.includes(id));
  },
  fold(track, line, at) {
    if (line.isSidechain === true) return;
    // The AI title is written again and again: it must not undo the name the person gave.
    if (line.type === "ai-title" && !track.named) retitle(track, line.aiTitle);
    else if (line.type === "custom-title") {
      retitle(track, line.customTitle);
      track.named = Boolean(string(line.customTitle).trim());
    } else if (line.type === "pr-link") track.mission = addPrs(track.mission, [string(line.prUrl)], at);
    else if (line.type === "system" && line.subtype === "away_summary") summarize(track, string(line.content).replace(/\s*\(turn off recaps[^)]*\)\s*$/, ""));
    else if (line.type === "queue-operation") queued(track, line, at);
    else if (line.type === "user") claudeUser(track, line, at);
    else if (line.type === "assistant") {
      for (const part of records(record(line.message).content)) {
        if (part.type === "tool_use" && Object.hasOwn(CALLS, part.name)) CALLS[part.name](track, string(part.id), record(part.input), at);
      }
    }
  },
};
