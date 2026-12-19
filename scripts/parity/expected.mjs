// Expected production behavior contract for the parity harness. Values are
// pinned deliberately (independent of server code): change them only together
// with the ADR/docs and the API routes. API error bodies/messages mirror
// app/api/load-captions/route.ts, app/api/load-shared/route.ts,
// app/api/health/route.ts and lib/sso.ts; keep this table as their single
// expected-value source in the harness.
export const LOGIN_URL =
  "https://www.amruta.org/wp-login.php?redirect_to=https://subtitle-editor.amruta.org/";
export const SSO_REDIRECT_STATUS = 307;
export const NEXT_INTL_REDIRECT_STATUS = 307;
export const NEXT_LOCALE_COOKIE = (locale) =>
  `NEXT_LOCALE=${locale}; Path=/; SameSite=lax`;

export const HTML_CONTENT_TYPE = "text/html; charset=utf-8";
export const MANIFEST_CONTENT_TYPE = "application/json; charset=UTF-8";
export const SW_CONTENT_TYPE = "application/javascript; charset=UTF-8";
export const SERWIST_SW_CONTENT_TYPE = "application/javascript";
export const VTT_CONTENT_TYPE = "text/vtt; charset=utf-8";
export const STATIC_CONTENT_TYPES = {
  css: "text/css; charset=UTF-8",
  js: "application/javascript; charset=UTF-8",
};

export const EXPECTED_SECURITY_HEADERS = {
  "content-security-policy":
    "default-src 'self'; script-src 'self' 'unsafe-eval' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob: data:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; worker-src 'self' blob:; connect-src 'self' blob:; upgrade-insecure-requests;",
  "x-frame-options": "DENY",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
};
export const SECURITY_HEADER_NAMES = Object.keys(EXPECTED_SECURITY_HEADERS);

export const API_MESSAGES = {
  health: "OK",
  missingFile: "Missing file parameter",
  invalidFormat: "Invalid file name format",
  accessDenied: "Access Denied",
  notFound: "File not found",
  internalError: "Internal Server Error",
  authRequired: "Authentication required",
  invalidSignature: "Invalid SSO signature",
};

// JSON body emitted by NextResponse.json({ error: message }, { status }).
export const API_JSON_ERROR_BODY = (message) =>
  JSON.stringify({ error: message });

