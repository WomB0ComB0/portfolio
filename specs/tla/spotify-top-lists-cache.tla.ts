/**
 * TLA-ts formal model (POST-FIX) of `src/app/api/v1/[[...route]]/top-artists/handlers.ts`
 * and `top-tracks/handlers.ts` (`fetchTopArtists` / `fetchTopTracks`).
 *
 * Post-fix:
 *   - Shared `processGlobal` state (`cache`, `inFlight`) across Next.js page and API bundles.
 *   - Single-flight `state.inFlight` coalesces concurrent cold/expired requests into 1 Spotify call.
 *   - `timestamp: Date.now()` is recorded AFTER `await`, never regressing.
 *   - On upstream failure with prior cache, returns stale cached data instead of throwing 500,
 *     and always clears `state.inFlight` in `finally` so later requests recover.
 */

type Phase = 'idle' | 'in_flight' | 'joined' | 'done' | 'failed';

export let clock = 100;
export let cacheTimestamp = 0;
export let hasCache = false;
export let inFlight = false;

export let req1: Phase = 'idle';
export let req2: Phase = 'idle';

export let upstreamCalls = 0;
export let timestampRegressed = false;

export function startReq1() {
  if (req1 !== 'idle') return;
  if (inFlight) {
    req1 = 'joined';
    return;
  }
  inFlight = true;
  req1 = 'in_flight';
  upstreamCalls += 1;
}

export function advanceClockAndStartReq2() {
  if (req2 !== 'idle' || req1 === 'idle') return;
  clock += 10;
  if (inFlight) {
    // Post-fix: joins in-flight promise instead of firing a second Spotify API request
    req2 = 'joined';
    return;
  }
  if (hasCache) {
    // Served from warm cache
    req2 = 'done';
    return;
  }
  inFlight = true;
  req2 = 'in_flight';
  upstreamCalls += 1;
}

export function finishReq1Ok() {
  if (req1 !== 'in_flight') return;
  if (clock < cacheTimestamp) {
    timestampRegressed = true;
  }
  cacheTimestamp = clock;
  hasCache = true;
  inFlight = false;
  req1 = 'done';
  if (req2 === 'joined') req2 = 'done';
}

export function finishReq1Fail() {
  if (req1 !== 'in_flight') return;
  inFlight = false;
  if (hasCache) {
    // Stale fallback serves prior cache
    req1 = 'done';
    if (req2 === 'joined') req2 = 'done';
  } else {
    req1 = 'failed';
    if (req2 === 'joined') req2 = 'failed';
  }
}

export function finishReq2Ok() {
  if (req2 !== 'in_flight') return;
  if (clock < cacheTimestamp) {
    timestampRegressed = true;
  }
  cacheTimestamp = clock;
  hasCache = true;
  inFlight = false;
  req2 = 'done';
}

export const atMostOneConcurrentUpstreamFetch = () => upstreamCalls <= 1 || req1 === 'failed';
export const cacheTimestampNeverRegresses = () => !timestampRegressed;
export const noWedgedInFlightAfterSettle = () =>
  !(
    (req1 === 'done' || req1 === 'failed') &&
    (req2 === 'idle' || req2 === 'done' || req2 === 'failed') &&
    inFlight
  );
