import { isMediaFileName, isSubtitleFileName } from "@/lib/media-formats";

export function isSubtitleFile(file: File) {
  return isSubtitleFileName(file.name) || file.type === "text/vtt";
}

export function isMediaFile(file: File) {
  if (file.type.startsWith("audio/") || file.type.startsWith("video/")) {
    return true;
  }
  return isMediaFileName(file.name);
}
