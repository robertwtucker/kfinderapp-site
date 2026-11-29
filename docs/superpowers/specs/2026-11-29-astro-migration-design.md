# Astro Migration Design (v0.3.0)

Replace Next.js with Astro (static output) on kfinderapp.com, **without changing the site's look, URLs, or content**. Hosting stays on Vercel for this release; moving to AWS S3 + CloudFront is a separate follow-up, same order as the blog (robertwtucker-site v0.4.0).

## Intent

The site is five static pages. Next.js is overhead here: its dependency tree drives the monthly Dependabot releases and the 11 `pnpm.overrides` security pins in `package.json`. The goal is a smaller, quieter dependency surface. Success means the site looks and behaves the same, and the dependency list shrinks to roughly Astro + Tailwind + lint tooling.

## Goals

- Fully static output. No framework runtime shipped to the browser (no React, no Radix).
- Visual parity with production on every route, at desktop and mobile widths.
- Every public URL keeps working with today's slash behavior (below).
- Remove Next.js, React, Radix, CVA, clsx, tailwind-merge, lucide-react, tw-animate-css, and the shadcn scaffolding.
- Drop every `pnpm.overrides` entry the new dependency tree no longer needs.

## Non-goals

- Moving hosting to AWS (separate follow-up issue, filed when this plan closes).
- Redesigning anything, or fixing pre-existing quirks (e.g. the unused `.dark` theme tokens, "© 2024" in the footer).
- Converting legal pages to Markdown (rejected for this release; see Approaches).
- Image optimization via `astro:assets`.

## Anti-goals (failure even if it "works")

- Any URL change, redirect added in front of a linked URL, or 404 on a path that works today. The iOS app hard-codes `https://kfinderapp.com/legal/{privacy,terms,disclaimer}`, and App Store Connect links `/support` and the privacy policy.
- Any wording change in the legal pages.
- Analytics silently going dark.

## Constraints

- **URL behavior (verified against production 2026-11-29):** `/support`, `/legal/privacy` etc. serve 200 with no trailing slash; `/legal/privacy/` 308-redirects to `/legal/privacy`. The new build must reproduce this exactly. Use Astro `trailingSlash: 'never'`, `build.format: 'file'`, and in `vercel.json` `"trailingSlash": false` plus `"cleanUrls": true` (so `legal/privacy.html` serves at `/legal/privacy`). The `.html` URLs that `cleanUrls` redirects never existed publicly, so that redirect is harmless.
- **Vercel cutover:** follow the blog's pattern (its `vercel.json` survives only in history: `git -C ../robertwtucker-site show f84ee16:vercel.json`). Copy only `framework: "astro"`, `buildCommand`, and `outputDirectory: "dist"`; not its CSP/security headers (this site has none today) or its `trailingSlash: true`. Setting these in-repo means so `master` keeps building as Next until the merge and the Vercel preview for the branch builds as Astro. No dashboard framework change needed.
- **Env var:** Astro only exposes `PUBLIC_`-prefixed vars to pages. Rename `TELEMETRY_DECK_APP_ID` → `PUBLIC_TELEMETRY_DECK_APP_ID`. Robert adds the new var in the Vercel dashboard (Production and Preview) **before** merge; the old one is removed after cutover is verified.
- Conventions stay: SPDX headers on every source file, Prettier (no semicolons, single quotes, 100 cols, ES5 trailing commas), pnpm, CI builds on push/PR with Node 24, semantic PR title.

## Approaches

| Approach | Trade-off | Outcome |
| --- | --- | --- |
| **A. Faithful port**: each page becomes an `.astro` file with identical markup and Tailwind classes (`className` → `class`), legal pages included | Lowest risk, exact parity, legal text untouched. Legal edits stay HTML edits. | **Chosen.** Legal pages haven't changed since Nov 2024; the goal is less maintenance, not easier authoring. |
| B. Port + content-ify: legal pages to Markdown + typography plugin, FAQ to a data file | Easier future text edits, but legal pages restyle (parity break), adds a dependency, two changes in one | Rejected for now |

Process decision: **one branch that replaces Next outright** (`release-0.3.0`), not Astro scaffolded alongside Next as the blog did. Five pages don't justify coexistence; the "before" baseline comes from production.

## Design

### Structure (mirrors the blog's layout)

```text
src/
  pages/        index.astro, support.astro, 404.astro,
                legal/privacy.astro, legal/terms.astro, legal/disclaimer.astro
  layouts/      BaseLayout.astro   (html/head/body, Header, main, Footer)
  components/   BaseHead.astro, Header.astro, Footer.astro, Link.astro, Faq.astro
  config/       site.ts
  styles/       global.css
public/         favicon.ico (moved from app/), kfinderapp-home-view.png, app-store-download.svg
```

Path aliases follow the blog (`@/components/*`, `@/layouts/*`, `@/config/*`, `@/styles/*` → `src/`).

### Page-by-page

