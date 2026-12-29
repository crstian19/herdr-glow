// The Files and Changes panels of whatever layout is on screen, found by the mod a block
// shows: in a stack or as plain blocks, under any id. Pure: it returns commands to run.

export const PANELS = ["files", "changes"];
const EDGE = 10;
const LIGHTS_W = 64;
const LIGHTS_H = 14;

export function pathTo(node, match) {
  if (!node) return null;
  if (match(node)) return [node];
  for (const child of node.children ?? []) {
    const path = pathTo(child, match);
    if (path) return [node, ...path];
  }
  return null;
}

export const showing = (mod) => (node) => node.content?.mod === mod && Boolean(node.id);

/** { files: path from the root, changes: path }, only for the panels the layout has. */
export function findPanels(root) {
  const found = PANELS.map((mod) => [mod, pathTo(root, showing(mod))]).filter(([, path]) => path);
  return Object.fromEntries(found);
}

const leaves = (node) => (node.children?.length ? node.children.flatMap(leaves) : [node]);
const onlyPanels = (node) => leaves(node).every((leaf) => PANELS.includes(leaf.content?.mod));

function onTop(stack) {
  const visible = stack.children.filter((c) => !c.hidden);
  return visible.find((c) => c.id === stack.active) ?? visible[0];
}

export function isShown(path) {
  return Boolean(path) && path.every((node, i) => !node.hidden && (path[i - 1]?.type !== "stack" || onTop(path[i - 1]) === node));
}

// What opens and closes with a panel: the biggest node around it that holds only panels.
// 2 panels side by side, not in a stack, close 1 at a time.
function drawerOf(path) {
  let top = path.length - 1;
  for (let up = top - 1; up >= 0; up--) {
    const node = path[up];
    const apart = leaves(node).length > 1 && !path.slice(up).some((n) => n.type === "stack");
    if (!onlyPanels(node) || apart) break;
    top = up;
  }
  return top;
}

function close(path) {
  const top = drawerOf(path);
  const stack = path[top - 1]?.type === "stack" ? path[top - 1] : null;
  // In a stack with other things, show one of them instead of leaving a hole.
  const other = stack?.children.find((c) => !c.hidden && c.id && !onlyPanels(c));
  if (other && stack.id) return [["layout.select", { stack: stack.id, child: other.id }]];
  return path[top].id ? [["layout.hide", { id: path[top].id }]] : [];
}

function open(path) {
  const selects = path.flatMap((node, i) => (node.type === "stack" && node.id && path[i + 1]?.id
    ? [["layout.select", { stack: node.id, child: path[i + 1].id }]] : []));
  const top = path[drawerOf(path)];
  const shows = path.filter((node) => node.id && (node.hidden || node === top));
  return [...selects, ...shows.map((node) => ["layout.show", { id: node.id }])];
}

export function toggle(panels, mod) {
  const path = panels[mod];
  if (!path) return [];
  return isShown(path) ? close(path) : open(path);
}

export const current = (panels) => PANELS.find((mod) => isShown(panels[mod])) ?? null;

/** True when the panels share 1 drawer, the only shape worth remembering per space. */
export function isDrawer(panels) {
  const paths = Object.values(panels);
  if (!paths.length) return false;
  const tops = new Set(paths.map((path) => path[drawerOf(path)]));
  return tops.size === 1 && paths.some((path) => path.slice(drawerOf(path)).some((n) => n.type === "stack"));
}

/** The commands that put the drawer back as a space left it. */
export const restore = (panels, want) => (want ? open(panels[want]) : toggle(panels, current(panels)));

/** Room to leave at the left of this bar for the macOS window buttons, when it sits under them. */
export function lightsPadding(root, path, zoom) {
  if (!root?.traffic_lights || !path) return EDGE;
  let left = 0;
  let above = 0;
  path.slice(1).forEach((node, i) => {
    const parent = path[i];
    const before = parent.children.slice(0, parent.children.indexOf(node)).filter((c) => !c.hidden);
    const px = before.reduce((sum, c) => sum + (c.size?.px ?? 0), 0);
    if (parent.type === "row") left += px;
    else if (parent.type === "column") above += px;
  });
  const [x, y] = root.traffic_lights;
  if (above >= y + LIGHTS_H) return EDGE;
  return Math.max(EDGE, (x + LIGHTS_W) / zoom - left);
}
