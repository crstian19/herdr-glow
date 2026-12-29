// Who runs the automations. Every shown copy calls beat() every BEAT_MS; the shared lease
// lets only 1 of them hold the engine. Pure: the caller reads and writes shared state.

export const BEAT_MS = 2000;
export const LEASE_MS = 15000; // the holder renews this often
export const STALE_MS = 45000; // a lease older than this is free
const GAP_MS = 10000; // a longer pause between beats means sleep or a clock change

// The distance, not the sign: a clock set back would keep a dead lease fresh for hours.
export const alive = (lease, now) => !!lease && !lease.released && Math.abs(now - (lease.at ?? 0)) <= STALE_MS;

export const idle = () => ({ holding: false, claimed: false, since: null, leaseAt: 0, lastBeat: null });

/**
 * One beat of copy `me`. Returns { state, write, action }: `write` is the lease to store (or
 * null), `action` is "wait", "boot" (start an engine, missed times count from state.since),
 * "run" or "stop" (another copy took over).
 */
export function beat(state, lease, me, now) {
  const woke = state.lastBeat != null && (now < state.lastBeat || now - state.lastBeat > GAP_MS);
  const next = { ...state, lastBeat: now };
  const mine = { copy: me.copy, kind: me.kind, at: now };
  const take = (action) => ({ state: { ...next, holding: true, claimed: false, leaseAt: now }, write: mine, action });
  const wait = (action = "wait") => ({ state: { ...next, holding: false, claimed: false }, write: null, action });

  if (state.holding) {
    if (lease && lease.copy !== me.copy) return wait("stop");
    const due = woke || !lease || lease.released || now - state.leaseAt >= LEASE_MS || now < state.leaseAt;
    return due ? take("run") : { state: next, write: null, action: "run" };
  }
  // The second beat after a claim: still ours, so no other copy claimed at the same time.
  if (state.claimed) return lease?.copy === me.copy ? take("boot") : wait();
  // After a sleep every lease looks stale: the holder gets 1 beat to renew it first.
  if (alive(lease, now) || (woke && lease && !lease.released)) return wait();
  const since = lease?.at ? Math.min(lease.at, now) : null;
  return { state: { ...next, claimed: true, since }, write: mine, action: "wait" };
}

/** The lease a closing holder leaves: free at once, and still says when a runner last lived. */
export const release = (lease, me, now) => (lease?.copy === me.copy ? { ...lease, at: now, released: true } : null);
