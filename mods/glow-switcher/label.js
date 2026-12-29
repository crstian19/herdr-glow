// copied from shared/label.js: edit it there, then run node tools/shared.mjs
// A tab's label. Herdr names a tab after the agent started in it ("Codex", "omp"); that
// name follows the agent's live title while it runs, and its last title once it ends (else
// the terminal's folder). A name the person gave stays.

// Same as the agents mod: drops a status glyph, keeps a leading bracket or quote.
export const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

// Names and keys of the agents people start ("Codex" and "codex", "oh-my-pi" and "omp").
export function agentNames(lists) {
  const out = new Set();
  for (const p of lists.flatMap((list) => list ?? [])) {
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

// Herdr keeps an agent's program on a pane after the agent is killed. herdr-core's own view
// of that terminal (terminals()) then has a program that is not an agent (the shell): those
// terminals read as ended. Without that information, or for an agent reporting no status,
// the agent stays live.
export function endedAgents(terms) {
  const out = new Set();
  for (const t of terms ?? []) {
    if (t?.address && t.program && t.program.agent === false) out.add(t.address);
  }
  return out;
}

const isLiveAgent = (lead, ended) => Boolean(lead?.program?.agent && !ended.has(lead.terminal));

const usable = (remembered) => typeof remembered === "string" && remembered !== "";

// A remembered title stands for an ended agent: shown over a shell or the dead agent's pane,
// never over another program the person started there (htop shows htop).
const showsRemembered = (lead) => !lead || lead.program?.shell || lead.program?.agent;

const isAuto = (tab, prog, names) => !tab.named || tab.name === prog || names.has(tab.name.toLowerCase());

export function label(tab, lead, names = new Set(), remembered = null, ended = new Set()) {
  const prog = lead?.program?.name;
  const unnamed = prog ?? "Terminal";
  const base = tab.named ? tab.name : unnamed;
  if (!isAuto(tab, prog, names)) return base;
  if (isLiveAgent(lead, ended)) return agentTitle(lead) ?? base;
  if (usable(remembered) && showsRemembered(lead)) return remembered;
  if (!tab.named) return base;
  return folderOf(lead) ?? unnamed;
}

// The pane a tab is labelled after: a live agent, else any agent, else its first pane.
export function leadOf(tabId, panes, ended = new Set()) {
  const own = panes.filter((p) => p.tab === tabId);
  return own.find((p) => isLiveAgent(p, ended)) ?? own.find((p) => p.program?.agent) ?? own[0];
}

export const MAX_REMEMBERED = 300;

// The last telling title of each auto-named tab's live agent, across every space, so a tab
// can show it once the agent ends. Tabs missing from spaces() are kept (a restart or an
// offline machine hides them for a while); the oldest entries go past MAX_REMEMBERED.
// Returns the same object when nothing changed, so the caller saves only on change.
export function remember(memory, spaces, panes, names = new Set(), ended = new Set()) {
  let next = memory;
  for (const tab of (spaces ?? []).flatMap((space) => space.tabs ?? [])) {
    const lead = leadOf(tab.id, panes, ended);
    const title = isLiveAgent(lead, ended) && isAuto(tab, lead.program.name, names) ? agentTitle(lead) : null;
    if (!title || next[tab.id] === title) continue;
    if (next === memory) next = { ...memory };
    delete next[tab.id];
    next[tab.id] = title;
  }
  const ids = Object.keys(next);
  if (ids.length > MAX_REMEMBERED) {
    next = Object.fromEntries(ids.slice(-MAX_REMEMBERED).map((id) => [id, next[id]]));
  }
  return next;
}

// Saved titles from localStorage, keeping only non-empty strings.
export function loadTitles(raw) {
  let parsed;
  try { parsed = JSON.parse(raw ?? "{}"); } catch { return {}; }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  return Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === "string" && v));
}
