# Subtitle Editor

Browser-based editor for SRT/VTT subtitle tracks, kept in sync with an optional
media file. The vocabulary below is about editing behaviour, not internals.

## Language

**Cue**:
A single timed subtitle entry — start time, end time and text. The editor shows
cues in a list; users also say "subtitle" for the same thing.
_Avoid_: Line, caption block

**Track**:
An ordered set of cues loaded from one subtitle file. The editor can hold several
tracks (one per language or version) and exactly one is active.
_Avoid_: Layer, stream

**Workspace**:
Everything currently open in the editor: all tracks, the active track and the
loaded media. A workspace is either a **fresh import** or a **restored session**.

**Fresh import**:
A subtitle file loaded into the editor in this visit, without restoring an earlier
session. The user starts working from the beginning of the imported track.
_Avoid_: New file, upload

**Restored session**:
A workspace brought back from the browser's local autosave, including the position
the user last worked at.
_Avoid_: Resume, recovery (those name the action, not the state)

**First-cue jump**:
The one-time move that puts the user on the earliest cue of a fresh import — both
the playhead and the cue list. It belongs to fresh imports only; a restored session
jumps to its remembered cue instead.
_Avoid_: Auto-scroll, initial seek

**Remembered cue**:
The cue the user was last working at when a session was autosaved. It is the
counterpart of the first-cue jump for restored sessions.
_Avoid_: Last position, bookmark

**Playhead**:
The current time in the media — what the video frame and the waveform show. Moving
the playhead previews a cue without playing it.
_Avoid_: Cursor, focus (when you mean time)

**Trim end**:
Moving a cue's end time to the current playhead position: shortening the cue
when the playhead is inside it, or lengthening the previous cue when the playhead
sits in the gap after it.
_Avoid_: Set end, cut

**Set start**:
Moving a cue's start time to the current playhead position: shortening the cue
when the playhead is inside it, or lengthening the next cue when the playhead
sits in the gap before it.
_Avoid_: Trim start, extend start

**List focus**:
Keyboard focus on a cue row in the list, distinct from the playhead. The two are
kept in step when the user jumps to a cue.
_Avoid_: Selection (conflates focus with the edited cue)

### Waveform

**Waveform region**:
The block on the waveform that represents one cue; its time span is the cue's
start and end, and dragging or resizing it edits that cue.
_Avoid_: Subtitle block, bar, lane

**Preview overlay**:
The translucent, non-interactive waveform overlay that shows a pending
start/end offset for a cue during bulk offset preview; it is not a cue's region.
_Avoid_: Preview region, ghost region

**Track lane**:
The horizontal band of the waveform in which one track's waveform regions are
rendered.
_Avoid_: Layer, stream, lane (when meaning track)
