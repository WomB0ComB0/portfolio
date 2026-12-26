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
 * TLA-ts formal model of `src/lib/cache/stale-cache.ts` (`createStaleCache`).
 *
 * Stress-tests `get`, `getOrRefresh`, `expire`, `clear`, TTL expiry, backoff expiry,
 * and 2 overlapping loads (`f1`, `f2`) across upstream value change (`v1 -> v2`).
 */

type FlightId = 'f1' | 'f2';
type Val = 'none' | 'v1' | 'v2';
type FlightPhase = 'idle' | 'loading' | 'loaded_ok' | 'loaded_err';

let upstream: Val = 'v1';
let entryVal: Val = 'none';
let entryFresh = false;
let entryExpiredByWrite = false;
let backoffActive = false;

let inFlightLeader: 'none' | FlightId = 'none';
const fPhase: Record<FlightId, FlightPhase> = { f1: 'idle', f2: 'idle' };
const fVal: Record<FlightId, Val> = { f1: 'none', f2: 'none' };

// Ghost: tracks whether `expire()` was called after upstream moved to `v2`
let expiredAfterV2 = false;

export const writeUpstreamV2AndExpire = () => {
  if (upstream === 'v2') return;
  upstream = 'v2';
  // `expire(key)`
  if (entryVal !== 'none') {
    entryFresh = false;
    entryExpiredByWrite = true;
  }
  backoffActive = false;
  inFlightLeader = 'none';
  expiredAfterV2 = true;
};

export const startGet = (f: FlightId) => {
  if (entryVal !== 'none' && entryFresh && !entryExpiredByWrite) return;
  if (entryVal !== 'none' && backoffActive) return;
  if (inFlightLeader !== 'none') return;
  if (fPhase[f] !== 'idle') return;
  fPhase[f] = 'loading';
  fVal[f] = 'none';
  inFlightLeader = f;
};

export const startGetOrRefresh = (f: FlightId) => {
  if (entryVal === 'none' || entryExpiredByWrite || entryFresh || backoffActive) return;
  if (inFlightLeader !== 'none') return;
  if (fPhase[f] !== 'idle') return;
  fPhase[f] = 'loading';
  fVal[f] = 'none';
  inFlightLeader = f;
};

export const upstreamAnswersOk = (f: FlightId) => {
  if (fPhase[f] !== 'loading') return;
  fVal[f] = upstream;
  fPhase[f] = 'loaded_ok';
};

export const upstreamAnswersErr = (f: FlightId) => {
  if (fPhase[f] !== 'loading') return;
  fPhase[f] = 'loaded_err';
};

export const settleFlight = (f: FlightId) => {
  if (fPhase[f] === 'loaded_ok') {
    if (inFlightLeader === f) {
      entryVal = fVal[f];
      entryFresh = true;
      entryExpiredByWrite = false;
      backoffActive = false;
      inFlightLeader = 'none';
    }
    fPhase[f] = 'idle';
    fVal[f] = 'none';
  } else if (fPhase[f] === 'loaded_err') {
    if (inFlightLeader === f) {
      if (entryVal !== 'none') backoffActive = true;
      inFlightLeader = 'none';
    }
    fPhase[f] = 'idle';
  }
};

export const ttlElapses = () => {
  if (!entryFresh) return;
  entryFresh = false;
};

export const backoffElapses = () => {
  if (!backoffActive) return;
  backoffActive = false;
};

export const clearCache = () => {
  if (entryVal === 'none' && !backoffActive && inFlightLeader === 'none') return;
  entryVal = 'none';
  entryFresh = false;
  entryExpiredByWrite = false;
  backoffActive = false;
  inFlightLeader = 'none';
};

// --- Safety Invariants ---

/** After a write to `v2` + `expire()`, a pre-write `v1` load must NEVER be cached as fresh. */
export const noFreshStaleAfterExpire = (): boolean =>
  !(expiredAfterV2 && entryFresh && entryVal === 'v1');

/** A cold key (no cached value) must never have an active backoff. */
export const noBackoffWithoutValue = (): boolean => entryVal !== 'none' || !backoffActive;

/** `inFlightLeader` always points to an actually running flight. */
export const inFlightPointsToRunning = (): boolean =>
  inFlightLeader === 'none' || fPhase[inFlightLeader] !== 'idle';
