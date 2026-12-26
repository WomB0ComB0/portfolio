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
 * TLA-ts formal model of `src/lib/security/api-guard.ts` (`createApiGuard` circuit breaker).
 *
 * Models discrete ticks `clock` in `0..3`, `budgetMs = 1`, `cooldownMs = 1`, `failureThreshold = 2`,
 * and 2 concurrent requests (`r1`, `r2`).
 *
 * Checks:
 *   1. `circuitOpensWhenReported`: Whenever `trip()` hits `failureThreshold` and fires `report()`
 *      (claiming the circuit just opened), the circuit MUST actually be open (`clock < skipUntil`)!
 *   2. `skipUntilNeverRegresses`: `skipUntil` is monotonically non-decreasing.
 */

type ReqId = 'r1' | 'r2';
type Phase = 'idle' | 'in_flight';
type Tick = 0 | 1 | 2 | 3;

let clock: Tick = 0;
let consecutiveFailures = 0;
let skipUntil = 0;
let maxSkipUntil = 0;
let reportedWhileNotOpen = false;

const phase: Record<ReqId, Phase> = { r1: 'idle', r2: 'idle' };
const startedAt: Record<ReqId, Tick> = { r1: 0, r2: 0 };

function nextTick(t: Tick): Tick {
  if (t === 0) return 1;
  if (t === 1) return 2;
  if (t === 2) return 3;
  return 3;
}

export const tick = () => {
  if (clock === 3) return;
  clock = nextTick(clock);
};

export const startLookup = (r: ReqId) => {
  if (phase[r] !== 'idle') return;
  if (clock < skipUntil) return;
  phase[r] = 'in_flight';
  startedAt[r] = clock;
};

export const lookupTimesOut = (r: ReqId) => {
  if (phase[r] !== 'in_flight') return;
  if (clock <= startedAt[r]) return;
  // Fixed `api-guard.ts`: passes fresh `now()` (`clock`) to `trip` after await
  const at = clock;
  if (consecutiveFailures < 3) consecutiveFailures += 1;
  if (consecutiveFailures >= 2) {
    const alreadyOpen = clock < skipUntil;
    const candidate = at + 1; // cooldownMs = 1
    if (candidate > skipUntil) skipUntil = candidate;
    if (skipUntil > maxSkipUntil) maxSkipUntil = skipUntil;
    if (!alreadyOpen && !(clock < skipUntil)) {
      reportedWhileNotOpen = true;
    }
  }
  phase[r] = 'idle';
};

export const lookupSucceeds = (r: ReqId) => {
  if (phase[r] !== 'in_flight') return;
  consecutiveFailures = 0;
  phase[r] = 'idle';
};

// --- Safety Invariants ---

export const circuitOpensWhenReported = (): boolean => !reportedWhileNotOpen;

export const skipUntilNeverRegresses = (): boolean => skipUntil >= maxSkipUntil;
