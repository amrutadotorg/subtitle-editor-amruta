import { createHmac } from "node:crypto";
import http from "node:http";

export function createHttpClient({ baseUrl, secret }) {
  // Wire format mirrors lib/sso.ts (source of truth for verification):
  // cookie value `amruta_sso=${username}|${expiresAt}|${hmacSha256Hex(secret, `${username}|${expiresAt}`)}`.
  // This standalone .mjs harness intentionally duplicates it rather than
  // importing TypeScript from lib/.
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

  const validCookie = makeCookie();
  const invalidSignatureCookie = makeCookie({ signature: "00".repeat(32) });

  async function req(pathname, { cookie, headers = {} } = {}) {
    const h = { "accept-encoding": "gzip", ...headers };
    if (cookie) h.cookie = cookie;
    return fetch(`${baseUrl}${pathname}`, {
      headers: h,
      redirect: "manual",
    });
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

  return { makeCookie, validCookie, invalidSignatureCookie, req, rawGet };
}

export function headersFromFetch(res) {
  const headers = {};
  for (const [name, value] of res.headers) {
    headers[name] = value;
  }
  return headers;
}
