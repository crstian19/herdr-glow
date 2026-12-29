const THIN_PX = 40;
const LINE_PX = 20; // Under this it is a margin: no line of text fits.

const modOf = (node) => node.content?.mod;

export const isPanes = (node) => node.content?.tab === "active";

const TAB_BARS = new Set(["tabs", "terminals-bar"]);

const isTabsBar = (node) => TAB_BARS.has(modOf(node)) || modOf(node)?.endsWith("-tabs");

const isAgentList = (node) => {
  const mod = modOf(node);
  if (!mod || mod === "pokemon-agents") return false;
  return mod === "agents" || mod.endsWith("-agents") || node.content.props?.part === "agents";
};

export const REPLACED = {
  tabs: { match: isTabsBar, what: "tab bar" },
  agents: { match: isAgentList, what: "agent list" },
};

export const showsAgents = isAgentList;

export function isThin(node) {
  const px = node.size?.px;
  return !node.hidden && !isPanes(node) && px >= LINE_PX && px <= THIN_PX && (node.type === "row" || node.type === "block");
}

export function thinBar(node) {
  if (isThin(node)) return node;
  const shown = (node.children ?? []).filter((child) => !child.hidden);
  if (node.type === "column") return shown.length ? thinBar(shown.at(-1)) : null;
  if (node.type !== "row") return null;
  const work = shown.find(holdsPanes);
  return work ? thinBar(work) : null;
}

function holdsPanes(node) {
  return isPanes(node) || (node.children ?? []).some(holdsPanes);
}
