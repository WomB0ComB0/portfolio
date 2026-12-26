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
 * TLA-ts formal model of `src/lib/free-books/sweep.ts` (`listTargets` + `probeUrls`, post-fix).
 *
 * Post-fix deduplicates `probeTargets` by `normalizedUrl` in both `listTargets()` and `probeUrls()`,
 * so duplicate book entries pointing to the same URL produce at most one probe task and never
 * race concurrently on `urlFingerprints[url]` / `unavailableUrls[url]`.
 *
 * Safety invariants:
 *   1. `atMostOneProbePerUrl`: Each unique normalized URL is probed at most once per sweep.
 *   2. `noConcurrentSameUrlRace`: No concurrent workers ever operate on the same URL.
 */

type Worker = 'w1' | 'w2';
type Phase = 'idle' | 'probing' | 'done';

export let urlDispatched = false;
export let probeCount = 0;
export let activeWorkersForSameUrl = 0;
export let concurrentSameUrlRace = false;
export const phase: Record<Worker, Phase> = { w1: 'idle', w2: 'idle' };

export const startProbe = (w: Worker) => {
  if (phase[w] !== 'idle' || urlDispatched) return;
  urlDispatched = true;
  phase[w] = 'probing';
  probeCount += 1;
  activeWorkersForSameUrl += 1;
  if (activeWorkersForSameUrl > 1) {
    concurrentSameUrlRace = true;
  }
};

export const finishProbe = (w: Worker) => {
  if (phase[w] !== 'probing') return;
  activeWorkersForSameUrl -= 1;
  phase[w] = 'done';
};

// --- Safety Invariants ---

export const atMostOneProbePerUrl = () => probeCount <= 1;

export const noConcurrentSameUrlRace = () => !concurrentSameUrlRace;
