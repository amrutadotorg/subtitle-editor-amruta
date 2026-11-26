import { useEffect } from "react";
import { timeToSeconds } from "@/lib/utils";
import type { Subtitle } from "@/types/subtitle";

export function useAutoJumpToFirstSubtitle({
  subtitles,
  shouldJumpToFirstRef,
  setPlaybackTime,
  requestScroll,
}: {
  subtitles: Subtitle[];
  shouldJumpToFirstRef: React.MutableRefObject<boolean>;
  setPlaybackTime: (time: number) => void;
  requestScroll: (uuid: string, options?: { instant?: boolean }) => void;
}) {
  useEffect(() => {
    if (!shouldJumpToFirstRef.current || subtitles.length === 0) return;
    shouldJumpToFirstRef.current = false;
    const first = subtitles[0];
    // Move the playhead, not just the list. A media file loaded later then
    // mounts with `seekTime > 0` and VideoPlayer's initial-seek guard keeps
    // the first frame (time 0) from overwriting the target. A pending seek
    // applied only from `onDuration` loses that guard.
    setPlaybackTime(timeToSeconds(first.startTime));
    requestScroll(first.uuid, { instant: true });
  }, [subtitles, requestScroll, shouldJumpToFirstRef, setPlaybackTime]);
}
