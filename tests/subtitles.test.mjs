import assert from "node:assert/strict";
import test from "node:test";
import { formatSubtitlesForDisplay } from "../lib/subtitles.ts";

test("normalizes SRT cues and segments long captions into timed two-line groups", () => {
  const text = "A readable subtitle line with enough content to wrap cleanly for students while remaining synchronized with the original media playback clock.";
  const result = formatSubtitlesForDisplay(`1\r\n00:00:01,000 --> 00:00:07,000\r\n${text}`);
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
  const result = formatSubtitlesForDisplay("WEBVTT\n\n00:01.000 --> 00:03.000 size: 100%\nA short caption.");

  assert.match(result, /00:01\.000 --> 00:03\.000 size: 80%/);
  assert.match(result, /A short caption\./);
});

test("standard caption layout allows wider lines than compact layout while keeping cues readable", () => {
  const text = "A readable subtitle line with enough content to wrap cleanly for students while remaining synchronized with the original media playback clock.";
  const source = `WEBVTT\n\n00:00:01.000 --> 00:00:07.000\n${text}`;
  const compact = formatSubtitlesForDisplay(source, "compact");
  const standard = formatSubtitlesForDisplay(source, "standard");
  const narrowStandard = formatSubtitlesForDisplay(source, "standard", "narrow");
  const getCaptionLines = (value) => value
    .split(/\n{2,}/)
    .slice(1)
    .flatMap((cue) => cue.split("\n").filter((line) => !line.includes("-->") && !/^\d+$/.test(line)));
  const compactLines = getCaptionLines(compact);
  const standardLines = getCaptionLines(standard);
  const narrowLines = getCaptionLines(narrowStandard);

  assert.ok(compactLines.every((line) => line.length <= 34));
  assert.ok(standardLines.every((line) => line.length <= 42));
  assert.ok(narrowLines.every((line) => line.length <= 34));
  assert.ok(standardLines.some((line) => line.length > 34));
});
