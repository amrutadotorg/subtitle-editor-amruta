# State and persistence

Global state is split across **six React contexts** in `context/subtitle/` so that a track edit does not re-render the waveform. `provider.tsx` wires them together; `index.tsx` re-exports the hooks. Import from the barrel, not from individual files.

| File                | Context / hook                                         | Holds                              |
| ------------------- | ------------------------------------------------------ | ---------------------------------- |
| `state.tsx`         | `SubtitleStateContext` / `useSubtitleState`            | active track, shared state         |
| `actions.tsx`       | `SubtitleActionsContext` / `useSubtitleActionsContext` | mutators                           |
| `history.tsx`       | `SubtitleHistoryContext` / `useSubtitleHistory`        | per-track undo/redo                |
| `data.tsx`          | `SubtitleDataContext` / `useSubtitles`                 | cues, tracks                       |
| `timing.tsx`        | `SubtitleTimingContext` / `useSubtitleTimings`         | playback/timing                    |
| `local-session.tsx` | `LocalSessionContext` / `useLocalSession`              | autosave/restore state             |
| `types.ts`          | —                                                      | shared interfaces, `ensureContext` |

## Undo/redo

`hooks/use-undoable-state.ts` keeps `past / present / future` per track, capped at 50 entries (`MAX_HISTORY_LENGTH`). History is per track — switching tracks must not share history. `hooks/use-track-history-sync.ts` wires history to track changes; touch it carefully.

## Local session autosave

- Snapshot is written to localStorage with a **750 ms debounce** (`hooks/use-local-session-orchestration.ts`, `lib/local-session.ts`).
- `getLocalSessionSignature()` in `lib/local-session.ts` decides whether the snapshot is materially different. **Do not add the last-played position to it** — the signature is what suppresses redundant writes, and position changes every few seconds.
- The last-worked cue position (written on pause/interaction) lives under `subtitle-editor:position:v1` and is added to the snapshot as `lastPosition`. See `lib/last-position.ts`.
- Settings are persisted independently from the session snapshot.
- "Clear autosave" restores the initial state; it does **not** clear the waveform peaks cache (different data, expensive to rebuild).

## Fresh import vs restored session

- Every successful import arms a one-shot **first-cue jump** — `useSubtitleFileLoader` is the single seam, so header Load, drop, pickers and URL imports all behave the same. `useAutoJumpToFirstSubtitle` then sets `playbackTime` to the imported track's first cue start and centres/focuses the row.
- The jump goes through `playbackTime`, never a deferred seek. A media file loaded afterwards therefore mounts with `seekTime > 0`, and VideoPlayer's initial-seek guard keeps the frame at time 0 from overwriting the target (the black-first-frame bug).
- A restored session uses the **remembered cue** instead (`lastPosition` → `resumeTarget`); the two intents are mutually exclusive. Any user action that moves the playhead (cue click, arrows, seek) naturally cancels a pending first-cue jump because it overwrites `playbackTime`.
- `?import=` / `?caption=` is a fresh import **before the first render**: `useLocalSessionOrchestration` checks `window.location.search` synchronously (`hasSubtitleUrlImport`) and starts with no restorable session, so the restore dialog never overlaps the incoming file. The loader strips these params after a successful load, so `ytid`/`lang` alone must never count as an import intent — otherwise a bookmarked post-import URL would silently swallow the autosave.

## Waveform peaks cache

For local media in the extractor-supported family (`.mp4`, `.m4a`, `.m4v`, `.mov`) at
any size:

- IndexedDB database `subtitle-editor-waveform-cache`, store `peaks`.
- Key: `local:v2:<encoded-name>:<size>:<lastModified>` — `v2` is the peak-generation algorithm version (100 points/second); size and mtime are part of the identity, so replacing a file invalidates naturally.
- Value: `{ peaks: Float32Array; duration: number; updatedAt: number }`, LRU-capped at 5 entries (~1.4 MB per hour of audio). Each write also deletes `local:` keys carrying an older `PEAKS_ALGORITHM_VERSION`.
- Best-effort: `setCachedPeaks` never rejects; a cache failure must never block playback.
- Implementation: `lib/waveform-peaks-cache.ts`; consumers: `components/waveform-visualizer/use-waveform-peaks.ts`. Routing between the extractor, WaveSurfer's native decode, and the flat placeholder lives in `lib/peaks-source.ts` (`MAX_NATIVE_DECODE_BYTES` is the 100 MB cap for formats the extractor cannot demux).

## Legacy IndexedDB cleanup

The orphaned `subtitle-editor-vimeo-cache` database (from the removed Vimeo integration) is deleted best-effort:

- on every editor mount — `hooks/use-legacy-cache-cleanup.ts`
- again by "Clear autosave" — `clearLocalSession` in `lib/local-session.ts`

Deletion is idempotent, never rejects, and gives up after 1.5 s if another tab holds the database open (retried on next load). It must never touch the peaks cache. Implementation: `lib/indexed-db-cache.ts`.

## Adding cache-like state

Follow the existing shape: pure cache module in `lib/`, thin hook in `hooks/`, orchestration in the context provider. Do not put IndexedDB or localStorage access directly in a component.
