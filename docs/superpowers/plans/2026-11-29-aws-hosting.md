# AWS Hosting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve kfinderapp.com from S3 + CloudFront (distribution `E1NQG4IMLEUMVY`), deployed by GitHub Actions, with every URL behaving as it does on Vercel today.

**Architecture:** One cloudfront-js-2.0 viewer-request function (source in `aws/`, tested locally and with `aws cloudfront test-function`) holds the URL rules. Error responses map 403/404 to `/404.html`, and a custom headers policy adds HSTS. CI's new `deploy` job syncs `dist/` to the bucket and invalidates. DNS flips last, and Vercel stays live as the rollback until it's verified.

**Tech Stack:** AWS CLI v2, CloudFront Functions (cloudfront-js-2.0), GitHub Actions with OIDC, Node 24 (test runner, `node:vm`).

**Spec:** `docs/superpowers/specs/2026-11-29-aws-hosting-design.md`

## Global Constraints

- **Show first:** before any AWS or GitHub-settings change, show Robert the exact command and the config diff, and wait for his OK. Read-only commands don't need this.
- **No URL changes:** `/`, `/support` and `/legal/{privacy,terms,disclaimer}` return 200 with no redirect. `/x/` and `/x.html` 308 to `/x`. An unknown path returns 404 with the custom page.
- **Redirects:** 308, with the query string preserved, and one hop to the canonical URL.
- **HSTS:** `max-age=63072000`, with no `includeSubDomains` or `preload`.
- **Caching:** `_astro/*` uses `public,max-age=31536000,immutable`; everything else uses `public,max-age=0,must-revalidate`.
- **IDs:**
  - Bucket `kfinderapp.com` (us-east-1), distribution `E1NQG4IMLEUMVY`, domain `d39sx10txqioq5.cloudfront.net`.
  - Role `gha-kfinderapp-site-deploy`, which trusts GitHub environment `production`.
  - Function name `kfinderapp-viewer-request`; headers policy `kfinderapp-hsts`.
- **Conventions:**
  - SPDX headers on new source files.
  - Prettier style (no semicolons, single quotes, 100 cols).
  - Semantic PR titles.
  - Commit and push only per these steps; merging is Robert's call.

## Review Focus

1. A www host combined with a trailing slash or `.html` gets one 308 straight to `https://kfinderapp.com/<clean>`, not two hops.
2. A multi-value query string (`?a=1&a=2`) survives a redirect in order.
3. Percent-encoded paths (`/legal/privacy%20x`) are passed through or rewritten without decoding.
4. Dotted names in earlier path segments (`/.well-known/x`): only the last segment decides "has an extension". `/.well-known/x` is rewritten to `.html` and gets a 404, which is correct because nothing lives there.
5. A HEAD request behaves like GET; the function doesn't branch on method.

Tests for items 1–4 are in Task 1. Item 5 is a curl check in Task 4.

---

### Task 1: Viewer-request function and tests

**Files:**
- Create: `aws/viewer-request.js`
- Create: `aws/viewer-request.tests.json`
- Create: `aws/test-function.mjs`

**Interfaces:**
- Produces: `function handler(event)`, cloudfront-js-2.0 with no `export`.
  - Redirects return `{ statusCode: 308, statusDescription: 'Permanent Redirect', headers: { location: { value } } }`.
  - Otherwise it returns the request with `uri` possibly rewritten.
- Produces: `node aws/test-function.mjs [--aws]`. With no flag, it evaluates `viewer-request.js` in a `node:vm` context and calls `handler`. With `--aws`, it runs each case through `aws cloudfront test-function --name kfinderapp-viewer-request --stage DEVELOPMENT --if-match <etag>`. It prints one line per case and exits 1 on any mismatch.
- Test case shape: `{ "name", "host", "uri", "querystring"?: {...cf-js-2.0 shape}, "expect": { "redirect": "<location>" } | { "uri": "<rewritten>" } }`.

