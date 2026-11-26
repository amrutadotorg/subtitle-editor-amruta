import test from "node:test";
import assert from "node:assert/strict";
import { act } from "@testing-library/react";
// Must precede component imports so jsdom globals exist when they load.
import { cleanup, fireEvent, renderWithIntl } from "./helpers/render";
import { useAutoJumpToFirstSubtitle } from "../hooks/use-auto-jump-to-first-subtitle";
import { useSubtitleFileLoader } from "../hooks/use-subtitle-file-loader";
import type { Subtitle } from "../types/subtitle";
import { createElement, useEffect, useRef, useState } from "react";

const cue = (uuid: string, startTime: string): Subtitle => ({
  uuid,
  id: 1,
  startTime,
  endTime: "00:00:59,000",
  text: uuid,
});

const firstCue = cue("first", "00:00:12,500");
const laterCue = cue("later", "00:00:30,000");

interface JumpProbe {
  seeks: number[];
  scrolls: string[];
}

function JumpHarness({
  armed,
  initial,
  next,
  probe,
}: {
  armed: boolean;
  initial: Subtitle[];
  next: Subtitle[];
  probe: JumpProbe;
}) {
  const shouldJumpToFirstRef = useRef(armed);
  const [subtitles, setSubtitles] = useState(initial);

  useAutoJumpToFirstSubtitle({
    subtitles,
    shouldJumpToFirstRef,
    setPlaybackTime: (time) => probe.seeks.push(time),
    requestScroll: (uuid) => probe.scrolls.push(uuid),
  });

  return createElement(
    "button",
    {
      type: "button",
      "data-testid": "replace",
      onClick: () => setSubtitles(next),
    },
    "replace",
  );
}

const newProbe = (): JumpProbe => ({ seeks: [], scrolls: [] });

test.afterEach(() => cleanup());

test("a fresh import moves the playhead to the first cue and scrolls to it", () => {
  const probe = newProbe();
  renderWithIntl(
    createElement(JumpHarness, {
      armed: true,
      initial: [firstCue, laterCue],
      next: [laterCue],
      probe,
    }),
  );

  assert.deepEqual(probe.seeks, [12.5]);
  assert.deepEqual(probe.scrolls, ["first"]);
});

test("the jump is one-shot: a later subtitle change does not re-seek", () => {
  const probe = newProbe();
  const view = renderWithIntl(
    createElement(JumpHarness, {
      armed: true,
      initial: [firstCue],
      next: [laterCue],
      probe,
    }),
  );

  fireEvent.click(view.getByTestId("replace"));

  assert.deepEqual(probe.seeks, [12.5]);
  assert.deepEqual(probe.scrolls, ["first"]);
});

test("nothing moves while the flag is not armed", () => {
  const probe = newProbe();
  renderWithIntl(
    createElement(JumpHarness, {
      armed: false,
      initial: [firstCue],
      next: [laterCue],
      probe,
    }),
  );

  assert.deepEqual(probe.seeks, []);
  assert.deepEqual(probe.scrolls, []);
});

test("an empty import followed by cues still jumps when they arrive", () => {
  const probe = newProbe();
  const view = renderWithIntl(
    createElement(JumpHarness, {
      armed: true,
      initial: [],
      next: [laterCue],
      probe,
    }),
  );

  assert.deepEqual(probe.seeks, [], "empty subtitles must not jump");

  fireEvent.click(view.getByTestId("replace"));

  assert.deepEqual(probe.seeks, [30]);
  assert.deepEqual(probe.scrolls, ["later"]);
});

const srtFile = new File(
  ["1\n00:00:12,500 --> 00:00:15,000\nHello\n"],
  "loaded.srt",
  { type: "application/x-subrip" },
);
const emptySrtFile = new File(["no cues here"], "empty.srt", {
  type: "application/x-subrip",
});

interface LoaderProbe {
  armed: boolean | null;
}

function LoaderHarness({ file, probe }: { file: File; probe: LoaderProbe }) {
  const shouldJumpToFirstRef = useRef(false);
  const { loadSubtitleFile } = useSubtitleFileLoader({
    activeTrackId: null,
    activeTrackIsEmpty: true,
    tracks: [],
    newSubtitleText: "new",
    newTrackName: "Track 1",
    loadSubtitlesIntoTrack: () => {},
    renameTrack: () => {},
    setInitialSubtitles: () => "track-1",
    shouldJumpToFirstRef,
  });

  useEffect(() => {
    void loadSubtitleFile(file).then(() => {
      probe.armed = shouldJumpToFirstRef.current;
    });
  }, [file, loadSubtitleFile, probe, shouldJumpToFirstRef]);

  return null;
}

const flush = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

test("the loading seam arms the first-cue jump for a parsed file", async () => {
  const probe: LoaderProbe = { armed: null };
  renderWithIntl(createElement(LoaderHarness, { file: srtFile, probe }));
  await flush();

  assert.equal(probe.armed, true);
});

test("a file with no cues never arms the first-cue jump", async () => {
  const probe: LoaderProbe = { armed: null };
  renderWithIntl(createElement(LoaderHarness, { file: emptySrtFile, probe }));
  await flush();

  assert.equal(probe.armed, false);
});
