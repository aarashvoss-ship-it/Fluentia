import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { logDatabaseError } from "@/lib/db";
import { getInstructorTestsContext } from "@/lib/server/instructor-tests";
import { validateTestDefinition } from "@/lib/tests/validation";
import type { InstructorTestRecord } from "@/types/tests";

export const runtime = "nodejs";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface InstructorTestRow {
  id: string;
  definition: unknown;
  assigned_student_ids: string[];
  created_at: Date | string;
  updated_at: Date | string;
}

function parseAssignedStudentIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.some((id) => typeof id !== "string" || !UUID_PATTERN.test(id))) {
    return null;
  }
  const ids = value.filter((id): id is string => typeof id === "string");
  return [...new Set(ids)];
}

function makeRecord(row: InstructorTestRow): InstructorTestRecord {
  const validation = validateTestDefinition(row.definition);
  if (!validation.valid) {
    throw new Error(`Stored test ${row.id} is invalid: ${validation.errors.join(" ")}`);
  }
  return {
    ...validation.definition,
    id: row.id,
    assignedStudentIds: row.assigned_student_ids || [],
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

async function validateStudents(client: PoolClient, studentIds: string[]) {
  if (studentIds.length === 0) return true;
  const result = await client.query(
    `SELECT users.id::text AS id
     FROM public.users AS users
     LEFT JOIN public.profiles AS profiles ON profiles.id = users.id
     WHERE users.id = ANY($1::uuid[])
       AND COALESCE(profiles.role, 'student') = 'student'`,
    [studentIds],
  );
  return result.rows.length === studentIds.length;
}

async function replaceAssignments(
  client: PoolClient,
  testId: string,
  instructorId: string,
  studentIds: string[],
) {
  await client.query(
    "DELETE FROM public.instructor_test_assignments WHERE test_id = $1::uuid",
    [testId],
  );
  if (studentIds.length === 0) return;
  await client.query(
    `INSERT INTO public.instructor_test_assignments (test_id, student_id, assigned_by)
     SELECT $1::uuid, assignment.student_id, $3::uuid
     FROM unnest($2::uuid[]) AS assignment(student_id)`,
    [testId, studentIds, instructorId],
  );
}

async function parseRequest(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { error: "Provide a valid JSON request body." };
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "The request body must be a JSON object." };
  }
  const payload = body as Record<string, unknown>;
  const validation = validateTestDefinition(payload.definition);
  if (!validation.valid) {
    return { error: validation.errors.join(" ") };
  }
  const assignedStudentIds = parseAssignedStudentIds(payload.assignedStudentIds);
  if (!assignedStudentIds) {
    return { error: "Assigned students must be a list of valid student IDs." };
  }
  return { definition: validation.definition, assignedStudentIds };
}

