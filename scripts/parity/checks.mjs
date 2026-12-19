import fs from "node:fs";
import zlib from "node:zlib";
import {
  ACCEPTED_DEVIATION_CHECK_NAME,
  API_CONTENT_TYPES,
  API_JSON_ERROR_BODY,
  API_MESSAGES,
  EXPECTED_SECURITY_HEADERS,
  HTML_CONTENT_TYPE,
  MANIFEST_CONTENT_TYPE,
  SERWIST_SW_CONTENT_TYPE,
  NEXT_INTL_REDIRECT_STATUS,
  NEXT_LOCALE_COOKIE,
  SSO_REDIRECT_STATUS,
  SW_CONTENT_TYPE,
  apiExpectedHeaders,
  compareResponseHeaders,
  editorHtmlHeaders,
  legacyTombstoneHeaders,
  expectedStaticContentType,
  hashedAssetHeaders,
  manifestHeaders,
  nextLocaleRedirectHeaders,
  publicHtmlHeaders,
  redirectLoginHeaders,
  serwistSwHeaders,
} from "./expected.mjs";
import { headersFromFetch } from "./http.mjs";

const HASHED_ASSET_RE = /\/_next\/static\/[A-Za-z0-9._~/-]+\.(?:js|css)/;

function findHashedAsset(html) {
  return html.match(HASHED_ASSET_RE)?.[0] ?? null;
}

function singleHeaderValue(headers, name) {
  const value = headers[name];
  if (value === undefined) return null;
  return Array.isArray(value) ? value.join(", ") : value;
}

