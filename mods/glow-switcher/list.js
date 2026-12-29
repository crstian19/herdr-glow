// The switcher's rows: open agents, the ones that need you first, filtered by what you type.

const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };

export const STATUS = {
  blocked: "needs you",
  done: "finished",
  working: "working",
  idle: "idle",
};

/** `nameOf(agent)` gives the text of its tab. */
export function rows(agents, filter, nameOf) {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  return agents
    .map((agent) => ({ agent, name: nameOf(agent), space: agent.space_name || "" }))
    .filter(({ agent, name, space }) => {
      const text = [name, agent.title, space, agent.program?.name, STATUS[agent.status]].join(" ").toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => (RANK[b.agent.status] ?? 0) - (RANK[a.agent.status] ?? 0) || b.agent.seq - a.agent.seq);
}

/** A lone digit typed in an empty box picks that row; anything else is a filter. */
export function digitPick(before, now, count) {
  if (before !== "" || !/^[1-9]$/.test(now)) return null;
  const index = Number(now) - 1;
  return index < count ? index : null;
}
