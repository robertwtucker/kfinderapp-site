# Astro Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Next.js with a static Astro build of kfinderapp.com on Vercel, with identical look, URLs, and text.

**Architecture:** A faithful port. Each Next page becomes an `.astro` page with the same markup and Tailwind classes, under one `BaseLayout`. No UI framework: the FAQ accordion becomes native `<details>`, icons become inline SVG, and `vercel.json` switches the framework preset on this branch only.

**Tech Stack:** Astro (latest stable; the blog is on 7.4.x), Tailwind CSS v4 via `@tailwindcss/vite`, TypeScript, ESLint + Prettier (blog setup), pnpm, Vercel.

**Spec:** `docs/superpowers/specs/2026-11-29-astro-migration-design.md`. Read it first; this plan does not repeat its rationale.

**Reference repo:** `/Users/robert/projects/robertwtucker-site` (the blog, already migrated). Read-only.

## Global Constraints

- URLs: `/`, `/support`, `/legal/privacy`, `/legal/terms`, `/legal/disclaimer` serve 200 with no trailing slash; `/legal/privacy/` 308s to `/legal/privacy`.
- Astro: `output: 'static'`, `trailingSlash: 'never'`, `build: { format: 'file' }`, `site: 'https://kfinderapp.com'`.
- `vercel.json`: `framework: "astro"`, `buildCommand: "pnpm build"`, `outputDirectory: "dist"`, `trailingSlash: false`, `cleanUrls: true`. Nothing else (no headers/CSP).
- Env var: `PUBLIC_TELEMETRY_DECK_APP_ID`, read via `import.meta.env`. The analytics snippet renders only when `import.meta.env.PROD` and the ID is set.
- Title: home `KFinder App`; others `<Page> | KFinder`. Description `An iOS application`. Icon `/favicon.ico`. `<html lang="en">`.
- No React, Next, Radix, CVA, clsx, tailwind-merge, lucide-react, or tw-animate-css in `package.json` at the end.
- Legal-page and FAQ text must be byte-identical in rendered `innerText` to production.
- Every source file (`.astro`, `.ts`, `.mjs`, `.css`) starts with the SPDX header: `SPDX-FileCopyrightText: (c) 2024 Robert Tucker` / `SPDX-License-Identifier: MIT` (`---` frontmatter comment in `.astro`, `/** */` in TS/CSS, `//` in `.mjs`, as in existing files).
- Prettier: no semicolons, single quotes, 100 cols, ES5 trailing commas. US English everywhere.
- Commit messages: semantic (`build:`, `feat:`, `docs:`, `test:`), ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Work on branch `release-0.3.0` (already created; the spec is committed there).

## Review Focus

