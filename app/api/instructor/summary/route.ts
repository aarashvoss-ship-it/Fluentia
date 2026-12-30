import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { QueryResult } from "pg";
import { getPostgresPool, initializeDatabase } from "@/lib/db";
import { getServerSessionUser } from "@/lib/server/session";
import { assignUnownedSampleLesson } from "@/lib/server/sample-lesson";
import { normalizeSubmissionAnswers } from "@/lib/submission-answers";

export const runtime = "nodejs";

const SUBMITTED_ASSIGNMENT_STATUSES = "'submitted', 'pending_evaluation', 'completed', 'reviewed', 'evaluated'";
const NON_REVIEWABLE_SUBMISSION_STATUSES = "'draft', 'not_started', 'in_progress'";
const REVIEWABLE_SUBMISSION_STATUS_SET = new Set([
  "submitted",
  "pending_evaluation",
  "completed",
  "reviewed",
  "evaluated",
]);

function databaseErrorCode(error: unknown): string | undefined {
  return error && typeof error === "object" && "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function normalizeSubmissionStatus(value: unknown): string {
  return typeof value === "string" && REVIEWABLE_SUBMISSION_STATUS_SET.has(value)
    ? value
    : "pending_evaluation";
}

interface SummaryWarning {
  step: string;
  errorId: string;
}

