"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";
import { formatSubtitlesForDisplay } from "@/lib/subtitles";
import type { CaptionDisplayMode, CaptionMaxWidth } from "@/types/lesson";

export function useMediaSubtitles(
  subtitlesVtt?: string,
  enabled = false,
  mediaRef?: RefObject<HTMLMediaElement | null>,
  displayMode: CaptionDisplayMode = "compact",
  maxWidth: CaptionMaxWidth = "medium",
) {
  const [trackElement, setTrackElement] = useState<HTMLTrackElement | null>(null);
  const trackRef = useCallback((element: HTMLTrackElement | null) => setTrackElement(element), []);
  const [trackUrl, setTrackUrl] = useState("");
  const [activeCaption, setActiveCaption] = useState("");

  useEffect(() => {
    const vtt = enabled ? formatSubtitlesForDisplay(subtitlesVtt || "", displayMode, maxWidth) : "";
    setActiveCaption("");
    if (!vtt) {
      setTrackUrl("");
      return;
    }

    const url = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
    setTrackUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [displayMode, enabled, maxWidth, subtitlesVtt]);

  useEffect(() => {
    if (!trackElement || !trackUrl) return;

    const track = trackElement.track;
    track.mode = "hidden";
    const keepTrackHidden = () => {
      if (track.mode !== "hidden") track.mode = "hidden";
    };
    const updateCaption = () => {
      keepTrackHidden();
      const cues = Array.from(track.activeCues || []);
      const currentTime = mediaRef?.current?.currentTime;
      const activeCues = cues.filter((cue) =>
        currentTime === undefined || (cue.startTime <= currentTime && currentTime < cue.endTime),
      );
      const activeCue = activeCues.reduce<TextTrackCue | undefined>(
        (latest, cue) => !latest || cue.startTime >= latest.startTime ? cue : latest,
        undefined,
      );
      const cueText = activeCue && "text" in activeCue ? activeCue.text : "";
      setActiveCaption(typeof cueText === "string" ? cueText : "");
    };
    track.addEventListener("cuechange", updateCaption);
    trackElement.addEventListener("load", updateCaption);
    const media = mediaRef?.current;
    media?.textTracks.addEventListener("change", keepTrackHidden);
    media?.addEventListener("timeupdate", updateCaption);
    media?.addEventListener("seeking", updateCaption);
    media?.addEventListener("seeked", updateCaption);
    media?.addEventListener("ratechange", updateCaption);
    updateCaption();
    return () => {
      track.removeEventListener("cuechange", updateCaption);
      trackElement.removeEventListener("load", updateCaption);
      media?.textTracks.removeEventListener("change", keepTrackHidden);
      media?.removeEventListener("timeupdate", updateCaption);
      media?.removeEventListener("seeking", updateCaption);
      media?.removeEventListener("seeked", updateCaption);
      media?.removeEventListener("ratechange", updateCaption);
    };
  }, [mediaRef, trackElement, trackUrl]);

  return { trackRef, trackUrl, activeCaption };
}
