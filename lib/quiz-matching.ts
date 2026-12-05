import type { MatchingPair } from "@/types/lesson";

export function parseMatchingSelections(value: string | undefined): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map((item) => typeof item === "string" ? item : "") : [];
  } catch {
    return [];
  }
}

export function serializeMatchingSelections(selections: string[]): string {
  return JSON.stringify(selections);
}

export function formatMatchingSelections(
  selections: readonly string[],
  pairs: readonly MatchingPair[],
): string {
  return pairs
    .map((pair, index) => `${pair.left} -> ${selections[index]?.trim() || "Not matched"}`)
    .join("; ");
}

export function formatMatchingAnswer(
  answer: string | undefined,
  pairs: readonly MatchingPair[],
): string {
  return formatMatchingSelections(parseMatchingSelections(answer), pairs);
}
