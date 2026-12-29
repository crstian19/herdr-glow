import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hashOf, inside, sourceFiles } from "./files.mjs";
import { refusal } from "./place.mjs";

const APP_WRITES = /(^|\/)(\.|node_modules\/|jsconfig\.json$)|\.d\.ts$/;

export function copyFile(session, rel, data, owned) {
  const current = session.tx.read(rel);
  if (current && !current.equals(data)) {
    if (!owned[rel]) session.say(`${rel} was already there and differs; your copy is in the backup`);
    else if (hashOf(current) !== owned[rel]) session.say(`you had edited ${rel}; your copy is in the backup`);
  }
  session.tx.write(rel, data);
  return hashOf(data);
}

export function dropFiles(session, owned, keep = {}) {
  for (const [rel, hash] of Object.entries(owned)) {
    const current = Object.hasOwn(keep, rel) ? null : session.tx.read(rel);
    if (!current) continue;
    if (hashOf(current) !== hash) session.say(`you had edited ${rel}; your copy is in the backup`);
    session.tx.write(rel, null);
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
