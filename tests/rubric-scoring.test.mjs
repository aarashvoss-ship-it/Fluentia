import assert from "node:assert/strict";
import test from "node:test";
import {
  aggregateOverallRubric,
  aggregateTaskRubricScoresForStage,
  calculateRubricFeedbackSummary,
  calculateStageOverallScore,
  convertRubricScore,
  getRubricTier,
  normalizeRubricDiagnosticNote,
} from "../lib/rubric-scoring.ts";
import {
  applyTaskEvaluationOverrides,
  getEvaluationTaskKey,
  getStageTaskValue,
} from "../lib/evaluation-overrides.ts";

test("aggregates only the stage's task scores and calculates its overall rubric score", () => {
  const stageScores = aggregateTaskRubricScoresForStage(
    ["task-1", "task-2"],
    {
      "task-1": { task: 80, grammar: 60 },
      "task-2": { task: 100, grammar: 80 },
      unrelated: { task: 0 },
    },
    {},
    "percentage",
  );

  assert.deepEqual(stageScores, { task: 90, grammar: 70 });
  assert.equal(calculateStageOverallScore(stageScores, ["task", "grammar"], "percentage"), 80);
  assert.equal(aggregateOverallRubric({
    criterionIds: ["task", "grammar"],
    stageScores: { lesson: stageScores },
    stageRubricScales: { lesson: "percentage" },
  }).totalScore, 80);
});

test("applies answer overrides and rechecks objective correctness without mutating source tasks", () => {
  const stages = [{
    id: "lesson",
    tasks: [{
      id: "task-1",
      studentAnswer: "False",
      studentTranscript: "False",
      modelAnswer: "True",
      isCorrect: false,
      autoCheck: true,
    }],
  }];
  const effectiveStages = applyTaskEvaluationOverrides(stages, { "task-1": "True" });

  assert.equal(effectiveStages[0].tasks[0].studentAnswer, "True");
  assert.equal(effectiveStages[0].tasks[0].isCorrect, true);
  assert.equal(stages[0].tasks[0].studentAnswer, "False");
  assert.equal(stages[0].tasks[0].isCorrect, false);
});

test("keeps same-ID task overrides stage-scoped and ignores ambiguous legacy values", () => {
  const stages = [
    { id: "warm_up", tasks: [{ id: "task-1", prompt: "Warm-up prompt", studentAnswer: "" }] },
    { id: "writing", tasks: [{ id: "task-1", prompt: "Writing prompt", studentAnswer: "" }] },
  ];
  const overrideKey = getEvaluationTaskKey("writing", "task-1");
  const effectiveStages = applyTaskEvaluationOverrides(stages, { [overrideKey]: "Writing response" });

  assert.equal(effectiveStages[0].tasks[0].studentAnswer, "");
  assert.equal(effectiveStages[0].tasks[0].prompt, "Warm-up prompt");
  assert.equal(effectiveStages[1].tasks[0].studentAnswer, "Writing response");
  assert.equal(effectiveStages[1].tasks[0].prompt, "Writing prompt");
  assert.equal(getStageTaskValue(stages, { "task-1": "legacy response" }, "warm_up", "task-1"), undefined);
  assert.equal(stages[1].tasks[0].studentAnswer, "");
  assert.equal(getEvaluationTaskKey("warm-up", "task-1"), getEvaluationTaskKey("warm_up", "task-1"));
});

test("retains legacy task overrides when the task ID is unique across stages", () => {
  const stages = [
    { id: "writing", tasks: [{ id: "writing-task", studentAnswer: "" }] },
  ];
  const effectiveStages = applyTaskEvaluationOverrides(stages, { "writing-task": "Legacy response" });

  assert.equal(effectiveStages[0].tasks[0].studentAnswer, "Legacy response");
});

test("derives rubric tiers from percentage scores at every configured band boundary", () => {
  assert.deepEqual(
    [0, 49, 49.9, 50, 64, 64.9, 65, 74, 74.9, 75, 89, 89.9, 90, 100].map(getRubricTier),
    ["Weak", "Weak", "Weak", "Developing", "Developing", "Developing", "Satisfactory", "Satisfactory", "Satisfactory", "Strong", "Strong", "Strong", "Band-Ready", "Band-Ready"],
  );
  assert.equal(convertRubricScore(4, "standard-5", "percentage"), 80);
});

test("shares row tiers and a one-decimal average for task rubric feedback", () => {
  const summary = calculateRubricFeedbackSummary({
    task: 76,
    coherence: 77,
    lexical: 76,
    ignored: 100,
  }, ["task", "coherence", "lexical", "grammar"], "percentage");

  assert.deepEqual(summary.criterionScores, { task: 76, coherence: 77, lexical: 76 });
  assert.deepEqual(summary.criterionTiers, {
    task: "Strong",
    coherence: "Strong",
    lexical: "Strong",
  });
  assert.equal(summary.averageScore, 76.3);
  assert.equal(summary.overallTier, "Strong");
});

test("normalizes imported duplicate diagnostic markers without changing note content", () => {
  assert.equal(normalizeRubricDiagnosticNote("++ Strength worth keeping"), "Strength worth keeping");
  assert.equal(normalizeRubricDiagnosticNote(" - − Fix the verb tense"), "Fix the verb tense");
  assert.equal(normalizeRubricDiagnosticNote("Use + in the middle"), "Use + in the middle");
});
