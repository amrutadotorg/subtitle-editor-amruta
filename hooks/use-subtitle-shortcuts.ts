"use client";

import { useEffect } from "react";
import type { Dispatch, SetStateAction } from "react";
import { isApplePlatformUserAgent } from "@/lib/platform";
import { SHORTCUT_KEYS, parseTrackSwitchDigit } from "@/lib/shortcuts";
import type { Subtitle, SubtitleTrack } from "@/types/subtitle";
import { timeToSeconds } from "@/lib/utils";

interface SubtitleShortcutsOptions {
  subtitles: Subtitle[];
  playbackTime: number;
  setIsPlaying: Dispatch<SetStateAction<boolean>>;
  setEditingSubtitleUuid: Dispatch<SetStateAction<string | null>>;
  tracks: SubtitleTrack[];
  activeTrackId: string | null;
  setActiveTrackId: (trackId: string) => void;
  canUndoSubtitles: boolean;
  canRedoSubtitles: boolean;
  undoSubtitles: () => void;
  redoSubtitles: () => void;
  addSubtitleAction?: (
    beforeId: number,
    afterId: number | null,
    text?: string,
    durationHint?: number,
  ) => string | undefined;
  trimSubtitleEndAtPlayheadAction?: (playheadSeconds: number) => void;
  setSubtitleStartAtPlayheadAction?: (playheadSeconds: number) => void;
}

export function useSubtitleShortcuts({
  subtitles,
  playbackTime,
  setIsPlaying,
  setEditingSubtitleUuid,
  tracks,
  activeTrackId,
  setActiveTrackId,
  canUndoSubtitles,
  canRedoSubtitles,
  undoSubtitles,
  redoSubtitles,
  addSubtitleAction,
  trimSubtitleEndAtPlayheadAction,
  setSubtitleStartAtPlayheadAction,
}: SubtitleShortcutsOptions) {
  useEffect(() => {
    const handlePlaybackKeys = (event: KeyboardEvent) => {
      const activeElement = document.activeElement;
      if (
        activeElement?.tagName === "INPUT" ||
        activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        setIsPlaying((previous) => !previous);
        return;
      }

      if (event.defaultPrevented) {
        return;
      }

      // Trim end / set start at the playhead. Matching the produced
      // characters keeps the shortcuts reachable through AltGr on layouts
      // that need them for "[" and "]", and excludes "{" / "}" which Shift
      // produces on US layouts.
      if (
        event.key === SHORTCUT_KEYS.setStart ||
        event.key === SHORTCUT_KEYS.trimEnd
      ) {
        const activeElement = document.activeElement as HTMLElement | null;
        if (
          activeElement?.isContentEditable ||
          activeElement?.closest('[role="dialog"], [role="alertdialog"]')
        ) {
          return;
        }

        if (event.key === SHORTCUT_KEYS.trimEnd) {
          if (!trimSubtitleEndAtPlayheadAction) {
            return;
          }
          event.preventDefault();
          trimSubtitleEndAtPlayheadAction(playbackTime);
          return;
        }

        if (!setSubtitleStartAtPlayheadAction) {
          return;
        }
        event.preventDefault();
        setSubtitleStartAtPlayheadAction(playbackTime);
        return;
      }

      if (event.key === SHORTCUT_KEYS.tab || event.key === SHORTCUT_KEYS.edit) {
        event.preventDefault();
        const currentSubtitleIndex = subtitles.findIndex((sub) => {
          const startTimeSeconds = timeToSeconds(sub.startTime);
          const endTimeSeconds = timeToSeconds(sub.endTime);
          return (
            playbackTime >= startTimeSeconds && playbackTime < endTimeSeconds
          );
        });

        if (currentSubtitleIndex !== -1) {
          const currentSubtitle = subtitles[currentSubtitleIndex];
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            if (addSubtitleAction) {
              const nextSubtitle = subtitles[currentSubtitleIndex + 1];
              const newUuid = addSubtitleAction(
                currentSubtitle.id,
                nextSubtitle ? nextSubtitle.id : null,
                "",
              );
              if (newUuid) {
                setEditingSubtitleUuid(newUuid);
              }
            }
          } else if (
            event.key === "Tab" ||
            (event.key === "Enter" && !event.ctrlKey && !event.metaKey)
          ) {
            setEditingSubtitleUuid(currentSubtitle.uuid);
          }
        } else {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            if (addSubtitleAction) {
              const lastSubtitle =
                subtitles.length > 0 ? subtitles[subtitles.length - 1] : null;
              const newUuid = addSubtitleAction(
                lastSubtitle ? lastSubtitle.id : 0,
                null,
                "",
              );
              if (newUuid) {
                setEditingSubtitleUuid(newUuid);
              }
            }
          }
        }
      }
    };

    window.addEventListener("keydown", handlePlaybackKeys);
    return () => window.removeEventListener("keydown", handlePlaybackKeys);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- addSubtitleAction is stable; re-running on every change is unnecessary
  }, [
    playbackTime,
    setEditingSubtitleUuid,
    setIsPlaying,
    subtitles,
    trimSubtitleEndAtPlayheadAction,
    setSubtitleStartAtPlayheadAction,
  ]);

  useEffect(() => {
    const handleTrackSwitch = (event: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          activeEl.isContentEditable)
      ) {
        return;
      }

      if (!event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) {
        return;
      }

      const index = parseTrackSwitchDigit(event);

      if (index !== null && index < tracks.length) {
        event.preventDefault();
        const targetTrack = tracks[index];
        if (targetTrack && targetTrack.id !== activeTrackId) {
          setActiveTrackId(targetTrack.id);
        }
      }
    };

    window.addEventListener("keydown", handleTrackSwitch);
    return () => window.removeEventListener("keydown", handleTrackSwitch);
  }, [activeTrackId, setActiveTrackId, tracks]);

  useEffect(() => {
    const handleUndoRedo = (event: KeyboardEvent) => {
      const activeElement = document.activeElement as HTMLElement | null;
      if (
        activeElement?.tagName === "INPUT" ||
        activeElement?.tagName === "TEXTAREA" ||
        activeElement?.isContentEditable
      ) {
        return;
      }

      const isApple =
        typeof navigator !== "undefined" &&
        isApplePlatformUserAgent(navigator.userAgent);
      const modKey = isApple ? event.metaKey : event.ctrlKey;
      const key = event.key.toLowerCase();

      if (modKey && !event.shiftKey && key === SHORTCUT_KEYS.undo) {
        if (canUndoSubtitles) {
          event.preventDefault();
          undoSubtitles();
        }
        return;
      }

      if (modKey && event.shiftKey && key === SHORTCUT_KEYS.undo) {
        if (canRedoSubtitles) {
          event.preventDefault();
          redoSubtitles();
        }
      }
    };

    window.addEventListener("keydown", handleUndoRedo);
    return () => window.removeEventListener("keydown", handleUndoRedo);
  }, [canRedoSubtitles, canUndoSubtitles, redoSubtitles, undoSubtitles]);
}
