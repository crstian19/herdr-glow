// What a reader knows about one session of any agent. It is plain JSON on purpose: it is
// kept between runs, so a long transcript is read once and then only its new lines.
import { applyPrompt, applyShell, applyTodo, emptyMission, oneLine, opensPr } from "./mission.mjs";

const LATEST_MAX = 240;
const RECAP_MAX = 600;
const HELPERS_KEPT = 50;

/**
 * @typedef {{ id: string, text: string, startedAt: number, finishedAt?: number, job?: string, call?: string }} Helper
 * @typedef {{ mission: import("./mission.mjs").Mission, title?: string, named?: boolean, recap?: string,
 *   latest?: { text: string, at: number }, commands: Record<string, string>,
 *   questions: Record<string, { text: string, at: number }>,
 *   taskIds: Record<string, { content: string, status: string }>, helpers: Helper[], updatedAt?: number }} Track
 * `commands` and `questions` wait by tool call for their result. `taskIds` holds the agent's own
 * task ids where it changes tasks one by one. `named`: the person named the session.
 */

/** @returns {Track} */
export const emptyTrack = () => ({ mission: emptyMission(), commands: {}, questions: {}, taskIds: {}, helpers: [] });

export const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
/** @returns {Record<string, any>} */
export const record = (value) => (isRecord(value) ? value : {});
/** @returns {Record<string, any>[]} */
export const records = (value) => (Array.isArray(value) ? value.filter(isRecord) : []);
export const string = (value) => (typeof value === "string" ? value : "");

/** Tool arguments come as an object or as JSON text, depending on the agent. */
export function args(value) {
  if (typeof value !== "string") return record(value);
  try {
    return record(JSON.parse(value));
  } catch {
    return {};
  }
}

/** The text of a message or a tool result, in any of the shapes the agents use. */
export function plain(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(plain).filter(Boolean).join("\n");
  const { text, output, content, response, functionResponse } = record(value);
  return [text, output, content, response, functionResponse].map((part) => (part ? plain(part) : "")).find(Boolean) ?? "";
}

// Notices reach the agent as messages of the user, inside a tag. Only the known tags: a person
// can start a request with "<div>" or paste HTML.
const NOTICE_TAGS =
  /^\s*<\/?(?:hc|task-notification|system-[\w-]+|command-[\w-]+|local-command-[\w-]+|bash-[\w-]+|agent-message|cross-session-message|teammate-message|subagent_notification|environment_context|user_instructions|turn_aborted|ADDITIONAL_METADATA|USER_SETTINGS_CHANGE)(?=[\s/>])/;
const NOTES = /^\s*\[(?:Request interrupted|timebox\]|budget notice\])/;

/** Claude wraps what was pasted in a tag, and that is still the person's request. */
const unwrap = (text) => text.replace(/^\s*<pasted_content\b[^>]*>/, "").replace(/<\/pasted_content[^>]*>\s*$/, "");

export function userSaid(track, raw, at) {
  const text = unwrap(raw);
  const line = oneLine(text, LATEST_MAX);
  if (!line || NOTICE_TAGS.test(text) || NOTES.test(text)) return;
  track.mission = applyPrompt(track.mission, text);
  track.latest = { text: line, at };
  delete track.recap; // It was about the work before this request.
  track.questions = {};
}

/** A turn the person stopped leaves its question open for good otherwise. */
export function interrupted(track) {
  track.questions = {};
}

export function retitle(track, title) {
  if (typeof title === "string" && title.trim()) track.title = oneLine(title, 200);
}

export function summarize(track, text) {
  track.recap = oneLine(text, RECAP_MAX) || undefined;
}

const TASK_STATUS = {
  pending: "pending",
  not_started: "pending",
  blocked: "pending",
  in_progress: "in_progress",
  completed: "completed",
  done: "completed",
  cancelled: "abandoned",
  canceled: "abandoned",
  abandoned: "abandoned",
};

/** Takes a whole task list, whatever the agent calls its fields. */
export function setTasks(track, list, at) {
  let items = list;
  if (typeof list === "string") {
    try {
      items = JSON.parse(list);
    } catch {
      return; // A model can write a broken list; the agent refused it too.
    }
  }
  if (!Array.isArray(items)) return;
  const tasks = records(items).flatMap((item) => {
    const content = oneLine([item.content, item.step, item.title, item.description, item.subject].map(string).find(Boolean) ?? "", 240);
    return content ? [{ content, status: TASK_STATUS[string(item.status)] ?? "pending" }] : [];
  });
  track.mission = applyTodo(track.mission, [{ name: "", tasks }], at);
}

export function ranCommand(track, id, command) {
  if (opensPr(command)) track.commands[id] = command;
}

export function asked(track, id, input, at) {
  const questions = records(input.questions).map((item) => string(item.question) || string(item.header));
  const text = oneLine(questions.filter(Boolean).join(" · ") || string(input.question) || string(input.i), LATEST_MAX);
  if (text) track.questions[id] = { text, at };
}

/** A tool call ended. `keep`: its command still runs and can print more. */
export function finished(track, id, output, at, keep = false) {
  const command = track.commands[id];
  if (command) {
    track.mission = applyShell(track.mission, command, output, at);
    if (!keep) delete track.commands[id];
  }
  delete track.questions[id];
}

export const isWaiting = (track, id) => id in track.commands || id in track.questions;

export function startHelper(track, id, text, at, call) {
  track.helpers.push({ id, text: oneLine(text, LATEST_MAX) || "Sub-agent", startedAt: at, ...(call ? { call } : {}) });
  if (track.helpers.length > HELPERS_KEPT) track.helpers.splice(0, track.helpers.length - HELPERS_KEPT);
}

/** Ends the running helpers the test picks. */
export function endHelpers(track, pick, at) {
  for (const helper of track.helpers) if (!helper.finishedAt && pick(helper)) helper.finishedAt = at;
}
