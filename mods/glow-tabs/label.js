// A tab's label. Herdr names a tab after the agent started in it ("Codex", "omp"); that
// name follows the agent's live title while it runs, and the terminal's folder once it ends.
// A name the person gave stays.

// Same as the agents mod: drops a status glyph, keeps a leading bracket or quote.
export const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

// Names and keys of the agents people start ("Claude Code" and "claude", "oh-my-pi" and "omp").
export function agentNames(lists) {
  const out = new Set();
  for (const list of lists) for (const p of list ?? []) {
    if (p?.name) out.add(p.name.toLowerCase());
    if (p?.key) out.add(p.key.toLowerCase());
  }
  return out;
}

const isPath = (title) => /^[~/]|^[A-Za-z]:\\/.test((title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
const lastPart = (path) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || path;

function agentTitle(lead) {
  const prog = lead.program?.name;
  const live = clean(lead.title);
  const telling = live && live !== lead.terminal && live !== prog && !isPath(lead.title) && !live.includes("@") && live.toLowerCase() !== lead.program?.key;
  return telling ? live : null;
}

function folderOf(lead) {
  if (lead?.cwd) return lastPart(lead.cwd);
  return null;
}

export function label(tab, lead, names = new Set()) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : prog ?? "Terminal";
  const auto = !tab.named || tab.name === prog || names.has(tab.name.toLowerCase());
  if (!auto) return base;
  if (lead?.program?.agent) return agentTitle(lead) ?? base;
  if (!tab.named) return base;
  return folderOf(lead) ?? prog ?? "Terminal";
}
