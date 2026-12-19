import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import {
  DEFAULT_LOCALE,
  SITE_URL,
  getLocalePath,
  getLocaleUrl,
  isValidLocale,
  localeConfig,
  locales,
} from "../lib/locales";

test("supported locales match the message catalog files", () => {
  const catalogLocales = readdirSync("messages")
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.slice(0, -".json".length))
    .sort();
  assert.deepEqual([...locales].sort(), catalogLocales);
  assert.equal(new Set(locales).size, locales.length);
  assert.ok(locales.includes(DEFAULT_LOCALE));
});

test("locale config has one complete entry per locale", () => {
  assert.deepEqual(Object.keys(localeConfig).sort(), [...locales].sort());
  for (const locale of locales) {
    const config = localeConfig[locale];
    assert.ok(config.name.trim().length > 0, `${locale} name`);
    assert.ok(config.nativeName.trim().length > 0, `${locale} nativeName`);
    assert.ok(config.openGraphLocale.trim().length > 0, `${locale} og locale`);
    assert.equal(config.url, getLocaleUrl(locale), `${locale} url`);
    assert.equal(
      config.url,
      locale === "en" ? SITE_URL : `${SITE_URL}/${locale}`,
      `${locale} url scheme`,
    );
  }
});

test("locale paths and validation cover every supported locale", () => {
  assert.equal(getLocalePath("en"), "/");
  assert.equal(getLocaleUrl("pl"), "https://subtitle-editor.org/pl");
  for (const locale of locales) {
    assert.equal(isValidLocale(locale), true, locale);
    assert.ok(getLocalePath(locale).startsWith("/"));
  }
  assert.equal(isValidLocale("xx"), false);
  assert.equal(isValidLocale(""), false);
});

test("parity harness pins exactly the supported locale hreflangs", () => {
  const expectedSource = readFileSync("scripts/parity/expected.mjs", "utf8");
  const hreflangs = [...expectedSource.matchAll(/hreflang="([^"]+)"/g)]
    .map((match) => match[1])
    .filter((locale) => locale !== "x-default")
    .sort();
  assert.deepEqual(hreflangs, [...locales].sort());
});

test("Polish is available as a supported locale", () => {
  assert.ok(locales.includes("pl"));
  assert.equal(localeConfig.pl.name, "Polish");
  assert.equal(localeConfig.pl.nativeName, "Polski");
  assert.equal(localeConfig.pl.url, "https://subtitle-editor.org/pl");
  assert.equal(isValidLocale("pl"), true);
});
