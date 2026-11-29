<!--
  Copyright (c) 2026 Mike Odnis

  Permission is hereby granted, free of charge, to any person obtaining a copy
  of this software and associated documentation files (the "Software"), to deal
  in the Software without restriction, including without limitation the rights
  to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
  copies of the Software, and to permit persons to whom the Software is
  furnished to do so, subject to the following conditions:

  The above copyright notice and this permission notice shall be included in all
  copies or substantial portions of the Software.

  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
  IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
  FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
  AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
  LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
  OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
  SOFTWARE.
-->

# Copilot Instructions for AI Coding Agents

## Project Overview

- This is a Next.js (App Router) + TypeScript application for a personal portfolio, blog, and
  interactive dashboard for Mike Odnis.
- The app integrates with Firebase (Auth, Firestore), Stripe, Spotify, GitHub, Google Analytics,
  Lanyard (Discord), and WakaTime APIs.
- **Observability:** Integrates **Sentry** and **Vercel OpenTelemetry** for tracing and error
  tracking (`src/instrumentation.ts`).
- **Service worker:** none. `public/sw.js` only retires the worker that older builds registered
  at `/sw.js`; keep it published and don't add a fetch handler to it.

## Key Architectural Patterns

- **App Router**: All page routes are in `src/app/(routes)`; API endpoints are in `src/app/api` (not
  `/pages/api`).
- **API Layer**: All server-side logic and third-party integrations are in `src/app/api/v1/`. The
  catch-all route (`src/app/api/v1/[[...route]]/route.ts`) is an **Elysia.js** server instance,
  handling rate limiting, CORS, and OpenTelemetry tracing for internal API calls. Security headers
  for `/api` come from `next.config.ts` (`src/config/security-headers.ts`), not from Elysia.
- **Detail Pages/Dialogs**: Experience, project and place details are normal routes. Photo/video
  dialogs are route-local or shared console components; they do not rely on parallel `@modal` routes.
- **Providers**: Application wrappers live in `src/app/_providers/` and `src/providers/`.
- **State Management**: Uses **TanStack React Query** for remote client data and React state/hooks
  for local UI and authentication. Firebase Auth and Firestore support the guestbook.
- **Data Fetching**: Server pages call server loaders directly. Client queries use the Effect
  DataLoader and fetch clients in `src/lib/http-clients/`; live polls use the lightweight JSON reader.
- **Validation**: Preserve the existing Effect Schema, Zod and Elysia validation boundaries.
- **UI & Styling**: Uses base UI components from `src/components/ui/` (built in the **shadcn/ui**
  style) and custom components like `magicui/` for effects. The fonts are **Geist** and **Geist
  Mono**, loaded with `next/font` in `src/app/fonts.ts`; the Live Console design tokens and
  utilities live in `src/styles/globals.css` (Tailwind v4, no `tailwind.config.ts`), and the
  console primitives (Tile, StatTile, PageShell, ...) in `src/components/console`.
- **Generated Code**: GraphQL types for GitHub are generated in `src/generated/` using
  `graphql-codegen`.

## Developer Workflows

- **Package Manager**: **Bun** is the primary package manager.
- **Build**: `bun run build`.
- **Dev**: `bun run dev` (starts Next.js dev server).
- **Testing (Unit)**: `bun run test` (uses **Vitest** for unit tests, configured in
  `vitest.config.ts`).
- **Testing (E2E)**: `bun run e2e:ci` (uses **Playwright** for End-to-End tests in `e2e/`).
- **Lint/Format**: `bun run lint` (uses **Biome** for JavaScript/TypeScript and **Stylelint** for
  CSS/SCSS).
- **Typecheck**: `bun run type`.
- **Bundle Analysis**: `bun run analyze` (runs build + `report-bundle-size.js`).

## Project-Specific Conventions

- **API Endpoints**: Always use `/api/v1/...` for new endpoints. Leverage Elysia.js for new backend
  routes in the catch-all. Implement caching and Zod validation where possible.
- **Client/Server Separation**: Use `'use client'` at the top of client components. Server-only code
  (e.g., `lib/blogs.ts`, `lib/get-repos.ts`) must not be imported into client components.
- **State**: Reuse the existing TanStack Query and React state/auth hooks; there is no Jotai or
  Zustand dependency.
- **Styling**: Tailwind CSS is used throughout. Use `cn` from `lib/utils.ts` for class merging.
- **Metadata/SEO**: Use helpers from `src/utils/seo/meta.ts` (`constructMetadata`, `constructViewport`) to
  manage page metadata.
- **Third-party keys**: Managed via environment variables, not hardcoded.

## Integration Points

- **Firebase**: Auth in the browser (`src/core/auth.ts`, `src/core/firebase-auth.ts`); Firestore on
  the server only, through the Admin SDK (`src/core/firebase-admin.ts`). `firestore.rules` denies
  every client read and write.
- **Stripe**: See `/api/webhook` (for Stripe webhooks), Stripe checkout utility is implemented but
  hidden in the provided files.
- **Spotify**: See `src/lib/spotify.ts`, `/api/v1/now-playing`, `/api/v1/top-artists`,
  `/api/v1/top-tracks`.
- **GitHub**: See `src/lib/get-repos.ts` (GraphQL for pinned repos), `/api/v1/github-stats` (REST
  API for stats).
- **Google Analytics**: See `src/lib/google.ts`, `/api/v1/google`.
- **Lanyard (Discord)**: See `/api/v1/lanyard`.
- **WakaTime**: See `/api/v1/wakatime`.
- **Hashnode (Blog)**: See `src/lib/blogs.ts`, `/api/v1/blog`.

## Examples

- To add a new API endpoint: create a new folder in `src/app/api/v1/`, add a `route.ts` with the
  handler (or extend the Elysia app in the catch-all), and implement caching/Zod validation.
- To add a new UI primitive: add to `src/components/ui/` and export from `src/components/index.ts`.
- To add a new provider: add to `src/providers/`, then compose in `src/providers/Providers.tsx`.

## References

- See `README.md` for a full directory and feature overview.
- See `src/app/api/v1/` for all API endpoints and integration logic.
- See `src/components/` for UI patterns and composition.
- See `src/core/` and `src/providers/` for app-wide logic and context.
- CI/CD pipelines are managed via GitHub Actions in `.github/workflows/`.
