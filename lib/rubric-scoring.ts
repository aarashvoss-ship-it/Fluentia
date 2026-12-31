export type RubricScale = "standard-5" | "standard-10" | "ielts" | "percentage";

export interface RubricScaleOption {
  id: RubricScale;
  label: string;
  min: number;
  max: number;
  step: number;
}

export const RUBRIC_SCALE_OPTIONS: RubricScaleOption[] = [
  { id: "percentage", label: "Percentage · 0-100", min: 0, max: 100, step: 1 },
  { id: "ielts", label: "IELTS · 1–9 (0.5 steps)", min: 1, max: 9, step: 0.5 },
  { id: "standard-5", label: "Standard · 1–5", min: 1, max: 5, step: 1 },
  { id: "standard-10", label: "Standard · 1–10", min: 1, max: 10, step: 1 },
];

export const DEFAULT_RUBRIC_SCALE: RubricScale = "percentage";

export function getRubricScale(id?: string): RubricScaleOption {
  return RUBRIC_SCALE_OPTIONS.find((option) => option.id === id)
    || RUBRIC_SCALE_OPTIONS[0];
}

export function normalizeRubricScore(score: number, scaleId?: string) {
  const scale = getRubricScale(scaleId);
  const boundedScore = Math.min(scale.max, Math.max(scale.min, score));
  const ratio = (boundedScore - scale.min) / (scale.max - scale.min);
  return scale.min === 0 ? ratio * 5 : 1 + ratio * 4;
}

export function normalizeRubricScoreToPercentage(score: number, scaleId?: string) {
  const scale = getRubricScale(scaleId);
  const boundedScore = Math.min(scale.max, Math.max(scale.min, score));
  const ratio = (boundedScore - scale.min) / (scale.max - scale.min);
  return Math.round(ratio * 10000) / 100;
}

export type RubricTier = "Weak" | "Developing" | "Satisfactory" | "Strong" | "Band-Ready";

export const RUBRIC_TIER_RANGES: ReadonlyArray<{
  tier: RubricTier;
  minInclusive: number;
  maxExclusive: number;
}> = [
  { tier: "Weak", minInclusive: 0, maxExclusive: 50 },
  { tier: "Developing", minInclusive: 50, maxExclusive: 65 },
  { tier: "Satisfactory", minInclusive: 65, maxExclusive: 75 },
  { tier: "Strong", minInclusive: 75, maxExclusive: 90 },
  { tier: "Band-Ready", minInclusive: 90, maxExclusive: 101 },
];

export function getRubricTier(score: number): RubricTier {
  const normalizedScore = Math.min(100, Math.max(0, score));
  return RUBRIC_TIER_RANGES.find(({ minInclusive, maxExclusive }) => (
    normalizedScore >= minInclusive && normalizedScore < maxExclusive
  ))?.tier
    ?? "Weak";
}

export function normalizeRubricDiagnosticNote(value: string) {
  return value.replace(/^\s*(?:[+\-−]\s*)+/, "");
}

export interface ReportCardTestSummary {
  attemptId?: string;
  title: string;
  totalScore: number;
  maxScore: number;
  percentage?: number;
  status: "draft" | "published";
  linkedToLesson?: boolean;
  publishedAt?: string | null;
  sectionScores?: Record<string, { score: number; maxScore: number; percentage: number }>;
  overallFeedback?: string;
}

export interface NormalizedReportCardTestSummary extends ReportCardTestSummary {
  percentage: number;
}

export function normalizeTestScoreToPercentage(totalScore: number, maxScore: number, suppliedPercentage?: number) {
  if (typeof suppliedPercentage === "number" && Number.isFinite(suppliedPercentage)) {
    return Math.min(100, Math.max(0, suppliedPercentage));
  }
  if (!Number.isFinite(totalScore) || !Number.isFinite(maxScore) || maxScore <= 0) return 0;
  return Math.round((Math.min(maxScore, Math.max(0, totalScore)) / maxScore) * 10000) / 100;
}

export function normalizeReportCardTestSummaries(
  testSummary?: ReportCardTestSummary | ReportCardTestSummary[],
): NormalizedReportCardTestSummary[] {
  const summaries = Array.isArray(testSummary)
    ? testSummary
    : testSummary
      ? [testSummary]
      : [];
  return summaries.map((summary) => ({
    ...summary,
    totalScore: Number.isFinite(summary.totalScore) ? Math.max(0, summary.totalScore) : 0,
    maxScore: Number.isFinite(summary.maxScore) ? Math.max(0, summary.maxScore) : 0,
    percentage: normalizeTestScoreToPercentage(summary.totalScore, summary.maxScore, summary.percentage),
  }));
}

