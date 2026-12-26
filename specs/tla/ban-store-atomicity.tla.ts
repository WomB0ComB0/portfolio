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
 * TLA-ts formal model of `src/lib/security/ban-store.ts` (`addBanEntry` + `removeBanEntry`, post-fix).
 *
 * Post-fix executes `ZADD + SET meta + ZREMRANGEBYSCORE` (and `ZREM + DEL meta + ZREMRANGEBYSCORE`)
 * inside a single atomic Redis `MULTI/EXEC` transaction (`redis.multi()...exec()`).
 *
 * Safety invariant:
 *   `banAndMetadataConsistent`: In every reachable state, the sorted-set membership (`zsetVal`)
 *   and metadata key (`metaVal`) agree — never an orphaned ban, orphaned metadata, or mismatched
 *   expiry version.
 */

type Val = 'none' | 'v1' | 'v2';

export let zsetVal: Val = 'none';
export let metaVal: Val = 'none';

export let add1Done = false;
export let add2Done = false;
export let remDone = false;

export const execAdd1Tx = () => {
  if (add1Done) return;
  zsetVal = 'v1';
  metaVal = 'v1';
  add1Done = true;
};

export const execAdd2Tx = () => {
  if (add2Done) return;
  zsetVal = 'v2';
  metaVal = 'v2';
  add2Done = true;
};

export const execRemTx = () => {
  if (remDone) return;
  zsetVal = 'none';
  metaVal = 'none';
  remDone = true;
};

// --- Safety Invariant ---

export const banAndMetadataConsistent = () => zsetVal === metaVal;
