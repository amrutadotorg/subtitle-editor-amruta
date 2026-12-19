export const MEDIA_EXTENSIONS = [
  "m4a",
  "mp3",
  "mp4",
  "m4v",
  "mov",
  "mkv",
  "mka",
  "webm",
  "ogg",
  "ogv",
  "wav",
  "aac",
  "ac3",
  "flac",
  "opus",
] as const;

/** Container formats demuxed by mp4box + WebCodecs for waveform extraction. */
export const MP4_FAMILY_EXTENSIONS = ["mp4", "m4a", "m4v", "mov"] as const;

const SUBTITLE_EXTENSIONS = ["srt", "vtt"] as const;

export const MEDIA_ACCEPT = "audio/*,video/*";
export const SUBTITLE_ACCEPT = SUBTITLE_EXTENSIONS.map(
  (extension) => `.${extension}`,
).join(",");

const extensionPattern = (extensions: readonly string[]) =>
  new RegExp(`\\.(${extensions.join("|")})$`, "i");

const MEDIA_EXTENSION_PATTERN = extensionPattern(MEDIA_EXTENSIONS);
const MP4_FAMILY_EXTENSION_PATTERN = extensionPattern(MP4_FAMILY_EXTENSIONS);

export const isMediaFileName = (name: string): boolean =>
  MEDIA_EXTENSION_PATTERN.test(name);

export const isMp4FamilyName = (name: string): boolean =>
  MP4_FAMILY_EXTENSION_PATTERN.test(name);

export const isSubtitleFileName = (name: string): boolean => {
  const lower = name.toLowerCase();
  return SUBTITLE_EXTENSIONS.some((extension) =>
    lower.endsWith(`.${extension}`),
  );
};
