import { onPath } from "./app.mjs";
import { hashOf } from "./files.mjs";
import { addKeys, bindingsFor } from "./keys.mjs";
import { manifestOf } from "./manifest.mjs";
import { installFolder } from "./module-files.mjs";
import { refusal, alreadyShown, place } from "./place.mjs";
import { KEYS, commit, jsonText, layoutFile, open } from "./session.mjs";
import { editableLayout, shownLayout } from "./target.mjs";
import { forget } from "./unplace.mjs";

const sameSpot = (a, b) => a.module === b.module && a.place === b.place && a.layout === b.layout;

export function request(session, name, asked) {
  const manifest = manifestOf(session.repo, name);
  const where = asked ?? manifest.default;
  if (!manifest.places[where]) throw refusal(`${name} has no place "${where}"; it has ${Object.keys(manifest.places).join(", ")}`);
  return { name, place: where, manifest };
}

export function checkNeeds(session, { name, manifest }) {
  const has = session.which ?? onPath;
  const missing = manifest.needs.filter((program) => !has(program));
  if (missing.length) throw refusal(`${name} needs ${missing.join(", ")} on the PATH`);
  const absent = manifest.optional.filter((program) => !has(program));
  if (absent.length) session.say(`${name}: optional programs not found: ${absent.join(", ")}`);
}

function claimedBy(session, job, layout) {
  return new Set(session.record.installs
    .filter((i) => i.module === job.name && i.layout === layout && i.place !== job.place)
    .map((i) => i.placement.block));
}

const needsPlacing = (session, job, json, layout) => !alreadyShown(json, job, claimedBy(session, job, layout));

function placeIn(session, job, target) {
  const rel = layoutFile(target.name);
  const json = session.json(layoutFile(target.read), null);
  if (!json) throw refusal(`there is no ${rel}`);
  const old = session.record.installs.find((i) => sameSpot(i, { module: job.name, place: job.place, layout: target.name }));
  if (!needsPlacing(session, job, json, target.name)) {
    session.say(`${job.name} is already in ${target.name}`);
    return { old, placement: old?.placement ?? { how: "none" } };
  }
  if (old) forget(session.record.installs.filter((i) => i !== old), old);
  const result = place(json, session.record.containers[target.name] ?? [], job);
  const before = session.tx.read(rel);
  session.tx.write(rel, jsonText(result.layout));
  session.record.containers[target.name] = result.containers;
  const snapshot = before ? { before: `${session.tx.backupDir}/${rel}`, after: hashOf(session.tx.read(rel)) } : undefined;
  session.say(`${job.name}: placed in ${target.name} (${job.place})`);
  return { old, placement: result.placement, snapshot };
}

export function mergeKeys(session, bindings, where) {
  const merged = addKeys(session.json(KEYS, {}), bindings, where);
  if (merged.added.length) session.writeJson(KEYS, merged.keys);
  for (const { key, action, section, existing, into } of merged.conflicts) {
    session.say(`${key} already does ${JSON.stringify(existing)} in "${section}", so it was left alone.`);
    session.say(`  To bind it by hand, pick a free key and add to "${into ?? "global"}" in ${session.home}/${KEYS}: "<key>": ${JSON.stringify(action)}`);
  }
  return merged.added;
}

function installOne(session, job, target, options) {
  installFolder(session, job.name);
  const spot = job.place === "popup" ? { placement: { how: "none" } } : placeIn(session, job, target);
  const layout = job.place === "popup" ? null : target.name;
  const install = { module: job.name, place: job.place, layout, placement: spot.placement };
  const at = session.record.installs.findIndex((i) => sameSpot(i, install));
  const previous = session.record.installs[at];
  install.keys = previous?.keys ?? [];
  install.snapshot = spot.snapshot ?? previous?.snapshot;
  if (!options.noKeys) {
    const block = install.placement.how === "insert" || install.placement.how === "replace" ? install.placement.block : undefined;
    install.keys = [...install.keys, ...mergeKeys(session, bindingsFor(job.manifest, job.place, block), { layout: target?.name })];
  }
  if (at < 0) session.record.installs.push(install);
  else session.record.installs[at] = install;
}

async function targetFor(session, jobs, options) {
  const name = shownLayout(session, options.layout);
  if (jobs.every((job) => job.place === "popup")) return name ? { name, read: name } : null;
  if (!name) throw refusal("Herdr is not running, so say which layout with --layout <name>");
  const json = session.json(layoutFile(name), null);
  if (!json) throw refusal(`there is no ${layoutFile(name)}`);
  const changes = jobs.some((job) => job.place !== "popup" && needsPlacing(session, job, json, name));
  return changes ? editableLayout(session, name, options.clone) : { name, read: name };
}

export async function add(context, names, options = {}) {
  const session = open(context);
  if (!names.length) throw refusal("name the modules to add; see \"list\"");
  const jobs = names.map((name) => request(session, name, options.place));
  jobs.forEach((job) => checkNeeds(session, job));
  const target = await targetFor(session, jobs, options);
  for (const job of jobs) installOne(session, job, target, options);
  await commit(session);
  return session.lines;
}
