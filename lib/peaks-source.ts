/**
 * Size cap for letting WaveSurfer decode a file natively (`decodeAudioData`).
 * Above it the browser would have to hold the whole decoded PCM in memory, so
 * the waveform degrades to a flat placeholder instead.
 */
export const MAX_NATIVE_DECODE_BYTES = 100 * 1024 * 1024;

const MP4_FAMILY_EXTENSIONS = /\.(mp4|m4a|mov)$/i;

/**
 * Where the waveform peaks for a local file come from:
 *
 * - `extract` — `extractPeaks` (mp4box + WebCodecs `AudioDecoder`). The only
 *   path that reports real decoding progress, and the only one whose peaks are
 *   cached in IndexedDB. Used for the MP4 family at any size.
 * - `native` — WaveSurfer's own `decodeAudioData`. No progress, but fine for
 *   formats we cannot demux (mp3, wav, webm…).
 * - `unavailable` — too large to decode natively and not in the MP4 family:
 *   show a flat placeholder wave rather than exhausting memory.
 */
export type PeaksSource = "extract" | "native" | "unavailable";

export function isMp4Family(name: string): boolean {
  return MP4_FAMILY_EXTENSIONS.test(name);
}

export function getPeaksSource(file: {
  name: string;
  size: number;
}): PeaksSource {
  if (isMp4Family(file.name)) return "extract";
  return file.size > MAX_NATIVE_DECODE_BYTES ? "unavailable" : "native";
}
