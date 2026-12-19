import test from "node:test";
import assert from "node:assert/strict";
import {
  hasSubtitleUrlImport,
  parseSubtitleUrlImport,
  stripLegacySubtitleUrlParams,
  stripSubtitleUrlParams,
} from "../lib/subtitle-url-import";

test("import and caption params signal a fresh import", () => {
  assert.equal(
    hasSubtitleUrlImport(
      "?import=b69fe3a6%2FmJ7rpdD1f%5FE%2Evtt&ytid=mJ7rpdD1f%5FE&lang=pl&vimeo_id=1234753700",
    ),
    true,
  );
  assert.equal(hasSubtitleUrlImport("?caption=mJ7rpdD1f_E.en.vtt"), true);
  assert.equal(
    hasSubtitleUrlImport("?import=shared.vtt&caption=other.vtt"),
    true,
  );
  assert.equal(hasSubtitleUrlImport("?lang=pl&caption=c.en.vtt"), true);
});

test("ytid/lang alone (post-import URL) is not an import intent", () => {
  assert.equal(hasSubtitleUrlImport("?ytid=mJ7rpdD1f_E&lang=pl"), false);
  assert.equal(
    hasSubtitleUrlImport("?ytid=mJ7rpdD1f_E&lang=pl&vimeo_id=1"),
    false,
  );
  assert.equal(hasSubtitleUrlImport(""), false);
  assert.equal(hasSubtitleUrlImport("?foo=bar"), false);
});

test("empty param values do not count, matching the loader's truthiness check", () => {
  assert.equal(hasSubtitleUrlImport("?import="), false);
  assert.equal(hasSubtitleUrlImport("?caption"), false);
  assert.equal(hasSubtitleUrlImport("?import=%20"), false);
  assert.equal(hasSubtitleUrlImport("?caption=%20"), false);
});

test("parseSubtitleUrlImport returns the trimmed value and prefers caption", () => {
  assert.deepEqual(
    parseSubtitleUrlImport("?caption=%20c.vtt%20&import=s.vtt"),
    {
      kind: "caption",
      value: "c.vtt",
    },
  );
  assert.deepEqual(parseSubtitleUrlImport("?import=%20s.vtt%20"), {
    kind: "shared",
    value: "s.vtt",
  });
  assert.equal(parseSubtitleUrlImport("?import=%20"), null);
  assert.equal(parseSubtitleUrlImport("?ytid=abc&lang=pl"), null);
  assert.deepEqual(
    parseSubtitleUrlImport(
      "?import=b69fe3a6%2FmJ7rpdD1f%5FE%2Evtt&ytid=mJ7rpdD1f%5FE",
    ),
    { kind: "shared", value: "b69fe3a6/mJ7rpdD1f_E.vtt" },
  );
});

test("stripSubtitleUrlParams removes import and legacy params only", () => {
  const url = stripSubtitleUrlParams(
    new URL(
      "https://example.test/pl?import=a.vtt&caption=b.vtt&ytid=x&lang=pl&vimeo_id=1&vimeo_id_url=y&keep=1",
    ),
  );
  assert.equal(url.pathname, "/pl");
  assert.equal(url.searchParams.get("import"), null);
  assert.equal(url.searchParams.get("caption"), null);
  assert.equal(url.searchParams.get("vimeo_id"), null);
  assert.equal(url.searchParams.get("vimeo_id_url"), null);
  assert.equal(url.searchParams.get("ytid"), "x");
  assert.equal(url.searchParams.get("lang"), "pl");
  assert.equal(url.searchParams.get("keep"), "1");
});

test("stripLegacySubtitleUrlParams only removes legacy params", () => {
  const url = stripLegacySubtitleUrlParams(
    new URL("https://example.test/?vimeo_id=1&vimeo_id_url=x&import=a.vtt"),
  );
  assert.equal(url.searchParams.get("vimeo_id"), null);
  assert.equal(url.searchParams.get("vimeo_id_url"), null);
  assert.equal(url.searchParams.get("import"), "a.vtt");
});
