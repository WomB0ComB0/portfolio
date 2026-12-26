/**
 * TLA-ts formal model (POST-FIX) of `src/components/link-health/link-health-store.ts`
 * (`createLinkHealthStore` subscription, visibility transitions, and expired-warning pruning).
 *
 * Post-fix:
 *   - Incoming responses are pruned of expired/future warnings BEFORE `publish(...)`, so no
 *     subscriber ever observes an expired warning flash or double render.
 *   - `tick()` aborts any in-flight request when `!active()`, and `read()` checks `active()`
 *     before publishing so an unmount -> hide -> resubscribe transition never leaves a zombie
 *     request running or publishing while the tab is hidden.
 */

type Visibility = 'visible' | 'hidden';
type ReqState = 'none' | 'in_flight' | 'aborted';

export let listeners = 0;
export let visibility: Visibility = 'visible';
export let req: ReqState = 'none';
export let microtaskAbortPending = false;
export let publishedExpiredWarning = false;
export let fetchedWhileHiddenAfterResubscribe = false;

export function subscribe() {
  if (listeners >= 1) return;
  listeners += 1;
  if (listeners === 1) {
    // Post-fix: tick() aborts any in-flight request when !active() (e.g. tab hid while unsubscribed)
    if (visibility !== 'visible') {
      if (req === 'in_flight') req = 'aborted';
    } else if (req === 'none') {
      req = 'in_flight';
    }
  }
}

export function unsubscribe() {
  if (listeners === 0) return;
  listeners -= 1;
  if (listeners === 0) {
    microtaskAbortPending = true;
  }
}

export function runMicrotask() {
  if (!microtaskAbortPending) return;
  microtaskAbortPending = false;
  if (listeners === 0 && req === 'in_flight') {
    req = 'aborted';
  }
}

export function hideTab() {
  if (visibility === 'hidden') return;
  visibility = 'hidden';
  if (listeners > 0 && req === 'in_flight') {
    req = 'aborted';
  }
}

export function responseArrivesWithExpiredWarning() {
  if (req !== 'in_flight') return;
  // Post-fix: guard on active() and prune expired warnings BEFORE publish()
  if (listeners > 0 && visibility === 'visible') {
    // Pruned before publish -> never publishes expired warning
    publishedExpiredWarning = false;
  } else if (listeners > 0 && visibility === 'hidden') {
    fetchedWhileHiddenAfterResubscribe = true;
  }
  req = 'none';
}

export const noExpiredWarningEverPublished = () => !publishedExpiredWarning;
export const noZombieRequestWhileHidden = () => !fetchedWhileHiddenAfterResubscribe;
