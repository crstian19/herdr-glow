// The column this list lives in, wherever the layout put it: the first node on the way
// from the root that shares a row with others. Its width decides between list and rail.

export const RAIL_BELOW = 160;

function pathTo(node, match) {
  if (!node) return null;
  if (match(node)) return [node];
  for (const child of node.children ?? []) {
    const path = pathTo(child, match);
    if (path) return [node, ...path];
  }
  return null;
}

export function ownColumn(root, block) {
  const path = (block && pathTo(root, (n) => n.id === block)) || pathTo(root, (n) => n.content?.mod === "glow-agents");
  return path?.find((_node, i) => path[i - 1]?.type === "row") ?? null;
}

/** The layout's width of the column when it has one, else what was measured. */
export function isRail(column, measured) {
  const px = column?.size?.px;
  if (px != null) return px < RAIL_BELOW;
  return measured > 0 && measured < RAIL_BELOW;
}
