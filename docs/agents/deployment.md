# Deployment

Cross-stack rules (the single compose project, nginx upstream pinning, DIUN defaults) live in `~/containers/AGENTS.md`. This file covers only what is specific to `subtitle_editor`.

## The two compose files in this repo

| File                      | Status                                                      | Use                                                                   |
| ------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------- |
| `docker-compose-dev.yml`  | self-contained (no `my_network` reference)                  | local dev/prod smoke tests                                            |
| `docker-compose.prod.yml` | **fragment** — image, membership in `my_network`, pinned IP | never run standalone; it is `include:`d by `~/containers/compose.yml` |

Running `docker compose -f docker-compose.prod.yml up` creates a separate project without the `my_network` definition and fails (or strands the container on the wrong network). Production is always driven from `~/containers`.

## Local Docker

```bash
docker compose -f docker-compose-dev.yml --profile dev up    # hot reload, port 3000, source mounted
docker compose -f docker-compose-dev.yml --profile prod up   # built image, port 3001
```

`docker-compose-dev.yml` mounts the repo at `/app` with anonymous volumes over `node_modules` and `.next`, and mounts `/home/admin/git/captions` read-only. The dev profile still runs the Node dev server from `Dockerfile.dev`; the prod profile builds `Dockerfile.prod` and runs the compiled binary with no Node on disk.

## Production deploy

```bash
cd ~/containers
docker compose config -q                       # validate merged config (must be run from ~/containers)
docker image tag subtitle-editor:prod "subtitle-editor:prod-prev-$(date +%Y-%m-%d)"  # rollback tag
docker compose build --pull subtitle_editor    # --pull is REQUIRED, see below
docker compose up -d subtitle_editor
docker exec nginx nginx -t && docker exec nginx nginx -s reload
uv run --project ~/SCRIPTS/py_amr -m waf.purge_cache --host subtitle-editor.amruta.org
```

- **Build on the target platform.** `bun compile` emits a native executable for the build host's OS/arch (musl + aarch64 or x86_64); there is no cross-compilation stage. Build locally on the production host (or on a CI runner of the same arch) — an x86_64 image cannot run on the aarch64 host and vice versa.
- **`--pull` is not optional.** BuildKit resolves `node:26.15.1-alpine` (builder), `oven/bun:1.5-alpine` (compiler) and `alpine:3.22` (runner) to whatever digests it has cached; without `--pull` a rebuild silently reuses the old bases and still reports success.
- The nginx reload is required after recreating the container so the proxy drops cached upstream resolution. `nginx -s reload` is zero-downtime; a full `docker restart nginx` is not needed and should be avoided.
- Do not `docker restart subtitle_editor` right after `up -d` — the container was just created.
- Purge Cloudflare after the container is healthy, otherwise users keep the old assets.

### Image layers

| Stage    | Base                        | What it does                                                                                                                                      |
| -------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| builder  | `node:26.15.1-alpine`       | `npm ci` + `npm run build` (`next build`, Turbopack standalone output)                                                                            |
| compiler | `oven/bun:1.5-alpine`       | `bun compile ./server.js ".next/server/**/*.js" --asset .next --asset public` → `/stage/server`                                                   |
| runner   | `alpine:3.22` + `libstdc++` | copies only `/app/server`; no Node, no `node_modules`, no `.next`/`public` on disk; `/app/captions` and `/app/shared_uploads` are runtime volumes |

The compiled binary links musl plus `libstdc++.so.6` / `libgcc_s.so.1`, hence `apk add --no-cache libstdc++` in the runner. `NODE_ENV=production` is set in the image; other env (e.g. `SSO_SALT`) comes from the container env — the compiled binary does not read `.env`. The `HEALTHCHECK` runs busybox `wget --no-verbose --tries=1 --spider "http://$(hostname):3000/api/health"`.

### Rollback

The previous image is kept under `subtitle-editor:prod-prev-<date>`. To roll back, re-tag it as `subtitle-editor:prod`, recreate the container and reload nginx:

```bash
cd ~/containers
docker image tag subtitle-editor:prod-prev-<date> subtitle-editor:prod
docker compose up -d subtitle_editor
docker exec nginx nginx -t && docker exec nginx nginx -s reload
uv run --project ~/SCRIPTS/py_amr -m waf.purge_cache --host subtitle-editor.amruta.org
```

Verify the deployed bases actually moved when that matters:

```bash
docker history --format '{{.CreatedBy}}' subtitle-editor:prod | grep -o 'alpine-minirootfs-[0-9.]*-aarch64'
docker run --rm --entrypoint sh subtitle-editor:prod -c 'cat /etc/alpine-release; ls -la /app; command -v node || echo "no node (expected)"'
docker image inspect --format '{{.Size}}' subtitle-editor:prod
```

## Container facts

| Property    | Value                                                                                                                   |
| ----------- | ----------------------------------------------------------------------------------------------------------------------- |
| Image       | `subtitle-editor:prod` (built locally from `Dockerfile.prod`, `pull_policy: never`)                                     |
| Runtime     | AOT-compiled Next standalone binary `/app/server` (Bun 1.5 compile stage), `alpine:3.22` + `libstdc++`, no Node on disk |
| Container   | `subtitle_editor`                                                                                                       |
| Network     | `my_network`, pinned `192.168.1.109` — nginx caches upstream IPs at config load                                         |
| Memory      | `1g`                                                                                                                    |
| Healthcheck | `GET /api/health` via busybox `wget --spider` (public; see [security.md](security.md))                                  |
| Env         | `env_file: .env.local` (plus `NODE_ENV=production` from the image; compiled binary does not read `.env`)                |
| Mounts      | `../subtitle-translator-sqlpage/uploads:/app/shared_uploads:ro`, `/home/admin/git/captions:/app/captions:ro`            |
| DIUN        | `diun.enable: "false"` — a locally built image has nothing meaningful to compare                                        |

## Post-deploy verification

For a local image check before deploying, run the parity/smoke harness described in [testing.md](testing.md). After deploying, verify `/api/health`, the editor page, a hashed `/_next/static` asset, `/serwist/sw.js`, the legacy `/sw.js` tombstone, the PWA manifest and both subtitle APIs (no 404 on existing files).

## nginx

- Config: `~/containers/nginx/sites/subtitle-editor.amruta.org.conf`
- Applies: validate + reload as shown above.
- Serves `/serwist/sw.js`, legacy tombstone `/sw.js`, and `manifest.json` with `no-cache, no-store` (see [build-and-pwa.md](build-and-pwa.md)).

## Hard refresh

After a deploy that changes the service worker, users must hard-refresh to pick it up. Mention this whenever a release changes PWA behaviour.
