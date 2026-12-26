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
 * TLA-ts formal model of `src/lib/free-books/loader.ts`
 * (`loadFreeProgrammingBooks` + `resetFreeProgrammingBooksCache`).
 *
 * Models two concurrent catalog loads (`f1`, `f2`), upstream catalog updates (`v1 -> v2`),
 * TTL expiry, and cache resets.
 *
 * Safety invariants:
 *   1. `noStaleCatalogAfterReset`: Once `resetFreeProgrammingBooksCache()` has run after
 *      upstream updated to `v2`, and all loads settle, `cachedCatalog` must never hold stale `v1`.
 *   2. `inflightPointerValid`: `inflightLeader` is never cleared while a replacement load is still active.
 */

type FlightId = 'f1' | 'f2';
type CatVal = 'none' | 'v1' | 'v2';
type FlightPhase = 'idle' | 'fetching' | 'fetched';

let upstream: CatVal = 'v1';
let cached: CatVal = 'none';
let expired = false;
let resetAfterV2 = false;

let inflightLeader: 'none' | FlightId = 'none';
const fPhase: Record<FlightId, FlightPhase> = { f1: 'idle', f2: 'idle' };
const fVal: Record<FlightId, CatVal> = { f1: 'none', f2: 'none' };

export const upstreamUpdatesToV2 = () => {
  if (upstream === 'v2') return;
  upstream = 'v2';
};

export const startLoad = (f: FlightId) => {
  if (cached !== 'none' && !expired) return;
  if (inflightLeader !== 'none') return;
  if (fPhase[f] !== 'idle') return;
  fPhase[f] = 'fetching';
  fVal[f] = 'none';
  inflightLeader = f;
};

export const finishFetch = (f: FlightId) => {
  if (fPhase[f] !== 'fetching') return;
  fVal[f] = upstream;
  fPhase[f] = 'fetched';
};

export const commitLoad = (f: FlightId) => {
  if (fPhase[f] !== 'fetched') return;
  // Fixed `loader.ts`: only caches and clears `inflightLoad` if still the active leader
  if (inflightLeader === f) {
    cached = fVal[f];
    expired = false;
    inflightLeader = 'none';
  }
  fPhase[f] = 'idle';
  fVal[f] = 'none';
};

export const expireCache = () => {
  if (cached === 'none' || expired) return;
  expired = true;
};

export const resetCache = () => {
  if (cached === 'none' && inflightLeader === 'none') return;
  cached = 'none';
  expired = false;
  inflightLeader = 'none';
  if (upstream === 'v2') resetAfterV2 = true;
};

// --- Safety Invariants ---

export const noStaleCatalogAfterReset = (): boolean => {
  if (fPhase.f1 !== 'idle' || fPhase.f2 !== 'idle') return true;
  if (!resetAfterV2) return true;
  return cached === 'none' || cached === 'v2';
};

export const inflightPointerValid = (): boolean =>
  inflightLeader === 'none' || fPhase[inflightLeader] !== 'idle';
