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
//   PARITY_FIXTURE_ERRORS     1 (default) includes the two fixture-only 500 checks;
//                             0 omits them for real volumes without fixture dirs
//
// PARITY_VARIANT selects the pinned expected header values for parity mode:
//   compiled -> Bun-compiled binary values (incl. accepted decision 1B
//               runtime-default Content-Type deviations in ADR 0002)
//   baseline -> legacy Node baseline values

import { createParityRunner } from "./parity/checks.mjs";
import { ConfigError, parseConfig } from "./parity/config.mjs";
import { createHttpClient } from "./parity/http.mjs";
import { runSmoke } from "./parity/smoke.mjs";

let config;
try {
  config = parseConfig(process.argv.slice(2), process.env);
} catch (error) {
  if (error instanceof ConfigError) {
    console.error(error.message);
    process.exit(2);
  }
  throw error;
}

const http = createHttpClient(config);
if (config.mode === "parity") {
  const runner = createParityRunner(config, http);
  await runner.runParity();
} else {
  await runSmoke(config, http);
}
