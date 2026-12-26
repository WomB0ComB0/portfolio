/**
 * Copyright 2026 Mike Odnis
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * TLA-ts formal model of `src/lib/http-clients/request-queue.ts` (`RequestQueueManager`)
 * and `src/lib/security/api-guard.ts` (`createApiGuard` circuit breaker).
 *
 * Here we verify `RequestQueueManager.enqueue` + `dropStale` + `track`:
 *   - 2 flights (`f1`, `f2`) for the same key.
 *   - `dropStale()` evicts `f1` after `REQUEST_QUEUE_STALE_MS` so `f2` starts fresh.
 *   - Late settlement of `f1` must NEVER delete `f2` from `inFlight`.
 */

type FlightId = 'f1' | 'f2';
type Phase = 'idle' | 'running' | 'stale';

let leader: 'none' | FlightId = 'none';
const phase: Record<FlightId, Phase> = { f1: 'idle', f2: 'idle' };

export const enqueueNew = (f: FlightId) => {
  if (leader !== 'none') return;
  if (phase[f] !== 'idle') return;
  phase[f] = 'running';
  leader = f;
};

export const markStaleAndDrop = () => {
  if (leader === 'none') return;
  const old = leader;
  if (phase[old] !== 'running') return;
  phase[old] = 'stale';
  leader = 'none';
};

export const settle = (f: FlightId) => {
  if (phase[f] === 'idle') return;
  // Exact `track()` guard: `if (this.inFlight.get(key)?.promise === promise) this.inFlight.delete(key)`
  if (leader === f) {
    leader = 'none';
  }
  phase[f] = 'idle';
};

// --- Safety Invariants ---

/** `leader` never points to an idle or already-dropped stale flight. */
export const leaderAlwaysRunning = (): boolean => leader === 'none' || phase[leader] === 'running';

/** A running (non-stale) replacement flight is never evicted from `leader` by an older stale flight settling. */
export const runningFlightNeverOrphaned = (): boolean => {
  if (phase.f1 === 'running' && leader !== 'f1') return false;
  if (phase.f2 === 'running' && leader !== 'f2') return false;
  return true;
};
