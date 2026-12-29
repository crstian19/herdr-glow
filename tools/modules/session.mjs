import { isDeepStrictEqual } from "node:util";
import { join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { health } from "./app.mjs";
import { transaction } from "./files.mjs";
import { originalFile } from "./module-files.mjs";
import { refusal } from "./place.mjs";

export const RECORD = "data/herdr-modules.json";
export const KEYS = "keys.json";
export const SHIPPED = "installed.json";

export const layoutFile = (name) => {
  if (typeof name !== "string" || /[/\\]|^\.|^$/.test(name)) throw refusal(`${JSON.stringify(name)} is not a layout name`);
  return `layouts/${name}.json`;
};

export const jsonText = (value) => `${JSON.stringify(value, null, 2)}\n`;

function freshBackup(home, now) {
  const base = join(`${resolve(home)}-backups`, now.toISOString().replace(/[:.]/g, "-"));
  let dir = base;
  for (let n = 2; existsSync(dir); n++) dir = `${base}-${n}`;
  return dir;
}

export function open(context) {
  const tx = transaction(context.home, freshBackup(context.home, context.now()));
  const json = (rel, fallback) => {
    const data = tx.read(rel);
    if (data === null) return fallback;
    try { return JSON.parse(data.toString("utf8")); } catch { throw refusal(`${rel} is not valid JSON; fix it first`); }
  };
  const writeJson = (rel, value) => {
    if (!isDeepStrictEqual(json(rel), value)) tx.write(rel, jsonText(value));
  };
  const record = json(RECORD, { version: 1, installs: [], modules: {}, containers: {}, presets: {} });
  record.originals ??= {};
  const originals = Object.values(record.originals);
  const lines = [];
  return {
    ...context, tx, json, writeJson, record, originals, lines,
    say: (line) => lines.push(line),
    shipped: (name) => Object.hasOwn(json(SHIPPED, {}), name),
  };
}

function dropSpentOriginals({ tx, home, record, originals }) {
  const needed = new Set(Object.values(record.originals));
  const cleanup = transaction(home, tx.backupDir);
  originals.filter((hash) => !needed.has(hash)).forEach((hash) => cleanup.write(originalFile(hash), null));
  cleanup.apply();
}

async function show(session, view, changes) {
  const { tx, app, home } = session;
  const before = health(app, home);
  const undo = tx.apply();
  if (changes.length) session.say(`Copies of every file changed: ${tx.backupDir}`);
  if (!before || (!changes.length && !view)) return;
  view?.go();
  await app.settle();
  const broke = (health(app, home) ?? []).filter((error) => !before.includes(error));
  if (!broke.length) return;
  undo();
  view?.back();
  throw refusal(`Herdr reported errors after the change, so it was rolled back:\n${broke.join("\n")}`);
}

export async function commit(session, view) {
  session.writeJson(RECORD, session.record);
  const changes = session.tx.changes();
  if (session.dryRun) {
    for (const [rel, data] of changes) session.say(`would ${data === null ? "remove" : "write"} ${rel}`);
    return;
  }
  await show(session, view, changes);
  dropSpentOriginals(session);
}
