# Production server runs as an AOT-compiled Next standalone binary built with Bun 1.5

## Status

accepted

## Context

The production image runs the Next.js standalone server as `node server.js` on
`node:26.15.1-alpine`. Bun 1.5 added `bun compile`, an ahead-of-time compiler
that turns TypeScript/JavaScript plus npm packages into a native executable;
Bun's docs cover Next.js `output: "standalone"` via
`bun compile ./server.js ".next/server/**/*.js" --asset .next --asset public`.

Spike #39 measured both variants locally on the same host (Bun 1.5.0,
aarch64/musl, same mounts and env):

- idle RSS: 41.44 → 16.62 MiB (−59.9%); peak RSS under a 50-request smoke:
  71.39 → 35.93 MiB (−49.7%);
- cold start to first 200 on `/api/health`: median 1079 → 324 ms (−70%; one
  3.5 s cold-page-cache outlier observed);
- image size: 276 → 284 MB (+2.9%, i.e. not smaller); build time +25 s;
- parity: 34/34 checks with the spike's original harness on both variants (SSO
  redirect 307, public pages, editor HTML and hashed asset, next-intl routing,
  both subtitle-volume APIs with byte-identical bodies, PWA
  manifest/service worker/offline, `headers()` CSP and friends, gzip).

Implementation #40 re-measured the built production image on the same host:
idle RSS 16.06 MiB, peak 36.98 MiB under the 50-request smoke, cold-start
median 337 ms (5 starts), image 284 MB, build 160 s, parity with the tightened
harness 37/37 (35/35 when the two fixture-only 500 checks are omitted against
real volumes without fixture directories).

## Decision

The production image ships one AOT-compiled Next standalone binary built with
Bun 1.5 in an `oven/bun:1.5-alpine` stage, run on a minimal `alpine:3.22` base
with `libstdc++` (the binary links musl, `libstdc++.so.6`, `libgcc_s.so.1`).
`next build --webpack` stays on Node 26 in the builder. Only `/app/server` is on
disk in the runner — `.next` (including `.next/static`) and `public` are
embedded with `--asset`; `/app/captions` and `/app/shared_uploads` stay
external bind-mounted volumes; env comes from the container
(`NODE_ENV=production`; the compiled binary does not read `.env`).

Decision 1B (accept runtime defaults) keeps the runtime's default
`Content-Type` for API responses instead of normalising them in code. The two
runtimes' defaults differ: JSON errors are `application/json` on Node vs
`application/json;charset=utf-8` on the compiled binary; plain-text API
responses that rely on the default — health 200 `OK` plus 400/403/404/500
error bodies — have `text/plain;charset=UTF-8` on Node vs no `Content-Type` on
the compiled binary. Because compiled plain responses have no compressible
`Content-Type`, they are also sent without gzip/`Content-Encoding` and with
`Accept-Encoding` omitted from `Vary` when the client accepts gzip; JSON errors
still gzip. Status codes, bodies, authentication and all configured headers are
identical. The API endpoints are internal, behind SSO, and consumed by the
browser via `.json()`/`.text()`, so the difference has no functional impact.
This deviation is known and accepted; do not normalise it in API code.

The parity harness (`scripts/parity-smoke.mjs` with helpers in
`scripts/parity/`) pins the complete response header set for every checked
response against the selected variant: each non-volatile header must match
exactly, and any missing, added or changed header fails. Only genuinely
volatile values are normalised: `date`/`etag`/`last-modified` are validated by
shape, `content-length` must equal the actual body bytes, and the `link`
header's origin and build-hashed font paths are substituted before exact
comparison. `next.config.ts` `headers()` are asserted on every checked
response. The named check
`known accepted deviation: API Content-Type defaults` verifies the expected
values and counts of the JSON-error and plain-default kinds (including the
health 200 response) and rejects any other `Content-Type` mismatch. Coverage
includes both subtitle APIs for
401/400/404/400-traversal/200 and 500 (500 via repository fixture directories
named like valid `.vtt` files, so `fs.readFileSync` fails with EISDIR), plus
403 on `/api/load-shared` (a leading-slash filename passes its regex and is
rejected by `resolveSafePath`); `/api/load-captions` cannot reach 403 because
its filename regex forbids slashes, and uses the same default-header path.
Against real volumes without those fixture directories, set
`PARITY_FIXTURE_ERRORS=0` to omit the two fixture-only 500 checks (35 checks).

## Considered options

- **Stay on Node.** Simpler and supported, but forgoes ~60% less idle RSS and
  ~70% faster cold start in a 1 GB container, with zero measured parity
  regression.
- **1A — Normalise API `Content-Type` in code.** Set explicit `Content-Type`
  headers on every API response (plain `new NextResponse(...)` and JSON error
  paths) so both runtimes emit the Node defaults. Removes the runtime-default
  dependency, but churns error responses that no client depends on and adds
  parity-only code to every route; rejected.
- **1B — Accept the runtime-default deviation (chosen).** Keep API code
  unchanged, record the exact compiled-vs-Node defaults here and in
  `known-issues.md`, and enforce them in the parity harness. Any future
  header-sensitive API contract should set explicit headers.
- **Bun runtime (JIT) instead of AOT compile.** Not evaluated in the spike; no
  measured gain over the AOT binary.

## Consequences

- `bun compile` is experimental: the build succeeds with ~345 warnings, and the
  compiled server logs ``Failed to install `Date` class extension...`` once at
  startup (`cacheComponents` is not enabled; re-evaluate if it ever is).
- The binary is built for and runs on the build host's platform/arch
  (musl + aarch64/x86_64); the compile stage must run on the target platform,
  and the runner needs `libstdc++`.
- The image is ~2.9% larger and builds ~25 s slower; the win is memory and cold
  start, not size.
- Pins to maintain: Node 26 (builder/CI/host), `oven/bun:1.5.x-alpine` (compile
  stage), `alpine:3.22` (runner) — Dependabot watches the Dockerfile; host-side
  DIUN/custom-images entries are operator-managed.
- Rollback is re-tagging the previous image; spike code is not part of this
  change.
