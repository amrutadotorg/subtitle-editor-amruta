import { findActiveSubtitleIndex } from "@/lib/subtitle-lookup";
import { secondsToTime, timeToSeconds } from "@/lib/utils";
import type { Subtitle } from "@/types/subtitle";

/** Shortest cue a trim may leave behind, matching the waveform handle minimum. */
export const MIN_TRIMMED_CUE_DURATION_SECONDS = 0.1;

/**
 * Move the end of the cue preceding the playhead to the playhead position.
 *
 * Inside a cue this shortens its end; in a gap after a cue it lengthens the
 * previous cue's end. Returns `null` when the shortcut must do nothing:
 * - no active cue and no earlier cue (playhead before the track),
 * - non-finite or negative playhead,
 * - a trim would leave less than `minDurationSeconds` of cue,
 * - rounding to milliseconds would not actually move the end,
 * - an extension would leave the cue invalid (`end <= start`) or run into the
 *   next cue.
 *
 * Trimming only moves the end left and extending only targets a playhead in a
 * gap, so the operation never creates an overlap.
 */
export function trimCueEndAtPlayhead(
  subtitles: Subtitle[],
  playheadSeconds: number,
  minDurationSeconds: number = MIN_TRIMMED_CUE_DURATION_SECONDS,
): Subtitle[] | null {
  if (
    !Number.isFinite(playheadSeconds) ||
    playheadSeconds < 0 ||
    subtitles.length === 0
  ) {
    return null;
  }

  const timings = subtitles.map((subtitle) => ({
    start: timeToSeconds(subtitle.startTime),
    end: timeToSeconds(subtitle.endTime),
  }));
  const newEndTime = secondsToTime(playheadSeconds);
  const newEndSeconds = timeToSeconds(newEndTime);

  const activeIndex = findActiveSubtitleIndex(timings, playheadSeconds, -1);
  if (activeIndex !== -1) {
    const timing = timings[activeIndex];
    if (playheadSeconds - timing.start < minDurationSeconds) {
      return null;
    }
    if (newEndSeconds >= timing.end) {
      return null;
    }

    return subtitles.map((subtitle, index) =>
      index === activeIndex ? { ...subtitle, endTime: newEndTime } : subtitle,
    );
  }

  let previousIndex = -1;
  for (let index = 0; index < timings.length; index += 1) {
    if (timings[index].end <= playheadSeconds) {
      previousIndex = index;
    }
  }
  if (previousIndex === -1) {
    return null;
  }

  const timing = timings[previousIndex];
  if (timing.end <= timing.start || newEndSeconds <= timing.end) {
    return null;
  }

  const nextIndex = timings.findIndex(
    (candidate) => candidate.start > playheadSeconds,
  );
  if (nextIndex !== -1 && newEndSeconds > timings[nextIndex].start) {
    return null;
  }

  return subtitles.map((subtitle, index) =>
    index === previousIndex ? { ...subtitle, endTime: newEndTime } : subtitle,
  );
}
