import { NextResponse } from "next/server";
import { getPostgresPool, initializeDatabase, logDatabaseError } from "@/lib/db";
import { isTestStudentEmail } from "@/lib/tests/access";
import { getServerSessionUser } from "@/lib/server/session";

export const runtime = "nodejs";

interface AssignedTestStatusRow {
  has_assigned_tests: boolean;
}

export async function GET() {
  const user = await getServerSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to check assigned tests." }, { status: 401 });
  }
  if (user.role !== "student" || !isTestStudentEmail(user.email)) {
    return NextResponse.json({ error: "Assigned Tests are not available for this account." }, { status: 403 });
  }

  try {
    await initializeDatabase();
    const result = await getPostgresPool().query<AssignedTestStatusRow>(
      `SELECT EXISTS (
         SELECT 1
         FROM public.instructor_test_assignments AS assignments
         JOIN public.instructor_tests AS tests ON tests.id = assignments.test_id
         WHERE assignments.student_id = $1::uuid
       ) AS has_assigned_tests`,
      [user.id],
    );
    return NextResponse.json({
      hasAssignedTests: result.rows[0]?.has_assigned_tests === true,
    });
  } catch (error) {
    logDatabaseError("Student assigned test status could not be loaded:", error);
    return NextResponse.json({ error: "Unable to check assigned tests." }, { status: 500 });
  }
}
