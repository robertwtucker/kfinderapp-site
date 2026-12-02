# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Marketing website for the KFinder iOS app (anti-coagulation therapy management with Vitamin K tracking). A static site built with Astro, hosted on AWS (private S3 bucket behind CloudFront) and deployed by GitHub Actions. Migrated from Next.js in v0.3.0 and from Vercel to AWS in v0.3.1 (designs and plans in `docs/superpowers/`).

## Commands

- **Dev server**: `pnpm dev`
- **Build**: `pnpm build` (`astro check` then `astro build` → `dist/`)
- **Preview**: `pnpm preview` (serves `dist/`)
- **Typecheck**: `pnpm typecheck`
- **Lint**: `pnpm lint` (ESLint with `eslint-plugin-astro`, `typescript-eslint`, Prettier)
- **CloudFront Function tests**: `node aws/test-function.mjs` (local `node:vm`, also run by CI); `--aws` runs them through `aws cloudfront test-function` (see Hosting)
- **Package manager**: pnpm 12 (version pinned in `package.json#packageManager`; packages allowed to run install scripts are listed under `allowBuilds` in `pnpm-workspace.yaml`)

Apart from the CloudFront Function tests, there is no test suite. For visual or text regressions, `docs/migration/capture.mjs` screenshots every page and dumps its `<main>` text (usage in its header comment). Diff the output against `docs/migration/baseline/`, which was captured from production before the migration.

## Tech Stack

- Astro 7 (`output: 'static'`), TypeScript (`astro/tsconfigs/strict`)
- Tailwind CSS 4 via `@tailwindcss/vite`, CSS-first config (`@theme inline` in `src/styles/global.css`)
- CSS variables (HSL colors) for theming
- No UI framework and no client JavaScript except the analytics snippet. The support FAQ is native `<details name="faq">` (exclusive accordion), and icons are inline SVG components in `src/components/icons/`.
- TelemetryDeck analytics: `BaseHead.astro` sends one pageview per page load. It renders only in production builds (`astro build`, including PR builds in CI) when `PUBLIC_TELEMETRY_DECK_APP_ID` (a GitHub repository variable) is set.

## Architecture

**Routing**: File-based via `src/pages/`. Routes: `/`, `/support`, `/legal/privacy`, `/legal/terms`, `/legal/disclaimer`, plus `404`.

**URLs have no trailing slash, and must not change.** The iOS app hard-codes `https://kfinderapp.com/legal/{privacy,terms,disclaimer}`, and App Store Connect links `/support` and the privacy policy. `astro.config.mjs` uses `trailingSlash: 'never'` and `build.format: 'file'` (`dist/legal/privacy.html`). CloudFront serves those as slashless URLs through `aws/viewer-request.js` (see Hosting).

**Layout and components**: `src/layouts/BaseLayout.astro` (props `{ title? }`: absent gives `KFinder App`, present gives `<title> | KFinder`) wraps `BaseHead`, `Header`, `main`, and `Footer`. `src/components/Link.astro` keeps the old smart-link rule: `/…` and `#…` render plain `<a>`, and anything else opens in a new tab with `rel="noopener noreferrer"`.

**Config**: `src/config/site.ts` holds site metadata. Path aliases: `@/components/*`, `@/layouts/*`, `@/config/*`, `@/styles/*` → `src/`.

**Legal pages** are hand-written HTML in `.astro` files. Astro keeps whitespace that JSX used to strip: a line break before an inline element or component, or before punctuation after one, can add or drop a rendered space. Run `pnpm build` and check the rendered text after editing. The Terms EULA paragraph uses `<!-- prettier-ignore -->` for this reason.

## Hosting

Distribution `E1NQG4IMLEUMVY` is on CloudFront's Free flat-rate plan, which rules out custom response headers policies, so headers come from functions. Two CloudFront Functions on the default behavior hold the URL and header rules. Their source of truth is in `aws/`, and they are applied with the AWS CLI, never by CI (the deploy role can't change them):

- `aws/viewer-request.js` (`kfinderapp-viewer-request`): `www` → apex, trailing slash or `.html` → one 308 to the clean URL (query string kept), extensionless path → `<path>.html`. Its 308s carry HSTS themselves, because viewer-response functions don't run on function-generated responses.
- `aws/viewer-response.js` (`kfinderapp-viewer-response`): `Strict-Transport-Security: max-age=63072000`.
- Custom error responses: 403 and 404 → `/404.html` with status 404. S3 answers 403 for a missing key, since CloudFront can't list the bucket.

To change a function, edit it and `aws/functions.tests.json`, run `node aws/test-function.mjs`, then `update-function` (DEVELOPMENT) → `node aws/test-function.mjs --aws` → `publish-function`. `test-function` can't supply a raw query string (`request.rawQueryString()` returns `undefined` for any test event), so `--aws` skips the `rawQuery` cases: after publishing, check those live with `curl -sI`, e.g. `'https://kfinderapp.com/support/?b=1&a=2&b=3'` → `location: …/support?b=1&a=2&b=3`.

## Conventions

- All source files include SPDX license headers: `SPDX-FileCopyrightText: (c) 2024 Robert Tucker` and `SPDX-License-Identifier: MIT`
- Prettier: no semicolons, single quotes, 100-char line width, ES5 trailing commas; `prettier-plugin-astro` then `prettier-plugin-tailwindcss` (sorts classes)

## Workflow

- Direct commits to `master` for minor changes; feature branches for complex changes
- CI runs the CloudFront Function tests and `pnpm build` on push/PR to master (Node.js 24)
- PR titles must follow semantic commit format (enforced by CI)
- Dependabot runs monthly for npm and GitHub Actions updates (third-party actions are SHA-pinned; Dependabot bumps the SHA and version comment)
- Every push and PR builds. Pushes to `master` also run the `deploy` job (`Production` environment): GitHub OIDC → IAM role `gha-kfinderapp-site-deploy`, then upload first and delete last: `aws s3 sync` of `_astro/` (immutable, no `--delete`), everything else with `--delete` (`max-age=0, must-revalidate`), a CloudFront invalidation, and finally `_astro/` again with `--delete` to remove stale hashed assets. AWS settings are `Production` environment variables (`AWS_ROLE_ARN`, `AWS_REGION`, `S3_BUCKET`, `CF_DISTRIBUTION_ID`).
