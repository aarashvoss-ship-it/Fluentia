"use client";

import React, { useContext, useEffect, useId, useRef, useState } from "react";
import { CaptionBackground, CaptionDisplayMode, CaptionFontWeight, CaptionMaxWidth, CaptionStyleOptions, ContentBlock, ContentBlockType, ExerciseQuestionType, OptionIndexingStyle, QuizQuestion, STUDY_STEPS, StudyStepId, StrictStepContent } from "@/types/lesson";
import { useLessonEditorStore } from "@/lib/lesson-editor-store";
import { CustomAudioPlayer } from "@/components/study-room/custom-audio-player";
import { InteractiveVideoBlock } from "@/components/shared/interactive-video-block";
import { MarkdownContent } from "@/components/study-room/markdown-content";
import { FillInBlanksMarkdown } from "@/components/study-room/fill-in-blanks-markdown";
import { WritingBlockEditor } from "@/components/shared/writing-block";
import {
  getQuizQuestionAcceptableAnswers,
  getQuizQuestionPrompt,
  getQuizQuestionSectionHeader,
  getQuizQuestionWordBank,
  normalizeQuizQuestionType,
  parseFillInBlanks,
} from "@/lib/fill-in-blanks";
import { uploadLessonAsset, uploadLessonMedia } from "@/services/storage-service";
import { DynamicLucideIcon } from "@/components/shared/lucide-icon-picker";
import { LessonBuilderFormattingContext } from "@/components/shared/lesson-builder-formatting-context";
import { TiptapEditor } from "@/components/shared/tiptap-editor";
import { WordCountedTextarea } from "@/components/shared/word-counted-textarea";
import { parseInteractiveTranscript } from "@/lib/transcripts";
import { normalizeSubtitlesToVtt } from "@/lib/subtitles";
import { deleteAsset } from "@/services/asset-service";
import { CircleHelp, ExternalLink, Eye, FileText, GripVertical, Image, Layers, LoaderCircle, Mic, MoveDown, MoveUp, PenLine, Plus, Rocket, Save, Trash2, Type, UploadCloud, Video, X, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Square } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Tooltip } from "@/components/shared/tooltip";
import { DeleteConfirmationDialog, type DeleteConfirmationRequest } from "@/components/shared/delete-confirmation-dialog";

async function deleteAssetBestEffort(url: string, context: string): Promise<boolean> {
  try {
    await deleteAsset(url);
    return true;
  } catch (error) {
    console.error(`${context}:`, error);
    return false;
  }
}

function getContentBlockAssetUrl(block: ContentBlock): string {
  switch (block.type) {
    case "audio": return block.audioUrl;
    case "image": return block.imageUrl;
    case "video": return block.videoUrl;
    case "resource": return block.resourceUrl;
    default: return "";
  }
}

const defaultBlockTitles = new Set([
  "text block",
  "audio lesson",
  "video lesson",
  "image",
  "document",
  "question",
  "fill in the blanks",
  "writing prompt",
  "quiz / exercise",
]);

const BLOCK_PICKER_OPTIONS: {
  type: ContentBlockType;
  label: string;
  description: string;
  icon: LucideIcon;
}[] = [
  { type: "text", label: "Text", description: "Add formatted lesson content and student response fields.", icon: Type },
  { type: "audio", label: "Audio", description: "Embed audio and optional transcripts or voice responses.", icon: Mic },
  { type: "video", label: "Video", description: "Add a video lesson with optional transcript and reflection.", icon: Video },
  { type: "image", label: "Image", description: "Show an image with an optional caption.", icon: Image },
  { type: "resource", label: "Resource", description: "Link a document or external learning resource.", icon: FileText },
  { type: "quiz", label: "Quiz", description: "Create an exercise with questions and answer keys.", icon: CircleHelp },
  { type: "fill-in-the-blanks", label: "Fill in the Blanks", description: "Create a standalone cloze exercise with answers and an optional word bank.", icon: CircleHelp },
  { type: "writing", label: "Writing", description: "Set a writing task with guidance and word-count limits.", icon: PenLine },
];

function isDefaultBlockTitle(title: string): boolean {
  return defaultBlockTitles.has(title.trim().toLowerCase());
}

interface LessonTailorEditorProps {
  content: StrictStepContent;
  onChange?: (updatedContent: StrictStepContent) => void;
  onPreview?: () => void;
  onActiveStepChange?: (step: Exclude<StudyStepId, "results">) => void;
  sidebarBlocksByStep?: Partial<Record<StudyStepId, { id: string; title: string; body: string }[]>>;
  activeStepOverride?: StudyStepId;
  hideStageNavigation?: boolean;
  onAddBlockMenuReady?: (openMenu: () => void) => void;
}

interface LessonBuilderSidebarProps {
  content: StrictStepContent;
  activeStep: StudyStepId;
  onStepChange: (step: Exclude<StudyStepId, "results">) => void;
  onAddContentBlock?: () => void;
  onPreview?: () => void;
  onPopOut?: () => void;
  onSaveChanges?: () => void;
  onPublish?: () => void;
  onUnpublish?: () => void;
  lessonStatus: "draft" | "published";
  isPublishing?: boolean;
  saveStatus?: string;
  publishStatus?: string;
  canUnpublish?: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onNavigateToBlock: (step: Exclude<StudyStepId, "results">, blockId: string) => void;
}

export function LessonBuilderSidebar({
  content,
  activeStep,
  onStepChange,
  onAddContentBlock,
  onPreview,
  onPopOut,
  onSaveChanges,
  onPublish,
  onUnpublish,
  lessonStatus,
  isPublishing = false,
  saveStatus,
  publishStatus,
  canUnpublish = true,
  collapsed,
  onToggleCollapsed,
  onNavigateToBlock,
}: LessonBuilderSidebarProps) {
  const editableSteps = STUDY_STEPS.filter((stage) => stage.id !== "results") as Array<
    (typeof STUDY_STEPS)[number] & { id: Exclude<StudyStepId, "results"> }
  >;
  const getBlocks = (step: StudyStepId): ContentBlock[] =>
    (((content[step] || {}) as { blocks?: ContentBlock[] }).blocks || []);
  const allLessonBlocks = editableSteps.flatMap((step) => getBlocks(step.id));
  const activeBlockCount = allLessonBlocks.filter((block) => block.is_active !== false && block.enabled !== false).length;

  return (
    <aside className={`sticky top-0 hidden h-screen shrink-0 transition-[width] duration-300 ease-in-out md:block ${collapsed ? "w-14" : "w-64"}`}>
      <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-surface/80">
        <div className={`flex shrink-0 items-center border-b border-border p-3 ${collapsed ? "justify-center" : "justify-between"}`}>
          {!collapsed && <p className="truncate text-xs font-semibold uppercase tracking-[0.12em] text-amber-400">Builder Navigation</p>}
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? "Expand builder sidebar" : "Collapse builder sidebar"}
            aria-expanded={!collapsed}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-border text-stone-300 transition hover:border-amber-500/40 hover:text-amber-400"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {!collapsed && (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
            <section aria-label="Primary actions">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-500">Quick Actions</p>
              <div className="space-y-2">
                {onAddContentBlock && (
                  <button
                    type="button"
                    onClick={onAddContentBlock}
                    className="flex w-full items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-left text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20 hover:text-amber-200"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Content Block
                  </button>
                )}
                {onPreview && (
                  <button
                    type="button"
                    onClick={onPreview}
                    className="flex w-full items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-left text-xs text-stone-300 transition hover:border-amber-500/40 hover:text-white"
                  >
                    <Eye className="h-3.5 w-3.5 text-amber-400" /> Student View
                  </button>
                )}
                {onPopOut && (
                  <button
                    type="button"
                    onClick={onPopOut}
                    className="flex w-full items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-left text-xs text-stone-300 transition hover:border-amber-500/40 hover:text-white"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-amber-400" /> Pop-out View
                  </button>
                )}
              </div>
            </section>

            <nav aria-label="Lesson stage navigator">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-500">Stages</p>
              <div className="space-y-1">
                {editableSteps.map((stage) => {
                  const isActive = activeStep === stage.id;
                  const stageBlockCount = getBlocks(stage.id).length;
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      onClick={() => onStepChange(stage.id)}
                      aria-current={isActive ? "step" : undefined}
                      className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs transition ${isActive ? "bg-amber-500/10 text-amber-400" : "text-stone-400 hover:bg-background hover:text-stone-200"}`}
                    >
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[9px] ${isActive ? "border-amber-500/50 bg-amber-500/20" : "border-border"}`}>{stage.stepNumber}</span>
                      <span className="min-w-0 flex-1 truncate">{stage.label}</span>
                      <span className="text-[10px] text-stone-500">{stageBlockCount}</span>
                    </button>
                  );
                })}
              </div>
            </nav>

            <nav aria-label="Lesson block outline">
              <p className="mb-2 truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-500">Lesson Outline</p>
              <div className="space-y-1">
                {editableSteps.map((stage) => {
                  const stageBlocks = getBlocks(stage.id);
                  return (
                    <details key={stage.id} className="rounded">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded px-2 py-1.5 text-[11px] text-stone-400 hover:bg-background hover:text-stone-200">
                        <span className="truncate">{stage.label}</span>
                        <span className="shrink-0 text-[10px] text-stone-600">{stageBlocks.length}</span>
                      </summary>
                      {stageBlocks.length > 0 ? (
                        <div className="ml-2 border-l border-border py-1 pl-1">
                          {stageBlocks.map((block, index) => (
                            <button
                              key={block.id}
                              type="button"
                              onClick={() => onNavigateToBlock(stage.id, block.id)}
                              className="flex w-full min-w-0 items-center gap-2 rounded px-2 py-1.5 text-left text-[11px] text-stone-500 transition hover:bg-background hover:text-amber-300"
                            >
                              <span className="shrink-0 text-stone-600">{index + 1}.</span>
                              <span className="truncate">{block.title || `${block.type} block`}</span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="px-3 py-1 text-[10px] text-stone-600">No blocks</p>
                      )}
                    </details>
                  );
                })}
              </div>
            </nav>

          </div>
        )}
        <footer className="mt-auto shrink-0 border-t border-border bg-surface p-3">
          {collapsed ? (
            <div className="flex flex-col items-center gap-2">
              <Tooltip content={`Stages with content: ${editableSteps.filter((stage) => getBlocks(stage.id).length > 0).length}/6 · Active blocks: ${activeBlockCount}/${allLessonBlocks.length}`}>
                <span className="flex h-8 w-8 items-center justify-center rounded border border-border text-[9px] font-semibold text-stone-300" aria-label={`Active blocks ${activeBlockCount} of ${allLessonBlocks.length}`}>
                  {activeBlockCount}/{allLessonBlocks.length}
                </span>
              </Tooltip>
              {onSaveChanges && <Tooltip content="Save changes"><button type="button" onClick={onSaveChanges} aria-label="Save changes" className="flex h-8 w-8 items-center justify-center rounded border border-border text-amber-300 hover:bg-amber-500/10"><Save className="h-3.5 w-3.5" /></button></Tooltip>}
              {lessonStatus === "published"
                ? onUnpublish && <Tooltip content="Unpublish lesson"><button type="button" onClick={onUnpublish} disabled={isPublishing || !canUnpublish} aria-label="Unpublish lesson" className="flex h-8 w-8 items-center justify-center rounded border border-border text-stone-300 hover:bg-white/5 disabled:opacity-50"><Rocket className="h-3.5 w-3.5" /></button></Tooltip>
                : onPublish && <Tooltip content="Publish lesson"><button type="button" onClick={onPublish} disabled={isPublishing} aria-label="Publish lesson" className="flex h-8 w-8 items-center justify-center rounded border border-amber-500/40 text-amber-300 hover:bg-amber-500/10 disabled:opacity-50"><Rocket className="h-3.5 w-3.5" /></button></Tooltip>}
            </div>
          ) : (
            <section aria-label="Lesson status and actions">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-500">Lesson Status</p>
              <div className="mb-3 space-y-1 text-[11px]">
                <p className="flex justify-between gap-2 text-stone-400"><span>Stages with content</span><span className="text-stone-200">{editableSteps.filter((stage) => getBlocks(stage.id).length > 0).length}/6</span></p>
                <p className="flex justify-between gap-2 text-stone-400"><span>Active blocks</span><span className="text-emerald-300">{activeBlockCount}/{allLessonBlocks.length}</span></p>
                <p className="flex justify-between gap-2 text-stone-400"><span>Visibility</span><span className={lessonStatus === "published" ? "text-emerald-300" : "text-amber-300"}>{lessonStatus === "published" ? "Published" : "Draft"}</span></p>
                {saveStatus && <p className="truncate text-stone-500" role="status">{saveStatus}</p>}
                {publishStatus && <p className="line-clamp-2 text-amber-300" role="status">{publishStatus}</p>}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {onSaveChanges && <button type="button" onClick={onSaveChanges} className="inline-flex min-w-0 items-center justify-center gap-1.5 rounded-md bg-amber-500/20 px-2 py-2 text-[11px] font-semibold text-amber-300 transition hover:bg-amber-500/30"><Save className="h-3.5 w-3.5 shrink-0" />Save Changes</button>}
                {lessonStatus === "published"
                  ? onUnpublish && <button type="button" onClick={onUnpublish} disabled={isPublishing || !canUnpublish} className="inline-flex min-w-0 items-center justify-center gap-1.5 rounded-md border border-border px-2 py-2 text-[11px] text-stone-300 transition hover:border-red-400 hover:text-red-300 disabled:opacity-50"><Rocket className="h-3.5 w-3.5 shrink-0" />Unpublish</button>
                  : onPublish && <button type="button" onClick={onPublish} disabled={isPublishing} className="inline-flex min-w-0 items-center justify-center gap-1.5 rounded-md border border-border px-2 py-2 text-[11px] text-stone-300 transition hover:border-amber-500/40 hover:text-amber-300 disabled:opacity-50"><Rocket className="h-3.5 w-3.5 shrink-0" />Publish</button>}
              </div>
            </section>
          )}
        </footer>
      </div>
    </aside>
  );
}

