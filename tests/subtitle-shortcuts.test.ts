import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useSubtitleShortcuts } from "../hooks/use-subtitle-shortcuts";
import { useSubtitleListShortcuts } from "../components/subtitle/use-subtitle-list-shortcuts";
import { SHORTCUT_KEYS, parseTrackSwitchDigit } from "../lib/shortcuts";
import type { SubtitleTrack } from "../types/subtitle";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost",
});
const { window } = dom;

globalThis.window = window as unknown as typeof globalThis.window;
globalThis.document = window.document;
Object.defineProperty(globalThis, "navigator", {
  value: window.navigator,
  configurable: true,
});
globalThis.HTMLElement = window.HTMLElement;
globalThis.Node = window.Node;
globalThis.MutationObserver =
  window.MutationObserver ??
  class {
    disconnect() {}
    observe() {}
    takeRecords() {
      return [];
    }
  };
globalThis.requestAnimationFrame =
  window.requestAnimationFrame ??
  ((cb: FrameRequestCallback) => setTimeout(cb, 0));
globalThis.cancelAnimationFrame =
  window.cancelAnimationFrame ?? ((id: number) => clearTimeout(id));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

interface ShortcutOptions {
  onSetStart?: (playheadSeconds: number) => void;
  onTrimEnd?: (playheadSeconds: number) => void;
  onTogglePlay?: (isPlaying: boolean) => void;
  onTrackSwitch?: (trackId: string) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onEdit?: (uuid: string) => void;
  onAdd?: (beforeId: number, afterId: number | null, text?: string) => void;
  tracks?: SubtitleTrack[];
  subtitles?: {
    uuid: string;
    id: number;
    startTime: string;
    endTime: string;
    text: string;
  }[];
  canUndo?: boolean;
  canRedo?: boolean;
}

const renderShortcuts = (options: ShortcutOptions = {}) =>
  renderHook(() =>
    useSubtitleShortcuts({
      subtitles: options.subtitles ?? [],
      playbackTime: 2.5,
      setIsPlaying: (next) => {
        const value = typeof next === "function" ? next(false) : next;
        options.onTogglePlay?.(value);
      },
      setEditingSubtitleUuid: (next) => {
        const value = typeof next === "function" ? next(null) : next;
        if (value) options.onEdit?.(value);
      },
      tracks: options.tracks ?? [],
      activeTrackId: null,
      setActiveTrackId: (id) => options.onTrackSwitch?.(id),
      canUndoSubtitles: options.canUndo ?? false,
      canRedoSubtitles: options.canRedo ?? false,
      undoSubtitles: () => options.onUndo?.(),
      redoSubtitles: () => options.onRedo?.(),
      addSubtitleAction: (beforeId, afterId, text) => {
        options.onAdd?.(beforeId, afterId, text);
        return "new-cue";
      },
      trimSubtitleEndAtPlayheadAction: options.onTrimEnd,
      setSubtitleStartAtPlayheadAction: options.onSetStart,
    }),
  );

const pressKey = (key: string, init: KeyboardEventInit = {}) => {
  act(() => {
    window.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
        ...init,
      }),
    );
  });
};

const focusElement = <T extends HTMLElement>(element: T) => {
  document.body.appendChild(element);
  element.focus();
  return element;
};

test.afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

test("pressing [ sets the start at the playhead", () => {
  const calls: number[] = [];
  renderShortcuts({ onSetStart: (time) => calls.push(time) });

  pressKey(SHORTCUT_KEYS.setStart);

  assert.deepEqual(calls, [2.5]);
});

test("pressing ] still trims the end at the playhead", () => {
  const calls: number[] = [];
  renderShortcuts({ onTrimEnd: (time) => calls.push(time) });

  pressKey(SHORTCUT_KEYS.trimEnd);

  assert.deepEqual(calls, [2.5]);
});

test("Shift-produced brackets and focused inputs are ignored", () => {
  const calls: number[] = [];
  renderShortcuts({ onSetStart: (time) => calls.push(time) });

  pressKey("{");
  pressKey("}");

  const input = focusElement(document.createElement("input"));
  pressKey(SHORTCUT_KEYS.setStart);

  assert.deepEqual(calls, []);
});

