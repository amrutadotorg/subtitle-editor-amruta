/**
 * Query parameters that make the editor fetch subtitles from the server on
 * mount (`?import=<shared file>` / `?caption=<captions file>`).
 *
 * `ytid` and `lang` are NOT an import intent on their own — they survive
 * `history.replaceState` after a successful load.
 */
const SUBTITLE_URL_IMPORT_PARAMS = ["import", "caption"] as const;

/** Obsolete parameters cleaned up whenever the editor sees them. */
const LEGACY_SUBTITLE_URL_PARAMS = ["vimeo_id", "vimeo_id_url"] as const;

export type SubtitleUrlImport =
  | { kind: "shared"; value: string }
  | { kind: "caption"; value: string };

export function parseSubtitleUrlImport(
  search: string,
): SubtitleUrlImport | null {
  const params = new URLSearchParams(search);
  const caption = params.get("caption")?.trim();
  if (caption) {
    return { kind: "caption", value: caption };
  }
  const shared = params.get("import")?.trim();
  if (shared) {
    return { kind: "shared", value: shared };
  }
  return null;
}

/**
 * True when the URL asks for a fresh subtitle import — the same parsed value
 * the loader consumes, so empty or whitespace-only params agree.
 */
export function hasSubtitleUrlImport(search: string): boolean {
  return parseSubtitleUrlImport(search) !== null;
}

/** Removes import params and legacy Vimeo params from a URL in place. */
export function stripSubtitleUrlParams(url: URL): URL {
  for (const key of [
    ...SUBTITLE_URL_IMPORT_PARAMS,
    ...LEGACY_SUBTITLE_URL_PARAMS,
  ]) {
    url.searchParams.delete(key);
  }
  return url;
}

/** Removes only legacy Vimeo params from a URL in place. */
export function stripLegacySubtitleUrlParams(url: URL): URL {
  for (const key of LEGACY_SUBTITLE_URL_PARAMS) {
    url.searchParams.delete(key);
  }
  return url;
}
