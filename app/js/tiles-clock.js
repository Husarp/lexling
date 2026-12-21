// A live turn segment runs only while its mover can act. Persist elapsed time, never a clock reading.
const validTime = value => Number.isFinite(value) && value >= 0 ? value : 0;

export function activeTurnClock(initial = 0, now = () => performance.now()) {
  let total = validTime(initial), since = null;
  const elapsed = () => total + (since === null ? 0 : Math.max(0, now() - since));
  return {
    elapsed,
    running(on) {
      if (on && since === null) since = now();
      else if (!on && since !== null) { total = elapsed(); since = null; }
    },
    reset(ms = 0) { total = validTime(ms); since = null; },
  };
}

export const CLOCK_HANDOVER_WAIT_MS = 4000;
const RELAY_CLOCK_GRACE_MS = 2000;

// The host's own observation bounds a peer's elapsed report. A short allowance absorbs the
// time it takes a ready signal or move to arrive over the relay.
export function approvedTurnTime(observed, claimed, wait = 0) {
  const lower = Math.max(0, observed - RELAY_CLOCK_GRACE_MS);
  const upper = observed + RELAY_CLOCK_GRACE_MS + Math.min(CLOCK_HANDOVER_WAIT_MS, validTime(wait));
  return Math.round(Math.max(lower, Math.min(validTime(claimed), upper)));
}

export function remainingTime(limit, used) {
  return Math.max(0, limit - used);
}
