// The list an agent keeps about its own session: what it is after, what waits on the person,
// what is under way and what is done, each in words. agent/mission.mjs writes it.
import { basename, join } from "node:path";
import { readJson } from "./locate.mjs";
import { missionDir } from "./store.mjs";
import { records, string } from "./track.mjs";

/** A contract with the pi-crstian `mission` extension, which puts the same shape in its state. */
export const LIST_VERSION = 1;

const listsIn = (home) => join(missionDir(home), "lists");

/** One file per session, so a resumed one finds its own; per terminal when the agent does not say its session. */
export function listFile(home, { agent, session }, terminal) {
  const id = session ? basename(session).replace(/\.jsonl$/, "") : `terminal-${terminal}`;
  return /^[\w.-]{2,200}$/.test(id) ? join(listsIn(home), `${agent}-${id}.json`) : undefined;
}

/** @returns {{ version: number, title: string, updatedAt: number, items: Record<string, any>[] } | undefined} */
export function readList(file) {
  const list = readJson(file ?? "");
  if (list.version !== LIST_VERSION || !string(list.title) || !Number.isFinite(list.updatedAt)) return undefined;
  return { version: LIST_VERSION, title: list.title, updatedAt: list.updatedAt, items: records(list.items) };
}

/** A terminal's id is used again by the next agent there, so a file older than this one is not its own. */
export function listOf(home, place, terminal, since) {
  const list = readList(listFile(home, place, terminal));
  return list && (place.session || list.updatedAt >= since) ? list : undefined;
}

/** The same list from what pi's `mission` tool was told, for a session read from its transcript. */
export function toldList(mission, title, updatedAt) {
  const { goal, request, needsYou, done } = mission;
  const heading = goal ?? title ?? request;
  if (!heading || !(goal || needsYou.length || done.length)) return undefined;
  const needs = needsYou.map(({ since, title: name, text, url }) => ({ section: "needs", title: name ?? text, text: name ? text : "", ...(url ? { url } : {}), at: since }));
  return { version: LIST_VERSION, title: heading, updatedAt, items: [...needs, ...done.map((line) => ({ section: "done", ...line }))] };
}
