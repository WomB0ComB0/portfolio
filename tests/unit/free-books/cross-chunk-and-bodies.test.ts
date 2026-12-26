// @vitest-environment node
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
 * @file Regression tests proving:
 * 1. `loadFreeProgrammingBooks` shares its in-memory cache and single-flight promise across
 *    independent Next.js route server chunks (`/bookshelf/free` and `/api/v1/books/free`) via
 *    `processGlobal`.
 * 2. Non-OK `fetch()` responses in `loader.ts`, `manifest-store.ts`, and `books/handlers.ts`
 *    cancel `response.body` before throwing or returning early.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const sampleMarkdown = (title: string) =>
  `### Python\n\n* [${title}](https://example.com/${title.toLowerCase()}) - Author\n`;

function trackedErrorResponse(status: number): {
  readonly response: Response;
  readonly cancelled: ReturnType<typeof vi.fn>;
} {
  const cancelled = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('error payload'));
    },
    cancel() {
      cancelled();
    },
  });
  return { response: new Response(body, { status }), cancelled };
}

describe('free-books cross-chunk processGlobal cache & non-OK body cancellation', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.resetModules();
    const loader = await import('@/lib/free-books/loader');
    loader.resetFreeProgrammingBooksCache();
    const handlers = await import('@/app/api/v1/[[...route]]/books/handlers');
    handlers.resetBookLookupCache();
  });

  afterEach(async () => {
    const loader = await import('@/lib/free-books/loader');
    loader.resetFreeProgrammingBooksCache();
    const handlers = await import('@/app/api/v1/[[...route]]/books/handlers');
    handlers.resetBookLookupCache();
    vi.restoreAllMocks();
  });

  it('coalesces concurrent cold loads across independent route chunks via processGlobal', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      await gate;
      if (url.includes('langs')) {
        return new Response(sampleMarkdown('SharedLangBook'), { status: 200 });
      }
      return new Response(sampleMarkdown('SharedSubjectBook'), { status: 200 });
    });

    const chunkPage = await import('@/lib/free-books/loader');
    vi.resetModules();
    const chunkApi = await import('@/lib/free-books/loader');

    expect(chunkPage).not.toBe(chunkApi);

    const pPage = chunkPage.loadFreeProgrammingBooks();
    const pApi = chunkApi.loadFreeProgrammingBooks();
    release();

    const [catPage, catApi] = await Promise.all([pPage, pApi]);
    // Exactly 2 GitHub raw fetches (langs + subjects) shared by both chunks, not 4.
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(catPage).toBe(catApi);
  });

  it('cancels response.body on non-OK responses in loader, manifest-store, and books lookup', async () => {
    const errLangs = trackedErrorResponse(503);
    const errSubjects = trackedErrorResponse(503);
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(errLangs.response)
      .mockResolvedValueOnce(errSubjects.response);

    const loader = await import('@/lib/free-books/loader');
    await expect(loader.loadFreeProgrammingBooks()).rejects.toThrow(/GitHub raw fetch failed/);
    await Promise.resolve();
    expect(errLangs.cancelled).toHaveBeenCalledTimes(1);
    expect(errSubjects.cancelled).toHaveBeenCalledTimes(1);

    const errRedis = trackedErrorResponse(500);
    const { loadLiveSecurityManifestFromRedis } = await import('@/lib/free-books/manifest-store');
    const live = await loadLiveSecurityManifestFromRedis({
      credentials: { url: 'https://redis.example.test', token: 'tok' },
      fetcher: vi.fn().mockResolvedValue(errRedis.response),
    });
    expect(live).toBeNull();
    await Promise.resolve();
    expect(errRedis.cancelled).toHaveBeenCalledTimes(1);

    const errOpenLibrary = trackedErrorResponse(502);
    const errGoogleBooks = trackedErrorResponse(503);
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(errOpenLibrary.response)
      .mockResolvedValueOnce(errGoogleBooks.response);

    const { lookupBooks } = await import('@/app/api/v1/[[...route]]/books/handlers');
    const lookup = await lookupBooks({ q: 'distributed systems' });
    expect(lookup.items).toEqual([]);
    await Promise.resolve();
    expect(errOpenLibrary.cancelled).toHaveBeenCalledTimes(1);
    expect(errGoogleBooks.cancelled).toHaveBeenCalledTimes(1);
  });
});
