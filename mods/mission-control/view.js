// What the panel shows, without any drawing: pure functions, tested with node:test.

export const STATE_VERSION = 1;
const DONE_MAX = 10;
const PRS_MAX = 8;
const LATEST_BRIEF = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
const STATUSES = new Set(["working", "asking", "idle", "ended"]);

/** Where the state of a terminal lives: "t7" here, "box/t7" on the machine called box. */
export function locate(/** @type {string | null | undefined} */ address) {
  const parts = (address ?? "").split("/");
  const id = parts.pop() ?? "";
  if (!/^t[0-9a-z]+$/.test(id)) return null;
  return { machine: parts.join("/") || null, id, path: `.local/state/pi-crstian/mission/${id}.json` };
}

const hasAgentBlock = (node) => Boolean(node?.content?.agent) || (Array.isArray(node?.children) && node.children.some(hasAgentBlock));

/** The terminal on screen: what replaced the pane's own, the layout's agent block, or the focused one. */
export function onScreen(focus, layout) {
  if (focus?.shown) return focus.shown;
  return (hasAgentBlock(layout) ? focus?.agent : null) ?? focus?.terminal ?? focus?.agent ?? null;
}

/** The id of the first block of the layout that shows this mod in a form the test accepts. */
export function findBlock(node, mod, accepts) {
  if (!node) return null;
  if (node.content?.mod === mod && accepts(node.content.props?.part ?? "")) return node.id ?? null;
  for (const child of node.children ?? []) {
    const found = findBlock(child, mod, accepts);
    if (found) return found;
  }
  return null;
}

const list = (value) => (Array.isArray(value) ? value.filter((item) => item && typeof item === "object") : []);
const text = (value) => (typeof value === "string" ? value : "");
const time = (value) => (Number.isFinite(value) ? value : null);
const newestFirst = (a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0);

const brief = (value, max) => {
  const chars = [...value];
  return chars.length <= max ? value : `${chars.slice(0, max - 1).join("").trimEnd()}…`;
};

