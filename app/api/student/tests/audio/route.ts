import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { isSameOriginRequestBehindProxy } from "@/lib/auth";
import { isTestStudentEmail } from "@/lib/tests/access";
import { getServerSessionUser } from "@/lib/server/session";
import { uploadToS3 } from "@/lib/s3-storage";

export const runtime = "nodejs";

const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
const AUDIO_EXTENSIONS: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "mp4",
  "audio/mpeg": "mp3",
};

async function readBoundedAudio(request: Request): Promise<Uint8Array | null> {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_AUDIO_BYTES) {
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
  return bytes;
}

export async function POST(request: Request) {
  if (!isSameOriginRequestBehindProxy(request)) {
    return NextResponse.json({ error: "Audio uploads must come from this site." }, { status: 403 });
  }

  const user = await getServerSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in before uploading a speaking response." }, { status: 401 });
  }
  if (user.role !== "student" || !isTestStudentEmail(user.email)) {
    return NextResponse.json({ error: "Test audio uploads are not available for this account." }, { status: 403 });
  }

  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() || "";
  const extension = AUDIO_EXTENSIONS[contentType];
  if (!extension) {
    return NextResponse.json({ error: "Choose a supported audio recording." }, { status: 415 });
  }

  const declaredSizeHeader = request.headers.get("x-file-size");
  const declaredSize = declaredSizeHeader === null ? undefined : Number(declaredSizeHeader);
  if (declaredSize !== undefined && (!Number.isSafeInteger(declaredSize) || declaredSize <= 0)) {
    return NextResponse.json({ error: "Provide a valid audio recording size." }, { status: 400 });
  }
  if (declaredSize !== undefined && declaredSize > MAX_AUDIO_BYTES) {
    return NextResponse.json({ error: "Audio recordings must be 20 MB or smaller." }, { status: 413 });
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_AUDIO_BYTES) {
    return NextResponse.json({ error: "Audio recordings must be 20 MB or smaller." }, { status: 413 });
  }

  let audio: Uint8Array | null;
  try {
    audio = await readBoundedAudio(request);
  } catch (error) {
    console.error("Student test audio upload body could not be read:", error);
    return NextResponse.json({ error: "Unable to read the audio recording." }, { status: 400 });
  }
  if (audio === null) {
    return NextResponse.json({ error: "Audio recordings must be 20 MB or smaller." }, { status: 413 });
  }
  if (audio.byteLength === 0) {
    return NextResponse.json({ error: "Record a non-empty speaking response." }, { status: 400 });
  }
  if (declaredSize !== undefined && declaredSize !== audio.byteLength) {
    return NextResponse.json({ error: "The uploaded audio recording size did not match the request." }, { status: 400 });
  }

  try {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(audio);
        controller.close();
      },
    });
    const url = await uploadToS3(
      body,
      audio.byteLength,
      `speaking-response-${randomUUID()}.${extension}`,
      "audio/tests/speaking",
      user.id,
      contentType,
    );
    return NextResponse.json({ url, mimeType: contentType, sizeBytes: audio.byteLength }, { status: 201 });
  } catch (error) {
    console.error("Student test audio upload failed:", error);
    return NextResponse.json({ error: "Unable to store the speaking response. Please try again." }, { status: 500 });
  }
}