- **Head (`BaseHead`)**: must emit what Next emits today: `<meta charset>`, viewport `width=device-width, initial-scale=1`, `<title>` using template `"%s | KFinder"` (home uses the default `"KFinder App"`), `<meta name="description" content="An iOS application">`, `<link rel="icon" href="/favicon.ico">`. `lang="en"` on `<html>`. Page titles: Support, Privacy Policy, Terms of Service / Disclaimer (take each from its current `metadata.title`).
- **Home, Header, Footer, legal pages**: straight port. `{' '}` / `{'.'}` JSX spacers and `&apos;` become literal text; JSX comments in `app/page.tsx` (the commented-out Google Play link) can be dropped or kept as HTML comments, builder's call.
- **`Link.astro`**: same three-way rule as `components/link.tsx`: internal (`/…`) and anchor (`#…`) → plain `<a>`; external → `target="_blank" rel="noopener noreferrer"`. No client-side routing (every page is a full load, which is fine for five pages).
- **Images**: `next/image` → plain `<img>` from `public/` with the same `width`/`height`/`alt`/classes, `loading="lazy" decoding="async"` (what `next/image` did). The PNG is 67 KB, so no optimization pipeline. (Builder call made by design author.)
- **Icons**: lucide `Smartphone`, `LeafyGreen`, `Shield` and Radix `ChevronDownIcon` become inline SVGs copied from the icon sources, keeping the size/color classes. No icon package.
- **FAQ accordion (`Faq.astro`)**: Radix accordion → `<details name="faq">` per item. The shared `name` makes them mutually exclusive, which matches Radix `type="single" collapsible`. Keep the `border-b` item, trigger, and content classes; rotate the chevron with `group-open:rotate-180` (or equivalent). Open/close animation is optional; no JS. Hide the native disclosure marker so it looks the same as today.
- **404**: `src/pages/404.astro` inside `BaseLayout`, mirroring Next's default not-found page in text and look ("404" with a right border beside "This page could not be found.", system font) so it matches the baseline screenshot. Vercel serves `404.html` for unknown paths.
- **Analytics**: replace the Next `<Script>` with an `is:inline` script in `BaseHead`. Use the blog's one-shot pageview `fetch` to `nom.telemetrydeck.com` (see `robertwtucker-site/src/components/BaseHead.astro`), rendered only in production builds (`import.meta.env.PROD`, which includes Vercel previews) when `PUBLIC_TELEMETRY_DECK_APP_ID` is set, so `astro dev` sends nothing. Drop the blog's `isTestMode`. This matches today's deployed behavior (one signal per full page load, production and preview) without loading the SDK from a CDN, which also eases the CSP later on AWS. No test-mode handling (non-goal). (Design author's call.)

### Styles

`app/globals.css` → `src/styles/global.css` via `@tailwindcss/vite`. Keep the `@theme inline` tokens, `:root`/`.dark` variables, `body` font, and base layer unchanged. Remove only what the port orphans: the `tw-animate-css` import and the Radix accordion keyframes/`--animate-accordion-*` tokens (they reference `--radix-accordion-content-height`). Note: Tailwind v4's `container` is unchanged by the port, so its current behavior carries over as-is.

### Tooling

- `package.json` scripts: `dev: astro dev`, `build: astro check && astro build`, `preview: astro preview`, `typecheck: astro check`, `lint: eslint src`. Version → `0.3.0`.
- ESLint/Prettier: adopt the blog's setup (`eslint-plugin-astro`, `typescript-eslint`, `prettier-plugin-astro`, `prettier-plugin-tailwindcss`) and its config files, keeping this repo's SPDX headers. Drop `@ianvs/prettier-plugin-sort-imports` and the Next ESLint configs.
- Delete: `app/`, `components/`, `lib/`, `config/` (moved to `src/config`), `next.config.ts`, `postcss.config.mjs`, `components.json`, Next-specific `tsconfig` bits (extend `astro/tsconfigs/strict`), Next entries in `.gitignore` (add `dist/`, `.astro/`).
- `pnpm.overrides`: start empty after the Astro install, run `pnpm audit`, and re-add only the pins the new tree still needs.
- `public/placeholder.svg` appears unused; mention it, don't delete it.
- Update `CLAUDE.md` and `README.md` to describe the Astro stack (commands, structure, conventions, env var).

### Verification

1. **Baseline (before any code)**: screenshots of `/`, `/support` (FAQ closed, then first item open), `/legal/privacy`, `/legal/terms`, `/legal/disclaimer`, and a 404 path, at desktop (1440) and mobile (390) widths, from `https://kfinderapp.com`. Reuse the blog's `docs/migration/capture.mjs` approach (playwright-core in a scratch dir, system Chrome). Store under `docs/migration/baseline/`.
2. **Local**: `pnpm build` (includes `astro check`) and `pnpm lint` pass; `dist/` contains no React/Next runtime; `pnpm preview` screenshots compared against the baseline.
3. **Vercel preview** (branch deploy): same screenshots, plus `curl -sI` checks: each route → 200 with no redirect; `/legal/privacy/` → 308 to `/legal/privacy`; unknown path → 404 with the custom page; the TelemetryDeck request fires once per page load (with the env var set).
4. **After merge**: repeat the curl checks against production, open the legal links from the iOS app, then remove the old `TELEMETRY_DECK_APP_ID` from Vercel.

### Release

Branch `release-0.3.0` → PR to `master` with a semantic title (e.g. `build: migrate from Next.js to Astro (v0.3.0)`). At plan close, file GH issues for: AWS S3 + CloudFront hosting move; any parity override or deferred item found during the port.

## Left to the builder

Exact Astro and Tailwind versions (latest stable; read upgrade notes if a major is new), commit granularity within the branch, file-internal component structure, and whether to animate the `<details>` open/close.
