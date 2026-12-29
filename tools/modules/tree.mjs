export const clone = (value) => (value === undefined ? undefined : structuredClone(value));

const kids = (node) => [...(node.children ?? []), ...(node.floating ?? [])];

export function nodes(node) {
  return [node, ...kids(node).flatMap(nodes)];
}

export function pathTo(node, match) {
  if (match(node)) return [node];
  for (const child of node.children ?? []) {
    const found = pathTo(child, match);
    if (found) return [node, ...found];
  }
  return null;
}

export const idsOf = (layout) => new Set(nodes(layout).map((node) => node.id).filter(Boolean));

export function freeId(base, taken) {
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

export function holderOf(layout, id) {
  for (const parent of nodes(layout)) {
    for (const list of [parent.children, parent.floating]) {
      const index = list?.findIndex((child) => child.id === id) ?? -1;
      if (index >= 0) return { parent, list, index };
    }
  }
  return null;
}
