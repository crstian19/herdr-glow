// Pure rules for what the panel shows about one session, folded from events with their
// timestamps. Shared with the pi-crstian `mission` extension, which writes the same shape.

/** A contract with that extension, like the folder in store.mjs. */
export const STATE_VERSION = 1;
const GOAL_MAX = 200;
const NEED_MAX = 240;
const NEEDS_MAX = 5;
const TITLE_MAX = 80;
const FINISHED_MAX = 30;

/**
 * @typedef {"pending" | "in_progress" | "completed" | "abandoned"} TaskStatus
 * @typedef {{ phase: string, text: string, status: TaskStatus, startedAt?: number, finishedAt?: number }} Task
 * @typedef {{ request?: string, goal?: string, needsYou: { title?: string, text: string, url?: string, since: number }[], done: { title: string, text: string, url?: string, at: number }[], tasks: Task[], prs: { url: string, label: string, openedAt: number }[] }} Mission
 */

/** @returns {Mission} */
export const emptyMission = () => ({ needsYou: [], done: [], tasks: [], prs: [] });

/** One line without control characters, cut at `max` characters. */
export function oneLine(text, max) {
  const line = String(text).replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ").trim();
  const chars = [...line];
  return chars.length <= max ? line : `${chars.slice(0, max - 1).join("").trimEnd()}…`;
}

export function applyPrompt(mission, prompt) {
  if (mission.request) return mission;
  const request = oneLine(prompt, GOAL_MAX);
  return request ? { ...mission, request } : mission;
}

/**
 * A web link in the form the panel opens, or undefined. Leaves out a user and password, and
 * encodes the characters a shell or a terminal could read as something else.
 */
export function cleanLink(link) {
  if (typeof link !== "string" || !URL.canParse(link)) return undefined;
  const { protocol, host, pathname, search, hash } = new URL(link);
  if (protocol !== "https:" || !/^[\w.-]+(:\d+)?$/.test(host)) return undefined;
  const encoded = `${pathname}${search}${hash}`.replace(/[^\w./~%#?&=+-]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
  return `https://${host}${encoded}`;
}

const nameOf = ({ title, text }) => (title ?? text).toLowerCase();

/** A line of the `mission` tool. Sessions from before the lines had a name hold plain strings. */
function tidy(line) {
  if (typeof line === "string") return { text: oneLine(line, NEED_MAX) };
  const url = cleanLink(line?.url);
  return { title: oneLine(line?.title ?? "", TITLE_MAX), text: oneLine(line?.text ?? "", NEED_MAX), ...(url ? { url } : {}) };
}

export function applyUpdate(mission, update, at) {
  const next = { ...mission };
  if (typeof update.goal === "string") next.goal = oneLine(update.goal, GOAL_MAX) || mission.goal;
  if (Array.isArray(update.needs_you)) {
    const lines = new Map(update.needs_you.map(tidy).map((need) => [nameOf(need), need]));
    lines.delete("");
    next.needsYou = [...lines].slice(0, NEEDS_MAX).map(([name, need]) => ({ ...need, since: mission.needsYou.find((old) => nameOf(old) === name)?.since ?? at }));
  }
  if (Array.isArray(update.done)) {
    const lines = new Map(mission.done.map((line) => [nameOf(line), line]));
    for (const line of update.done.map(tidy)) if (line.title) lines.set(nameOf(line), { ...line, at: lines.get(nameOf(line))?.at ?? at });
    next.done = [...lines.values()].sort((one, other) => other.at - one.at).slice(0, FINISHED_MAX);
  }
  return next;
}

const isClosed = (status) => status === "completed" || status === "abandoned";

/**
 * Copies the todo list, stamping when each task started and finished. A closed task
 * that is open again (a new list can repeat a name) starts from zero.
 */
export function applyTodo(mission, phases, at) {
  const known = new Map(mission.tasks.map((task) => [task.text, task]));
  const tasks = phases.flatMap((phase) =>
    (phase.tasks ?? []).map(({ content, status }) => {
      const last = known.get(content);
      const before = last && isClosed(last.status) && !isClosed(status) ? undefined : last;
      /** @type {Task} */
      const task = { phase: phase.name, text: content, status };
      const startedAt = before?.startedAt ?? (status === "in_progress" ? at : undefined);
      if (startedAt !== undefined) task.startedAt = startedAt;
      if (isClosed(status)) task.finishedAt = before?.finishedAt ?? at;
      return task;
    }),
  );
  return { ...mission, tasks };
}

const OPENS_PR = /\b(?:gh\s+pr\s+create|glab\s+mr\s+create)\b/g;
const USES_FORGE = /\b(?:gh|glab)\s+\w/;
const PR_URL = /https:\/\/[\w.-]+(?::\d+)?\/([\w./-]+?)\/(?:pull|-\/merge_requests)\/(\d+)\b/g;

/**
 * Records the pull or merge requests a shell command opened: one URL per `create`.
 * The same command may print other links, so the ones a later gh or glab call can
 * have printed are left out by counting from the start of the output.
 */
export function applyShell(mission, command, output, at) {
  const creates = [...command.matchAll(OPENS_PR)];
  const last = creates.at(-1);
  if (!last) return mission;
  const found = [...new Set([...output.matchAll(PR_URL)].map((match) => match[0]))];
  const moreAfter = USES_FORGE.test(command.slice(last.index + last[0].length));
  return addPrs(mission, moreAfter ? found.slice(0, creates.length) : found.slice(-creates.length), at);
}

/** Adds the links that are pull or merge requests and are not listed yet. */
export function addPrs(mission, urls, at) {
  const prs = [...new Set(urls)].flatMap((url) => {
    const [match] = String(url).matchAll(PR_URL);
    if (!match || mission.prs.some((pr) => pr.url === match[0])) return [];
    const [link, path = "", number] = match;
    return [{ url: link, label: `${path.split("/").at(-1)}${link.includes("/-/merge_requests/") ? "!" : "#"}${number}`, openedAt: at }];
  });
  return prs.length ? { ...mission, prs: [...mission.prs, ...prs] } : mission;
}

export const opensPr = (command) => command.search(OPENS_PR) >= 0;

/** A finished call of pi's `todo` or `mission` tool; anything else leaves the mission as it was. */
export function applyTool(mission, tool, at) {
  if (tool.isError) return mission;
  const details = tool.details ?? {};
  if (tool.toolName === "todo" && details.op !== "view" && Array.isArray(details.phases)) return applyTodo(mission, details.phases, at);
  if (tool.toolName === "mission" && details.update) return applyUpdate(mission, details.update, at);
  return mission;
}

export function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((part) => part?.type === "text" && typeof part.text === "string")
    .map((part) => part.text)
    .join("\n");
}
