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
 * @file Regression tests proving Spotify OAuth token caching, single-flight refresh, and
 * 401 invalidation are shared across independent Next.js server route chunks via `processGlobal`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sentry = vi.hoisted(() => ({ captureException: vi.fn() }));

vi.mock('@sentry/nextjs', () => sentry);
vi.mock('@/env', () => {
  const values: Record<string, string | undefined> = {
    NODE_ENV: 'test',
    SPOTIFY_CLIENT_ID: 'client-id',
    SPOTIFY_CLIENT_SECRET: 'client-secret',
    SPOTIFY_REFRESH_TOKEN: 'refresh-token',
  };
  const env = new Proxy(values, {
    get: (target, key) => (typeof key === 'string' ? target[key] : undefined),
  });
  return { env, default: env };
});

const tokenResponse = (accessToken: string) =>
  new Response(
    JSON.stringify({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 3600,
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );

describe('Spotify OAuth token processGlobal sharing', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.resetModules();
    const spotify = await import('@/lib/api-integrations/spotify');
    spotify.forgetSpotifyAccessToken();
  });

  afterEach(async () => {
    const spotify = await import('@/lib/api-integrations/spotify');
    spotify.forgetSpotifyAccessToken();
    vi.restoreAllMocks();
  });

  it('coalesces concurrent cold token refreshes across independent route chunks', async () => {
    let releaseToken!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseToken = resolve;
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('accounts.spotify.com/api/token')) {
        await gate;
        return tokenResponse('shared-token-v1');
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const chunkA = await import('@/lib/api-integrations/spotify');
    vi.resetModules();
    const chunkB = await import('@/lib/api-integrations/spotify');

    expect(chunkA).not.toBe(chunkB);

    const pA = chunkA.getAccessToken();
    const pB = chunkB.getAccessToken();
    releaseToken();

    const [tA, tB] = await Promise.all([pA, pB]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(tA.access_token).toBe('shared-token-v1');
    expect(tB.access_token).toBe('shared-token-v1');
  });

  it('propagates 401 token invalidation across route chunks so revoked tokens are never reused', async () => {
    let tokenCounter = 0;
    const seenBearers: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('accounts.spotify.com/api/token')) {
        tokenCounter += 1;
        return tokenResponse(`token-v${tokenCounter}`);
      }
      const headers = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined),
      );
      const auth = headers.get('authorization') ?? '';
      seenBearers.push(auth);
      if (auth === 'Bearer token-v1') {
        return new Response(JSON.stringify({ error: { status: 401, message: 'Expired' } }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(null, { status: 204 });
    });

    const chunkA = await import('@/lib/api-integrations/spotify');
    vi.resetModules();
    const chunkB = await import('@/lib/api-integrations/spotify');

    // Warm the shared cache with token-v1 via Chunk B
    expect((await chunkB.getAccessToken()).access_token).toBe('token-v1');

    // Chunk A hits 401 on token-v1, forgets it in processGlobal, and retries with token-v2
    expect(await chunkA.currentlyPlayingSong()).toBeNull();

    // Chunk B immediately sees token-v2 instead of serving the revoked token-v1
    expect((await chunkB.getAccessToken()).access_token).toBe('token-v2');
    expect(seenBearers).toEqual(['Bearer token-v1', 'Bearer token-v2']);
    expect(tokenCounter).toBe(2);
  });
});
