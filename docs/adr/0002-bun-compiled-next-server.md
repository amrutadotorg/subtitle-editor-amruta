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
- parity: 34/34 checks on both variants (SSO redirect 307, public pages,
  editor HTML and hashed asset, next-intl routing, both subtitle-volume APIs
  with byte-identical bodies, PWA manifest/service worker/offline, `headers()`
  CSP and friends, gzip).

Implementation #40 re-measured the built production image on the same host:
idle RSS 16.06 MiB, peak 36.98 MiB under the 50-request smoke, cold-start
median 337 ms (5 starts), image 284 MB, build 160 s, parity 34/34.

## Decision

The production image ships one AOT-compiled Next standalone binary built with
Bun 1.5 in an `oven/bun:1.5-alpine` stage, run on a minimal `alpine:3.22` base
with `libstdc++` (the binary links musl, `libstdc++.so.6`, `libgcc_s.so.1`).
`next build --webpack` stays on Node 26 in the builder. Only `/app/server` is on
disk in the runner — `.next` (including `.next/static`) and `public` are
embedded with `--asset`; `/app/captions` and `/app/shared_uploads` stay
external bind-mounted volumes; env comes from the container
(`NODE_ENV=production`; the compiled binary does not read `.env`).

We keep the runtime's default `Content-Type` for API error responses instead of
normalising them in code. The former Node defaults differ from the compiled
runtime's: JSON errors are `application/json` vs `application/json;charset=utf-8`,
and plain-text 400/403/404/500 responses had `text/plain;charset=UTF-8` vs no
`Content-Type` header. Status codes, bodies, authentication and all configured
headers are identical. The API endpoints are internal, behind SSO, and consumed
by the browser via `.json()`/`.text()`, so the difference has no functional
impact. This deviation is known and accepted; the parity harness
(`scripts/parity-smoke.mjs`) asserts both expected values and fails on any other
header difference.

## Considered options

- **Stay on Node.** Simpler and supported, but forgoes ~60% less idle RSS and
  ~70% faster cold start in a 1 GB container, with zero measured parity
  regression.
- **Normalise API error `Content-Type` explicitly instead of accepting the
  deviation.** Cheap and removes the runtime-default dependency, but churns
  error responses that no client depends on; accepted-deviation path chosen
  (decision 1B). Any future header-sensitive API contract should set explicit
  headers.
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
