import type { UnifiedReportStage } from "@/types/lesson";

export function getEvaluationTaskKey(stageId: string, taskId: string) {
  const normalizedStageId = stageId.trim().normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return JSON.stringify([normalizedStageId, taskId]);
}

export function getStageTaskValue<T>(
  stages: UnifiedReportStage[],
  values: Record<string, T>,
  stageId: string,
  taskId: string,
): T | undefined {
  const scopedKey = getEvaluationTaskKey(stageId, taskId);
  if (Object.prototype.hasOwnProperty.call(values, scopedKey)) return values[scopedKey];
  const matchingTaskCount = stages.reduce((count, stage) => (
    count + stage.tasks.filter((task) => task.id === taskId).length
  ), 0);
  return matchingTaskCount === 1 ? values[taskId] : undefined;
}

export function getStageTaskValues<T>(
  stages: UnifiedReportStage[],
  values: Record<string, T>,
  stageId: string,
): Record<string, T> {
  const stage = stages.find((candidate) => candidate.id === stageId);
  if (!stage) return {};
  return Object.fromEntries(stage.tasks.flatMap((task) => {
    const value = getStageTaskValue(stages, values, stageId, task.id);
    return value === undefined ? [] : [[getEvaluationTaskKey(stageId, task.id), value]];
  }));
}

function normalizeAnswer(value: string) {
  return value.trim().toLowerCase().replace(/^[a-z]\s*[).]\s*/, "").trim();
}

export function applyTaskEvaluationOverrides(
  stages: UnifiedReportStage[],
  answerOverrides: Record<string, string> = {},
  modelAnswerOverrides: Record<string, string> = {},
): UnifiedReportStage[] {
  return stages.map((stage) => ({
    ...stage,
    tasks: stage.tasks.map((task) => {
      const answerOverride = getStageTaskValue(stages, answerOverrides, stage.id, task.id);
      const modelAnswerOverride = getStageTaskValue(stages, modelAnswerOverrides, stage.id, task.id);
      const hasAnswerOverride = answerOverride !== undefined;
      const hasModelAnswerOverride = modelAnswerOverride !== undefined;
      const studentAnswer = answerOverride ?? task.studentAnswer;
      const modelAnswer = modelAnswerOverride ?? task.modelAnswer;
      const shouldRecheck = (task.autoCheck || typeof task.isCorrect === "boolean")
        && (hasAnswerOverride || hasModelAnswerOverride);
      const isCorrect = shouldRecheck
        ? modelAnswer
          ?.split(/[\/|]/)
          .some((candidate) => normalizeAnswer(candidate) === normalizeAnswer(studentAnswer))
        : task.isCorrect;

      return {
        ...task,
        studentAnswer,
        studentTranscript: hasAnswerOverride && task.studentTranscript !== undefined
          ? studentAnswer
          : task.studentTranscript,
        modelAnswer,
        isCorrect,
      };
    }),
  }));
}
