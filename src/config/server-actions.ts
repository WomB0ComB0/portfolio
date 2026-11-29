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
 * @file The extra origins next.config.ts lets call Server Actions
 * (`experimental.serverActions.allowedOrigins`).
 *
 * Next always accepts a Server Action whose Origin host matches the request's host; this list is
 * only for other hosts. Next compares the Origin's host (`name[:port]`, no scheme) against each
 * entry, so the app URL is reduced to its host here: a full URL would never match.
 *
 * The local dev server is allowed in development only. A production build never trusts
 * localhost: the site has no Server Actions today, and one added later must not accept calls from
 * a page on someone's machine.
 */

/** The `next dev` server's host. */
export const DEV_SERVER_ORIGIN = 'localhost:3000';

/** The host of `url`, or undefined when it is missing or not a URL. */
function hostOf(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).host || undefined;
  } catch {
    return undefined;
  }
}

/**
 * The hosts, besides the request's own, that may call Server Actions.
 *
 * @param nodeEnv - `process.env.NODE_ENV` when Next loads the config.
 * @param appUrl - `NEXT_PUBLIC_APP_URL`, the site's public URL.
 * @returns The app URL's host, and the dev server's host in development only.
 */
export function serverActionAllowedOrigins(
  nodeEnv: string | undefined,
  appUrl: string | undefined,
): string[] {
  const devOrigins = nodeEnv === 'development' ? [DEV_SERVER_ORIGIN] : [];
  const appHost = hostOf(appUrl);
  return appHost ? [...devOrigins, appHost] : devOrigins;
}
