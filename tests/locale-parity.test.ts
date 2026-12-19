import test from "node:test";
import assert from "node:assert/strict";
import { locales } from "../lib/locales";
import { flattenKeys, loadCatalog } from "./helpers/locale-keys";

test("locale catalogs match en object keys while treating arrays as leaves", () => {
  const en = new Set(flattenKeys(loadCatalog("en")));
  for (const locale of locales.filter((value) => value !== "en")) {
    const keys = new Set(flattenKeys(loadCatalog(locale)));
    const missing = [...en].filter((key) => !keys.has(key));
    const extra = [...keys].filter((key) => !en.has(key));

    assert.deepEqual(missing, [], `${locale} missing: ${missing.join(", ")}`);
    assert.deepEqual(extra, [], `${locale} extra: ${extra.join(", ")}`);
  }
});
