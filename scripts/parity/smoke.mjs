const HASHED_ASSET_RE = /\/_next\/static\/[A-Za-z0-9._~/-]+\.(?:js|css)/;

function findHashedAsset(html) {
  return html.match(HASHED_ASSET_RE)?.[0] ?? null;
}

export async function runSmoke(config, http) {
  // Resolve hashed asset path first (setup request, not part of the 50).
  const editorRes = await http.req("/", { cookie: http.validCookie });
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
    ["/", { cookie: http.validCookie }, 200],
    [
      `/api/load-captions?file=${config.captionsFile}`,
      { cookie: http.validCookie },
      200,
    ],
    [
      `/api/load-shared?file=${config.sharedFile}`,
      { cookie: http.validCookie },
      200,
    ],
    ["/serwist/sw.js", {}, 200],
    ["/sw.js", {}, 200],
    [assetPath, {}, 200],
  ];

  const runCycle = async () => {
    let errors = 0;
    for (const [pathname, opts, expected] of cases) {
      const res = await http.req(pathname, opts);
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

  // 5 cycles x 11 requests = 55 requests.
  const started = Date.now();
  let errors = 0;
  for (let cycle = 0; cycle < 5; cycle++) {
    errors += await runCycle();
  }
  const durationMs = Date.now() - started;
  const summary = {
    requests: 55,
    cycles: 5,
    uniquePerCycle: 11,
    assetPath,
    durationMs,
    errors,
  };
  console.log(JSON.stringify(summary));
  process.exit(errors === 0 ? 0 : 1);
}
