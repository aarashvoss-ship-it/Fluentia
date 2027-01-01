import { NextResponse } from "next/server";
import { getPostgresPool, initializeDatabase, logDatabaseError } from "@/lib/db";
import { getServerSessionUser } from "@/lib/server/session";
import { getSubmissionAudioUrls } from "@/lib/submission-answers";
import { getSignedS3ObjectUrl } from "@/lib/s3-storage";

export const runtime = "nodejs";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const user = await getServerSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in to access submission audio." }, { status: 401 });
  if (user.role !== "instructor" && user.role !== "admin") {
    return NextResponse.json({ error: "Only instructors can access submission audio." }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Provide valid submission audio details." }, { status: 400 });
  }

  const submissionId = typeof body.submissionId === "string" ? body.submissionId.trim() : "";
  const audioUrl = typeof body.audioUrl === "string" ? body.audioUrl.trim() : "";
  if (!UUID_PATTERN.test(submissionId) || !audioUrl || audioUrl.length > 4096) {
    return NextResponse.json({ error: "Provide a valid submission ID and audio URL." }, { status: 400 });
  }

  try {
    await initializeDatabase();
    const result = await getPostgresPool().query<{
      answers: unknown;
      audio_url: string | null;
      instructor_id: string | null;
    }>(
      `SELECT submissions.answers, to_jsonb(submissions)->>'audio_url' AS audio_url,
              lessons.instructor_id::text
       FROM public.submissions
       JOIN public.lessons ON lessons.id = submissions.lesson_id
       WHERE submissions.id = $1::uuid
       LIMIT 1`,
      [submissionId],
    );
    const submission = result.rows[0];
    if (!submission) return NextResponse.json({ error: "Submission not found." }, { status: 404 });
    if (user.role !== "admin" && submission.instructor_id !== user.id) {
      return NextResponse.json({ error: "You do not have access to this submission." }, { status: 403 });
    }

    const submittedUrls = getSubmissionAudioUrls(
      submission.answers,
      submission.audio_url,
      "Instructor submission audio access",
    );
    if (![...submittedUrls].some((url) => url.trim() === audioUrl)) {
      return NextResponse.json({ error: "This audio URL is not part of the selected submission." }, { status: 403 });
    }

    const signedUrl = await getSignedS3ObjectUrl(audioUrl);
    return NextResponse.json(
      { signedUrl, expiresIn: signedUrl ? 900 : null },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    logDatabaseError("Instructor submission audio access failed:", error);
    return NextResponse.json(
      { error: "Unable to resolve a private audio link. The stored source URL is still available." },
      { status: 503 },
    );
  }
}
