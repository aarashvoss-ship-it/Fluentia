"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";

const MIME_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

function formatElapsed(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const remainingSeconds = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remainingSeconds}`;
}

function getRecordingError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      return "Microphone access was denied. Allow microphone access in your browser settings and try again.";
    }
    if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
      return "No microphone was found. Connect a microphone and try again.";
    }
    if (error.name === "NotReadableError" || error.name === "TrackStartError") {
      return "Your microphone is busy in another app. Close that app and try again.";
    }
  }
  return error instanceof Error ? error.message : "Unable to start recording. Please try again.";
}

export function TestSpeakingRecorder({
  disabled = false,
  hasRecording = false,
  isUploading = false,
  onBlob,
  onError,
  onRecordingChange,
}: {
  disabled?: boolean;
  hasRecording?: boolean;
  isUploading?: boolean;
  onBlob: (blob: Blob, mimeType: string) => void;
  onError: (message: string) => void;
  onRecordingChange: (recording: boolean) => void;
}) {
  const [isRecording, setIsRecording] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>(Array(18).fill(5));
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const animationRef = useRef<number | null>(null);
  const startedAtRef = useRef(0);
  const busyRef = useRef(false);
  const unmountedRef = useRef(false);

  const releaseResources = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
    animationRef.current = null;
    const audioContext = audioContextRef.current;
    audioContextRef.current = null;
    if (audioContext && audioContext.state !== "closed") void audioContext.close().catch(() => undefined);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      try {
        const recorder = recorderRef.current;
        if (recorder?.state === "recording") {
          recorder.onstop = null;
          recorder.stop();
        }
      } catch {
        // The stream is still released below if the browser cannot stop the recorder.
      }
      releaseResources();
    };
  }, [releaseResources]);

  async function startRecording() {
    if (busyRef.current || disabled || isUploading) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
      onError("Microphone recording requires a supported browser and a secure connection (HTTPS).");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      onError("Audio recording is not supported by this browser.");
      return;
    }

    busyRef.current = true;
    setIsStarting(true);
    onError("");
    onRecordingChange(true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (unmountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const mimeType = MIME_TYPES.find((type) => {
        try {
          return MediaRecorder.isTypeSupported(type);
        } catch {
          return false;
        }
      }) || "";
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mimeType || "audio/webm" });
        chunksRef.current = [];
        recorderRef.current = null;
        releaseResources();
        busyRef.current = false;
        if (unmountedRef.current) return;
        setIsRecording(false);
        setElapsedSeconds(0);
        setLevels(Array(18).fill(5));
        onRecordingChange(false);
        if (blob.size === 0) {
          onError("No audio was captured. Check your microphone and try again.");
          return;
        }
        onBlob(blob, recorder.mimeType || mimeType || blob.type || "audio/webm");
      };
      recorder.onerror = () => {
        chunksRef.current = [];
        recorderRef.current = null;
        releaseResources();
        busyRef.current = false;
        if (unmountedRef.current) return;
        setIsRecording(false);
        setIsStarting(false);
        setElapsedSeconds(0);
        setLevels(Array(18).fill(5));
        onRecordingChange(false);
        onError("Recording failed. Check microphone access and try again.");
      };
      recorder.start(200);
      setIsStarting(false);
      setIsRecording(true);
      startedAtRef.current = Date.now();
      timerRef.current = setInterval(() => {
        setElapsedSeconds((Date.now() - startedAtRef.current) / 1000);
      }, 100);

      try {
        const audioContext = new AudioContext();
        audioContextRef.current = audioContext;
        const source = audioContext.createMediaStreamSource(stream);
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        const samples = new Uint8Array(analyser.frequencyBinCount);
        const drawWaveform = () => {
          analyser.getByteFrequencyData(samples);
          setLevels(Array.from({ length: 18 }, (_, index) => {
            const value = samples[Math.floor(index / 18 * samples.length)] || 0;
            return Math.max(4, Math.min(26, 4 + value * 0.09));
          }));
          animationRef.current = requestAnimationFrame(drawWaveform);
        };
        drawWaveform();
      } catch {
        setLevels(Array(18).fill(5));
      }
    } catch (error) {
      releaseResources();
      busyRef.current = false;
      if (unmountedRef.current) return;
      setIsStarting(false);
      setIsRecording(false);
      onRecordingChange(false);
      onError(getRecordingError(error));
    }
  }

  function stopRecording() {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state !== "recording") return;
    try {
      recorder.stop();
    } catch {
      recorderRef.current = null;
      chunksRef.current = [];
      releaseResources();
      busyRef.current = false;
      setIsRecording(false);
      onRecordingChange(false);
      onError("Unable to stop the recording. Please try again.");
    }
  }

  const statusText = isStarting
    ? "Waiting for microphone access..."
    : isRecording
      ? "Recording in progress"
      : isUploading
        ? "Saving your recording..."
        : hasRecording
          ? "Response saved. Record again to replace it."
          : "Select the microphone to start recording.";

  return (
    <div className="space-y-3 rounded-lg border border-border bg-background/50 p-4">
      <div className="flex min-w-0 items-center gap-3 rounded-lg border border-border bg-surface px-3 py-3">
        <button
          type="button"
          onClick={isRecording ? stopRecording : () => void startRecording()}
          disabled={disabled || isUploading || isStarting}
          aria-label={isRecording ? "Stop recording" : hasRecording ? "Record again" : "Start recording"}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow-sm transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 ${isRecording ? "bg-rose-600 hover:bg-rose-500" : "bg-amber-500 text-stone-950 hover:bg-amber-400"}`}
        >
          {isRecording ? <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" /> : <Mic className="h-4 w-4" aria-hidden="true" />}
        </button>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-1 overflow-hidden" aria-hidden="true">
          {levels.map((height, index) => (
            <span
              key={index}
              className={`w-1 shrink-0 rounded-full transition-colors ${isRecording ? "bg-amber-400" : "bg-amber-500/40"}`}
              style={{ height }}
            />
          ))}
        </div>
        <span className="shrink-0 font-mono text-sm tabular-nums text-stone-300">
          {formatElapsed(elapsedSeconds)}
        </span>
      </div>
      <p role="status" aria-live="polite" className="text-[11px] text-stone-400">
        {isRecording ? "Select stop when you have finished speaking." : statusText}
      </p>
    </div>
  );
}
