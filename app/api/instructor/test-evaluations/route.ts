import { NextResponse } from "next/server";
import { getInstructorTestsContext } from "@/lib/server/instructor-tests";
import { autoGradeTest, calculateTestScores } from "@/lib/tests/grading";
import { parseTestAnswers } from "@/lib/tests/answers";
import { validateTestDefinition } from "@/lib/tests/validation";
import { logDatabaseError } from "@/lib/db";
import type { TestAnswers, TestDefinition, TestQuestionScore } from "@/types/tests";

export const runtime = "nodejs";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function parseDefinition(value: unknown): TestDefinition | null {
  const parsed = typeof value === "string" ? JSON.parse(value) as unknown : value;
  const validation = validateTestDefinition(parsed);
  return validation.valid ? validation.definition : null;
}

function questionScoresFrom(value: unknown): Record<string, TestQuestionScore> {
  if (!isRecord(value)) return {};
  return value as Record<string, TestQuestionScore>;
}

function nullableScore(value: unknown): number | null | undefined {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) return undefined;
  return value;
}

function mergeQuestionScores(
  defaults: Record<string, TestQuestionScore>,
  existingValue: unknown,
  updates: Record<string, unknown>,
): Record<string, TestQuestionScore> | null {
  if (Object.keys(updates).some((questionId) => !defaults[questionId])) return null;
  const existing = questionScoresFrom(existingValue);
  const merged: Record<string, TestQuestionScore> = {};
  for (const [questionId, base] of Object.entries(defaults)) {
    const previousValue: unknown = existing[questionId];
    const previous: Record<string, unknown> = isRecord(previousValue) ? previousValue : {};
    const update = updates[questionId] === undefined
      ? {}
      : isRecord(updates[questionId]) ? updates[questionId] as Record<string, unknown> : null;
    if (update === null) return null;
    const manualScore = update.manualScore === undefined
      ? nullableScore(previous.manualScore)
      : nullableScore(update.manualScore);
    const scoreOverride = update.scoreOverride === undefined
      ? nullableScore(previous.scoreOverride)
      : nullableScore(update.scoreOverride);
    const feedback = update.feedback === undefined ? previous.feedback : update.feedback;
    if (manualScore === undefined || scoreOverride === undefined
      || (feedback !== undefined && (typeof feedback !== "string" || feedback.length > 5000))) return null;
    merged[questionId] = {
      ...base,
      manualScore: base.manualRequired ? manualScore : null,
      scoreOverride: base.manualRequired ? null : scoreOverride,
      feedback: typeof feedback === "string" ? feedback : "",
    };
  }
  return merged;
}

function evaluationPayload(row: Record<string, unknown>, definition: TestDefinition, answers: TestAnswers) {
  const questionScores = questionScoresFrom(row.question_scores);
  const resolvedQuestionScores = Object.keys(questionScores).length
    ? questionScores
    : autoGradeTest(definition, answers);
  const totals = calculateTestScores(resolvedQuestionScores);
  return {
    questionScores: resolvedQuestionScores,
    sectionScores: isRecord(row.section_scores) ? row.section_scores : totals.sectionScores,
    autoScore: Number(row.auto_score ?? totals.autoScore),
    manualScore: Number(row.manual_score ?? totals.manualScore),
    totalScore: Number(row.total_score ?? totals.totalScore),
    maxScore: Number(row.max_score ?? totals.maxScore),
    overallFeedback: typeof row.overall_feedback === "string" ? row.overall_feedback : "",
    status: row.status === "archived" || row.archived_at
      ? "archived"
      : row.status === "published" || row.published_at
        ? "published"
        : "draft",
    archivedAt: row.archived_at || null,
    archivedBy: row.archived_by || null,
    publishedAt: row.published_at || null,
    evaluatedBy: row.evaluated_by || null,
    complete: totals.complete,
  };
}

