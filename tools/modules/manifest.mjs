import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { refusal } from "./place.mjs";

export const PLACES = ["side", "left", "top", "bottom", "status", "tabs", "agents", "header", "toast", "popup"];
export const LISTS = ["needs", "optional", "runs", "reads", "writes", "network"];
const NAME = /^[a-z0-9][a-z0-9-]*$/;

export const foldersIn = (repo) => readdirSync(join(repo, "mods"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && NAME.test(entry.name))
  .map((entry) => entry.name)
  .sort();

const isStrings = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");

export function problemsIn(manifest) {
  const places = Object.keys(manifest.places ?? {});
  const problems = [];
  if (!manifest.title || !manifest.description) problems.push("title and description are required");
  if (!places.length || places.some((name) => !PLACES.includes(name))) problems.push(`places must be some of ${PLACES.join(", ")}`);
  if (!places.includes(manifest.default)) problems.push("default must be one of its places");
  problems.push(...LISTS.filter((list) => !isStrings(manifest[list])).map((list) => `${list} must be a list of strings`));
  return problems;
}

export function manifestOf(repo, name) {
  if (!foldersIn(repo).includes(name)) throw refusal(`there is no module called ${JSON.stringify(name)}; see "list"`);
  const path = join(repo, "mods", name, "module.json");
  if (!existsSync(path)) throw refusal(`mods/${name} has no module.json`);
  const manifest = JSON.parse(readFileSync(path, "utf8"));
  const problems = problemsIn(manifest);
  if (problems.length) throw refusal(`mods/${name}/module.json: ${problems.join("; ")}`);
  return manifest;
}
