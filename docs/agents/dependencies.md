# Dependencies and runtime

## Dependabot

`.github/dependabot.yml` — **monthly**, three ecosystems:

| Ecosystem        | Grouping                                                             |
| ---------------- | -------------------------------------------------------------------- |
| `npm`            | separate `patch` and `minor` groups; majors arrive as individual PRs |
| `docker`         | one `docker` group, all patterns                                     |
| `github-actions` | one `github-actions` group, all patterns                             |

Open PR limit: 10.

`github-actions` keeps `actions/checkout`, `actions/setup-node` and `docker/login-action` in `.github/workflows/ci.yml` current — action majors should be merged promptly rather than left open. Dependabot PRs use the repository's **Dependabot secrets** `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` (same values as the Actions secrets): Actions secrets are not exposed to Dependabot-triggered workflows, so without the Dependabot copies `docker/login-action` fails with `Username and password required`.

CI runs lint, format:check, test, knip, build **and** `docker build` on every Dependabot PR, so green CI means the update is safe to merge. After merging, deploy with the recipe in [deployment.md](deployment.md) (which includes `nvm use && npm ci` before rebuilding).

The `docker` ecosystem scans the root directory, so it sees the image tags in `Dockerfile.prod` (`node:26.15.1-alpine`, `oven/bun:1.5-alpine`, `alpine:3.22`) and `Dockerfile.dev`. A Dependabot Docker PR only updates the tag strings; CI builds on x86_64, while production builds locally on the target host, so the host rebuild with `--pull` is still part of the deploy.

## Node pins — they move together

Node stays the builder/CI/host runtime; production no longer runs Node. CI resolves its Node version from `.nvmrc`, so a mismatch elsewhere surfaces later as a confusing failure.

