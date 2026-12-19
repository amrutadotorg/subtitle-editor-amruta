import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useSubtitleShortcuts } from "../hooks/use-subtitle-shortcuts";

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

const renderShortcuts = (actions: {
  onSetStart?: (playheadSeconds: number) => void;
  onTrimEnd?: (playheadSeconds: number) => void;
}) =>
  renderHook(() =>
    useSubtitleShortcuts({
      subtitles: [],
      playbackTime: 2.5,
      setIsPlaying: () => {},
      setEditingSubtitleUuid: () => {},
      tracks: [],
      activeTrackId: null,
      setActiveTrackId: () => {},
      canUndoSubtitles: false,
      canRedoSubtitles: false,
      undoSubtitles: () => {},
      redoSubtitles: () => {},
      trimSubtitleEndAtPlayheadAction: actions.onTrimEnd,
      setSubtitleStartAtPlayheadAction: actions.onSetStart,
    }),
  );

const pressKey = (key: string) => {
  act(() => {
    window.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
};

test.afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

test("pressing [ sets the start at the playhead", () => {
  const calls: number[] = [];
  renderShortcuts({ onSetStart: (time) => calls.push(time) });

  pressKey("[");

  assert.deepEqual(calls, [2.5]);
});

test("pressing ] still trims the end at the playhead", () => {
  const calls: number[] = [];
  renderShortcuts({ onTrimEnd: (time) => calls.push(time) });

  pressKey("]");

  assert.deepEqual(calls, [2.5]);
});

test("Shift-produced brackets and focused inputs are ignored", () => {
  const calls: number[] = [];
  renderShortcuts({ onSetStart: (time) => calls.push(time) });

  pressKey("{");
  pressKey("}");

  const input = document.createElement("input");
  document.body.appendChild(input);
  input.focus();
  pressKey("[");

  assert.deepEqual(calls, []);
});