export function createParityRunner(config, http) {
  const results = [];
  const fetchCache = new Map();
  const headerObservations = [];
  const apiContentTypeObservations = [];

  function check(name, ok, evidence) {
    results.push({ name, ok: !!ok, evidence });
    const mark = ok ? "PASS" : "FAIL";
    console.log(
      `[${mark}] ${name}${ok ? "" : " -> " + JSON.stringify(evidence)}`,
    );
    return ok;
  }

  async function fetchRecord(pathname, opts = {}) {
    const key = JSON.stringify([pathname, opts.cookie ?? null]);
    if (!fetchCache.has(key)) {
      const res = await http.req(pathname, opts);
      const body = Buffer.from(await res.arrayBuffer());
      fetchCache.set(key, {
        status: res.status,
        headers: headersFromFetch(res),
        body,
      });
    }
    return fetchCache.get(key);
  }

  function observeHeaders(label, headers) {
    headerObservations.push({ label, headers });
  }

  function responseHeaderCheck(
    record,
    expectedHeaders,
    { ignoreContentType } = {},
  ) {
    return compareResponseHeaders({
      headers: record.headers,
      expectedHeaders,
      baseUrl: config.baseUrl,
      byteLength: record.body.length,
      ignoreContentType,
    });
  }

  async function apiCase({
    checkName,
    label,
    pathname,
    opts = {},
    kind,
    status,
    body,
    cacheControl,
  }) {
    const record = await fetchRecord(pathname, opts);
    const text = record.body.toString("utf8");
    const actualContentType = singleHeaderValue(record.headers, "content-type");
    observeHeaders(label, record.headers);
    apiContentTypeObservations.push({
      label,
      kind,
      actual: actualContentType,
    });
    const headerCheck = responseHeaderCheck(
      record,
      apiExpectedHeaders(kind, config.variant, { cacheControl }),
      { ignoreContentType: true },
    );
    const ev = {
      status: record.status,
      contentType: actualContentType,
      bodyLength: text.length,
      bodyHead: text.slice(0, 40),
      headerMismatches: headerCheck.mismatches,
    };
    check(
      checkName,
      record.status === status && text === body && headerCheck.ok,
      {
        ...ev,
        expectedStatus: status,
        expectedBodyHead: body.slice(0, 40),
      },
    );
    return ev;
  }

  async function checkHealth() {
    return apiCase({
      checkName: "/api/health -> 200 OK",
      label: "health 200",
      pathname: "/api/health",
      kind: "plainDefault",
      status: 200,
      body: API_MESSAGES.health,
    });
  }

  async function checkUnauth() {
    const evidence = {};
    const cases = [
      { key: "/", pathname: "/", opts: {} },
      { key: "/en", pathname: "/en", opts: {} },
      { key: "/de", pathname: "/de", opts: {} },
      {
        key: "invalid-cookie-/en",
        pathname: "/en",
        opts: { cookie: http.invalidSignatureCookie },
      },
    ];
    for (const { key, pathname, opts } of cases) {
      const record = await fetchRecord(pathname, opts);
      observeHeaders(`unauth ${key}`, record.headers);
      const location = singleHeaderValue(record.headers, "location");
      const headerCheck = responseHeaderCheck(record, redirectLoginHeaders());
      evidence[key] = {
        status: record.status,
        location,
        headerMismatches: headerCheck.mismatches,
      };
      check(
        `unauth ${key} redirects to SSO login`,
        record.status === SSO_REDIRECT_STATUS &&
          location === redirectLoginHeaders().location &&
          headerCheck.ok,
        evidence[key],
      );
    }
    return evidence;
  }

  async function checkPublic() {
    const evidence = {};
    const records = {};
    for (const pathname of ["/offline", "/best-practices"]) {
      const record = await fetchRecord(pathname);
      const text = record.body.toString("utf8");
      const contentType = singleHeaderValue(record.headers, "content-type");
      observeHeaders(`public ${pathname}`, record.headers);
      const headerCheck = responseHeaderCheck(record, publicHtmlHeaders());
      records[pathname] = { record, text };
      evidence[pathname] = {
        status: record.status,
        contentType,
        bytes: text.length,
        headerMismatches: headerCheck.mismatches,
      };
      check(
        `public ${pathname} -> 200 HTML without session`,
        record.status === 200 &&
          contentType === HTML_CONTENT_TYPE &&
          headerCheck.ok,
        evidence[pathname],
      );
    }
    const manRecord = await fetchRecord("/manifest.json");
    const manText = manRecord.body.toString("utf8");
    const manContentType = singleHeaderValue(manRecord.headers, "content-type");
    observeHeaders("public /manifest.json", manRecord.headers);
    const manHeaderCheck = responseHeaderCheck(manRecord, manifestHeaders());
    let manJson = null;
    try {
      manJson = JSON.parse(manText);
    } catch {
      // Invalid JSON is reported by the manifest check below.
    }
    evidence["/manifest.json"] = {
      status: manRecord.status,
      contentType: manContentType,
      name: manJson?.name,
      icons: manJson?.icons?.length,
      headerMismatches: manHeaderCheck.mismatches,
    };
    check(
      "PWA manifest /manifest.json -> 200 valid JSON",
      manRecord.status === 200 &&
        manContentType === MANIFEST_CONTENT_TYPE &&
        manJson?.name === "Subtitle Editor" &&
        Array.isArray(manJson.icons) &&
        manJson.icons.length > 0 &&
        manHeaderCheck.ok,
      evidence["/manifest.json"],
    );
    return { evidence, records };
  }

  async function checkAuth() {
    const evidence = {};
    const rootRecord = await fetchRecord("/", { cookie: http.validCookie });
    const rootHtml = rootRecord.body.toString("utf8");
    const rootContentType = singleHeaderValue(
      rootRecord.headers,
      "content-type",
    );
    observeHeaders("auth /", rootRecord.headers);
    const rootHeaderCheck = responseHeaderCheck(
      rootRecord,
      editorHtmlHeaders("en", { middlewareRewrite: "/en" }),
    );
    evidence["/"] = {
      status: rootRecord.status,
      contentType: rootContentType,
      bytes: rootHtml.length,
      hasEnLocale: rootHtml.includes('data-locale="en"'),
      headerMismatches: rootHeaderCheck.mismatches,
    };
    check(
      "auth / -> 200 editor HTML",
      rootRecord.status === 200 &&
        rootContentType === HTML_CONTENT_TYPE &&
        evidence["/"].hasEnLocale &&
        rootHeaderCheck.ok,
      evidence["/"],
    );

    const enRecord = await fetchRecord("/en", { cookie: http.validCookie });
    const enLocation = singleHeaderValue(enRecord.headers, "location");
    const enSetCookie = singleHeaderValue(enRecord.headers, "set-cookie");
    observeHeaders("auth /en", enRecord.headers);
    const enHeaderCheck = responseHeaderCheck(
      enRecord,
      nextLocaleRedirectHeaders("en"),
    );
    evidence["/en"] = {
      status: enRecord.status,
      location: enLocation,
      nextLocaleCookie: enSetCookie,
      headerMismatches: enHeaderCheck.mismatches,
    };
    check(
      "auth /en -> next-intl redirect to default locale / with NEXT_LOCALE=en",
      enRecord.status === NEXT_INTL_REDIRECT_STATUS &&
        enLocation === "/" &&
        enSetCookie === NEXT_LOCALE_COOKIE("en") &&
        enHeaderCheck.ok,
      evidence["/en"],
    );

    for (const locale of ["de", "pl"]) {
      const pathname = `/${locale}`;
      const record = await fetchRecord(pathname, {
        cookie: http.validCookie,
      });
      const html = record.body.toString("utf8");
      const contentType = singleHeaderValue(record.headers, "content-type");
      observeHeaders(`auth ${pathname}`, record.headers);
      const headerCheck = responseHeaderCheck(
        record,
        editorHtmlHeaders(locale),
      );
      const hasLocaleAttr = html.includes(`data-locale="${locale}"`);
      evidence[pathname] = {
        status: record.status,
        contentType,
        hasLocaleAttr,
        bytes: html.length,
        headerMismatches: headerCheck.mismatches,
      };
      check(
        `auth ${pathname} -> 200 HTML with next-intl locale ${locale}`,
        record.status === 200 &&
          contentType === HTML_CONTENT_TYPE &&
          hasLocaleAttr &&
          headerCheck.ok,
        evidence[pathname],
      );
    }

    const assetPath = findHashedAsset(rootHtml);
    if (assetPath) {
      const record = await fetchRecord(assetPath);
      const contentType = singleHeaderValue(record.headers, "content-type");
      observeHeaders(`hashed asset ${assetPath}`, record.headers);
      const expectedContentType = expectedStaticContentType(assetPath);
      const headerCheck = responseHeaderCheck(
        record,
        hashedAssetHeaders(expectedContentType),
      );
      evidence.hashedAsset = {
        path: assetPath,
        status: record.status,
        contentType,
        bytes: record.body.length,
        headerMismatches: headerCheck.mismatches,
      };
      check(
        `hashed asset ${assetPath} -> 200`,
        record.status === 200 &&
          record.body.length > 0 &&
          contentType === expectedContentType &&
          headerCheck.ok,
        evidence.hashedAsset,
      );
    } else {
      check("hashed /_next/static asset referenced in HTML", false, {
        reason: "no asset path found",
      });
    }
    return { evidence };
  }

  async function checkApi() {
    const evidence = {};
    const captionsHost = fs.readFileSync(config.captionsHost, "utf8");
    const sharedHost = fs.readFileSync(config.sharedHost, "utf8");
    const valid = { cookie: http.validCookie };
    const cases = [
      {
        checkName: "API load-captions 401 without cookie",
        label: "load-captions 401 without cookie",
        pathname: `/api/load-captions?file=${config.captionsFile}`,
        opts: {},
        kind: "jsonError",
        status: 401,
        body: API_JSON_ERROR_BODY(API_MESSAGES.authRequired),
      },
      {
        checkName: "API load-captions 401 invalid cookie",
        label: "load-captions 401 invalid cookie",
        pathname: `/api/load-captions?file=${config.captionsFile}`,
        opts: { cookie: http.invalidSignatureCookie },
        kind: "jsonError",
        status: 401,
        body: API_JSON_ERROR_BODY(API_MESSAGES.invalidSignature),
      },
      {
        checkName: "API load-captions 400 missing param",
        label: "load-captions 400 missing param",
        pathname: "/api/load-captions",
        opts: valid,
        kind: "plainDefault",
        status: 400,
        body: API_MESSAGES.missingFile,
      },
      {
        checkName: "API load-captions 400 bad extension",
        label: "load-captions 400 bad extension",
        pathname: "/api/load-captions?file=test.en.srt",
        opts: valid,
        kind: "plainDefault",
        status: 400,
        body: API_MESSAGES.invalidFormat,
      },
      {
        checkName:
          "API load-captions 400 traversal .. -> Invalid file name format",
        label: "load-captions 400 traversal ..",
        pathname: "/api/load-captions?file=..%2F..%2Fetc%2Fpasswd.vtt",
        opts: valid,
        kind: "plainDefault",
        status: 400,
        body: API_MESSAGES.invalidFormat,
      },
      {
        checkName:
          "API load-captions 400 embedded traversal -> Invalid file name format",
        label: "load-captions 400 embedded traversal",
        pathname: "/api/load-captions?file=foo%2F..%2Fbar.en.vtt",
        opts: valid,
        kind: "plainDefault",
        status: 400,
        body: API_MESSAGES.invalidFormat,
      },
      {
        checkName: "API load-captions 404 missing file",
        label: "load-captions 404 missing file",
        pathname: "/api/load-captions?file=nonexistent.en.vtt",
        opts: valid,
        kind: "plainDefault",
        status: 404,
        body: API_MESSAGES.notFound,
      },
      {
        checkName: "API load-captions 500 read error",
        label: "load-captions 500 read error",
        pathname: `/api/load-captions?file=${config.captionsErrorFile}`,
        opts: valid,
        kind: "plainDefault",
        status: 500,
        body: API_MESSAGES.internalError,
        fixtureOnly: true,
      },
      {
        checkName: "API load-captions 200 mounted file",
        label: "load-captions 200 mounted file",
        pathname: `/api/load-captions?file=${config.captionsFile}`,
        opts: valid,
        kind: "vtt",
        status: 200,
        body: captionsHost,
        cacheControl: "public, max-age=300",
      },
      {
        checkName: "API load-shared 401 without cookie",
        label: "load-shared 401 without cookie",
        pathname: `/api/load-shared?file=${config.sharedFile}`,
        opts: {},
        kind: "jsonError",
        status: 401,
        body: API_JSON_ERROR_BODY(API_MESSAGES.authRequired),
      },
      {
        checkName: "API load-shared 400 missing param",
        label: "load-shared 400 missing param",
        pathname: "/api/load-shared",
        opts: valid,
        kind: "plainDefault",
        status: 400,
        body: API_MESSAGES.missingFile,
      },
      {
        checkName:
          "API load-shared 400 traversal .. -> Invalid file name format",
        label: "load-shared 400 traversal ..",
        pathname: "/api/load-shared?file=..%2F..%2Fetc%2Fpasswd.vtt",
        opts: valid,
        kind: "plainDefault",
        status: 400,
        body: API_MESSAGES.invalidFormat,
      },
      {
        checkName: "API load-shared 400 invalid chars",
        label: "load-shared 400 invalid chars",
        pathname: "/api/load-shared?file=my%20file.vtt",
        opts: valid,
        kind: "plainDefault",
        status: 400,
        body: API_MESSAGES.invalidFormat,
      },
      {
        checkName: "API load-shared 403 access denied -> Access Denied",
        label: "load-shared 403 access denied",
        pathname: "/api/load-shared?file=%2Ffoo.vtt",
        opts: valid,
        kind: "plainDefault",
        status: 403,
        body: API_MESSAGES.accessDenied,
      },
      {
        checkName: "API load-shared 404 missing file",
        label: "load-shared 404 missing file",
        pathname: "/api/load-shared?file=nonexistent.vtt",
        opts: valid,
        kind: "plainDefault",
        status: 404,
        body: API_MESSAGES.notFound,
      },
      {
        checkName: "API load-shared 500 read error",
        label: "load-shared 500 read error",
        pathname: `/api/load-shared?file=${config.sharedErrorFile}`,
        opts: valid,
        kind: "plainDefault",
        status: 500,
        body: API_MESSAGES.internalError,
        fixtureOnly: true,
      },
      {
        checkName: "API load-shared 200 mounted file",
        label: "load-shared 200 mounted file",
        pathname: `/api/load-shared?file=${config.sharedFile}`,
        opts: valid,
        kind: "vtt",
        status: 200,
        body: sharedHost,
        cacheControl: "no-store, must-revalidate",
      },
    ];

    for (const c of cases) {
      if (c.fixtureOnly && !config.fixtureErrors) continue;
      evidence[c.label] = await apiCase(c);
    }

    const expectedCounts = {
      jsonError: 3,
      plainDefault: config.fixtureErrors ? 13 : 11,
      vtt: 2,
    };
    const observedCounts = { jsonError: 0, plainDefault: 0, vtt: 0 };
    for (const obs of apiContentTypeObservations) {
      observedCounts[obs.kind]++;
    }
    const expectedValues = {};
    for (const [kind, entry] of Object.entries(API_CONTENT_TYPES)) {
      expectedValues[kind] = {
        baseline: entry.baseline,
        compiled: entry.compiled,
      };
    }
    const mismatches = [];
    for (const obs of apiContentTypeObservations) {
      const definition = API_CONTENT_TYPES[obs.kind];
      const expected = definition[config.variant];
      if (obs.actual !== expected) {
        mismatches.push({
          label: obs.label,
          kind: obs.kind,
          expected,
          actual: obs.actual,
          baseline: definition.baseline,
          compiled: definition.compiled,
        });
      }
    }
    const countMismatches = Object.entries(expectedCounts)
      .filter(([kind, expected]) => observedCounts[kind] !== expected)
      .map(([kind, expected]) => ({
        kind,
        expected,
        actual: observedCounts[kind],
      }));
    const expectedDeviationLabels = apiContentTypeObservations
      .filter((obs) => API_CONTENT_TYPES[obs.kind].acceptedDeviation)
      .map((obs) => obs.label);
    const baselineDiffLabels = apiContentTypeObservations
      .filter((obs) => obs.actual !== API_CONTENT_TYPES[obs.kind].baseline)
      .map((obs) => obs.label);
    const baselineDiffOk =
      config.variant === "compiled"
        ? expectedDeviationLabels.length === baselineDiffLabels.length &&
          expectedDeviationLabels.every((label) =>
            baselineDiffLabels.includes(label),
          )
        : baselineDiffLabels.length === 0;
    const acceptedDeviation = {
      decision: "1B",
      variant: config.variant,
      expectedCounts,
      observedCounts,
      expectedValues,
      observations: apiContentTypeObservations.map((obs) => {
        const definition = API_CONTENT_TYPES[obs.kind];
        return {
          ...obs,
          expected: definition[config.variant],
          baseline: definition.baseline,
          compiled: definition.compiled,
          acceptedDeviation: definition.acceptedDeviation,
        };
      }),
      mismatches,
      countMismatches,
      baselineDifferences: baselineDiffLabels,
      note: "Compiled runtime Response Content-Type defaults differ from Node for JSON errors (application/json;charset=utf-8 vs application/json) and plain API responses (no Content-Type vs text/plain;charset=UTF-8); compiled plain responses also omit gzip/Content-Encoding and Accept-Encoding from Vary. Accepted via ADR 0002 (decision 1B) with no API code normalization; any other Content-Type value fails.",
    };
    check(
      ACCEPTED_DEVIATION_CHECK_NAME,
      mismatches.length === 0 && countMismatches.length === 0 && baselineDiffOk,
      acceptedDeviation,
    );
    return { evidence, acceptedDeviation };
  }

  async function checkPwa(publicRecords) {
    const evidence = {};
    const swRecord = await fetchRecord("/serwist/sw.js");
    const swText = swRecord.body.toString("utf8");
    const swContentType = singleHeaderValue(swRecord.headers, "content-type");
    observeHeaders("pwa /serwist/sw.js", swRecord.headers);
    const swHeaderCheck = responseHeaderCheck(swRecord, serwistSwHeaders());
    evidence["/serwist/sw.js"] = {
      status: swRecord.status,
      contentType: swContentType,
      bytes: swText.length,
      hasSerwist: /serwist/i.test(swText),
      hasPrecache: /precache/i.test(swText),
      hasOfflineFallback: swText.includes("/offline"),
      headerMismatches: swHeaderCheck.mismatches,
    };
    check(
      "service worker /serwist/sw.js -> 200",
      swRecord.status === 200 &&
        swContentType === SERWIST_SW_CONTENT_TYPE &&
        swText.length > 1000 &&
        evidence["/serwist/sw.js"].hasSerwist &&
        evidence["/serwist/sw.js"].hasPrecache &&
        evidence["/serwist/sw.js"].hasOfflineFallback &&
        swHeaderCheck.ok,
      evidence["/serwist/sw.js"],
    );
    const tombstoneRecord = await fetchRecord("/sw.js");
    const tombstoneText = tombstoneRecord.body.toString("utf8");
    const tombstoneContentType = singleHeaderValue(
      tombstoneRecord.headers,
      "content-type",
    );
    observeHeaders("pwa /sw.js", tombstoneRecord.headers);
    const tombstoneHeaderCheck = responseHeaderCheck(
      tombstoneRecord,
      legacyTombstoneHeaders(),
    );
    evidence["/sw.js"] = {
      status: tombstoneRecord.status,
      contentType: tombstoneContentType,
      bytes: tombstoneText.length,
      unregisters: tombstoneText.includes("registration.unregister"),
      clearsCaches: tombstoneText.includes("caches.delete"),
      hasWorkbox: /workbox/i.test(tombstoneText),
      headerMismatches: tombstoneHeaderCheck.mismatches,
    };
    check(
      "legacy tombstone /sw.js -> 200",
      tombstoneRecord.status === 200 &&
        tombstoneContentType === SW_CONTENT_TYPE &&
        tombstoneText.length > 100 &&
        evidence["/sw.js"].unregisters &&
        evidence["/sw.js"].clearsCaches &&
        !evidence["/sw.js"].hasWorkbox &&
        tombstoneHeaderCheck.ok,
      evidence["/sw.js"],
    );
    const { record: offRecord, text: offText } = publicRecords["/offline"];
    const offContentType = singleHeaderValue(offRecord.headers, "content-type");
    evidence["/offline"] = {
      status: offRecord.status,
      contentType: offContentType,
      bytes: offText.length,
      hasOfflineText: offText.includes("offline"),
    };
    check(
      "offline fallback /offline -> 200",
      offRecord.status === 200 &&
        offContentType === HTML_CONTENT_TYPE &&
        evidence["/offline"].hasOfflineText,
      evidence["/offline"],
    );
    return evidence;
  }

  async function checkGzip() {
    const evidence = {};
    const cases = [
      {
        name: "/offline",
        pathname: "/offline",
        headers: { "accept-encoding": "gzip" },
        expectedHeaders: publicHtmlHeaders(),
      },
      {
        name: "auth /",
        pathname: "/",
        headers: {
          "accept-encoding": "gzip",
          cookie: http.validCookie,
        },
        expectedHeaders: editorHtmlHeaders("en", {
          middlewareRewrite: "/en",
        }),
      },
    ];
    for (const { name, pathname, headers, expectedHeaders } of cases) {
      const raw = await http.rawGet(pathname, headers);
      observeHeaders(`gzip ${name}`, raw.headers);
      const headerCheck = compareResponseHeaders({
        headers: raw.headers,
        expectedHeaders,
        baseUrl: config.baseUrl,
        byteLength: raw.body.length,
      });
      const isGzip =
        singleHeaderValue(raw.headers, "content-encoding") === "gzip" &&
        raw.body.length > 2 &&
        raw.body[0] === 0x1f &&
        raw.body[1] === 0x8b;
      let decodedLen = null;
      if (isGzip) {
        try {
          decodedLen = zlib.gunzipSync(raw.body).length;
        } catch {
          // Leave decodedLen null when the body is not gzip.
        }
      }
      evidence[name] = {
        status: raw.status,
        contentEncoding: singleHeaderValue(raw.headers, "content-encoding"),
        vary: singleHeaderValue(raw.headers, "vary"),
        rawBytes: raw.body.length,
        decodedBytes: decodedLen,
        headerMismatches: headerCheck.mismatches,
      };
      check(
        `HTML compressed with gzip: ${name}`,
        raw.status === 200 && isGzip && (decodedLen ?? 0) > 0 && headerCheck.ok,
        evidence[name],
      );
    }
    return evidence;
  }

  function checkHeaders() {
    const mismatches = [];
    for (const obs of headerObservations) {
      for (const [name, expected] of Object.entries(
        EXPECTED_SECURITY_HEADERS,
      )) {
        const actual = singleHeaderValue(obs.headers, name);
        if (actual !== expected) {
          mismatches.push({
            case: obs.label,
            header: name,
            expected,
            actual,
          });
        }
      }
    }
    const evidence = {
      observedResponses: headerObservations.length,
      mismatches,
    };
    check(
      "next.config headers() present and identical on all checked responses",
      mismatches.length === 0,
      evidence,
    );
    return evidence;
  }

  async function runParity() {
    const evidence = {};
    evidence.health = await checkHealth();
    evidence.unauth = await checkUnauth();
    const publicResult = await checkPublic();
    evidence.public = publicResult.evidence;
    const auth = await checkAuth();
    evidence.auth = auth.evidence;
    const api = await checkApi();
    evidence.api = api.evidence;
    evidence.acceptedDeviation = {
      name: ACCEPTED_DEVIATION_CHECK_NAME,
      ...api.acceptedDeviation,
    };
    evidence.pwa = await checkPwa(publicResult.records);
    evidence.gzip = await checkGzip();
    evidence.headers = checkHeaders();

    const failed = results.filter((r) => !r.ok);
    const summary = {
      baseUrl: config.baseUrl,
      mode: config.mode,
      variant: config.variant,
      checks: results,
      passed: results.length - failed.length,
      failed: failed.length,
      artifact: evidence,
    };
    if (config.outFile) {
      fs.writeFileSync(config.outFile, JSON.stringify(summary, null, 2));
    }
    console.log(`\n${summary.passed}/${results.length} checks passed`);
    process.exit(failed.length === 0 ? 0 : 1);
  }

  return { runParity };
}
