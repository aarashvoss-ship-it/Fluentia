import assert from "node:assert/strict";
import test from "node:test";
import { formatVideoSubtitles } from "../lib/subtitles.ts";

test("normalizes SRT cues and segments long captions into timed two-line groups", () => {
  const text = "A readable subtitle line with enough content to wrap cleanly for students while remaining synchronized with the original media playback clock.";
  const result = formatVideoSubtitles(`1\r\n00:00:01,000 --> 00:00:07,000\r\n${text}`);
  const cues = result.split(/\n{2,}/).slice(1);

  assert.match(result, /^WEBVTT/);
  assert.ok(cues.length > 1);
  assert.ok(cues.every((cue) => {
    const lines = cue.split("\n");
    const timingLine = lines.find((line) => line.includes("-->"));
    const textLines = lines.slice(lines.indexOf(timingLine) + 1);
    return textLines.length <= 2 && /size: 80%/.test(timingLine);
  }));
  assert.match(cues[0], /00:00:01\.000 -->/);
  assert.match(cues[cues.length - 1], /--> 00:00:07\.000/);
  assert.ok(cues.every((cue) => !cue.includes(",")));
});

test("wraps short WebVTT cues without changing their timing", () => {
  const result = formatVideoSubtitles("WEBVTT\n\n00:01.000 --> 00:03.000 size: 100%\nA short caption.");

  assert.match(result, /00:01\.000 --> 00:03\.000 size: 80%/);
  assert.match(result, /A short caption\./);
});
