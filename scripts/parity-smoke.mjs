#!/usr/bin/env node
// Production image parity + smoke harness. Runs against a built image started
// with prod-like env/mounts (or the legacy Node baseline image). Zero
// dependencies; Node >= 26.
//
// Usage:
//   SSO_SALT=... PARITY_VARIANT=compiled node scripts/parity-smoke.mjs <base-url> parity [out.json]
//   SSO_SALT=... node scripts/parity-smoke.mjs <base-url> smoke
//
// Required env:
//   SSO_SALT                  throwaway test secret used to sign test SSO cookies
//
// Optional env:
//   PARITY_VARIANT            compiled (default, production image) | baseline (Node image)
//   PARITY_CAPTIONS_FILE      request file name under /app/captions (default sample.en.vtt)
//   PARITY_CAPTIONS_HOST_FILE host file compared byte-for-byte (default repo fixture)
//   PARITY_SHARED_FILE        request file name under /app/shared_uploads (default nested/sample.vtt)
//   PARITY_SHARED_HOST_FILE   host file compared byte-for-byte (default repo fixture)
//
// PARITY_VARIANT selects the expected header values for parity mode:
//   compiled -> Bun-compiled binary values (incl. the accepted Content-Type
//               deviations recorded in ADR 0002 / decision 1B)
//   baseline -> legacy Node baseline values

import { createHmac } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const [baseUrlArg, mode = "parity", outFile] = process.argv.slice(2);
if (!baseUrlArg) {
  console.error("usage: parity-smoke.mjs <base-url> [parity|smoke] [out.json]");
  process.exit(2);
}
const baseUrl = baseUrlArg.replace(/\/$/, "");
const secret = process.env.SSO_SALT;
if (!secret) {
  console.error("SSO_SALT (throwaway test secret) is required");
  process.exit(2);
}
const variant = process.env.PARITY_VARIANT ?? "compiled";
if (variant !== "baseline" && variant !== "compiled") {
  console.error(
    `invalid PARITY_VARIANT: ${variant} (expected baseline|compiled)`,
  );
  process.exit(2);
}

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const CAPTIONS_FILE = process.env.PARITY_CAPTIONS_FILE ?? "sample.en.vtt";
const SHARED_FILE = process.env.PARITY_SHARED_FILE ?? "nested/sample.vtt";
const CAPTIONS_HOST =
  process.env.PARITY_CAPTIONS_HOST_FILE ??
  path.join(SCRIPT_DIR, "fixtures/parity/captions/sample.en.vtt");
const SHARED_HOST =
  process.env.PARITY_SHARED_HOST_FILE ??
  path.join(SCRIPT_DIR, "fixtures/parity/shared/nested/sample.vtt");

const LOGIN_URL =
  "https://www.amruta.org/wp-login.php?redirect_to=https://subtitle-editor.amruta.org/";
const SSO_REDIRECT_STATUS = 307;
const NEXT_INTL_REDIRECT_STATUS = 307;
const NEXT_LOCALE_COOKIE = "NEXT_LOCALE=en; Path=/; SameSite=lax";

const HTML_CONTENT_TYPE = "text/html; charset=utf-8";
const MANIFEST_CONTENT_TYPE = "application/json; charset=UTF-8";
const SW_CONTENT_TYPE = "application/javascript; charset=UTF-8";
const VTT_CONTENT_TYPE = "text/vtt; charset=utf-8";
const STATIC_CONTENT_TYPES = {
  css: "text/css; charset=UTF-8",
  js: "text/javascript; charset=UTF-8",
};
const GZIP_VARY =
  "rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch, Accept-Encoding";

const EXPECTED_HEADERS = {
  "content-security-policy":
    "default-src 'self'; script-src 'self' 'unsafe-eval' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob: data:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; worker-src 'self' blob:; connect-src 'self' blob:; upgrade-insecure-requests;",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
};
const SECURITY_HEADER_NAMES = Object.keys(EXPECTED_HEADERS);

