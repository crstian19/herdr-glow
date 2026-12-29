import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { hashOf } from "./files.mjs";
import { bindingsFor, removeKeys } from "./keys.mjs";
import { manifestOf, foldersIn } from "./manifest.mjs";
import { dropFiles } from "./module-files.mjs";
import { refusal } from "./place.mjs";
import { referencesModule } from "./references.mjs";
import { KEYS, commit, jsonText, layoutFile, open } from "./session.mjs";
import { forget, unplace } from "./unplace.mjs";

function originalBytes(session, install, current, layout) {
  if (!install.snapshot || hashOf(current) !== install.snapshot.after) return null;
  try {
    const before = readFileSync(install.snapshot.before);
    return isDeepStrictEqual(JSON.parse(before.toString("utf8")), layout) ? before : null;
  } catch {
    return null;
  }
}

function leaveLayout(session, install) {
  if (!install.layout || install.placement.how === "none" || install.placement.how === "preset") return;
  const rel = layoutFile(install.layout);
  const json = session.json(rel, null);
  if (!json || session.shipped(`layout:${install.layout}`)) {
    session.say(`${install.module}: ${rel} is not yours to edit any more; left alone`);
    return;
  }
  forget(session.record.installs, install);
  const result = unplace(json, session.record.containers[install.layout] ?? [], install.module, install.placement);
  if (!result.changed) {
    session.say(`${install.module}: its block in ${install.layout} is gone or was changed; the layout was left alone`);
    return;
  }
  const current = session.tx.read(rel);
  session.tx.write(rel, originalBytes(session, install, current, result.layout) ?? jsonText(result.layout));
  session.record.containers[install.layout] = result.containers;
  session.say(`${install.module}: taken out of ${install.layout} (${install.place})`);
}

function handOver(session, install) {
  const heirs = session.record.installs.filter((i) => i.module === install.module);
  if (!heirs.length || !foldersIn(session.repo).includes(install.module)) return install.keys;
  const manifest = manifestOf(session.repo, install.module);
  return install.keys.filter((bound) => {
    const heir = heirs.find((i) => isDeepStrictEqual(bindingsFor(manifest, i.place, i.placement.block)[bound.key], bound.action));
    heir?.keys.push(bound);
    return !heir;
  });
}

export function dropKeys(session, bound) {
  if (!bound.length) return;
  const { keys, changed } = removeKeys(session.json(KEYS, {}), bound);
  session.writeJson(KEYS, keys);
  for (const key of changed) session.say(`you had changed ${key}; left as it is`);
}

export function dropInstall(session, install) {
  session.record.installs = session.record.installs.filter((other) => other !== install);
  leaveLayout(session, install);
  dropKeys(session, handOver(session, install));
}

function usedBy(session, name) {
  return session.layouts().find((layout) => {
    const json = session.json(layoutFile(layout), null);
    return json && referencesModule(json, name);
  });
}

export function dropFolder(session, name) {
  const owned = session.record.modules[name];
  if (!owned || session.record.installs.some((i) => i.module === name)) return;
  const layout = usedBy(session, name);
  if (layout && Object.keys(owned.files).some((rel) => !session.record.originals[rel])) {
    session.say(`mods/${name} is kept: the layout ${layout} still shows it`);
    return;
  }
  dropFiles(session, owned.files);
  delete session.record.modules[name];
  session.say(`${name}: removed mods/${name}`);
}

export function layoutNames(home) {
  const dir = join(home, "layouts");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((file) => /^[^.].*\.json$/.test(file)).map((file) => file.slice(0, -".json".length));
}

export const removing = (context) => ({ ...open(context), layouts: () => layoutNames(context.home) });

const chosen = (install, name, { place, layout }) => install.module === name && (!place || install.place === place) && (!layout || install.layout === layout);

export async function remove(context, names, options = {}) {
  const session = removing(context);
  if (!names.length) throw refusal("name the modules to remove; see \"status\"");
  for (const name of names) {
    const installs = session.record.installs.filter((i) => chosen(i, name, options));
    if (!installs.length && !session.record.modules[name]) throw refusal(`${JSON.stringify(name)} was not installed by this tool`);
    installs.reverse().forEach((install) => dropInstall(session, install));
    dropFolder(session, name);
  }
  await commit(session);
  return session.lines;
}
