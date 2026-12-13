import { getPostgresPool, initializeDatabase } from "@/lib/db";
import { validateTestDefinition } from "@/lib/tests/validation";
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

function stripAnswerKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripAnswerKeys);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) => {
      const normalizedKey = key.toLowerCase().replace(/[_-]/g, "");
      if ([
        "answer",
        "answerkey",
        "answerkeys",
        "acceptedanswers",
        "correctanswer",
        "correctanswers",
        "modelanswer",
        "modelanswers",
        "rubricanswer",
        "rubricanswers",
        "scoringkey",
        "scoringkeys",
      ].includes(normalizedKey)) return [];
      return [[key, stripAnswerKeys(child)]];
    }),
  );
}

function studentSafeDefinition(value: unknown): TestDefinition {
  return stripAnswerKeys(readDefinition(value)) as TestDefinition;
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
    ...studentSafeDefinition(row.definition),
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
  return row ? studentSafeDefinition(row.definition) : null;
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
  const sectionRemainingSeconds = Object.fromEntries(definition.sections.map((section) => {
    const valueForSection = remaining[section.id];
    const valid = Number.isInteger(valueForSection)
      && (valueForSection as number) >= 0
      && (valueForSection as number) <= section.timeLimitMinutes * 60;
    return [section.id, valid ? valueForSection as number : section.timeLimitMinutes * 60];
  }));
  return { currentSectionIndex, currentQuestionIndex, sectionRemainingSeconds };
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
            attempt.started_at AS attempt_started_at, attempt.updated_at AS attempt_updated_at
     FROM public.instructor_tests AS tests
     JOIN public.instructor_test_assignments AS assignments
       ON assignments.test_id = tests.id
     LEFT JOIN LATERAL (
       SELECT id, status, answers, runner_state, definition_snapshot, started_at, updated_at
       FROM public.instructor_test_attempts
       WHERE test_id = tests.id AND student_id = assignments.student_id AND status = 'in_progress'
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
  const test = studentSafeDefinition(row.attempt_definition_snapshot ?? row.definition);
  if (!row.latest_attempt_id || row.latest_attempt_status !== "in_progress") {
    return { test, attempt: null };
  }
  const rawAnswers = row.attempt_answers && typeof row.attempt_answers === "object" && !Array.isArray(row.attempt_answers)
    ? row.attempt_answers as Record<string, unknown>
    : {};
  const answers = Object.fromEntries(Object.entries(rawAnswers).filter((entry): entry is [string, string] => (
    typeof entry[1] === "string"
  )));
  return {
    test,
    attempt: {
      id: row.latest_attempt_id,
      answers,
      runnerState: readRunnerProgress(row.attempt_runner_state, test),
      startedAt: new Date(row.attempt_started_at).toISOString(),
      updatedAt: new Date(row.attempt_updated_at).toISOString(),
    },
  };
}
