/** Maximum number of subtitle tracks allowed in one workspace. */
export const TRACK_LIMIT = 4;

/** Default length of a newly created subtitle cue. */
export const DEFAULT_SUBTITLE_DURATION_SECONDS = 3;

export interface SubtitleRules {
  maxLineLength: number;
  maxCps: number;
  maxWpm: number;
  maxLines: number;
  minDurationMs: number;
  maxDurationMs: number;
}

/**
 * Default validation rules for the editor. Keep `lib/subtitle-metrics.ts`,
 * persisted preferences and the provider derived from this single object.
 */
export const DEFAULT_SUBTITLE_RULES: SubtitleRules = {
  maxLineLength: 42,
  maxCps: 25,
  maxWpm: 180,
  maxLines: 2,
  minDurationMs: 1000,
  maxDurationMs: 8000,
};
