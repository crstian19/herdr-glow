// The name tag under each Pokémon: which agent it is, in the words the tab bar uses.

// Same as the agents list: drop a status glyph ("✳ ", "⠋ "), keep a leading bracket or quote.
export const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

// The agent's own title when it tells something: not the program's name, a path or user@host.
export function liveTitle(a) {
  const live = clean(a.title);
  const path = /^[~/]|^[A-Za-z]:\\/.test((a.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const prog = a.program?.name;
  const telling = live && live !== a.address && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== a.program?.key;
  return telling ? live : null;
}

// The terminal's "support" or "fix" label wins (`hc label t3 support=1234`: the ticket or fix the
// agent was started for). Then a name someone gave; Herdr names a tab after its program, and that
// one gives way to the agent's live title, as the tab bar and the agents list do.
export function tagOf(a, tabs, labels = {}) {
  const l = labels[a.address];
  if (l?.support) return l.support;
  if (l?.fix) return l.fix;
  if (a.pane_name) return a.pane_name;
  const t = tabs[a.tab];
  if (t?.named && t.name !== a.program?.name) return t.name;
  return liveTitle(a) || a.space_name || a.tab_name || a.address;
}
