# Local workflow

## Setup

```bash
nvm use              # Node 26 from .nvmrc (currently 26.15.1), for Next/npm
bun --version        # Bun 1.5.0, for fmt/lint/check/test
npm ci               # not `npm install` — lockfile is authoritative
```

Bun is already installed on the host (`~/.bun/bin/bun`, currently 1.5.0); CI installs it with `oven-sh/setup-bun@v2`. Node remains required for `next build` and `npm ci`.

`.env.local` needs exactly one variable: `SSO_SALT` (HMAC secret for the SSO cookie). `.env.local.example` shows the shape. Without it the app runs but SSO verification returns `500`.

## Scripts

| Script         | Command behind it                                                                        |
| -------------- | ---------------------------------------------------------------------------------------- |
| `dev`          | `next dev --turbopack`                                                                   |
| `build`        | `next build` — Turbopack (see [build-and-pwa.md](build-and-pwa.md))                      |
| `start`        | `next start` — only meaningful after `build`, and normally superseded by the Docker path |
| `lint`         | `bun lint --no-script --max-warnings=0`                                                  |
| `format`       | `bun fmt`                                                                                |
| `format:check` | `bun fmt --check`                                                                        |
| `typecheck`    | `bun check`                                                                              |
| `test`         | `bun test --parallel`                                                                    |
| `knip`         | `knip`                                                                                   |

## Verification order (mandatory)

```bash
npm run format          # only if you changed formatting
npm run lint            # native Bun lint, zero warnings tolerated
npm run format:check    # bun fmt --check, verify only
npm run typecheck       # bun check
npm run test            # bun test --parallel
npm run knip
npm run build           # always, not just for UI changes
```

Why each one earns its place:

- **lint** — native Bun rules mirror `eslint-config-next/core-web-vitals` plus the project settings in `bunfig.toml`, with `maxWarnings = 0`.
- **format:check** — separate from lint; `bun fmt` checks JS/TS/CSS/JSON/YAML/Markdown formatting.
- **typecheck** — `bun check` checks `tsconfig.json` fast across all cores; `build` still runs Next's generated route-type check.
- **test** — Bun's test runner with `--parallel` isolates test files (some tests mutate global `indexedDB`/JSDOM state), so the guardrail suites fail fast without cross-file flakiness.
- **knip** — unused files, exports, dependencies and types. Deleting a component without removing its exports will fail here.
- **build** — `next build` type-checks Next's generated route types, which standalone `bun check`/`tsc` never sees. A route file that exports anything other than HTTP handlers (plus `config`/`dynamic`) fails only at build time.

## Bun native tools (`bunfig.toml`)

- **Formatter** — `[fmt]`: spaces, width 2, `printWidth = 80`, `trailingComma = "all"`, semicolons, double quotes. Ignores `.next/`, `node_modules/`, `public/`, `tests/fixtures/`.
- **Linter** — `[lint]`: native Bun rules equivalent to `eslint-config-next/core-web-vitals` (React, React hooks including React Compiler rules, Next.js, jsx-a11y, `import/no-anonymous-default-export`). Ignores `.next/`, `.vercel/`, `node_modules/`, `public/`, `tests/fixtures/`, `next-env.d.ts`.
- `react-hooks/set-state-in-effect` is turned off via `[[lint.overrides]]` for a fixed enumerated list of files in `bunfig.toml` — autosave/restore paths and hook-wiring files where the pattern is legitimate. Do not re-enable it globally, and do not add a file to that list unless it genuinely follows the same autosave/restore shape.
- There is no ESLint, Biome, or Prettier dependency; `eslint.config.js` and `biome.json` were retired with this migration.

## knip

`knip.json` treats `app/sw.ts` as an entry (Serwist bundles the service worker outside the React import graph) and ignores `scripts/icon/render.mjs`, the manual production image harness (`scripts/parity-smoke.mjs` plus its `scripts/parity/**` helpers, see [testing.md](testing.md)), and the static tombstone `public/sw.js`. When knip flags something, prefer deleting the dead export over adding an ignore.

## CI parity

`.github/workflows/ci.yml` runs on every push/PR to `main`:

1. `setup-node` (Node resolved from `.nvmrc`) + `setup-bun` (Bun 1.5.0)
2. `npm ci`
3. `npm run lint`
4. `npm run format:check`
5. `npm run typecheck`
6. `npm run test`
7. `npm run knip`
8. `npm run build`
9. `docker build -t subtitle-editor:ci -f Dockerfile.prod .`

A failure in any step blocks the merge. Running the local list above is equivalent — plus the Docker build, which is worth doing when you touch `Dockerfile.prod`, `next.config.ts` or dependencies.
