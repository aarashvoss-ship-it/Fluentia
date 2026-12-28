export type InstructorReviewStageId = "warm_up" | "lesson" | "listening" | "reading" | "writing" | "speaking";

const STAGE_ALIASES: Record<InstructorReviewStageId, string[]> = {
  warm_up: ["warm_up", "warmup", "introduction", "intro", "stage_1", "step_0"],
  lesson: ["lesson", "core_lesson", "stage_2", "step_1"],
  listening: ["listening", "stage_3", "step_2"],
  reading: ["reading", "stage_4", "step_3"],
  writing: ["writing", "stage_5", "step_4"],
  speaking: ["speaking", "stage_6", "step_5"],
};

function isRecordValue(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function normalizeReviewStageLabel(value: string) {
  return value.trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/\b(stage|step)_?0*(\d+)\b/g, "$1_$2")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

export function matchesReviewStageAlias(value: string, aliases: string[]) {
  const normalized = normalizeReviewStageLabel(value);
  return aliases.some((alias) => normalized === alias
    || normalized.startsWith(`${alias}_`)
    || normalized.includes(`_${alias}_`)
    || normalized.endsWith(`_${alias}`));
}

export function getReviewStageContent(
  content: Record<string, any>,
  stageId: InstructorReviewStageId,
): Record<string, any> {
  const matchesStage = (value: unknown) => (
    typeof value === "string" && matchesReviewStageAlias(value, STAGE_ALIASES[stageId])
  );
  const containers = [content, content.steps, content.stages];
  for (const container of containers) {
    if (Array.isArray(container)) {
      const stage = container.find((candidate) => isRecordValue(candidate)
        && [candidate.id, candidate.stage_id, candidate.stageId, candidate.title, candidate.step_id, candidate.stepId]
          .some(matchesStage));
      if (isRecordValue(stage)) return stage;
      continue;
    }
    if (!isRecordValue(container)) continue;
    const direct = Object.entries(container).find(([key, candidate]) => matchesStage(key) && isRecordValue(candidate))?.[1]
      || STAGE_ALIASES[stageId].map((alias) => container[alias]).find(isRecordValue);
    if (isRecordValue(direct)) return direct;
  }
  return {};
}
