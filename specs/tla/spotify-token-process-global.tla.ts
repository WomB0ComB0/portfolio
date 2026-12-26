/**
 * Formal model of Spotify OAuth access-token cache across Next.js route server chunks — POST-FIX:
 *   `src/lib/api-integrations/spotify.ts`
 *
 * Four route server chunks (`/`, `/stats`, `/spotify`, `/api/v1/*`) import `spotify.ts`.
 * POST-FIX: `{ cachedToken, pendingToken, tokenGeneration }` live in `processGlobal('spotify.access-token.v1', ...)`,
 * so all Next.js server chunks in the same Node process share one token store:
 *   1. Concurrent cold requests across Chunk A and Chunk B coalesce onto a single in-flight
 *      POST to `accounts.spotify.com/api/token`.
 *   2. When Chunk A receives HTTP 401 and calls `forgetRejectedToken` / `forgetSpotifyAccessToken`,
 *      the shared cache is cleared and `tokenGeneration` is bumped so Chunk B never serves the
 *      revoked `v1` token and no detached refresh can overwrite the cache with `v1`.
 *
 * Invariants:
 *   1. NoDuplicateColdRefresh: Cold concurrent callers across chunks trigger at most 1 refresh.
 *   2. NoStaleRevokedTokenAcrossChunks: Once a token is revoked and forgotten by Chunk A,
 *      Chunk B never observes or serves that revoked token.
 */

export let sharedCache: 'empty' | 'v1' | 'v2' = 'empty';
export let sharedInFlight = false;
export let inFlightGen = 0;
export let tokenGeneration = 0;
export let tokenRevoked = false;
export let coldRefreshCount = 0;
export let chunkBServedRevoked = false;
export let reqA: 'idle' | 'waiting' | 'done' = 'idle';
export let reqB: 'idle' | 'waiting' | 'done' = 'idle';

export function chunkAStartRefresh() {
  if (reqA !== 'idle') return;
  if (sharedCache === 'v1' && !tokenRevoked) {
    reqA = 'done';
    return;
  }
  if (!sharedInFlight) {
    sharedInFlight = true;
    inFlightGen = tokenGeneration;
    if (!tokenRevoked) {
      coldRefreshCount += 1;
    }
  }
  reqA = 'waiting';
}

export function chunkBStartRefresh() {
  if (reqB !== 'idle') return;
  if (sharedCache === 'v1' && !tokenRevoked) {
    reqB = 'done';
    return;
  }
  // POST-FIX: Chunk B joins the processGlobal shared in-flight refresh.
  if (!sharedInFlight) {
    sharedInFlight = true;
    inFlightGen = tokenGeneration;
    if (!tokenRevoked) {
      coldRefreshCount += 1;
    }
  }
  reqB = 'waiting';
}

export function sharedRefreshCompletes() {
  if (!sharedInFlight) return;
  sharedInFlight = false;
  if (inFlightGen === tokenGeneration) {
    sharedCache = tokenRevoked ? 'v2' : 'v1';
  }
  if (reqA === 'waiting') reqA = 'done';
  if (reqB === 'waiting') reqB = 'done';
}

export function chunkAGets401AndForgets() {
  if (sharedCache !== 'v1' || tokenRevoked) return;
  tokenRevoked = true;
  // POST-FIX: Clears the shared processGlobal token store and bumps tokenGeneration.
  tokenGeneration += 1;
  sharedCache = 'empty';
  sharedInFlight = false;
}

export function chunkBUsesCachedTokenAfterRevocation() {
  if (!tokenRevoked) return;
  if (sharedCache === 'v1') {
    chunkBServedRevoked = true;
  }
}

export const invariant = () => coldRefreshCount <= 1 && !chunkBServedRevoked;
