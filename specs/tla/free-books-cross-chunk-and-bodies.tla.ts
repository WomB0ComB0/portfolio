/**
 * Formal model of `src/lib/free-books/loader.ts`, `src/lib/free-books/manifest-store.ts`,
 * and `src/app/api/v1/[[...route]]/books/handlers.ts` — POST-FIX.
 *
 * POST-FIX guarantees:
 *   1. `{ cachedCatalog, inflightLoad, cacheGeneration }` live in
 *      `processGlobal('free-books.catalog-cache.v1', ...)`, so `/bookshelf/free` (`page.tsx`)
 *      and `/api/v1/books/free` (`books/handlers.ts`) share one in-memory catalog cache and
 *      single-flight refresh promise across Next.js route server chunks.
 *   2. Non-OK `fetch()` responses in `loader.ts` (`fetchMarkdown`), `manifest-store.ts`
 *      (`upstashGetStrict`, `upstashGetJson`, `upstashSetJsonTogether`), and `books/handlers.ts`
 *      (`fetchJsonWithTimeout`) cancel `response.body` before throwing or returning early.
 *
 * Invariants:
 *   - SingleFlightAcrossChunks: Cold concurrent loads across Chunk A and Chunk B issue at most
 *     1 upstream catalog fetch (`upstreamLoadCount <= 1`).
 *   - NoLeakedErrorBody: Non-OK `fetch()` responses never leave their body stream open
 *     (`!leakedResponseBody`).
 */

export let sharedCache: 'empty' | 'ready' = 'empty';
export let sharedInFlight = false;
export let upstreamLoadCount = 0;
export let reqA: 'idle' | 'waiting' | 'done' = 'idle';
export let reqB: 'idle' | 'waiting' | 'done' = 'idle';
export let errorRespPhase: 'idle' | 'non_ok' | 'handled' = 'idle';
export let respBodyOpen = false;
export let leakedResponseBody = false;

export function chunkAStartLoad() {
  if (reqA !== 'idle') return;
  if (sharedCache === 'ready') {
    reqA = 'done';
    return;
  }
  if (!sharedInFlight) {
    sharedInFlight = true;
    upstreamLoadCount += 1;
  }
  reqA = 'waiting';
}

export function chunkBStartLoad() {
  if (reqB !== 'idle') return;
  if (sharedCache === 'ready') {
    reqB = 'done';
    return;
  }
  // POST-FIX: Chunk B joins the processGlobal shared cache/in-flight promise.
  if (!sharedInFlight) {
    sharedInFlight = true;
    upstreamLoadCount += 1;
  }
  reqB = 'waiting';
}

export function sharedLoadCompletes() {
  if (!sharedInFlight) return;
  sharedInFlight = false;
  sharedCache = 'ready';
  if (reqA === 'waiting') reqA = 'done';
  if (reqB === 'waiting') reqB = 'done';
}

export function fetchReceivesNonOk() {
  if (errorRespPhase !== 'idle') return;
  respBodyOpen = true;
  errorRespPhase = 'non_ok';
}

export function handleNonOkEarlyReturn() {
  if (errorRespPhase !== 'non_ok') return;
  // POST-FIX: cancels `res.body` before throwing/returning early.
  respBodyOpen = false;
  if (respBodyOpen) {
    leakedResponseBody = true;
  }
  errorRespPhase = 'handled';
}

export const invariant = () => upstreamLoadCount <= 1 && !leakedResponseBody;
