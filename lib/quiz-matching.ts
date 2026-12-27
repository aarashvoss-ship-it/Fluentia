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
    .join("\n");
}

export function formatMatchingAnswer(
  answer: string | undefined,
  pairs: readonly MatchingPair[],
): string {
  if (!answer) return formatMatchingSelections([], pairs);
  try {
    const parsed: unknown = JSON.parse(answer);
    if (Array.isArray(parsed)) {
      if (parsed.every((item) => item !== null && typeof item === "object" && !Array.isArray(item))) {
        return parsed.map((item, index) => {
          const entry = item as Record<string, unknown>;
          const left = entry.left ?? entry.key ?? pairs[index]?.left ?? `Item ${index + 1}`;
          const right = entry.right ?? entry.value ?? entry.answer ?? "Not matched";
          return `${String(left)} -> ${String(right)}`;
        }).join("\n");
      }
      return formatMatchingSelections(
        parsed.map((item) => typeof item === "string" ? item : String(item ?? "")),
        pairs,
      );
    }
    if (parsed !== null && typeof parsed === "object") {
      const entries = parsed as Record<string, unknown>;
      const usesZeroBasedIndexes = Object.prototype.hasOwnProperty.call(entries, "0");
      return pairs.map((pair, index) => {
        const indexKey = String(usesZeroBasedIndexes ? index : index + 1);
        const value = entries[pair.left] ?? entries[indexKey];
        return `${pair.left} -> ${typeof value === "string" || typeof value === "number" ? String(value) : "Not matched"}`;
      }).join("\n");
    }
  } catch {
    return answer;
  }
  return answer;
}
