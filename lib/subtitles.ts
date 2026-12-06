export function normalizeSubtitlesToVtt(value: string): string {
  const content = value.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  if (!content) return "";

  const cues = content.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
  return /^WEBVTT(?:\s|$)/i.test(cues) ? cues : `WEBVTT\n\n${cues}`;
}
