"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { parseInteractiveTranscript } from "@/lib/transcripts";
import { CAPTION_MAX_WIDTH_PERCENT } from "@/lib/subtitles";
import { useMediaSubtitles } from "@/components/shared/use-media-subtitles";
import type { CaptionBackground, CaptionDisplayMode, CaptionFontWeight, CaptionMaxWidth } from "@/types/lesson";

interface InteractiveVideoBlockProps {
  videoUrl: string;
  title?: string;
  playbackRate?: number;
  subtitlesEnabled?: boolean;
  subtitlesVtt?: string;
  captionDisplayMode?: CaptionDisplayMode;
  captionMaxWidth?: CaptionMaxWidth;
  captionFontWeight?: CaptionFontWeight;
  captionBackground?: CaptionBackground;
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

function applyPlaybackRate(video: HTMLVideoElement, rate: number) {
  video.defaultPlaybackRate = rate;
  video.preservesPitch = true;
  if (video.playbackRate !== rate) video.playbackRate = rate;
}

export function InteractiveVideoBlock({
  videoUrl,
  title,
  playbackRate: configuredPlaybackRate = 1,
  subtitlesEnabled = false,
  subtitlesVtt,
  captionDisplayMode = "compact",
  captionMaxWidth = "medium",
  captionFontWeight = "bold",
  captionBackground = "dark-translucent",
  transcript,
  transcriptLocked = false,
  editable = false,
  showTranscript = true,
  transcriptOpenByDefault = false,
}: InteractiveVideoBlockProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const loadedIframeSrcRef = useRef("");
  const [isTranscriptExpanded, setIsTranscriptExpanded] = useState(transcriptOpenByDefault);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState("");
  const safeConfiguredRate = Number.isFinite(configuredPlaybackRate) && configuredPlaybackRate > 0 ? configuredPlaybackRate : 1;
  const [playbackRate, setPlaybackRate] = useState(safeConfiguredRate);
  const playbackRateRef = useRef(safeConfiguredRate);
  const { trackRef, trackUrl, activeCaption } = useMediaSubtitles(
    subtitlesVtt,
    subtitlesEnabled,
    videoRef,
    captionDisplayMode,
    captionMaxWidth,
  );
  const transcriptId = useId();
  const transcriptLines = parseInteractiveTranscript(transcript || "");
  const embedUrl = getVideoEmbedUrl(videoUrl);
  const directVideoUrl = !embedUrl && /^https?:\/\//i.test(videoUrl.trim()) ? videoUrl.trim() : "";

  useEffect(() => {
    if (transcriptOpenByDefault) setIsTranscriptExpanded(true);
  }, [transcriptOpenByDefault]);

  useEffect(() => {
    playbackRateRef.current = safeConfiguredRate;
    setPlaybackRate(safeConfiguredRate);
    const video = videoRef.current;
    if (video) applyPlaybackRate(video, safeConfiguredRate);
  }, [safeConfiguredRate, directVideoUrl, videoUrl]);

  useEffect(() => {
    setCaptionsOn(false);
  }, [videoUrl, subtitlesEnabled, subtitlesVtt]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === playerContainerRef.current);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const changePlaybackRate = (rate: number) => {
    playbackRateRef.current = rate;
    setPlaybackRate(rate);
    if (videoRef.current) applyPlaybackRate(videoRef.current, rate);
  };

  const toggleFullscreen = async () => {
    const container = playerContainerRef.current;
    if (!container) return;
    setFullscreenError("");
    try {
      if (document.fullscreenElement === container) {
        await document.exitFullscreen();
      } else {
        await container.requestFullscreen();
      }
    } catch (error) {
      console.error("Could not toggle lesson video fullscreen:", error);
      setFullscreenError("Fullscreen mode is unavailable in this browser.");
    }
  };

  const toggleCaptions = () => {
    setCaptionsOn((visible) => !visible);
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
        <div ref={playerContainerRef} className="fluentia-video-player overflow-hidden rounded border border-border bg-background fullscreen:fixed fullscreen:inset-0 fullscreen:z-[100] fullscreen:flex fullscreen:h-screen fullscreen:w-screen fullscreen:flex-col fullscreen:justify-center fullscreen:rounded-none fullscreen:border-0 fullscreen:bg-black">
          <div className="flex items-center justify-end gap-2 border-b border-border px-2 py-1.5">
            {trackUrl && <button type="button" onClick={toggleCaptions} aria-label={captionsOn ? "Turn captions off" : "Turn captions on"} aria-pressed={captionsOn} className={`rounded border px-2 py-1 text-[10px] ${captionsOn ? "border-amber-500/40 text-amber-400" : "border-border text-stone-400 hover:text-stone-200"}`}>CC</button>}
            <label className="flex items-center gap-1.5 text-[10px] text-stone-500">Speed
              <select value={playbackRate} onChange={(event) => changePlaybackRate(Number(event.target.value))} aria-label={`${title || "Lesson video"} playback speed`} className="rounded border border-border bg-background px-1.5 py-1 text-[10px] text-stone-300 [color-scheme:dark]">
                {!([0.75, 0.85, 0.9, 1, 1.1, 1.25, 1.5, 2] as number[]).includes(playbackRate) && <option value={playbackRate}>{playbackRate}x</option>}
                {[0.75, 0.85, 0.9, 1, 1.1, 1.25, 1.5, 2].map((rate) => <option key={rate} value={rate}>{rate === 1 ? "1x (Normal)" : `${rate}x`}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => void toggleFullscreen()} aria-label={isFullscreen ? "Exit fullscreen video" : "Enter fullscreen video"} className="rounded border border-border px-2 py-1 text-[10px] text-stone-300 hover:border-amber-500/40 hover:text-amber-400">{isFullscreen ? "Exit fullscreen" : "Fullscreen"}</button>
          </div>
          <div className={`relative flex min-h-0 items-center justify-center ${isFullscreen ? "flex-1" : ""}`}>
            <video
              ref={videoRef}
              src={directVideoUrl}
              controls
              controlsList="nofullscreen"
              preload="metadata"
              onLoadedMetadata={(event) => applyPlaybackRate(event.currentTarget, playbackRateRef.current)}
              onPlay={(event) => {
                if (event.currentTarget.playbackRate !== playbackRateRef.current) {
                  applyPlaybackRate(event.currentTarget, playbackRateRef.current);
                }
              }}
              className={`fluentia-video ${isFullscreen ? "max-h-[calc(100vh-3rem)]" : "max-h-[480px]"} w-full bg-black`}
              aria-label={title || "Lesson video"}
            >
              {trackUrl && <track ref={trackRef} kind="captions" src={trackUrl} srcLang="en" label="Captions" />}
            </video>
            {captionsOn && activeCaption && <div
              className="fluentia-caption-text fluentia-video-caption"
              data-caption-background={captionBackground}
              data-caption-font-weight={captionFontWeight}
              style={{ width: `${CAPTION_MAX_WIDTH_PERCENT[captionMaxWidth]}%` }}
              aria-live="polite"
            >{activeCaption}</div>}
          </div>
          {fullscreenError && <p className="px-3 py-1 text-center text-[11px] text-red-300" role="status">{fullscreenError}</p>}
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