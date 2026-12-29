// Key commands reach every shown copy, and "Run now" waits in shared state. Both pure.

const ONCE_MS = 1000;
const EXPIRE_MS = 2 * 60 * 1000;

/** The stamp to store when this copy must act on the command, null when another copy did. */
export function claimCommand(last, command, now) {
  return last?.command === command && Math.abs(now - last.at) < ONCE_MS ? null : { command, at: now };
}

/** The waiting requests worth running: 1 per automation, and none left over from long ago. */
export function freshRequests(list, now) {
  const seen = new Set();
  return (list ?? []).filter((q) => {
    if (!q?.id || seen.has(q.id) || now - (q.at ?? 0) > EXPIRE_MS) return false;
    seen.add(q.id);
    return true;
  });
}
