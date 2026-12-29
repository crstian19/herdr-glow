import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { hashOf } from "./files.mjs";
import { manifestOf } from "./manifest.mjs";
import { checkNeeds, mergeKeys } from "./install.mjs";
import { copyFile, dropFiles, installFolder } from "./module-files.mjs";
import { refusal } from "./place.mjs";
import { commit, layoutFile, open } from "./session.mjs";
import { dropFolder, dropInstall, dropKeys, removing } from "./uninstall.mjs";

const NAME = /^[a-z0-9][a-z0-9-]*$/;
const SWITCH = "layout.switch";

export function presetOf(repo, name) {
  const path = join(repo, "presets", `${name}.json`);
  if (!NAME.test(name) || !existsSync(path)) throw refusal(`there is no preset called ${JSON.stringify(name)}`);
  return JSON.parse(readFileSync(path, "utf8"));
}

const filesOf = (repo, preset) => [`themes/${preset.theme}.json`, `layouts/${preset.layout}.json`, `layouts/${preset.layout}.png`]
  .filter((rel) => existsSync(join(repo, rel)));

function copyLook(session, preset, owned) {
  const files = {};
  for (const rel of filesOf(session.repo, preset)) {
    const data = readFileSync(join(session.repo, rel));
    const current = session.tx.read(rel);
    if (current && !owned[rel] && !current.equals(data)) throw refusal(`you already have your own ${rel}; rename it first`);
    if (current && owned[rel] && !current.equals(data) && hashOf(current) !== owned[rel]) {
      session.say(`${rel} has changed since it was installed; kept yours`);
      files[rel] = owned[rel];
      continue;
    }
    files[rel] = copyFile(session, rel, data, owned);
  }
  return files;
}

function recordModules(session, preset) {
  for (const module of preset.modules) {
    installFolder(session, module);
    const install = { module, place: "preset", layout: preset.layout, placement: { how: "preset" }, keys: [] };
    const known = session.record.installs.some((i) => i.module === module && i.place === "preset" && i.layout === preset.layout);
    if (!known) session.record.installs.push(install);
  }
}

export async function addPreset(context, name, options = {}) {
  const session = open(context);
  const preset = presetOf(session.repo, name);
  preset.modules.forEach((module) => checkNeeds(session, { name: module, manifest: manifestOf(session.repo, module) }));
  if (session.shipped(`layout:${preset.layout}`)) throw refusal(`Herdr ships a layout called ${preset.layout}`);
  const old = session.record.presets[name] ?? { files: {}, keys: [] };
  const files = copyLook(session, preset, old.files);
  recordModules(session, preset);
  let keys = old.keys;
  if (!options.noKeys && preset.keys) {
    const section = `layout:${preset.layout}`;
    const bindings = JSON.parse(readFileSync(join(session.repo, preset.keys), "utf8"))[section] ?? {};
    keys = [...keys, ...mergeKeys(session, bindings, { into: section, layout: preset.layout })];
  }
  session.record.presets[name] = { files, keys };
  await commit(session, switching(session, preset.layout));
  return session.lines;
}

function switching(session, layout) {
  const shown = session.app.status()?.layout;
  if (shown === layout) return undefined;
  if (session.dryRun || !shown) {
    session.say(`To switch to it: herdr-app do ${SWITCH} '{"name":"${layout}"}'`);
    return undefined;
  }
  return {
    go() {
      session.app.run(SWITCH, { name: layout });
      session.say(`Switched to ${layout} (you were on ${shown})`);
    },
    back: () => session.app.run(SWITCH, { name: shown }),
  };
}

export async function removePreset(context, name) {
  const session = removing(context);
  const preset = presetOf(session.repo, name);
  const owned = session.record.presets[name];
  if (!owned) throw refusal(`the preset ${name} was not installed by this tool`);
  if (!session.dryRun && session.app.status()?.layout === preset.layout) session.app.run(SWITCH, { name: "main" });
  const installs = session.record.installs.filter((i) => i.layout === preset.layout);
  const modules = new Set([...preset.modules, ...installs.map((i) => i.module)]);
  dropFiles(session, owned.files);
  if (session.tx.read(layoutFile(preset.layout)) === null) {
    installs.forEach((i) => { i.placement = { how: "none" }; });
    delete session.record.containers[preset.layout];
  }
  installs.reverse().forEach((install) => dropInstall(session, install));
  dropKeys(session, owned.keys);
  delete session.record.presets[name];
  modules.forEach((module) => dropFolder(session, module));
  await commit(session);
  return session.lines;
}
