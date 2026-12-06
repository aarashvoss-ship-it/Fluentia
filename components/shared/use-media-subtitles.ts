"use client";

import { useEffect, useRef, useState } from "react";
import { normalizeSubtitlesToVtt } from "@/lib/subtitles";

export function useMediaSubtitles(subtitlesVtt?: string, enabled = false, captionsVisible = false) {
  const trackRef = useRef<HTMLTrackElement | null>(null);
  const [trackUrl, setTrackUrl] = useState("");
  const [activeCaption, setActiveCaption] = useState("");

  useEffect(() => {
    const vtt = enabled ? normalizeSubtitlesToVtt(subtitlesVtt || "") : "";
    setActiveCaption("");
    if (!vtt) {
      setTrackUrl("");
      return;
    }

    const url = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
    setTrackUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [enabled, subtitlesVtt]);

  useEffect(() => {
    const element = trackRef.current;
    if (!element || !trackUrl) return;

    const track = element.track;
    const syncTrackMode = () => {
      track.mode = captionsVisible ? "showing" : "hidden";
    };
    syncTrackMode();
    const updateCaption = () => {
      const cues = Array.from(track.activeCues || []);
      setActiveCaption(cues
        .map((cue) => ("text" in cue ? cue.text : ""))
        .filter(Boolean)
        .join("\n"));
    };
    track.addEventListener("cuechange", updateCaption);
    element.addEventListener("load", syncTrackMode);
    element.addEventListener("load", updateCaption);
    return () => {
      track.removeEventListener("cuechange", updateCaption);
      element.removeEventListener("load", syncTrackMode);
      element.removeEventListener("load", updateCaption);
    };
  }, [captionsVisible, trackUrl]);

  return { trackRef, trackUrl, activeCaption };
}
