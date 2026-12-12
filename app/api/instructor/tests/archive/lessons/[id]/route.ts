import { NextResponse } from "next/server";
import { logDatabaseError } from "@/lib/db";
import { getInstructorTestsContext } from "@/lib/server/instructor-tests";

export const runtime = "nodejs";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface LessonArchiveRow {
  id: string;
  title: string;
  slug: string | null;
  subtitle: string | null;
  module_number: number | null;
  subject: string | null;
  grade: string | null;
  status: string;
  tags: unknown;
  content: unknown;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const context = await getInstructorTestsContext();
  if (!context.ok) {
    return NextResponse.json({ error: context.message }, { status: context.status });
  }

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ error: "The lesson ID is invalid." }, { status: 400 });
  }

  try {
    const result = await context.pool.query<LessonArchiveRow>(
      `SELECT lesson.id::text, lesson.title, lesson.slug, lesson.subtitle,
              lesson.module_number, lesson.subject, lesson.grade, lesson.status,
              lesson.tags, latest.content
       FROM public.lessons AS lesson
       LEFT JOIN LATERAL (
         SELECT versions.content
         FROM public.lesson_versions AS versions
         WHERE versions.lesson_id = lesson.id
         ORDER BY versions.version_number DESC, versions.created_at DESC
         LIMIT 1
       ) AS latest ON true
       WHERE lesson.id = $1::uuid
         AND lesson.instructor_id = $2::uuid
         AND lesson.is_archived IS NOT TRUE`,
      [id, context.userId],
    );
    const lesson = result.rows[0];
    if (!lesson) {
      return NextResponse.json({ error: "Lesson not found or you do not have permission to access it." }, { status: 404 });
    }

    return NextResponse.json({
      lesson: {
        id: lesson.id,
        title: lesson.title,
        slug: lesson.slug,
        subtitle: lesson.subtitle,
        module_number: lesson.module_number,
        subject: lesson.subject,
        grade: lesson.grade,
        status: lesson.status,
        tags: lesson.tags,
        content: lesson.content && typeof lesson.content === "object" ? lesson.content : {},
      },
    });
  } catch (error) {
    logDatabaseError("Instructor lesson JSON archive query failed:", error);
    return NextResponse.json({ error: "Unable to load lesson JSON." }, { status: 500 });
  }
}
