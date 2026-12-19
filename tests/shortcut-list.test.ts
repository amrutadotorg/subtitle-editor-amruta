import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { cleanup, renderWithIntl } from "./helpers/render";
import ShortcutList from "../components/shortcut-list";
import { SHORTCUT_KEYS } from "../lib/shortcuts";
import { TRACK_LIMIT } from "../lib/subtitle-defaults";

test.afterEach(() => cleanup());

test("ShortcutList renders every canonical editing/playback key", () => {
  const view = renderWithIntl(createElement(ShortcutList));
  const keys = [...view.container.querySelectorAll("kbd")].map(
    (element) => element.textContent,
  );

  for (const expected of [
    "ctrl",
    "alt",
    "space",
    "shift",
    SHORTCUT_KEYS.jumpBack,
    SHORTCUT_KEYS.jumpForward,
    SHORTCUT_KEYS.setStart,
    SHORTCUT_KEYS.trimEnd,
    SHORTCUT_KEYS.cancel,
    SHORTCUT_KEYS.undo,
    "↑",
    "↓",
    "1",
    String(TRACK_LIMIT),
  ]) {
    assert.ok(keys.includes(expected), `expected kbd ${expected}`);
  }
});
