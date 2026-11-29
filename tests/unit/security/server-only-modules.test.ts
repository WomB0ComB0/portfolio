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
 * @file The modules that hold the Google service account, and the guestbook's Firestore access.
 *
 * - The service-account loader (src/core/firebase-admin.ts) and the Google Analytics client that
 *   uses it (src/lib/api-integrations/google.ts) import 'server-only', so a client component that
 *   imports either, directly or through a barrel, fails the build instead of shipping the loader.
 * - src/core/index.ts re-exports only client-safe modules, so importing that barrel from a client
 *   component stays legal.
 * - Nothing uses the browser Firestore SDK: firestore.rules denies every client read and write,
 *   and the guestbook is read and written on the server with the Admin SDK.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

// Vitest runs from the repository root (where vitest.config.ts lives).
const ROOT = process.cwd();
const SOURCE_FILE = /\.[cm]?[jt]sx?$/;

const readSource = (file: string): string => readFileSync(join(ROOT, file), 'utf8');

/** Every source file under src, as repository-relative paths. */
const sourceFiles = (): readonly string[] =>
  (readdirSync(join(ROOT, 'src'), { recursive: true }) as string[])
    .filter((file) => SOURCE_FILE.test(file))
    .map((file) => `src/${file.split(sep).join('/')}`);

/** `import 'server-only';` as a statement of its own. */
const SERVER_ONLY_IMPORT = /^import ['"]server-only['"];?$/m;
/** The relative specifiers a barrel re-exports (`export * from './x'`, `export { a } from './x'`). */
const RE_EXPORT = /^export\s+(?:\*|\{[^}]*\})\s+from\s+['"](\.\/[^'"]+)['"]/gm;
/** The browser Firestore SDK (firebase/firestore, or a path under it) as a quoted specifier. */
const CLIENT_FIRESTORE = /['"`]firebase\/firestore(?:\/[^'"`]*)?['"`]/;

/** The source file a barrel's relative specifier names, from src/core. */
const coreModule = (specifier: string): string => {
  const base = `src/core/${specifier.slice(2)}`;
  const candidates = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`];
  const found = candidates.find((file) => sourceFiles().includes(file));
  if (!found) throw new Error(`src/core/index.ts re-exports ${specifier}, which does not exist`);
  return found;
};

describe("modules with the service account import 'server-only'", () => {
  it.each([
    'src/core/firebase-admin.ts',
    'src/lib/api-integrations/google.ts',
    'src/core/firebase-id-token.ts',
    'src/lib/guestbook/messages.ts',
  ])('%s', (file) => {
    expect(SERVER_ONLY_IMPORT.test(readSource(file))).toBe(true);
  });

  it('recognises the statement only as an import of its own (the guard itself works)', () => {
    expect(SERVER_ONLY_IMPORT.test("import 'server-only';\n")).toBe(true);
    expect(SERVER_ONLY_IMPORT.test('// import "server-only"\n')).toBe(false);
    expect(SERVER_ONLY_IMPORT.test("import { x } from 'server-only-ish';\n")).toBe(false);
  });
});

describe('the src/core barrel', () => {
  const reExports = [...readSource('src/core/index.ts').matchAll(RE_EXPORT)].map(
    (match) => match[1] ?? '',
  );

  it('re-exports the client-safe modules', () => {
    expect(reExports).toEqual(expect.arrayContaining(['./auth']));
  });

  it("re-exports no module that imports 'server-only'", () => {
    const serverOnly = reExports.filter((specifier) =>
      SERVER_ONLY_IMPORT.test(readSource(coreModule(specifier))),
    );

    expect(serverOnly).toEqual([]);
    expect(reExports).not.toContain('./firebase-admin');
  });
});

describe('the browser Firestore SDK', () => {
  it('is imported by no source file (the rules deny clients; the server uses the Admin SDK)', () => {
    const offenders = sourceFiles().filter((file) => CLIENT_FIRESTORE.test(readSource(file)));

    expect(offenders).toEqual([]);
  });

  it('is found however it is quoted, and the Admin SDK is not mistaken for it', () => {
    expect(CLIENT_FIRESTORE.test("import { getDocs } from 'firebase/firestore';")).toBe(true);
    expect(CLIENT_FIRESTORE.test('await import("firebase/firestore/lite")')).toBe(true);
    expect(CLIENT_FIRESTORE.test("from 'firebase-admin/firestore'")).toBe(false);
  });
});
