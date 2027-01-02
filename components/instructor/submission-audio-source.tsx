"use client";

import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import { Check, Copy, Download, ExternalLink } from "lucide-react";
import { CustomAudioPlayer } from "@/components/study-room/custom-audio-player";

interface SubmissionAudioSourceProps {
  audioUrl: string;
  submissionId?: string | null;
  label: string;
}

interface AudioAccessResponse {
  signedUrl?: string | null;
  error?: string;
}

export function SubmissionAudioSource({
  audioUrl,
  submissionId,
  label,
}: SubmissionAudioSourceProps) {
  const [playbackUrl, setPlaybackUrl] = useState(audioUrl);
  const [resolutionMessage, setResolutionMessage] = useState<string | null>(null);
  const [isResolving, setIsResolving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resolvePlaybackUrl = useCallback(async (signal?: AbortSignal) => {
    setPlaybackUrl(audioUrl);
    setResolutionMessage(null);
    if (!audioUrl) return;
    if (!/^https?:\/\//i.test(audioUrl) || audioUrl.length > 4096) {
      setResolutionMessage("This source cannot be signed; using the stored URL.");
      return;
    }
    if (!submissionId) {
      setResolutionMessage("No submission context is available for a private playback link; using the stored URL.");
      return;
    }

    setIsResolving(true);
    try {
      const response = await fetch("/api/instructor/submission-audio-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        signal,
        body: JSON.stringify({ submissionId, audioUrl }),
      });
      const result = await response.json() as AudioAccessResponse;
      if (!response.ok) {
        throw new Error(result.error || "Unable to resolve a private audio link.");
      }
      if (typeof result.signedUrl === "string" && result.signedUrl) {
        setPlaybackUrl(result.signedUrl);
        setResolutionMessage("Private playback link ready; expires after 15 minutes.");
      } else {
        setResolutionMessage("No PaasTA signed link is available for this source; using the stored URL.");
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setResolutionMessage(error instanceof Error
        ? `${error.message} Trying the stored URL.`
        : "Unable to resolve a private audio link. Trying the stored URL.");
    } finally {
      if (!signal?.aborted) setIsResolving(false);
    }
  }, [audioUrl, submissionId]);

  useEffect(() => {
    const controller = new AbortController();
    void resolvePlaybackUrl(controller.signal);
    return () => {
      controller.abort();
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, [resolvePlaybackUrl]);

  const handleToggle = (event: SyntheticEvent<HTMLDetailsElement>) => {
    if (event.currentTarget.open) void resolvePlaybackUrl();
  };

  const copySource = async () => {
    if (!audioUrl) return;
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(audioUrl);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
      setCopyError("Unable to copy the stored audio URL. Select and copy it manually.");
    }
  };

  const downloadAudio = async () => {
    setDownloadError(null);
    if (!submissionId) {
      setDownloadError("The selected submission is unavailable. Reopen the submission and try again.");
      return;
    }

    setIsDownloading(true);
    try {
      const response = await fetch("/api/instructor/audio-download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({ submissionId, audioUrl }),
      });
      if (!response.ok) {
        let result: AudioAccessResponse = {};
        try {
          result = await response.json() as AudioAccessResponse;
        } catch {
          result = {};
        }
        throw new Error(result.error || `The audio download failed (HTTP ${response.status}).`);
      }

      const blob = await response.blob();
      if (blob.size === 0) throw new Error("The downloaded audio file is empty.");
      const disposition = response.headers.get("Content-Disposition") || "";
      const fileName = disposition.match(/filename="([^"]+)"/i)?.[1] || "student-audio";
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (error) {
      setDownloadError(error instanceof Error
        ? error.message
        : "The audio download failed. Please try again.");
    } finally {
      setIsDownloading(false);
    }
  };

  return <div className="mt-2">
    {audioUrl && <CustomAudioPlayer src={playbackUrl || audioUrl} label={label} />}
    <details onToggle={handleToggle} className="mt-2 rounded-md border border-border bg-background px-3 py-2">
      <summary className="cursor-pointer text-xs font-medium text-stone-300">
        <span className="inline-flex items-center gap-2">
          Audio Source / URL
          {!audioUrl && <span className="font-normal text-stone-500">Unavailable</span>}
        </span>
      </summary>
      <div className="mt-3 space-y-2">
        {!audioUrl ? <p className="text-xs italic text-stone-500">No submitted audio URL is available for this response.</p> : <>
          <label className="block text-[10px] font-medium text-stone-400">
            Canonical stored source
            <textarea
              readOnly
              value={audioUrl}
              rows={2}
              className="mt-1 w-full resize-y break-all rounded border border-border bg-surface px-2 py-1.5 font-mono text-[10px] leading-relaxed text-stone-300 outline-none"
              aria-label="Canonical submitted audio URL"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void copySource()} className="inline-flex items-center gap-1.5 rounded border border-border px-2.5 py-1.5 text-xs text-stone-300 transition hover:border-amber-500/40">
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              onClick={() => void downloadAudio()}
              disabled={isDownloading}
              className="inline-flex items-center gap-1.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-200 transition hover:bg-emerald-500/20 disabled:cursor-wait disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {isDownloading ? "Downloading..." : "Download Audio"}
            </button>
            <a
              href={playbackUrl || audioUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={isResolving}
              onClick={(event) => {
                if (isResolving) event.preventDefault();
              }}
              className={`inline-flex items-center gap-1.5 rounded border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200 transition hover:bg-amber-500/20 ${isResolving ? "cursor-wait opacity-50" : ""}`}
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />Download / Open
            </a>
            {isResolving && <span role="status" className="text-[10px] text-stone-500">Resolving playback link...</span>}
          </div>
          {resolutionMessage && <p role="status" className="text-[10px] leading-relaxed text-stone-500">{resolutionMessage}</p>}
          {copyError && <p role="alert" className="text-[10px] text-red-300">{copyError}</p>}
          {downloadError && <p role="alert" aria-live="assertive" className="rounded border border-red-500/30 bg-red-950/30 px-2.5 py-2 text-xs text-red-200">{downloadError}</p>}
        </>}
      </div>
    </details>
  </div>;
}