function logSummaryFailure(step: string, error: unknown, warnings: SummaryWarning[]): SummaryWarning {
  const errorId = randomUUID();
  const code = databaseErrorCode(error) || null;
  const rawMessage = error instanceof Error ? error.message : String(error);
  const message = rawMessage
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, "[REDACTED_DATABASE_URL]")
    .replace(/\b(password|secret|token|api[_-]?key)\b\s*[:=]\s*(['"]?)[^\s,;]+/gi, "$1=[REDACTED]")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 500);
  const warning = { step, errorId };
  console.error("Instructor summary section failed.", { errorId, step, code, message });
  warnings.push(warning);
  return warning;
}

async function captureSummarySection<T>(
  step: string,
  fallback: T,
  work: () => Promise<T>,
  warnings: SummaryWarning[],
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    logSummaryFailure(step, error, warnings);
    return fallback;
  }
}

function normalizeArchiveRows(rows: unknown, step: string, warnings: SummaryWarning[]) {
  const rawRows = Array.isArray(rows) ? rows : [];
  const archiveRows = rawRows.filter((row): row is Record<string, unknown> => (
    isRecord(row)
    && typeof row.submission_id === "string"
    && typeof row.student_id === "string"
    && typeof row.assignment_id === "string"
    && typeof row.title === "string"
    && (row.status === "published" || row.status === "archived")
    && (row.assignment_type === "lesson" || row.assignment_type === "test")
  ));
  if (!Array.isArray(rows) || archiveRows.length !== rawRows.length) {
    logSummaryFailure(`${step} row shape`, new Error("Archive query returned unexpected row data."), warnings);
  }
  return archiveRows;
}

async function loadSubmissionSummary(
  pool: ReturnType<typeof getPostgresPool>,
  role: string,
  userId: string,
  warnings: SummaryWarning[],
) {
  const queryParams = [role, userId];
  try {
    return await pool.query(
      `SELECT submissions.id, submissions.lesson_id, submissions.student_id,
              CASE WHEN submissions.status IN (${SUBMITTED_ASSIGNMENT_STATUSES})
                THEN submissions.status ELSE 'pending_evaluation'
              END AS status,
              submissions.submitted_at, submissions.answers,
              submissions.allow_resubmission,
              CASE
                WHEN feedback.status = 'archived' THEN 'archived'
                WHEN feedback.status = 'published' OR feedback.is_published THEN 'published'
                ELSE 'pending'
              END AS evaluation_status,
              feedback.total_score AS evaluation_score,
              feedback.archived_at AS evaluation_archived_at
       FROM (
         SELECT DISTINCT ON (lesson_id, student_id)
                id, lesson_id, student_id, status, submitted_at, answers,
                allow_resubmission
         FROM public.submissions
         WHERE status IS NULL OR status NOT IN (${NON_REVIEWABLE_SUBMISSION_STATUSES})
         ORDER BY lesson_id, student_id, submitted_at DESC NULLS LAST,
                  id DESC
       ) AS submissions
       JOIN public.lessons AS lessons ON lessons.id = submissions.lesson_id
       LEFT JOIN public.instructor_feedback AS feedback
         ON feedback.lesson_id = submissions.lesson_id
        AND feedback.student_id = submissions.student_id
       WHERE ($1::text = 'admin' OR lessons.instructor_id = $2::uuid)
       ORDER BY submissions.submitted_at DESC NULLS LAST`,
      queryParams,
    );
  } catch (error) {
    if (databaseErrorCode(error) !== "42703" && databaseErrorCode(error) !== "42P01") throw error;
    logSummaryFailure("submission lifecycle columns; legacy fallback", error, warnings);
    return pool.query(
      `SELECT submissions.id, submissions.lesson_id, submissions.student_id,
              CASE WHEN submissions.status IN (${SUBMITTED_ASSIGNMENT_STATUSES})
                THEN submissions.status ELSE 'pending_evaluation'
              END AS status,
              submissions.submitted_at, submissions.answers,
              submissions.allow_resubmission,
              CASE WHEN feedback.is_published THEN 'published' ELSE 'pending' END AS evaluation_status,
              feedback.total_score AS evaluation_score,
              NULL::timestamptz AS evaluation_archived_at
       FROM (
         SELECT DISTINCT ON (lesson_id, student_id)
                id, lesson_id, student_id, status, submitted_at, answers,
                allow_resubmission
         FROM public.submissions
         WHERE status IS NULL OR status NOT IN (${NON_REVIEWABLE_SUBMISSION_STATUSES})
         ORDER BY lesson_id, student_id, submitted_at DESC NULLS LAST,
                  id DESC
       ) AS submissions
       JOIN public.lessons AS lessons ON lessons.id = submissions.lesson_id
       LEFT JOIN public.instructor_feedback AS feedback
         ON feedback.lesson_id = submissions.lesson_id
        AND feedback.student_id = submissions.student_id
       WHERE ($1::text = 'admin' OR lessons.instructor_id = $2::uuid)
       ORDER BY submissions.submitted_at DESC NULLS LAST`,
      queryParams,
    );
  }
}

async function loadLessonEvaluationArchive(
  pool: ReturnType<typeof getPostgresPool>,
  role: string,
  userId: string,
  warnings: SummaryWarning[],
) {
  try {
    const result = await pool.query(
      `SELECT submissions.id::text AS submission_id,
              submissions.student_id::text AS student_id,
              lessons.id::text AS assignment_id,
              lessons.title,
              submissions.submitted_at,
              CASE WHEN feedback.status = 'archived' THEN 'archived' ELSE 'published' END AS status,
              'lesson'::text AS assignment_type,
              score_summary.average_score,
              NULL::numeric AS max_score,
              feedback.archived_at
       FROM public.instructor_feedback AS feedback
       JOIN public.lessons AS lessons ON lessons.id = feedback.lesson_id
       JOIN LATERAL (
         SELECT id, student_id, submitted_at
         FROM public.submissions
         WHERE lesson_id = feedback.lesson_id
           AND student_id = feedback.student_id
         ORDER BY submitted_at DESC NULLS LAST, id DESC
         LIMIT 1
       ) AS submissions ON true
       LEFT JOIN LATERAL (
         SELECT ROUND(AVG((item.value)::numeric * 20), 1) AS average_score
         FROM jsonb_each_text(
           CASE WHEN jsonb_typeof(feedback.scores) = 'object'
             THEN feedback.scores ELSE '{}'::jsonb
           END
         ) AS item
         WHERE item.key IN ('task', 'coherence', 'lexical', 'grammar')
           AND item.value ~ '^-?[0-9]+([.][0-9]+)?$'
       ) AS score_summary ON true
       WHERE (feedback.status IN ('published', 'archived') OR feedback.is_published = true)
         AND ($1::text = 'admin' OR lessons.instructor_id = $2::uuid)`,
      [role, userId],
    );
    return result.rows;
  } catch (error) {
    if (databaseErrorCode(error) !== "42703") throw error;
    logSummaryFailure("lesson evaluation archive metadata; published fallback", error, warnings);
    const result = await pool.query(
      `SELECT submissions.id::text AS submission_id,
              submissions.student_id::text AS student_id,
              lessons.id::text AS assignment_id,
              lessons.title,
              submissions.submitted_at,
              'published'::text AS status,
              'lesson'::text AS assignment_type,
              score_summary.average_score,
              NULL::numeric AS max_score,
              NULL::timestamptz AS archived_at
       FROM public.instructor_feedback AS feedback
       JOIN public.lessons AS lessons ON lessons.id = feedback.lesson_id
       JOIN LATERAL (
         SELECT id, student_id, submitted_at
         FROM public.submissions
         WHERE lesson_id = feedback.lesson_id
           AND student_id = feedback.student_id
         ORDER BY submitted_at DESC NULLS LAST, id DESC
         LIMIT 1
       ) AS submissions ON true
       LEFT JOIN LATERAL (
         SELECT ROUND(AVG((item.value)::numeric * 20), 1) AS average_score
         FROM jsonb_each_text(
           CASE WHEN jsonb_typeof(feedback.scores) = 'object'
             THEN feedback.scores ELSE '{}'::jsonb
           END
         ) AS item
         WHERE item.key IN ('task', 'coherence', 'lexical', 'grammar')
           AND item.value ~ '^-?[0-9]+([.][0-9]+)?$'
       ) AS score_summary ON true
       WHERE feedback.is_published = true
         AND ($1::text = 'admin' OR lessons.instructor_id = $2::uuid)`,
      [role, userId],
    );
    return result.rows;
  }
}

async function loadTestEvaluationArchive(
  pool: ReturnType<typeof getPostgresPool>,
  role: string,
  userId: string,
  warnings: SummaryWarning[],
) {
  try {
    const result = await pool.query(
      `SELECT attempts.id::text AS submission_id,
              attempts.student_id::text AS student_id,
              tests.id::text AS assignment_id,
              tests.title,
              attempts.submitted_at,
              CASE
                WHEN evaluations.status = 'archived' OR evaluations.archived_at IS NOT NULL THEN 'archived'
                ELSE 'published'
              END AS status,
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
       WHERE (evaluations.status IN ('published', 'archived')
          OR evaluations.published_at IS NOT NULL
          OR evaluations.archived_at IS NOT NULL)
         AND ($1::text = 'admin' OR tests.created_by = $2::uuid)
       ORDER BY attempts.submitted_at DESC NULLS LAST`,
      [role, userId],
    );
    return result.rows;
  } catch (error) {
    if (databaseErrorCode(error) !== "42703") throw error;
    logSummaryFailure("test evaluation archive metadata; status fallback", error, warnings);
    const result = await pool.query(
      `SELECT attempts.id::text AS submission_id,
              attempts.student_id::text AS student_id,
              tests.id::text AS assignment_id,
              tests.title,
              attempts.submitted_at,
              CASE WHEN evaluations.status = 'archived' THEN 'archived' ELSE 'published' END AS status,
              'test'::text AS assignment_type,
              CASE WHEN evaluations.max_score > 0
                THEN ROUND(evaluations.total_score / evaluations.max_score * 100, 1)
                ELSE NULL
              END AS average_score,
              100::numeric AS max_score,
              NULL::timestamptz AS archived_at
       FROM public.instructor_test_evaluations AS evaluations
       JOIN public.instructor_test_attempts AS attempts ON attempts.id = evaluations.attempt_id
       JOIN public.instructor_tests AS tests ON tests.id = evaluations.test_id
       WHERE evaluations.status IN ('published', 'archived')
         AND ($1::text = 'admin' OR tests.created_by = $2::uuid)
       ORDER BY attempts.submitted_at DESC NULLS LAST`,
      [role, userId],
    );
    return result.rows;
  }
}

export async function GET() {
  const warnings: SummaryWarning[] = [];
  let user: Awaited<ReturnType<typeof getServerSessionUser>>;
  try {
    user = await getServerSessionUser();
  } catch (error) {
    const failure = logSummaryFailure("auth/session lookup", error, warnings);
    return NextResponse.json({
      error: "Unable to verify the instructor session.",
      errorId: failure.errorId,
    }, { status: 500 });
  }
  if (!user) return NextResponse.json({ error: "Sign in to load the instructor dashboard." }, { status: 401 });
  if (user.role !== "instructor" && user.role !== "admin") {
    return NextResponse.json({ error: "Only instructors can load this dashboard." }, { status: 403 });
  }

  let pool: ReturnType<typeof getPostgresPool>;
  try {
    pool = getPostgresPool();
  } catch (error) {
    const failure = logSummaryFailure("PostgreSQL pool creation", error, warnings);
    return NextResponse.json({
      error: "Unable to connect to instructor summary storage.",
      errorId: failure.errorId,
    }, { status: 500 });
  }

  try {
    await captureSummarySection(
      "runtime schema initialization",
      undefined,
      () => initializeDatabase({ logError: false }),
      warnings,
    );
    if (user.role === "instructor") {
      await captureSummarySection(
        "sample lesson assignment",
        undefined,
        () => assignUnownedSampleLesson(pool, user.id),
        warnings,
      );
    }
    const [submissionResult, lessonCountResult, lessonArchiveRows, testArchiveRows] = await Promise.all([
      captureSummarySection<QueryResult | null>(
        "submission and lesson evaluation list",
        null,
        () => loadSubmissionSummary(pool, user.role, user.id, warnings),
        warnings,
      ),
      captureSummarySection<QueryResult<{ published_count: number; draft_count: number }> | null>(
        "lesson counts",
        null,
        () => pool.query<{ published_count: number; draft_count: number }>(
          `SELECT
             COUNT(*) FILTER (WHERE status = 'published' OR is_published = true)::int AS published_count,
             COUNT(*) FILTER (WHERE status = 'draft' AND is_published = false)::int AS draft_count
           FROM public.lessons
           WHERE ($1::text = 'admin' OR instructor_id = $2::uuid)`,
          [user.role, user.id],
        ),
        warnings,
      ),
      captureSummarySection(
        "lesson evaluation archive",
        [],
        () => loadLessonEvaluationArchive(pool, user.role, user.id, warnings),
        warnings,
      ),
      captureSummarySection(
        "test evaluation archive",
        [],
        () => loadTestEvaluationArchive(pool, user.role, user.id, warnings),
        warnings,
      ),
    ]);
    const rawSubmissionRows = Array.isArray(submissionResult?.rows) ? submissionResult.rows : [];
    const submissionRows = rawSubmissionRows
      .filter((row): row is Record<string, unknown> => (
        isRecord(row)
        && typeof row.id === "string"
        && typeof row.lesson_id === "string"
        && typeof row.student_id === "string"
      ));
    if (submissionRows.length !== rawSubmissionRows.length) {
      logSummaryFailure(
        "submission row shape",
        new Error(`Submission query returned ${rawSubmissionRows.length - submissionRows.length} malformed row(s).`),
        warnings,
      );
    }
    const rawLessonCount = Array.isArray(lessonCountResult?.rows) ? lessonCountResult.rows[0] : undefined;
    const lessonCounts = {
      published_count: isRecord(rawLessonCount) && typeof rawLessonCount.published_count === "number"
        ? rawLessonCount.published_count
        : 0,
      draft_count: isRecord(rawLessonCount) && typeof rawLessonCount.draft_count === "number"
        ? rawLessonCount.draft_count
        : 0,
    };
    if (!isRecord(rawLessonCount)) {
      logSummaryFailure("lesson count row shape", new Error("Lesson count query returned unexpected row data."), warnings);
    }
    const evaluationArchive = [
      ...normalizeArchiveRows(lessonArchiveRows, "lesson evaluation archive", warnings),
      ...normalizeArchiveRows(testArchiveRows, "test evaluation archive", warnings),
    ];
    const submissions = submissionRows.flatMap((submission) => {
      try {
        return [{
          ...submission,
          status: normalizeSubmissionStatus(submission.status),
          answers: normalizeSubmissionAnswers(
            submission.answers,
            `GET /api/instructor/summary submission ${submission.id}`,
          ),
        }];
      } catch (error) {
        logSummaryFailure("submission answer normalization", error, warnings);
        return [];
      }
    });
    return NextResponse.json({
      submissions,
      evaluationArchive,
      publishedLessonCount: lessonCounts.published_count,
      draftLessonCount: lessonCounts.draft_count,
      summaryWarnings: warnings,
    });
  } catch (error) {
    const failure = logSummaryFailure("summary response assembly", error, warnings);
    return NextResponse.json({
      error: "Unable to load the instructor dashboard summary.",
      errorId: failure.errorId,
    }, { status: 500 });
  }
}
