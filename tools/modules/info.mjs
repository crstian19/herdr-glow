import { existsSync } from "node:fs";
import { join } from "node:path";
import { hashOf } from "./files.mjs";
import { LISTS, foldersIn, manifestOf } from "./manifest.mjs";
import { layoutFile, open } from "./session.mjs";
import { referencesModule } from "./references.mjs";

const summary = (repo, name) => {
  if (!existsSync(join(repo, "mods", name, "module.json"))) return `${name}  (no module.json)`;
  const { title, default: preferred, places } = manifestOf(repo, name);
  const others = Object.keys(places).filter((place) => place !== preferred);
  return `${name}  ${title} [${[preferred, ...others].join(", ")}]`;
};

function detail(repo, name) {
  const manifest = manifestOf(repo, name);
  const lines = [summary(repo, name), manifest.description, ""];
  lines.push(...LISTS.map((field) => `${field}: ${manifest[field].join(", ") || "nothing"}`));
  lines.push(...Object.entries(manifest.keys ?? {}).map(([key, action]) => `key ${key}: ${JSON.stringify(action)}`));
  return lines;
}

export function list(context, module) {
  if (module) return detail(context.repo, module);
  return foldersIn(context.repo).map((folder) => summary(context.repo, folder));
}

function stateOf(session, install) {
  if (install.placement.how === "preset") return "part of the preset";
  if (!install.layout) return "installed";
  const json = session.json(layoutFile(install.layout), null);
  return json && referencesModule(json, install.module) ? "in the layout" : "not in the layout any more";
}

function editedFiles(session, name) {
  return Object.entries(session.record.modules[name]?.files ?? {})
    .filter(([rel, hash]) => {
      const data = session.tx.read(rel);
      return !data || hashOf(data) !== hash;
    })
    .map(([rel]) => rel);
}

export function status(context) {
  const session = open(context);
  const lines = session.record.installs.map((install) => {
    const where = install.layout ? `${install.layout}, ${install.place}` : install.place;
    return `${install.module}: ${where}: ${stateOf(session, install)}`;
  });
  for (const name of Object.keys(session.record.modules)) {
    lines.push(...editedFiles(session, name).map((rel) => `edited or missing: ${rel}`));
  }
  return lines.length ? lines : ["nothing installed by this tool"];
}
