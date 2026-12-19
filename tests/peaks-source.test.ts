import test from "node:test";
import assert from "node:assert/strict";
import {
  getPeaksSource,
  isMp4Family,
  MAX_NATIVE_DECODE_BYTES,
} from "../lib/peaks-source";
import { MEDIA_EXTENSIONS, MP4_FAMILY_EXTENSIONS } from "../lib/media-formats";

test("MP4-family files always use the chunked extractor, at any size", () => {
  for (const name of ["clip.mp4", "audio.m4a", "video.m4v", "movie.mov"]) {
    assert.equal(getPeaksSource({ name, size: 1024 }), "extract", name);
    assert.equal(
      getPeaksSource({ name, size: MAX_NATIVE_DECODE_BYTES + 1 }),
      "extract",
      name,
    );
  }
});

test("every MP4-family extension is part of the accepted media list", () => {
  for (const extension of MP4_FAMILY_EXTENSIONS) {
    assert.ok(
      MEDIA_EXTENSIONS.includes(extension),
      `${extension} must be accepted as media`,
    );
  }
});

test("the extension match is case-insensitive", () => {
  assert.equal(isMp4Family("CLIP.MP4"), true);
  assert.equal(isMp4Family("Audio.M4A"), true);
  assert.equal(isMp4Family("Video.M4V"), true);
  assert.equal(getPeaksSource({ name: "MOVIE.MOV", size: 1 }), "extract");
});

test("other formats below or at the cap are decoded natively", () => {
  for (const name of ["track.mp3", "voice.wav", "podcast.opus", "clip.webm"]) {
    assert.equal(getPeaksSource({ name, size: 1024 }), "native", name);
    assert.equal(
      getPeaksSource({ name, size: MAX_NATIVE_DECODE_BYTES }),
      "native",
      name,
    );
  }
});

test("other formats above the cap get no waveform", () => {
  assert.equal(
    getPeaksSource({ name: "huge.mkv", size: MAX_NATIVE_DECODE_BYTES + 1 }),
    "unavailable",
  );
});
