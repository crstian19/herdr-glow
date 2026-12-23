// Between Herdr and the saved game (progress.js): reads and writes the save, and names agents.
import { shared, setShared, spaces, terminals } from "herdr";
import * as P from "./progress.js";
import { tagOf as tagFor } from "./tag.js";

export const KEY = "pokemon-agents"; // shared state: { panes: { <pane id>: <dex number> } }, for the agents list too
export const GITHUB_KEY = "pokemon-agents.github"; // shared: false stops counting merged pull requests

const PANE = /^p[0-9a-f]{16,}$/;

export function savedPicks() {
  const s = shared(KEY);
  return s && typeof s === "object" && s.panes && typeof s.panes === "object" ? s.panes : {};
}

export const rawGame = () => { const s = shared(P.SAVE_KEY); return s?.v === 1 && s.at > 0 ? s : null; };
export const game = () => P.readSave(shared(P.SAVE_KEY));

export function commit(save) {
  setShared(P.SAVE_KEY, save);
  const others = Object.entries(savedPicks()).filter(([slot]) => !PANE.test(slot)); // sub-agents, picked by hand
  const panes = { ...Object.fromEntries(others.slice(-100)), ...P.picksOf(save) };
  if (JSON.stringify(panes) !== JSON.stringify(savedPicks())) setShared(KEY, { panes });
}

export function tabsById() {
  const out = {};
  for (const s of spaces()) for (const t of s.tabs) out[t.id] = { ...t, space_name: s.name };
  return out;
}

export function labelsByAddress() {
  const out = {};
  for (const t of terminals()) if (t.labels) out[t.address] = t.labels;
  return out;
}

export const tagOf = (a, tabs, labels = labelsByAddress()) => tagFor(a, tabs, labels);