export async function GET() {
  const context = await getInstructorTestsContext();
  if (!context.ok) return NextResponse.json({ error: context.message }, { status: context.status });
  try {
    const result = await context.pool.query(
      `SELECT attempts.id::text AS attempt_id, attempts.test_id::text,
              attempts.student_id::text, attempts.answers, attempts.definition_snapshot,
              attempts.submitted_at, tests.title AS test_title,
              evaluations.question_scores, evaluations.section_scores,
              evaluations.auto_score, evaluations.manual_score, evaluations.total_score,
              evaluations.max_score, evaluations.overall_feedback, evaluations.status,
              evaluations.evaluated_by::text, evaluations.published_at,
              evaluations.archived_at, evaluations.archived_by::text
       FROM public.instructor_test_attempts AS attempts
       JOIN public.instructor_tests AS tests ON tests.id = attempts.test_id
       LEFT JOIN public.instructor_test_evaluations AS evaluations
         ON evaluations.attempt_id = attempts.id
       WHERE attempts.status = 'submitted'
         AND ($1::text = 'admin' OR tests.created_by = $2::uuid)
       ORDER BY attempts.submitted_at DESC NULLS LAST, tests.title`,
      [context.isAdmin ? "admin" : "instructor", context.userId],
    );
    const attempts = result.rows.flatMap((row) => {
      const definition = parseDefinition(row.definition_snapshot);
      if (!definition) return [];
      const answers = parseTestAnswers(row.answers, definition) || {};
      return [{
        id: row.attempt_id,
        testId: row.test_id,
        studentId: row.student_id,
        testTitle: row.test_title,
        answers,
        definitionSnapshot: definition,
        submittedAt: row.submitted_at,
        evaluation: evaluationPayload(row, definition, answers),
      }];
    });
    return NextResponse.json({ attempts });
  } catch (error) {
    logDatabaseError("Instructor test evaluations could not be loaded:", error);
    return NextResponse.json({ error: "Unable to load test evaluations." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const context = await getInstructorTestsContext();
  if (!context.ok) return NextResponse.json({ error: context.message }, { status: context.status });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Provide a valid test evaluation." }, { status: 400 });
  }
  if (!isRecord(body)) return NextResponse.json({ error: "Provide a valid test evaluation." }, { status: 400 });
  const attemptId = typeof body.attemptId === "string" ? body.attemptId : "";
  const status = body.status;
  const overallFeedback = body.overallFeedback;
  const updates = body.questionScores;
  if (!UUID_PATTERN.test(attemptId) || (status !== "draft" && status !== "published")
    || typeof overallFeedback !== "string" || overallFeedback.length > 20_000 || !isRecord(updates)) {
    return NextResponse.json({ error: "Provide valid evaluation details." }, { status: 400 });
  }

  try {
    const rowResult = await context.pool.query<{
      test_id: string;
      student_id: string;
      status: string;
      answers: unknown;
      definition_snapshot: unknown;
      stored_question_scores: unknown;
    }>(
      `SELECT attempts.test_id::text, attempts.student_id::text, attempts.status,
              attempts.answers, attempts.definition_snapshot,
              evaluations.question_scores AS stored_question_scores
       FROM public.instructor_test_attempts AS attempts
       JOIN public.instructor_tests AS tests ON tests.id = attempts.test_id
       LEFT JOIN public.instructor_test_evaluations AS evaluations
         ON evaluations.attempt_id = attempts.id
       WHERE attempts.id = $1::uuid
         AND ($2::text = 'admin' OR tests.created_by = $3::uuid)
       LIMIT 1`,
      [attemptId, context.isAdmin ? "admin" : "instructor", context.userId],
    );
    const attempt = rowResult.rows[0];
    if (!attempt) return NextResponse.json({ error: "Test attempt not found." }, { status: 404 });
    if (attempt.status !== "submitted") {
      return NextResponse.json({ error: "Only submitted test attempts can be evaluated." }, { status: 409 });
    }
    const definition = parseDefinition(attempt.definition_snapshot);
    if (!definition) return NextResponse.json({ error: "The submitted test definition is invalid." }, { status: 500 });
    const answers = parseTestAnswers(attempt.answers, definition);
    if (!answers) return NextResponse.json({ error: "The submitted test answers are invalid." }, { status: 500 });
    const defaults = autoGradeTest(definition, answers);
    const questionScores = mergeQuestionScores(defaults, attempt.stored_question_scores, updates);
    if (!questionScores) {
      return NextResponse.json({ error: "Question scores must use valid question IDs, scores from 0 to 100, and text feedback." }, { status: 400 });
    }
    const totals = calculateTestScores(questionScores);
    if (status === "published" && !totals.complete) {
      return NextResponse.json({ error: "Score every manual-review question before publishing results." }, { status: 400 });
    }
    const saved = await context.pool.query(
      `INSERT INTO public.instructor_test_evaluations
         (attempt_id, test_id, student_id, question_scores, section_scores,
          auto_score, manual_score, total_score, max_score, overall_feedback,
          status, evaluated_by, published_at, updated_at)
       VALUES ($1::uuid, $2::uuid, $3::uuid, $4::jsonb, $5::jsonb,
               $6, $7, $8, $9, $10, $11, $12::uuid,
               CASE WHEN $11 = 'published' THEN now() ELSE NULL END, now())
       ON CONFLICT (attempt_id) DO UPDATE SET
         question_scores = EXCLUDED.question_scores,
         section_scores = EXCLUDED.section_scores,
         auto_score = EXCLUDED.auto_score,
         manual_score = EXCLUDED.manual_score,
         total_score = EXCLUDED.total_score,
         max_score = EXCLUDED.max_score,
         overall_feedback = EXCLUDED.overall_feedback,
         status = CASE
           WHEN instructor_test_evaluations.status = 'archived' AND EXCLUDED.status = 'draft'
             THEN 'archived'
           ELSE EXCLUDED.status
         END,
         evaluated_by = EXCLUDED.evaluated_by,
         archived_at = CASE
           WHEN instructor_test_evaluations.status = 'archived' AND EXCLUDED.status = 'draft'
             THEN instructor_test_evaluations.archived_at
           ELSE NULL
         END,
         archived_by = CASE
           WHEN instructor_test_evaluations.status = 'archived' AND EXCLUDED.status = 'draft'
             THEN instructor_test_evaluations.archived_by
           ELSE NULL
         END,
         published_at = CASE
           WHEN EXCLUDED.status = 'published' THEN EXCLUDED.published_at
           WHEN instructor_test_evaluations.status = 'archived' AND EXCLUDED.status = 'draft'
             THEN instructor_test_evaluations.published_at
           ELSE NULL
         END,
         updated_at = now()
       RETURNING question_scores, section_scores, auto_score, manual_score,
                 total_score, max_score, overall_feedback, status, evaluated_by,
                 archived_at, archived_by, published_at`,
      [
        attemptId,
        attempt.test_id,
        attempt.student_id,
        JSON.stringify(questionScores),
        JSON.stringify(totals.sectionScores),
        totals.autoScore,
        totals.manualScore,
        totals.totalScore,
        totals.maxScore,
        overallFeedback,
        status,
        context.userId,
      ],
    );
    return NextResponse.json({ evaluation: evaluationPayload(saved.rows[0], definition, answers) });
  } catch (error) {
    logDatabaseError("Instructor test evaluation save failed:", error);
    return NextResponse.json({ error: "Unable to save this test evaluation." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const context = await getInstructorTestsContext();
  if (!context.ok) return NextResponse.json({ error: context.message }, { status: context.status });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Provide a valid test evaluation archive action." }, { status: 400 });
  }
  if (!isRecord(body)) return NextResponse.json({ error: "Provide a valid test evaluation archive action." }, { status: 400 });
  const attemptId = typeof body.attemptId === "string" ? body.attemptId : "";
  const status = body.status;
  if (!UUID_PATTERN.test(attemptId) || (status !== "published" && status !== "archived")) {
    return NextResponse.json({ error: "Provide a test attempt identifier and valid evaluation status." }, { status: 400 });
  }

  try {
    const currentResult = await context.pool.query<{ status: string }>(
      `SELECT evaluations.status
       FROM public.instructor_test_evaluations AS evaluations
       JOIN public.instructor_tests AS tests ON tests.id = evaluations.test_id
       WHERE evaluations.attempt_id = $1::uuid
         AND ($2::boolean OR tests.created_by = $3::uuid)`,
      [attemptId, context.isAdmin, context.userId],
    );
    const current = currentResult.rows[0];
    if (!current) return NextResponse.json({ error: "Test evaluation not found." }, { status: 404 });
    if ((status === "archived" && current.status !== "published")
      || (status === "published" && current.status !== "archived" && current.status !== "published")) {
      return NextResponse.json({ error: "Only published test evaluations can be archived, and only archived evaluations can be restored." }, { status: 409 });
    }
    if (current.status === status) return NextResponse.json({ status });

    const updated = await context.pool.query(
      `UPDATE public.instructor_test_evaluations AS evaluations
       SET status = $2,
           archived_at = CASE WHEN $2 = 'archived' THEN now() ELSE NULL END,
           archived_by = CASE WHEN $2 = 'archived' THEN $3::uuid ELSE NULL END,
           updated_at = now()
       FROM public.instructor_tests AS tests
       WHERE evaluations.attempt_id = $1::uuid
         AND evaluations.test_id = tests.id
         AND evaluations.status = $5
         AND ($4::boolean OR tests.created_by = $3::uuid)`,
      [attemptId, status, context.userId, context.isAdmin, current.status],
    );
    if (!updated.rowCount) {
      return NextResponse.json({ error: "The test evaluation status changed. Reload before trying again." }, { status: 409 });
    }
    return NextResponse.json({ status });
  } catch (error) {
    logDatabaseError("Instructor test evaluation archive update failed:", error);
    return NextResponse.json({ error: "Unable to update this test evaluation status." }, { status: 500 });
  }
}