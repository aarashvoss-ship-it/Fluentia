import { NextResponse } from "next/server";
import { isSameOriginRequest } from "@/lib/auth";
import { logDatabaseError } from "@/lib/db";
import { getServerSessionUser } from "@/lib/server/session";
import { getInstructorTestsContext } from "@/lib/server/instructor-tests";
import { extractLessonSource, limitLessonSources, type LessonSource } from "@/lib/tests/lesson-source";
import { generateGroundedTestDraft } from "@/lib/tests/generation";
import type { TestTrack } from "@/types/tests";

export const runtime = "nodejs";
export const maxDuration = 90;

const TRACKS = new Set<TestTrack>([
  "full",
  "lite",
  "listening",
  "reading",
  "writing",
  "speaking",
]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_REQUEST_BYTES = 4 * 1024 * 1024;
const MAX_UPLOADED_SOURCE_BYTES = 1024 * 1024;
const MAX_UPLOADED_SOURCE_COUNT = 5;
const MAX_TOTAL_SOURCE_BYTES = 3 * 1024 * 1024;
const MAX_SOURCE_COUNT = 6;

interface DatabaseLessonRow {
  id: string;
  title: string;
  content: unknown;
}

interface UploadedLessonSource {
  name: string;
  json: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function byteLength(value: string) {
  return Buffer.byteLength(value, "utf8");
}

async function readBoundedRequestBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_REQUEST_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Test draft requests must come from this site." }, { status: 403 });
  }

  const user = await getServerSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to generate test drafts." }, { status: 401 });
  }
  if (user.role !== "instructor") {
    return NextResponse.json({ error: "Only instructors can generate test drafts." }, { status: 403 });
  }

  const context = await getInstructorTestsContext();
  if (!context.ok) {
    return NextResponse.json({ error: context.message }, { status: context.status });
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: "The selected lesson JSON exceeds the request size limit." }, { status: 413 });
  }

  let requestBody: string | null;
  try {
    requestBody = await readBoundedRequestBody(request);
  } catch {
    return NextResponse.json({ error: "Unable to read the test draft request." }, { status: 400 });
  }
  if (requestBody === null) {
    return NextResponse.json({ error: "The selected lesson JSON exceeds the request size limit." }, { status: 413 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(requestBody);
  } catch {
    return NextResponse.json({ error: "Provide a valid JSON request body." }, { status: 400 });
  }
  if (!isRecord(payload)) {
    return NextResponse.json({ error: "The request body must be a JSON object." }, { status: 400 });
  }

  if (typeof payload.track !== "string" || !TRACKS.has(payload.track as TestTrack)) {
    return NextResponse.json({ error: "Choose a supported test track." }, { status: 400 });
  }
  const track = payload.track as TestTrack;
  if (payload.focusNotes !== undefined && typeof payload.focusNotes !== "string") {
    return NextResponse.json({ error: "Focus notes must be text." }, { status: 400 });
  }
  const focusNotes = typeof payload.focusNotes === "string" ? payload.focusNotes.trim() : "";
  if (focusNotes.length > 1200) {
    return NextResponse.json({ error: "Focus notes must be 1200 characters or fewer." }, { status: 400 });
  }

  const databaseLessonIds = payload.databaseLessonIds === undefined ? [] : payload.databaseLessonIds;
  if (!Array.isArray(databaseLessonIds)
    || databaseLessonIds.some((id) => typeof id !== "string" || !UUID_PATTERN.test(id))
    || new Set(databaseLessonIds).size !== databaseLessonIds.length) {
    return NextResponse.json({ error: "Choose valid instructor lesson sources." }, { status: 400 });
  }
  const lessonIds = databaseLessonIds as string[];

  const uploadedSources = payload.uploadedSources === undefined ? [] : payload.uploadedSources;
  if (!Array.isArray(uploadedSources) || uploadedSources.length > MAX_UPLOADED_SOURCE_COUNT) {
    return NextResponse.json({ error: "Upload no more than five lesson JSON files." }, { status: 400 });
  }
  if (lessonIds.length + uploadedSources.length > MAX_SOURCE_COUNT) {
    return NextResponse.json({ error: "Choose no more than six lesson sources at a time." }, { status: 400 });
  }
  if (lessonIds.length === 0 && uploadedSources.length === 0) {
    return NextResponse.json({ error: "Select or provide at least one lesson source." }, { status: 400 });
  }

  let uploadedBytes = 0;
  const validUploadedSources: UploadedLessonSource[] = [];
  for (const [index, rawSource] of uploadedSources.entries()) {
    if (!isRecord(rawSource)
      || typeof rawSource.name !== "string"
      || typeof rawSource.json !== "string"
      || rawSource.name.length > 160) {
      return NextResponse.json({ error: `Uploaded lesson source ${index + 1} is invalid.` }, { status: 400 });
    }
    const bytes = byteLength(rawSource.json);
    uploadedBytes += bytes;
    if (bytes > MAX_UPLOADED_SOURCE_BYTES) {
      return NextResponse.json({ error: `${rawSource.name} exceeds the 1 MB per-file limit.` }, { status: 413 });
    }
    validUploadedSources.push({ name: rawSource.name, json: rawSource.json });
  }
  if (uploadedBytes > MAX_TOTAL_SOURCE_BYTES) {
    return NextResponse.json({ error: "Uploaded lesson JSON must total 3 MB or less." }, { status: 413 });
  }

  const sources: LessonSource[] = [];
  if (lessonIds.length > 0) {
    let rows: DatabaseLessonRow[];
    try {
      const result = await context.pool.query<DatabaseLessonRow>(
        `SELECT lesson.id::text, lesson.title, latest.content
         FROM public.lessons AS lesson
         LEFT JOIN LATERAL (
           SELECT versions.content
           FROM public.lesson_versions AS versions
           WHERE versions.lesson_id = lesson.id
           ORDER BY versions.version_number DESC, versions.created_at DESC
           LIMIT 1
         ) AS latest ON true
         WHERE lesson.id = ANY($1::uuid[])
           AND lesson.instructor_id = $2::uuid
           AND lesson.is_archived IS NOT TRUE`,
        [lessonIds, context.userId],
      );
      rows = result.rows;
    } catch (error) {
      logDatabaseError("Test draft lesson source query failed:", error);
      return NextResponse.json({ error: "Unable to load the selected instructor lessons." }, { status: 500 });
    }
    if (rows.length !== lessonIds.length) {
      return NextResponse.json({
        error: "One or more selected lessons are unavailable or do not belong to your account.",
      }, { status: 403 });
    }
    try {
      for (const lesson of rows) {
        sources.push(extractLessonSource(
          { title: lesson.title, content: lesson.content },
          lesson.id,
          lesson.title,
        ));
      }
    } catch (error) {
      return NextResponse.json({
        error: error instanceof Error ? error.message : "The selected lesson content could not be read.",
      }, { status: 400 });
    }
  }

  try {
    for (const [index, source] of validUploadedSources.entries()) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(source.json);
      } catch {
        return NextResponse.json({
          error: `${source.name} is not valid JSON.`,
        }, { status: 400 });
      }
      sources.push(extractLessonSource(
        parsed,
        `upload-${index + 1}`,
        source.name,
      ));
    }
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : "The uploaded lesson JSON could not be read.",
    }, { status: 400 });
  }

  const boundedSources = limitLessonSources(sources, 30_000);
  if (boundedSources.length === 0) {
    return NextResponse.json({ error: "No learner-facing lesson text was found in the selected sources." }, { status: 400 });
  }

  try {
    const definition = await generateGroundedTestDraft({
      track,
      focusNotes,
      sources: boundedSources,
    });
    return NextResponse.json({ definition });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Test draft generation failed.";
    const status = message === "AI draft generation is not configured." ? 503 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