1. **Slash variants of App Store-linked URLs.** `/legal/privacy/` and `/support/` must 308 to the slashless URL, not 404 or loop. Pinned in Task 6 (curl matrix on the Vercel preview; local `astro preview` doesn't emulate `cleanUrls`, so Task 2 also checks `dist/` file names).
2. **Cross-page anchor links.** Header "Features"/"Download" (`/#features`, `/#download`) clicked from `/support` must land on the home section. Pinned in Task 2, Step 6.
3. **Analytics with the env var unset or set.** Unset → no `<script>` mentioning `telemetrydeck` in `dist/`; set → exactly one POST to `nom.telemetrydeck.com` per page load. Pinned in Task 2, Step 5 and Task 6.
4. **FAQ keyboard and exclusivity.** Tab reaches each question, Enter/Space toggles it, opening one closes the open one. Pinned in Task 3, Step 4.
5. **External links.** The App Store badge and the Apple EULA link in Terms keep `target="_blank" rel="noopener noreferrer"`. Pinned in Task 4, Step 4.

---

### Task 1: Production baseline (screenshots + text)

**Files:**
- Create: `docs/migration/capture.mjs`
- Create: `docs/migration/baseline/*.png`, `docs/migration/baseline/*.txt`

**Interfaces:**
- Produces: `node docs/migration/capture.mjs <outDir> [baseUrl]`, run from a scratch dir where `playwright-core@1` is installed (pattern and header comment copied from the blog's `docs/migration/capture.mjs`). Default `baseUrl` is `https://kfinderapp.com`. Writes `<name>--<viewport>.png` (full page) and `<name>.txt` (`document.querySelector('main')?.innerText ?? document.body.innerText`, desktop pass only).

- [ ] **Step 1: Write `capture.mjs`**

Adapt the blog's script: drop the theme loop and iframe handling (this site has neither). Keep system Chrome (`channel: 'chrome'`), `waitUntil: 'networkidle'`, the scroll-through for lazy images, and `fullPage: true`.
Pages: `home: '/'`, `support: '/support'`, `privacy: '/legal/privacy'`, `terms: '/legal/terms'`, `disclaimer: '/legal/disclaimer'`, `404: '/this-page-does-not-exist'`.
Viewports: `desktop` 1440×900 @1x, `mobile` 390×844 @2x (`isMobile`, `hasTouch`).
Extra state: `support-open`, the support page after clicking the first FAQ question, waiting 400 ms for the animation to settle.

- [ ] **Step 2: Run it against production**

Run: `mkdir -p $SCRATCH/pw && cd $SCRATCH/pw && npm i playwright-core@1 && node /Users/robert/projects/kfinderapp-site/docs/migration/capture.mjs /Users/robert/projects/kfinderapp-site/docs/migration/baseline`
Expected: 14 PNGs (7 states × 2 viewports) and 6 `.txt` files. Status `200` printed for every page except `404`, which prints `404`.

- [ ] **Step 3: Commit**

```bash
git add docs/migration
git commit -m "test: capture production baseline for Astro migration"
```

---

### Task 2: Astro scaffold, shell, and home page (Next removed)

At the end of this task the repo contains no Next code. `/` and the 404 page render, while `/support` and `/legal/*` are missing until Tasks 3–4.

**Files:**
- Create: `astro.config.mjs`, `vercel.json`, `pnpm-workspace.yaml` (copy the blog's `onlyBuiltDependencies`, and add `sharp` if pnpm asks), `src/env.d.ts`
- Create: `src/config/site.ts`, `src/styles/global.css`, `src/layouts/BaseLayout.astro`
- Create: `src/components/BaseHead.astro`, `Header.astro`, `Footer.astro`, `Link.astro`, `src/components/icons/{Smartphone,LeafyGreen,Shield,ChevronDown}.astro`
- Create: `src/pages/index.astro`, `src/pages/404.astro`
- Move: `app/favicon.ico` → `public/favicon.ico`
- Replace: `package.json` (deps/scripts), `tsconfig.json`, `eslint.config.mjs`, `prettier.config.mjs`, `.gitignore` (Next block → `dist/`, `.astro/`)
- Delete: `app/page.tsx`, `app/layout.tsx`, `app/globals.css`, `components/header.tsx`, `components/footer.tsx`, `components/link.tsx`, `components/analytics/`, `components/ui/button.tsx`, `components/ui/input.tsx`, `config/site.ts`, `lib/utils.ts`, `next.config.ts`, `postcss.config.mjs`, `components.json`. Keep `app/support/` and `app/legal/` as **read-only sources** for Tasks 3–4, and exclude them from lint and `tsconfig` until then.

**Interfaces:**
- Produces:
  - `src/config/site.ts`: `default export { title: 'KFinder App', name: 'KFinder', description: 'An iOS application', baseUrl: 'https://kfinderapp.com', icon: '/favicon.ico', telemetryDeckAppId: import.meta.env.PUBLIC_TELEMETRY_DECK_APP_ID }`
  - `BaseLayout.astro` props: `{ title?: string }`. Absent → `site.title`; present → `` `${title} | ${site.name}` ``. Renders `<html lang="en">`, `BaseHead`, then `<body><div class="flex min-h-dvh flex-col"><Header /><main class="flex-1"><slot /></main><Footer /></div></body>`.
  - `Link.astro` props: `{ href: string; class?: string } & rest`, with a default slot. Same rule as `components/link.tsx`: `/…` or `#…` → plain `<a>`; anything else adds `target="_blank" rel="noopener noreferrer"`.
  - Icon components: props `{ class?: string }`, and render the original `<svg>` with that class. Copy the path data **before** uninstalling: lucide from `node_modules/lucide-react/dist/esm/icons/{smartphone,leafy-green,shield}.js` (keep lucide's `fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"` and 24×24 viewBox), Radix `ChevronDownIcon` from `node_modules/@radix-ui/react-icons/dist/` (15×15 viewBox, `fill="currentColor"` path).

- [ ] **Step 1: Copy icon SVG data, then swap dependencies**

Write the four icon components first. Then remove every Next/React-era dependency (see Global Constraints) and `@ianvs/prettier-plugin-sort-imports`, `eslint-config-next`, `@tailwindcss/postcss`, `@types/react*`. Add `astro`, `@astrojs/check`, `@tailwindcss/vite`, `tailwindcss`, `typescript`, plus the blog's lint devDependencies (`@eslint/js`, `typescript-eslint`, `@typescript-eslint/parser`, `eslint-plugin-astro`, `eslint-plugin-prettier`, `eslint-config-prettier`, `globals`, `prettier`, `prettier-plugin-astro`, `prettier-plugin-tailwindcss`). Empty `pnpm.overrides` for now (Task 5 re-adds what's needed). Scripts: `dev: astro dev`, `build: astro check && astro build`, `preview: astro preview`, `typecheck: astro check`, `lint: eslint src`.

- [ ] **Step 2: Config files**

`astro.config.mjs` uses the Global Constraints values and `vite: { plugins: [tailwindcss()] }`. Base `tsconfig.json` on the blog's, with `extends: "astro/tsconfigs/strict"` and aliases `@/components/*`, `@/layouts/*`, `@/config/*`, `@/styles/*`. `eslint.config.mjs` and `prettier.config.mjs` copy the blog's (keep this repo's ESM `export default` form and SPDX header). `src/env.d.ts` declares `readonly PUBLIC_TELEMETRY_DECK_APP_ID?: string`.

- [ ] **Step 3: Styles**

`src/styles/global.css` is `app/globals.css` with only these removed: `@import 'tw-animate-css'`, `--animate-accordion-down/up`, and both `@keyframes accordion-*`. Everything else stays byte-identical.

- [ ] **Step 4: Shell and home page**

Port `BaseHead` (meta charset, viewport, title, description, icon, analytics snippet per Global Constraints, using the blog's `BaseHead.astro` lines 125–143 minus `isTestMode`). Also port `Header`, `Footer`, `index.astro`, and `404.astro` with identical classes. Home images become plain `<img>` with the same `src/alt/width/height/class` plus `loading="lazy" decoding="async"`. 404 copies Next's default not-found markup: centered `h1` "404" with a right border, then `h2` "This page could not be found.", system font.

- [ ] **Step 5: Build and inspect output**

Run: `pnpm build && ls dist dist/legal 2>/dev/null; grep -ril "telemetrydeck\|react\|__next" dist | head`
Expected: build passes (`astro check` 0 errors); `dist/index.html`, `dist/404.html`, `dist/favicon.ico` exist; grep prints nothing (env var unset).
Then run: `PUBLIC_TELEMETRY_DECK_APP_ID=test pnpm build && grep -c "nom.telemetrydeck.com" dist/index.html`
Expected: `1`.

- [ ] **Step 6: Anchor-link and visual check**

Run `pnpm preview`, then from the 404 page click the header "Features" link.
Expected: it lands on `/#features` with that section scrolled into view. Then run `capture.mjs` against `http://localhost:4321` into `$SCRATCH/after`, and compare `home` and `404` PNGs to the baseline visually.
Expected: no differences beyond antialiasing. Image byte size may differ.

- [ ] **Step 7: Lint and commit**

Run: `pnpm lint`. Expected: 0 errors.

```bash
git add -A
git commit -m "build: replace Next.js with Astro shell and home page"
```

---

### Task 3: Support page with native FAQ accordion

**Files:**
- Create: `src/components/Faq.astro`, `src/pages/support.astro`
- Delete: `app/support/`, `components/ui/accordion.tsx`

**Interfaces:**
- Consumes: `BaseLayout` (`title="Support"`), `icons/ChevronDown.astro`.
- Produces: `Faq.astro` with no props. The three Q&As are copied verbatim from `app/support/faq.tsx` as a frontmatter array.

- [ ] **Step 1: Implement `Faq.astro`**

Wrapper, heading, and intro `<p>` use the same classes as `faq.tsx`. Each item is `<details name="faq" class="group border-b">`. The `<summary>` carries the trigger classes from `accordion.tsx` (`flex flex-1 items-center justify-between py-4 text-left text-sm font-medium transition-all hover:underline`) plus `cursor-pointer list-none [&::-webkit-details-marker]:hidden`, and ends with the chevron (`text-muted-foreground size-4 shrink-0 transition-transform duration-200 group-open:rotate-180`). The answer goes in `<div class="overflow-hidden text-sm"><div class="pb-4 pt-0">…</div></div>`.

- [ ] **Step 2: Build**

Run: `pnpm build && test -f dist/support.html && echo ok`. Expected: `ok`.

- [ ] **Step 3: Visual + text parity**

Re-run `capture.mjs` against `pnpm preview`, then `diff docs/migration/baseline/support.txt $SCRATCH/after/support.txt`.
Expected: no diff; `support` and `support-open` PNGs match the baseline.

- [ ] **Step 4: Keyboard and exclusivity**

In the preview, Tab to the first question and press Enter: it opens. Tab to the second and press Space: it opens and the first closes.
Expected: exactly one `details[open]` at a time (`document.querySelectorAll('details[open]').length === 1`).

- [ ] **Step 5: Lint and commit**

```bash
pnpm lint
git add -A
git commit -m "feat: port support page with native details accordion"
```

---

### Task 4: Legal pages

**Files:**
- Create: `src/pages/legal/privacy.astro`, `terms.astro`, `disclaimer.astro`
- Delete: `app/` (now empty), `components/` (now empty)

**Interfaces:**
- Consumes: `BaseLayout` (titles `Privacy Policy`, `Terms of Service`, `Disclaimer`; confirm each against its `metadata.title`), `Link.astro` (Terms' Apple EULA link).

- [ ] **Step 1: Port the three pages**

Mechanical changes only: `className` → `class`, `&apos;` → `'`, `{' '}`/`{'.'}` → literal text, `<Link>` → `Link.astro`. Same elements, ids, and classes. Remove the `app/` and `components/` lint/tsconfig exclusions from Task 2.

- [ ] **Step 2: Build**

Run: `pnpm build && ls dist/legal`. Expected: `disclaimer.html privacy.html terms.html`.

- [ ] **Step 3: Text parity (anti-goal: no wording change)**

Re-run `capture.mjs` against `pnpm preview`, then `for p in privacy terms disclaimer; do diff docs/migration/baseline/$p.txt $SCRATCH/after/$p.txt && echo "$p ok"; done`.
Expected: three `ok` lines, and the PNGs match the baseline.

- [ ] **Step 4: External links**

Run: `grep -o '<a[^>]*apple.com[^>]*>' dist/legal/terms.html dist/index.html`
Expected: both the EULA link and the App Store badge link include `target="_blank"` and `rel="noopener noreferrer"`.

- [ ] **Step 5: Lint and commit**

```bash
pnpm lint
git add -A
git commit -m "feat: port legal pages"
```

---

### Task 5: Overrides, docs, version

**Files:**
- Modify: `package.json` (`version: "0.3.0"`, `pnpm.overrides`), `CLAUDE.md`, `README.md`

- [ ] **Step 1: Security overrides**

Run: `pnpm audit`. Re-add a `pnpm.overrides` pin only for an advisory that still appears, using the same `pkg@<fixed` form as before.
Expected: `pnpm audit` reports no known vulnerabilities.

- [ ] **Step 2: Docs**

Rewrite `CLAUDE.md` for the Astro stack. Cover the commands, the `src/` structure, the `Link.astro` rule, the slash/URL constraint with its App Store reason, `PUBLIC_TELEMETRY_DECK_APP_ID`, the blog-style Prettier/ESLint, and `docs/migration/capture.mjs`. Keep the Workflow section. Update `README.md`'s stack and commands.

- [ ] **Step 3: Full local verification**

Run: `rm -rf dist && pnpm install --frozen-lockfile && pnpm build && pnpm lint`. Expected: all pass. Then confirm that `package.json` lists none of the packages forbidden in Global Constraints.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "build: bump to v0.3.0; update docs for Astro"
```

---

### Task 6: Vercel preview verification and PR

Needs Robert: before Step 2, add `PUBLIC_TELEMETRY_DECK_APP_ID` (same value as `TELEMETRY_DECK_APP_ID`) in the Vercel dashboard for Production and Preview.

- [ ] **Step 1: Push the branch**

Run: `git push -u origin release-0.3.0`. Expected: Vercel builds a preview with the Astro preset (check the deployment log for `astro build`).

- [ ] **Step 2: URL matrix against the preview URL `$P`**

```bash
for u in / /support /legal/privacy /legal/terms /legal/disclaimer /favicon.ico; do
  printf '%s ' "$u"; curl -s -o /dev/null -w '%{http_code}\n' "$P$u"; done      # all 200
for u in /support/ /legal/privacy/ /legal/terms/ /legal/disclaimer/; do
  curl -sI "$P$u" | grep -iE '^(HTTP|location)'; done                          # 308 → slashless
curl -s -o /dev/null -w '%{http_code}\n' "$P/this-page-does-not-exist"          # 404
```

Expected as commented. Preview deployments may sit behind Vercel auth; if so, use the bypass token or ask Robert.

- [ ] **Step 3: Screenshots, text, analytics on the preview**

Run `capture.mjs` against `$P` into `$SCRATCH/preview` and diff the `.txt` files against the baseline. Expected: no diff, and the PNGs match. In a browser on `$P/`, the network tab shows exactly one POST to `nom.telemetrydeck.com` per page load.

- [ ] **Step 4: Open the PR**

Title: `build: migrate from Next.js to Astro (v0.3.0)`. The body summarizes the change, links the spec and plan, lists the verification results, and lists Robert's post-merge steps (below). End it with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

---

### Task 7: After merge (with Robert)

- [ ] **Step 1:** Repeat the Task 6 Step 2 URL matrix against `https://kfinderapp.com`. Expected: same results.
- [ ] **Step 2:** Robert opens the privacy, terms, and disclaimer links from the iOS app. Expected: each page loads.
- [ ] **Step 3:** Robert removes `TELEMETRY_DECK_APP_ID` from Vercel, then confirms TelemetryDeck still receives production pageviews.
- [ ] **Step 4:** File GH issues (unmilestoned): "Move hosting to AWS S3 + CloudFront", plus any deferred item or parity override found during the port. Mention `public/placeholder.svg` (unused) in the PR or an issue; don't delete it.
