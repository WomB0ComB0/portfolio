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
 * @file Regression tests verifying that Monkeytype and home now-playing caches live in
 * `processGlobal`, so independent Next.js server route chunks (`/`, `/stats`, `/spotify`) share
 * one cache and single-flight coalescing within the same Node process.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sentry = vi.hoisted(() => ({ captureException: vi.fn() }));
const spotifyMock = vi.hoisted(() => ({
  getNowPlaying: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => sentry);
vi.mock('@/env', () => {
  const env = new Proxy({} as Record<string, unknown>, {
    get: (_target, key) => (key === 'NODE_ENV' ? 'test' : undefined),
  });
  return { env, default: env };
});
vi.mock('@/lib/sanity/loaders', () => ({
  loadProjects: vi.fn(),
  loadExperiences: vi.fn(),
  loadCertifications: vi.fn(),
  loadPlaces: vi.fn(),
  peekProjects: vi.fn(),
  peekExperiences: vi.fn(),
  peekCertifications: vi.fn(),
  peekPlaces: vi.fn(),
}));
vi.mock('@/app/api/v1/[[...route]]/now-playing/handlers', () => ({
  getNowPlaying: spotifyMock.getNowPlaying,
}));

const monkeytypeReply = () =>
  new Response(
    JSON.stringify({
      message: 'Profile retrieved',
      data: {
        personalBests: { time: { '60': [{ wpm: 112, acc: 98.4 }] } },
        typingStats: { completedTests: 420 },
      },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );

describe('cross-chunk processGlobal route caches', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
    spotifyMock.getNowPlaying.mockReset();
  });

  afterEach(async () => {
    const mt = await import('@/lib/api-integrations/monkeytype');
    mt.resetMonkeytypeCache();
    const home = await import('@/app/_components/home/data/loaders');
    home.resetNowPlayingCache();
    vi.restoreAllMocks();
  });

  it('shares Monkeytype cache and single-flight across independent module instances', async () => {
    let releaseFetch!: () => void;
    const fetchGate = new Promise<void>((resolve) => {
      releaseFetch = resolve;
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      await fetchGate;
      return monkeytypeReply();
    });

    // Simulate two separate Next.js route server chunks importing monkeytype.ts
    const chunkA = await import('@/lib/api-integrations/monkeytype');
    vi.resetModules();
    const chunkB = await import('@/lib/api-integrations/monkeytype');

    expect(chunkA).not.toBe(chunkB);

    const pA = chunkA.readMonkeytypeProfile();
    const pB = chunkB.readMonkeytypeProfile();
    releaseFetch();

    const [resA, resB] = await Promise.all([pA, pB]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(resA.stale).toBe(false);
    expect(resB.stale).toBe(false);
    expect(resA.data.typingStats.completedTests).toBe(420);
    expect(chunkB.peekMonkeytypeProfile()?.data.typingStats.completedTests).toBe(420);
  });

  it('shares now-playing cache and single-flight across independent route chunks', async () => {
    let releaseSpotify!: () => void;
    const spotifyGate = new Promise<void>((resolve) => {
      releaseSpotify = resolve;
    });
    spotifyMock.getNowPlaying.mockImplementation(async () => {
      await spotifyGate;
      return { isPlaying: true, songName: 'Nude', artistName: 'Radiohead' };
    });

    // Simulate `/` and `/spotify` (or `/stats`) bundling separate copies of home/data/loaders.ts
    const chunkHome = await import('@/app/_components/home/data/loaders');
    vi.resetModules();
    const chunkSpotify = await import('@/app/_components/home/data/loaders');

    expect(chunkHome).not.toBe(chunkSpotify);

    const pHome = chunkHome.loadNowPlaying();
    const pSpotify = chunkSpotify.loadNowPlaying();
    releaseSpotify();

    const [homeSnap, spotifySnap] = await Promise.all([pHome, pSpotify]);
    expect(spotifyMock.getNowPlaying).toHaveBeenCalledTimes(1);
    expect(homeSnap).toMatchObject({ kind: 'data', data: { isPlaying: true, songName: 'Nude' } });
    expect(spotifySnap).toMatchObject({
      kind: 'data',
      data: { isPlaying: true, songName: 'Nude' },
    });
  });
});
