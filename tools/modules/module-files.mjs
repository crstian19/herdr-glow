import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hashOf, inside, sourceFiles } from "./files.mjs";
import { refusal } from "./place.mjs";

const APP_WRITES = /(^|\/)(\.|node_modules\/|jsconfig\.json$)|\.d\.ts$/;

export const originalFile = (hash) => `data/herdr-modules-originals/${hash}`;

function keepOriginal(session, rel, current) {
  const hash = hashOf(current);
  session.tx.write(originalFile(hash), current);
  session.record.originals[rel] = hash;
}

export function copyFile(session, rel, data, owned) {
  const current = session.tx.read(rel);
  const isNew = !owned[rel] && !session.record.originals[rel];
  if (current && isNew) keepOriginal(session, rel, current);
  if (current && !current.equals(data)) {
    if (!owned[rel]) session.say(`${rel} was already there and differs; it comes back when you remove`);
    else if (hashOf(current) !== owned[rel]) session.say(`you had edited ${rel}; your copy is in the backup`);
  }
  session.tx.write(rel, data);
  return hashOf(data);
}

function giveBack(session, rel, hash, original) {
  delete session.record.originals[rel];
  if (original === hash) return;
  const data = session.tx.read(originalFile(original));
  if (data === null) {
    session.say(`the copy of your ${rel} is gone; left as it is`);
    return;
  }
  const current = session.tx.read(rel);
  if (current && !current.equals(data) && hashOf(current) !== hash) session.say(`you had edited ${rel}; your copy is in the backup`);
  session.tx.write(rel, data);
}

function takeAway(session, rel, hash) {
  const current = session.tx.read(rel);
  if (!current) return;
  if (hashOf(current) !== hash) session.say(`you had edited ${rel}; your copy is in the backup`);
  session.tx.write(rel, null);
}

export function dropFiles(session, owned, keep = {}) {
  for (const [rel, hash] of Object.entries(owned)) {
    if (Object.hasOwn(keep, rel)) continue;
    const original = session.record.originals[rel];
    if (original) giveBack(session, rel, hash, original);
    else takeAway(session, rel, hash);
  }
}

export function installFolder(session, name) {
  if (session.shipped(name)) throw refusal(`Herdr ships a mod called ${name}; it can't be replaced`);
  inside(session.home, `mods/${name}`);
  const source = join(session.repo, "mods", name);
  const owned = session.record.modules[name]?.files ?? {};
  const files = {};
  for (const file of sourceFiles(source).filter((f) => !APP_WRITES.test(f))) {
    files[`mods/${name}/${file}`] = copyFile(session, `mods/${name}/${file}`, readFileSync(join(source, file)), owned);
  }
  dropFiles(session, owned, files);
  session.record.modules[name] = { files };
}