// API Content-Type expectations per variant. `plainDefault` covers every API
// response that relies on the runtime's default plain-text Content-Type:
// health 200 and plain 400/403/404/500 errors. Decision 1B accepts the compiled
// runtime defaults without normalising API code (ADR 0002).
export const API_CONTENT_TYPES = {
  jsonError: {
    baseline: "application/json",
    compiled: "application/json;charset=utf-8",
    acceptedDeviation: true,
  },
  plainDefault: {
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
export const ACCEPTED_DEVIATION_CHECK_NAME =
  "known accepted deviation: API Content-Type defaults";

const VARY_NEXT_ROUTER =
  "rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch";
const VARY_NEXT_ROUTER_ENCODING = `${VARY_NEXT_ROUTER}, Accept-Encoding`;

const CONNECTION_HEADERS = {
  connection: "keep-alive",
  "keep-alive": "timeout=5",
};
const CHUNKED_HEADERS = {
  ...CONNECTION_HEADERS,
  "transfer-encoding": "chunked",
};

const HTTP_DATE_TOKEN = "<http-date>";
const ETAG_TOKEN = "<etag>";
const BODY_LENGTH_TOKEN = "<body-length>";
const HTTP_DATE_RE =
  /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/;
const ETAG_RE = /^(?:W\/)?"[^"]+"$/;

// next-intl Link header; origin and build-hashed font URLs are normalised by
// normalizeHeaders so the rest of the value is pinned exactly.
const LINK_TEMPLATE = [
  '<origin/ar>; rel="alternate"; hreflang="ar"',
  '<origin/bn>; rel="alternate"; hreflang="bn"',
  '<origin/de>; rel="alternate"; hreflang="de"',
  '<origin/>; rel="alternate"; hreflang="en"',
  '<origin/es>; rel="alternate"; hreflang="es"',
  '<origin/fr>; rel="alternate"; hreflang="fr"',
  '<origin/hi>; rel="alternate"; hreflang="hi"',
  '<origin/mr>; rel="alternate"; hreflang="mr"',
  '<origin/pl>; rel="alternate"; hreflang="pl"',
  '<origin/pt>; rel="alternate"; hreflang="pt"',
  '<origin/ru>; rel="alternate"; hreflang="ru"',
  '<origin/yue>; rel="alternate"; hreflang="yue"',
  '<origin/zh>; rel="alternate"; hreflang="zh"',
  '<origin/>; rel="alternate"; hreflang="x-default"',
  '<static-media>; rel=preload; as="font"; crossorigin=""; type="font/woff2"',
  '<static-media>; rel=preload; as="font"; crossorigin=""; type="font/woff2"',
].join(", ");

function chunkyBase() {
  return {
    ...CHUNKED_HEADERS,
    date: HTTP_DATE_TOKEN,
  };
}

export function apiExpectedHeaders(kind, variant, { cacheControl } = {}) {
  const headers = {
    ...chunkyBase(),
    vary: VARY_NEXT_ROUTER_ENCODING,
  };
  if (kind === "plainDefault") {
    // Decision 1B side effect: compiled plain responses have no Content-Type,
    // so Next does not mark them compressible (no gzip, Vary drops encoding).
    headers.vary =
      variant === "compiled" ? VARY_NEXT_ROUTER : VARY_NEXT_ROUTER_ENCODING;
    if (variant === "baseline") headers["content-encoding"] = "gzip";
    return headers;
  }
  headers["content-encoding"] = "gzip";
  if (kind === "vtt") {
    if (!cacheControl) throw new Error("vtt headers need cacheControl");
    headers["cache-control"] = cacheControl;
  }
  return headers;
}

export function redirectLoginHeaders() {
  return {
    ...chunkyBase(),
    location: LOGIN_URL,
  };
}

export function nextLocaleRedirectHeaders(locale) {
  return {
    ...chunkyBase(),
    location: "/",
    "set-cookie": NEXT_LOCALE_COOKIE(locale),
  };
}

export function publicHtmlHeaders() {
  return {
    ...chunkyBase(),
    "cache-control": "s-maxage=31536000",
    "content-encoding": "gzip",
    "content-type": HTML_CONTENT_TYPE,
    etag: ETAG_TOKEN,
    vary: VARY_NEXT_ROUTER_ENCODING,
    "x-nextjs-cache": "HIT",
    "x-nextjs-prerender": "1, 1",
    "x-nextjs-stale-time": "300",
    "x-powered-by": "Next.js",
  };
}

export function editorHtmlHeaders(locale, { middlewareRewrite } = {}) {
  const headers = {
    ...chunkyBase(),
    "cache-control": "private, no-cache, no-store, max-age=0, must-revalidate",
    "content-encoding": "gzip",
    "content-type": HTML_CONTENT_TYPE,
    link: LINK_TEMPLATE,
    "set-cookie": NEXT_LOCALE_COOKIE(locale),
    vary: VARY_NEXT_ROUTER_ENCODING,
    "x-powered-by": "Next.js",
  };
  if (middlewareRewrite) {
    headers["x-middleware-rewrite"] = middlewareRewrite;
  }
  return headers;
}

export function hashedAssetHeaders(contentType) {
  return {
    ...chunkyBase(),
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=31536000, immutable",
    "content-encoding": "gzip",
    "content-type": contentType,
    etag: ETAG_TOKEN,
    "last-modified": HTTP_DATE_TOKEN,
    vary: "Accept-Encoding",
  };
}

export function manifestHeaders() {
  return {
    ...CONNECTION_HEADERS,
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=0",
    "content-length": BODY_LENGTH_TOKEN,
    "content-type": MANIFEST_CONTENT_TYPE,
    date: HTTP_DATE_TOKEN,
    etag: ETAG_TOKEN,
    "last-modified": HTTP_DATE_TOKEN,
    vary: "Accept-Encoding",
  };
}

export function legacyTombstoneHeaders() {
  return {
    ...CONNECTION_HEADERS,
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=0",
    "content-length": BODY_LENGTH_TOKEN,
    "content-type": SW_CONTENT_TYPE,
    date: HTTP_DATE_TOKEN,
    etag: ETAG_TOKEN,
    "last-modified": HTTP_DATE_TOKEN,
    vary: "Accept-Encoding",
  };
}

export function serwistSwHeaders() {
  return {
    ...chunkyBase(),
    "cache-control": "s-maxage=31536000",
    "content-encoding": "gzip",
    "content-type": SERWIST_SW_CONTENT_TYPE,
    "service-worker-allowed": "/",
    vary: VARY_NEXT_ROUTER_ENCODING,
    "x-nextjs-cache": "HIT",
  };
}

export function normalizeHeaders(headers, { baseUrl, byteLength }) {
  const normalized = {};
  for (const [rawName, rawValue] of Object.entries(headers)) {
    const name = rawName.toLowerCase();
    let value = Array.isArray(rawValue)
      ? rawValue.join("\n")
      : String(rawValue);
    if (name === "date" || name === "last-modified") {
      value = HTTP_DATE_RE.test(value)
        ? HTTP_DATE_TOKEN
        : `invalid-http-date:${value}`;
    } else if (name === "etag") {
      value = ETAG_RE.test(value) ? ETAG_TOKEN : `invalid-etag:${value}`;
    } else if (name === "content-length") {
      value =
        /^\d+$/.test(value) && Number(value) === byteLength
          ? BODY_LENGTH_TOKEN
          : `content-length-mismatch:${value}!=${byteLength}`;
    } else if (name === "link") {
      value = value
        .replaceAll(`<${baseUrl}`, "<origin")
        .replace(
          /<\/_next\/static\/media\/[A-Za-z0-9._-]+>/g,
          "<static-media>",
        );
    }
    normalized[name] = value;
  }
  return normalized;
}

// Compares the complete response header set except:
// - the four next.config headers(), which checkHeaders verifies globally on
//   every response;
// - content-type when ignoreContentType is set (API routes), which the named
//   accepted-deviation check verifies for every API response.
export function compareResponseHeaders({
  headers,
  expectedHeaders,
  baseUrl,
  byteLength,
  ignoreContentType = false,
}) {
  const normalized = normalizeHeaders(headers, { baseUrl, byteLength });
  const actual = { ...normalized };
  for (const name of SECURITY_HEADER_NAMES) delete actual[name];
  if (ignoreContentType) delete actual["content-type"];
  const expected = { ...expectedHeaders };
  const names = [
    ...new Set([...Object.keys(actual), ...Object.keys(expected)]),
  ].sort();
  const mismatches = [];
  for (const name of names) {
    if (actual[name] !== expected[name]) {
      mismatches.push({
        header: name,
        expected: expected[name] ?? null,
        actual: actual[name] ?? null,
      });
    }
  }
  return { ok: mismatches.length === 0, mismatches, normalized };
}

export function expectedStaticContentType(assetPath) {
  return STATIC_CONTENT_TYPES[assetPath.split(".").pop()] ?? null;
}
