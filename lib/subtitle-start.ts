import { findActiveSubtitleIndex } from "@/lib/subtitle-lookup";
import { MIN_TRIMMED_CUE_DURATION_SECONDS } from "@/lib/subtitle-trim";
import { secondsToTime, timeToSeconds } from "@/lib/utils";
import type { Subtitle } from "@/types/subtitle";

/**
 * Set the start of the cue at the playhead to the playhead position.
 *
 * Inside a cue this shortens its start; in a gap before a cue it lengthens the
 * next cue's start back to the playhead. Returns `null` when the shortcut must
 * do nothing:
 * - no active cue and no later cue (playhead after the track),
 * - non-finite or negative playhead,
 * - a trim would leave less than `minDurationSeconds` of cue,
 * - rounding to milliseconds would not actually move the start,
 * - an extension would leave the cue invalid (`end <= start` or
 *   `start >= end`).
 *
 * Trimming only moves the start right and extending only targets a playhead in
 * a gap, so the operation never creates an overlap.
 */
export function setCueStartAtPlayhead(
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
  const newStartTime = secondsToTime(playheadSeconds);
  const newStartSeconds = timeToSeconds(newStartTime);

  const activeIndex = findActiveSubtitleIndex(timings, playheadSeconds, -1);
  if (activeIndex !== -1) {
    const timing = timings[activeIndex];
    if (timing.end - playheadSeconds < minDurationSeconds) {
      return null;
    }
    if (newStartSeconds <= timing.start || newStartSeconds >= timing.end) {
      return null;
    }

    return subtitles.map((subtitle, index) =>
      index === activeIndex
        ? { ...subtitle, startTime: newStartTime }
        : subtitle,
    );
  }

  const nextIndex = timings.findIndex(
    (timing) => timing.start > playheadSeconds,
  );
  if (nextIndex === -1) {
    return null;
  }

  const timing = timings[nextIndex];
  if (
    timing.end <= timing.start ||
    newStartSeconds >= timing.start ||
    newStartSeconds >= timing.end
  ) {
    return null;
  }

  return subtitles.map((subtitle, index) =>
    index === nextIndex ? { ...subtitle, startTime: newStartTime } : subtitle,
  );
}
