/**
 * Formal model of `src/lib/http-clients/effect-fetcher.ts` per-attempt timeout lifecycle — POST-FIX.
 *
 * Post-fix `executeRequest` wraps the entire per-attempt execution (`client.execute(req)`,
 * non-2xx error body reads, 2xx response body reads, and schema validation) inside `withTimeout`.
 *
 * If an upstream sends HTTP headers promptly and then stalls mid-body on either a 2xx or
 * non-2xx response, `withTimeout` aborts the attempt fiber and emits a retryable
 * `FetcherTimeoutError` within `options.timeout` rather than hanging indefinitely.
 */

export let phase:
  | 'idle'
  | 'headers_received'
  | 'reading_2xx_body'
  | 'reading_error_body'
  | 'attempt_failed'
  | 'succeeded'
  | 'failed'
  | 'hung' = 'idle';

export let attempt = 0;
export const maxAttempts = 2; // retries = 1
export let retryable = false;

export function startAttempt() {
  if (phase !== 'idle') return;
  attempt += 1;
  phase = 'headers_received';
}

export function headers200() {
  if (phase !== 'headers_received') return;
  phase = 'reading_2xx_body';
}

export function headers500() {
  if (phase !== 'headers_received') return;
  phase = 'reading_error_body';
}

export function body2xxCompletes() {
  if (phase !== 'reading_2xx_body') return;
  phase = 'succeeded';
}

export function body2xxStallsPastTimeout() {
  if (phase !== 'reading_2xx_body') return;
  // Post-fix: entire attempt is wrapped in withTimeout -> retryable FetcherTimeoutError
  retryable = true;
  phase = 'attempt_failed';
}

export function errorBodyCompletes() {
  if (phase !== 'reading_error_body') return;
  retryable = true;
  phase = 'attempt_failed';
}

export function errorBodyStallsPastTimeout() {
  if (phase !== 'reading_error_body') return;
  // Post-fix: non-2xx error body reads are inside withTimeout -> retryable FetcherTimeoutError
  retryable = true;
  phase = 'attempt_failed';
}

export function finishOrRetryAttempt() {
  if (phase !== 'attempt_failed') return;
  if (retryable && attempt < maxAttempts) {
    phase = 'idle';
  } else {
    phase = 'failed';
  }
}

export const invariant = () => phase !== 'hung';
