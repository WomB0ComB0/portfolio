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
 * @file The extra hosts allowed to call Server Actions: the app URL's host always, and the local
 * dev server only in development, never in a production build. Checked on the helper and on the
 * config next.config.ts actually exports.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEV_SERVER_ORIGIN, serverActionAllowedOrigins } from '@/config/server-actions';

// next.config.ts validates the environment on import and wraps the config in build plugins; none
// of that affects serverActions, so the env is empty and each plugin hands the config back.
vi.mock('../../../src/env', () => ({ env: {}, default: {} }));
vi.mock('@million/lint', () => ({ default: { next: () => (config: unknown) => config } }));
vi.mock('@next/bundle-analyzer', () => ({ default: () => (config: unknown) => config }));
vi.mock('@sentry/nextjs/config', () => ({ withSentryConfig: (config: unknown) => config }));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('serverActionAllowedOrigins', () => {
  it('allows the dev server and the app host in development', () => {
    expect(serverActionAllowedOrigins('development', 'http://localhost:3000')).toEqual([
      DEV_SERVER_ORIGIN,
      'localhost:3000',
    ]);
    expect(serverActionAllowedOrigins('development', undefined)).toEqual([DEV_SERVER_ORIGIN]);
  });

  it('never allows localhost:3000 in production or test, only the app host', () => {
    expect(serverActionAllowedOrigins('production', 'https://mikeodnis.dev')).toEqual([
      'mikeodnis.dev',
    ]);
    expect(serverActionAllowedOrigins('test', 'https://mikeodnis.dev')).toEqual(['mikeodnis.dev']);
    expect(serverActionAllowedOrigins(undefined, 'https://mikeodnis.dev')).toEqual([
      'mikeodnis.dev',
    ]);
  });

  it('gives Next hosts (with a port when there is one), never a full URL or an empty entry', () => {
    expect(serverActionAllowedOrigins('production', 'https://preview.example.test:8443/x')).toEqual(
      ['preview.example.test:8443'],
    );
    expect(serverActionAllowedOrigins('production', '')).toEqual([]);
    expect(serverActionAllowedOrigins('production', 'not a url')).toEqual([]);
    expect(serverActionAllowedOrigins('production', undefined)).toEqual([]);
  });
});

describe('next.config.ts serverActions.allowedOrigins', () => {
  async function allowedOriginsFor(nodeEnv: string): Promise<unknown> {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', nodeEnv);
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://mikeodnis.dev');
    // The config's optional optimisation lists may be missing here; that warning isn't under test.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const { default: config } = await import('../../../next.config');
      return config.experimental?.serverActions?.allowedOrigins;
    } finally {
      warn.mockRestore();
    }
  }

  it('leaves localhost:3000 out of a production build', async () => {
    expect(await allowedOriginsFor('production')).toEqual(['mikeodnis.dev']);
  });

  it('keeps localhost:3000 for next dev', async () => {
    expect(await allowedOriginsFor('development')).toEqual([DEV_SERVER_ORIGIN, 'mikeodnis.dev']);
  });
});
