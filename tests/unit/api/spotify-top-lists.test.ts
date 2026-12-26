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

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { topArtistsMock, topTracksMock, reportApiFailureMock } = vi.hoisted(() => ({
  topArtistsMock: vi.fn(),
  topTracksMock: vi.fn(),
  reportApiFailureMock: vi.fn(),
}));

vi.mock('@/lib/api-integrations/spotify', () => ({
  topArtists: topArtistsMock,
  topTracks: topTracksMock,
}));

vi.mock('@/lib/observability/report', () => ({
  reportApiFailure: reportApiFailureMock,
}));

import {
  fetchTopArtists,
  resetTopArtistsCache,
} from '@/app/api/v1/[[...route]]/top-artists/handlers';
import { fetchTopTracks, resetTopTracksCache } from '@/app/api/v1/[[...route]]/top-tracks/handlers';

const DAY_MS = 24 * 60 * 60 * 1000;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Spotify top-artists & top-tracks handlers (TLA-ts regressions)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 10, 16, 12));
    resetTopArtistsCache();
    resetTopTracksCache();
    topArtistsMock.mockReset();
    topTracksMock.mockReset();
    reportApiFailureMock.mockReset();
  });

  afterEach(() => {
    resetTopArtistsCache();
    resetTopTracksCache();
    vi.useRealTimers();
  });

  it('coalesces concurrent fetchTopArtists calls into a single Spotify request and falls back to stale cache on error', async () => {
    const first = deferred<unknown[]>();
    topArtistsMock.mockReturnValueOnce(first.promise);

    const p1 = fetchTopArtists();
    const p2 = fetchTopArtists();
    expect(topArtistsMock).toHaveBeenCalledTimes(1);

    first.resolve([
      {
        name: 'Artist One',
        external_urls: { spotify: 'https://open.spotify.com/artist/1' },
        images: [{ url: 'https://i.scdn.co/image/160', width: 160 }],
      },
    ]);

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual(r2);
    expect(r1[0]?.name).toBe('Artist One');

    // Expire cache and simulate transient Spotify failure -> stale cache served with warning report.
    vi.advanceTimersByTime(DAY_MS + 1);
    topArtistsMock.mockRejectedValueOnce(new Error('Spotify 429'));
    const stale = await fetchTopArtists();
    expect(stale[0]?.name).toBe('Artist One');
    expect(reportApiFailureMock).toHaveBeenCalledTimes(1);
  });

  it('coalesces concurrent fetchTopTracks calls and recovers cleanly after a cold-cache error', async () => {
    topTracksMock.mockRejectedValueOnce(new Error('Spotify 503'));
    await expect(fetchTopTracks()).rejects.toThrow();

    // inFlight must be cleared so subsequent callers recover cleanly.
    const next = deferred<unknown[]>();
    topTracksMock.mockReturnValueOnce(next.promise);
    const p1 = fetchTopTracks();
    const p2 = fetchTopTracks();
    expect(topTracksMock).toHaveBeenCalledTimes(2);

    next.resolve([
      {
        name: 'Track One',
        artists: [{ name: 'Artist One' }],
        album: { images: [{ url: 'https://i.scdn.co/image/300', width: 300 }] },
        external_urls: { spotify: 'https://open.spotify.com/track/1' },
      },
    ]);

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual(r2);
    expect(r1[0]).toMatchObject({ name: 'Track One', artist: 'Artist One' });
  });
});
