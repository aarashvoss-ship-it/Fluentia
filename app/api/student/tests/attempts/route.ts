import { NextResponse } from "next/server";
import { getPostgresPool, initializeDatabase, logDatabaseError } from "@/lib/db";
import { parseTestAnswers } from "@/lib/tests/answers";
import { validateTestDefinition } from "@/lib/tests/validation";
import { getServerSessionUser } from "@/lib/server/session";
import { autoGradeTest, calculateTestScores } from "@/lib/tests/grading";
import { getStudentSafeTestDefinition } from "@/lib/tests/assignments";
import type { TestDefinition, TestRunnerProgress } from "@/types/tests";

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

function validateRunnerState(value: unknown, definition: TestDefinition): TestRunnerProgress | null {
  if (!isRecord(value)) return null;
  const sectionIndex = value.currentSectionIndex;
  const questionIndex = value.currentQuestionIndex;
  if (!Number.isInteger(sectionIndex) || !Number.isInteger(questionIndex)
    || (sectionIndex as number) < 0 || (sectionIndex as number) >= definition.sections.length) return null;
  const items = definition.sections.flatMap((section) => section.groups.flatMap((group) =>
    group.questions.map((question) => ({ sectionId: section.id, questionId: question.id })),
  ));
  const currentItem = items[questionIndex as number];
  if (!currentItem || currentItem.sectionId !== definition.sections[sectionIndex as number].id) return null;
  if (!isRecord(value.sectionRemainingSeconds)) return null;
  const sectionRemainingSeconds: Record<string, number> = {};
  for (const section of definition.sections) {
    const remaining = value.sectionRemainingSeconds[section.id];
    const expiryBehavior = definition.expiryBehavior
      ?? (definition.freezeOnTimeExpiry === true ? "freeze" : "overtime");
    const minimumRemaining = expiryBehavior === "overtime"
      ? -Math.max(1, Math.ceil(section.timeLimitMinutes * 60 * (definition.overtimeCapRatio ?? 1 / 3)))
      : 0;
    if (!Number.isSafeInteger(remaining)
      || (remaining as number) < minimumRemaining
      || (remaining as number) > section.timeLimitMinutes * 60) return null;
    sectionRemainingSeconds[section.id] = remaining as number;
  }
  const lastActiveAt = value.lastActiveAt;
  if (lastActiveAt !== undefined
    && (typeof lastActiveAt !== "string"
      || !Number.isFinite(Date.parse(lastActiveAt))
      || Date.parse(lastActiveAt) > Date.now() + 30_000)) return null;
  const accumulatedActiveSeconds = value.accumulatedActiveSeconds;
  if (accumulatedActiveSeconds !== undefined
    && (!Number.isSafeInteger(accumulatedActiveSeconds)
      || (accumulatedActiveSeconds as number) < 0)) return null;
  return {
    currentSectionIndex: sectionIndex as number,
    currentQuestionIndex: questionIndex as number,
    sectionRemainingSeconds,
    ...(typeof lastActiveAt === "string" ? { lastActiveAt } : {}),
    ...(typeof accumulatedActiveSeconds === "number" ? { accumulatedActiveSeconds } : {}),
  };
}

