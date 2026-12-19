import test from "node:test";
import assert from "node:assert/strict";
import { isApplePlatformUserAgent } from "../lib/platform";

test("Apple platform detection covers Mac and iOS user agents", () => {
  for (const userAgent of [
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
    "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)",
    "Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X)",
  ]) {
    assert.equal(isApplePlatformUserAgent(userAgent), true, userAgent);
  }
});

test("Apple platform detection rejects Windows, Linux, Android and empty agents", () => {
  for (const userAgent of [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    "Mozilla/5.0 (X11; Linux x86_64)",
    "Mozilla/5.0 (Linux; Android 15)",
    null,
    undefined,
    "",
  ]) {
    assert.equal(isApplePlatformUserAgent(userAgent), false, String(userAgent));
  }
});