// API response Content-Type expectations per variant. The two error kinds are
// the known accepted deviations from decision 1B (recorded in ADR 0002):
// the compiled runtime's Response defaults differ from Node's; no code
// normalization is added.
const API_CONTENT_TYPES = {
  jsonError: {
    baseline: "application/json",
    compiled: "application/json;charset=utf-8",
    acceptedDeviation: true,
  },
  plainError: {
    baseline: "text/plain;charset=UTF-8",
    compiled: null,
    acceptedDeviation: true,
  },
  vtt: {
    baseline: VTT_CONTENT_TYPE,
    compiled: VTT_CONTENT_TYPE,
    acceptedDeviation: false,
  },
};
const ACCEPTED_DEVIATION_CHECK_NAME =
  "known accepted deviation: API error Content-Type";

const HASHED_ASSET_RE = /\/_next\/static\/[A-Za-z0-9._~/-]+\.(?:js|css)/;

function findHashedAsset(html) {
  return html.match(HASHED_ASSET_RE)?.[0] ?? null;
}

function expectedStaticContentType(assetPath) {
  const ext = assetPath.split(".").pop();
  return STATIC_CONTENT_TYPES[ext] ?? null;
}

function makeCookie({
  username = "parity-user",
  expiresAt = Math.floor(Date.now() / 1000) + 3600,
  signature,
} = {}) {
  const payload = `${username}|${expiresAt}`;
  const sig =
    signature ?? createHmac("sha256", secret).update(payload).digest("hex");
  return `amruta_sso=${payload}|${sig}`;
}
const VALID_COOKIE = makeCookie();
const INVALID_SIGNATURE_COOKIE = makeCookie({ signature: "00".repeat(32) });

async function req(pathname, { cookie, headers = {} } = {}) {
  const h = { ...headers };
  if (cookie) h.cookie = cookie;
  const res = await fetch(`${baseUrl}${pathname}`, {
    headers: h,
    redirect: "manual",
  });
  return res;
}

function rawGet(pathname, headers = {}) {
  const url = new URL(pathname, baseUrl);
  return new Promise((resolve, reject) => {
    const r = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method: "GET",
        headers,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks),
          }),
        );
      },
    );
    r.on("error", reject);
    r.end();
  });
}

const results = [];
function check(name, ok, evidence) {
  results.push({ name, ok: !!ok, evidence });
  const mark = ok ? "PASS" : "FAIL";
  console.log(
    `[${mark}] ${name}${ok ? "" : " -> " + JSON.stringify(evidence)}`,
  );
  return ok;
}

const pickSecurityHeaders = (h) =>
  Object.fromEntries(SECURITY_HEADER_NAMES.map((name) => [name, h.get(name)]));

const securityHeadersMatch = (headers) =>
  Object.entries(EXPECTED_HEADERS).every(([name, value]) => {
    return headers?.[name] === value;
  });

function contentTypeObservation(kind, actual) {
  const expected = API_CONTENT_TYPES[kind][variant];
  const baselineValue = API_CONTENT_TYPES[kind].baseline;
  const compiledValue = API_CONTENT_TYPES[kind].compiled;
  return {
    kind,
    actual,
    expected,
    baselineValue,
    compiledValue,
    ok: actual === expected,
    isAcceptedDeviation:
      API_CONTENT_TYPES[kind].acceptedDeviation &&
      variant === "compiled" &&
      actual === compiledValue,
  };
}

const isAllowedTraversalRejection = (ev, body) =>
  (ev.status === 400 || ev.status === 403) &&
  ["Invalid file name format", "Access Denied"].includes(body);

async function checkHealth() {
  const res = await req("/api/health");
  const body = await res.text();
  const evidence = { status: res.status, body };
  check("/api/health -> 200 OK", res.status === 200 && body === "OK", evidence);
  return evidence;
}

async function checkUnauth() {
  const evidence = {};
  const cases = [
    { key: "/", path: "/", opts: {} },
    { key: "/en", path: "/en", opts: {} },
    { key: "/de", path: "/de", opts: {} },
    {
      key: "invalid-cookie-/en",
      path: "/en",
      opts: { cookie: INVALID_SIGNATURE_COOKIE },
    },
  ];
  for (const { key, path: pathname, opts } of cases) {
    const res = await req(pathname, opts);
    const location = res.headers.get("location");
    evidence[key] = { status: res.status, location };
    check(
      `unauth ${key} redirects to SSO login`,
      res.status === SSO_REDIRECT_STATUS && location === LOGIN_URL,
      evidence[key],
    );
  }
  return evidence;
}