export async function POST(request: Request) {
  const user = await getServerSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in to save test attempts." }, { status: 401 });
  if (user.role !== "student") {
    return NextResponse.json({ error: "Test attempts are not available for this account." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Provide valid test attempt details." }, { status: 400 });
  }
  if (!isRecord(body)) return NextResponse.json({ error: "Provide valid test attempt details." }, { status: 400 });

  const testId = typeof body.testId === "string" ? body.testId : "";
  const attemptId = typeof body.attemptId === "string" ? body.attemptId : "";
  const status = body.status;
  if (!UUID_PATTERN.test(testId) || !UUID_PATTERN.test(attemptId)
    || (status !== "in_progress" && status !== "submitted")) {
    return NextResponse.json({ error: "Provide a valid test, attempt, and status." }, { status: 400 });
  }

  try {
    await initializeDatabase();
    const pool = getPostgresPool();
    const assigned = await pool.query<{ definition: unknown }>(
      `SELECT tests.definition
       FROM public.instructor_tests AS tests
       JOIN public.instructor_test_assignments AS assignments
         ON assignments.test_id = tests.id
       WHERE tests.id = $1::uuid AND assignments.student_id = $2::uuid
       LIMIT 1`,
      [testId, user.id],
    );
    if (!assigned.rows[0]) {
      return NextResponse.json({ error: "This test is not assigned to your account." }, { status: 404 });
    }

    const existing = await pool.query<{ definition_snapshot: unknown }>(
      `SELECT definition_snapshot
       FROM public.instructor_test_attempts
       WHERE id = $1::uuid AND test_id = $2::uuid AND student_id = $3::uuid
       LIMIT 1`,
      [attemptId, testId, user.id],
    );
    const snapshot = parseDefinition(existing.rows[0]?.definition_snapshot ?? assigned.rows[0].definition);
    if (!snapshot) {
      logDatabaseError("Assigned test attempt has an invalid definition.", new Error(`Test ${testId} has invalid stored data.`));
      return NextResponse.json({ error: "The assigned test data is invalid." }, { status: 500 });
    }
    const answers = parseTestAnswers(body.answers, snapshot);
    if (!answers) return NextResponse.json({ error: "Answers must use valid question IDs and text or speaking recording values." }, { status: 400 });
    const runnerState = validateRunnerState(body.runnerState, snapshot);
    if (!runnerState) return NextResponse.json({ error: "Provide valid test progress details." }, { status: 400 });

    const result = await pool.query<{
      id: string;
      status: "in_progress" | "submitted";
      answers: unknown;
      definition_snapshot: unknown;
      started_at: Date;
      submitted_at: Date | null;
      updated_at: Date;
    }>(
      `INSERT INTO public.instructor_test_attempts
         (id, test_id, student_id, status, answers, definition_snapshot, runner_state, submitted_at)
       VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::jsonb, $6::jsonb, $7::jsonb,
               CASE WHEN $4 = 'submitted' THEN now() ELSE NULL END)
       ON CONFLICT (id) DO UPDATE SET
         status = CASE
           WHEN public.instructor_test_attempts.status = 'submitted' THEN public.instructor_test_attempts.status
           ELSE EXCLUDED.status
         END,
         answers = CASE
           WHEN public.instructor_test_attempts.status = 'submitted' THEN public.instructor_test_attempts.answers
           ELSE EXCLUDED.answers
         END,
         runner_state = CASE
           WHEN public.instructor_test_attempts.status = 'submitted' THEN public.instructor_test_attempts.runner_state
           ELSE EXCLUDED.runner_state
         END,
         submitted_at = COALESCE(public.instructor_test_attempts.submitted_at, EXCLUDED.submitted_at),
         updated_at = now()
       WHERE public.instructor_test_attempts.test_id = EXCLUDED.test_id
         AND public.instructor_test_attempts.student_id = EXCLUDED.student_id
       RETURNING id::text, status, answers, definition_snapshot, started_at, submitted_at, updated_at`,
      [attemptId, testId, user.id, status, JSON.stringify(answers), JSON.stringify(snapshot), JSON.stringify(runnerState)],
    );
    const attempt = result.rows[0];
    if (!attempt) return NextResponse.json({ error: "This attempt ID is already in use." }, { status: 409 });
    let releasedDefinition: TestDefinition | null = null;
    if (attempt.status === "submitted") {
      const submittedSnapshot = parseDefinition(attempt.definition_snapshot);
      const submittedAnswers = parseTestAnswers(attempt.answers, submittedSnapshot || snapshot);
      if (!submittedSnapshot || !submittedAnswers) {
        return NextResponse.json({ error: "The submitted test data is invalid." }, { status: 500 });
      }
      releasedDefinition = getStudentSafeTestDefinition(submittedSnapshot, true);
      const questionScores = autoGradeTest(submittedSnapshot, submittedAnswers);
      const totals = calculateTestScores(questionScores);
      await pool.query(
        `INSERT INTO public.instructor_test_evaluations
           (attempt_id, test_id, student_id, question_scores, section_scores,
            auto_score, manual_score, total_score, max_score, status)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4::jsonb, $5::jsonb,
                 $6, $7, $8, $9, 'draft')
         ON CONFLICT (attempt_id) DO NOTHING`,
        [
          attempt.id,
          testId,
          user.id,
          JSON.stringify(questionScores),
          JSON.stringify(totals.sectionScores),
          totals.autoScore,
          totals.manualScore,
          totals.totalScore,
          totals.maxScore,
        ],
      );
    }
    return NextResponse.json({
      attempt: {
        id: attempt.id,
        status: attempt.status,
        startedAt: attempt.started_at,
        submittedAt: attempt.submitted_at,
        updatedAt: attempt.updated_at,
      },
      ...(releasedDefinition ? { testDefinition: releasedDefinition } : {}),
    });
  } catch (error) {
    logDatabaseError("Student test attempt save failed:", error);
    return NextResponse.json({ error: "Unable to save this test attempt." }, { status: 500 });
  }
}