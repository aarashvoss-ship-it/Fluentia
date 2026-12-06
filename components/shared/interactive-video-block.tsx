"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { parseInteractiveTranscript } from "@/lib/transcripts";
import { useMediaSubtitles } from "@/components/shared/use-media-subtitles";

interface InteractiveVideoBlockProps {
  videoUrl: string;
  title?: string;
  playbackRate?: number;
  subtitlesEnabled?: boolean;
  subtitlesVtt?: string;
  transcript?: string;
  transcriptLocked?: boolean;
  editable?: boolean;
  showTranscript?: boolean;
  transcriptOpenByDefault?: boolean;
}

function getVideoEmbedUrl(url: string) {
  try {
    const parsedUrl = new URL(url);
    let embedUrl = "";
    if (parsedUrl.hostname === "youtu.be") {
      embedUrl = `https://www.youtube.com/embed/${parsedUrl.pathname.slice(1)}`;
    } else if (parsedUrl.hostname.endsWith("youtube.com") && parsedUrl.pathname === "/watch") {
      const videoId = parsedUrl.searchParams.get("v");
      embedUrl = videoId ? `https://www.youtube.com/embed/${videoId}` : "";
    } else if (parsedUrl.hostname.endsWith("youtube.com") && parsedUrl.pathname.startsWith("/embed/")) {
      embedUrl = url;
    } else if (parsedUrl.hostname === "vimeo.com" || parsedUrl.hostname.endsWith(".vimeo.com")) {
      const videoId = parsedUrl.pathname.match(/^\/(?:video\/)?(\d+)/)?.[1];
      if (videoId) {
        const embed = new URL(`https://player.vimeo.com/video/${videoId}`);
        const privacyHash = parsedUrl.pathname.split("/").filter(Boolean).find((part) => part !== videoId && !/^\d+$/.test(part));
        if (privacyHash) embed.searchParams.set("h", privacyHash);
        embedUrl = embed.toString();
      }
    }
    if (!embedUrl) return "";

    const embed = new URL(embedUrl);
    embed.searchParams.set("enablejsapi", "1");
    embed.searchParams.set("origin", window.location.origin);
    embed.searchParams.set("widget_referrer", window.location.origin);
    embed.searchParams.set("playsinline", "1");
    embed.searchParams.set("rel", "0");
    return embed.toString();
  } catch {
    return "";
  }
}

