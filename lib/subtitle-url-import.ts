/**
 * Query parameters that make the editor fetch subtitles from the server on
 * mount (`?import=<shared file>` / `?caption=<captions file>`).
 *
 * Keep in sync with `hooks/use-shared-subtitle-url-loader.ts`. The `ytid` and
 * `lang` params that accompany these imports are NOT an import intent on their
 * own — they survive `history.replaceState` after a successful load.
 */
const SUBTITLE_URL_IMPORT_PARAMS = ["import", "caption"] as const;

/**
 * True when the URL asks for a fresh subtitle import.
 *
 * Matches the loader's own truthiness check (`get(...)` returns "" for a bare
 * `?import=`), so the session restore decision cannot disagree with whether a
 * file will actually load.
 */
export function hasSubtitleUrlImport(search: string): boolean {
  const params = new URLSearchParams(search);
  return SUBTITLE_URL_IMPORT_PARAMS.some((key) => {
    const value = params.get(key);
    return value !== null && value.trim().length > 0;
  });
}
