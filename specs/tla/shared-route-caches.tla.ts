/**
 * Formal model of cross-route shared caches in Next.js server bundles — POST-FIX:
 *   - `src/lib/api-integrations/monkeytype.ts` (`profileCache` read by `/` and `/stats`)
 *   - `src/app/_components/home/data/loaders.ts` (`nowPlayingCache` read by `/`, `/stats`, `/spotify`)
 *
 * POST-FIX: Both caches live in `processGlobal(...)`, so separate Next.js route server
 * chunks in the same Node process share the exact same `StaleCache` instance.
 *
 * Invariants:
 *   1. NoDuplicateUpstreamFetches: Concurrent requests across Chunk A (`/`) and Chunk B
 *      (`/stats` or `/spotify`) for the same cold key coalesce into at most 1 upstream fetch.
 *   2. CrossChunkPeekSeesPopulatedCache: Once Chunk A populates the cache with a fresh
 *      value, a peek/read from Chunk B in the same process always observes that cached value.
 */

export let sharedCache: 'empty' | 'v1' = 'empty';
export let sharedInFlight = false;
export let upstreamCalls = 0;
export let chunkBPeekMissedAfterPopulated = false;
export let reqAState: 'idle' | 'waiting' | 'done' = 'idle';
export let reqBState: 'idle' | 'waiting' | 'done' = 'idle';

export function chunkAStartOrJoinFetch() {
  if (reqAState !== 'idle') return;
  if (sharedCache === 'v1') {
    reqAState = 'done';
    return;
  }
  if (!sharedInFlight) {
    sharedInFlight = true;
    upstreamCalls += 1;
  }
  reqAState = 'waiting';
}

export function chunkBStartOrJoinFetch() {
  if (reqBState !== 'idle') return;
  if (sharedCache === 'v1') {
    reqBState = 'done';
    return;
  }
  if (!sharedInFlight) {
    sharedInFlight = true;
    upstreamCalls += 1;
  }
  reqBState = 'waiting';
}

export function sharedFetchCompletes() {
  if (!sharedInFlight) return;
  sharedInFlight = false;
  sharedCache = 'v1';
  if (reqAState === 'waiting') reqAState = 'done';
  if (reqBState === 'waiting') reqBState = 'done';
}

export function chunkBPeekAfterHomePopulated() {
  if (sharedCache !== 'v1' || chunkBPeekMissedAfterPopulated) return;
  // Both chunks read `sharedCache` from `processGlobal(...)`.
  const observed: 'empty' | 'v1' = sharedCache;
  if (observed !== 'v1') {
    chunkBPeekMissedAfterPopulated = true;
  }
}

export const invariant = () => upstreamCalls <= 1 && !chunkBPeekMissedAfterPopulated;
