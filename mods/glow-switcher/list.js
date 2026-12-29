// The switcher's rows: open agents, the ones that need you first, filtered by what you type.

const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };

export const STATUS = {
  blocked: "needs you",
  done: "finished",
  working: "working",
  idle: "idle",
};

const urgentFirst = (a, b) => (RANK[b.status] ?? 0) - (RANK[a.status] ?? 0) || b.seq - a.seq;

/** The agents' addresses in the order the list opens with. It keeps that order while it's open:
 *  a row that moved as an agent changed state would put another one under your finger. */
export const openingOrder = (agents) => [...agents].sort(urgentFirst).map((agent) => agent.address);

/** `nameOf(agent)` gives the text of its tab. An agent started since goes last. */
export function rows(agents, filter, nameOf, order) {
  const place = new Map(order.map((address, i) => [address, i]));
  const at = ({ agent }) => place.get(agent.address) ?? order.length;
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  return agents
    .map((agent) => ({ agent, name: nameOf(agent), space: agent.space_name || "" }))
    .filter(({ agent, name, space }) => {
      const text = [name, agent.title, space, agent.program?.name, STATUS[agent.status]].join(" ").toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => at(a) - at(b));
}

/** A lone digit typed in an empty box picks that row; anything else is a filter. */
export function digitPick(before, now, count) {
  if (before !== "" || !/^[1-9]$/.test(now)) return null;
  const index = Number(now) - 1;
  return index < count ? index : null;
}