async function checkPublic() {
  const evidence = {};
  for (const pathname of ["/offline", "/best-practices"]) {
    const res = await req(pathname);
    const html = await res.text();
    const contentType = res.headers.get("content-type");
    evidence[pathname] = {
      status: res.status,
      contentType,
      bytes: html.length,
    };
    check(
      `public ${pathname} -> 200 HTML without session`,
      res.status === 200 && contentType === HTML_CONTENT_TYPE,
      evidence[pathname],
    );
  }
  const manRes = await req("/manifest.json");
  const manText = await manRes.text();
  const manContentType = manRes.headers.get("content-type");
  let manJson = null;
  try {
    manJson = JSON.parse(manText);
  } catch {}
  evidence["/manifest.json"] = {
    status: manRes.status,
    contentType: manContentType,
    name: manJson?.name,
    icons: manJson?.icons?.length,
  };
  check(
    "PWA manifest /manifest.json -> 200 valid JSON",
    manRes.status === 200 &&
      manContentType === MANIFEST_CONTENT_TYPE &&
      manJson?.name === "Subtitle Editor" &&
      Array.isArray(manJson.icons) &&
      manJson.icons.length > 0,
    evidence["/manifest.json"],
  );
  return evidence;
}

async function checkAuth() {
  const evidence = {};
  const rootRes = await req("/", { cookie: VALID_COOKIE });
  const rootHtml = await rootRes.text();
  const rootContentType = rootRes.headers.get("content-type");
  const editorHeaders = pickSecurityHeaders(rootRes.headers);
  evidence["/"] = {
    status: rootRes.status,
    contentType: rootContentType,
    bytes: rootHtml.length,
    hasEnLocale: rootHtml.includes('data-locale="en"'),
    headers: editorHeaders,
  };
  check(
    "auth / -> 200 editor HTML",
    rootRes.status === 200 &&
      rootContentType === HTML_CONTENT_TYPE &&
      evidence["/"].hasEnLocale,
    evidence["/"],
  );

  const enRes = await req("/en", { cookie: VALID_COOKIE });
  const enLocation = enRes.headers.get("location");
  const enSetCookie = enRes.headers.get("set-cookie");
  evidence["/en"] = {
    status: enRes.status,
    location: enLocation,
    nextLocaleCookie: enSetCookie,
  };
  check(
    "auth /en -> next-intl redirect to default locale / with NEXT_LOCALE=en",
    enRes.status === NEXT_INTL_REDIRECT_STATUS &&
      enLocation === "/" &&
      enSetCookie === NEXT_LOCALE_COOKIE,
    evidence["/en"],
  );

  for (const locale of ["de", "pl"]) {
    const pathname = `/${locale}`;
    const res = await req(pathname, { cookie: VALID_COOKIE });
    const html = await res.text();
    const contentType = res.headers.get("content-type");
    const hasLocaleAttr = html.includes(`data-locale="${locale}"`);
    evidence[pathname] = {
      status: res.status,
      contentType,
      hasLocaleAttr,
      bytes: html.length,
    };
    check(
      `auth ${pathname} -> 200 HTML with next-intl locale ${locale}`,
      res.status === 200 && contentType === HTML_CONTENT_TYPE && hasLocaleAttr,
      evidence[pathname],
    );
  }

  const assetPath = findHashedAsset(rootHtml);
  if (assetPath) {
    const res = await req(assetPath);
    const body = await res.arrayBuffer();
    const contentType = res.headers.get("content-type");
    evidence.hashedAsset = {
      path: assetPath,
      status: res.status,
      contentType,
      bytes: body.byteLength,
    };
    check(
      `hashed asset ${assetPath} -> 200`,
      res.status === 200 &&
        body.byteLength > 0 &&
        contentType === expectedStaticContentType(assetPath),
      evidence.hashedAsset,
    );
  } else {
    check("hashed /_next/static asset referenced in HTML", false, {
      reason: "no asset path found",
    });
  }
  return { evidence, editorHeaders };
}