| File                            | Holds                                              | Changes on                              |
| ------------------------------- | -------------------------------------------------- | --------------------------------------- |
| `.nvmrc`                        | `26.15.1` (also CI's `node-version-file`)          | every bump                              |
| `package.json` → `engines.node` | `>=26`                                             | major only                              |
| `Dockerfile.prod`               | `FROM node:26.15.1-alpine` in the **builder** only | every bump                              |
| `Dockerfile.dev`                | `FROM node:26.15.1-alpine`                         | every bump                              |
| `package.json` → `@types/node`  | `^26.6.6`                                          | major only (patch/minor via Dependabot) |
| `Dockerfile.prod` builder       | `RUN npm install -g npm@12`                        | only if bundled npm must be overridden  |

npm is pinned **floating** (`npm@12`) and only in the builder stage; the runner ships no Node or npm at all. That asymmetry is intentional — the line affects the build, not production.

Outside the repo, the host's nvm `default` alias must match: `.nvmrc` drives CI and the containers, nvm drives local `npm ci`/`next dev`/tests. Bump it in the same pass — `nvm install <ver> && nvm use && nvm alias default <ver>` (an install alone does not move the `default` alias when one already exists). nvm is the only Node on the host since 2026-12-01. Cross-stack rationale: `~/containers/docs/agents/diun.md`.

## Bun and Alpine pins (production runtime)

The production runner is an AOT-compiled binary built with Bun 1.5 on minimal Alpine. These pins are independent of the Node pin above:

| File                       | Pin                                                 | Bump procedure                                                                                                                                                                                                                                                                                                                                 |
| -------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Dockerfile.prod` compiler | `FROM oven/bun:1.5-alpine`                          | Keep the `1.5.x` minor while the AOT path is experimental. Bump deliberately (e.g. `1.5-alpine` → `1.6-alpine`) after checking Bun release notes; rebuild the image, re-run the parity/smoke harness (`docs/agents/testing.md`) and review the `bun compile` warning count. Dependabot may open the tag PR; do not merge without those checks. |
| `Dockerfile.prod` runner   | `FROM alpine:3.22` + `apk add --no-cache libstdc++` | Bump Alpine alongside the runner package set; the compiled binary links musl + `libstdc++.so.6` + `libgcc_s.so.1`. Rebuild and verify `ldd /app/server` + parity/smoke on the target platform.                                                                                                                                                 |

- `oven/bun:1.5-alpine` is used **only** as the compile stage; `next build` still runs on Node 26. Locally/CI, Bun 1.5.0 is also the native toolchain for `bun fmt`, `bun lint`, `bun check`, and `bun test` (`.github/workflows/ci.yml` uses `oven-sh/setup-bun@v2`).
- The compiled binary is built for the build host's platform/arch, so bump validation must include a local build on the target platform, not just the x86_64 CI build.
- DIUN does not track this image: `docker-compose.prod.yml` sets `diun.enable: "false"` because `subtitle-editor:prod` is built locally. Do not add a `~/containers/diun/custom-images.yml` entry unless the operator explicitly decides to monitor it; such an entry must record the experimental AOT risk and the requirement to build on the target platform. Bun/Alpine updates therefore come from Dependabot Docker PRs + manual host rebuilds, not DIUN notifications.

## Two update signals, two different actions

**Dependabot `docker` PR** — the tag _string_ in the Dockerfiles changed (e.g. `26.13.0-alpine` → `26.15.1-alpine`, `1.5-alpine` → `1.6-alpine`, `3.22` → `3.23`). For Node, merge then deploy. For Bun/Alpine, run the target-platform build + parity/smoke checks before deploying.

**DIUN notification for `node:26-alpine`** — only the _digest_ of the floating tag changed. It fires both for a new Node release and for an upstream rebuild of the same version (Alpine patch, bundled npm). Check which:

```bash
curl -s "https://hub.docker.com/v2/repositories/library/node/tags?page_size=100&name=26." \
  | python3 -c "import sys,json;print('\n'.join(t['name'] for t in json.load(sys.stdin)['results']))"
```

- **Newer version exists** → bump the pins above **and the host** (`nvm install <ver> && nvm use && nvm alias default <ver>`), merge, deploy.
- **Same version** → no file changes, nothing to commit. Rebuild with `--pull` so the image picks up the refreshed base, then deploy.

## Node major upgrade (e.g. 26 → 28)

Same pins, plus one file **outside this repo**: DIUN watches the floating tag, so `~/containers/diun/custom-images.yml` must follow, otherwise DIUN keeps watching an EOL tag and silently stops reporting. (The subtitle-editor runtime no longer uses Node, but the host/CI/builder pin still moves with `.nvmrc`.)

```bash
cd ~/containers/diun && git pull
sed -i 's/node:26-alpine/node:28-alpine/' custom-images.yml
git commit -am 'chore: watch node:28-alpine' && git push
cd ~/containers && docker compose up -d diun
```

Patch/minor bumps never touch `custom-images.yml`.

## npm audit status

Do **not** run `npm audit fix --force`. Every offer it makes for the entries below is a breaking downgrade.

| Item                                                          | Status                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `braces` chain (GHSA-vfj7-8cjw-p6xm)                          | **Resolved** by advisory withdrawal 2026-10-23, not by a version bump. No patched `braces` exists.                                                                                                                                                                                                                                                                              |
| `minimatch` DoS (GHSA-g3hv-75wg-m249)                         | **Resolved** via `overrides.minimatch` `^11.0.3`. Verified with a full Turbopack build (Serwist SW emitted), `npm run lint` (native Bun lint) and the test suite. Lockfile bumped to 11.0.31 on 2026-12-30 for the `mergeRows` compile-time DoS (11.0.0–11.0.24).                                                                                                               |
| `glob` ignore-pattern bypasses (2026-12-31)                   | **Resolved** via `overrides.glob` `^15.0.20` (advisories GHSA-c2rc-mfgr-7g6v, GHSA-hp5p-9wvv-f553, GHSA-ph72-6qx5-m2gq; `@serwist/build` still declares `~14.0.6`). Verified with lint, format, 359 tests, knip and full production build.                                                                                                                                      |
| `next` cache leaks (GHSA-mfr8-8qww-v76h, GHSA-vc7v-qv4w-wrv8) | **Resolved** 2026-11-17 via `next` 16.4.6.                                                                                                                                                                                                                                                                                                                                      |
| `picomatch` ReDoS via repeated extglobs (GHSA-fc5q-39xc-vjpf) | **Accepted** 2026-11-17. Advisory updated 2026-11-17 to cover `<= 4.0.7`; **no patched version exists** (micromatch/picomatch#194 open). Build/dev-time only now that next-pwa is gone: knip (tinyglobby/fdir) and `@parcel/watcher` (next-intl dev watcher) match local project paths only, never untrusted request data. Revisit when a patched release > 4.0.7 is available. |
| `sharp` librsvg UAF (GHSA-wq5f-xc86-pv6w)                     | **Resolved** via `overrides.sharp` `0.35.5`. Warranted because Next Image Optimization can process untrusted images in production.                                                                                                                                                                                                                                              |
| `semver` ReDoS (GHSA-rfgr-cjwv-66j6)                          | **Resolved** 2026-12-19 via `overrides["@serwist/turbopack"].semver` `7.8.6`. `@serwist/turbopack@9.6.0` pins `semver@7.8.5`; advisory covers `7.0.0–7.8.5`. Scoped so Babel/other tooling nested `semver@6.3.2` stays untouched.                                                                                                                                               |

When accepting a new risk, add a row here with the date, the score, why it is unreachable, and the condition that would make you revisit it.

## Overrides that must not be casually changed

`package.json` → `overrides` carries security and compatibility pins. Notable ones:

- **`fast-xml-parser: 5.7.1`** — pinned deliberately. Do not upgrade without testing the subtitle parsers end to end.
- **`@serwist/turbopack.semver: 7.8.6`** — ReDoS fix (GHSA-rfgr-cjwv-66j6) for `@serwist/turbopack@9.6.0`'s exact `semver: 7.8.5` pin. Scoped to that package so Babel/ESLint `semver@6.3.2` stays untouched. Drop when `@serwist/turbopack` ships `semver` ≥ 7.8.6.
- `sharp`, `minimatch`, `brace-expansion`, `flatted`, `micromatch.picomatch`, `serialize-javascript`, `ejs`, `undici`, `fast-uri`, `zod`, `postcss` — raised to patched/consistent versions.

Changing any override requires `npm install`, a clean `npm audit` comparison, the full verification workflow, and a production build.
