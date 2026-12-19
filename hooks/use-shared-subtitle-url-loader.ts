import { LOCAL_SESSION_STORAGE_KEY } from "@/lib/local-session";
import {
  parseSubtitleUrlImport,
  stripSubtitleUrlParams,
} from "@/lib/subtitle-url-import";
import { errorDev, warnDev } from "@/lib/log";
import { useEffect, useRef } from "react";

export function useSharedSubtitleUrlLoader({
  loadSubtitleFile,
}: {
  loadSubtitleFile: (file: File) => void;
}) {
  const hasImportedRef = useRef(false);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const urlImport = parseSubtitleUrlImport(window.location.search);
    if (urlImport && !hasImportedRef.current) {
      hasImportedRef.current = true;

      // A URL import is a fresh workspace: drop the stored session so a later
      // reload (these params are stripped after load) cannot offer it again.
      try {
        localStorage.removeItem(LOCAL_SESSION_STORAGE_KEY);
      } catch (err) {
        warnDev("Failed to clear local session storage:", err);
      }

      fetch(
        urlImport.kind === "caption"
          ? `/api/load-captions?file=${encodeURIComponent(urlImport.value)}`
          : `/api/load-shared?file=${encodeURIComponent(urlImport.value)}`,
      )
        .then((res) => {
          if (!res.ok) throw new Error("Failed to load shared subtitles file");
          return res.text();
        })
        .then((text) => {
          const ytid = searchParams.get("ytid");
          const lang = searchParams.get("lang");
          let fileName = urlImport.value;
          if (urlImport.kind === "shared" && ytid) {
            fileName = lang ? `${ytid}.${lang}.vtt` : `${ytid}.vtt`;
          }
          const file = new File([text], fileName, { type: "text/vtt" });
          // The file loader arms the first-cue jump for every import path.
          loadSubtitleFile(file);

          // Clean up URL query parameters to avoid duplicate imports on re-renders.
          const url = stripSubtitleUrlParams(new URL(window.location.href));
          window.history.replaceState({}, "", url.toString());
        })
        .catch((err) => {
          errorDev("Error loading shared subtitle file:", err);
          hasImportedRef.current = false;
        });
    }
  }, [loadSubtitleFile]);
}