async function checkApi() {
  const evidence = {};
  const hostCaptions = fs.readFileSync(CAPTIONS_HOST, "utf8");
  const hostShared = fs.readFileSync(SHARED_HOST, "utf8");
  const contentTypeObservations = [];

  async function apiCase(name, pathname, opts, kind, expect) {
    const res = await req(pathname, opts);
    const body = await res.text();
    const actualContentType = res.headers.get("content-type");
    const contentType = contentTypeObservation(kind, actualContentType);
    const ev = {
      status: res.status,
      contentType: actualContentType,
      bodyLength: body.length,
      bodyHead: body.slice(0, 40),
    };
    const ok = expect(ev, body, res) && contentType.ok;
    contentTypeObservations.push({ name, ...contentType });
    evidence[name] = ev;
    check(`API ${name}`, ok, {
      ...ev,
      expectedContentType: contentType.expected,
    });
  }

  await apiCase(
    "load-captions 401 without cookie",
    `/api/load-captions?file=${CAPTIONS_FILE}`,
    {},
    "jsonError",
    (ev, body) => ev.status === 401 && body.includes("Authentication required"),
  );
  await apiCase(
    "load-captions 401 invalid cookie",
    `/api/load-captions?file=${CAPTIONS_FILE}`,
    { cookie: INVALID_SIGNATURE_COOKIE },
    "jsonError",
    (ev, body) => ev.status === 401 && body.includes("Invalid SSO signature"),
  );
  await apiCase(
    "load-captions 400 missing param",
    "/api/load-captions",
    { cookie: VALID_COOKIE },
    "plainError",
    (ev, body) => ev.status === 400 && body === "Missing file parameter",
  );
  await apiCase(
    "load-captions 400 bad extension",
    "/api/load-captions?file=test.en.srt",
    { cookie: VALID_COOKIE },
    "plainError",
    (ev, body) => ev.status === 400 && body === "Invalid file name format",
  );
  await apiCase(
    "load-captions 400 traversal ..",
    "/api/load-captions?file=..%2F..%2Fetc%2Fpasswd.vtt",
    { cookie: VALID_COOKIE },
    "plainError",
    isAllowedTraversalRejection,
  );
  await apiCase(
    "load-captions 400 embedded traversal",
    "/api/load-captions?file=foo%2F..%2Fbar.en.vtt",
    { cookie: VALID_COOKIE },
    "plainError",
    isAllowedTraversalRejection,
  );
  await apiCase(
    "load-captions 404 missing file",
    "/api/load-captions?file=nonexistent.en.vtt",
    { cookie: VALID_COOKIE },
    "plainError",
    (ev, body) => ev.status === 404 && body === "File not found",
  );
  await apiCase(
    "load-captions 200 mounted file",
    `/api/load-captions?file=${CAPTIONS_FILE}`,
    { cookie: VALID_COOKIE },
    "vtt",
    (ev, body) => ev.status === 200 && body === hostCaptions,
  );

  await apiCase(
    "load-shared 401 without cookie",
    `/api/load-shared?file=${SHARED_FILE}`,
    {},
    "jsonError",
    (ev, body) => ev.status === 401 && body.includes("Authentication required"),
  );
  await apiCase(
    "load-shared 400 missing param",
    "/api/load-shared",
    { cookie: VALID_COOKIE },
    "plainError",
    (ev, body) => ev.status === 400 && body === "Missing file parameter",
  );
  await apiCase(
    "load-shared 400 traversal ..",
    "/api/load-shared?file=..%2F..%2Fetc%2Fpasswd.vtt",
    { cookie: VALID_COOKIE },
    "plainError",
    isAllowedTraversalRejection,
  );
  await apiCase(
    "load-shared 400 invalid chars",
    "/api/load-shared?file=my%20file.vtt",
    { cookie: VALID_COOKIE },
    "plainError",
    (ev, body) => ev.status === 400 && body === "Invalid file name format",
  );
  await apiCase(
    "load-shared 404 missing file",
    "/api/load-shared?file=nonexistent.vtt",
    { cookie: VALID_COOKIE },
    "plainError",
    (ev, body) => ev.status === 404 && body === "File not found",
  );
  await apiCase(
    "load-shared 200 mounted file",
    `/api/load-shared?file=${SHARED_FILE}`,
    { cookie: VALID_COOKIE },
    "vtt",
    (ev, body) => ev.status === 200 && body === hostShared,
  );

  const mismatches = contentTypeObservations.filter((o) => !o.ok);
  const acceptedDeviation = {
    decision: "1B",
    variant,
    expectedValues: {
      jsonError: {
        baseline: API_CONTENT_TYPES.jsonError.baseline,
        compiled: API_CONTENT_TYPES.jsonError.compiled,
      },
      plainError: {
        baseline: API_CONTENT_TYPES.plainError.baseline,
        compiled: API_CONTENT_TYPES.plainError.compiled,
      },
    },
    observed: contentTypeObservations.map(
      ({ name, kind, actual, expected, ok, isAcceptedDeviation }) => ({
        name,
        kind,
        actual,
        expected,
        ok,
        isAcceptedDeviation,
      }),
    ),
    mismatches,
    note: "Compiled runtime Response Content-Type defaults on API error responses differ from Node; accepted via ADR 0002 (decision 1B) with no code normalization. Any other Content-Type value fails.",
  };
  check(
    ACCEPTED_DEVIATION_CHECK_NAME,
    mismatches.length === 0,
    acceptedDeviation,
  );
  return { evidence, acceptedDeviation };
}

