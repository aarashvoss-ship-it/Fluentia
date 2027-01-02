import { NextResponse } from "next/server";
import { getPostgresPool, initializeDatabase } from "@/lib/db";
import { getServerSessionUser } from "@/lib/server/session";
import { getSubmissionAudioUrls } from "@/lib/submission-answers";
import { getS3ObjectStreamForUrl } from "@/lib/s3-storage";

export const runtime = "nodejs";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const user = await getServerSessionUser();
  if (!user) return jsonError("Sign in to download submission audio.", 401);
  if (user.role !== "instructor" && user.role !== "admin") {
    return jsonError("Only instructors can download submission audio.", 403);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonError("Provide valid submission audio details.", 400);
  }

  const submissionId = typeof body.submissionId === "string" ? body.submissionId.trim() : "";
  const audioUrl = typeof body.audioUrl === "string" ? body.audioUrl.trim() : "";
  if (!UUID_PATTERN.test(submissionId) || !audioUrl || audioUrl.length > 4096) {
    return jsonError("Provide a valid submission ID and audio URL.", 400);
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
    if (!submission) return jsonError("Submission not found.", 404);
    if (user.role !== "admin" && submission.instructor_id !== user.id) {
      return jsonError("You do not have access to this submission.", 403);
    }

    const submittedUrls = getSubmissionAudioUrls(
      submission.answers,
      submission.audio_url,
      "Instructor submission audio download",
    );
    if (![...submittedUrls].some((url) => url.trim() === audioUrl)) {
      return jsonError("This audio URL is not part of the selected submission.", 403);
    }

    const audio = await getS3ObjectStreamForUrl(audioUrl);
    if (!audio) return jsonError("This audio is not stored in the configured PaasTA bucket.", 422);
    if (!audio.contentType.toLowerCase().startsWith("audio/")) {
      await audio.body.cancel();
      return jsonError("The submitted file is not an audio recording.", 415);
    }
    if (audio.contentLength === 0) {
      await audio.body.cancel();
      return jsonError("The submitted audio file is empty.", 422);
    }

    const safeFileName = audio.fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 180) || "student-audio";
    return new Response(audio.body, {
      status: 200,
      headers: {
        "Content-Type": audio.contentType,
        "Content-Disposition": `attachment; filename="${safeFileName}"`,
        "Cache-Control": "no-store",
        ...(audio.contentLength === undefined ? {} : { "Content-Length": String(audio.contentLength) }),
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Instructor submission audio download failed:", error);
    return jsonError("Unable to download the submitted audio. Please try again.", 503);
  }
}