/** Only web links open: the state holds text an agent wrote. */
export const isWebLink = (url) => typeof url === "string" && /^https:\/\/[\w.-]+(:\d+)?\/[\w./~%#?&=+-]*$/.test(url);

const readTask = (task) => ({ text: text(task.text), status: text(task.status), startedAt: time(task.startedAt), finishedAt: time(task.finishedAt) });
const readItem = (item) => ({
  text: text(item.title),
  detail: text(item.text),
  at: time(item.at),
  startedAt: time(item.startedAt),
  finishedAt: item.section === "done" ? time(item.at) : null,
  ...(isWebLink(item.url) ? { url: item.url } : {}),
});
const readHelper = (helper) => ({ text: text(helper.text), startedAt: time(helper.startedAt), finishedAt: time(helper.finishedAt), helper: true });

/** What the agent wrote about its session, by section, or null when it keeps no list. */
function listOf(state) {
  const written = state.list;
  if (!written || typeof written !== "object" || !text(written.title)) return null;
  const items = list(written.items).filter((item) => text(item.title));
  const section = (name) => items.filter((item) => item.section === name).map(readItem);
  return { title: written.title, updatedAt: time(written.updatedAt), needs: section("needs"), doing: section("doing"), next: section("next"), done: section("done").sort(newestFirst) };
}

function needsOf(state, status, written) {
  const needs = written?.needs.map((need) => ({ ...need, since: need.at })) ?? list(state.needsYou).map((need) => ({ text: text(need.text), since: time(need.since) }));
  if (status !== "asking") return needs;
  const question = { text: text(state.question) || "Waiting for your answer in the terminal", since: time(state.questionAt) ?? time(state.updatedAt) };
  return [question, ...needs];
}

/** The pull requests it opened, without the ones its list already explains, and the name of the newest. */
function prsOf(state, explained) {
  const opened = list(state.prs)
    .filter((pr) => isWebLink(pr.url))
    .map((pr) => ({ url: pr.url, label: text(pr.label) || pr.url, openedAt: time(pr.openedAt) }))
    .reverse();
  const prs = opened.filter((pr) => !explained.has(pr.url));
  return { newestPr: opened[0]?.label ?? null, prs: prs.slice(0, PRS_MAX), prsHidden: Math.max(0, prs.length - PRS_MAX) };
}

function parseState(raw) {
  if (!raw) return null;
  try {
    const state = JSON.parse(raw);
    return state?.version === STATE_VERSION ? state : null;
  } catch {
    return null;
  }
}

/**
 * Tasks and sub-agents by state. What the agent wrote in its list wins over both: they are
 * steps, and the list says what they were for. Running sub-agents stay, since they are happening.
 */
function workOf(tasks, helpers, written) {
  const running = helpers.filter((helper) => helper.finishedAt === null);
  const has = (status) => tasks.filter((task) => task.status === status);
  const isPlanned = Boolean(written?.doing.length || written?.next.length);
  const steps = [...has("completed"), ...helpers.filter((helper) => helper.finishedAt !== null)].sort(newestFirst);
  return {
    doing: [...(isPlanned ? written.doing : has("in_progress")), ...running],
    next: isPlanned ? written.next : has("pending"),
    done: written?.done.length ? written.done : steps,
  };
}

/** Reads a state into sections, or null when there is nothing to show. */
export function parseMission(/** @type {string | null} */ raw) {
  const state = parseState(raw);
  if (!state) return null;
  const tasks = list(state.tasks).map(readTask);
  const written = listOf(state);
  const status = STATUSES.has(state.status) ? state.status : "idle";
  const { doing, next, done } = workOf(tasks, list(state.helpers).map(readHelper), written);
  const needs = needsOf(state, status, written);
  const goal = written?.title || text(state.goal) || text(state.title) || text(state.request);
  const latest = text(state.latest?.text);
  // The list says it better than the recap of the last turn.
  const recap = written || text(state.recap) === goal ? "" : text(state.recap);
  return {
    agent: text(state.agent),
    goal,
    recap,
    latest: latest && latest !== goal ? { text: written ? brief(latest, LATEST_BRIEF) : latest, at: time(state.latest.at) } : null,
    status,
    updatedAt: written?.updatedAt ?? time(state.updatedAt),
    needs,
    doing,
    next,
    done: done.slice(0, DONE_MAX),
    doneHidden: Math.max(0, done.length - DONE_MAX),
    // Sub-agents are not steps of the plan, so they stay out of the bar.
    progress: { closed: tasks.filter((task) => task.status === "completed" || task.status === "abandoned").length, total: tasks.length },
    ...prsOf(state, new Set([...needs, ...doing, ...next, ...done].map((item) => item.url).filter(Boolean))),
  };
}

/** The list under the goal: each section has a title and its rows. Empty ones are left out. */
export function sections(mission, now) {
  const age = (at) => (at === null ? "" : duration(now - at));
  const row = (mark, color, strong, note) => (item) => ({
    mark: item.helper ? "◇" : mark,
    color,
    text: item.text,
    note: note(item),
    strong: strong || Boolean(item.detail),
    ...(item.detail ? { detail: item.detail } : {}),
    ...(item.url ? { url: item.url } : {}),
  });
  const when = (done) => (done.detail ? [clock(done.finishedAt, now), took(done)].filter(Boolean).join(" · ") : took(done));
  const more = (hidden) => (hidden ? [{ mark: "", color: "dim", text: `and ${hidden} more` }] : []);
  const prs = mission.prs.map((pr) => ({ mark: "↗", color: "accent", text: pr.label, note: clock(pr.openedAt, now), url: pr.url, strong: true }));
  return [
    { title: "Needs you", color: "blocked", rows: mission.needs.map(row("!", "blocked", true, (need) => age(need.since))) },
    { title: "In progress", color: "dim", rows: mission.doing.map(row("●", "working", true, (doing) => age(doing.startedAt))) },
    { title: "Pull requests", color: "dim", rows: [...prs, ...more(mission.prsHidden)] },
    { title: "Not started", color: "dim", rows: mission.next.map(row("○", "dim", false, () => "")) },
    { title: "Done", color: "dim", rows: [...mission.done.map(row("✓", "done", false, when)), ...more(mission.doneHidden)] },
  ].filter(({ rows }) => rows.length);
}

/** The pieces of the one line form, empty when there is nothing to say. */
export function summaryLine(mission) {
  if (!mission) return [];
  const { needs, progress, newestPr } = mission;
  const pieces = [];
  if (needs.length) pieces.push({ text: needs.length === 1 ? "1 needs you" : `${needs.length} need you`, color: "blocked" });
  if (progress.total) pieces.push({ text: `${progress.closed}/${progress.total}`, color: "muted" });
  if (newestPr) pieces.push({ text: /[#!]\d+$/.exec(newestPr)?.[0] ?? "PR", color: "accent" });
  return pieces;
}

/** "<1m", "42m", "1h 05m" or "2d 3h". */
export function duration(/** @type {number} */ ms) {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${String(minutes % 60).padStart(2, "0")}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

/** How long a task took, or null when its start was never seen. */
export const took = (task) => (task.startedAt === null || task.finishedAt === null ? null : duration(task.finishedAt - task.startedAt));

/** "15:29", with the day in front ("28 Dec 15:29") once it is a day old. */
export function clock(/** @type {number | null} */ at, /** @type {number} */ now) {
  if (at === null) return "";
  const date = new Date(at);
  const hhmm = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  if (now - at < DAY_MS) return hhmm;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${date.getDate()} ${months[date.getMonth()]} ${hhmm}`;
}

const MOVES = { down: 1, j: 1, up: -1, k: -1 };
const LEAVES = new Set(["escape", "left", "h"]);

const PULL_REQUEST = /\/(?:pull|-\/merge_requests)\/\d+/;

/** What a key does while the panel has the keyboard, or null. `links` has one entry per row, its
 *  URL or null; `at` is the selected row. The numbers count pull requests, from the top. */
export function keyAction(key, { at, links }) {
  if (Object.hasOwn(MOVES, key)) return { type: "select", to: Math.max(0, Math.min(links.length - 1, at + MOVES[key])) };
  if (LEAVES.has(key)) return { type: "leave" };
  if (key === "q") return { type: "hide" };
  const urls = [...new Set(links.filter((link) => PULL_REQUEST.test(link ?? "")))];
  let url = null;
  if (key === "enter") url = links[at];
  else if (key === "o") url = urls[0];
  else if (/^[1-9]$/.test(key)) url = urls[Number(key) - 1];
  return url ? { type: "open", url } : null;
}

/** The key bound to an action, as people write it ("Ctrl+Shift+G"), or "". */
export function shortcut(bindings, action) {
  const bound = bindings.find((binding) => binding.action === action)?.keys ?? "";
  return bound.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join("+");
}
