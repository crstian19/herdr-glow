// The next agent to look at: those that need you, longest waiting first, then the finished ones.

const URGENCY = ["blocked", "done"];
// An agent that waits again later has a new seq, so it counts as not visited.
const visit = (agent) => `${agent.address}@${agent.seq}`;

/** `visited` is what the last call returned. Looking at a finished agent makes it idle, so the
 *  round is remembered here, not read from where you are. `next` is null when none waits. */
export function nextWaiting(agents, visited = []) {
  const waiting = URGENCY.flatMap((status) => agents.filter((a) => a.status === status).sort((a, b) => a.seq - b.seq));
  const others = waiting.filter((a) => !a.focused);
  const fresh = others.find((a) => !visited.includes(visit(a)));
  const next = fresh ?? others[0] ?? null;
  const here = waiting.filter((a) => a.focused).map(visit);
  return { next, visited: next ? [...(fresh ? visited : []), ...here, visit(next)] : [] };
}
