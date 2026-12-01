import test from "node:test";
import assert from "node:assert/strict";
import { hasSubtitleUrlImport } from "../lib/subtitle-url-import";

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
});
