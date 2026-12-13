import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getServerSessionUser } from "@/lib/server/session";
import { uploadToS3 } from "@/lib/s3-storage";

export const runtime = "nodejs";

const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
const AUDIO_TYPES: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
};

function firstHeaderValue(value: string | null) {
  return value?.split(",")[0].trim() || null;
}

function getOrigin(value: string) {
  try {
    const url = new URL(value);
    if ((url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password) {
      return url.origin;
    }
  } catch {
    return null;
  }
  return null;
}

function getHostOrigin(host: string, protocol: string) {
  try {
    const url = new URL(`${protocol}//${host}`);
    if (
      (url.protocol === "http:" || url.protocol === "https:")
      && !url.username
      && !url.password
      && url.pathname === "/"
      && !url.search
      && !url.hash
    ) {
      return url.origin;
    }
  } catch {
    return null;
  }
  return null;
}

function isSameOriginAudioRequest(request: Request) {
  const originHeader = request.headers.get("origin");
  const source = originHeader !== null ? originHeader : request.headers.get("referer");
  if (!source) return false;

  const sourceOrigin = getOrigin(source);
  if (!sourceOrigin) return false;

  const trustedOrigins = new Set<string>();
  const requestUrl = new URL(request.url);
  const forwardedProtocol = firstHeaderValue(request.headers.get("x-forwarded-proto"));
  const normalizedForwardedProtocol = forwardedProtocol === "http" || forwardedProtocol === "https"
    ? `${forwardedProtocol}:`
    : null;
  const hostProtocol = normalizedForwardedProtocol || requestUrl.protocol;

  trustedOrigins.add(requestUrl.origin);
  for (const configuredUrl of [process.env.NEXT_PUBLIC_APP_URL, process.env.APP_URL]) {
    if (!configuredUrl) continue;
    const configuredOrigin = getOrigin(configuredUrl);
    if (configuredOrigin) trustedOrigins.add(configuredOrigin);
  }

  const hosts = [
    firstHeaderValue(request.headers.get("x-forwarded-host")),
    firstHeaderValue(request.headers.get("host")),
  ];
  for (const host of hosts) {
    if (!host) continue;
    const hostOrigin = getHostOrigin(host, hostProtocol);
    if (hostOrigin) trustedOrigins.add(hostOrigin);
  }

  return trustedOrigins.has(sourceOrigin);
}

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
  if (!isSameOriginAudioRequest(request)) {
    return NextResponse.json({ error: "Audio uploads must come from this site." }, { status: 403 });
  }

  const user = await getServerSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in before uploading test audio." }, { status: 401 });
  }
  if (user.role !== "instructor" && user.role !== "admin") {
    return NextResponse.json({ error: "Only instructors and admins can upload test audio." }, { status: 403 });
  }

  const url = new URL(request.url);
  const extension = url.searchParams.get("extension")?.trim().toLowerCase() || "";
  const contentType = AUDIO_TYPES[extension];
  if (!contentType || request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== contentType) {
    return NextResponse.json({ error: "Choose an MP3, WAV, OGG, or M4A audio file." }, { status: 415 });
  }

  const declaredSizeHeader = request.headers.get("x-file-size");
  const declaredSize = declaredSizeHeader === null ? undefined : Number(declaredSizeHeader);
  if (declaredSize !== undefined && (!Number.isSafeInteger(declaredSize) || declaredSize <= 0)) {
    return NextResponse.json({ error: "Provide a valid audio file size." }, { status: 400 });
  }
  if (declaredSize !== undefined && declaredSize > MAX_AUDIO_BYTES) {
    return NextResponse.json({ error: "Audio files must be 20 MB or smaller." }, { status: 413 });
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_AUDIO_BYTES) {
    return NextResponse.json({ error: "Audio files must be 20 MB or smaller." }, { status: 413 });
  }

  let audio: Uint8Array | null;
  try {
    audio = await readBoundedAudio(request);
  } catch (error) {
    console.error("Test audio upload body could not be read:", error);
    return NextResponse.json({ error: "Unable to read the audio file." }, { status: 400 });
  }
  if (audio === null) {
    return NextResponse.json({ error: "Audio files must be 20 MB or smaller." }, { status: 413 });
  }
  if (audio.byteLength === 0) {
    return NextResponse.json({ error: "Choose a non-empty audio file." }, { status: 400 });
  }
  if (declaredSize !== undefined && declaredSize !== audio.byteLength) {
    return NextResponse.json({ error: "The uploaded audio file size did not match the request." }, { status: 400 });
  }

  try {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(audio);
        controller.close();
      },
    });
    const uploadedUrl = await uploadToS3(
      body,
      audio.byteLength,
      `test-audio-${randomUUID()}.${extension}`,
      "audio/tests",
      user.id,
      contentType,
    );
    return NextResponse.json({ url: uploadedUrl }, { status: 201 });
  } catch (error) {
    console.error("Test audio upload failed:", error);
    return NextResponse.json({ error: "Unable to store the audio file. Please try again." }, { status: 500 });
  }
}
