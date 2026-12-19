# Waveform peaks come from the WebCodecs extractor for the whole MP4 family, at any size

## Status

accepted

## Context

WaveSurfer decodes a local file itself with Web Audio `decodeAudioData`, which
reports no progress at all — the waveform area could only show an indeterminate
spinner. For a 40–90 MB video that wait is several seconds, so the user cannot
tell whether the page is working or stuck. `lib/audio-peaks.ts` already decoded
`.mp4/.m4a/.m4v/.mov` with mp4box + WebCodecs `AudioDecoder` and reported a real
percentage, but a 100 MB size gate restricted it to large files, where the
spinner is slow enough to need it.

## Decision

Every `.mp4/.m4a/.m4v/.mov` file, regardless of size, gets its peaks from
`extractPeaks`; the routing lives in `lib/peaks-source.ts` (`getPeaksSource`).
The IndexedDB peaks cache applies to all sizes, so reopening a file renders the
waveform instantly. When extraction fails — non-AAC audio (AC-3/Opus in an MP4),
a browser without WebCodecs, or a corrupt file — files up to 100 MB fall back to
WaveSurfer's native decode; larger files keep the flat placeholder wave.

## Considered options

- **Native decode with a synthetic percentage.** Cheap, but the number would be
  a time-based guess, not decoding progress — worse than no number.
- **Keep a smaller size threshold** (e.g. decode natively below 20 MB). Avoids
  the extractor on tiny clips, but reintroduces exactly the gap this change
  fixes and splits the waveform code into two paths.
- **Write chunked decoders for mp3/wav/ogg.** Real progress for every format at
  the cost of maintaining per-container demuxers. Deferred: those formats keep
  the spinner (and the 100 MB placeholder cap).

## Consequences

- Waveform generation now requires WebCodecs `AudioDecoder` for the MP4 family.
  The native fallback is what keeps Firefox/Safari usable; the routing helper is
  unit-tested, the fallback itself needs a manual check on a non-AAC file.
- Peaks are sampled at 100 points/second (`pointsPerSecond` in
  `lib/audio-peaks.ts`) — one point per pixel at the 100 px/s zoom the editor
  applies to clips longer than 30 s. Native decoding rendered straight from the
  full `AudioBuffer`, so any lower rate is visible as stepping. Changing the
  rate requires bumping `PEAKS_ALGORITHM_VERSION` to invalidate the cache.
- The cache no longer distinguishes by size: every supported file writes an
  entry of roughly 1.4 MB per hour of audio, LRU-capped at 5 entries (worst
  case ~21 MB for 3-hour videos). A version bump deletes stale `local:` entries
  on the next write.
- `connect-src blob:` in the CSP stays mandatory — the native fallback fetches
  the object URL.
