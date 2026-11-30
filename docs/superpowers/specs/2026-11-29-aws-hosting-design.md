# AWS Hosting Design (v0.3.1, #183)

Move kfinderapp.com from Vercel to the existing private S3 bucket behind CloudFront, deployed by GitHub Actions, **without changing any URL's behavior**. This follows the blog (robertwtucker-site v0.4.0), but the URL rules differ: this site has no trailing slash.

## Intent

The site is a static Astro build (v0.3.0, #182). AWS hosting finishes the move away from Vercel, the same way the blog did.

## Goals, non-goals, anti-goals

- **Goal:** every route, redirect and 404 behaves as it does on Vercel today, and pushes to `master` deploy automatically.
- **Non-goals:**
  - a content security policy, or security headers beyond today's HSTS;
  - PR preview deployments (PRs still build in CI);
  - managing infrastructure as code beyond the one function.
- **Anti-goal:** any URL change or new 404. The iOS app hard-codes `https://kfinderapp.com/legal/{privacy,terms,disclaimer}`, and App Store Connect links `/support` and the privacy policy. Analytics going dark is also a failure.

## Existing AWS state (inspected 2026-11-29)

- **Bucket** `kfinderapp.com` (us-east-1): empty and private. Its policy allows `s3:GetObject` only from distribution `E1NQG4IMLEUMVY`, through origin access control.
- **Distribution** `E1NQG4IMLEUMVY` (`d39sx10txqioq5.cloudfront.net`):
  - Already has: aliases `kfinderapp.com` and `www.kfinderapp.com`, an ACM certificate, `DefaultRootObject: index.html`, redirect-to-HTTPS, and the CachingOptimized policy.
  - Not set up yet: no functions, no custom error responses, no response headers policy.
- **Role** `gha-kfinderapp-site-deploy`:
  - Trusts OIDC subject `repo:robertwtucker/kfinderapp-site:environment:production` (case-insensitive).
  - Allowed actions: `s3:ListBucket`, `s3:PutObject` and `s3:DeleteObject` on the bucket, and `cloudfront:CreateInvalidation` on `E1NQG4IMLEUMVY`.
- **Route 53:** the zone is live.
  - `kfinderapp.com` is an A record to `216.198.79.1` (Vercel).
  - `www` is a CNAME to Vercel's DNS.
  - The ACM validation CNAMEs stay as they are.

## Approaches

| Approach | Trade-off | Outcome |
| --- | --- | --- |
| **A. One viewer-request CloudFront Function, plus error responses and an HSTS headers policy** | One small function holds all the URL rules, and it can be tested with `aws cloudfront test-function` | **Chosen** |
| B. Upload pages as extensionless S3 keys | No rewrite needed, but `aws s3 sync` can't do it, and the redirects still need a function | Rejected |
| C. Astro `build.format: 'directory'` | Still needs a rewrite (`/x` → `/x/index.html`); changes the build for no gain | Rejected |
| D. AWS managed `SecurityHeadersPolicy` | HSTS drops from 2 years to 1, and it adds headers the site never sent | Rejected |

## Design

### URL rules (`aws/viewer-request.js`, cloudfront-js-2.0)

These are evaluated in order. Every redirect is a single 308 hop to the canonical URL, `https://<host><path>`, with the query string preserved. The host is `kfinderapp.com` for www requests. Otherwise it is the request's own host, so checks on `d39…cloudfront.net` stay on CloudFront.

1. Host `www.kfinderapp.com` → redirect to the same path on the bare domain. Vercel sends a 307 today; a 308 is the permanent equivalent.
2. A path ending in `/`, other than `/` itself → redirect with the trailing slashes stripped.
3. A path ending in `.html` → redirect with the extension stripped, and `/index.html` → `/`. This matches Vercel `cleanUrls`.
4. `/` → pass through (`DefaultRootObject` serves `index.html`).
5. A last path segment with no `.` → rewrite the URI to `<path>.html`. This is internal and not a redirect.
6. Anything else (`/favicon.ico`, `/_astro/*.css`) → pass through.

`/404` therefore serves `404.html` with status 200, as Vercel does today.

The file in the repo is the source of truth. It is applied with the CLI (`create-function`/`update-function` → `test-function` → `publish-function`), never by CI. Test cases live beside it in `aws/viewer-request.tests.json`, with an event and its expected result for each rule, and a script runs them all through `aws cloudfront test-function` against the DEVELOPMENT stage before publishing.

### Distribution changes

- **Function:** associate it with the default behavior as a viewer request.
- **Custom error responses:** map 403 and 404 to `/404.html` with response code 404, error-caching TTL 10s. A missing object returns 403 from S3, because CloudFront can't list the bucket.
- **HSTS** via a viewer-response CloudFront Function, `aws/viewer-response.js` (`kfinderapp-viewer-response`): `Strict-Transport-Security: max-age=63072000`, with no `includeSubDomains` or `preload`, which matches today. It overrides any origin value. It is a function rather than a response headers policy because the distribution is on CloudFront's Free flat-rate plan, which rejects custom response headers policies. The blog uses the same pattern.

Before applying each change, I'll show Robert the exact CLI command and the config diff, and get his OK.

### Deploy (`.github/workflows/ci.yml`)

- Adopt the blog's two-job layout.
  - `build` runs on push and PR, with no `environment:` key. It uploads `dist` as an artifact on push.
  - `deploy` runs only on pushes to `master`. It sets `environment: production` (URL `https://kfinderapp.com`), `permissions: id-token: write`, and concurrency `production`.
- Deploy steps:
  1. `aws-actions/configure-aws-credentials` with role `vars.AWS_ROLE_ARN`.
  2. `aws s3 sync dist/_astro` with `public,max-age=31536000,immutable`.
  3. `aws s3 sync` of the rest with `--delete --exclude "_astro/*"` and `public,max-age=0,must-revalidate`, which is Vercel's current header.
  4. Invalidate `/*`.
- Keep this repo's `permissions: contents: read` default and its step names, and add `--frozen-lockfile`.
- **GitHub settings** (created with `gh`, shown first):
  - Environment `production`, with variables `AWS_ROLE_ARN`, `AWS_REGION=us-east-1`, `S3_BUCKET=kfinderapp.com`, `CF_DISTRIBUTION_ID=E1NQG4IMLEUMVY`.
  - Repository variable `PUBLIC_TELEMETRY_DECK_APP_ID`, with the value from Vercel, passed to the `build` env.

### Cutover order (each step is verified before the next)

1. **Function:** apply the function, error responses and headers policy. The empty bucket serves nothing yet, so this is harmless.
2. **First deploy:** merge the CI change, and the deploy job fills the bucket. Check that it succeeded.
3. **Verify on `d39sx10txqioq5.cloudfront.net`:**
   - The curl URL matrix from the v0.3.0 plan (Task 6), plus `.html` → clean and the query string preserved.
   - Run `docs/migration/capture.mjs` against `docs/migration/baseline/`.
   - One TelemetryDeck POST per page load (intercepted), with `appID` set.
4. **DNS:** change the Route 53 records (shown first).
   - `kfinderapp.com` A and AAAA become aliases to the distribution.
   - `www` becomes a CNAME to `d39sx10txqioq5.cloudfront.net`.
   - The TTL is already 300.
   - Rollback is restoring the two old records, since Vercel keeps serving until it's disconnected.
5. **Re-verify on `kfinderapp.com` and `www`,** including the `server: CloudFront` header, and have Robert open the legal links from the iOS app.
6. **Clean up:**
   - Delete `vercel.json`.
   - Update `CLAUDE.md` and `README.md` (hosting, deploy, the function, URL rules).
   - Robert disconnects the Vercel project and removes the Vercel env vars.

### Release

Branch `release-0.3.1`, version bump to `0.3.1`. PR 1 carries the function source and tests, the CI deploy job and the docs, and does not delete `vercel.json` yet. PR 2, or a direct commit after the cutover is verified, deletes `vercel.json`. It closes #183.

## Left to the builder

- The function's internal structure.
- The script that runs the tests (shell or Node, uncommitted or in `aws/`).
- Commit granularity.
