# Build and PWA

## `npm run build` is `next build --webpack` — deliberately

Next 16 builds with Turbopack by default, but `@ducanh2912/next-pwa` hooks the **webpack** build only. Under Turbopack no `public/sw.js` was emitted, `/sw.js` returned 404, and the client kept trying to register it — silent loss of offline mode. Fixed 2026-10-31 by pinning the build to webpack.

Consequences to respect:

- Do not "clean up" the `--webpack` flag. If build time becomes a problem, the answer is migrating to `@serwist/next` (Turbopack-capable), not dropping the flag — see `docs/serwist-migration-plan.md`.
- `npm run dev` stays on Turbopack. The PWA plugin is disabled in development anyway (`disable: process.env.NODE_ENV === "development"`).
- Because the webpack build type-checks Next's generated route types, a route file may only export HTTP handlers plus `config`/`dynamic`/similar. Extra exports fail the build.

## Generated artifacts

`public/sw.js`, `public/workbox-*.js` and `public/fallback-*.js` are produced at build time and git-ignored. Never commit them, never hand-edit them.

`next.config.ts` sets `output: "standalone"`; `Dockerfile.prod` builds `.next/standalone` on Node, then compiles `server.js` with Bun and embeds `.next` and `public` into the binary (see below).

## Compiled production binary (`bun compile`)

`Dockerfile.prod` keeps `next build --webpack` on Node 26, then in an `oven/bun:1.5-alpine` stage copies `.next/standalone`, `.next/static` and `public` to `/stage` and runs:

```bash
bun compile ./server.js ".next/server/**/*.js" --asset .next --asset public
```

- The entry point is `./server.js`; `.next/server/**/*.js` pulls in the server route/component chunks.
- `--asset .next` embeds `.next` (including `.next/static`) and `--asset public` embeds `public` (service worker, manifest, icons) into `/stage/server`.
- `/app/captions` and `/app/shared_uploads` are **not** assets; they stay external read-only volumes mounted at runtime.
- The runner (`alpine:3.22` + `libstdc++`) contains only `/app/server` — no Node, no `node_modules`, no `.next`/`public` on disk. Env comes from the container (`NODE_ENV=production`, `SSO_SALT`, …); the compiled binary does not read `.env`.
- Compile diagnostics are expected: the build exits 0 with 345 `bun compile` warnings (verified in the #40 build log): `TS100064` dynamic import/require paths (76), `TS100150` unresolved optional/embedded modules (81, e.g. `sharp` wasm, `webpack`, `critters`), `TS100174`/`TS100175` embedded `node_modules/next/dist/compiled` package-data paths (106), `TS100058` dynamic regex patterns compiled at run time (34; the summary lists per-package counts such as 227 in `next` and 32 in `webpack`), plus smaller `TS100095`/`TS100082`/`TS100093`/`TS100151`/`TS100014`/`TS100091`/`TS100080`/`TS100096` notes. Bun's `TS`-prefixed diagnostic codes here have more than four digits (`TS100058` appears verbatim in the log). `next/image` is not used, so no `--asset node_modules/@img` is needed.
- The compiled server logs once at startup: ``Failed to install `Date` class extension. When using `cacheComponents`, APIs that read the current time will not correctly trigger dynamic behavior.`` This is a known quirk with `cacheComponents` off (it is not enabled here); re-evaluate if `cacheComponents` is ever enabled.
- The binary only runs on the platform/arch it was built for (musl + aarch64/x86_64); see [deployment.md](deployment.md).
- After changing build config, PWA assets or dependencies, rebuild the image and run the parity/smoke harness in [testing.md](testing.md).

## PWA configuration

```ts
withPWAInit({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  register: false,
  fallbacks: { document: "/offline" },
  workboxOptions: {
    exclude: [/middleware-manifest\.json$/],
    skipWaiting: true,
  },
});
```

`app/offline/page.tsx` is the offline fallback document.

## Caching rules at the edge

nginx serves `/sw.js`, `/workbox-*.js` and `/manifest.json` with `no-cache, no-store, must-revalidate` so a new worker is picked up on the next load. Config: `~/containers/nginx/sites/subtitle-editor.amruta.org.conf`.

Static assets under `/_next/static` get a one-year immutable cache — the hashed filenames make that safe.

`public/_headers` is a Cloudflare-Pages artifact and is unused in this deployment. Do not add rules there expecting them to apply.

## After deploying

If the service worker changed, users see the old worker until a hard refresh (`Ctrl+Shift+R`). This is expected; say so in deploy notes rather than chasing a cache bug.
