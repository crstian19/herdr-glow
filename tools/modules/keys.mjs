import { isDeepStrictEqual } from "node:util";

const GLOBAL = "global";

export const normalKey = (key) => {
  const parts = key.toLowerCase().split(/-(?=.)/);
  return [...parts.slice(0, -1).sort(), parts.at(-1)].join("-");
};

const fill = (action, block) => {
  if (typeof action === "string") return action.replaceAll("{block}", block ?? "{block}");
  if (!action || typeof action !== "object") return action;
  return Object.fromEntries(Object.entries(action).map(([key, value]) => [key, fill(value, block)]));
};

const isAction = (value) => typeof value === "string" || typeof value?.command === "string";

export function bindingsFor(manifest, place, block) {
  const out = {};
  for (const [key, value] of Object.entries(manifest.keys ?? {})) {
    const action = isAction(value) ? value : value[place];
    if (!action || (!block && JSON.stringify(action).includes("{block}"))) continue;
    out[key] = fill(action, block);
  }
  return out;
}

function boundIn(keys, sections, key) {
  for (const section of sections) {
    const found = Object.entries(keys[section] ?? {}).find(([other]) => normalKey(other) === normalKey(key));
    if (found) return { section, key: found[0], action: found[1] };
  }
  return null;
}

export function addKeys(keys, bindings, { into = GLOBAL, layout }) {
  const next = structuredClone(keys);
  const sections = [...new Set([into, GLOBAL, ...(layout ? [`layout:${layout}`] : [])])];
  const added = [], conflicts = [];
  for (const [key, action] of Object.entries(bindings)) {
    const bound = boundIn(next, sections, key);
    if (!bound) {
      next[into] ??= {};
      next[into][key] = action;
      added.push({ section: into, key, action });
    } else if (!isDeepStrictEqual(bound.action, action)) {
      conflicts.push({ key, action, section: bound.section, existing: bound.action, into });
    }
  }
  return { keys: next, added, conflicts };
}

export function removeKeys(keys, added) {
  const next = structuredClone(keys);
  const changed = [];
  for (const { section, key, action } of added) {
    if (!Object.hasOwn(next[section] ?? {}, key)) continue;
    if (!isDeepStrictEqual(next[section][key], action)) {
      changed.push(key);
      continue;
    }
    delete next[section][key];
    if (!Object.keys(next[section]).length) delete next[section];
  }
  return { keys: next, changed };
}