function QuestionSettings({ value, onChange }: { value?: OptionIndexingStyle; onChange: (value: OptionIndexingStyle) => void }) {
  return (
    <label className="block text-xs text-stone-500">
      Option Indexing Style
      <select value={value || "none"} onChange={(event) => onChange(event.target.value as OptionIndexingStyle)} className="mt-1 w-full rounded border border-border bg-background p-2 text-xs text-stone-200 [color-scheme:dark]" aria-label="Option Indexing Style">
        <option value="alphabetical">Alphabetical (A, B, C, D)</option>
        <option value="numeric">Numeric (1, 2, 3, 4)</option>
        <option value="none">None (Plain Buttons)</option>
      </select>
    </label>
  );
}

const MEDIA_PLAYBACK_RATES = [0.75, 0.85, 0.9, 1, 1.1, 1.25];

function PlaybackRateSetting({ value, onChange, label }: { value?: number; onChange: (value: number) => void; label: string }) {
  const rate = Number.isFinite(value) && (value || 0) > 0 ? value! : 1;
  return (
    <label className="block text-xs text-stone-500">
      Playback Speed
      <select value={rate} onChange={(event) => onChange(Number(event.target.value))} aria-label={`${label} playback speed`} className="mt-1 w-full rounded border border-border bg-background p-2 text-xs text-stone-200 [color-scheme:dark]">
        {!MEDIA_PLAYBACK_RATES.includes(rate) && <option value={rate}>{rate}x</option>}
        {MEDIA_PLAYBACK_RATES.map((item) => <option key={item} value={item}>{item === 1 ? "1x (Normal)" : `${item}x`}</option>)}
      </select>
    </label>
  );
}

