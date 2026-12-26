/**
 * Formal model of `src/app/api/og/_lib/cover-image.ts` (`fetchCover` & `readCapped`) — POST-FIX.
 *
 * Post-fix `fetchCover` & `readCapped`:
 *   - Cancels `response.body` on `!response.ok`, disallowed `Content-Type`, and
 *     `Content-Length > COVER_MAX_BYTES` before returning.
 *   - Cancels `reader` in a `catch` block if `reader.read()` throws mid-stream (timeout/reset).
 *   - Consumes the stream normally on the valid image happy path.
 *
 * Safety invariant:
 *   - Once `fetchCover` settles (`returned` or `thrown`), `bodyState !== 'open'`.
 */

export let phase: 'idle' | 'fetched' | 'reading' | 'returned' | 'thrown' = 'idle';
export let bodyState: 'none' | 'open' | 'consumed' | 'cancelled' = 'none';
export let respOk = false;
export let validType = false;
export let declaredOversized = false;

export function fetchNonOk() {
  if (phase !== 'idle') return;
  respOk = false;
  validType = false;
  declaredOversized = false;
  bodyState = 'open';
  phase = 'fetched';
}

export function fetchBadContentType() {
  if (phase !== 'idle') return;
  respOk = true;
  validType = false;
  declaredOversized = false;
  bodyState = 'open';
  phase = 'fetched';
}

export function fetchOversizedHeader() {
  if (phase !== 'idle') return;
  respOk = true;
  validType = true;
  declaredOversized = true;
  bodyState = 'open';
  phase = 'fetched';
}

export function fetchValidImage() {
  if (phase !== 'idle') return;
  respOk = true;
  validType = true;
  declaredOversized = false;
  bodyState = 'open';
  phase = 'fetched';
}

export function validateHeaders() {
  if (phase !== 'fetched') return;
  if (!respOk) {
    bodyState = 'cancelled';
    phase = 'returned';
    return;
  }
  if (!validType) {
    bodyState = 'cancelled';
    phase = 'returned';
    return;
  }
  if (declaredOversized) {
    bodyState = 'cancelled';
    phase = 'returned';
    return;
  }
  phase = 'reading';
}

export function readFinishesWithinCap() {
  if (phase !== 'reading') return;
  bodyState = 'consumed';
  phase = 'returned';
}

export function readExceedsCap() {
  if (phase !== 'reading') return;
  bodyState = 'cancelled';
  phase = 'returned';
}

export function readThrowsMidStream() {
  if (phase !== 'reading') return;
  bodyState = 'cancelled';
  phase = 'thrown';
}

export const invariant = () => (phase !== 'returned' && phase !== 'thrown') || bodyState !== 'open';
