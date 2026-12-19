"use client";

import { IconLoader2 } from "@tabler/icons-react";
import { useWavesurfer } from "@wavesurfer/react";
import type { ForwardedRef } from "react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  useMemo,
} from "react";
import Hover from "wavesurfer.js/dist/plugins/hover.esm.js";
import RegionsPlugin from "wavesurfer.js/dist/plugins/regions.esm.js";
import Timeline from "wavesurfer.js/dist/plugins/timeline.esm.js";
import {
  useSubtitleActionsContext,
  useSubtitleState,
} from "@/context/subtitle";
import { warnDev } from "@/lib/log";
import { getCuePreviewSeekTime } from "@/lib/subtitle-playback";
import { getTrackHandleColor } from "@/lib/track-colors";
import { useWaveformRegions } from "./use-waveform-regions";
import { useWaveformPeaks } from "./use-waveform-peaks";
import type { BulkOffsetPreviewState } from "@/components/bulk-offset/drawer";
import { useTheme } from "next-themes";
import { useTranslations } from "next-intl";

interface WaveformVisualizerProps {
  mediaFile: File | null;
  isPlaying: boolean;
  playInBackground: boolean;
  onSeek: (time: number) => void;
  onPlayPause: (playing: boolean) => void;
  onRegionClick?: (uuid: string, opts?: { crossTrack?: boolean }) => void;
  previewOffsets?: Record<string, BulkOffsetPreviewState>;
  /** Stable key used to look up / store peak data in IndexedDB when available */
  peaksCacheKey?: string | null;
}

