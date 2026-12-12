import { findActiveSubtitleIndex } from "@/lib/subtitle-lookup";
import { secondsToTime, timeToSeconds } from "@/lib/utils";
import type { Subtitle } from "@/types/subtitle";

/** Shortest cue a trim may leave behind, matching the waveform handle minimum. */
export const MIN_TRIMMED_CUE_DURATION_SECONDS = 0.1;

/**
 * Shorten the end of the cue under the playhead to the playhead position.
 *
 * Returns the updated list, or `null` when the shortcut must do nothing:
 * - no cue contains the playhead (the cue end is exclusive, so a playhead
 *   sitting in a gap or exactly on a cue boundary has no target),
 * - the trim would leave less than `minDurationSeconds` of cue,
 * - rounding to milliseconds would not actually shorten the cue.
 *
 * Only the end time changes, so a trim can never create an overlap and never
 * needs to clamp against the neighbouring cues.
 */
export function trimCueEndAtPlayhead(
  subtitles: Subtitle[],
  playheadSeconds: number,
  minDurationSeconds: number = MIN_TRIMMED_CUE_DURATION_SECONDS,
): Subtitle[] | null {
  if (!Number.isFinite(playheadSeconds) || subtitles.length === 0) {
    return null;
  }

  const timings = subtitles.map((subtitle) => ({
    start: timeToSeconds(subtitle.startTime),
    end: timeToSeconds(subtitle.endTime),
  }));

  const cueIndex = findActiveSubtitleIndex(timings, playheadSeconds, -1);
  if (cueIndex === -1) {
    return null;
  }

  const timing = timings[cueIndex];
  if (playheadSeconds - timing.start < minDurationSeconds) {
    return null;
  }

  const newEndTime = secondsToTime(playheadSeconds);
  if (timeToSeconds(newEndTime) >= timing.end) {
    return null;
  }

  return subtitles.map((subtitle, index) =>
    index === cueIndex ? { ...subtitle, endTime: newEndTime } : subtitle,
  );
}
