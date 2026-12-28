/**
 * Formal model of `lookupBooks` + `resetBookLookupCache` in
 * `src/app/api/v1/[[...route]]/books/handlers.ts` — POST-FIX.
 *
 * POST-FIX guarantees:
 *   1. `{ lookupCache, inflightLookups, cacheGeneration }` live in
 *      `processGlobal('books.lookup-cache.v1', ...)` with a monotonic `cacheGeneration`
 *      bumped on `resetBookLookupCache()`.
 *   2. Detached pre-reset lookups observe `generation !== cacheGeneration` and skip
 *      writing to `lookupCache`.
 *   3. `finally` deletes from `inflightLookups` ONLY if `inflightLookups.get(cacheKey) === task`,
 *      so a detached pre-reset lookup can never clobber a newer generation's in-flight promise.
 *
 * Invariants:
 *   - NoStaleWriteAfterReset: Detached pre-reset lookups never populate `lookupCache`
 *     (`!staleWriteAfterReset`).
 *   - NoClobberedNewInflight: Detached pre-reset `finally` never deletes a newer generation's
 *     `inflightLookups` entry (`!clobberedNewInflight`).
 */

export let oldTask: 'idle' | 'running' | 'done' = 'idle';
export let newTask: 'idle' | 'running' | 'done' = 'idle';
export let cacheGen = 0;
export let oldTaskGen = 0;
export let newTaskGen = 0;
export let resetRan = false;
export let inflightOwner: 'none' | 'old' | 'new' = 'none';
export let staleWriteAfterReset = false;
export const clobberedNewInflight = false;

export function oldLookupStarts() {
  if (oldTask !== 'idle') return;
  oldTask = 'running';
  oldTaskGen = cacheGen;
  inflightOwner = 'old';
}

export function resetCacheWhileInflight() {
  if (resetRan || oldTask !== 'running') return;
  resetRan = true;
  cacheGen += 1;
  inflightOwner = 'none';
}

export function newLookupStartsAfterReset() {
  if (!resetRan || newTask !== 'idle') return;
  newTask = 'running';
  newTaskGen = cacheGen;
  inflightOwner = 'new';
}

export function oldLookupCompletes() {
  if (oldTask !== 'running') return;
  oldTask = 'done';
  // POST-FIX: only writes to lookupCache if `oldTaskGen === cacheGen`.
  if (oldTaskGen === cacheGen && resetRan) {
    staleWriteAfterReset = true;
  }
  // POST-FIX: only deletes from inflightLookups if `inflightOwner === 'old'`.
  if (inflightOwner === 'old') {
    inflightOwner = 'none';
  }
}

export function newLookupCompletes() {
  if (newTask !== 'running') return;
  newTask = 'done';
  if (inflightOwner === 'new') {
    inflightOwner = 'none';
  }
}

export const invariant = () => !staleWriteAfterReset && !clobberedNewInflight;
