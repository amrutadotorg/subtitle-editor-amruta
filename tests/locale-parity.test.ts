import test from "node:test";
import assert from "node:assert/strict";
import { locales } from "../lib/locales";
import { flattenLeaves, loadCatalog } from "./helpers/locale-keys";

const placeholderNames = (value: string): string[] =>
  [...value.matchAll(/\{([a-zA-Z_][\w]*)\s*[,}]/g)]
    .map((match) => match[1])
    .sort();

test("locale catalogs match en object keys while treating arrays as leaves", () => {
  const en = flattenLeaves(loadCatalog("en"));
  for (const locale of locales.filter((value) => value !== "en")) {
    const leaves = flattenLeaves(loadCatalog(locale));
    const missing = [...en.keys()].filter((key) => !leaves.has(key));
    const extra = [...leaves.keys()].filter((key) => !en.has(key));

    assert.deepEqual(missing, [], `${locale} missing: ${missing.join(", ")}`);
    assert.deepEqual(extra, [], `${locale} extra: ${extra.join(", ")}`);
  }
});

test("locale catalogs have no blank values and keep ICU placeholders", () => {
  const en = flattenLeaves(loadCatalog("en"));
  for (const locale of locales) {
    const leaves = flattenLeaves(loadCatalog(locale));
    for (const [key, value] of leaves) {
      if (typeof value === "string") {
        assert.ok(
          value.trim().length > 0,
          `${locale} has blank string at ${key}`,
        );
        const enValue = en.get(key);
        if (typeof enValue === "string") {
          assert.deepEqual(
            placeholderNames(value),
            placeholderNames(enValue),
            `${locale} placeholder mismatch at ${key}`,
          );
        }
      }
    }
  }
});
