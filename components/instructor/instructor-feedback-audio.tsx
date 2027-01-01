"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square, Upload, X } from "lucide-react";
import { CustomAudioPlayer } from "@/components/study-room/custom-audio-player";

const MAX_AUDIO_SIZE = 20 * 1024 * 1024;
const ACCEPTED_AUDIO_TYPES = [
  "audio/mpeg",
  "audio/mp3",
  "audio/webm",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/ogg",
];

interface InstructorFeedbackAudioProps {
  audioUrl?: string;
  disabled?: boolean;
  onUpload: (audio: Blob) => Promise<void>;
  onRemove: () => void;
  onRecordingChange?: (recording: boolean) => void;
}

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const remainingSeconds = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remainingSeconds}`;
}

function getAudioExtension(type: string) {
  if (type.includes("mpeg") || type.includes("mp3")) return "mp3";
  if (type.includes("wav") || type.includes("wave")) return "wav";
  if (type.includes("mp4")) return "m4a";
  if (type.includes("ogg")) return "ogg";
  return "webm";
}

export function InstructorFeedbackAudio({
  audioUrl,
  disabled = false,
  onUpload,
  onRemove,
  onRecordingChange,
}: InstructorFeedbackAudioProps) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [preview, setPreview] = useState<{ blob: Blob; url: string; type: string; duration: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const onRecordingChangeRef = useRef(onRecordingChange);
  onRecordingChangeRef.current = onRecordingChange;

  const releasePreview = () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
  };

  const releaseStream = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  useEffect(() => () => {
    try {
      const recorder = recorderRef.current;
      if (recorder?.state === "recording") {
        recorder.onstop = null;
        recorder.onerror = null;
        recorder.stop();
      }
    } catch {
    }
    releaseStream();
    releasePreview();
    onRecordingChangeRef.current?.(false);
  }, []);

  const setPendingAudio = (blob: Blob, type = blob.type, duration = 0) => {
    releasePreview();
    const url = URL.createObjectURL(blob);
    previewUrlRef.current = url;
    setPreview({ blob, url, type, duration });
    setElapsed(duration);
    setError(null);
  };

  const startRecording = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Audio recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]
        .find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const type = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type });
        const duration = (Date.now() - startedAtRef.current) / 1000;
        releaseStream();
        setRecording(false);
        onRecordingChange?.(false);
        setPendingAudio(blob, type, duration);
      };
      recorder.onerror = () => {
        releaseStream();
        setRecording(false);
        onRecordingChange?.(false);
        setError("Recording failed. Check microphone permissions and try again.");
      };
      recorder.start(250);
      setRecording(true);
      onRecordingChange?.(true);
      startedAtRef.current = Date.now();
      timerRef.current = setInterval(
        () => setElapsed((Date.now() - startedAtRef.current) / 1000),
        250,
      );
    } catch (recordingError) {
      releaseStream();
      const message = recordingError instanceof DOMException && recordingError.name === "NotAllowedError"
        ? "Microphone permission was denied."
        : recordingError instanceof DOMException && recordingError.name === "NotFoundError"
          ? "No microphone was found."
          : recordingError instanceof Error
            ? recordingError.message
            : "Unable to start audio recording.";
      setError(message);
    }
  };

  const stopRecording = () => {
    try {
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    } catch {
      releaseStream();
      setRecording(false);
      onRecordingChange?.(false);
      setError("Unable to stop the audio recording.");
    }
  };

  const discardPreview = () => {
    releasePreview();
    setPreview(null);
    setElapsed(0);
    setError(null);
  };

  const chooseAudioFile = (file?: File) => {
    if (!file) return;
    const extension = file.name.split(".").pop()?.toLowerCase();
    const knownExtension = ["mp3", "webm", "mp4", "m4a", "wav", "ogg"].includes(extension || "");
    const validType = ACCEPTED_AUDIO_TYPES.some((type) => (
      file.type === type || file.type.startsWith(`${type};`)
    )) || (knownExtension && (!file.type || file.type === "application/octet-stream"));
    if (!validType) {
      setError("Choose an MP3, WebM, MP4/M4A, WAV, or OGG audio file.");
      return;
    }
    if (file.size > MAX_AUDIO_SIZE) {
      setError("Audio feedback must be 20 MB or smaller.");
      return;
    }
    if (file.size === 0) {
      setError("Choose a non-empty audio file.");
      return;
    }
    setPendingAudio(file, file.type);
  };

  const uploadAudio = async () => {
    if (!preview) return;
    if (preview.blob.size > MAX_AUDIO_SIZE) {
      setError("Audio feedback must be 20 MB or smaller.");
      return;
    }
    setUploading(true);
    setError(null);
    try {
      await onUpload(preview.blob);
      discardPreview();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Unable to upload audio feedback.");
    } finally {
      setUploading(false);
    }
  };

  return <section className="space-y-2 rounded-md border border-border bg-surface/60 p-3" aria-label="Instructor audio feedback">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-400">Audio feedback</p>
      <p className="text-[10px] text-stone-500">MP3, WebM, MP4/M4A, WAV, OGG · 20 MB max</p>
    </div>
    {audioUrl && <div className="space-y-1">
      <CustomAudioPlayer src={audioUrl} label="Instructor audio feedback" />
      <button type="button" onClick={onRemove} disabled={disabled || uploading} className="inline-flex items-center gap-1 text-[10px] text-stone-500 underline hover:text-red-300 disabled:opacity-50">
        <X className="h-3 w-3" aria-hidden="true" />Remove attached audio
      </button>
    </div>}
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={recording ? stopRecording : () => void startRecording()}
        disabled={disabled || uploading}
        aria-label={recording ? "Stop instructor feedback recording" : "Record instructor audio feedback"}
        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition disabled:opacity-50 ${recording ? "border-red-500/40 bg-red-500/10 text-red-300" : "border-border bg-background text-stone-300 hover:border-amber-500/40"}`}
      >
        {recording ? <Square className="h-3 w-3 fill-current" aria-hidden="true" /> : <Mic className="h-3.5 w-3.5" aria-hidden="true" />}
        {recording ? "Stop recording" : preview ? "Re-record" : "Record"}
      </button>
      {recording && <span role="timer" className="font-mono text-xs tabular-nums text-amber-300">{formatDuration(elapsed)}</span>}
      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-stone-300 transition hover:border-amber-500/40 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
        <Upload className="h-3.5 w-3.5" aria-hidden="true" />Choose audio file
        <input
          type="file"
          accept="audio/mpeg,audio/webm,audio/mp4,audio/wav,audio/x-wav,audio/wave,audio/ogg,.mp3,.webm,.mp4,.m4a,.wav,.ogg"
          disabled={disabled || recording || uploading}
          onChange={(event) => {
            chooseAudioFile(event.currentTarget.files?.[0]);
            event.currentTarget.value = "";
          }}
          className="sr-only"
          aria-label="Choose instructor audio feedback file"
        />
      </label>
    </div>
    {preview && <div className="space-y-2 rounded-md border border-border bg-background p-2">
      <audio controls preload="metadata" src={preview.url} className="h-9 w-full" aria-label="Preview instructor audio feedback" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] text-stone-500">{preview.blob.size > MAX_AUDIO_SIZE ? "Over the 20 MB limit" : `Preview${preview.duration ? ` · ${formatDuration(preview.duration)}` : ""} · .${getAudioExtension(preview.type)}`}</span>
        <div className="flex gap-2">
          <button type="button" onClick={discardPreview} disabled={uploading} className="rounded border border-border px-2 py-1 text-[10px] text-stone-400 hover:text-stone-200 disabled:opacity-50">Discard</button>
          <button type="button" onClick={() => void uploadAudio()} disabled={disabled || uploading || recording || preview.blob.size > MAX_AUDIO_SIZE} className="rounded bg-amber-500/20 px-2.5 py-1 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:opacity-50">
            {uploading ? "Uploading..." : "Upload feedback"}
          </button>
        </div>
      </div>
    </div>}
    {error && <p role="alert" className="text-[10px] text-red-300">{error}</p>}
    {uploading && <p role="status" className="text-[10px] text-amber-300">Uploading audio feedback...</p>}
  </section>;
}
