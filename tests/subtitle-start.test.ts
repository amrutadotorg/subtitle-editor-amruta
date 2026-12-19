import test from "node:test";
import assert from "node:assert/strict";
import { setCueStartAtPlayhead } from "../lib/subtitle-start";
import { MIN_TRIMMED_CUE_DURATION_SECONDS } from "../lib/subtitle-trim";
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

test("trims the start of the cue under the playhead", () => {
  const cues = buildCues();
  const result = setCueStartAtPlayhead(cues, 2.25);

  assert.ok(result);
  assert.equal(result[0].startTime, "00:00:02,250");
  assert.equal(result[0].endTime, "00:00:04,000");
  // The untouched cue keeps the same object, and the input is not mutated.
  assert.equal(result[1], cues[1]);
  assert.equal(cues[0].startTime, "00:00:00,000");
});

test("targets the cue containing the playhead, not the first one", () => {
  const result = setCueStartAtPlayhead(buildCues(), 8.5);

  assert.ok(result);
  assert.equal(result[0].startTime, "00:00:00,000");
  assert.equal(result[1].startTime, "00:00:08,500");
});

test("rounds the playhead to milliseconds", () => {
  const result = setCueStartAtPlayhead(buildCues(), 1.2346);

  assert.ok(result);
  assert.equal(result[0].startTime, "00:00:01,235");
});

test("extends the next cue when the playhead sits in a gap", () => {
  const cues = buildCues();
  const result = setCueStartAtPlayhead(cues, 4.5);

  assert.ok(result);
  assert.equal(result[0], cues[0]);
  assert.equal(result[1].startTime, "00:00:04,500");
  assert.equal(result[1].endTime, "00:00:09,000");
});

test("allows extending the next cue exactly to the previous cue's end", () => {
  const result = setCueStartAtPlayhead(buildCues(), 4);

  assert.ok(result);
  assert.equal(result[0].endTime, "00:00:04,000");
  assert.equal(result[1].startTime, "00:00:04,000");
});

test("extends the first cue when the playhead is before it", () => {
  const cues = buildCues();
  cues[0] = {
    ...cues[0],
    startTime: "00:00:01,000",
  };
  const result = setCueStartAtPlayhead(cues, 0.5);

  assert.ok(result);
  assert.equal(result[0].startTime, "00:00:00,500");
  assert.equal(result[1], cues[1]);
});

test("does nothing when the playhead is after the last cue", () => {
  assert.equal(setCueStartAtPlayhead(buildCues(), 9), null);
  assert.equal(setCueStartAtPlayhead(buildCues(), 20), null);
});

test("does nothing when the trim would leave less than the minimum duration", () => {
  assert.equal(
    setCueStartAtPlayhead(
      buildCues(),
      4 - MIN_TRIMMED_CUE_DURATION_SECONDS / 2,
    ),
    null,
  );
});

test("allows a trim that lands exactly on the minimum duration", () => {
  const result = setCueStartAtPlayhead(
    buildCues(),
    4 - MIN_TRIMMED_CUE_DURATION_SECONDS,
  );

  assert.ok(result);
  assert.equal(result[0].startTime, "00:00:03,900");
});

test("does nothing when rounding would not move the start", () => {
  assert.equal(setCueStartAtPlayhead(buildCues(), 0.0004), null);
  assert.equal(setCueStartAtPlayhead(buildCues(), 4.9996), null);
});

test("does nothing when the playhead is on a cue start", () => {
  assert.equal(setCueStartAtPlayhead(buildCues(), 0), null);
  assert.equal(setCueStartAtPlayhead(buildCues(), 5), null);
});

test("does nothing when extending would keep an invalid cue", () => {
  const cues = buildCues();
  cues[1] = {
    ...cues[1],
    startTime: "00:00:05,000",
    endTime: "00:00:05,000",
  };

  assert.equal(setCueStartAtPlayhead(cues, 4.5), null);
});

test("does nothing without cues or with an unusable playhead", () => {
  assert.equal(setCueStartAtPlayhead([], 1), null);
  assert.equal(setCueStartAtPlayhead(buildCues(), Number.NaN), null);
  assert.equal(
    setCueStartAtPlayhead(buildCues(), Number.POSITIVE_INFINITY),
    null,
  );
  assert.equal(setCueStartAtPlayhead(buildCues(), -1), null);
});