async function checkPwa() {
  const evidence = {};
  const swRes = await req("/sw.js");
  const swText = await swRes.text();
  const swContentType = swRes.headers.get("content-type");
  evidence["/sw.js"] = {
    status: swRes.status,
    contentType: swContentType,
    bytes: swText.length,
    hasWorkboxImport: /workbox-[a-f0-9]+/.test(swText),
  };
  check(
    "service worker /sw.js -> 200",
    swRes.status === 200 &&
      swContentType === SW_CONTENT_TYPE &&
      swText.length > 100,
    evidence["/sw.js"],
  );
  const wbMatch = swText.match(/workbox-[a-f0-9]+/);
  if (wbMatch) {
    const wbRes = await req(`/${wbMatch[0]}.js`);
    const wbText = await wbRes.text();
    evidence.workbox = {
      path: `/${wbMatch[0]}.js`,
      status: wbRes.status,
      bytes: wbText.length,
    };
    check(
      `workbox asset ${wbMatch[0]}.js -> 200`,
      wbRes.status === 200 && wbText.length > 100,
      evidence.workbox,
    );
  } else {
    check("workbox asset referenced by sw.js", false, evidence["/sw.js"]);
  }
  const offRes = await req("/offline");
  const offText = await offRes.text();
  const offContentType = offRes.headers.get("content-type");
  evidence["/offline"] = {
    status: offRes.status,
    contentType: offContentType,
    bytes: offText.length,
    hasOfflineText: offText.includes("offline"),
  };
  check(
    "offline fallback /offline -> 200",
    offRes.status === 200 &&
      offContentType === HTML_CONTENT_TYPE &&
      evidence["/offline"].hasOfflineText,
    evidence["/offline"],
  );
  return evidence;
}

async function checkHeaders(editorHeaders) {
  const offRes = await req("/offline");
  const evidence = {
    "/offline": pickSecurityHeaders(offRes.headers),
    "auth /": editorHeaders,
  };
  check(
    "next.config headers() present and identical on /offline + auth /",
    Object.values(evidence).every(securityHeadersMatch),
    evidence,
  );
  return evidence;
}

