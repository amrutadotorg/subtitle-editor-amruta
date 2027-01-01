# Testing

## Runner

`npm run test` → `bun test --parallel`. Bun's native test runner; tests keep `node:test` + `node:assert` imports for compatibility and need no build step. There is no Jest or Vitest in this repo — do not introduce one. `--parallel` is required for the full suite because test files create/delete global jsdom/IndexedDB state; without isolation, files can leak global `indexedDB`/`window` into each other.

```bash
npm run test                                  # whole suite (isolated workers)
bun test tests/locales.test.ts                # one file
```

## Layout

- Tests live in `tests/`, flat, named `<subject>.test.ts`. They mirror the concern they cover, not necessarily one file per source file: `lib/locales.ts` → `tests/locales.test.ts`, several `lib/subtitle-*.ts` modules → `tests/subtitle-metrics.test.ts` etc.
- `tests/helpers/` — `render.ts` (Testing Library + next-intl provider wrapper), `locale-keys.ts` (catalog helpers), `jsdom.d.ts` (ambient types).
- `tests/fixtures/` — real subtitle files (`.vtt`) for parser edge cases. Excluded from Bun lint and format; do not reformat them.

## React component tests

Use Testing Library with jsdom via the helpers in `tests/helpers/`. Component tests in this suite assert rendering and interaction (`tests/subtitle-item-focus.test.ts`, `tests/narrow-screen-notice.test.ts`), not snapshots.

Import `tests/helpers/render` **before any component module**. It installs JSDOM globals as a side effect; Radix UI utils loads at module import time and `@radix-ui/utils` ≥ 0.0.8 throws `Cannot access document outside of the DOM` if a component is imported first. The helper also mirrors `requestAnimationFrame`/`cancelAnimationFrame` onto the jsdom `window` (Radix `use-size` calls `window.cancelAnimationFrame` during cleanup). If a raw-jsdom test file adds its own globals, apply the same ordering and window mirrors there.

## Guardrail tests — do not weaken

| Test                          | What it protects                                                          |
| ----------------------------- | ------------------------------------------------------------------------- |
| `tests/api-guardrail.test.ts` | Every `app/api/**/route.ts` uses `withApiAuth`, except the `health` route |
| `tests/locale-parity.test.ts` | Every message key exists in all 13 catalogs                               |
| `tests/safe-path.test.ts`     | Path traversal rejection in `resolveSafePath`                             |
| `tests/sso.test.ts`           | Cookie verification outcomes                                              |

If one of these fails, the fix is almost always in the source, not in the test. Loosening a guardrail requires an explicit decision (and, for the health route, it is already encoded).

## Production image parity + smoke harness

`scripts/parity-smoke.mjs` (manual, needs a running container; entry point ignored by knip along with its `scripts/parity/*.mjs` helpers, runnable with Node) checks the built image against the production behavior contract: 37 parity checks (35 when `PARITY_FIXTURE_ERRORS=0` omits the two fixture-only 500 checks against real volumes) plus a fixed 55-request smoke mode. It requires no dependencies beyond Node 26.

```bash
# Self-contained run using the repo fixtures mounted as the volumes
docker run -d --name parity-check -p 127.0.0.1:31000:3000 \
  -e NODE_ENV=production -e SSO_SALT=throwaway-test-secret \
  -v "$PWD/scripts/fixtures/parity/captions:/app/captions:ro" \
  -v "$PWD/scripts/fixtures/parity/shared:/app/shared_uploads:ro" \
  subtitle-editor:prod
SSO_SALT=throwaway-test-secret node scripts/parity-smoke.mjs http://127.0.0.1:31000 parity
SSO_SALT=throwaway-test-secret node scripts/parity-smoke.mjs http://127.0.0.1:31000 smoke

# Prod-like mounts: point the harness at the real files instead
PARITY_CAPTIONS_FILE=Z2_RVbUP5fI.bg.vtt \
PARITY_CAPTIONS_HOST_FILE=/home/admin/git/captions/Z2_RVbUP5fI.bg.vtt \
PARITY_SHARED_FILE=357b1c52/Mt5SzUZAhXw.vtt \
PARITY_SHARED_HOST_FILE=/home/admin/containers/subtitle-translator-sqlpage/uploads/357b1c52/Mt5SzUZAhXw.vtt \
PARITY_FIXTURE_ERRORS=0 \
SSO_SALT=throwaway-test-secret node scripts/parity-smoke.mjs http://127.0.0.1:31000 parity out.json
```

Usage: `node scripts/parity-smoke.mjs <base-url> [parity|smoke] [out.json]`. Real-volume smoke runs also need `PARITY_CAPTIONS_FILE`/`PARITY_SHARED_FILE` set to existing files.

- `SSO_SALT` (required) — throwaway test secret used to sign test SSO cookies; never the real secret.
- `PARITY_VARIANT` — `compiled` (default, production image) or `baseline` (legacy Node image); selects the pinned expected values. `compiled` encodes the accepted decision 1B runtime-default `Content-Type` deviations (JSON errors `application/json;charset=utf-8`; health 200 and plain 400/403/404/500 have no `Content-Type`; compiled plain responses also omit gzip/`Content-Encoding` and `Accept-Encoding` from `Vary`). The named check `known accepted deviation: API Content-Type defaults` verifies exact values and expected kind counts; all other headers are pinned per response and any added/missing/changed header fails.
- `PARITY_CAPTIONS_FILE` / `PARITY_CAPTIONS_HOST_FILE` and `PARITY_SHARED_FILE` / `PARITY_SHARED_HOST_FILE` — request file names inside `/app/captions` and `/app/shared_uploads` plus host files compared byte-for-byte with API responses. Defaults are the repo fixtures in `scripts/fixtures/parity/`.
- `PARITY_FIXTURE_ERRORS` — `1` (default) includes the two deterministic 500 checks, which rely on repo fixture directories `trigger500.en.vtt` and `trigger500.vtt` mounted in the default fixtures. Set `0` for real production volumes that do not contain those directories (35 checks instead of 37).
- Parity pins the SSO redirect exactly to `307` and its `Location`, checks complete response header sets (only `date`/`etag`/`last-modified` shape, exact body-length `content-length`, and normalized `link` origin/build font hashes are dynamic), security headers on every checked response, content types, redirect cookies, PWA manifest, `/serwist/sw.js`, legacy `/sw.js` tombstone, `/offline` and gzip. Both APIs cover 401/400/404/500/200, plus traversal rejection (exact 400/body) and 403 on `/api/load-shared` via a leading-slash filename; `/api/load-captions` 403 is unreachable under its filename regex.

## Pure logic first

Business logic belongs in `lib/` as pure functions so it can be tested without a DOM (`subtitle-ordering`, `bulk-shift`, `find-replace-helpers`, `waveform-peaks-cache`). If you find yourself needing heavy mocking to test a component, that is a signal to extract the logic into `lib/` or a hook first.
