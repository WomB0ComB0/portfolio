/**
 * Copyright 2025 Mike Odnis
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

import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['src/__tests__/**/*.test.ts', 'tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    // tests/rules needs the Firestore emulator: `bun run test:rules` (vitest.rules.config.ts).
    exclude: ['src/e2e/**', 'e2e/**', 'tests/integration/**', 'tests/rules/**', 'node_modules'],
    setupFiles: ['./tests/setup/vitest.setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: ['node_modules', 'tests/setup/**', 'e2e/**', 'src/e2e/**'],
    },
    testTimeout: 10_000,
    hookTimeout: 10_000,
    ui: true,
    open: false,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@tests': path.resolve(__dirname, './tests'),
      // The real package throws outside the react-server condition, which Vitest does not set.
      // Next resolves it itself for server components and route handlers.
      'server-only': path.resolve(__dirname, './tests/setup/server-only.ts'),
    },
  },
});
