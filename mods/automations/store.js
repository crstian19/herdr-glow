// The files and the shared keys of the mod.
//
// data/automations.json        { "automations": [ <automation> ] }: the definitions. People
//                              can edit the file by hand; the runner reads it again.
// data/automation-runs.json    { "<automation id>": [ <run summary>, newest first ] }: the
//                              last 50 runs of each automation. Only the runner writes it.
// data/automation-runs/<run>/  the files of 1 run: prompt.md, the scripts, their output,
//                              output.txt (headless stdout), result.md (written by the agent),
//                              tail.txt (the last lines of the agent).

import { appHome, readTextFile, writeTextFile, shared, setShared } from "herdr";
import * as fs from "fs/promises";
import { isObj, normalize, withIds } from "./model.js";

export { blank, looksLikeFile, newId, normalize } from "./model.js";

export const MOD = "automations";
export const KEEP_RUNS = 50;

export const KEY = {
  lang: "herdr-mods.lang",
  disabled: "herdr-mods.disabled",
  leader: "automations.leader", // { copy, kind, at, released }: the copy that runs the automations
  command: "automations.command", // { command, at }: the key command a copy already took
  running: "automations.running", // [ <active run> ]: runs that are not finished
  state: "automations.state", // { "<id>": { lastFired } }
  queue: "automations.queue", // { "<id>": { trigger, vars } }: 1 waiting run (overlap "queue")
  requests: "automations.requests", // [ { id, at } ]: "Run now" that waits for the runner
  rev: "automations.rev", // changes when a copy saves the definitions
  runsRev: "automations.runsRev", // changes when the runner writes the history
  focus: "automations.focus", // { automation, run }: what the dialog shows when it opens
};

const slash = (p) => String(p ?? "").replace(/\\/g, "/");
// The companion window of PowerDock has its own app folder. The runner reads the folder of the main window.
export const dataDir = () => `${slash(shared("power-dock.primaryAppHome") || appHome())}/data`;
export const defsPath = () => `${dataDir()}/automations.json`;
export const runsPath = () => `${dataDir()}/automation-runs.json`;
export const runDir = (runId) => `${dataDir()}/automation-runs/${runId}`;

export async function ensureDir(dir) {
  try { await fs.mkdir(dir, { recursive: true }); } catch { /* it exists */ }
}

/** Reads the definitions: { list, text }. A broken file gives an error. */
export async function loadDefs() {
  const text = await readTextFile(defsPath());
  if (text == null) return { list: [], text: null };
  let json;
  try { json = JSON.parse(text); } catch (e) { return { list: null, text, error: `automations.json: ${e?.message ?? e}` }; }
  const raw = Array.isArray(json?.automations) ? json.automations : [];
  const named = withIds(raw);
  return { list: named.map(normalize), text: named.some((a, i) => a !== raw[i]) ? await saveIds(json, named, text) : text };
}

// Writes the new ids into the file, so that a later edit of an entry keeps its history.
async function saveIds(json, automations, was) {
  const text = `${JSON.stringify({ ...json, automations }, null, 2)}\n`;
  try {
    await writeTextFile(defsPath(), text, was);
    return text;
  } catch {
    return was;
  }
}

/** Changes the definitions with `change(list) => list`, on the newest file. Returns the new list. */
export async function updateDefs(change) {
  await ensureDir(dataDir());
  for (let i = 0; i < 3; i++) {
    const cur = await loadDefs();
    if (cur.list == null) throw new Error(cur.error);
    const list = change(cur.list.map((a) => ({ ...a })));
    const text = `${JSON.stringify({ automations: list }, null, 2)}\n`;
    try {
      await writeTextFile(defsPath(), text, cur.text);
      setShared(KEY.rev, Date.now());
      return list;
    } catch (e) {
      if (i === 2) throw e;
    }
  }
  return null;
}

/** Reads the history index: { index, text }. */
export async function loadRuns() {
  const text = await readTextFile(runsPath());
  if (text == null) return { index: {}, text: null };
  try {
    const json = JSON.parse(text);
    return { index: isObj(json) ? json : {}, text };
  } catch {
    return { index: {}, text };
  }
}

export const getShared = (key, fallback) => shared(key) ?? fallback;

/** The mods-hub turned this mod off. */
export const kitOff = () => { const v = shared(KEY.disabled); return Array.isArray(v) && v.includes(MOD); };

/** Reads a text file of a run, or "". */
export async function runFile(runId, name) {
  try { return (await readTextFile(`${runDir(runId)}/${name}`)) ?? ""; } catch { return ""; }
}

/** Writes a text file (new or replaced). Only under ~/.config/herdr-app. */
export async function writeFile(path, text) {
  await fs.writeFile(path, String(text ?? ""));
}

/** Deletes the folder of a run (it has only files). */
export async function removeRunDir(runId) {
  // The id comes from a file a person can edit: never follow it out of the runs folder.
  if (!/^[\w-]+$/.test(String(runId))) return;
  const dir = runDir(runId);
  try {
    for (const name of await fs.readdir(dir)) await fs.unlink(`${dir}/${name}`).catch(() => null);
    await fs.rmdir(dir);
  } catch { /* not there */ }
}
