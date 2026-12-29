import { clone, holderOf, nodes } from "./tree.mjs";
import { isPanes } from "./anchors.mjs";
import { HEADER_DEFAULTS } from "./place.mjs";
import { isDeepStrictEqual } from "node:util";

const giveBack = (object, saved) => {
  for (const [key, value] of Object.entries(saved)) {
    if (Object.hasOwn(value, "was")) object[key] = clone(value.was);
    else delete object[key];
  }
};

function takeOut(state, name, { block }) {
  const holder = holderOf(state.layout, block);
  if (!holder || holder.list[holder.index].content?.mod !== name) return false;
  holder.list.splice(holder.index, 1);
  return true;
}

function putBack(state, name, placement) {
  const target = nodes(state.layout).find((node) => node.id === placement.block);
  if (target?.content?.mod !== name) return false;
  giveBack(target, placement.previous);
  if (placement.addedId) delete target.id;
  return true;
}

function restoreHeader(state, name, placement) {
  const panes = nodes(state.layout).filter(isPanes);
  const target = panes.find((node) => node.content.pane?.header?.content?.mod === name);
  if (!target) return false;
  const { pane } = target.content;
  if (placement.previous) {
    giveBack(pane.header, placement.previous);
    return true;
  }
  const { content: _content, ...rest } = pane.header;
  if (isDeepStrictEqual(rest, HEADER_DEFAULTS)) delete pane.header;
  else delete pane.header.content;
  if (placement.addedPane && !Object.keys(pane).length) delete target.content.pane;
  return true;
}

function restoreToast(state, name, placement) {
  if (state.layout.toast !== name) return false;
  giveBack(state.layout, placement.previous);
  return true;
}

const UNDO = { insert: takeOut, replace: putBack, header: restoreHeader, toast: restoreToast };

function unwrap(state, entry, wrapper) {
  const only = wrapper.children[0];
  for (const key of entry.moved) {
    if (Object.hasOwn(wrapper, key)) only[key] = wrapper[key];
  }
  const holder = holderOf(state.layout, wrapper.id);
  if (holder) {
    holder.list[holder.index] = only;
    if (holder.parent.active === wrapper.id) holder.parent.active = only.id;
  } else {
    state.layout = only;
  }
  for (const other of state.containers) {
    if (other.child === wrapper.id) other.child = only.id ?? null;
    if (only.id && other.id === only.id && other.kind === "wrap") other.moved = [...new Set([...other.moved, ...entry.moved])];
  }
}

function pruneOne(state) {
  for (const entry of state.containers) {
    const node = nodes(state.layout).find((n) => n.id === entry.id);
    const children = node?.children ?? [];
    const holder = node && !children.length ? holderOf(state.layout, node.id) : null;
    if (holder) holder.list.splice(holder.index, 1);
    else if (entry.kind === "wrap" && children.length === 1 && (children[0].id ?? null) === entry.child) unwrap(state, entry, node);
    else if (node) continue;
    state.containers = state.containers.filter((other) => other !== entry);
    return true;
  }
  return false;
}

export function unplace(layout, containers, name, placement) {
  const state = { layout: clone(layout), containers: clone(containers) };
  const changed = UNDO[placement.how](state, name, placement);
  let pruned = changed;
  while (pruned) pruned = pruneOne(state);
  return { ...state, changed };
}

export function forget(installs, gone) {
  for (const other of installs) {
    if (other.layout === gone.layout) other.placement = inheritPrevious(other.placement, gone.placement, gone.module);
  }
}

function inheritPrevious(placement, gone, name) {
  const under = placement.previous?.content?.was?.mod ?? placement.previous?.toast?.was;
  if (placement.how !== gone.how || under !== name) return placement;
  if (gone.previous) return { ...placement, previous: { ...placement.previous, ...clone(gone.previous) } };
  const { previous: _previous, ...rest } = placement;
  return { ...rest, addedPane: gone.addedPane };
}