export function aggregateReportCardTestPercentage(
  testSummary?: ReportCardTestSummary | ReportCardTestSummary[],
) {
  const summaries = normalizeReportCardTestSummaries(testSummary);
  if (!summaries.length) return null;
  const percentage = summaries.reduce((total, summary) => total + summary.percentage, 0) / summaries.length;
  return {
    percentage: Math.round(percentage * 100) / 100,
    publishedCount: summaries.filter((summary) => summary.status === "published").length,
    draftCount: summaries.filter((summary) => summary.status === "draft").length,
  };
}

export function displayRubricScore(score: number, scaleId?: string) {
  const scale = getRubricScale(scaleId);
  const normalizedMin = scale.min === 0 ? 0 : 1;
  const normalizedScore = Math.min(5, Math.max(normalizedMin, score));
  const ratio = scale.min === 0 ? normalizedScore / 5 : (normalizedScore - 1) / 4;
  return scale.min + ratio * (scale.max - scale.min);
}

export function convertRubricScore(score: number, fromScaleId: string | undefined, toScaleId: RubricScale) {
  const normalized = normalizeRubricScore(score, fromScaleId);
  const target = getRubricScale(toScaleId);
  const converted = displayRubricScore(normalized, toScaleId);
  return Math.min(target.max, Math.max(target.min, Math.round(converted / target.step) * target.step));
}

export interface RubricFeedbackSummary {
  criterionScores: Record<string, number>;
  criterionTiers: Record<string, RubricTier>;
  averageScore?: number;
  overallTier?: RubricTier;
}

export function calculateRubricFeedbackSummary(
  scores: Record<string, number> | undefined,
  criterionIds: string[],
  scaleId?: string,
): RubricFeedbackSummary {
  const criterionScores: Record<string, number> = {};
  const criterionTiers: Record<string, RubricTier> = {};

  for (const criterionId of criterionIds) {
    const score = scores?.[criterionId];
    if (typeof score !== "number" || !Number.isFinite(score)) continue;
    const percentageScore = convertRubricScore(score, scaleId, "percentage");
    criterionScores[criterionId] = percentageScore;
    criterionTiers[criterionId] = getRubricTier(percentageScore);
  }

  const scoredValues = Object.values(criterionScores);
  const averageScore = scoredValues.length
    ? Math.round((scoredValues.reduce((total, score) => total + score, 0) / scoredValues.length + Number.EPSILON) * 10) / 10
    : undefined;

  return {
    criterionScores,
    criterionTiers,
    averageScore,
    overallTier: averageScore === undefined ? undefined : getRubricTier(averageScore),
  };
}

export function overallRubricScaleId(
  stageScores: Record<string, Record<string, number>>,
  stageRubricScales: Record<string, string>,
): RubricScale {
  const ratedStages = Object.entries(stageScores)
    .filter(([, scores]) => Object.values(scores).some((score) => Number.isFinite(score)));
  const stageIds = ratedStages.length
    ? ratedStages.map(([stageId]) => stageId)
    : Object.keys(stageRubricScales);
  const scaleIds = new Set(stageIds.map((stageId) =>
    getRubricScale(stageRubricScales[stageId]).id,
  ));
  return scaleIds.size === 1 ? [...scaleIds][0] : DEFAULT_RUBRIC_SCALE;
}

export function roundRubricScoreForScale(score: number, scaleId?: string) {
  switch (getRubricScale(scaleId).id) {
    case "ielts":
    case "standard-10":
      return Math.round((score + Number.EPSILON) * 2) / 2;
    case "standard-5":
      return Math.round((score + Number.EPSILON) * 4) / 4;
    case "percentage":
      return Math.round((score + Number.EPSILON) * 10) / 10;
  }
}

export function calculateStageOverallScore(
  criterionScores: Record<string, number>,
  criterionIds: string[],
  scaleId?: string,
) {
  const scores = criterionIds
    .map((criterionId) => criterionScores[criterionId])
    .filter((score): score is number => typeof score === "number" && Number.isFinite(score));

  if (scores.length === 0) return undefined;

  const average = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  return roundRubricScoreForScale(average, scaleId);
}

