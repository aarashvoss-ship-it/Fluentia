import { getPostgresPool, initializeDatabase } from "@/lib/db";
import { parseTestAnswers } from "@/lib/tests/answers";
import { validateTestDefinition } from "@/lib/tests/validation";
import { mergeMissingTestAudioUrls, stripTestDefinitionForStudent } from "@/lib/tests/student-definition";
import type { AssignedTestSummary, ResumableTestAttempt, TestDefinition, TestRunnerProgress } from "@/types/tests";

interface AssignedTestRow {
  definition: unknown;
  latest_attempt_id: string | null;
  latest_attempt_status: "in_progress" | "submitted" | null;
  evaluation_status: "draft" | "published" | null;
}

interface AssignedTestAndAttemptRow extends AssignedTestRow {
  attempt_answers: unknown;
  attempt_runner_state: unknown;
  attempt_definition_snapshot: unknown;
  attempt_started_at: Date | string;
  attempt_submitted_at: Date | string | null;
  attempt_updated_at: Date | string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readDefinition(value: unknown): TestDefinition {
  const parsed = typeof value === "string" ? JSON.parse(value) as unknown : value;
  const validation = validateTestDefinition(parsed);
  if (!validation.valid) {
    throw new Error(`An assigned test has invalid stored data: ${validation.errors.join(" ")}`);
  }
  return validation.definition;
}

export function getStudentSafeTestDefinition(value: unknown, revealTranscript = false): TestDefinition {
  return stripTestDefinitionForStudent(readDefinition(value), revealTranscript) as TestDefinition;
}

export async function getAssignedTestsForStudent(studentId: string): Promise<AssignedTestSummary[]> {
  if (!UUID_PATTERN.test(studentId)) return [];
  await initializeDatabase();
  const result = await getPostgresPool().query<AssignedTestRow>(
      `SELECT tests.definition, attempt.id::text AS latest_attempt_id,
              attempt.status AS latest_attempt_status, evaluation.status AS evaluation_status
     FROM public.instructor_tests AS tests
     JOIN public.instructor_test_assignments AS assignments
       ON assignments.test_id = tests.id
       LEFT JOIN LATERAL (
         SELECT id, status
         FROM public.instructor_test_attempts
         WHERE test_id = tests.id AND student_id = assignments.student_id
         ORDER BY started_at DESC, id DESC
         LIMIT 1
       ) AS attempt ON true
       LEFT JOIN public.instructor_test_evaluations AS evaluation
         ON evaluation.attempt_id = attempt.id
     WHERE assignments.student_id = $1::uuid
     ORDER BY tests.updated_at DESC, tests.title`,
    [studentId],
  );
  return result.rows.map((row): AssignedTestSummary => ({
    ...getStudentSafeTestDefinition(row.definition),
    latestAttemptId: row.latest_attempt_id,
    attemptStatus: row.evaluation_status === "published"
      ? "evaluated"
      : row.latest_attempt_status || "not_started",
  }));
}

export async function getAssignedTestForStudent(
  testId: string,
  studentId: string,
): Promise<TestDefinition | null> {
  if (!UUID_PATTERN.test(testId) || !UUID_PATTERN.test(studentId)) return null;
  await initializeDatabase();
  const result = await getPostgresPool().query<AssignedTestRow>(
    `SELECT tests.definition
     FROM public.instructor_tests AS tests
     JOIN public.instructor_test_assignments AS assignments
       ON assignments.test_id = tests.id
     WHERE tests.id = $1::uuid AND assignments.student_id = $2::uuid
     LIMIT 1`,
    [testId, studentId],
  );
  const row = result.rows[0];
  return row ? getStudentSafeTestDefinition(row.definition) : null;
}

function readRunnerProgress(value: unknown, definition: TestDefinition): TestRunnerProgress {
  const progress = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const rawSectionIndex = progress.currentSectionIndex;
  const currentSectionIndex = Number.isInteger(rawSectionIndex)
    && (rawSectionIndex as number) >= 0
    && (rawSectionIndex as number) < definition.sections.length
    ? rawSectionIndex as number
    : 0;
  const items = definition.sections.flatMap((section) => section.groups.flatMap((group) =>
    group.questions.map((question) => ({ sectionId: section.id, questionId: question.id })),
  ));
  const rawQuestionIndex = progress.currentQuestionIndex;
  const requestedQuestionIndex = Number.isInteger(rawQuestionIndex)
    && (rawQuestionIndex as number) >= 0
    && (rawQuestionIndex as number) < items.length
    ? rawQuestionIndex as number
    : 0;
  const currentQuestionIndex = items[requestedQuestionIndex]?.sectionId === definition.sections[currentSectionIndex].id
    ? requestedQuestionIndex
    : Math.max(0, items.findIndex((item) => item.sectionId === definition.sections[currentSectionIndex].id));
  const remaining = progress.sectionRemainingSeconds && typeof progress.sectionRemainingSeconds === "object"
    && !Array.isArray(progress.sectionRemainingSeconds)
    ? progress.sectionRemainingSeconds as Record<string, unknown>
    : {};
  const expiryBehavior = definition.expiryBehavior
    ?? (definition.freezeOnTimeExpiry === true ? "freeze" : "overtime");
  const sectionRemainingSeconds = Object.fromEntries(definition.sections.map((section) => {
    const valueForSection = remaining[section.id];
    const minimumRemaining = expiryBehavior === "overtime"
      ? -Math.max(1, Math.ceil(section.timeLimitMinutes * 60 * (definition.overtimeCapRatio ?? 1 / 3)))
      : 0;
    const valid = Number.isSafeInteger(valueForSection)
      && (valueForSection as number) >= minimumRemaining
      && (valueForSection as number) <= section.timeLimitMinutes * 60;
    return [section.id, valid ? valueForSection as number : section.timeLimitMinutes * 60];
  }));
  const lastActiveAt = progress.lastActiveAt;
  const validLastActiveAt = typeof lastActiveAt === "string"
    && Number.isFinite(Date.parse(lastActiveAt))
    && Date.parse(lastActiveAt) <= Date.now() + 30_000;
  const accumulatedActiveSeconds = progress.accumulatedActiveSeconds;
  const validAccumulatedActiveSeconds = Number.isSafeInteger(accumulatedActiveSeconds)
    && (accumulatedActiveSeconds as number) >= 0;
  return {
    currentSectionIndex,
    currentQuestionIndex,
    sectionRemainingSeconds,
    ...(validLastActiveAt ? { lastActiveAt: lastActiveAt as string } : {}),
    ...(validAccumulatedActiveSeconds ? { accumulatedActiveSeconds: accumulatedActiveSeconds as number } : {}),
  };
}

export async function getAssignedTestWithResumeForStudent(
  testId: string,
  studentId: string,
): Promise<{ test: TestDefinition; attempt: ResumableTestAttempt | null } | null> {
  if (!UUID_PATTERN.test(testId) || !UUID_PATTERN.test(studentId)) return null;
  await initializeDatabase();
  const result = await getPostgresPool().query<AssignedTestAndAttemptRow>(
    `SELECT tests.definition, attempt.id::text AS latest_attempt_id,
            attempt.status AS latest_attempt_status, evaluation.status AS evaluation_status,
            attempt.answers AS attempt_answers, attempt.runner_state AS attempt_runner_state,
            attempt.definition_snapshot AS attempt_definition_snapshot,
            attempt.started_at AS attempt_started_at, attempt.submitted_at AS attempt_submitted_at,
            attempt.updated_at AS attempt_updated_at
     FROM public.instructor_tests AS tests
     JOIN public.instructor_test_assignments AS assignments
       ON assignments.test_id = tests.id
     LEFT JOIN LATERAL (
      SELECT id, status, answers, runner_state, definition_snapshot, started_at, submitted_at, updated_at
       FROM public.instructor_test_attempts
      WHERE test_id = tests.id AND student_id = assignments.student_id
       ORDER BY started_at DESC, id DESC
       LIMIT 1
     ) AS attempt ON true
     LEFT JOIN public.instructor_test_evaluations AS evaluation
       ON evaluation.attempt_id = attempt.id
     WHERE tests.id = $1::uuid AND assignments.student_id = $2::uuid
     LIMIT 1`,
    [testId, studentId],
  );
  const row = result.rows[0];
  if (!row) return null;
  const isSubmitted = row.latest_attempt_status === "submitted";
  const snapshot = row.attempt_definition_snapshot ?? row.definition;
  const definition = !isSubmitted
    ? mergeMissingTestAudioUrls(readDefinition(snapshot), readDefinition(row.definition))
    : snapshot;
  const test = getStudentSafeTestDefinition(definition, isSubmitted);
  if (!row.latest_attempt_id || (row.latest_attempt_status !== "in_progress" && !isSubmitted)) {
    return { test, attempt: null };
  }
  const answers = parseTestAnswers(row.attempt_answers, test) || {};
  return {
    test,
    attempt: {
      id: row.latest_attempt_id,
      answers,
      runnerState: readRunnerProgress(row.attempt_runner_state, test),
      status: isSubmitted ? "submitted" : "in_progress",
      startedAt: new Date(row.attempt_started_at).toISOString(),
      ...(row.attempt_submitted_at ? { submittedAt: new Date(row.attempt_submitted_at).toISOString() } : {}),
      updatedAt: new Date(row.attempt_updated_at).toISOString(),
    },
  };
}
