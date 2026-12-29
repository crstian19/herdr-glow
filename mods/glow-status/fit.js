// Only a block in a row may take the width of its content: in a column, the same resize
// would set its height.

function parentOf(node, id) {
  for (const child of node?.children ?? []) {
    if (child.id === id) return node;
    const found = parentOf(child, id);
    if (found) return found;
  }
  return null;
}

export function sizedByWidth(root, block) {
  const type = parentOf(root, block)?.type;
  return type !== "column" && type !== "stack";
}
