# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Marketing website for the KFinder iOS app (anti-coagulation therapy management with Vitamin K tracking). A static site built with Astro, deployed on Vercel. Migrated from Next.js in v0.3.0 (design and plan in `docs/superpowers/`).

## Commands

- **Dev server**: `pnpm dev`
- **Build**: `pnpm build` (`astro check` then `astro build` → `dist/`)
- **Preview**: `pnpm preview` (serves `dist/`)
- **Typecheck**: `pnpm typecheck`
- **Lint**: `pnpm lint` (ESLint with `eslint-plugin-astro`, `typescript-eslint`, Prettier)
- **Package manager**: pnpm (version pinned in `package.json#packageManager`)

There is no test suite. For visual or text regressions, `docs/migration/capture.mjs` screenshots every page and dumps its `<main>` text (usage in its header comment). Diff the output against `docs/migration/baseline/`, which was captured from production before the migration.

## Tech Stack

- Astro 7 (`output: 'static'`), TypeScript (`astro/tsconfigs/strict`)
- Tailwind CSS 4 via `@tailwindcss/vite`, CSS-first config (`@theme inline` in `src/styles/global.css`)
- CSS variables (HSL colors) for theming
- No UI framework and no client JavaScript except the analytics snippet. The support FAQ is native `<details name="faq">` (exclusive accordion), and icons are inline SVG components in `src/components/icons/`.
- TelemetryDeck analytics: `BaseHead.astro` sends one pageview per page load. It renders only in production builds (which include Vercel previews) when `PUBLIC_TELEMETRY_DECK_APP_ID` is set.

## Architecture

**Routing**: File-based via `src/pages/`. Routes: `/`, `/support`, `/legal/privacy`, `/legal/terms`, `/legal/disclaimer`, plus `404`.

**URLs have no trailing slash, and must not change.** The iOS app hard-codes `https://kfinderapp.com/legal/{privacy,terms,disclaimer}`, and App Store Connect links `/support` and the privacy policy. `astro.config.mjs` uses `trailingSlash: 'never'` and `build.format: 'file'` (`dist/legal/privacy.html`). `vercel.json` adds `cleanUrls: true` (serves `/legal/privacy`) and `trailingSlash: false` (308s `/legal/privacy/` to it).

**Layout and components**: `src/layouts/BaseLayout.astro` (props `{ title? }`: absent gives `KFinder App`, present gives `<title> | KFinder`) wraps `BaseHead`, `Header`, `main`, and `Footer`. `src/components/Link.astro` keeps the old smart-link rule: `/…` and `#…` render plain `<a>`, and anything else opens in a new tab with `rel="noopener noreferrer"`.

**Config**: `src/config/site.ts` holds site metadata. Path aliases: `@/components/*`, `@/layouts/*`, `@/config/*`, `@/styles/*` → `src/`.

**Legal pages** are hand-written HTML in `.astro` files. Astro keeps whitespace that JSX used to strip: a line break before an inline element or component, or before punctuation after one, can add or drop a rendered space. Run `pnpm build` and check the rendered text after editing. The Terms EULA paragraph uses `<!-- prettier-ignore -->` for this reason.

## Conventions

- All source files include SPDX license headers: `SPDX-FileCopyrightText: (c) 2024 Robert Tucker` and `SPDX-License-Identifier: MIT`
- Prettier: no semicolons, single quotes, 100-char line width, ES5 trailing commas; `prettier-plugin-astro` then `prettier-plugin-tailwindcss` (sorts classes)

## Workflow

- Direct commits to `master` for minor changes; feature branches for complex changes
- CI runs `pnpm build` on push/PR to master (Node.js 24)
- PR titles must follow semantic commit format (enforced by CI)
- Dependabot runs monthly for npm dependency updates
- Vercel build settings (`framework`, `buildCommand`, `outputDirectory`) live in `vercel.json`, not the dashboard