async function checkGzip() {
  const evidence = {};
  const cases = [
    { name: "/offline", pathname: "/offline" },
    { name: "auth /", pathname: "/", cookie: VALID_COOKIE },
  ];
  for (const { name, pathname, cookie } of cases) {
    const headers = { "accept-encoding": "gzip" };
    if (cookie) headers.cookie = cookie;
    const raw = await rawGet(pathname, headers);
    const isGzip =
      raw.headers["content-encoding"] === "gzip" &&
      raw.body.length > 2 &&
      raw.body[0] === 0x1f &&
      raw.body[1] === 0x8b;
    let decodedLen = null;
    if (isGzip) {
      try {
        decodedLen = zlib.gunzipSync(raw.body).length;
      } catch {}
    }
    evidence[name] = {
      status: raw.status,
      contentEncoding: raw.headers["content-encoding"],
      vary: raw.headers["vary"],
      rawBytes: raw.body.length,
      decodedBytes: decodedLen,
    };
    check(
      `HTML compressed with gzip: ${name}`,
      raw.status === 200 &&
        isGzip &&
        raw.headers["vary"] === GZIP_VARY &&
        (decodedLen ?? 0) > 0,
      evidence[name],
    );
  }
  return evidence;
}

async function runParity() {
  const evidence = {};
  evidence.health = await checkHealth();
  evidence.unauth = await checkUnauth();
  evidence.public = await checkPublic();
  const auth = await checkAuth();
  evidence.auth = auth.evidence;
  evidence.editorHeaders = auth.editorHeaders;
  const api = await checkApi();
  evidence.api = api.evidence;
  evidence.acceptedDeviation = {
    name: ACCEPTED_DEVIATION_CHECK_NAME,
    ...api.acceptedDeviation,
  };
  evidence.pwa = await checkPwa();
  evidence.headers = await checkHeaders(auth.editorHeaders);
  evidence.gzip = await checkGzip();

  const failed = results.filter((r) => !r.ok);
  const summary = {
    baseUrl,
    mode,
    variant,
    checks: results,
    passed: results.length - failed.length,
    failed: failed.length,
    artifact: evidence,
  };
  if (outFile) fs.writeFileSync(outFile, JSON.stringify(summary, null, 2));
  console.log(`\n${summary.passed}/${results.length} checks passed`);
  process.exit(failed.length === 0 ? 0 : 1);
}

async function runSmoke() {
  // Resolve hashed asset path first (setup request, not part of the 50).
  const editorRes = await req("/", { cookie: VALID_COOKIE });
  const editorHtml = await editorRes.text();
  const assetPath = findHashedAsset(editorHtml);
  if (!assetPath) {
    console.error(
      "smoke: editor HTML does not reference a hashed /_next/static asset",
    );
    process.exit(1);
  }

  const cases = [
    ["/api/health", {}, 200],
    ["/offline", {}, 200],
    ["/best-practices", {}, 200],
    ["/manifest.json", {}, 200],
    ["/", {}, 307],
    ["/", { cookie: VALID_COOKIE }, 200],
    [`/api/load-captions?file=${CAPTIONS_FILE}`, { cookie: VALID_COOKIE }, 200],
    [`/api/load-shared?file=${SHARED_FILE}`, { cookie: VALID_COOKIE }, 200],
    ["/sw.js", {}, 200],
    [assetPath, {}, 200],
  ];

  const runCycle = async () => {
    let errors = 0;
    for (const [pathname, opts, expected] of cases) {
      const res = await req(pathname, opts);
      await res.arrayBuffer();
      if (res.status !== expected) {
        console.error(
          `smoke mismatch ${pathname}: got ${res.status}, expected ${expected}`,
        );
        errors++;
      }
    }
    return errors;
  };

  // 5 cycles x 10 requests = 50 requests.
  const started = Date.now();
  let errors = 0;
  for (let cycle = 0; cycle < 5; cycle++) {
    errors += await runCycle();
  }
  const durationMs = Date.now() - started;
  const summary = {
    requests: 50,
    cycles: 5,
    uniquePerCycle: 10,
    assetPath,
    durationMs,
    errors,
  };
  console.log(JSON.stringify(summary));
  process.exit(errors === 0 ? 0 : 1);
}

if (mode === "parity") {
  await runParity();
} else if (mode === "smoke") {
  await runSmoke();
} else {
  console.error(`unknown mode: ${mode}`);
  process.exit(2);
}
