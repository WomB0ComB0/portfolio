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
 * TLA-ts formal model of `src/lib/api-integrations/spotify.ts`
 * (`currentAccessToken` + `forgetSpotifyAccessToken`, post-fix).
 *
 * Models 2 concurrent token refresh flights (`f1`, `f2`), upstream token rotation (`t1 -> t2`),
 * and `forgetSpotifyAccessToken()` bumping `tokenGeneration` and detaching `pendingToken`.
 *
 * Safety invariants:
 *   1. `noStaleTokenAfterForget`: Once `forgetSpotifyAccessToken()` runs after upstream rotated
 *      to `t2` and all flights settle, `cachedToken` never holds stale `t1`.
 *   2. `noStaleCoalesceAfterForget`: A caller arriving after `forgetSpotifyAccessToken()` never
 *      coalesces onto a pre-forget in-flight refresh.
 */

type FlightId = 'f1' | 'f2';
type TokenVal = 'none' | 't1' | 't2';
type FlightPhase = 'idle' | 'fetching' | 'done';

export let upstreamToken: 't1' | 't2' = 't1';
export let cachedToken: TokenVal = 'none';
export let pendingFlight: FlightId | 'none' = 'none';
export let tokenGeneration = 0;
export let forgotAfterT2 = false;
export let coalescedOnPreForget = false;

export const phase: Record<FlightId, FlightPhase> = { f1: 'idle', f2: 'idle' };
export const fetched: Record<FlightId, TokenVal> = { f1: 'none', f2: 'none' };
export const flightGen: Record<FlightId, number> = { f1: 0, f2: 0 };
export const startedBeforeForget: Record<FlightId, boolean> = { f1: false, f2: false };

export const startRefresh = (f: FlightId) => {
  if (phase[f] !== 'idle') return;
  if (pendingFlight !== 'none') {
    if (forgotAfterT2 && startedBeforeForget[pendingFlight]) {
      coalescedOnPreForget = true;
    }
    return;
  }
  if (cachedToken !== 'none') return;
  pendingFlight = f;
  phase[f] = 'fetching';
  fetched[f] = upstreamToken;
  flightGen[f] = tokenGeneration;
  startedBeforeForget[f] = !forgotAfterT2;
};

export const rotateUpstreamToT2 = () => {
  if (upstreamToken !== 't1') return;
  upstreamToken = 't2';
};

export const forgetSpotifyAccessToken = () => {
  if (tokenGeneration >= 2) return;
  tokenGeneration += 1;
  cachedToken = 'none';
  pendingFlight = 'none';
  if (upstreamToken === 't2') {
    forgotAfterT2 = true;
  }
};

export const finishRefresh = (f: FlightId) => {
  if (phase[f] !== 'fetching') return;
  if (flightGen[f] === tokenGeneration && pendingFlight === f) {
    cachedToken = fetched[f];
  }
  if (pendingFlight === f) {
    pendingFlight = 'none';
  }
  phase[f] = 'done';
};

// --- Safety Invariants ---

export const noStaleTokenAfterForget = () => {
  const settled = phase.f1 !== 'fetching' && phase.f2 !== 'fetching';
  return !(forgotAfterT2 && settled && cachedToken === 't1');
};

export const noStaleCoalesceAfterForget = () => !coalescedOnPreForget;
