import { isApplePlatformUserAgent } from "@/lib/platform";
import { SHORTCUT_KEYS } from "@/lib/shortcuts";
import { getCuePreviewSeekTime } from "@/lib/subtitle-playback";
import { timeToSeconds } from "@/lib/utils";
import type { Subtitle } from "@/types/subtitle";
import { useEffect } from "react";
import type { SubtitleTiming } from "@/lib/subtitle-lookup";

interface SubtitleListShortcutsOptions {
  subtitles: Subtitle[];
  subtitleTimings: SubtitleTiming[];
  currentTime: number;
  jumpDuration: number;
  onTimeJump: (seconds: number) => void;
  setPlaybackTime: (time: number) => void;
  mergeSubtitlesAction: (previousId: number, currentId: number) => void;
  deleteSubtitleAction: (id: number) => void;
  manualScrollRequestUuidRef: React.MutableRefObject<string | null>;
}

export function useSubtitleListShortcuts({
  subtitles,
  subtitleTimings,
  currentTime,
  jumpDuration,
  onTimeJump,
  setPlaybackTime,
  mergeSubtitlesAction,
  deleteSubtitleAction,
  manualScrollRequestUuidRef,
}: SubtitleListShortcutsOptions) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const activeElement = document.activeElement as HTMLElement | null;
      const isEditing =
        activeElement &&
        (activeElement.tagName === "INPUT" ||
          activeElement.tagName === "TEXTAREA" ||
          activeElement.isContentEditable);

      if (isEditing) {
        return;
      }

      const isApplePlatform =
        typeof navigator !== "undefined" &&
        isApplePlatformUserAgent(navigator.userAgent);
      const jumpModPressed = isApplePlatform ? event.metaKey : event.ctrlKey;

      if (
        jumpModPressed &&
        (event.key === SHORTCUT_KEYS.jumpBack ||
          event.key === SHORTCUT_KEYS.jumpForward)
      ) {
        event.preventDefault();

        if (event.key === SHORTCUT_KEYS.jumpBack) {
          onTimeJump(-jumpDuration);
        } else {
          onTimeJump(jumpDuration);
        }
        return;
      }

      if (event.shiftKey && event.key === SHORTCUT_KEYS.mergePrevious) {
        let currentIndex = subtitleTimings.findIndex(
          (timing) => timing.start <= currentTime && timing.end > currentTime,
        );

        if (currentIndex === -1) {
          currentIndex = subtitleTimings.findLastIndex(
            (timing) => timing.start <= currentTime,
          );
        }

        if (currentIndex !== -1 && currentIndex > 0) {
          event.preventDefault();
          const previousSubtitleId = subtitles[currentIndex - 1].id;
          const currentSubtitleId = subtitles[currentIndex].id;
          mergeSubtitlesAction(previousSubtitleId, currentSubtitleId);
        }
        return;
      }

      if (
        event.key === SHORTCUT_KEYS.previousSubtitle ||
        event.key === SHORTCUT_KEYS.nextSubtitle
      ) {
        event.preventDefault();

        let currentIndex = subtitleTimings.findIndex(
          (timing) => timing.start <= currentTime && timing.end > currentTime,
        );

        if (currentIndex === -1) {
          currentIndex = subtitleTimings.findLastIndex(
            (timing) => timing.start <= currentTime,
          );
          if (currentIndex === -1) {
            currentIndex = 0;
          }
        }

        let targetIndex = currentIndex;
        if (event.key === SHORTCUT_KEYS.previousSubtitle) {
          targetIndex = Math.max(0, currentIndex - 1);
        } else {
          targetIndex = Math.min(subtitles.length - 1, currentIndex + 1);
        }

        if (subtitles[targetIndex]) {
          manualScrollRequestUuidRef.current = subtitles[targetIndex].uuid;
          const targetTiming = subtitleTimings[targetIndex];
          const targetTime = targetTiming
            ? getCuePreviewSeekTime(targetTiming.start, targetTiming.end)
            : 0;
          setPlaybackTime(targetTime);
        }
      }
      if (event.key === SHORTCUT_KEYS.deleteSubtitle) {
        event.preventDefault();

        let currentIndex = subtitleTimings.findIndex(
          (timing) => timing.start <= currentTime && timing.end > currentTime,
        );

        if (currentIndex === -1) {
          currentIndex = subtitleTimings.findLastIndex(
            (timing) => timing.start <= currentTime,
          );
        }

        if (currentIndex !== -1) {
          const subtitleToDelete = subtitles[currentIndex];
          deleteSubtitleAction(subtitleToDelete.id);

          const nextSubtitle = subtitles[currentIndex + 1];
          if (nextSubtitle) {
            const nextSubtitleTiming = subtitleTimings[currentIndex + 1];
            const nextSubtitleTime = nextSubtitleTiming
              ? getCuePreviewSeekTime(
                  nextSubtitleTiming.start,
                  nextSubtitleTiming.end,
                )
              : timeToSeconds(nextSubtitle.startTime);
            setPlaybackTime(nextSubtitleTime);
          } else {
            const previousSubtitle = subtitles[currentIndex - 1];
            if (previousSubtitle) {
              const previousSubtitleTiming = subtitleTimings[currentIndex - 1];
              const previousSubtitleTime = previousSubtitleTiming
                ? getCuePreviewSeekTime(
                    previousSubtitleTiming.start,
                    previousSubtitleTiming.end,
                  )
                : timeToSeconds(previousSubtitle.startTime);
              setPlaybackTime(previousSubtitleTime);
            } else {
              setPlaybackTime(0);
            }
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    subtitles,
    subtitleTimings,
    currentTime,
    setPlaybackTime,
    mergeSubtitlesAction,
    onTimeJump,
    jumpDuration,
    deleteSubtitleAction,
    manualScrollRequestUuidRef,
  ]);
}