**Canonicalization rule** (an algorithm the tests don't fully determine):

```text
host  = request.headers.host.value
path  = uri with trailing '/' stripped (keep '/' for root)
path  = path ending '.html' → strip it; '/index' → '/'
canonHost = host === 'www.kfinderapp.com' ? 'kfinderapp.com' : host
if path !== uri or canonHost !== host → 308 to `https://${canonHost}${path}${qs}`
else if last segment has no '.' and path !== '/' → request.uri = path + '.html'
return request
```

`qs` is rebuilt from `request.querystring`, which has a `value` and an optional `multiValue[]` per key. Keys and values are already URL-encoded, so they're joined with `&` and `=` without re-encoding. An empty query gives `''`.

**Ruling vs spec:** redirects keep the request's host. They don't hard-code `kfinderapp.com`, except for the www rule. That way the `d39…cloudfront.net` checks in Task 4 stay on CloudFront instead of bouncing to Vercel, and in production the host is `kfinderapp.com` anyway.

- [ ] **Step 1: Write the tests.** Create `aws/viewer-request.tests.json` with these cases. Host is `kfinderapp.com` unless noted.

| name | host | uri | qs | expect |
| --- | --- | --- | --- | --- |
| root passes | | `/` | | uri `/` |
| support rewrites | | `/support` | | uri `/support.html` |
| legal rewrites | | `/legal/privacy` | | uri `/legal/privacy.html` |
| 404 path rewrites | | `/404` | | uri `/404.html` |
| unknown rewrites | | `/this-page-does-not-exist` | | uri `/this-page-does-not-exist.html` |
| asset passes | | `/favicon.ico` | | uri `/favicon.ico` |
| hashed css passes | | `/_astro/BaseLayout.DZAenGnj.css` | | uri unchanged |
| slash redirects | | `/support/` | | redirect `https://kfinderapp.com/support` |
| nested slash redirects | | `/legal/privacy/` | | redirect `https://kfinderapp.com/legal/privacy` |
| double slash redirects | | `/support//` | | redirect `https://kfinderapp.com/support` |
| html redirects | | `/legal/terms.html` | | redirect `https://kfinderapp.com/legal/terms` |
| index.html redirects | | `/index.html` | | redirect `https://kfinderapp.com/` |
| query kept | | `/support/` | `{"a":{"value":"1"}}` | redirect `https://kfinderapp.com/support?a=1` |
| multi-value query kept | | `/support.html` | `{"a":{"value":"1","multiValue":[{"value":"1"},{"value":"2"}]}}` | redirect `…/support?a=1&a=2` |
| www root | `www.kfinderapp.com` | `/` | | redirect `https://kfinderapp.com/` |
| www page | `www.kfinderapp.com` | `/legal/privacy` | | redirect `https://kfinderapp.com/legal/privacy` |
| www + slash one hop | `www.kfinderapp.com` | `/legal/privacy/` | | redirect `https://kfinderapp.com/legal/privacy` |
| cloudfront host rewrites | `d39sx10txqioq5.cloudfront.net` | `/support` | | uri `/support.html` |
| cloudfront host slash keeps host | `d39sx10txqioq5.cloudfront.net` | `/support/` | | redirect `https://d39sx10txqioq5.cloudfront.net/support` |
| encoded path untouched | | `/legal/privacy%20x` | | uri `/legal/privacy%20x.html` |
| dot in earlier segment | | `/.well-known/x` | | uri `/.well-known/x.html` |

- [ ] **Step 2: Write `aws/test-function.mjs` (local mode only for now), and run it with a `viewer-request.js` that just returns `event.request`.**
  Run: `node aws/test-function.mjs`
  Expected: FAIL. The pass-through cases pass (root, asset, css). The rewrite and redirect cases fail, and it exits 1.
- [ ] **Step 3: Implement `handler` in `aws/viewer-request.js`** using the rule above (plain ES2020 that cloudfront-js-2.0 accepts: `const`/`let`, template literals, arrow functions; no `export`).
- [ ] **Step 4: Run it.**
  Run: `node aws/test-function.mjs`
  Expected: 21/21 pass, exit 0.
- [ ] **Step 5: Add `--aws` mode.**
  - It builds each event as `{ version: '1.0', context: { eventType: 'viewer-request' }, viewer: { ip: '1.2.3.4' }, request: { method: 'GET', uri, querystring, headers: { host: { value: host } }, cookies: {} } }`, writes it to a temp file, and calls the CLI.
  - It parses `TestResult.FunctionOutput` (a JSON string with `request` or `response`) and fails on any `FunctionErrorMessage`.
  - It can't be run until Task 2 creates the function; it's checked there.
- [ ] **Step 6: Commit.**

```bash
git add aws/
git commit -m "feat(aws): add CloudFront viewer-request URL function with tests"
```

### Task 2: Distribution configuration (AWS, show first)

**Files:** none in the repo. All changes are AWS state. Save the before and after `get-distribution-config` output to the workspace.

**Interfaces:**
- Consumes: `aws/viewer-request.js`, and `node aws/test-function.mjs --aws` from Task 1.
- Produces: LIVE function `kfinderapp-viewer-request`, plus distribution `E1NQG4IMLEUMVY` with the function, error responses and `kfinderapp-hsts`.

- [ ] **Step 1: Show and apply the new function.** Show `aws cloudfront create-function --name kfinderapp-viewer-request --function-config 'Comment=kfinderapp.com URL rules (source: aws/viewer-request.js),Runtime=cloudfront-js-2.0' --function-code fileb://aws/viewer-request.js`, wait for the OK, then run it.
  Expected: the function exists at stage DEVELOPMENT.
- [ ] **Step 2: Test on AWS.**
  Run: `node aws/test-function.mjs --aws`
  Expected: 21/21 pass. This is the same verdict as local mode, proving the vm runner models the real runtime.
- [ ] **Step 3: Show and apply the publish.** Show `aws cloudfront publish-function --name kfinderapp-viewer-request --if-match <etag>`, wait for the OK, then run it.
  Expected: the function exists at stage LIVE.
- [ ] **Step 4: Show and apply the headers policy.** Show `aws cloudfront create-response-headers-policy` with `Name=kfinderapp-hsts` and `SecurityHeadersConfig.StrictTransportSecurity={Override:true,AccessControlMaxAgeSec:63072000,IncludeSubdomains:false,Preload:false}`, wait for the OK, then run it.
  Expected: the response returns a policy Id.
- [ ] **Step 5: Show and apply the distribution update.** Get the config and ETag, then edit it with `jq`:
  - `DefaultCacheBehavior.FunctionAssociations`: one `viewer-request` entry with the LIVE function ARN.
  - `DefaultCacheBehavior.ResponseHeadersPolicyId`: the policy Id.
  - `CustomErrorResponses`: 403 and 404, each with `ResponsePagePath: /404.html`, `ResponseCode: "404"` and `ErrorCachingMinTTL: 10`.

  Show `diff` of the old and new JSON, wait for the OK, then run `update-distribution --if-match`. Wait with `aws cloudfront wait distribution-deployed`.
  Expected: Status is Deployed.
- [ ] **Step 6: Verify.**
  - Run: `curl -sI https://d39sx10txqioq5.cloudfront.net/support`
    Expected: `strict-transport-security: max-age=63072000`. The status is 404 or 403, because the bucket is still empty; that's fine.
  - Run: `curl -s -o /dev/null -w '%{http_code} %{redirect_url}' https://d39sx10txqioq5.cloudfront.net/support/`
    Expected: `308 https://d39sx10txqioq5.cloudfront.net/support`.
  - Ledger the before and after config paths.

### Task 3: CI deploy job, GitHub settings, docs, PR

**Files:**
- Modify: `.github/workflows/ci.yml`
- Modify: `package.json` (version `0.3.1`)
- Modify: `CLAUDE.md`
- Modify: `README.md`

**Interfaces:**
- Consumes: the bucket and distribution from Task 2, and role `gha-kfinderapp-site-deploy`.
- Produces: `deploy` job (environment `production`). GitHub environment `production` with variables `AWS_ROLE_ARN`, `AWS_REGION`, `S3_BUCKET` and `CF_DISTRIBUTION_ID`. Repository variable `PUBLIC_TELEMETRY_DECK_APP_ID`.

- [ ] **Step 1: Edit `ci.yml`, following the spec's Deploy section.**
  - `build` keeps this repo's step names, adds `--frozen-lockfile`, sets `env: PUBLIC_TELEMETRY_DECK_APP_ID: ${{ vars.PUBLIC_TELEMETRY_DECK_APP_ID }}`, and has `upload-artifact` on push only.
  - `deploy` mirrors `robertwtucker-site/.github/workflows/ci.yaml`'s `deploy` job, with `environment: { name: production, url: https://kfinderapp.com }`, `concurrency: production`, and `permissions: { id-token: write, contents: read }`.
  - Pin the action major versions the blog uses.
- [ ] **Step 2: Validate the workflow.**
  Run: `actionlint .github/workflows/ci.yml` if it's installed. Otherwise run `npx --yes yaml-lint`, or parse it with `node -e` using the YAML parser Astro already depends on.
  Expected: no errors.
- [ ] **Step 3: Show and apply the GitHub settings.**
  - `gh api -X PUT repos/robertwtucker/kfinderapp-site/environments/production`.
  - `gh variable set … --env production` for the four AWS variables. The role ARN comes from `aws iam get-role`.
  - `gh variable set PUBLIC_TELEMETRY_DECK_APP_ID`. The value comes from Robert (it lives in Vercel): ask him to run `! gh variable set PUBLIC_TELEMETRY_DECK_APP_ID` himself, or paste it.

  Show the commands with values, and wait for the OK.
  Expected: `gh variable list --env production` lists 4, and `gh variable list` includes the app ID.
- [ ] **Step 4: Bump the version and update the docs.**
  - Bump `package.json` to `0.3.1`.
  - `CLAUDE.md`: under Tech Stack and Workflow, the hosting line becomes "S3 + CloudFront, deployed by CI". Add the deploy-job summary, the URL rules living in `aws/viewer-request.js` (apply with the CLI, test with `node aws/test-function.mjs [--aws]`), the AWS IDs as environment variables, and HSTS from `kfinderapp-hsts`. Keep the `vercel.json` sentence until Task 5.
  - `README.md`: replace the Vercel sentence with the S3 + CloudFront and GitHub Actions deploy.
- [ ] **Step 5: Verify the build.**
  Run: `pnpm build && pnpm lint && node aws/test-function.mjs`
  Expected: all pass.
- [ ] **Step 6: Commit, push and open the PR.**
  - Commit: `ci: deploy to S3 + CloudFront with GitHub OIDC`.
  - Push `release-0.3.1`.
  - Open the PR titled `ci: move hosting to S3 + CloudFront (v0.3.1)`. Its body says `Part of #183` (not `Closes`), and notes that merging triggers the first deploy while DNS still points at Vercel.
  - Expected: the PR's CI build passes, and there's no deploy job on the PR.
- [ ] **Step 7: Robert merges.** Watch the `master` run: `gh run watch`.
  Expected: build and deploy pass, and `aws s3 ls s3://kfinderapp.com --recursive` lists the 11 `dist/` files with the right Cache-Control (`aws s3api head-object` on `index.html` and the CSS).

### Task 4: Verify on the CloudFront domain

**Files:** none. Results go to the ledger.

**Interfaces:**
- Consumes: the deployed bucket, and `docs/migration/capture.mjs` and `docs/migration/baseline/`.

- [ ] **Step 1: URL matrix** against `https://d39sx10txqioq5.cloudfront.net`.
  Expected:
  - 200 for `/`, `/support`, the 3 legal pages and the assets.
  - 308 to the slashless URL for `/support/`, `/legal/*/` and `/legal/privacy.html`.
  - `/support/?a=1` gives a 308 to `/support?a=1`.
  - `/this-page-does-not-exist` gives 404, and its body contains "This page could not be found".
  - `/404` gives 200.
  - `curl -I` (HEAD) on `/legal/privacy` gives 200.
  - Every response has HSTS.
- [ ] **Step 2: Screenshots and text.** Run `node docs/migration/capture.mjs <scratch>/aws https://d39sx10txqioq5.cloudfront.net` from the playwright scratch directory, then diff against the baseline.
  Expected: all 6 `.txt` files identical, and pixel diffs only where v0.3.0 already accepted them (home hero and icon antialiasing, Terms at about 29 px).
- [ ] **Step 3: Analytics.** Use the intercepting TelemetryDeck counter (`tdcount.mjs` in scratch, rewritten without the cookie).
  Expected: 1 POST per page load, with `appID` set.

### Task 5: DNS cutover (show first), re-verify, clean up

**Files:**
- Delete: `vercel.json`
- Modify: `CLAUDE.md` (drop the `vercel.json` sentence)

**Interfaces:**
- Consumes: the verified distribution from Task 4.

- [ ] **Step 1: Save a rollback file.** Write the current `kfinderapp.com` A and `www` CNAME record sets to the workspace as a ready-to-run rollback change batch: UPSERT of the old values, plus DELETE of the new AAAA.
- [ ] **Step 2: Show and apply the DNS change.** The change batch:
  - UPSERT `kfinderapp.com` A as an alias to `d39sx10txqioq5.cloudfront.net` (hosted zone `Z2FDTNDATAQYW2`, EvaluateTargetHealth false).
  - CREATE `kfinderapp.com` AAAA with the same alias.
  - UPSERT `www.kfinderapp.com` CNAME to `d39sx10txqioq5.cloudfront.net`, TTL 300.

  Show the JSON, wait for the OK, then apply it and run `aws route53 wait resource-record-sets-changed`.
  Expected: INSYNC.
- [ ] **Step 3: Re-verify on the real domain.** Use `dig +short` until it shows CloudFront IPs, then run the Task 4 Step 1 matrix against `https://kfinderapp.com`.
  Expected:
  - `server: CloudFront` (no `x-vercel-*`).
  - `https://www.kfinderapp.com/legal/privacy` gives a 308 to `https://kfinderapp.com/legal/privacy`.
  - The rest as in Task 4.
  - Robert opens the legal links from the iOS app.
  - If anything fails, apply the rollback batch and stop.
- [ ] **Step 4: Clean up.** Delete `vercel.json` and its `CLAUDE.md` sentence, then commit `chore: remove obviated Vercel config`. Push it as a follow-up PR (`Closes #183`), or commit it directly to `master` if Robert prefers, since it's a minor change.
  Robert then disconnects the Vercel project and removes its env vars.
  Expected: CI passes, and the deploy reruns cleanly.
