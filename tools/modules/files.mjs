import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { refusal } from "./place.mjs";

export const hashOf = (data) => createHash("sha256").update(data).digest("hex");

const within = (root, path) => path === root || path.startsWith(root + sep);

const lstatOrNull = (path) => {
  try { return lstatSync(path); } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
};

export function inside(home, rel) {
  const root = resolve(home);
  if (isAbsolute(rel) || !within(root, resolve(root, rel))) throw refusal(`${rel} is outside ${home}`);
  const real = existsSync(root) ? realpathSync(root) : root;
  let path = real;
  for (const part of relative(root, resolve(root, rel)).split(sep)) {
    path = join(path, part);
    if (!lstatOrNull(path)?.isSymbolicLink()) continue;
    const target = existsSync(path) ? realpathSync(path) : null;
    if (!target || !within(real, target)) throw refusal(`${rel} goes through a link that leaves ${home}; nothing was changed`);
    path = target;
  }
  return path;
}

export function sourceFiles(dir, prefix = "") {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry) => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink()) throw refusal(`${join(dir, rel)} is a link; modules hold plain files only`);
    return entry.isDirectory() ? sourceFiles(dir, rel) : [rel];
  });
}

export function atomicWrite(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.tmp-${process.pid}`;
  writeFileSync(temp, data, { flag: "wx", mode: lstatOrNull(path)?.mode ?? 0o644 });
  renameSync(temp, path);
}

const readOrNull = (path) => (existsSync(path) ? readFileSync(path) : null);

function pruneDirs(home, path) {
  for (let dir = dirname(path); within(home, dir) && dir !== home && dirname(dir) !== home; dir = dirname(dir)) {
    try { rmdirSync(dir); } catch { return; }
  }
}

function put(home, path, data) {
  if (data !== null) return atomicWrite(path, data);
  rmSync(path, { force: true });
  return pruneDirs(realpathSync(home), path);
}

function restored(home, path, was) {
  try {
    if (!isSame(readOrNull(path), was)) put(home, path, was);
    return true;
  } catch {
    return false;
  }
}

const isSame = (a, b) => (a === null || b === null ? a === b : a.equals(b));

export function transaction(home, backupDir) {
  const pending = new Map();
  const read = (rel) => (pending.has(rel) ? pending.get(rel) : readOrNull(inside(home, rel)));
  const write = (rel, data) => pending.set(rel, data === null ? null : Buffer.from(data));
  const changes = () => [...pending].filter(([rel, data]) => {
    const now = readOrNull(inside(home, rel));
    return data === null ? now !== null : !now?.equals(data);
  });
  const apply = () => {
    const done = [];
    const undo = () => {
      const stuck = done.reverse().filter(({ path, was }) => !restored(home, path, was));
      if (stuck.length) throw refusal(`could not put back ${stuck.map(({ path }) => path).join(", ")}; the copies are in ${backupDir}`);
    };
    try {
      for (const [rel, data] of changes()) {
        const path = inside(home, rel);
        const was = readOrNull(path);
        if (was !== null) atomicWrite(join(backupDir, rel), was);
        done.push({ path, was });
        put(home, path, data);
      }
    } catch (error) {
      undo();
      throw error;
    }
    return undo;
  };
  return { read, write, changes, apply, backupDir };
}
