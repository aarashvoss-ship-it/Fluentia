import { NextResponse } from "next/server";
import { getPostgresPool, initializeDatabase, logDatabaseError } from "@/lib/db";
import { getServerSessionUser } from "@/lib/server/session";
import { isTestStudentEmail } from "@/lib/tests/access";
import { validateTestDefinition } from "@/lib/tests/validation";
import type { TestDefinition, TestQuestionScore } from "@/types/tests";

export const runtime = "nodejs";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseDefinition(value: unknown): TestDefinition | null {
  const parsed = typeof value === "string" ? JSON.parse(value) as unknown : value;
  const validation = validateTestDefinition(parsed);
  return validation.valid ? validation.definition : null;
}

function objectValue<T>(value: unknown, fallback: T): T {
  return value && typeof value === "object" && !Array.isArray(value) ? value as T : fallback;
}

function stringAnswers(value: unknown): Record<string, string> {
  const answers = objectValue<Record<string, unknown>>(value, {});
  return Object.fromEntries(Object.entries(answers).filter((entry): entry is [string, string] => (
    typeof entry[1] === "string"
  )));
}

export async function GET(request: Request) {
  const user = await getServerSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in to view test results." }, { status: 401 });
  if (user.role !== "student" || !isTestStudentEmail(user.email)) {
    return NextResponse.json({ error: "Test results are not available for this account." }, { status: 403 });
  }
  const attemptId = new URL(request.url).searchParams.get("attemptId")?.trim() || "";
  if (!UUID_PATTERN.test(attemptId)) return NextResponse.json({ error: "Provide a valid test attempt." }, { status: 400 });

  try {
    await initializeDatabase();
    const result = await getPostgresPool().query(
      `SELECT attempts.id::text AS attempt_id, attempts.answers,
              attempts.definition_snapshot, attempts.submitted_at,
              tests.title AS test_title,
              evaluations.question_scores, evaluations.section_scores,
              evaluations.auto_score, evaluations.manual_score,
              evaluations.total_score, evaluations.max_score,
              evaluations.overall_feedback, evaluations.published_at
       FROM public.instructor_test_attempts AS attempts
       JOIN public.instructor_tests AS tests ON tests.id = attempts.test_id
       JOIN public.instructor_test_evaluations AS evaluations
         ON evaluations.attempt_id = attempts.id AND evaluations.status = 'published'
       WHERE attempts.id = $1::uuid
         AND attempts.student_id = $2::uuid
         AND attempts.status = 'submitted'
       LIMIT 1`,
      [attemptId, user.id],
    );
    const row = result.rows[0];
    if (!row) return NextResponse.json({ error: "Published test results were not found." }, { status: 404 });
    const definitionSnapshot = parseDefinition(row.definition_snapshot);
    if (!definitionSnapshot) return NextResponse.json({ error: "The published test data is invalid." }, { status: 500 });
    return NextResponse.json({
      result: {
        attemptId: row.attempt_id,
        testTitle: row.test_title,
        submittedAt: row.submitted_at,
        publishedAt: row.published_at,
        answers: stringAnswers(row.answers),
        definitionSnapshot,
        questionScores: objectValue<Record<string, TestQuestionScore>>(row.question_scores, {}),
        sectionScores: objectValue<Record<string, { score: number; maxScore: number; percentage: number }>>(row.section_scores, {}),
        autoScore: Number(row.auto_score || 0),
        manualScore: Number(row.manual_score || 0),
        totalScore: Number(row.total_score || 0),
        maxScore: Number(row.max_score || 0),
        overallFeedback: typeof row.overall_feedback === "string" ? row.overall_feedback : "",
      },
    });
  } catch (error) {
    logDatabaseError("Student test results could not be loaded:", error);
    return NextResponse.json({ error: "Unable to load test results." }, { status: 500 });
  }
}