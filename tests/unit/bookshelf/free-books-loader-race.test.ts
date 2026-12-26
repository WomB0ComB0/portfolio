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

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/free-books/manifest-store', () => ({
  loadLiveSecurityManifestFromRedis: vi.fn().mockResolvedValue(null),
  mergeSecurityManifests: vi.fn((bundled) => ({ manifest: bundled, source: 'bundled' })),
}));

import { loadFreeProgrammingBooks, resetFreeProgrammingBooksCache } from '@/lib/free-books/loader';

const mdWithBook = (title: string) =>
  `### Python\n\n* [${title}](https://example.com/${title.toLowerCase()}) - Author\n`;

describe('loadFreeProgrammingBooks concurrency (TLA-ts regression)', () => {
  afterEach(() => {
    resetFreeProgrammingBooksCache();
    vi.unstubAllGlobals();
  });

  it('does not cache a stale pre-reset fetch after resetFreeProgrammingBooksCache() runs', async () => {
    let releaseFirst!: () => void;
    let callCount = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        callCount += 1;
        if (callCount <= 2) {
          return new Promise<Response>((resolve) => {
            const finish = () => resolve(new Response(mdWithBook('StaleBook'), { status: 200 }));
            if (callCount === 1) releaseFirst = finish;
            else finish();
          });
        }
        return Promise.resolve(new Response(mdWithBook('FreshBook'), { status: 200 }));
      }),
    );

    // 1. Start load #1 (pauses on langs fetch with StaleBook)
    const staleLoad = loadFreeProgrammingBooks();
    await Promise.resolve();

    // 2. Reset cache while load #1 is still in flight
    resetFreeProgrammingBooksCache();

    // 3. Load #2 fetches and caches FreshBook
    const fresh = await loadFreeProgrammingBooks();
    expect(fresh.books.some((e) => e.title === 'FreshBook')).toBe(true);

    // 4. Load #1 now finishes with StaleBook — must NOT overwrite cached FreshBook
    releaseFirst();
    await staleLoad;

    const after = await loadFreeProgrammingBooks();
    expect(after.books.some((e) => e.title === 'FreshBook')).toBe(true);
    expect(after.books.some((e) => e.title === 'StaleBook')).toBe(false);
  });
});
