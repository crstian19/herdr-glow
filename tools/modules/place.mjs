import { isDeepStrictEqual } from "node:util";
import { REPLACED, isPanes, showsAgents, thinBar } from "./anchors.mjs";
import { clone, freeId, idsOf, nodes, pathTo } from "./tree.mjs";

const NOT_MOVED = new Set(["id", "type", "content", "children"]);
const SIZING = ["size", "min", "max"];
const NEW_ROW_PX = 28;
export const HEADER_DEFAULTS = { height: 30, position: "top", reveal: "always" };

export const refusal = (message) => Object.assign(new Error(message), { refused: true });

const takenIds = (state) => new Set([...idsOf(state.layout), ...state.containers.map((c) => c.id)]);

const contentFor = (name, spec, block) => {
  const props = { ...clone(spec.props), ...(block ? { block } : {}) };
  return { mod: name, ...(Object.keys(props).length ? { props } : {}) };
};

const extrasOf = ({ props: _props, ...rest }) => clone(rest);

function newBlock(state, job) {
  const id = freeId(job.name, takenIds(state));
  return { id, type: "block", ...extrasOf(job.spec), content: contentFor(job.name, job.spec, id) };
}

function panesPath(state) {
  const path = pathTo(state.layout, isPanes);
  if (!path) throw refusal("this layout has no block that shows the terminals (\"tab\": \"active\")");
  return path;
}

function wrap(state, path, type, job) {
  const target = path.at(-1), parent = path.at(-2);
  const id = freeId(`${job.name}-${type}`, takenIds(state));
  const moved = Object.keys(target).filter((key) => (parent ? SIZING.includes(key) : !NOT_MOVED.has(key)));
  const inner = { ...target };
  const wrapper = { id, type };
  for (const key of moved) {
    wrapper[key] = inner[key];
    delete inner[key];
  }
  wrapper.children = [inner];
  replaceNode(state, parent, target, wrapper);
  for (const entry of state.containers) {
    if (target.id && entry.child === target.id) entry.child = id;
  }
  state.containers.push({ id, kind: "wrap", child: target.id ?? null, moved });
  return wrapper;
}

function replaceNode(state, parent, target, next) {
  if (!parent) {
    state.layout = next;
    return;
  }
  parent.children[parent.children.indexOf(target)] = next;
  if (parent.type === "stack" && parent.active === target.id) parent.active = next.id;
}

function side(state, job) {
  const path = panesPath(state);
  const parent = path.at(-2);
  const block = newBlock(state, job);
  if (parent?.type === "row") parent.children.splice(parent.children.indexOf(path.at(-1)) + 1, 0, block);
  else wrap(state, path, "row", job).children.push(block);
  return block;
}

function left(state, job) {
  const block = newBlock(state, job);
  const path = pathTo(state.layout, showsAgents);
  const column = path?.slice(0, -1).findLast((node) => node.type === "column");
  if (column) column.children.push(block);
  else if (state.layout.type === "row") state.layout.children.unshift(block);
  else wrap(state, [state.layout], "row", job).children.unshift(block);
  return block;
}

function strip(state, job, above) {
  const path = panesPath(state);
  const at = path.slice(0, -1).findLastIndex((node) => node.type === "column");
  const block = newBlock(state, job);
  if (at < 0) {
    const column = wrap(state, path, "column", job);
    column.children.splice(above ? 0 : 1, 0, block);
    return block;
  }
  const column = path[at];
  column.children.splice(column.children.indexOf(path[at + 1]) + (above ? 0 : 1), 0, block);
  return block;
}

function newStatusRow(state, job) {
  const path = pathTo(state.layout, isPanes);
  let column = path?.slice(0, -1).find((node) => node.type === "column");
  if (!column && state.layout.type === "column") column = state.layout;
  column ??= wrap(state, [state.layout], "column", job);
  const id = freeId(`${job.name}-status-row`, takenIds(state));
  const row = { id, type: "row", size: { px: NEW_ROW_PX }, resizable: false, children: [] };
  column.children.push(row);
  state.containers.push({ id, kind: "new" });
  return row;
}

function status(state, job) {
  const block = newBlock(state, job);
  let bar = thinBar(state.layout);
  if (bar?.type === "block") bar = wrap(state, pathTo(state.layout, (node) => node === bar), "row", job);
  bar ??= newStatusRow(state, job);
  bar.children.push(block);
  return block;
}

const INSERT = {
  side,
  left,
  status,
  bottom: (state, job) => strip(state, job, false),
  top: (state, job) => strip(state, job, true),
};

const keep = (object, keys) => Object.fromEntries(keys.map((key) => [key, Object.hasOwn(object, key) ? { was: clone(object[key]) } : {}]));

function replace(state, job) {
  const { match, what } = REPLACED[job.place];
  const target = nodes(state.layout).find(match);
  if (!target) throw refusal(`this layout has no block that shows the ${what}`);
  const addedId = !target.id;
  if (addedId) target.id = freeId(job.name, takenIds(state));
  const extras = extrasOf(job.spec);
  const previous = keep(target, ["content", ...Object.keys(extras)]);
  Object.assign(target, extras, { content: contentFor(job.name, job.spec, target.id) });
  return { how: "replace", block: target.id, previous, addedId };
}

function header(state, job) {
  const target = nodes(state.layout).find(isPanes);
  if (!target) throw refusal("this layout has no block that shows the terminals (\"tab\": \"active\")");
  const content = contentFor(job.name, job.spec);
  const placement = { how: "header", block: target.id, addedPane: !target.content.pane };
  target.content.pane ??= {};
  const current = target.content.pane.header;
  if (current) {
    placement.previous = keep(current, ["content"]);
    current.content = content;
  } else {
    target.content.pane.header = { content, ...HEADER_DEFAULTS };
  }
  return placement;
}

function toast(state, job) {
  const previous = keep(state.layout, ["toast"]);
  state.layout.toast = job.name;
  return { how: "toast", previous };
}

const selectors = (manifest) => new Set(Object.values(manifest.places).flatMap((spec) => Object.keys(spec.props ?? {})));

function shownAs(node, job, claimed) {
  if (node.content?.mod !== job.name || claimed.has(node.id)) return false;
  const wanted = job.manifest.places[job.place].props;
  return [...selectors(job.manifest)].every((key) => isDeepStrictEqual(node.content.props?.[key], wanted?.[key]));
}

export function alreadyShown(layout, job, claimed = new Set()) {
  if (job.place === "toast") return layout.toast === job.name;
  const all = nodes(layout);
  if (job.place === "header") return all.some((node) => node.content?.pane?.header?.content?.mod === job.name);
  return all.some((node) => shownAs(node, job, claimed));
}

export function place(layout, containers, request) {
  const spec = request.manifest.places[request.place];
  const job = { ...request, spec };
  const state = { layout: clone(layout), containers: clone(containers) };
  let placement;
  if (job.place === "toast") placement = toast(state, job);
  else if (job.place === "header") placement = header(state, job);
  else if (REPLACED[job.place]) placement = replace(state, job);
  else placement = { how: "insert", block: INSERT[job.place](state, job).id };
  return { ...state, placement };
}
