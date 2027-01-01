import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
// Must precede component imports so jsdom globals exist when Radix loads.
import { cleanup, fireEvent, renderWithIntl } from "./helpers/render";
import SubtitleItem from "../components/subtitle/subtitle-item";
import { SubtitleProvider } from "../context/subtitle";
import type { Subtitle } from "../types/subtitle";

const subtitle: Subtitle = {
  uuid: "test-sub-630",
  id: 630,
  startTime: "00:05:00,000",
  endTime: "00:05:04,000",
  text: "Subtitle 630",
};

test.afterEach(() => cleanup());

test("SubtitleItem row is programmatically focusable and does not seek on focus", () => {
  const seeks: number[] = [];
  let scrolledToRegion: string | null = null;

  const view = renderWithIntl(
    createElement(
      SubtitleProvider,
      null,
      createElement(SubtitleItem, {
        subtitle,
        nextSubtitle: null,
        previousSubtitle: null,
        isLastItem: false,
        currentTime: 310, // Currently at 05:10 (ahead of subtitle 630)
        editingSubtitleUuid: null,
        onScrollToRegion: (uuid: string) => {
          scrolledToRegion = uuid;
        },
        isPlaying: false,
        resumePlayback: () => {},
        setIsPlaying: () => {},
        setPlaybackTime: (time: number) => {
          seeks.push(time);
        },
        setEditingSubtitleUuid: () => {},
        onPrepareSubtitleInteraction: () => {},
      }),
    ),
  );

  const row = view.container.querySelector("#subtitle-test-sub-630");
  assert.ok(row, "Subtitle row element must exist");

  // tabIndex=-1 means programmatic focus only: the row never enters the Tab
  // order, but the playhead jump can move real DOM focus onto it.
  assert.equal(row.getAttribute("tabIndex"), "-1");

  (row as HTMLElement).focus();
  assert.equal(
    document.activeElement,
    row,
    "Row must accept programmatic focus",
  );
  assert.equal(seeks.length, 0, "Focusing the row must not seek");

  // Focus event (such as window focus restore) must NOT trigger a seek
  fireEvent.focus(row);
  assert.equal(seeks.length, 0, "Focusing the row must not seek");

  // User click on the row MUST seek and scroll to region
  fireEvent.click(row);
  assert.equal(seeks.length, 1, "Clicking the row must seek");
  assert.equal(seeks[0], 300.000001); // 05:00.000001 cue preview seek time
  assert.equal(scrolledToRegion, "test-sub-630");
});
