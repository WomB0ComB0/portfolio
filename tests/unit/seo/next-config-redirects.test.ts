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
 * @file The redirects in next.config.ts, resolved the way the Next server resolves them: the route
 * list loadCustomRoutes builds from the config, the first matching route winning, matched with the
 * config's case sensitivity, and the destination compiled with the request's query. /sponsors, the
 * plural visitors guess from GitHub's own sponsor URL, lands on the /sponsor page and nowhere else.
 */

import { stringify } from 'node:querystring';
import loadCustomRoutes from 'next/dist/lib/load-custom-routes';
import { getRedirectStatus, modifyRouteRegex } from 'next/dist/lib/redirect-status';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
import { prepareDestination } from 'next/dist/shared/lib/router/utils/prepare-destination';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// next.config.ts validates the environment on import and wraps the config in build plugins. None
// of that affects redirects(), so the env is empty and each plugin hands the config back unchanged.
vi.mock('../../../src/env', () => ({ env: {}, default: {} }));
vi.mock('@million/lint', () => ({ default: { next: () => (config: unknown) => config } }));
vi.mock('@next/bundle-analyzer', () => ({ default: () => (config: unknown) => config }));
vi.mock('@sentry/nextjs/config', () => ({ withSentryConfig: (config: unknown) => config }));

type Redirect = Awaited<ReturnType<typeof loadCustomRoutes>>['redirects'][number];

let redirects: Redirect[] = [];
let caseSensitive = false;
let restrictedPaths: string[] = [];

/**
 * The status and Location the Next server answers `url` with, or null when no redirect matches.
 * Mirrors next/dist/server/lib/router-utils: each route is matched as filesystem.js builds it
 * (getPathMatch, the config's case sensitivity, /_next never redirected) and its destination is
 * compiled with the request's query as resolve-routes.js does.
 */
const redirectFor = (url: string): { location: string; statusCode: number } | null => {
  const { pathname, searchParams } = new URL(url, 'https://mikeodnis.dev');
  const query = Object.fromEntries(searchParams);
  for (const route of redirects) {
    // loadCustomRoutes marks its own trailing-slash redirect `internal`; the public type omits it.
    const isInternal = (route as Redirect & { internal?: boolean }).internal === true;
    const params = getPathMatch(route.source, {
      strict: true,
      removeUnnamedParams: true,
      sensitive: caseSensitive,
      regexModifier: (regex) => (isInternal ? regex : modifyRouteRegex(regex, restrictedPaths)),
    })(pathname);
    if (!params) continue;
    const { parsedDestination } = prepareDestination({
      appendParamsToQuery: false,
      destination: route.destination,
      params,
      query,
    });
    const search = stringify(parsedDestination.query);
    return {
      location: `${parsedDestination.pathname}${search ? `?${search}` : ''}`,
      statusCode: getRedirectStatus(route),
    };
  }
  return null;
};

beforeAll(async () => {
  // The config's optional optimisation lists may be missing here; that warning isn't under test.
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  try {
    const { default: config } = await import('../../../next.config');
    redirects = (await loadCustomRoutes(config)).redirects;
    caseSensitive = Boolean(config.experimental?.caseSensitiveRoutes);
    restrictedPaths = ['/_next'].map((path) =>
      config.basePath ? `${config.basePath}${path}` : path,
    );
  } finally {
    warn.mockRestore();
  }
});

describe('next.config.ts redirects()', () => {
  it('matches on the path alone, so this model of the server is complete', () => {
    expect(redirects.length).toBeGreaterThan(0);
    for (const route of redirects) {
      expect(route.has, route.source).toBeUndefined();
      expect(route.missing, route.source).toBeUndefined();
    }
  });

  it('sends /sponsors to /sponsor with a permanent redirect', () => {
    for (const url of ['/sponsors', '/sponsors/', '/Sponsors']) {
      expect(redirectFor(url), url).toEqual({ location: '/sponsor', statusCode: 308 });
    }
  });

  it('keeps the query string on the way to /sponsor', () => {
    expect(redirectFor('/sponsors?ref=github')).toEqual({
      location: '/sponsor?ref=github',
      statusCode: 308,
    });
  });

  it('leaves the /sponsor page, paths below /sponsors and look-alikes alone', () => {
    for (const url of ['/sponsor', '/sponsors/x', '/sponsorsx', '/api/v1/sponsors']) {
      expect(redirectFor(url), url).toBeNull();
    }
  });

  it('still sends /blog and its posts to /media', () => {
    expect(redirectFor('/blog')).toEqual({ location: '/media', statusCode: 308 });
    expect(redirectFor('/blog/a-post')).toEqual({ location: '/media/a-post', statusCode: 308 });
  });
});