function SubtitlesSetting({
  enabled,
  subtitlesVtt,
  captionDisplayMode,
  captionMaxWidth,
  captionFontWeight,
  captionBackground,
  onEnabledChange,
  onSubtitlesChange,
  onCaptionStyleChange,
  label,
}: {
  enabled?: boolean;
  subtitlesVtt?: string;
  captionDisplayMode?: CaptionDisplayMode;
  captionMaxWidth?: CaptionMaxWidth;
  captionFontWeight?: CaptionFontWeight;
  captionBackground?: CaptionBackground;
  onEnabledChange: (enabled: boolean) => void;
  onSubtitlesChange: (value: string) => void;
  onCaptionStyleChange: (patch: Partial<CaptionStyleOptions>) => void;
  label: string;
}) {
  const inputId = useId();
  const [error, setError] = useState("");

  const loadSubtitleFile = async (file?: File) => {
    if (!file) return;
    if (!/\.(vtt|srt)$/i.test(file.name)) {
      setError("Choose a WebVTT (.vtt) or SubRip (.srt) subtitle file.");
      return;
    }
    try {
      onSubtitlesChange(normalizeSubtitlesToVtt(await file.text()));
      setError("");
    } catch (loadError) {
      console.error("Subtitle file could not be read:", loadError);
      setError("The subtitle file could not be read. Try another file.");
    }
  };

  return (
    <div className="space-y-2 rounded border border-border bg-background/60 p-3">
      <label className="flex cursor-pointer items-center gap-2 text-xs text-stone-300">
        <input type="checkbox" checked={enabled === true} onChange={(event) => onEnabledChange(event.target.checked)} className="h-4 w-4 accent-amber-500" />
        Enable Subtitles
      </label>
      {enabled === true && (
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-[11px] text-stone-500">Caption Layout
              <select value={captionDisplayMode || "compact"} onChange={(event) => onCaptionStyleChange({ captionDisplayMode: event.target.value as CaptionDisplayMode })} className="mt-1 w-full rounded border border-border bg-background p-2 text-xs text-stone-200 [color-scheme:dark]" aria-label={`${label} caption layout`}>
                <option value="compact">Compact</option>
                <option value="standard">Standard</option>
              </select>
            </label>
            <label className="text-[11px] text-stone-500">Maximum Width
              <select value={captionMaxWidth || "medium"} onChange={(event) => onCaptionStyleChange({ captionMaxWidth: event.target.value as CaptionMaxWidth })} className="mt-1 w-full rounded border border-border bg-background p-2 text-xs text-stone-200 [color-scheme:dark]" aria-label={`${label} caption maximum width`}>
                <option value="narrow">Narrow (~60%)</option>
                <option value="medium">Medium (~75%)</option>
                <option value="wide">Wide (~88%)</option>
              </select>
            </label>
            <label className="text-[11px] text-stone-500">Font Weight
              <select value={captionFontWeight || "bold"} onChange={(event) => onCaptionStyleChange({ captionFontWeight: event.target.value as CaptionFontWeight })} className="mt-1 w-full rounded border border-border bg-background p-2 text-xs text-stone-200 [color-scheme:dark]" aria-label={`${label} caption font weight`}>
                <option value="normal">Normal</option>
                <option value="bold">Bold</option>
              </select>
            </label>
            <label className="text-[11px] text-stone-500">Background
              <select value={captionBackground || "dark-translucent"} onChange={(event) => onCaptionStyleChange({ captionBackground: event.target.value as CaptionBackground })} className="mt-1 w-full rounded border border-border bg-background p-2 text-xs text-stone-200 [color-scheme:dark]" aria-label={`${label} caption background`}>
                <option value="dark-translucent">Dark translucent</option>
                <option value="dark-solid">Dark solid</option>
                <option value="subtle-shadow">Subtle shadow</option>
              </select>
            </label>
          </div>
          <label htmlFor={inputId} className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-border px-2.5 py-1.5 text-[11px] text-stone-300 hover:border-amber-500/40 hover:text-amber-400">
            <UploadCloud className="h-3.5 w-3.5" /> Upload .vtt / .srt
          </label>
          <input id={inputId} type="file" accept=".vtt,.srt,text/vtt,application/x-subrip" className="sr-only" onChange={(event) => void loadSubtitleFile(event.target.files?.[0])} />
          <textarea
            value={subtitlesVtt || ""}
            onChange={(event) => onSubtitlesChange(event.target.value)}
            onBlur={(event) => onSubtitlesChange(normalizeSubtitlesToVtt(event.currentTarget.value))}
            placeholder={"WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nCaption text"}
            rows={5}
            className="w-full resize-y rounded border border-border bg-background p-2 text-xs leading-relaxed text-stone-200 outline-none focus:border-amber-500/40"
            aria-label={`${label} subtitles WebVTT content`}
          />
          <p className="text-[10px] text-stone-500">Paste WebVTT or SRT cues, or upload a subtitle file.</p>
          {error && <p className="text-[11px] text-red-300" role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
}

type MediaBlockType = "image" | "audio" | "video" | "resource";

const mediaRules: Record<MediaBlockType, { accept: string; label: string; description: string }> = {
  image: { accept: "image/*", label: "an image", description: "PNG, JPG, GIF, or WebP" },
  audio: { accept: "audio/*", label: "an audio file", description: "MP3, WAV, OGG, or M4A" },
  video: { accept: "video/*", label: "a video", description: "MP4, WebM, or MOV" },
  resource: { accept: ".pdf,application/pdf", label: "a PDF", description: "PDF documents only" },
};

function MediaAssetInput({
  kind,
  value,
  onChange,
  disabled = false,
  label,
  urlLabel,
  playbackRate,
  subtitlesEnabled,
  subtitlesVtt,
  captionDisplayMode,
  captionMaxWidth,
  captionFontWeight,
  captionBackground,
}: {
  kind: MediaBlockType;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  label?: string;
  urlLabel?: string;
  playbackRate?: number;
  subtitlesEnabled?: boolean;
  subtitlesVtt?: string;
  captionDisplayMode?: CaptionDisplayMode;
  captionMaxWidth?: CaptionMaxWidth;
  captionFontWeight?: CaptionFontWeight;
  captionBackground?: CaptionBackground;
}) {
  const [mode, setMode] = useState<"upload" | "url">(value ? "url" : "upload");
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState<DeleteConfirmationRequest | null>(null);
  const rules = mediaRules[kind];
  const inputId = useId();

  const handleFile = async (file?: File) => {
    if (!file || disabled || isUploading) return;
    setError(null);
    const isPdf = kind === "resource" && (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"));
    if (kind === "resource" ? !isPdf : !file.type.startsWith(`${kind}/`)) {
      setError(`Please choose ${rules.label} with a supported file type.`);
      return;
    }
    setIsUploading(true);
    try {
      const asset = await uploadLessonAsset(file, kind);
      const previousValue = value;
      onChange(asset.url);
      setMode("upload");
      if (previousValue && previousValue !== asset.url) {
        const deleted = await deleteAssetBestEffort(previousValue, "Previous lesson asset cleanup failed");
        if (!deleted) setError("The new file was uploaded, but the previous file could not be deleted from storage.");
      }
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Upload failed. Check the Storage bucket and try again.");
    } finally {
      setIsUploading(false);
    }
  };

  const removeCurrentAsset = async () => {
    if (value) await deleteAsset(value);
    onChange("");
  };

  return (
    <div className="space-y-2 rounded border border-border bg-background/60 p-3">
      <div className="flex rounded border border-border p-0.5" role="tablist" aria-label={`${kind} source`}>
        <button type="button" role="tab" aria-selected={mode === "upload"} onClick={() => setMode("upload")} className={`flex-1 px-2 py-1.5 text-[11px]  ${mode === "upload" ? "bg-amber-500/20 text-amber-400" : "text-stone-400 hover:text-stone-200"}`}>Upload File</button>
        <button type="button" role="tab" aria-selected={mode === "url"} onClick={() => setMode("url")} className={`flex-1 px-2 py-1.5 text-[11px]  ${mode === "url" ? "bg-amber-500/20 text-amber-400" : "text-stone-400 hover:text-stone-200"}`}>External URL</button>
      </div>
      {mode === "url" ? (
        <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={`Paste ${urlLabel || kind} URL`} disabled={disabled} className="w-full rounded border border-border bg-background p-2 text-xs text-stone-200 outline-none focus:border-amber-500/40 disabled:opacity-50" aria-label={urlLabel ? `${urlLabel} URL` : `${kind} external URL`} />
      ) : (
        <>
          <label htmlFor={inputId} onDragOver={(event) => { event.preventDefault(); setIsDragging(true); }} onDragLeave={() => setIsDragging(false)} onDrop={(event) => { event.preventDefault(); setIsDragging(false); void handleFile(event.dataTransfer.files[0]); }} className={`flex cursor-pointer flex-col items-center justify-center rounded border border-dashed p-4 text-center transition ${isDragging ? "border-amber-500/40 bg-amber-500/20" : "border-border hover:border-amber-500/40"} ${disabled || isUploading ? "cursor-not-allowed opacity-60" : ""}`}>
            {isUploading ? <LoaderCircle className="mb-2 h-5 w-5 animate-spin text-amber-400" /> : <UploadCloud className="mb-2 h-5 w-5 text-amber-400" />}
            <span className="text-xs font-semibold text-stone-200">{isUploading ? "Uploading..." : `Drop ${rules.label} here or browse`}</span>
            <span className="mt-1 text-[10px] text-stone-500">{rules.description}</span>
            <input id={inputId} type="file" accept={rules.accept} className="sr-only" disabled={disabled || isUploading} onChange={(event) => void handleFile(event.target.files?.[0])} />
          </label>
          {value && kind !== "audio" && <div className="flex items-center gap-3 rounded border border-emerald-500/30 bg-emerald-500/5 p-2">
            {kind === "image" ? <img src={value} alt="Uploaded media preview" className="h-14 w-20 rounded object-cover" /> : kind === "video" ? <video controls src={value} className="h-14 w-24 rounded object-cover" /> : <FileText className="h-8 w-8 shrink-0 text-amber-400" />}
            <span className="min-w-0 flex-1 truncate text-[11px] text-emerald-200">File uploaded</span>
            <button type="button" onClick={() => setDeleteConfirmation({
              title: `Remove ${kind} from this block?`,
              description: "This removes the current media from the block. This action cannot be undone.",
              onConfirm: removeCurrentAsset,
            })} disabled={disabled || isUploading} className="shrink-0 text-[11px] text-stone-400 underline hover:text-red-300 disabled:opacity-50">Remove / Replace</button>
          </div>}
        </>
      )}
      {value && kind === "audio" && <div className="space-y-2 rounded border border-emerald-500/30 bg-emerald-500/5 p-2">
        <CustomAudioPlayer src={value} label={label || "Audio preview"} playbackRate={playbackRate} subtitlesEnabled={subtitlesEnabled} subtitlesVtt={subtitlesVtt} captionDisplayMode={captionDisplayMode} captionMaxWidth={captionMaxWidth} captionFontWeight={captionFontWeight} captionBackground={captionBackground} />
        <button type="button" onClick={() => setDeleteConfirmation({
          title: "Remove audio from this block?",
          description: "This removes the current media from the block. This action cannot be undone.",
          onConfirm: removeCurrentAsset,
        })} disabled={disabled || isUploading} className="text-[11px] text-stone-400 underline hover:text-red-300 disabled:opacity-50">Remove / Replace</button>
      </div>}
      {error && <p className="text-[11px] text-red-300" role="alert">{error}</p>}
      <DeleteConfirmationDialog request={deleteConfirmation} onCancel={() => setDeleteConfirmation(null)} />
    </div>
  );
}

export function LessonTailorEditor({
  content,
  onChange,
  onPreview,
  onActiveStepChange,
  sidebarBlocksByStep = {},
  activeStepOverride,
  hideStageNavigation = false,
  onAddBlockMenuReady,
}: LessonTailorEditorProps) {
  const lessonBuilderFormatting = useContext(LessonBuilderFormattingContext);
  const [localActiveStep, setLocalActiveStep] = useState<StudyStepId>("warm_up");
  const activeStep = activeStepOverride ?? localActiveStep;
  const addBlockButtonRef = useRef<HTMLButtonElement | null>(null);
  const [isBlockPickerOpen, setIsBlockPickerOpen] = useState(false);
  const [blockInsertIndex, setBlockInsertIndex] = useState(0);
  const [draftContent, setDraftContent] = useState(content);
  const draftContentRef = useRef(content);
  const lastEmittedContentRef = useRef(JSON.stringify(content));
  const localUpdatePendingRef = useRef(false);
  const [openTranscript, setOpenTranscript] = useState<Record<string, boolean>>({});
  const [openReflectionSettings, setOpenReflectionSettings] = useState<Record<string, boolean>>({});
  const [expandedBlocks, setExpandedBlocks] = useState<Record<string, boolean>>({});
  const [expandedBlockOptions, setExpandedBlockOptions] = useState<Record<string, boolean>>({});
  const [draggedBlockId, setDraggedBlockId] = useState<string | null>(null);
  const draggedBlockIdRef = useRef<string | null>(null);
  const [fillBlankModes, setFillBlankModes] = useState<Record<string, "edit" | "preview">>({});
  const [fillBlankPreviewValues, setFillBlankPreviewValues] = useState<Record<string, string>>({});
  const [recordingByBlockId, setRecordingByBlockId] = useState<Record<string, { status: "recording" | "uploading" | "error"; error?: string; elapsed?: number; levels?: number[] }>>({});
  const [deleteConfirmation, setDeleteConfirmation] = useState<DeleteConfirmationRequest | null>(null);
  const recorderRef = useRef<Map<string, MediaRecorder>>(new Map());
  const streamRef = useRef<Map<string, MediaStream>>(new Map());
  const chunksRef = useRef<Map<string, BlobPart[]>>(new Map());
  const discardOnStopRef = useRef<Set<string>>(new Set());
  const timerById = useRef<Map<string, ReturnType<typeof setInterval>>>(new Map());
  const ctxById = useRef<Map<string, AudioContext>>(new Map());
  const animById = useRef<Map<string, number>>(new Map());
  const startAtById = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    onAddBlockMenuReady?.(() => {
      const button = addBlockButtonRef.current;
      button?.scrollIntoView({ behavior: "smooth", block: "center" });
      button?.focus({ preventScroll: true });
      setBlockInsertIndex(getBlocks(activeStep).length);
      setIsBlockPickerOpen(true);
    });
  }, [activeStep, onAddBlockMenuReady]);

  useEffect(() => {
    if (!isBlockPickerOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsBlockPickerOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isBlockPickerOpen]);
  
  // Zustand store integration
  const {
    addBlock,
    updateBlock,
    deleteBlock,
    reorderBlocks,
  } = useLessonEditorStore();

  useEffect(() => {
    const serializedContent = JSON.stringify(content);
    if (localUpdatePendingRef.current) {
      if (serializedContent === lastEmittedContentRef.current) localUpdatePendingRef.current = false;
      return;
    }
    if (serializedContent !== lastEmittedContentRef.current) {
      draftContentRef.current = content;
      setDraftContent(content);
      lastEmittedContentRef.current = serializedContent;
      setExpandedBlocks({});
      setOpenTranscript({});
      setOpenReflectionSettings({});
    }
  }, [content]);

  // Wrapper to handle local state and PostgreSQL-backed lesson updates.
  const handleChange = (updatedContent: StrictStepContent) => {
    localUpdatePendingRef.current = true;
    draftContentRef.current = updatedContent;
    lastEmittedContentRef.current = JSON.stringify(updatedContent);
    setDraftContent(updatedContent);
    if (onChange) {
      onChange(updatedContent);
    }
  };

  const updateStepValue = (step: StudyStepId, field: string, value: unknown) => {
    handleChange({
      ...draftContentRef.current,
      [step]: {
        ...(draftContentRef.current[step] || {}),
        [field]: value,
      },
    });
  };

  const updateArrayValue = (
    step: StudyStepId,
    field: string,
    index: number,
    key: string,
    value: unknown
  ) => {
    const stepContent = (content[step] || {}) as Record<string, any>;
    const items = [...((stepContent[field] as any[]) || [])];
    items[index] = { ...items[index], [key]: value };
    updateStepValue(step, field, items);
  };

  const getBlocks = (step: StudyStepId): ContentBlock[] =>
    (((draftContentRef.current[step] || {}) as { blocks?: ContentBlock[] }).blocks || []);
  const navigateToStep = (step: StudyStepId) => {
    if (activeStepOverride === undefined) setLocalActiveStep(step);
    if (step !== "results") onActiveStepChange?.(step);
  };

  const updateBlocks = (step: StudyStepId, blocks: ContentBlock[]) => updateStepValue(step, "blocks", blocks);
  const requestDelete = (title: string, onConfirm: () => void) => setDeleteConfirmation({
    title,
    description: "Are you sure you want to delete this item? This action cannot be undone.",
    onConfirm,
  });

  const createBlock = (type: ContentBlockType): ContentBlock => {
    const id = typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const base = { id, type, enabled: true, is_active: true };
    if (type === "text") return { ...base, type: "text", title: "", body: "", hasStudentResponseInput: false, studentResponseType: "text", studentResponseConfig: { enabled: false, allowedTypes: ["text"] } };
    if (type === "audio") return { ...base, type: "audio", title: "", audioUrl: "", playbackRate: 1, subtitlesEnabled: false, subtitlesVtt: "", captionDisplayMode: "compact", captionMaxWidth: "medium", captionFontWeight: "bold", captionBackground: "dark-translucent", transcript: "", allowStudentVoiceResponse: false, transcriptUnlockedByDefault: false };
    if (type === "video") return { ...base, type: "video", title: "", videoUrl: "", playbackRate: 1, subtitlesEnabled: false, subtitlesVtt: "", captionDisplayMode: "compact", captionMaxWidth: "medium", captionFontWeight: "bold", captionBackground: "dark-translucent", transcript: "", transcriptUnlockedByDefault: false, show_reflection_prompt: true, reflection_prompt_text: "" };
    if (type === "image") return { ...base, type: "image", title: "", imageUrl: "", caption: "" };
    if (type === "resource") return { ...base, type: "resource", title: "", resourceUrl: "", description: "" };
    if (type === "question") return { ...base, type: "question", title: "", prompt: "", options: ["", "", ""], correct_answer: "", question_type: "multiple_choice", optionIndexingStyle: "none", sample_answer: "" };
    if (type === "fill-in-the-blanks") return { ...base, type: "fill-in-the-blanks", title: "", textWithBlanks: "", acceptableAnswers: [], wordBank: [], caseSensitive: false };
    if (type === "writing") return { ...base, type: "writing", title: "", prompt: "", minWordCount: 150, maxWordCount: 250, guidance: "" };
    return { ...base, type: "quiz", block_id: id, block_type: "quiz", title: "", questions: [{ id: `${id}-q1`, type: "multiple_choice", prompt: "", options: ["", "", ""], correct_answer: "" }] };
  };

  const updateDynamicBlockById = (step: StudyStepId, blockId: string, patch: Partial<ContentBlock>) => {
    const currentBlocks = getBlocks(step);
    if (!currentBlocks.some((block) => block.id === blockId)) return;
    const blocks = currentBlocks.map((block) => block.id === blockId ? { ...block, ...patch } as ContentBlock : block);
    updateBlocks(step, blocks);
    updateBlock(step, blockId, patch).catch((error: unknown) => {
      console.error("Failed to update block:", error);
    });
  };

  const updateDynamicBlock = (step: StudyStepId, index: number, patch: Partial<ContentBlock>) => {
    const block = getBlocks(step)[index];
    if (block) updateDynamicBlockById(step, block.id, patch);
  };

  const fmt = (s:number)=> `${String(Math.floor(s/60)).padStart(2,"0")}:${String(Math.floor(s%60)).padStart(2,"0")}`;
  const stopTracks = (stream?: MediaStream | null) => {
    if (!stream) return;
    stream.getTracks().forEach((track) => track.stop());
  };
  const cleanupRecordingVisual = (blockId:string)=>{
    const a=animById.current.get(blockId); if(a) cancelAnimationFrame(a); animById.current.delete(blockId);
    const t=timerById.current.get(blockId); if(t) clearInterval(t); timerById.current.delete(blockId);
    const c=ctxById.current.get(blockId); if(c) try{c.close();}catch{} ctxById.current.delete(blockId);
    startAtById.current.delete(blockId);
  };

  const pickRecordingMimeType = () => {
    const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
    for (const candidate of candidates) {
      try {
        if (typeof MediaRecorder !== "undefined" && (MediaRecorder as any).isTypeSupported?.(candidate)) return candidate;
      } catch {
        // ignore probing errors
      }
    }
    return "";
  };

  const setRecordingState = (blockId: string, next: { status: "recording" | "uploading" | "error"; error?: string; elapsed?: number; levels?: number[] } | null) => {
    setRecordingByBlockId((current) => {
      if (!next) {
        if (!current[blockId]) return current;
        const { [blockId]: _omit, ...rest } = current;
        return rest;
      }
      return { ...current, [blockId]: next };
    });
  };

  const finalizeRecordingUpload = async (blockId: string, step: StudyStepId) => {
    const chunks = chunksRef.current.get(blockId) || [];
    const recorder = recorderRef.current.get(blockId);
    const stream = streamRef.current.get(blockId) || null;
    const shouldDiscard = discardOnStopRef.current.has(blockId);
    chunksRef.current.delete(blockId);
    recorderRef.current.delete(blockId);
    streamRef.current.delete(blockId);
    discardOnStopRef.current.delete(blockId);
    cleanupRecordingVisual(blockId);
    stopTracks(stream);
    if (shouldDiscard) {
      setRecordingState(blockId, null);
      return;
    }
    if (!chunks.length) {
      setRecordingState(blockId, { status: "error", error: "No audio captured. Try again." });
      return;
    }
    const previousBlock = getBlocks(step).find((block) => block.id === blockId);
    const previousAudioUrl = previousBlock?.type === "audio" ? previousBlock.audioUrl : "";
    const mimeType = recorder?.mimeType || pickRecordingMimeType() || "audio/webm";
    const blob = new Blob(chunks as BlobPart[], { type: mimeType });
    const extension = mimeType.includes("mp4") ? "mp4" : mimeType.includes("ogg") ? "ogg" : "webm";
    const file = new File([blob], `voice-${Date.now()}.${extension}`, { type: mimeType });
    setRecordingState(blockId, { status: "uploading" });
    try {
      const asset = await uploadLessonMedia(file, `lesson-${step}-${Date.now()}`);
      updateDynamicBlockById(step, blockId, { audioUrl: asset.url });
      if (previousAudioUrl && previousAudioUrl !== asset.url) {
        await deleteAssetBestEffort(previousAudioUrl, "Previous lesson recording cleanup failed");
      }
      setRecordingState(blockId, null);
    } catch (error) {
      console.error("Lesson voice recording upload failed:", error);
      setRecordingState(blockId, { status: "error", error: "Upload failed. Check connection and try again." });
    }
  };

  const startRecording = async (blockId: string, step: StudyStepId) => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setRecordingState(blockId, { status: "error", error: "Recording is not supported in this browser." });
      return;
    }
    if (recorderRef.current.get(blockId)?.state === "recording") return;
    setRecordingState(blockId, { status: "recording", elapsed: 0, levels: Array(18).fill(5) });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickRecordingMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? ({ mimeType } as MediaRecorderOptions) : undefined);
      chunksRef.current.set(blockId, []);
      streamRef.current.set(blockId, stream);
      recorderRef.current.set(blockId, recorder);
      startAtById.current.set(blockId, Date.now());
      timerById.current.set(blockId, setInterval(()=> {
        const s=Math.floor((Date.now()-(startAtById.current.get(blockId)||Date.now()))/1000);
        setRecordingByBlockId(c=> c[blockId]?.status==="recording"?{...c,[blockId]:{...c[blockId],elapsed:s}}:c);
      },200));
      try{
        const Ctx=(window.AudioContext||(window as unknown as {webkitAudioContext:typeof AudioContext}).webkitAudioContext);
        const ctx=new Ctx(); ctxById.current.set(blockId,ctx);
        const src=ctx.createMediaStreamSource(stream); const an=ctx.createAnalyser(); an.fftSize=64; src.connect(an);
        const arr=new Uint8Array(an.frequencyBinCount);
        const tick=()=>{ an.getByteFrequencyData(arr); const bars=Array.from({length:18},(_,i)=>Math.max(4,Math.min(26,4+(arr[Math.floor(i/18*arr.length)]||0)*0.09))); setRecordingByBlockId(c=> c[blockId]?.status==="recording"?{...c,[blockId]:{...c[blockId],levels:bars}}:c); const id=requestAnimationFrame(tick); animById.current.set(blockId,id); };
        tick();
      }catch{}
      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) chunksRef.current.get(blockId)?.push(event.data);
      };
      recorder.onstop = () => {
        void finalizeRecordingUpload(blockId, step);
      };
      recorder.onerror = () => {
        cleanupRecordingVisual(blockId); stopTracks(stream);
        chunksRef.current.delete(blockId);
        recorderRef.current.delete(blockId);
        streamRef.current.delete(blockId);
        setRecordingState(blockId, { status: "error", error: "Recording failed. Try again." });
      };
      recorder.start(200);
    } catch (error) {
      cleanupRecordingVisual(blockId);
      const message = error instanceof DOMException && error.name === "NotAllowedError"
        ? "Microphone permission denied."
        : error instanceof DOMException && error.name === "NotFoundError"
          ? "No microphone found."
          : "Unable to start recording.";
      setRecordingState(blockId, { status: "error", error: message });
    }
  };

  const stopRecording = (blockId: string) => {
    const recorder = recorderRef.current.get(blockId);
    if (!recorder || recorder.state !== "recording") return;
    try {
      recorder.stop();
    } catch {
      stopTracks(streamRef.current.get(blockId) || null);
      chunksRef.current.delete(blockId);
      recorderRef.current.delete(blockId);
      streamRef.current.delete(blockId);
      setRecordingState(blockId, { status: "error", error: "Unable to stop recording." });
    }
  };

  const cancelRecording = (blockId: string) => {
    const recorder = recorderRef.current.get(blockId);
    if (!recorder || recorder.state !== "recording") {
      stopTracks(streamRef.current.get(blockId) || null);
      chunksRef.current.delete(blockId);
      recorderRef.current.delete(blockId);
      streamRef.current.delete(blockId);
      discardOnStopRef.current.delete(blockId);
      setRecordingState(blockId, null);
      return;
    }
    discardOnStopRef.current.add(blockId);
    try {
      recorder.stop();
    } catch {
      stopTracks(streamRef.current.get(blockId) || null);
      chunksRef.current.delete(blockId);
      recorderRef.current.delete(blockId);
      streamRef.current.delete(blockId);
      discardOnStopRef.current.delete(blockId);
      setRecordingState(blockId, null);
    }
  };

  useEffect(() => {
    return () => {
      recorderRef.current.forEach((recorder, blockId) => {
        if (discardOnStopRef.current.has(blockId)) return;
        try {
          if (recorder.state === "recording") recorder.stop();
        } catch {
          // ignore teardown errors
        }
      });
      streamRef.current.forEach((stream) => stopTracks(stream));
      timerById.current.forEach(clearInterval); ctxById.current.forEach(c=>{try{c.close();}catch{}}); animById.current.forEach(cancelAnimationFrame);
    };
  }, []);

  const renderTranscriptField = (step: StudyStepId, index: number, block: ContentBlock & { transcript?: string }) => {
    const isOpen = openTranscript[block.id] ?? false;
    const transcriptLines = parseInteractiveTranscript(block.transcript || "");
    const preview = (block.transcript || "").trim();
    return (
      <div className="overflow-hidden rounded border border-border bg-background/50">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setOpenTranscript((current) => ({ ...current, [block.id]: !(current[block.id] ?? false) }));
          }}
          aria-expanded={isOpen}
          aria-controls={`transcript-${block.id}`}
          className="flex w-full items-center justify-between px-2 py-1.5 text-left text-xs text-stone-400 hover:text-amber-400"
        >
          <span className="text-[11px] uppercase tracking-[0.08em]">{block.type === "video" ? "Video Transcript" : "Audio Transcript"}{transcriptLines.length > 0 ? ` · ${transcriptLines.length} items` : preview ? "" : " (optional)"}</span>
          {isOpen ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-amber-400" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
        </button>
        {isOpen && (
          <div id={`transcript-${block.id}`} className="border-t border-border p-2">
            <textarea
              value={block.transcript || ""}
              onChange={(event) => updateDynamicBlock(step, index, { transcript: event.target.value })}
              placeholder="Paste transcript or VTT/SRT content here. Timestamp examples: 00:00:12 Welcome..."
              rows={8}
              className="max-h-80 min-h-[140px] w-full resize-y overflow-y-auto rounded border border-border bg-background p-2 text-xs leading-relaxed text-stone-200 outline-none focus:border-amber-500/40"
              aria-label={`${block.type === "video" ? "Video" : "Audio"} transcript input`}
            />
          </div>
        )}
      </div>
    );
  };

  const renderDynamicBuilder = (step: StudyStepId) => {
    const blocks = getBlocks(step);
    const toggleBlockCollapse = (blockId: string) => {
      setExpandedBlocks((current) => ({ ...current, [blockId]: !(current[blockId] ?? false) }));
    };
    const moveBlock = (index: number, nextIndex: number) => {
      if (nextIndex < 0 || nextIndex >= blocks.length || index === nextIndex) return;
      const nextBlocks = [...blocks];
      const [movedBlock] = nextBlocks.splice(index, 1);
      nextBlocks.splice(nextIndex, 0, movedBlock);
      
      // Update local state
      updateBlocks(step, nextBlocks);
      
      // Persist the change.
      reorderBlocks(step, index, nextIndex).catch((error: any) => {
        console.error("Failed to reorder blocks:", error);
      });
    };

    const handleAddBlock = (type: ContentBlockType, requestedIndex = blocks.length) => {
      if (!type) return;
      const newBlock = createBlock(type);
      const insertIndex = Math.max(0, Math.min(requestedIndex, blocks.length));
      const nextBlocks = [...blocks];
      nextBlocks.splice(insertIndex, 0, newBlock);
      updateBlocks(step, nextBlocks);
      setExpandedBlocks((current) => ({ ...current, [newBlock.id]: true }));

      void addBlock(step, newBlock).then(() => {
        if (insertIndex < blocks.length) {
          return reorderBlocks(step, blocks.length, insertIndex);
        }
      }).catch((error: unknown) => {
        console.error("Failed to add block:", error);
      });
      setIsBlockPickerOpen(false);
    };

    const openBlockPicker = (insertIndex: number) => {
      setBlockInsertIndex(insertIndex);
      setIsBlockPickerOpen(true);
    };

    const renderQuickAdd = (insertIndex: number) => (
      <div className="group flex items-center gap-2 py-1" key={`quick-add-${step}-${insertIndex}`}>
        <span className="h-px flex-1 bg-border transition-colors group-hover:bg-amber-500/30" />
        <button
          type="button"
          onClick={() => openBlockPicker(insertIndex)}
          className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-background px-2.5 text-[10px] font-medium text-stone-400 transition hover:border-amber-500/40 hover:bg-amber-500/10 hover:text-amber-300"
          aria-label={`Add a content block at position ${insertIndex + 1}`}
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
          Add block here
        </button>
        <span className="h-px flex-1 bg-border transition-colors group-hover:bg-amber-500/30" />
      </div>
    );

    const handleDeleteBlock = (index: number, blockId: string) => {
      // Tear down any in-flight recording for the deleted block.
      const rec = recorderRef.current.get(blockId);
      if (rec?.state === "recording") discardOnStopRef.current.add(blockId);
      try {
        if (rec?.state === "recording") rec.stop();
      } catch {
        // ignore
      }
      stopTracks(streamRef.current.get(blockId) || null);
      chunksRef.current.delete(blockId);
      recorderRef.current.delete(blockId);
      streamRef.current.delete(blockId);
      setRecordingState(blockId, null);
      setOpenTranscript((current) => {
        if (!(blockId in current)) return current;
        const { [blockId]: _omit, ...rest } = current;
        return rest;
      });
      updateBlocks(step, blocks.filter((_, blockIndex) => blockIndex !== index));
      
      // Persist the change.
      const deletedAssetUrl = getContentBlockAssetUrl(blocks[index]);
      deleteBlock(step, blockId).then(async () => {
        if (deletedAssetUrl) {
          await deleteAssetBestEffort(deletedAssetUrl, "Deleted lesson block asset cleanup failed");
        }
      }).catch((error: any) => {
        console.error("Failed to delete block:", error);
      });
    };

    return (
      <div className="space-y-3 rounded-lg border border-amber-500/40 bg-background/70 p-3">
        <div className="flex flex-col justify-between gap-2 border-b border-border pb-3 sm:flex-row sm:items-center">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-400">Content Builder</p>
            <p className="mt-1 text-xs text-stone-500">Arrange reusable blocks in the exact order students should see them.</p>
          </div>
          <button
            ref={addBlockButtonRef}
            type="button"
            onClick={() => openBlockPicker(blocks.length)}
            aria-label={`Add content block to ${step}`}
            aria-haspopup="dialog"
            aria-expanded={isBlockPickerOpen}
            className="inline-flex min-h-9 items-center gap-2 rounded border border-amber-500/40 bg-background px-3 text-xs font-medium text-stone-200 outline-none transition hover:bg-amber-500/10 hover:text-amber-300 focus:border-amber-500/40"
          >
            <Plus className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            Add Content Block
            <ChevronDown className="h-3.5 w-3.5 text-stone-500" aria-hidden="true" />
          </button>
        </div>

        {blocks.length === 0 && <p className="py-3 text-xs text-stone-500">No content blocks yet. Add a block to begin building this step.</p>}
        {blocks.map((block, index) => {
          const isExpanded = expandedBlocks[block.id] ?? false;
          const isActive = block.is_active ?? block.enabled !== false;
          return (
          <React.Fragment key={block.id}>
          {renderQuickAdd(index)}
          <div
            id={`lesson-builder-block-${block.id}`}
            onFocusCapture={() => {
              if (step === "results") return;
              lessonBuilderFormatting?.onIconTargetChange({
                kind: "content",
                step,
                blockId: block.id,
                label: block.title || `${block.type} block`,
                icon: block.icon || "",
                onChange: (icon) => updateDynamicBlockById(step, block.id, { icon: icon || undefined }),
              });
            }}
            onDragOver={(event) => {
              if (!draggedBlockIdRef.current) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
            }}
            onDrop={(event) => {
              event.preventDefault();
              const fromIndex = blocks.findIndex((item) => item.id === draggedBlockIdRef.current);
              if (fromIndex !== -1) moveBlock(fromIndex, index);
              draggedBlockIdRef.current = null;
              setDraggedBlockId(null);
            }}
            className={`scroll-mt-24 rounded-md border border-border bg-surface p-3 transition-all duration-200 ${isActive ? "opacity-100" : "opacity-55"} ${draggedBlockId === block.id ? "scale-[0.99] opacity-50" : ""}`}
          >
            <div className="mb-3 flex cursor-pointer items-center justify-between gap-2" onClick={() => toggleBlockCollapse(block.id)}>
              <button type="button" onClick={(event) => { event.stopPropagation(); toggleBlockCollapse(block.id); }} className="flex min-w-0 items-center gap-2 text-left text-[10px]  uppercase tracking-[0.12em] text-amber-400 hover:text-amber-400" aria-expanded={isExpanded} aria-controls={`block-content-${block.id}`}>
                {isExpanded ? <ChevronUp className="h-3.5 w-3.5 shrink-0" /> : <ChevronDown className="h-3.5 w-3.5 shrink-0" />}
                {block.icon && <DynamicLucideIcon name={block.icon} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                <span className="truncate">{index + 1}. {block.type} block{!isActive ? " · Inactive" : ""} - {block.title || "Untitled"}</span>
              </button>
              <div className="flex items-center gap-1" onClick={(event) => event.stopPropagation()}>
                <button
                  type="button"
                  draggable
                  onDragStart={(event) => {
                    draggedBlockIdRef.current = block.id;
                    setDraggedBlockId(block.id);
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", block.id);
                  }}
                  onDragEnd={() => {
                    draggedBlockIdRef.current = null;
                    setDraggedBlockId(null);
                  }}
                  className="flex h-7 w-7 cursor-grab items-center justify-center rounded text-stone-500 transition hover:bg-background hover:text-amber-400 active:cursor-grabbing"
                  aria-label={`Drag to reorder ${block.title || `${block.type} block`}`}
                  title="Drag to reorder"
                >
                  <GripVertical className="h-4 w-4" aria-hidden="true" />
                </button>
                <button type="button" onClick={() => updateDynamicBlock(step, index, { is_active: !isActive, enabled: !isActive })} role="switch" aria-checked={isActive} className={`mr-1 inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px]  transition ${isActive ? "border-emerald-500/50 text-emerald-300" : "border-border text-stone-500"}`}>
                  <span className={`h-2 w-2 rounded-full ${isActive ? "bg-emerald-400" : "bg-stone-600"}`} />{isActive ? "Active" : "Inactive"}
                </button>
                <button type="button" onClick={() => moveBlock(index, index - 1)} disabled={index === 0} className="rounded p-1 text-stone-400 hover:bg-background hover:text-amber-400 disabled:opacity-30" aria-label="Move block up"><MoveUp className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => moveBlock(index, index + 1)} disabled={index === blocks.length - 1} className="rounded p-1 text-stone-400 hover:bg-background hover:text-amber-400 disabled:opacity-30" aria-label="Move block down"><MoveDown className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => requestDelete(`Delete ${block.title || block.type} block?`, () => handleDeleteBlock(index, block.id))} className="rounded p-1 text-stone-400 hover:bg-background hover:text-red-300" aria-label="Delete block"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
            <div id={`block-content-${block.id}`} className={`transition-opacity duration-200 ${isExpanded ? "h-auto overflow-visible opacity-100" : "h-0 overflow-hidden opacity-0"}`} aria-hidden={!isExpanded}>
            <input value={isDefaultBlockTitle(block.title) ? "" : block.title} onChange={(event) => updateDynamicBlock(step, index, { title: event.target.value })} placeholder={`Enter ${block.type} block title...`} className="mb-2 w-full rounded border border-border bg-background p-2 text-xs text-stone-200 outline-none focus:border-amber-500/40" aria-label={`${block.type} block title`} />
            <button
              type="button"
              onClick={() => setExpandedBlockOptions((current) => ({ ...current, [block.id]: !(current[block.id] ?? false) }))}
              aria-expanded={expandedBlockOptions[block.id] ?? false}
              aria-controls={`block-options-${block.id}`}
              className="mb-2 flex w-full items-center justify-between rounded border border-border bg-background/40 px-3 py-2 text-left transition hover:border-amber-500/30"
            >
              <span>
                <span className="block text-xs font-medium text-stone-300">Layout & appearance</span>
                <span className="mt-0.5 block text-[10px] text-stone-500">Optional icon and sidebar placement settings</span>
              </span>
              {expandedBlockOptions[block.id] ? <ChevronUp className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5 text-stone-500" aria-hidden="true" />}
            </button>
            <div
              id={`block-options-${block.id}`}
              aria-hidden={!(expandedBlockOptions[block.id] ?? false)}
              inert={!(expandedBlockOptions[block.id] ?? false)}
              className={`grid transition-[grid-template-rows,opacity] duration-200 ease-in-out ${expandedBlockOptions[block.id] ? "mb-3 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
            >
            <div className="min-h-0 overflow-hidden">
            <div className="mb-3 grid gap-2 sm:grid-cols-3">
              <label className="text-[11px] text-stone-500">Layout mode
                <select value={block.layoutMode || "global"} onChange={(event) => updateDynamicBlock(step, index, {
                  layoutMode: event.target.value as "global" | "inline-row",
                  sidebarBlockId: event.target.value === "global" ? undefined : block.sidebarBlockId || block.alignNextTo,
                  alignNextTo: undefined,
                })} className="mt-1 w-full rounded border border-border bg-background p-2 text-xs text-stone-200 [color-scheme:dark]" aria-label={`${block.type} block layout mode`}>
                  <option value="global">Global Column Mode</option>
                  <option value="inline-row">Inline Row Section Mode</option>
                </select>
              </label>
              {block.layoutMode === "inline-row" && <label className="text-[11px] text-stone-500">Sidebar block
                <select value={block.sidebarBlockId || block.alignNextTo || ""} onChange={(event) => updateDynamicBlock(step, index, {
                  sidebarBlockId: event.target.value || undefined,
                  alignNextTo: undefined,
                })} className="mt-1 w-full rounded border border-border bg-background p-2 text-xs text-stone-200 [color-scheme:dark]" aria-label={`${block.type} block sidebar selection`}>
                  <option value="">No sidebar block</option>
                  {(sidebarBlocksByStep[step] || []).map((sidebarBlock) => <option key={sidebarBlock.id} value={sidebarBlock.id}>{sidebarBlock.title || "Untitled sidebar block"}</option>)}
                </select>
              </label>}
              {block.layoutMode === "inline-row" && <label className="text-[11px] text-stone-500">When empty
                <select value={block.rowEmptyMode || "full"} onChange={(event) => updateDynamicBlock(step, index, { rowEmptyMode: event.target.value as "full" | "empty" })} className="mt-1 w-full rounded border border-border bg-background p-2 text-xs text-stone-200 [color-scheme:dark]" aria-label={`${block.type} block empty row mode`}>
                  <option value="full">Expand main content</option>
                  <option value="empty">Leave sidebar space</option>
                </select>
              </label>}
            </div>
            </div>
            </div>
            {block.type === "text" && <div className="space-y-3">
                {(() => {
                  const hasResponseField = block.hasStudentResponseInput === true || block.studentResponseConfig?.enabled === true;
                  const responseType = block.studentResponseType
                    || (block.studentResponseConfig?.allowedTypes.includes("audio") ? "audio" : "text");
                  const isVoiceResponse = responseType === "voice" || responseType === "audio";
                  const modelAudioEnabled = block.modelAudioEnabled === true
                    || (block.modelAudioEnabled === undefined && Boolean(block.modelAudioUrl));
                  if (!hasResponseField || !isVoiceResponse) return null;
                  return (
                    <div className="overflow-hidden rounded border border-border bg-background/50">
                      <label className="flex cursor-pointer items-center gap-2 px-3 py-2.5 text-xs text-stone-300">
                        <input
                          type="checkbox"
                          checked={modelAudioEnabled}
                          onChange={(event) => updateDynamicBlock(step, index, { modelAudioEnabled: event.target.checked })}
                          className="h-4 w-4 accent-amber-500"
                        />
                        Add Model Audio (URL or Upload)
                      </label>
                      <div
                        aria-hidden={!modelAudioEnabled}
                        inert={!modelAudioEnabled}
                        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-in-out ${modelAudioEnabled ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                      >
                        <div className="min-h-0 overflow-hidden">
                          <div className="border-t border-border p-3">
                            <MediaAssetInput
                              kind="audio"
                              value={block.modelAudioUrl || ""}
                              onChange={(modelAudioUrl) => updateDynamicBlockById(step, block.id, { modelAudioUrl, modelAudioEnabled: true })}
                              label="Question audio"
                              urlLabel="Model Audio"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              <label className="flex cursor-pointer items-start gap-3 rounded border border-border bg-background/60 p-3">
                <input type="checkbox" checked={block.hasStudentResponseInput === true || block.studentResponseConfig?.enabled === true} onChange={(event) => updateDynamicBlock(step, index, { hasStudentResponseInput: event.target.checked, studentResponseConfig: { ...(block.studentResponseConfig || { allowedTypes: ["text"] }), enabled: event.target.checked } })} className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500" />
                <span>
                  <span className="block text-xs font-semibold text-stone-200">Enable Student Response Field</span>
                  <span className="mt-1 block text-[11px] leading-relaxed text-stone-500">Allows students to submit notes or answers for this block.</span>
                </span>
              </label>
              {(block.hasStudentResponseInput === true || block.studentResponseConfig?.enabled === true) && <label className="block text-xs text-stone-500">Student response type<select value={block.studentResponseType || "text"} onChange={(event) => updateDynamicBlock(step, index, { studentResponseType: event.target.value as "text" | "voice" | "audio" | "file" })} className="mt-1 w-full rounded border border-border bg-background p-2 text-xs text-stone-200 [color-scheme:dark]" aria-label="Student response type"><option value="text">Text response</option><option value="voice">Voice response</option><option value="audio">Audio response</option><option value="file">File upload</option></select></label>}
              <TiptapEditor value={block.body} onChange={(value) => updateDynamicBlock(step, index, { body: value })} placeholder="Start typing lesson content or use formatting options..." ariaLabel="Text block body" />
              {(block.hasStudentResponseInput === true || block.studentResponseConfig?.enabled === true) && (block.studentResponseType || "text") === "text" && <>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-stone-300">
                  <input type="checkbox" checked={block.wordCountConfig?.enabled === true} onChange={(event) => updateDynamicBlock(step, index, { wordCountConfig: { ...(block.wordCountConfig || { enabled: false }), enabled: event.target.checked } })} className="h-4 w-4 accent-amber-500" />
                  Enable Word Counter
                </label>
                {block.wordCountConfig?.enabled === true && <div className="grid gap-3 rounded border border-border bg-background/60 p-3 sm:grid-cols-2">
                  <label className="text-xs text-stone-500">Min Words<input type="number" min="0" step="1" value={block.wordCountConfig.minWords ?? ""} onChange={(event) => updateDynamicBlock(step, index, { wordCountConfig: { ...(block.wordCountConfig ?? { enabled: true }), minWords: event.target.value === "" ? undefined : Math.max(0, Math.floor(Number(event.target.value))) } })} className="mt-1 w-full [appearance:textfield] rounded border border-border bg-background px-3 py-2 text-center text-xs text-stone-200 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" /></label>
                  <label className="text-xs text-stone-500">Max Words<input type="number" min="1" step="1" value={block.wordCountConfig.maxWords ?? ""} onChange={(event) => updateDynamicBlock(step, index, { wordCountConfig: { ...(block.wordCountConfig ?? { enabled: true }), maxWords: event.target.value === "" ? undefined : Math.max(1, Math.floor(Number(event.target.value))) } })} className="mt-1 w-full [appearance:textfield] rounded border border-border bg-background px-3 py-2 text-center text-xs text-stone-200 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" /></label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-stone-300 sm:col-span-2">
                    <input type="checkbox" checked={block.wordCountConfig.enforceHardLimit === true} onChange={(event) => updateDynamicBlock(step, index, { wordCountConfig: { ...(block.wordCountConfig ?? { enabled: true }), enforceHardLimit: event.target.checked } })} className="h-4 w-4 accent-amber-500" />
                    Lock text on max words (Hard Limit)
                  </label>
                </div>}
                <label className="flex cursor-pointer items-start gap-2 text-xs text-stone-300">
                  <input type="checkbox" checked={block.wordCountConfig?.disableSpellcheck === true} onChange={(event) => updateDynamicBlock(step, index, { wordCountConfig: { ...(block.wordCountConfig ?? { enabled: false }), disableSpellcheck: event.target.checked } })} className="mt-0.5 h-4 w-4 accent-amber-500" />
                  Disable Browser Spellcheck (e.g. for formal tests/quizzes)
                </label>
                <WordCountedTextarea value="" onChange={() => undefined} wordCountConfig={block.wordCountConfig} rows={6} placeholder="Write your response here..." readOnly className="min-h-[140px] w-full resize-y rounded border border-border bg-surface p-3 text-sm text-stone-400" ariaLabel="Student response field preview" />
              </>}
              {(block.hasStudentResponseInput === true || block.studentResponseConfig?.enabled === true) && (block.studentResponseType === "voice" || block.studentResponseType === "audio") && <div className="flex items-center gap-2 rounded border border-border bg-surface p-3 text-xs text-stone-400"><Mic className="h-4 w-4 text-amber-400" />Voice recorder preview</div>}
              {(block.hasStudentResponseInput === true || block.studentResponseConfig?.enabled === true) && block.studentResponseType === "file" && <div className="rounded border border-border bg-surface p-3 text-xs text-stone-400">File upload preview</div>}
            </div>}
            {block.type === "audio" && (() => {
              const rec = recordingByBlockId[block.id];
              const isRecording = rec?.status === "recording";
              const isUploading = rec?.status === "uploading";
              return (
                <div className="space-y-2">
                  <PlaybackRateSetting value={block.playbackRate} onChange={(playbackRate) => updateDynamicBlock(step, index, { playbackRate })} label={block.title || "Audio"} />
                  <SubtitlesSetting
                    enabled={block.subtitlesEnabled}
                    subtitlesVtt={block.subtitlesVtt}
                    captionDisplayMode={block.captionDisplayMode}
                    captionMaxWidth={block.captionMaxWidth}
                    captionFontWeight={block.captionFontWeight}
                    captionBackground={block.captionBackground}
                    onEnabledChange={(subtitlesEnabled) => updateDynamicBlock(step, index, { subtitlesEnabled })}
                    onSubtitlesChange={(subtitlesVtt) => updateDynamicBlock(step, index, { subtitlesVtt })}
                    onCaptionStyleChange={(patch) => updateDynamicBlock(step, index, patch)}
                    label={block.title || "Audio"}
                  />
                  <MediaAssetInput kind="audio" value={block.audioUrl.startsWith("data:") ? "" : block.audioUrl} onChange={(value) => updateDynamicBlockById(step, block.id, { audioUrl: value })} disabled={isRecording || isUploading} label={block.title || "Audio lesson"} playbackRate={block.playbackRate} subtitlesEnabled={block.subtitlesEnabled} subtitlesVtt={block.subtitlesVtt} captionDisplayMode={block.captionDisplayMode} captionMaxWidth={block.captionMaxWidth} captionFontWeight={block.captionFontWeight} captionBackground={block.captionBackground} />
                  {block.audioUrl.startsWith("data:") && <CustomAudioPlayer src={block.audioUrl} label={block.title || "Audio lesson"} playbackRate={block.playbackRate} subtitlesEnabled={block.subtitlesEnabled} subtitlesVtt={block.subtitlesVtt} captionDisplayMode={block.captionDisplayMode} captionMaxWidth={block.captionMaxWidth} captionFontWeight={block.captionFontWeight} captionBackground={block.captionBackground} />}
                  <label className="flex cursor-pointer items-start gap-3 rounded border border-border bg-background/60 p-3">
                    <input type="checkbox" checked={block.allowStudentVoiceResponse === true} onChange={(event) => updateDynamicBlock(step, index, { allowStudentVoiceResponse: event.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500" />
                    <span><span className="block text-xs font-semibold text-stone-200">Allow Student Voice Response / Shadowing Record</span><span className="mt-1 block text-[11px] leading-relaxed text-stone-500">Lets students record a response beneath this audio lesson.</span></span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-3 rounded border border-border bg-background/60 p-3">
                    <input type="checkbox" checked={block.transcriptUnlockedByDefault === true} onChange={(event) => updateDynamicBlock(step, index, { transcriptUnlockedByDefault: event.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500" />
                    <span><span className="block text-xs font-semibold text-stone-200">Unlock Transcript by default</span><span className="mt-1 block text-[11px] leading-relaxed text-stone-500">Lets students view the transcript before submitting the lesson.</span></span>
                  </label>
                  <div className="flex flex-row flex-wrap items-center gap-2">
                    {!isRecording ? (
                      <button type="button" onClick={() => void startRecording(block.id, step)} disabled={isUploading} className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 px-2.5 py-1.5 text-xs  text-amber-400 transition hover:bg-amber-500/20 hover:text-amber-400 disabled:opacity-40" aria-label="Record voice for audio block"><Mic className="h-3.5 w-3.5" />{isUploading ? "Uploading…" : "Record voice"}</button>
                    ) : (
                      <div className="flex w-full flex-row items-center gap-3 rounded-lg border border-red-500/30 bg-background px-3 py-1.5">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-500 animate-pulse" aria-hidden />
                        <span className="text-xs font-mono tabular-nums text-red-300">{fmt(rec?.elapsed||0)}</span>
                        <div className="flex items-end gap-[2px] h-6" aria-hidden>{(rec?.levels||Array(18).fill(5)).map((h,i)=><span key={i} className="w-[3px] rounded-full bg-amber-500/20" style={{height:h}} />)}</div>
                        <button type="button" onClick={() => stopRecording(block.id)} className="inline-flex items-center gap-1.5 rounded-md bg-red-500 px-2.5 py-1.5 text-xs  text-white hover:bg-red-400"><Square className="h-3 w-3 fill-current" />Stop & save</button>
                        <button type="button" onClick={() => cancelRecording(block.id)} className="rounded-md border border-border px-2.5 py-1.5 text-xs text-stone-400 hover:border-red-400 hover:text-red-300">Cancel</button>
                      </div>
                    )}
                    {rec?.error && <span className="text-[11px] text-red-300" role="status">{rec.error}</span>}
                    {rec?.status === "error" && <button type="button" onClick={() => setRecordingState(block.id, null)} className="text-[11px] text-stone-400 underline hover:text-stone-200">Dismiss</button>}
                  </div>
                  {renderTranscriptField(step, index, block)}
                </div>
              );
            })()}
            {block.type === "question" && <QuestionSettings value={block.optionIndexingStyle} onChange={(value) => updateDynamicBlock(step, index, { optionIndexingStyle: value })} />}
            {block.type === "fill-in-the-blanks" && <div className="space-y-3"><label className="block text-xs font-semibold text-stone-300">Section Remarks / Instruction (optional):<TiptapEditor value={block.sectionHeader || ""} onChange={(sectionHeader) => updateDynamicBlock(step, index, { sectionHeader })} placeholder="Add remarks or instructions for this exercise..." ariaLabel="Section remarks or instruction" compact /></label><div className="flex w-fit rounded border border-border p-0.5" role="tablist" aria-label="Fill in the blanks editor mode"><button type="button" role="tab" aria-selected={fillBlankModes[block.id] !== "preview"} onClick={() => setFillBlankModes((current) => ({ ...current, [block.id]: "edit" }))} className={`px-3 py-1 text-xs ${fillBlankModes[block.id] !== "preview" ? "bg-amber-500/20 text-amber-400" : "text-stone-400 hover:text-stone-200"}`}>Edit</button><button type="button" role="tab" aria-selected={fillBlankModes[block.id] === "preview"} onClick={() => setFillBlankModes((current) => ({ ...current, [block.id]: "preview" }))} className={`px-3 py-1 text-xs ${fillBlankModes[block.id] === "preview" ? "bg-amber-500/20 text-amber-400" : "text-stone-400 hover:text-stone-200"}`}>Preview</button></div>{fillBlankModes[block.id] === "preview" ? <>{block.sectionHeader?.trim() && <MarkdownContent value={block.sectionHeader} className="text-sm leading-relaxed text-stone-300" />}<FillInBlanksMarkdown blockId={block.id} text={block.textWithBlanks} acceptableAnswers={block.acceptableAnswers} wordBank={block.wordBank} caseSensitive={block.caseSensitive} values={fillBlankPreviewValues} onChange={(blankIndex, value) => setFillBlankPreviewValues((current) => ({ ...current, [`${block.id}-blank-${blankIndex}`]: value }))} className="rounded border border-border bg-background/50 p-3 text-sm leading-relaxed text-stone-300" /></> : <><label className="block text-xs font-semibold text-stone-300">Exercise Content (put each answer in brackets, e.g. [answer]):<TiptapEditor value={block.textWithBlanks} onChange={(textWithBlanks) => { const acceptableAnswers = parseFillInBlanks(textWithBlanks, block.acceptableAnswers.map((answers) => answers[0] || "")).map((blank) => [blank.answer]); updateDynamicBlock(step, index, { textWithBlanks, acceptableAnswers }); }} placeholder="The capital of France is [Paris]." ariaLabel="Fill in the blanks exercise content" /></label><p className="text-[11px] leading-relaxed text-stone-500">Supported blanks: [answer] or [blank], ___, and repeated em/en dashes (—— or ––). Use [answer] in JSON imports.</p><label className="block text-xs font-semibold text-stone-300">Word Bank Options (Optional - separate words with commas or new lines):<textarea value={(block.wordBank || []).join("\n")} onChange={(event) => updateDynamicBlock(step, index, { wordBank: event.target.value.split(/[\n,]/).map((word) => word.trim()).filter(Boolean) })} placeholder="Paris\nFrance\nLondon" rows={3} className="mt-1 w-full resize-y rounded border border-border bg-background p-2 text-xs font-normal text-stone-200 outline-none focus:border-amber-500/40" aria-label="Fill in the blanks word bank" /></label><p className="text-[11px] leading-relaxed text-stone-500">Add one draggable word per line, or separate words with commas.</p></>}<p className="text-[11px] leading-relaxed text-stone-500">Use the toolbar to format text.</p><label className="flex cursor-pointer items-center gap-2 text-xs text-stone-300"><input type="checkbox" checked={block.caseSensitive === true} onChange={(event) => updateDynamicBlock(step, index, { caseSensitive: event.target.checked })} className="h-4 w-4 accent-amber-500" />Case-sensitive answers</label></div>}
            {block.type === "video" && (() => {
              const reflectionExpanded = openReflectionSettings[block.id] ?? false;
              return (
                <div className="space-y-3">
                  <PlaybackRateSetting value={block.playbackRate} onChange={(playbackRate) => updateDynamicBlock(step, index, { playbackRate })} label={block.title || "Video"} />
                  <SubtitlesSetting
                    enabled={block.subtitlesEnabled}
                    subtitlesVtt={block.subtitlesVtt}
                    captionDisplayMode={block.captionDisplayMode}
                    captionMaxWidth={block.captionMaxWidth}
                    captionFontWeight={block.captionFontWeight}
                    captionBackground={block.captionBackground}
                    onEnabledChange={(subtitlesEnabled) => updateDynamicBlock(step, index, { subtitlesEnabled })}
                    onSubtitlesChange={(subtitlesVtt) => updateDynamicBlock(step, index, { subtitlesVtt })}
                    onCaptionStyleChange={(patch) => updateDynamicBlock(step, index, patch)}
                    label={block.title || "Video"}
                  />
                  <MediaAssetInput kind="video" value={block.videoUrl} onChange={(value) => updateDynamicBlockById(step, block.id, { videoUrl: value })} />
                  <InteractiveVideoBlock videoUrl={block.videoUrl} title={block.title || "Lesson video"} playbackRate={block.playbackRate} subtitlesEnabled={block.subtitlesEnabled} subtitlesVtt={block.subtitlesVtt} captionDisplayMode={block.captionDisplayMode} captionMaxWidth={block.captionMaxWidth} captionFontWeight={block.captionFontWeight} captionBackground={block.captionBackground} transcript={block.transcript} editable showTranscript={false} />
                  {renderTranscriptField(step, index, block)}
                  <label className="flex cursor-pointer items-start gap-3 rounded border border-border bg-background/60 p-3">
                    <input type="checkbox" checked={block.transcriptUnlockedByDefault === true} onChange={(event) => updateDynamicBlock(step, index, { transcriptUnlockedByDefault: event.target.checked })} className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500" />
                    <span><span className="block text-xs font-semibold text-stone-200">Unlock Transcript by default</span><span className="mt-1 block text-[11px] leading-relaxed text-stone-500">Lets students view the transcript before submitting the lesson.</span></span>
                  </label>
                  <div className="overflow-hidden rounded border border-border bg-background/50">
                    <div className="flex items-center justify-between gap-3 px-3 py-2">
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-stone-300">
                        <input type="checkbox" checked={block.show_reflection_prompt !== false} onChange={(event) => updateDynamicBlock(step, index, { show_reflection_prompt: event.target.checked })} className="h-4 w-4 accent-amber-500" />
                        Include Reflection Question below video
                      </label>
                      <button type="button" onClick={() => setOpenReflectionSettings((current) => ({ ...current, [block.id]: !reflectionExpanded }))} aria-expanded={reflectionExpanded} aria-label={`${reflectionExpanded ? "Collapse" : "Expand"} reflection question settings`} className="rounded p-1 text-stone-400 hover:bg-border hover:text-amber-400">
                        {reflectionExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      </button>
                    </div>
                    {block.show_reflection_prompt !== false && reflectionExpanded && (
                      <div className="border-t border-border p-3">
                        <TiptapEditor value={block.reflection_prompt_text || ""} onChange={(reflection_prompt_text) => updateDynamicBlock(step, index, { reflection_prompt_text })} placeholder="Think of an everyday product or app you use that frustrates you..." ariaLabel="Reflection question" compact />
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
            {block.type === "writing" && <WritingBlockEditor block={block} onChange={(changes) => updateDynamicBlock(step, index, changes)} />}
            {block.type === "image" && <div className="space-y-2"><MediaAssetInput kind="image" value={block.imageUrl} onChange={(value) => updateDynamicBlockById(step, block.id, { imageUrl: value })} /><input value={block.caption} onChange={(event) => updateDynamicBlock(step, index, { caption: event.target.value })} placeholder="Image caption" className="w-full rounded border border-border bg-background p-2 text-xs text-stone-200 outline-none focus:border-amber-500/40" aria-label="Image block caption" /></div>}
            {block.type === "resource" && <div className="space-y-2"><MediaAssetInput kind="resource" value={block.resourceUrl} onChange={(value) => updateDynamicBlockById(step, block.id, { resourceUrl: value })} /><input value={block.description || ""} onChange={(event) => updateDynamicBlock(step, index, { description: event.target.value })} placeholder="Document description" className="w-full rounded border border-border bg-background p-2 text-xs text-stone-200 outline-none focus:border-amber-500/40" aria-label="Document description" /></div>}
            {block.type === "question" && (
              <div className="space-y-2">
                <label className="block text-xs text-stone-500">Question type
                  <select value={block.question_type || "multiple_choice"} onChange={(event) => updateDynamicBlock(step, index, { question_type: event.target.value as "multiple_choice" | "open_ended" })} className="mt-1 w-full rounded border border-border bg-background p-2 text-xs text-stone-200 [color-scheme:dark]" aria-label="Question type">
                    <option value="multiple_choice">Multiple Choice</option>
                    <option value="open_ended">Open-Ended Response</option>
                  </select>
                </label>
                <TiptapEditor value={block.prompt} onChange={(value) => updateDynamicBlock(step, index, { prompt: value })} placeholder="Question or task prompt" ariaLabel="Question or task prompt" />
                {(block.question_type || "multiple_choice") === "open_ended" ? (
                  <TiptapEditor value={block.sample_answer || ""} onChange={(value) => updateDynamicBlock(step, index, { sample_answer: value })} placeholder="Optional model answer or evaluation guide" ariaLabel="Sample answer or instructor guide" />
                ) : (
                  <>
                    {block.options.map((option, optionIndex) => (
                      <div key={`${block.id}-${optionIndex}`} className="flex gap-2">
                        <input value={option} onChange={(event) => updateDynamicBlock(step, index, { options: block.options.map((value, valueIndex) => valueIndex === optionIndex ? event.target.value : value) })} placeholder={`Option ${optionIndex + 1} (optional)`} className="min-w-0 flex-1 rounded border border-border bg-background p-2 text-xs text-stone-200 outline-none focus:border-amber-500/40" aria-label={`Question option ${optionIndex + 1}`} />
                        <button type="button" onClick={() => requestDelete(`Remove option ${optionIndex + 1}?`, () => updateDynamicBlock(step, index, { options: block.options.filter((_, valueIndex) => valueIndex !== optionIndex) }))} disabled={block.options.length <= 1} aria-label={`Remove question option ${optionIndex + 1}`} className="rounded border border-border px-2 text-stone-500 hover:border-red-400 hover:text-red-300 disabled:opacity-30"><X className="h-3.5 w-3.5" /></button>
                      </div>
                    ))}
                    <button type="button" onClick={() => updateDynamicBlock(step, index, { options: [...block.options, ""] })} className="flex items-center gap-1 text-xs text-amber-400 hover:text-amber-400"><Plus className="h-3 w-3" /> Add option</button>
                    <input value={block.correct_answer} onChange={(event) => updateDynamicBlock(step, index, { correct_answer: event.target.value })} placeholder="Correct Answer / Key" className="w-full rounded border border-amber-500/40 bg-background p-2 text-xs text-stone-200 outline-none focus:border-amber-500/40" aria-label="Correct Answer / Key" />
                  </>
                )}
              </div>
            )}
            {block.type === "quiz" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-stone-400">
                  <span>Questions</span>
                  <button
                    type="button"
                    onClick={() => updateDynamicBlock(step, index, {
                      questions: [...block.questions, {
                        id: `${block.id}-q-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : Date.now()}`,
                        type: "multiple_choice",
                        prompt: "",
                        options: ["", "", ""],
                        correct_answer: "",
                      }],
                    })}
                    className="flex items-center gap-1 text-amber-400 hover:text-amber-300"
                  >
                    <Plus className="h-3 w-3" /> Add Question
                  </button>
                </div>
                {block.questions.map((question, questionIndex) => {
                  const questionType: ExerciseQuestionType = normalizeQuizQuestionType(question.type, question.question_type) || "multiple_choice";
                  const updateQuestion = (patch: Partial<QuizQuestion>) => updateDynamicBlock(step, index, {
                    questions: block.questions.map((item, itemIndex) => itemIndex === questionIndex ? { ...item, ...patch } : item),
                  });
                  return (
                    <section key={`${question.id || "question"}-${questionIndex}`} className="space-y-3 rounded border border-border bg-background p-3">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-semibold text-stone-200">Question {questionIndex + 1}</h4>
                        <button
                          type="button"
                          onClick={() => requestDelete(`Delete question ${questionIndex + 1}?`, () => updateDynamicBlock(step, index, { questions: block.questions.filter((_, itemIndex) => itemIndex !== questionIndex) }))}
                          disabled={block.questions.length <= 1}
                          aria-label={`Remove question ${questionIndex + 1}`}
                          className="rounded p-1 text-stone-500 hover:bg-surface hover:text-red-300 disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <label className="block text-xs text-stone-500">
                        Question type
                        <select
                          value={questionType}
                          onChange={(event) => {
                            const type = event.target.value as ExerciseQuestionType;
                            updateQuestion({
                              type,
                              question_type: type,
                              options: type === "true_false_not_given" ? ["True", "False", "Not Given"] : type === "multiple_choice" ? (question.options?.length ? question.options : ["", "", ""]) : [],
                              pairs: type === "matching" ? (question.pairs?.length ? question.pairs : [{ left: "", right: "" }]) : question.pairs,
                              correct_answer: "",
                              sample_answer: undefined,
                              acceptableAnswers: undefined,
                            });
                          }}
                          className="mt-1 w-full rounded border border-border bg-surface p-2 text-xs text-stone-200 [color-scheme:dark]"
                          aria-label={`Question ${questionIndex + 1} type`}
                        >
                          <option value="multiple_choice">Multiple Choice</option>
                          <option value="true_false_not_given">True / False / Not Given</option>
                          <option value="fill_in_the_blanks">Fill in the Blanks (Cloze / Drag & Drop)</option>
                          <option value="short_answer">Short Answer / Open Question</option>
                          <option value="matching">Matching</option>
                        </select>
                      </label>
                      <div className="space-y-1">
                        <p className="text-xs text-stone-500">Section Title / Instructions (Optional)</p>
                        <TiptapEditor
                          value={questionType === "fill_in_the_blanks"
                            ? getQuizQuestionSectionHeader(question)
                            : question.sectionHeader || ""}
                          onChange={(sectionHeader) => updateQuestion({ sectionHeader })}
                          placeholder="Add section remarks or guidelines for this question..."
                          ariaLabel={`Question ${questionIndex + 1} section title or instructions`}
                          compact
                        />
                      </div>
                      {questionType === "fill_in_the_blanks" ? (
                        <div className="block space-y-1.5">
                          <span className="block text-xs font-medium text-stone-300">Question Text (Sentence with Blanks)</span>
                          <TiptapEditor
                            value={getQuizQuestionPrompt(question)}
                            onChange={(text) => {
                              updateQuestion({
                                text,
                                prompt: text,
                                textWithBlanks: undefined,
                                text_with_blanks: undefined,
                                sentenceWithBlanks: undefined,
                                sentence_with_blanks: undefined,
                                questionText: undefined,
                                question_text: undefined,
                                acceptableAnswers: parseFillInBlanks(
                                  text,
                                  getQuizQuestionAcceptableAnswers(question).map((answers) => answers[0] || ""),
                                ).map((blank) => [blank.answer]),
                              });
                            }}
                            placeholder="The capital of France is [Paris]."
                            ariaLabel={`Question ${questionIndex + 1} text with blanks`}
                          />
                          <span className="block text-[11px] leading-relaxed text-stone-500">
                            Supported blanks: [answer] or [blank], ___, and repeated em/en dashes (—— or ––). Use [answer] in JSON imports.
                          </span>
                        </div>
                      ) : (
                        <TiptapEditor
                          value={getQuizQuestionPrompt(question)}
                          onChange={(prompt) => updateQuestion({ prompt })}
                          placeholder={`Write question ${questionIndex + 1}`}
                          ariaLabel={`Question ${questionIndex + 1} prompt`}
                          compact
                          defaultBold
                        />
                      )}
                      {questionType === "multiple_choice" && (
                        <div className="space-y-2">
                          {question.options?.map((option, optionIndex) => (
                            <div key={`${question.id}-${optionIndex}`} className="flex gap-2">
                              <input
                                value={option}
                                onChange={(event) => updateQuestion({ options: (question.options || []).map((value, valueIndex) => valueIndex === optionIndex ? event.target.value : value) })}
                                placeholder={`Option ${optionIndex + 1}`}
                                className="min-w-0 flex-1 rounded border border-border bg-surface p-2 text-xs text-stone-200"
                                aria-label={`Question ${questionIndex + 1} option ${optionIndex + 1}`}
                              />
                              <button
                                type="button"
                                onClick={() => requestDelete(`Remove option ${optionIndex + 1} from question ${questionIndex + 1}?`, () => updateQuestion({ options: (question.options || []).filter((_, valueIndex) => valueIndex !== optionIndex) }))}
                                disabled={(question.options || []).length <= 2}
                                aria-label={`Remove question ${questionIndex + 1} option ${optionIndex + 1}`}
                                className="rounded border border-border px-2 text-stone-500 hover:text-red-300 disabled:opacity-30"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                          <button type="button" onClick={() => updateQuestion({ options: [...(question.options || []), ""] })} className="flex items-center gap-1 text-xs text-amber-400">
                            <Plus className="h-3 w-3" /> Add option
                          </button>
                        </div>
                      )}
                      {questionType === "matching" && (
                        <div className="space-y-2">
                          {(question.pairs || []).map((pair, pairIndex) => (
                            <div key={`${question.id}-pair-${pairIndex}`} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                              <input
                                value={pair.left}
                                onChange={(event) => updateQuestion({ pairs: (question.pairs || []).map((item, itemIndex) => itemIndex === pairIndex ? { ...item, left: event.target.value } : item) })}
                                placeholder={`Left item ${pairIndex + 1}`}
                                className="min-w-0 rounded border border-border bg-surface p-2 text-xs text-stone-200"
                                aria-label={`Question ${questionIndex + 1} pair ${pairIndex + 1} left item`}
                              />
                              <input
                                value={pair.right}
                                onChange={(event) => updateQuestion({ pairs: (question.pairs || []).map((item, itemIndex) => itemIndex === pairIndex ? { ...item, right: event.target.value } : item) })}
                                placeholder={`Right match ${pairIndex + 1}`}
                                className="min-w-0 rounded border border-border bg-surface p-2 text-xs text-stone-200"
                                aria-label={`Question ${questionIndex + 1} pair ${pairIndex + 1} right match`}
                              />
                              <button
                                type="button"
                                onClick={() => requestDelete(`Remove matching pair ${pairIndex + 1}?`, () => updateQuestion({ pairs: (question.pairs || []).filter((_, itemIndex) => itemIndex !== pairIndex) }))}
                                disabled={(question.pairs || []).length <= 1}
                                aria-label={`Remove matching pair ${pairIndex + 1}`}
                                className="rounded border border-border px-2 text-stone-500 hover:text-red-300 disabled:opacity-30"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() => updateQuestion({ pairs: [...(question.pairs || []), { left: "", right: "" }] })}
                            className="flex items-center gap-1 text-xs text-amber-400"
                          >
                            <Plus className="h-3 w-3" /> Add pair
                          </button>
                        </div>
                      )}
                      {questionType === "fill_in_the_blanks" && (
                        <div className="space-y-2">
                          <textarea
                            value={getQuizQuestionWordBank(question).join("\n")}
                            onChange={(event) => updateQuestion({ wordBank: event.target.value.split(/[\n,]/).map((word) => word.trim()).filter(Boolean) })}
                            placeholder="Optional word bank (one item per line)"
                            rows={2}
                            className="w-full resize-y rounded border border-border bg-surface p-2 text-xs text-stone-200"
                            aria-label={`Question ${questionIndex + 1} word bank`}
                          />
                          <p className="text-[11px] text-stone-500">Type one answer per line. You can also separate answers with commas.</p>
                          <label className="flex items-center gap-2 text-xs text-stone-400">
                            <input type="checkbox" checked={question.caseSensitive === true} onChange={(event) => updateQuestion({ caseSensitive: event.target.checked })} className="h-4 w-4 accent-amber-500" />
                            Case-sensitive answers
                          </label>
                        </div>
                      )}
                      {questionType === "true_false_not_given" ? (
                        <label className="block text-xs text-stone-500">Correct answer
                          <select value={question.correct_answer || ""} onChange={(event) => updateQuestion({ correct_answer: event.target.value })} className="mt-1 w-full rounded border border-amber-500/40 bg-surface p-2 text-xs text-stone-200 [color-scheme:dark]">
                            <option value="">Select correct answer</option>
                            <option value="True">True</option>
                            <option value="False">False</option>
                            <option value="Not Given">Not Given</option>
                          </select>
                        </label>
                      ) : questionType === "multiple_choice" ? (
                        <input value={question.correct_answer || question.correctAnswer || ""} onChange={(event) => updateQuestion({ correct_answer: event.target.value })} placeholder="Correct answer (match an option)" className="w-full rounded border border-amber-500/40 bg-surface p-2 text-xs text-stone-200" aria-label={`Question ${questionIndex + 1} correct answer`} />
                      ) : questionType === "short_answer" ? (
                        <TiptapEditor value={question.sample_answer || question.correct_answer || ""} onChange={(sample_answer) => updateQuestion({ sample_answer, correct_answer: sample_answer })} placeholder="Optional sample answer / evaluation key" ariaLabel={`Question ${questionIndex + 1} sample answer`} compact />
                      ) : questionType === "matching" ? null : (
                        <input value={question.correct_answer || ""} onChange={(event) => updateQuestion({ correct_answer: event.target.value })} placeholder="Optional answer key (defaults to bracketed answers)" className="w-full rounded border border-amber-500/40 bg-surface p-2 text-xs text-stone-200" aria-label={`Question ${questionIndex + 1} answer key`} />
                      )}
                    </section>
                  );
                })}
              </div>
            )}
            </div>
          </div>
          </React.Fragment>
          );
        })}
        {renderQuickAdd(blocks.length)}
        {isBlockPickerOpen && (
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            onClick={() => setIsBlockPickerOpen(false)}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby={`block-picker-title-${step}`}
              className="w-full max-w-2xl rounded-xl border border-amber-500/30 bg-[#141a23] p-5 shadow-2xl sm:p-6"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-5 flex items-start justify-between gap-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-400">Content Builder</p>
                  <h3 id={`block-picker-title-${step}`} className="mt-1 font-sans text-lg font-semibold text-stone-100">Choose a block</h3>
                  <p className="mt-1 text-xs text-stone-400">Select a block to add it at position {blockInsertIndex + 1}.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsBlockPickerOpen(false)}
                  className="rounded-md p-2 text-stone-400 transition hover:bg-white/5 hover:text-stone-100"
                  aria-label="Close block picker"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {BLOCK_PICKER_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  return (
                    <button
                      key={option.type}
                      type="button"
                      onClick={() => handleAddBlock(option.type, blockInsertIndex)}
                      className="group flex min-h-20 items-start gap-3 rounded-lg border border-border bg-background/70 p-3 text-left transition hover:border-amber-500/50 hover:bg-amber-500/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-amber-500/20 bg-amber-500/10 text-amber-400 transition group-hover:border-amber-500/40 group-hover:bg-amber-500/15">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-stone-100">{option.label}</span>
                        <span className="mt-1 block text-[11px] leading-relaxed text-stone-500">{option.description}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-w-0 rounded-xl border border-border bg-surface/60 p-3 text-[#d9dce0] sm:p-5">
      <div className="mb-4 flex items-center justify-between border-b border-border pb-3">
        <h2 className="flex items-center gap-2 font-sans text-xl font-semibold">
          <Layers className="h-5 w-5 text-amber-400" />
          Lesson Content Tailor
        </h2>
        {onPreview && (
          <button
            type="button"
            onClick={onPreview}
            className="flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-stone-300 transition hover:text-white"
          >
            <Eye className="h-3.5 w-3.5" /> Student View
          </button>
        )}
      </div>

      {!hideStageNavigation && (
        <nav aria-label="Lesson content steps" className="mb-6 w-full">
          <div className="scrollbar-none flex w-full items-center justify-between gap-2 overflow-x-auto sm:gap-3">
            {STUDY_STEPS.filter((step) => step.id !== "results").map((step) => {
              const isActive = activeStep === step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => navigateToStep(step.id)}
                  aria-current={isActive ? "step" : undefined}
                  className={`group flex shrink-0 items-center gap-2 whitespace-nowrap rounded-none border-0 px-0 py-1 text-[12px] leading-none transition-all duration-200 ease-out ${isActive ? "text-amber-400" : "text-[#545d70] hover:text-[#858d9c]"}`}
                >
                  <span className={`flex h-[18px] w-[18px] items-center justify-center rounded-full text-[10px] transition-all ${isActive ? "border border-amber-500/40 bg-amber-500/20 text-amber-400" : "border border-border bg-transparent text-transparent"}`}>
                    {isActive ? step.stepNumber : <span>{step.stepNumber}</span>}
                  </span>
                  {step.label}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <div className="min-w-0 space-y-4">{renderDynamicBuilder(activeStep)}</div>
      <DeleteConfirmationDialog request={deleteConfirmation} onCancel={() => setDeleteConfirmation(null)} />
    </div>
  );
}

export default LessonTailorEditor;
