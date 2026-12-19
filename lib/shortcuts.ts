import { TRACK_LIMIT } from "@/lib/subtitle-defaults";

/** Canonical key names shared by the shortcut help and keyboard handlers. */
export const SHORTCUT_KEYS = {
  space: " ",
  jumpBack: "j",
  jumpForward: "l",
  setStart: "[",
  trimEnd: "]",
  undo: "z",
  edit: "Enter",
  tab: "Tab",
  newline: "Enter",
  split: "Enter",
  add: "Enter",
  trackSwitchModifier: "alt",
  mergePrevious: "Backspace",
  deleteSubtitle: "Delete",
  previousSubtitle: "ArrowUp",
  nextSubtitle: "ArrowDown",
  cancel: "Escape",
  moveSubtitleModifier: "mod",
} as const;

const TRACK_SWITCH_FIRST = 1;
const TRACK_SWITCH_LAST = TRACK_LIMIT;

/**
 * Translate an Alt+digit event into a zero-based track index, or `null` when
 * it is not a digit within the configured track limit.
 */
export function parseTrackSwitchDigit(event: {
  key: string;
  code: string;
}): number | null {
  let digit: number | null = null;
  if (event.code.startsWith("Digit")) {
    digit = Number.parseInt(event.code.slice("Digit".length), 10);
  } else if (/^[0-9]$/.test(event.key)) {
    digit = Number.parseInt(event.key, 10);
  }
  if (
    digit === null ||
    !Number.isInteger(digit) ||
    digit < TRACK_SWITCH_FIRST ||
    digit > TRACK_SWITCH_LAST
  ) {
    return null;
  }
  return digit - 1;
}
