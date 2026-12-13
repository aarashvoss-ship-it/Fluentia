import { NextResponse } from "next/server";
import { getPostgresPool, initializeDatabase, logDatabaseError } from "@/lib/db";
import { isTestStudentEmail } from "@/lib/tests/access";
import { validateTestDefinition } from "@/lib/tests/validation";
import { getServerSessionUser } from "@/lib/server/session";
import type { TestDefinition } from "@/types/tests";

export const runtime = "nodejs";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_ANSWER_LENGTH = 100_000;
const MAX_ANSWERS_LENGTH = 500_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function parseDefinition(value: unknown): TestDefinition | null {
  const parsed = typeof value === "string" ? JSON.parse(value) as unknown : value;
  const validation = validateTestDefinition(parsed);
  return validation.valid ? validation.definition : null;
}

function questionIds(definition: TestDefinition) {
  return new Set(definition.sections.flatMap((section) =>
    section.groups.flatMap((group) => group.questions.map((question) => question.id)),
  ));
}

function validateAnswers(value: unknown, definition: TestDefinition): Record<string, string> | null {
  if (!isRecord(value)) return null;
  const ids = questionIds(definition);
  const entries = Object.entries(value);
  if (entries.length > ids.size) return null;
  let totalLength = 0;
  for (const [questionId, answer] of entries) {
    if (!ids.has(questionId) || typeof answer !== "string" || answer.length > MAX_ANSWER_LENGTH) return null;
    totalLength += answer.length;
    if (totalLength > MAX_ANSWERS_LENGTH) return null;
  }
  return value as Record<string, string>;
}

export async function POST(request: Request) {
  const user = await getServerSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in to save test attempts." }, { status: 401 });
  if (user.role !== "student" || !isTestStudentEmail(user.email)) {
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
    const answers = validateAnswers(body.answers, snapshot);
    if (!answers) return NextResponse.json({ error: "Answers must use valid question IDs and text values." }, { status: 400 });

    const result = await pool.query<{
      id: string;
      status: "in_progress" | "submitted";
      started_at: Date;
      submitted_at: Date | null;
      updated_at: Date;
    }>(
      `INSERT INTO public.instructor_test_attempts
         (id, test_id, student_id, status, answers, definition_snapshot, submitted_at)
       VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::jsonb, $6::jsonb,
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
         submitted_at = COALESCE(public.instructor_test_attempts.submitted_at, EXCLUDED.submitted_at),
         updated_at = now()
       WHERE public.instructor_test_attempts.test_id = EXCLUDED.test_id
         AND public.instructor_test_attempts.student_id = EXCLUDED.student_id
       RETURNING id::text, status, started_at, submitted_at, updated_at`,
      [attemptId, testId, user.id, status, JSON.stringify(answers), JSON.stringify(snapshot)],
    );
    const attempt = result.rows[0];
    if (!attempt) return NextResponse.json({ error: "This attempt ID is already in use." }, { status: 409 });
    return NextResponse.json({
      attempt: {
        id: attempt.id,
        status: attempt.status,
        startedAt: attempt.started_at,
        submittedAt: attempt.submitted_at,
        updatedAt: attempt.updated_at,
      },
    });
  } catch (error) {
    logDatabaseError("Student test attempt save failed:", error);
    return NextResponse.json({ error: "Unable to save this test attempt." }, { status: 500 });
  }
}