export async function GET() {
  const context = await getInstructorTestsContext();
  if (!context.ok) {
    return NextResponse.json({ error: context.message }, { status: context.status });
  }

  try {
    const result = await context.pool.query<InstructorTestRow>(
      `SELECT tests.id::text, tests.definition,
              COALESCE(
                array_agg(assignments.student_id::text)
                  FILTER (WHERE assignments.student_id IS NOT NULL),
                ARRAY[]::text[]
              ) AS assigned_student_ids,
              tests.created_at, tests.updated_at
       FROM public.instructor_tests AS tests
       LEFT JOIN public.instructor_test_assignments AS assignments
         ON assignments.test_id = tests.id
       WHERE tests.created_by = $1::uuid
       GROUP BY tests.id
       ORDER BY tests.updated_at DESC, tests.title`,
      [context.userId],
    );
    return NextResponse.json({ tests: result.rows.map(makeRecord) });
  } catch (error) {
    logDatabaseError("Instructor test list query failed:", error);
    return NextResponse.json({ error: "Unable to load instructor tests." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const context = await getInstructorTestsContext();
  if (!context.ok) {
    return NextResponse.json({ error: context.message }, { status: context.status });
  }
  const payload = await parseRequest(request);
  if ("error" in payload) {
    return NextResponse.json({ error: payload.error }, { status: 400 });
  }

  const id = randomUUID();
  const definition = { ...payload.definition, id };
  const client = await context.pool.connect();
  try {
    await client.query("BEGIN");
    if (!await validateStudents(client, payload.assignedStudentIds)) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "One or more selected students could not be verified." }, { status: 400 });
    }
    await client.query(
      `INSERT INTO public.instructor_tests
         (id, created_by, exam_family, track, title, description, duration_minutes, definition)
       VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8::jsonb)`,
      [
        id,
        context.userId,
        definition.examFamily,
        definition.track,
        definition.title,
        definition.description,
        definition.timeLimits.totalMinutes,
        JSON.stringify(definition),
      ],
    );
    await replaceAssignments(client, id, context.userId, payload.assignedStudentIds);
    await client.query("COMMIT");
    return NextResponse.json({ id }, { status: 201 });
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      logDatabaseError("Instructor test creation rollback failed:", rollbackError);
    }
    logDatabaseError("Instructor test creation failed:", error);
    return NextResponse.json({ error: "Unable to save the test. Please try again." }, { status: 500 });
  } finally {
    client.release();
  }
}

export async function PUT(request: Request) {
  const context = await getInstructorTestsContext();
  if (!context.ok) {
    return NextResponse.json({ error: context.message }, { status: context.status });
  }
  const payload = await parseRequest(request);
  if ("error" in payload) {
    return NextResponse.json({ error: payload.error }, { status: 400 });
  }
  const id = payload.definition.id;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ error: "The test ID is invalid." }, { status: 400 });
  }

  const client = await context.pool.connect();
  try {
    await client.query("BEGIN");
    if (!await validateStudents(client, payload.assignedStudentIds)) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "One or more selected students could not be verified." }, { status: 400 });
    }
    const updated = await client.query(
      `UPDATE public.instructor_tests
       SET exam_family = $3, track = $4, title = $5, description = $6,
           duration_minutes = $7, definition = $8::jsonb, updated_at = now()
       WHERE id = $1::uuid AND created_by = $2::uuid`,
      [
        id,
        context.userId,
        payload.definition.examFamily,
        payload.definition.track,
        payload.definition.title,
        payload.definition.description,
        payload.definition.timeLimits.totalMinutes,
        JSON.stringify({ ...payload.definition, id }),
      ],
    );
    if (updated.rowCount === 0) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Test not found or you do not have permission to edit it." }, { status: 404 });
    }
    await replaceAssignments(client, id, context.userId, payload.assignedStudentIds);
    await client.query("COMMIT");
    return NextResponse.json({ saved: true });
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      logDatabaseError("Instructor test update rollback failed:", rollbackError);
    }
    logDatabaseError("Instructor test update failed:", error);
    return NextResponse.json({ error: "Unable to update the test. Please try again." }, { status: 500 });
  } finally {
    client.release();
  }
}

export async function DELETE(request: Request) {
  const context = await getInstructorTestsContext();
  if (!context.ok) {
    return NextResponse.json({ error: context.message }, { status: context.status });
  }

  const id = new URL(request.url).searchParams.get("id")?.trim() || "";
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ error: "The test ID is invalid." }, { status: 400 });
  }

  try {
    const deleted = await context.pool.query(
      `DELETE FROM public.instructor_tests
       WHERE id = $1::uuid AND created_by = $2::uuid`,
      [id, context.userId],
    );
    if (deleted.rowCount === 0) {
      return NextResponse.json({ error: "Test not found or you do not have permission to delete it." }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (error) {
    logDatabaseError("Instructor test deletion failed:", error);
    return NextResponse.json({ error: "Unable to delete the test and its related records. Please try again." }, { status: 500 });
  }
}