export function aggregateTaskRubricScoresForStage(
  taskIds: string[],
  taskScores: Record<string, Record<string, number>>,
  taskRubricScales: Record<string, string>,
  stageScaleId?: string,
) {
  const stageScale = getRubricScale(stageScaleId);
  const criterionScores: Record<string, number[]> = {};
  for (const taskId of taskIds) {
    const scores = taskScores[taskId];
    if (!scores) continue;
    const taskScaleId = taskRubricScales[taskId] || stageScale.id;
    for (const [criterionId, score] of Object.entries(scores)) {
      if (typeof score !== "number" || !Number.isFinite(score)) continue;
      const convertedScore = convertRubricScore(score, taskScaleId, stageScale.id);
      if (!criterionScores[criterionId]) criterionScores[criterionId] = [];
      criterionScores[criterionId].push(convertedScore);
    }
  }

  return Object.fromEntries(
    Object.entries(criterionScores).map(([criterionId, scores]) => [
      criterionId,
      roundRubricScoreForScale(
        scores.reduce((sum, score) => sum + score, 0) / scores.length,
        stageScale.id,
      ),
    ]),
  );
}

export interface OverallRubricResult {
  scaleId: RubricScale;
  criterionScores: Record<string, number>;
  displayCriterionScores: Record<string, number>;
  criterionStageCounts: Record<string, number>;
  totalScore: number;
  totalDenominator: number;
}

export function formatOverallRubricTotal(
  totalScore: number,
  scaleId?: string,
  denominator?: number,
) {
  const scale = getRubricScale(scaleId);
  const formattedScore = scale.id === "standard-5"
    ? totalScore.toFixed(2)
    : totalScore.toFixed(1);
  const label = scale.id === "ielts" ? "Overall Band Score" : "Total";
  const maxScore = denominator ?? (scale.id === "standard-5" ? 20 : scale.max);
  return `${label}: ${formattedScore} / ${maxScore}`;
}

export function aggregateOverallRubric({
  criterionIds,
  stageScores,
  stageRubricScales,
  reportCardScoreOverrides = {},
  fallbackScores = {},
}: {
  criterionIds: string[];
  stageScores: Record<string, Record<string, number>>;
  stageRubricScales: Record<string, string>;
  reportCardScoreOverrides?: Record<string, number>;
  fallbackScores?: Record<string, number>;
}): OverallRubricResult {
  const scaleId = overallRubricScaleId(stageScores, stageRubricScales);
  const scale = getRubricScale(scaleId);
  const criterionScores: Record<string, number> = {};
  const displayCriterionScores: Record<string, number> = {};
  const criterionStageCounts: Record<string, number> = {};
  const hasRecordedStageRatings = Object.values(stageScores)
    .some((scores) => Object.values(scores).some((score) => Number.isFinite(score)));
  const rawDisplayCriterionScores: Record<string, number> = {};

  for (const criterionId of criterionIds) {
    const stageRatings = Object.entries(stageScores)
      .map(([stageId, scores]) => {
        const score = scores[criterionId];
        return typeof score === "number" && Number.isFinite(score)
          ? normalizeRubricScore(score, stageRubricScales[stageId])
          : undefined;
      })
      .filter((score): score is number => score !== undefined);
    const normalizedAverage = stageRatings.length
      ? stageRatings.reduce((sum, score) => sum + score, 0) / stageRatings.length
      : undefined;
    const normalizedScore = typeof reportCardScoreOverrides[criterionId] === "number"
      ? reportCardScoreOverrides[criterionId]
      : normalizedAverage ?? (hasRecordedStageRatings ? undefined : fallbackScores[criterionId]);

    criterionStageCounts[criterionId] = stageRatings.length;
    if (typeof normalizedScore !== "number" || !Number.isFinite(normalizedScore)) continue;

    criterionScores[criterionId] = normalizedScore;
    rawDisplayCriterionScores[criterionId] = displayRubricScore(normalizedScore, scaleId);
    displayCriterionScores[criterionId] = roundRubricScoreForScale(
      rawDisplayCriterionScores[criterionId],
      scaleId,
    );
  }

  const scoredCriteria = criterionIds
    .map((criterionId) => rawDisplayCriterionScores[criterionId])
    .filter((score): score is number => typeof score === "number");
  const unroundedTotal = scaleId === "standard-5"
    ? scoredCriteria.reduce((sum, score) => sum + score, 0)
    : scoredCriteria.length
      ? scoredCriteria.reduce((sum, score) => sum + score, 0) / scoredCriteria.length
      : 0;

  return {
    scaleId,
    criterionScores,
    displayCriterionScores,
    criterionStageCounts,
    totalScore: roundRubricScoreForScale(unroundedTotal, scaleId),
    totalDenominator: scaleId === "standard-5" ? criterionIds.length * scale.max : scale.max,
  };
}

export function roundRubricScore(score: number) {
  return Math.round((score + Number.EPSILON) * 10) / 10;
}

export function formatRubricScore(score: number) {
  const rounded = roundRubricScore(score);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}
