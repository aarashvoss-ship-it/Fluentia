import type { CaptionDisplayMode, CaptionMaxWidth } from "@/types/lesson";

export const CAPTION_MAX_WIDTH_PERCENT: Record<CaptionMaxWidth, number> = {
  narrow: 60,
  medium: 75,
  wide: 88,
};

const CAPTION_LINE_LENGTHS: Record<CaptionDisplayMode, Record<CaptionMaxWidth, number>> = {
  compact: { narrow: 28, medium: 34, wide: 38 },
  standard: { narrow: 34, medium: 42, wide: 48 },
};

export function normalizeSubtitlesToVtt(value: string): string {
  const content = value.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  if (!content) return "";

  const cues = content.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
  return /^WEBVTT(?:\s|$)/i.test(cues) ? cues : `WEBVTT\n\n${cues}`;
}

function parseVttTimestamp(value: string): number | null {
  const longTimestamp = value.match(/^(\d{2,}):(\d{2}):(\d{2})\.(\d{3})$/);
  if (longTimestamp) {
    const [, hours, minutes, seconds, milliseconds] = longTimestamp;
    return ((Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000 + Number(milliseconds);
  }
  const shortTimestamp = value.match(/^(\d{2}):(\d{2})\.(\d{3})$/);
  if (!shortTimestamp) return null;
  const [, minutes, seconds, milliseconds] = shortTimestamp;
  return (Number(minutes) * 60 + Number(seconds)) * 1000 + Number(milliseconds);
}

function formatVttTimestamp(milliseconds: number): string {
  const hours = Math.floor(milliseconds / 3_600_000);
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
  const seconds = Math.floor((milliseconds % 60_000) / 1000);
  const millis = milliseconds % 1000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
}

function wrapCaptionText(value: string, maxLineLength: number): string[] {
  const words = value.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    if (word.length > maxLineLength) {
      if (line) lines.push(line);
      line = "";
      for (let offset = 0; offset < word.length; offset += maxLineLength) {
        lines.push(word.slice(offset, offset + maxLineLength));
      }
      continue;
    }

    if (line && line.length + word.length + 1 > maxLineLength) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function addReadableCueSettings(line: string): string {
  const sizeSetting = line.match(/\bsize:\s*(\d+(?:\.\d+)?)%/);
  if (!sizeSetting) return `${line} size: 80%`;
  return Number(sizeSetting[1]) > 80
    ? line.replace(sizeSetting[0], "size: 80%")
    : line;
}

function formatVideoCue(block: string, maxLineLength: number): string[] {
  const lines = block.split("\n");
  const timingIndex = lines.findIndex((line) => line.includes("-->"));
  if (timingIndex < 0 || timingIndex === lines.length - 1) return [block];

  const timingLine = lines[timingIndex];
  const arrowIndex = timingLine.indexOf("-->");
  const startText = timingLine.slice(0, arrowIndex).trim();
  const endAndSettings = timingLine.slice(arrowIndex + 3).trim();
  const [endText, ...settings] = endAndSettings.split(/\s+/);
  const startMs = parseVttTimestamp(startText);
  const endMs = parseVttTimestamp(endText);
  if (startMs === null || endMs === null || endMs <= startMs) {
    lines[timingIndex] = addReadableCueSettings(timingLine);
    return [lines.join("\n")];
  }

  const captionText = lines.slice(timingIndex + 1).join(" ").trim();
  if (!captionText || /<\/?[a-z][^>]*>/i.test(captionText)) {
    lines[timingIndex] = addReadableCueSettings(timingLine);
    return [lines.join("\n")];
  }

  const wrappedLines = wrapCaptionText(captionText, maxLineLength);
  const segments: string[] = [];
  for (let index = 0; index < wrappedLines.length; index += 2) {
    segments.push(wrappedLines.slice(index, index + 2).join("\n"));
  }

  const duration = endMs - startMs;
  if (segments.length <= 1 || duration < segments.length * 250) {
    lines[timingIndex] = addReadableCueSettings(timingLine);
    lines.splice(timingIndex + 1, lines.length - timingIndex - 1, ...wrappedLines);
    return [lines.join("\n")];
  }

  const identifier = timingIndex > 0 ? lines.slice(0, timingIndex).join("\n") : "";
  const contentLength = segments.map((segment) => segment.replace(/\n/g, " ").length);
  const totalLength = contentLength.reduce((total, length) => total + length, 0);
  let elapsedLength = 0;
  let cursorMs = startMs;

  return segments.map((segment, index) => {
    elapsedLength += contentLength[index];
    const segmentEndMs = index === segments.length - 1
      ? endMs
      : startMs + Math.round((duration * elapsedLength) / totalLength);
    const segmentTiming = addReadableCueSettings(
      `${formatVttTimestamp(cursorMs)} --> ${formatVttTimestamp(segmentEndMs)} ${settings.join(" ")}`.trim(),
    );
    const cueLines = [
      ...(identifier ? [`${identifier}-${index + 1}`] : []),
      segmentTiming,
      ...segment.split("\n"),
    ];
    cursorMs = segmentEndMs;
    return cueLines.join("\n");
  });
}

export function formatSubtitlesForDisplay(
  value: string,
  displayMode: CaptionDisplayMode = "compact",
  maxWidth: CaptionMaxWidth = "medium",
): string {
  const vtt = normalizeSubtitlesToVtt(value);
  if (!vtt) return "";
  const maxLineLength = CAPTION_LINE_LENGTHS[displayMode][maxWidth];
  const blocks = vtt.split(/\n{2,}/);
  return blocks.flatMap((block, index) => index === 0 ? [block] : formatVideoCue(block, maxLineLength)).join("\n\n");
}
