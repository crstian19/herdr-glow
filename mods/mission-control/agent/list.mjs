// The rules of the list, without files: reads what an agent wrote, says what is wrong with it,
// and puts the times on it. The agent never writes a time, so it can't get one wrong.
import { LIST_VERSION } from "../reader/list.mjs";
import { cleanLink, oneLine } from "../reader/mission.mjs";

const LIMITS = { title: 120, name: 80, text: 240, needs: 5, done: 30 };
const SECTIONS = {
  needs: ["needs you", "te necesita"],
  doing: ["in progress", "en curso"],
  next: ["not started", "sin empezar"],
  done: ["done", "hecho"],
};
export const HEADINGS = { needs: "Needs you", doing: "In progress", next: "Not started", done: "Done" };

const LINK = /\[((?:\\.|[^\]\\])+)\]\((https:\/\/[^\s)]+)\)/g;
const BARE = /<?(https:\/\/[\w.-]+(?::\d+)?(?:\/[^\s<>)]*?)?)>?(?=[.,;:]?(?:\s|$))/g;
const ITEM = /^[-*]\s+(?:\*\*(.+?)\*\*|(\[[^\]]+\]\([^\s)]+\)))\s*[:.—–-]?\s*(.*)$/;

const sectionOf = (heading) => Object.keys(SECTIONS).find((key) => SECTIONS[key].includes(heading.trim().toLowerCase().replace(/:$/, "")));
// A name with brackets inside a link has them escaped, or the link could not be read back.
const escaped = (name) => name.replace(/[\\[\]]/g, "\\$&");
const unescaped = (name) => name.replace(/\\([\\[\]])/g, "$1");
const plain = (text) => text.replace(/\*\*|`/g, "").replace(/\s+/g, " ").trim();

/** "shop#17" for a pull request, else the site: a bare address takes three lines of a narrow panel. */
function shortName(url) {
  const forge = /\/([\w.-]+)\/(?:pull|issues|-\/merge_requests|-\/issues)\/(\d+)/.exec(url);
  return forge ? `${forge[1]}${url.includes("/-/merge_requests/") ? "!" : "#"}${forge[2]}` : /^https:\/\/([^/:]+)/.exec(url)[1];
}

/** Takes the first link out of a text: `{ text, url }`. Named links keep their name, bare ones a short one. */
function takeLink(text) {
  const urls = [];
  const take = (link, short) => {
    const url = cleanLink(link);
    if (url) urls.push(url);
    return url ? short(url) : link;
  };
  const named = text.replace(LINK, (_, name, link) => take(link, () => unescaped(name)));
  return { text: urls.length ? named : named.replace(BARE, (_, link) => take(link, shortName)), url: urls[0] };
}

/** Lines with their wrapped continuations joined to the item they belong to. */
function joinWrapped(markdown) {
  const lines = [];
  for (const line of markdown.split(/\r?\n/)) {
    const starts = /^\s*(?:#+|[-*])\s/.test(line);
    if (line.trim() && !starts && lines.length) lines[lines.length - 1] += ` ${line.trim()}`;
    else if (line.trim()) lines.push(line.trim());
  }
  return lines;
}

function readItem(line, section) {
  const match = ITEM.exec(line);
  if (!match) return { error: `Start the item with a bold name: "- **Name** what it means". Got: ${oneLine(line, 60)}` };
  const head = takeLink(match[1] ?? match[2]);
  const body = takeLink(match[3]);
  const item = { section, title: plain(head.text).replace(/:$/, ""), text: plain(body.text) };
  const url = head.url ?? body.url;
  if (url) item.url = url;
  if (!item.title) return { error: `An item has no name: ${oneLine(line, 60)}` };
  if (item.title.length > LIMITS.name) return { error: `The name "${oneLine(item.title, 40)}" is over ${LIMITS.name} characters: move the rest after it.` };
  if (item.text.length > LIMITS.text) return { error: `"${oneLine(item.title, 40)}" says more than ${LIMITS.text} characters: keep one or two short sentences.` };
  // The name alone is what made the old panel useless.
  if (!item.text && section !== "next") return { error: `"${oneLine(item.title, 40)}" says nothing after its name: explain it to someone who has not read the chat.` };
  return { item };
}

/** Reads the list. `errors` say how to fix it, for the agent that wrote it. */
export function parseList(markdown) {
  const errors = [];
  const items = [];
  let title = "";
  let section;
  for (const line of joinWrapped(markdown)) {
    const heading = /^(#+)\s+(.*)$/.exec(line);
    if (heading?.[1] === "#") title = plain(heading[2]);
    else if (heading) {
      section = sectionOf(heading[2]);
      if (!section) errors.push(`Unknown section "${oneLine(heading[2], 40)}": use ${Object.values(HEADINGS).join(", ")}.`);
    } else if (section) {
      const { item, error } = readItem(line, section);
      if (error) errors.push(error);
      else items.push(item);
    } else errors.push(`Put this under a "## " section: ${oneLine(line, 60)}`);
  }
  if (!title) errors.unshift('The first line must be "# " and the result this session is after.');
  if (title.length > LIMITS.title) errors.push(`The title is over ${LIMITS.title} characters.`);
  if (items.filter((item) => item.section === "needs").length > LIMITS.needs) errors.push(`At most ${LIMITS.needs} items under ${HEADINGS.needs}: join or drop some.`);
  const seen = new Set();
  for (const { title: name } of items) {
    if (seen.has(name.toLowerCase())) errors.push(`"${oneLine(name, 40)}" is there twice.`);
    seen.add(name.toLowerCase());
  }
  return { title, items, errors };
}

const only = (items) => (items.length === 1 ? items[0] : undefined);

/** The same item in another version of the list: by its name, or by a link that only it has. */
function sameIn(items, item, own) {
  const name = item.title.toLowerCase();
  const byName = items.find((other) => other.title.toLowerCase() === name);
  if (byName || !item.url || own.filter((other) => other.url === item.url).length > 1) return byName;
  // Something done stays done: "merge it" is a new thing to do with the pull request that was opened.
  return only(items.filter((other) => other.url === item.url && (other.section !== "done" || item.section === "done")));
}

function stamp(item, before, now) {
  const reopened = before?.section === "done" && item.section !== "done";
  const known = reopened ? undefined : before;
  const next = { ...item, at: known?.section === item.section ? known.at : now };
  const startedAt = known?.startedAt ?? (item.section === "doing" ? now : undefined);
  if (startedAt !== undefined) next.startedAt = startedAt;
  return next;
}

/**
 * The list as written, with its times, plus what was done before and is not mentioned again.
 * `dropped` are the open items that vanished without being finished.
 */
export function mergeList(previous, { title, items }, now) {
  const before = previous?.items ?? [];
  const matched = new Set();
  const stamped = items.map((item) => {
    const known = sameIn(before, item, items);
    if (known) matched.add(known);
    return stamp(item, known, now);
  });
  const left = before.filter((item) => !matched.has(item));
  const done = [...stamped, ...left].filter((item) => item.section === "done").sort((a, b) => b.at - a.at).slice(0, LIMITS.done);
  return {
    list: { version: LIST_VERSION, title, updatedAt: now, items: [...stamped.filter((item) => item.section !== "done"), ...done] },
    dropped: left.filter((item) => item.section !== "done").map((item) => item.title),
  };
}

/** The list as the agent would write it, to go on from after a compaction or a resume. */
export function writeMarkdown(list) {
  const line = ({ title, text, url }) => `- **${url ? `[${escaped(title)}](${url})` : title}** ${text}`.trimEnd();
  const sections = Object.keys(HEADINGS).flatMap((key) => {
    const items = list.items.filter((item) => item.section === key);
    return items.length ? [`## ${HEADINGS[key]}\n${items.map(line).join("\n")}`] : [];
  });
  return [`# ${list.title}`, ...sections].join("\n\n");
}