test("Tab and Enter start editing the cue under the playhead", () => {
  const edited: string[] = [];
  const added: (number | string | null)[] = [];
  const subtitles = [
    {
      uuid: "cue-a",
      id: 1,
      startTime: "00:00:00,000",
      endTime: "00:00:04,000",
      text: "First",
    },
    {
      uuid: "cue-b",
      id: 2,
      startTime: "00:00:04,000",
      endTime: "00:00:08,000",
      text: "Second",
    },
  ];
  renderShortcuts({
    subtitles,
    onEdit: (uuid) => edited.push(uuid),
    onAdd: (beforeId, afterId) => added.push(beforeId, afterId),
  });

  pressKey(SHORTCUT_KEYS.tab);
  pressKey(SHORTCUT_KEYS.edit);
  pressKey(SHORTCUT_KEYS.add, { ctrlKey: true });

  assert.deepEqual(edited, ["cue-a", "cue-a", "new-cue"]);
  assert.deepEqual(added, [1, 2]);
});

test("Space toggles playback through the canonical shortcut key", () => {
  const states: boolean[] = [];
  renderShortcuts({ onTogglePlay: (state) => states.push(state) });

  pressKey(" ", { code: "Space" });
  assert.deepEqual(states, [true]);
});

test("undo/redo ignore focused text inputs and work outside them", () => {
  const calls: string[] = [];
  renderShortcuts({
    canUndo: true,
    canRedo: true,
    onUndo: () => calls.push("undo"),
    onRedo: () => calls.push("redo"),
  });

  const textarea = focusElement(document.createElement("textarea"));
  pressKey(SHORTCUT_KEYS.undo, { ctrlKey: true });
  assert.deepEqual(calls, []);

  textarea.blur();
  pressKey(SHORTCUT_KEYS.undo, { ctrlKey: true });
  pressKey(SHORTCUT_KEYS.undo, { ctrlKey: true, shiftKey: true });
  assert.deepEqual(calls, ["undo", "redo"]);
});

test("Alt+digit switches tracks within the shared track limit", () => {
  const selected: string[] = [];
  const tracks: SubtitleTrack[] = Array.from({ length: 4 }, (_, index) => ({
    id: `track-${index + 1}`,
    name: `Track ${index + 1}`,
    subtitles: [],
  }));
  renderShortcuts({ tracks, onTrackSwitch: (id) => selected.push(id) });

  pressKey("4", { altKey: true, code: "Digit4" });
  pressKey("5", { altKey: true, code: "Digit5" });
  pressKey("1", { altKey: true, code: "Digit1" });

  assert.deepEqual(selected, ["track-4", "track-1"]);
  assert.equal(parseTrackSwitchDigit({ key: "0", code: "Digit0" }), null);
  assert.equal(parseTrackSwitchDigit({ key: "5", code: "Digit5" }), null);
  assert.equal(parseTrackSwitchDigit({ key: "a", code: "KeyA" }), null);
});

test("mod+j/l is ignored while typing but works outside inputs", () => {
  const jumps: number[] = [];
  renderHook(() =>
    useSubtitleListShortcuts({
      subtitles: [],
      subtitleTimings: [],
      currentTime: 0,
      jumpDuration: 5,
      onTimeJump: (seconds) => jumps.push(seconds),
      setPlaybackTime: () => {},
      mergeSubtitlesAction: () => {},
      deleteSubtitleAction: () => {},
      manualScrollRequestUuidRef: { current: null },
    }),
  );

  const input = focusElement(document.createElement("input"));
  pressKey(SHORTCUT_KEYS.jumpForward, { ctrlKey: true });
  assert.deepEqual(jumps, []);

  input.blur();
  pressKey(SHORTCUT_KEYS.jumpForward, { ctrlKey: true });
  pressKey(SHORTCUT_KEYS.jumpBack, { ctrlKey: true });
  assert.deepEqual(jumps, [5, -5]);
});
