// The next agent to look at: those that need you, longest waiting first, then the finished ones.

const URGENCY = ["blocked", "done"];

/** The agent after the focused one among those waiting, or null when none waits. */
export function nextWaiting(agents) {
  const waiting = URGENCY.flatMap((status) => agents.filter((a) => a.status === status).sort((a, b) => a.seq - b.seq));
  const here = waiting.findIndex((a) => a.focused);
  const next = waiting[(here + 1) % waiting.length];
  return next && !next.focused ? next : null;
}
