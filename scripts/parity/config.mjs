import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPTS_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// Directory fixtures that make fs.readFileSync throw EISDIR (500) in both API
// routes. They live in scripts/fixtures/parity and are mounted with the default
// fixtures; use PARITY_FIXTURE_ERRORS=0 when running against real volumes that
// do not contain them (the two fixture-only 500 checks are then omitted).
export const FIXTURE_ERROR_FILES = Object.freeze({
  captions: "trigger500.en.vtt",
  shared: "trigger500.vtt",
});

export class ConfigError extends Error {}

export function parseConfig(argv, env) {
  const [baseUrlArg, mode = "parity", outFile] = argv;
  if (!baseUrlArg) {
    throw new ConfigError(
      "usage: parity-smoke.mjs <base-url> [parity|smoke] [out.json]",
    );
  }
  if (mode !== "parity" && mode !== "smoke") {
    throw new ConfigError(`unknown mode: ${mode}`);
  }

  const secret = env.SSO_SALT;
  if (!secret) {
    throw new ConfigError("SSO_SALT (throwaway test secret) is required");
  }

  const variant = env.PARITY_VARIANT ?? "compiled";
  if (variant !== "baseline" && variant !== "compiled") {
    throw new ConfigError(
      `invalid PARITY_VARIANT: ${variant} (expected baseline|compiled)`,
    );
  }

  const fixtureErrorsRaw = env.PARITY_FIXTURE_ERRORS ?? "1";
  if (fixtureErrorsRaw !== "0" && fixtureErrorsRaw !== "1") {
    throw new ConfigError(
      `invalid PARITY_FIXTURE_ERRORS: ${fixtureErrorsRaw} (expected 0|1)`,
    );
  }

  const fixturesDir = path.join(SCRIPTS_DIR, "fixtures/parity");
  return {
    baseUrl: baseUrlArg.replace(/\/$/, ""),
    mode,
    outFile,
    secret,
    variant,
    fixtureErrors: fixtureErrorsRaw === "1",
    captionsFile: env.PARITY_CAPTIONS_FILE ?? "sample.en.vtt",
    sharedFile: env.PARITY_SHARED_FILE ?? "nested/sample.vtt",
    captionsHost:
      env.PARITY_CAPTIONS_HOST_FILE ??
      path.join(fixturesDir, "captions/sample.en.vtt"),
    sharedHost:
      env.PARITY_SHARED_HOST_FILE ??
      path.join(fixturesDir, "shared/nested/sample.vtt"),
    captionsErrorFile: FIXTURE_ERROR_FILES.captions,
    sharedErrorFile: FIXTURE_ERROR_FILES.shared,
  };
}
