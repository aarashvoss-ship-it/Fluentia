import { NextResponse } from "next/server";
import { getPostgresPool, initializeDatabase, logDatabaseError } from "@/lib/db";
import { getServerSessionUser } from "@/lib/server/session";
import { assignUnownedSampleLesson } from "@/lib/server/sample-lesson";
import { normalizeSubmissionAnswers } from "@/lib/submission-answers";

export const runtime = "nodejs";

export async function GET() {
  const user = await getServerSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in to load the instructor dashboard." }, { status: 401 });
  if (user.role !== "instructor" && user.role !== "admin") {
    return NextResponse.json({ error: "Only instructors can load this dashboard." }, { status: 403 });
  }

  try {
    await initializeDatabase();
    const pool = getPostgresPool();
    if (user.role === "instructor") {
      await assignUnownedSampleLesson(pool, user.id);
    }
    const [submissionResult, lessonCountResult, archiveResult] = await Promise.all([
      pool.query(
        `SELECT submissions.id, submissions.lesson_id, submissions.student_id,
               submissions.status, submissions.submitted_at, submissions.answers,
               submissions.allow_resubmission,
               CASE
                 WHEN feedback.status = 'archived' THEN 'archived'
                 WHEN feedback.status = 'published' OR feedback.is_published THEN 'published'
                 ELSE 'pending'
               END AS evaluation_status,
               feedback.total_score AS evaluation_score,
               feedback.archived_at AS evaluation_archived_at
         FROM public.submissions AS submissions
         JOIN public.lessons AS lessons ON lessons.id = submissions.lesson_id
         LEFT JOIN public.instructor_feedback AS feedback
           ON feedback.lesson_id = submissions.lesson_id
          AND feedback.student_id = submissions.student_id
         WHERE submissions.status IN ('submitted', 'pending_evaluation', 'completed', 'reviewed', 'evaluated')
           AND ($1::text = 'admin' OR lessons.instructor_id = $2::uuid)
         ORDER BY submissions.submitted_at DESC`,
        [user.role, user.id],
      ),
      pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE status = 'published' OR is_published = true)::int AS published_count,
           COUNT(*) FILTER (WHERE status = 'draft' AND is_published = false)::int AS draft_count
         FROM public.lessons
         WHERE ($1::text = 'admin' OR instructor_id = $2::uuid)`,
        [user.role, user.id],
      ),
      pool.query(
        `SELECT submissions.id::text AS submission_id,
                submissions.student_id::text AS student_id,
                lessons.id::text AS assignment_id,
                lessons.title,
                submissions.submitted_at,
                feedback.status,
                'lesson'::text AS assignment_type,
                score_summary.average_score,
                NULL::numeric AS max_score,
                feedback.archived_at
         FROM public.instructor_feedback AS feedback
         JOIN public.lessons AS lessons ON lessons.id = feedback.lesson_id
         JOIN LATERAL (
           SELECT id, submitted_at
           FROM public.submissions
           WHERE lesson_id = feedback.lesson_id AND student_id = feedback.student_id
           ORDER BY submitted_at DESC LIMIT 1
         ) AS submissions ON true
         LEFT JOIN LATERAL (
           SELECT ROUND(AVG((item.value)::numeric * 20), 1) AS average_score
           FROM jsonb_each_text(COALESCE(feedback.scores, '{}'::jsonb)) AS item
           WHERE item.key IN ('task', 'coherence', 'lexical', 'grammar')
             AND item.value ~ '^-?[0-9]+([.][0-9]+)?$'
         ) AS score_summary ON true
         WHERE feedback.status IN ('published', 'archived')
           AND ($1::text = 'admin' OR lessons.instructor_id = $2::uuid)

         UNION ALL

         SELECT attempts.id::text AS submission_id,
                attempts.student_id::text AS student_id,
                tests.id::text AS assignment_id,
                tests.title,
                attempts.submitted_at,
                evaluations.status,
                'test'::text AS assignment_type,
                CASE WHEN evaluations.max_score > 0
                  THEN ROUND(evaluations.total_score / evaluations.max_score * 100, 1)
                  ELSE NULL
                END AS average_score,
                100::numeric AS max_score,
                evaluations.archived_at
         FROM public.instructor_test_evaluations AS evaluations
         JOIN public.instructor_test_attempts AS attempts ON attempts.id = evaluations.attempt_id
         JOIN public.instructor_tests AS tests ON tests.id = evaluations.test_id
         WHERE evaluations.status IN ('published', 'archived')
           AND ($1::text = 'admin' OR tests.created_by = $2::uuid)
         ORDER BY submitted_at DESC NULLS LAST`,
        [user.role, user.id],
      ),
    ]);
    return NextResponse.json({
      submissions: submissionResult.rows.map((submission) => ({
        ...submission,
        answers: normalizeSubmissionAnswers(submission.answers, `GET /api/instructor/summary submission ${submission.id}`),
      })),
      evaluationArchive: archiveResult.rows,
      publishedLessonCount: lessonCountResult.rows[0]?.published_count ?? 0,
      draftLessonCount: lessonCountResult.rows[0]?.draft_count ?? 0,
    });
  } catch (error) {
    logDatabaseError("PostgreSQL instructor dashboard summary failed:", error);
    return NextResponse.json({ error: "Unable to load the instructor dashboard summary." }, { status: 500 });
  }
}
