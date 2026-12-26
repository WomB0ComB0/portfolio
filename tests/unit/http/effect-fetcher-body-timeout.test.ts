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
 * @file Regression tests for TLA-ts-verified `effect-fetcher.ts` body-read timeouts.
 * Verifies that `options.timeout` bounds both 2xx and non-2xx response body consumption,
 * retries cleanly when configured, and invokes `onError` once on terminal timeout.
 */

import { Cause, Effect, Exit, Layer } from 'effect';
import { HttpClient, type HttpClientResponse } from 'effect/http';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/env', () => {
  const env = new Proxy({} as Record<string, unknown>, {
    get: (_target, key) => (key === 'NODE_ENV' ? 'test' : undefined),
  });
  return { env, default: env };
});

import { FetcherTimeoutError, get } from '@/lib/http-clients/effect-fetcher';

function makeMockClientLayer(
  execute: () => Effect.Effect<HttpClientResponse.HttpClientResponse, unknown>,
) {
  return Layer.succeed(HttpClient.HttpClient, {
    execute,
  } as unknown as HttpClient.HttpClient);
}

function makeFakeResponse(opts: {
  status: number;
  json?: Effect.Effect<unknown, unknown>;
  text?: Effect.Effect<string, unknown>;
}): HttpClientResponse.HttpClientResponse {
  return {
    status: opts.status,
    headers: { 'content-type': 'application/json' },
    json: opts.json ?? Effect.succeed({}),
    text: opts.text ?? Effect.succeed(''),
  } as unknown as HttpClientResponse.HttpClientResponse;
}

describe('effect-fetcher body-read timeouts (TLA-ts verified)', () => {
  it('times out a stalled 2xx response body with FetcherTimeoutError and fires onError once', async () => {
    const onError = vi.fn();
    const layer = makeMockClientLayer(() =>
      Effect.succeed(makeFakeResponse({ status: 200, json: Effect.never })),
    );

    const exit = await Effect.runPromiseExit(
      Effect.provide(
        get('https://example.test/stalled-2xx', { retries: 0, timeout: 40, onError }),
        layer,
      ),
    );

    expect(Exit.isFailure(exit)).toBe(true);
    if (!Exit.isFailure(exit)) throw new Error('expected failure exit');
    const err = Cause.squash(exit.cause);
    expect(err).toBeInstanceOf(FetcherTimeoutError);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('times out a stalled non-2xx error body and recovers on retry without firing onError', async () => {
    const onError = vi.fn();
    let calls = 0;
    const layer = makeMockClientLayer(() => {
      calls += 1;
      if (calls === 1) {
        return Effect.succeed(
          makeFakeResponse({ status: 503, json: Effect.never, text: Effect.never }),
        );
      }
      return Effect.succeed(
        makeFakeResponse({ status: 200, json: Effect.succeed({ recovered: true }) }),
      );
    });

    const data = await Effect.runPromise(
      Effect.provide(
        get<{ recovered: boolean }>('https://example.test/stalled-503', {
          retries: 1,
          retryDelay: 5,
          timeout: 40,
          onError,
        }),
        layer,
      ),
    );

    expect(data).toEqual({ recovered: true });
    expect(calls).toBe(2);
    expect(onError).toHaveBeenCalledTimes(0);
  });
});
