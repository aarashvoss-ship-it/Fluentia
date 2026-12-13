import { getPostgresPool, initializeDatabase } from "@/lib/db";
import { validateTestDefinition } from "@/lib/tests/validation";
import type { TestDefinition } from "@/types/tests";

interface AssignedTestRow {
  definition: unknown;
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

export async function getAssignedTestsForStudent(studentId: string): Promise<TestDefinition[]> {
  if (!UUID_PATTERN.test(studentId)) return [];
  await initializeDatabase();
  const result = await getPostgresPool().query<AssignedTestRow>(
    `SELECT tests.definition
     FROM public.instructor_tests AS tests
     JOIN public.instructor_test_assignments AS assignments
       ON assignments.test_id = tests.id
     WHERE assignments.student_id = $1::uuid
     ORDER BY tests.updated_at DESC, tests.title`,
    [studentId],
  );
  return result.rows.map((row) => studentSafeDefinition(row.definition));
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
