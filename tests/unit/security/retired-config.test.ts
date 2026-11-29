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
 * @file Configuration the site no longer uses stays gone.
 *
 * - Liveblocks: no code ever used it, yet src/env.ts required a public key, so the key was inlined
 *   into every client bundle for nothing.
 * - next-csrf: its module was never applied to a route (every state-changing endpoint takes a
 *   bearer token and there are no Server Actions), so it suggested a CSRF control that did not
 *   exist while requiring a production CSRF_SECRET.
 *
 * Neither may come back by name in the env schema, its types, the env templates, docker-compose,
 * the CI workflows or the source, and next-csrf may not come back as a dependency.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

// Vitest runs from the repository root (where vitest.config.ts lives).
const ROOT = process.cwd();
const SOURCE_FILE = /\.[cm]?[jt]sx?$/;
const ENV_TEMPLATE = /^\.env.*\.example$/;
const WORKFLOWS_DIR = join('.github', 'workflows');

/** Every name the retired services used: env variables and the package. */
const RETIRED_NAME = /LIVEBLOCKS|CSRF_SECRET|next-csrf/i;

const readText = (file: string): string => readFileSync(join(ROOT, file), 'utf8');

/** src, the root files Next loads, the env templates, docker-compose and the workflows. */
function configAndSourceFiles(): string[] {
  const src = (readdirSync(join(ROOT, 'src'), { recursive: true }) as string[])
    .filter((file) => SOURCE_FILE.test(file))
    .map((file) => `src/${file.split(sep).join('/')}`);
  const rootFiles = readdirSync(ROOT).filter(
    (file) => ENV_TEMPLATE.test(file) || /^(?:next\.config|instrumentation[\w-]*)\.ts$/.test(file),
  );
  const workflows = readdirSync(join(ROOT, WORKFLOWS_DIR))
    .filter((file) => /\.ya?ml$/.test(file))
    .map((file) => `${WORKFLOWS_DIR.split(sep).join('/')}/${file}`);
  return [...src, ...rootFiles, 'docker-compose.yml', ...workflows];
}

describe('retired Liveblocks and next-csrf configuration', () => {
  it('is named nowhere in the env schema, templates, compose file, workflows or source', () => {
    const offenders = configAndSourceFiles().filter((file) => RETIRED_NAME.test(readText(file)));

    expect(offenders).toEqual([]);
  });

  it('scans the files that name variables (the walker found them)', () => {
    const files = configAndSourceFiles();

    expect(files).toEqual(
      expect.arrayContaining([
        'src/env.ts',
        'src/types/env.d.ts',
        '.env.example',
        'docker-compose.yml',
        '.github/workflows/build.yml',
      ]),
    );
  });

  it('matches every retired name (the guard itself works)', () => {
    expect(RETIRED_NAME.test('NEXT_PUBLIC_LIVEBLOCKS_PUBLIC_KEY=')).toBe(true);
    expect(RETIRED_NAME.test('LIVEBLOCKS_API_KEY_PROD: z.string()')).toBe(true);
    expect(RETIRED_NAME.test('      - CSRF_SECRET=')).toBe(true);
    expect(RETIRED_NAME.test("import { nextCsrf } from 'next-csrf';")).toBe(true);
    expect(RETIRED_NAME.test("'X-CSRF-Token, X-Requested-With'")).toBe(false);
  });

  it('is not a dependency, and the CSRF module is gone', () => {
    const pkg = JSON.parse(readText('package.json')) as Record<string, Record<string, string>>;
    const dependencies = { ...pkg.dependencies, ...pkg.devDependencies };

    expect(dependencies).not.toHaveProperty('next-csrf');
    expect(existsSync(join(ROOT, 'src/lib/security/csrf.ts'))).toBe(false);
  });
});