export default forwardRef(function WaveformVisualizer(
  {
    mediaFile,
    isPlaying,
    playInBackground,
    onSeek,
    onPlayPause,
    onRegionClick,
    previewOffsets = {},
    peaksCacheKey,
  }: WaveformVisualizerProps,
  ref: ForwardedRef<{
    resumePlayback: () => void;
    scrollToRegion: (uuid: string) => void;
    setWaveformTime: (time: number) => void;
  }>,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isLoading, setIsLoading] = useState(false);
  const t = useTranslations("waveform");
  const { resolvedTheme } = useTheme();
  const theme: "light" | "dark" = resolvedTheme === "dark" ? "dark" : "light";
  // Light wave deepened from #34bfe0 (2.1:1 on white) to clear 3:1 (1.4.11)
  const waveColor = theme === "dark" ? "#2ab3d6" : "#1690b5";
  const progressColor = theme === "dark" ? "#d95cb0" : "#cf4fa6";
  const cursorColor = theme === "dark" ? "#ff7a30" : "#e8590c";

  const {
    tracks,
    activeTrackId,
    setActiveTrackId,
    showTrackLabels,
    clampOverlaps,
  } = useSubtitleState();
  const { updateSubtitleTimeByUuidAction } = useSubtitleActionsContext();

  const {
    mediaUrl,
    extractedPeaks,
    extractedDuration,
    extractionProgress,
    isExtracting,
  } = useWaveformPeaks({
    mediaFile,
    peaksCacheKey,
    setIsLoading,
  });

  const regionPlugin = useMemo(() => RegionsPlugin.create(), []);

  const timelinePlugin = useMemo(
    () =>
      Timeline.create({
        timeInterval: 0.1,
        primaryLabelInterval: 1,
        style: { fontSize: "12px" },
      }),
    [],
  );

  const hoverPlugin = useMemo(
    () =>
      Hover.create({
        lineColor: cursorColor,
        lineWidth: 2,
        labelBackground: "#555",
        labelColor: "#fff",
        labelSize: "12px",
        formatTimeCallback: (seconds: number) => {
          const hours = Math.floor(seconds / 3600);
          const minutes = Math.floor((seconds % 3600) / 60);
          const remainingSeconds = seconds % 60;
          const milliseconds = Math.round(
            (remainingSeconds - Math.floor(remainingSeconds)) * 1000,
          );
          const paddedHours = String(hours).padStart(2, "0");
          const paddedMinutes = String(minutes).padStart(2, "0");
          const paddedSeconds = String(Math.floor(remainingSeconds)).padStart(
            2,
            "0",
          );
          const paddedMilliseconds = String(milliseconds).padStart(3, "0");
          return `${paddedHours}:${paddedMinutes}:${paddedSeconds},${paddedMilliseconds}`;
        },
      }),
    [cursorColor],
  );

  const plugins = useMemo(
    () => [timelinePlugin, hoverPlugin, regionPlugin],
    [timelinePlugin, hoverPlugin, regionPlugin],
  );

  /****************************************************************
   *  Initialize the wavesurfer with options and plugins
   * */
  const { wavesurfer } = useWavesurfer({
    container: containerRef,
    height: "auto",
    waveColor,
    progressColor,
    cursorColor,
    url: mediaUrl,
    peaks: extractedPeaks, // Use extracted peaks if generated
    duration: extractedDuration, // Prevent wavesurfer from decoding the file
    minPxPerSec: 100,
    fillParent: true,
    autoCenter: true,
    normalize: true,
    interact: true,
    hideScrollbar: false,
    plugins,
  });

  // Watchdog: fallback to ensure spinner doesn't hang forever
  useEffect(() => {
    if (!isLoading) return;
    const timeout = setTimeout(() => setIsLoading(false), 15000);
    return () => clearTimeout(timeout);
  }, [isLoading, mediaFile]);

  // Notify user if waveform is disabled
  // Removed because waveform is now decoded in chunks

  useEffect(() => {
    if (!wavesurfer) return;
    wavesurfer.setOptions({
      waveColor,
      progressColor,
      cursorColor,
    });
  }, [wavesurfer, waveColor, progressColor, cursorColor]);
  /****************************************************************
   *  Hook the region lifecycle and track overlays into a standalone hook
   * */
  const { subtitleToRegionMap, labelsOffsetTop, labelsAreaHeight } =
    useWaveformRegions({
      wavesurfer: wavesurfer ?? null,
      containerRef,
      tracks,
      activeTrackId,
      setActiveTrackId,
      onRegionClick,
      onPlayPause,
      updateSubtitleTimeByUuidAction,
      previewOffsets,
      setIsLoading,
      showTrackLabels,
      theme,
      clampOverlaps,
      playInBackground,
    });

  const resumePlayback = useCallback(() => {
    if (!wavesurfer) {
      return;
    }

    try {
      void wavesurfer.play().catch((error) => {
        warnDev("Failed to resume waveform playback:", error);
        onPlayPause(false);
      });
    } catch (error) {
      warnDev("Failed to resume waveform playback:", error);
      onPlayPause(false);
    }
  }, [onPlayPause, wavesurfer]);

  /****************************************************************
   * Scrolling and zooming the waveform
   */

  useImperativeHandle(
    ref,
    () => ({
      resumePlayback,
      // Accept uuid instead of id
      // Expose methods via ref
      scrollToRegion: (uuid: string) => {
        if (!wavesurfer) return;
        const regionData = subtitleToRegionMap.current.get(uuid);
        if (regionData) {
          const region = regionData.region;
          const duration = wavesurfer.getDuration();
          const containerWidth = containerRef.current?.clientWidth || 0;
          const pixelsPerSecond = duration
            ? containerWidth / duration
            : containerWidth;
          const scrollPosition =
            region.start * pixelsPerSecond - containerWidth / 2;
          const previewTime = getCuePreviewSeekTime(region.start, region.end);
          wavesurfer.setScroll(Math.max(0, scrollPosition));
          wavesurfer.setTime(previewTime);
          onSeek(previewTime);
        }
      },
      setWaveformTime: (time: number) => {
        if (!wavesurfer || wavesurfer.isSeeking()) return;
        const duration = wavesurfer.getDuration();
        // The throttled time update logic has been removed.
        // The parent component will now call `setWaveformTime` directly.
        if (time >= 0 && time <= duration) {
          const currentWsTime = wavesurfer.getCurrentTime();
          if (Math.abs(currentWsTime - time) > 0.05) {
            try {
              wavesurfer.setTime(time);
            } catch (error) {
              warnDev("wavesurfer.setTime failed:", error);
            }
          }
        }
      },
    }),
    [resumePlayback, wavesurfer, onSeek, subtitleToRegionMap],
  );

  // Handle zoom level based on duration
  useEffect(() => {
    if (!wavesurfer) return;
    const handleReady = () => {
      const duration = wavesurfer.getDuration();
      const containerWidth = containerRef.current?.clientWidth || 0;

      if (duration <= 30) {
        wavesurfer.zoom(containerWidth / duration);
      } else {
        wavesurfer.zoom(100);
        wavesurfer.setOptions({
          fillParent: false,
          autoCenter: false,
        });
      }
    };

    wavesurfer.on("ready", handleReady);
    return () => {
      wavesurfer.un("ready", handleReady);
    };
  }, [wavesurfer]);

  // Handle horizontal scrolling
  useEffect(() => {
    if (!wavesurfer || !containerRef.current) return;
    const container = containerRef.current;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const scrollAmount = event.deltaY * 2;
      const scrollLeft = wavesurfer.getScroll();
      wavesurfer.setScroll(scrollLeft + scrollAmount);
    };

    container.addEventListener("wheel", handleWheel);
    return () => {
      container.removeEventListener("wheel", handleWheel);
    };
  }, [wavesurfer]);

  /****************************************************************
   *  Sync the wavesurfer progress with the right panel media player
   *  */

  // If you click the waveform, seek to that position in the media player
  useEffect(() => {
    if (!wavesurfer) return;

    const handleSeek = (time: number) => {
      onSeek(time);
    };

    wavesurfer.on("interaction", handleSeek);

    return () => {
      wavesurfer.un("interaction", handleSeek);
    };
  }, [wavesurfer, onSeek]);

  // Handle play/pause with debounce
  const lastKeyPress = useRef(0);
  const DEBOUNCE_TIME = 200;

  useEffect(() => {
    const container = containerRef.current;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        event.preventDefault();
        event.stopPropagation();
        const now = Date.now();
        if (now - lastKeyPress.current < DEBOUNCE_TIME) return;
        lastKeyPress.current = now;
        onPlayPause(!isPlaying);
      }
    };

    if (container) {
      container.setAttribute("tabindex", "0");
      container.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      if (container) {
        container.removeEventListener("keydown", handleKeyDown);
        container.removeAttribute("tabindex");
      }
    };
  }, [isPlaying, onPlayPause]);

  useEffect(() => {
    if (!wavesurfer) return;
    try {
      if (isPlaying) {
        void wavesurfer.play().catch((error) => {
          warnDev("Failed to start waveform playback:", error);
          onPlayPause(false);
        });
      } else {
        wavesurfer.pause();
      }
    } catch (error) {
      warnDev("Play/pause operation failed:", error);
      onPlayPause(false);
    }
  }, [isPlaying, onPlayPause, wavesurfer]);

  return (
    <div className="relative w-full h-full border-black">
      <div ref={containerRef} className="w-full h-full" />
      {showTrackLabels && tracks.length > 0 && labelsAreaHeight > 0 && (
        <div
          className="absolute left-0 right-0 pointer-events-none"
          style={{
            top: `${labelsOffsetTop}px`,
            height: `${labelsAreaHeight}px`,
            zIndex: 10,
          }}
        >
          {tracks.map((track, idx) => {
            const trackColor = getTrackHandleColor(idx);
            return (
              <div
                key={track.id}
                className="absolute start-2 px-2 py-0.5 rounded-xs border-2 text-sm font-semibold"
                style={{
                  top: `${((idx + 0.5) * 100) / tracks.length}%`,
                  transform: "translateY(-50%)",
                  backgroundColor: trackColor,
                  color: "#000000",
                  borderColor: theme === "dark" ? "#ffffff" : "#000000",
                }}
              >
                {track.name}
              </div>
            );
          })}
        </div>
      )}
      {(isLoading || isExtracting) && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-background/85 px-6">
          {isExtracting ? (
            <div className="w-full max-w-xs">
              <div
                role="progressbar"
                aria-label={t("generatingLabel")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={extractionProgress}
                aria-valuetext={`${extractionProgress}%`}
                className="h-2 w-full overflow-hidden rounded-full border border-border bg-muted"
              >
                <div
                  className="h-full bg-foreground transition-[width] duration-200 motion-reduce:transition-none"
                  style={{ width: `${extractionProgress}%` }}
                />
              </div>
              <p
                className="mt-2 text-center text-sm font-medium text-foreground"
                aria-hidden="true"
              >
                {t("generating", { percent: extractionProgress })}
              </p>
            </div>
          ) : (
            <div role="status" aria-label={t("generatingLabel")}>
              <IconLoader2
                className="animate-spin text-3xl text-foreground"
                aria-hidden="true"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
});
