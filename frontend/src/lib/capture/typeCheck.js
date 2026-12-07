/**
 * Client side of check 6 (CLAUDE.md section 10.2): throttles requests to
 * /api/capture/check to one per second and turns answers into the check's
 * state.
 *
 *   true      the server agrees it is the selected type
 *   false     the server thinks it is something else
 *   null      "not checked": the server check is unavailable (stand-in active,
 *             models loading), errored or timed out. Auto-capture then needs
 *             checks 1-5 only (graceful degradation)
 *   undefined waiting: nothing recent to go on
 *
 * Answers go stale after `freshMs`, so a result for a garment that has since
 * left the frame doesn't linger.
 */
export function createTypeCheck({ intervalMs = 1000, freshMs = 2500, unavailableMs = 5000 } = {}) {
  let last = null; // { value, until }
  let lastSentAt = -Infinity;
  let inflight = false;
  let pausedUntil = -Infinity;

  return {
    /** `ready`: the frame is worth checking (light and background pass). */
    shouldSend(now, ready) {
      return ready && !inflight && now - lastSentAt >= intervalMs && now >= pausedUntil;
    },
    sent(now) {
      inflight = true;
      lastSentAt = now;
    },
    answered(match, now) {
      inflight = false;
      last = { value: Boolean(match), until: now + freshMs };
    },
    /** kind: "unavailable" (503), "rate_limited" (429), or "error" (timeout, network, other). */
    failed(kind, now) {
      inflight = false;
      if (kind === "rate_limited") return;
      if (kind === "unavailable") {
        // Don't ask again for a while; stay "not checked" across the pause.
        pausedUntil = now + unavailableMs;
        last = { value: null, until: now + unavailableMs + freshMs };
        return;
      }
      last = { value: null, until: now + freshMs };
    },
    value(now) {
      if (!last || now > last.until) return undefined;
      return last.value;
    },
  };
}

/** Map an apiRequest error to a failure kind. */
export function failureKind(err) {
  if (err?.status === 503) return "unavailable";
  if (err?.status === 429) return "rate_limited";
  return "error";
}