export function InteractiveVideoBlock({
  videoUrl,
  title,
  playbackRate: configuredPlaybackRate = 1,
  subtitlesEnabled = false,
  subtitlesVtt,
  transcript,
  transcriptLocked = false,
  editable = false,
  showTranscript = true,
  transcriptOpenByDefault = false,
}: InteractiveVideoBlockProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const loadedIframeSrcRef = useRef("");
  const [isTranscriptExpanded, setIsTranscriptExpanded] = useState(transcriptOpenByDefault);
  const [captionsOn, setCaptionsOn] = useState(false);
  const safeConfiguredRate = Number.isFinite(configuredPlaybackRate) && configuredPlaybackRate > 0 ? configuredPlaybackRate : 1;
  const [playbackRate, setPlaybackRate] = useState(safeConfiguredRate);
  const { trackRef, trackUrl, activeCaption } = useMediaSubtitles(subtitlesVtt, subtitlesEnabled);
  const transcriptId = useId();
  const transcriptLines = parseInteractiveTranscript(transcript || "");
  const embedUrl = getVideoEmbedUrl(videoUrl);
  const directVideoUrl = !embedUrl && /^https?:\/\//i.test(videoUrl.trim()) ? videoUrl.trim() : "";

  useEffect(() => {
    if (transcriptOpenByDefault) setIsTranscriptExpanded(true);
  }, [transcriptOpenByDefault]);

  useEffect(() => {
    setPlaybackRate(safeConfiguredRate);
    setCaptionsOn(false);
  }, [safeConfiguredRate, videoUrl, subtitlesEnabled, subtitlesVtt]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) video.playbackRate = playbackRate;
  }, [directVideoUrl, playbackRate]);

  const applyPlaybackRate = (video: HTMLVideoElement) => {
    video.playbackRate = playbackRate;
  };

  const seekToTimestamp = (seconds: number) => {
    const iframe = iframeRef.current;
    if (!iframe?.contentWindow || loadedIframeSrcRef.current !== iframe.src) return;
    let targetOrigin: string;
    try {
      targetOrigin = new URL(iframe.src).origin;
    } catch {
      return;
    }
    if (targetOrigin !== "https://www.youtube.com") return;
    iframe.contentWindow.postMessage(
      JSON.stringify({ event: "command", func: "seekTo", args: [seconds, true] }),
      targetOrigin,
    );
  };

  return (
    <div className="space-y-3">
      {embedUrl ? (
        <div className="aspect-video overflow-hidden rounded border border-border bg-background">
          <iframe
            ref={iframeRef}
            src={embedUrl}
            title={title || "Lesson video"}
            className="h-full w-full"
            allow="autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            onLoad={(event) => {
              loadedIframeSrcRef.current = event.currentTarget.src;
            }}
            allowFullScreen
          />
        </div>
      ) : directVideoUrl ? (
        <div className="overflow-hidden rounded border border-border bg-background">
          <div className="flex items-center justify-end gap-2 border-b border-border px-2 py-1.5">
            {trackUrl && <button type="button" onClick={() => setCaptionsOn((on) => !on)} aria-pressed={captionsOn} className={`rounded border px-2 py-1 text-[10px] ${captionsOn ? "border-amber-500/40 text-amber-400" : "border-border text-stone-400 hover:text-stone-200"}`}>CC</button>}
            <label className="flex items-center gap-1.5 text-[10px] text-stone-500">Speed
              <select value={playbackRate} onChange={(event) => setPlaybackRate(Number(event.target.value))} aria-label={`${title || "Lesson video"} playback speed`} className="rounded border border-border bg-background px-1.5 py-1 text-[10px] text-stone-300 [color-scheme:dark]">
                {!([0.75, 0.85, 0.9, 1, 1.1, 1.25, 1.5, 2] as number[]).includes(playbackRate) && <option value={playbackRate}>{playbackRate}x</option>}
                {[0.75, 0.85, 0.9, 1, 1.1, 1.25, 1.5, 2].map((rate) => <option key={rate} value={rate}>{rate === 1 ? "1x (Normal)" : `${rate}x`}</option>)}
              </select>
            </label>
          </div>
          <div className="relative">
            <video
              ref={videoRef}
              src={directVideoUrl}
              controls
              preload="metadata"
              onLoadedMetadata={(event) => applyPlaybackRate(event.currentTarget)}
              onPlay={(event) => applyPlaybackRate(event.currentTarget)}
              className="max-h-[480px] w-full bg-black"
              aria-label={title || "Lesson video"}
            >
              {trackUrl && <track ref={trackRef} kind="captions" src={trackUrl} srcLang="en" label="Captions" />}
            </video>
            {captionsOn && activeCaption && <div className="pointer-events-none absolute bottom-12 left-1/2 w-[min(90%,48rem)] -translate-x-1/2 rounded bg-black/75 px-4 py-2 text-center text-base leading-relaxed text-white" aria-live="polite">{activeCaption}</div>}
          </div>
        </div>
      ) : editable ? (
        <div className="rounded border border-dashed border-border p-4 text-xs text-stone-500">Add a video URL to preview this block.</div>
      ) : null}

      {showTranscript && !transcriptLocked && transcriptLines.length > 0 && (
        <div className="rounded border border-border bg-background/50" aria-label="Interactive transcript">
          <button
            type="button"
            onClick={() => setIsTranscriptExpanded((expanded) => !expanded)}
            aria-expanded={isTranscriptExpanded}
            aria-controls={transcriptId}
            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs  text-stone-300 transition hover:bg-amber-500/20 hover:text-amber-400"
          >
            <span>Show / Hide Transcript</span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-amber-400 transition-transform duration-300 ease-in-out ${isTranscriptExpanded ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
          {isTranscriptExpanded && (
            <div id={transcriptId} className="max-h-[320px] overflow-y-auto overscroll-contain border-t border-border scroll-smooth pr-2">
              <div className="space-y-1 p-2">
                {transcriptLines.map((line) => (
                  <button
                    key={`${line.seconds}-${line.text}`}
                    type="button"
                    onClick={() => seekToTimestamp(line.seconds)}
                    className="flex w-full min-w-0 items-start gap-2 rounded px-2 py-1.5 text-left text-xs text-stone-300 transition hover:bg-amber-500/20 hover:text-amber-400"
                  >
                    <span className="shrink-0 rounded border border-amber-500/40 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-amber-400">[{line.timestamp}]</span>
                    <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{line.text}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}