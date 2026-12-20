import test from "node:test";
import assert from "node:assert/strict";
import {
  MIN_TRIMMED_CUE_DURATION_SECONDS,
  trimCueEndAtPlayhead,
} from "../lib/subtitle-trim";
import type { Subtitle } from "../types/subtitle";

const buildCues = (): Subtitle[] => [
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
    startTime: "00:00:05,000",
    endTime: "00:00:09,000",
    text: "Second",
  },
];

test("trims the end of the cue under the playhead", () => {
  const cues = buildCues();
  const result = trimCueEndAtPlayhead(cues, 3.25);

  assert.ok(result);
  assert.equal(result[0].endTime, "00:00:03,250");
  assert.equal(result[0].startTime, "00:00:00,000");
  // The untouched cue keeps the same object, and the input is not mutated.
  assert.equal(result[1], cues[1]);
  assert.equal(cues[0].endTime, "00:00:04,000");
});

test("targets the cue containing the playhead, not the first one", () => {
  const result = trimCueEndAtPlayhead(buildCues(), 8.5);

  assert.ok(result);
  assert.equal(result[0].endTime, "00:00:04,000");
  assert.equal(result[1].endTime, "00:00:08,500");
});

test("rounds the playhead to milliseconds", () => {
  const result = trimCueEndAtPlayhead(buildCues(), 1.2346);

  assert.ok(result);
  assert.equal(result[0].endTime, "00:00:01,235");
});

test("extends the previous cue when the playhead sits in a gap", () => {
  const cues = buildCues();
  const result = trimCueEndAtPlayhead(cues, 4.5);

  assert.ok(result);
  assert.equal(result[0].endTime, "00:00:04,500");
  assert.equal(result[0].startTime, "00:00:00,000");
  assert.equal(result[1], cues[1]);
  assert.equal(cues[0].endTime, "00:00:04,000");
});

test("extends the last cue when the playhead is after it", () => {
  const cues = buildCues();
  const result = trimCueEndAtPlayhead(cues, 20);

  assert.ok(result);
  assert.equal(result[0], cues[0]);
  assert.equal(result[1].endTime, "00:00:20,000");
  assert.equal(cues[1].endTime, "00:00:09,000");
});

test("allows extending the previous cue exactly to the next cue's start", () => {
  const result = trimCueEndAtPlayhead(buildCues(), 4.9996);

  assert.ok(result);
  assert.equal(result[0].endTime, "00:00:05,000");
  assert.equal(result[1].startTime, "00:00:05,000");
});

test("does nothing when the playhead is exactly on the cue end", () => {
  assert.equal(trimCueEndAtPlayhead(buildCues(), 4), null);
  assert.equal(trimCueEndAtPlayhead(buildCues(), 9), null);
});

test("does nothing when the playhead sits on the cue start", () => {
  assert.equal(trimCueEndAtPlayhead(buildCues(), 5), null);
});

test("does nothing when the playhead is before the first cue", () => {
  const cues = buildCues();
  cues[0] = {
    ...cues[0],
    startTime: "00:00:01,000",
  };

  assert.equal(trimCueEndAtPlayhead(cues, 0.5), null);
});

test("does nothing when the trim would leave less than the minimum duration", () => {
  assert.equal(
    trimCueEndAtPlayhead(buildCues(), MIN_TRIMMED_CUE_DURATION_SECONDS / 2),
    null,
  );
});

test("allows a trim that lands exactly on the minimum duration", () => {
  const result = trimCueEndAtPlayhead(
    buildCues(),
    MIN_TRIMMED_CUE_DURATION_SECONDS,
  );

  assert.ok(result);
  assert.equal(result[0].endTime, "00:00:00,100");
});

test("does nothing when rounding would not move the end", () => {
  assert.equal(trimCueEndAtPlayhead(buildCues(), 3.9997), null);
  assert.equal(trimCueEndAtPlayhead(buildCues(), 4.0004), null);
});

test("does nothing when extending would keep an invalid cue", () => {
  const cues = buildCues();
  cues[0] = {
    ...cues[0],
    startTime: "00:00:04,000",
    endTime: "00:00:04,000",
  };

  assert.equal(trimCueEndAtPlayhead(cues, 4.5), null);
});

test("does nothing without cues or with an unusable playhead", () => {
  assert.equal(trimCueEndAtPlayhead([], 1), null);
  assert.equal(trimCueEndAtPlayhead(buildCues(), Number.NaN), null);
  assert.equal(
    trimCueEndAtPlayhead(buildCues(), Number.POSITIVE_INFINITY),
    null,
  );
  assert.equal(trimCueEndAtPlayhead(buildCues(), -1), null);
});
