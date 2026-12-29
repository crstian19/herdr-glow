import { mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const STATE_FILE = /^t[0-9a-z]+\.json$/;

/** Fixed on purpose: the pi extension writes here, and the panel reads it on other machines too. */
export const missionDir = (home = homedir()) => join(home, ".local", "state", "pi-crstian", "mission");

/** The state file of a herdr terminal, or undefined when the id is not one (it becomes a file name). */
export function missionFile(terminal, dir = missionDir()) {
  const name = `${terminal ?? ""}.json`;
  return STATE_FILE.test(name) ? join(dir, name) : undefined;
}

/** Replaces the file in one step, so nobody reads half of it. Only the user can read it. */
export function writeState(file, state) {
  mkdirSync(join(file, ".."), { recursive: true, mode: 0o700 });
  const draft = `${file}.${process.pid}.tmp`;
  writeFileSync(draft, JSON.stringify(state), { mode: 0o600 });
  renameSync(draft, file);
}

/** Drops the files of terminals untouched for a month. */
export function prune(dir, now = Date.now()) {
  for (const name of readdirSync(dir)) {
    if (!STATE_FILE.test(name)) continue;
    const file = join(dir, name);
    const info = statSync(file, { throwIfNoEntry: false });
    if (info && now - info.mtimeMs > KEEP_MS) rmSync(file, { force: true });
  }
}
