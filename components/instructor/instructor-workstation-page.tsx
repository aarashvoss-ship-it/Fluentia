"use client";

import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Editor } from "@tiptap/core";
import { Archive, ArchiveRestore, Check, ChevronDown, ChevronRight, Copy, Download, Eye, EyeOff, FileJson2, FileText, Folder, Grid3X3, GripVertical, Image, List, MoreVertical, MoveDown, MoveUp, Pencil, Plus, Search, Trash2, X, Lightbulb, UploadCloud } from "lucide-react";
import { deleteAsset, uploadAsset } from "@/services/asset-service";
import { LessonBuilderSidebar, LessonTailorEditor } from "@/components/instructor/lesson-tailor-editor";
import { InstructorBannerManager, type BannerPosition } from "@/components/instructor/banner-manager";
import { normalizeBannerDimness } from "@/lib/banner-position";
import { SubmissionEvaluator, FeedbackPayload } from "@/components/instructor/submission-evaluator";
import { getSubmissionById, setInstructorEvaluationStatus, updateSubmission } from "@/lib/evaluations";
import {
  buildCanonicalTasksFromLessonV2,
  groupCanonicalTasksByStage,
  isContractV2Module,
  resolveCanonicalResponse,
} from "@/lib/evaluation-contract-mapper";
import { isSubmissionMetadataKey, normalizeSubmissionAnswers } from "@/lib/submission-answers";
import {
  getReviewStageContent,
  matchesReviewStageAlias,
  normalizeReviewStageLabel,
  type InstructorReviewStageId,
} from "@/lib/instructor-review-stages";
import type { UnifiedReportStage } from "@/components/shared/unified-report-card";
import type { CanonicalTaskResponse, EvaluatableTaskContract } from "@/types/evaluation-contract";
import { ContentBlock, LessonEvaluation, QuizQuestion, StrictStepContent, StudentProfile, StudentSubmission, StudyStepId, type LessonResource } from "@/types/lesson";
import { assignLessonToAllActiveStudents, clearStudentLessonResources, createLesson, deleteLesson, getLessonBaseById, getLessons, isShadowingPractice, publishLessonAndAssign, removeLessonResource, removeStudentLessonCustomResource, saveLessonResources, setLessonAssignments, setStudentLessonResourceSelected, unassignLesson, updateLesson, type LessonAssignmentResourceOptions, type LessonTags, type LessonWithVersion } from "@/lib/lessons";
import { PublishedLessonState } from "@/lib/lesson-store";
import { deduplicateStudents, StudentUser } from "@/lib/users";
import { FLUENTIA_DATA_UPDATED_EVENT, saveInstructorFeedback } from "@/services/storage-service";
import { AccessCard } from "@/components/access/access-card";
import { MarkdownContent } from "@/components/study-room/markdown-content";
import { ExerciseQuestions } from "@/components/study-room/exercise-questions";
import { FillInBlanksMarkdown } from "@/components/study-room/fill-in-blanks-markdown";
import { WritingBlockRenderer } from "@/components/shared/writing-block";
import { WordCountedTextarea } from "@/components/shared/word-counted-textarea";
import { DataTableResource, getDataTableResourceTitle, isDataTableResourceTitle } from "@/components/shared/data-table-resource";
import { InteractiveVideoBlock } from "@/components/shared/interactive-video-block";
import { CustomAudioPlayer } from "@/components/study-room/custom-audio-player";
import { MediaTranscriptAccordion } from "@/components/study-room/media-transcript-accordion";
import { Stepper } from "@/components/study-room/stepper";
import { StudyRoomStageLayout } from "@/components/study-room/study-room-stage-layout";
import { parseInteractiveTranscript } from "@/lib/transcripts";
import {
  FILL_IN_BLANKS_PATTERN,
  getQuizQuestionAcceptableAnswers,
  getQuizQuestionPrompt,
  normalizeFillInBlankTokens,
  normalizeQuizQuestion,
  normalizeQuizQuestionType,
  parseFillInBlankResponses,
  parseFillInBlanks,
} from "@/lib/fill-in-blanks";
import { formatMatchingAnswer, formatMatchingSelections } from "@/lib/quiz-matching";
import { AmbientMusicPlayer } from "@/components/study-room/ambient-music-player";
import { getStudentDirectory, getStudentProfile, normalizeStudentLevel, saveStudentProfile, STUDENT_CEFR_LEVELS, updateStudentTargetLevel, type StudentCefrLevel } from "@/lib/student-profiles";
import { getInstructorDirectory, type InstructorDirectoryEntry, type InstructorStatus } from "@/lib/instructors";
import { InstructorChatWidget } from "@/components/instructor/instructor-chat-widget";
import { useLessonEditorStore } from "@/lib/lesson-editor-store";
import { addResourceAsset, updateResourceAsset } from "@/lib/resource-hub-store";
import { Tooltip } from "@/components/shared/tooltip";
import { DeleteConfirmationDialog, type DeleteConfirmationRequest } from "@/components/shared/delete-confirmation-dialog";
import { DisplaySettingsControl } from "@/components/shared/display-settings";
import { TiptapEditor } from "@/components/shared/tiptap-editor";
import { LessonBuilderFormattingContext, type LessonBuilderIconTarget } from "@/components/shared/lesson-builder-formatting-context";
import { LessonBuilderFormattingToolbar } from "@/components/instructor/lesson-builder-formatting-toolbar";
import { MembershipWalletPanel } from "@/components/instructor/membership-wallet-panel";
import { InstructorTestsPanel } from "@/components/instructor/instructor-tests-panel";
import { TestEvaluationPanel } from "@/components/instructor/test-evaluation-panel";
import { DynamicLucideIcon } from "@/components/shared/lucide-icon-picker";
import { SidebarBlockCard } from "@/components/shared/sidebar-block-card";
import { ImageBlockRenderer } from "@/components/shared/image-block-renderer";
import { isFullWidthWhenSidebarEmpty, mapSidebarBlocksToMainBlocks } from "@/lib/sidebar-placement";
import { getStudyHubResourceHref, StudyHubDownloadButton, StudyHubFlashcardDeck, StudyHubResourceCard } from "@/components/shared/study-hub-resource-card";
import { StudentStudyRoomPreview, STUDENT_PREVIEW_CHANNEL, type StudentPreviewSnapshot, type StudentPreviewStep } from "@/components/instructor/student-study-room-preview";
import { LearningSidebar, type LearningTab } from "@/components/study-room/learning-sidebar";
import type { StudyHubResource } from "@/components/shared/study-hub-resource-card";
import { ResourceHubPage } from "@/components/instructor/resource-hub-page";
import { ResourceHubImportDialog } from "@/components/instructor/resource-hub-import-dialog";
import { LessonAssignmentResourceDialog, type LessonAssignmentCustomResourceDraft } from "@/components/instructor/lesson-assignment-resource-dialog";
import type { MainCategory, ResourceAsset, ResourceAssetInput, SubCategory } from "@/types/resource-hub";
import { createLessonTrack, getLessonTracks, updateLessonTrack, type LessonTrack } from "@/lib/lesson-tracks";
import { buildRichModuleLessonInput, getRichModuleDraft } from "@/lib/rich-module-draft";
import { downloadBuilderJson, formatBuilderJson, serializeLessonDefinition } from "@/lib/builder-json-export";
import { formatJsonFileSize, readBuilderJsonFile } from "@/lib/json-file-import";

interface InstructorWorkstationProps {
  instructorId: string;
  lessonSlug: string;
}

type InstructorWorkspaceTab = "dashboard" | "library" | "builder" | "evaluation" | "directory" | "resources" | "resource-hub" | "membership" | "tests";

const INSTRUCTOR_WORKSPACE_TABS: InstructorWorkspaceTab[] = [
  "dashboard",
  "library",
  "builder",
  "evaluation",
  "resource-hub",
  "directory",
  "resources",
  "membership",
  "tests",
];

function getWorkspaceTabFromUrl(): InstructorWorkspaceTab {
  if (typeof window === "undefined") return "dashboard";
  const params = new URLSearchParams(window.location.search);
  if (params.has("lessonId") || params.has("edit")) return "builder";
  const tab = params.get("tab");
  if (tab === "students" || tab === "instructors") return "directory";
  if (tab === "music") return "resource-hub";
  return INSTRUCTOR_WORKSPACE_TABS.find((candidate) => candidate === tab) || "dashboard";
}

function getDirectoryTabFromUrl(): "students" | "instructors" {
  if (typeof window === "undefined") return "students";
  const params = new URLSearchParams(window.location.search);
  return params.get("directory") === "instructors" || params.get("tab") === "instructors" ? "instructors" : "students";
}

function resizeTextareaToContent(textarea: HTMLTextAreaElement | null) {
  if (!textarea) return;
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

function LessonMetadataDisclosure({
  lessonId,
  lessonTitle,
  level,
  tags,
  expanded,
  compact = false,
  onToggle,
}: {
  lessonId: string;
  lessonTitle: string;
  level: string;
  tags: { label: string; className: string }[];
  expanded: boolean;
  compact?: boolean;
  onToggle: () => void;
}) {
  const disclosureId = `lesson-tags-${lessonId}`;

  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-center gap-2">
        <span className={`${compact ? "rounded px-1.5" : "rounded-full px-2"} shrink-0 bg-amber-500/20 py-1 text-[10px] text-amber-400`}>{level}</span>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-controls={disclosureId}
          aria-label={`${expanded ? "Hide" : "Show"} tags for ${lessonTitle}`}
          className="inline-flex min-w-0 cursor-pointer items-center gap-1 text-xs text-slate-400 transition-colors hover:text-amber-400"
        >
          <span className="truncate">{expanded ? "Hide tags" : `+${tags.length} tags`}</span>
          <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
      </div>
      <div
        id={disclosureId}
        aria-hidden={!expanded}
        className="grid transition-[grid-template-rows] duration-300 ease-in-out"
        style={{ gridTemplateRows: expanded ? "1fr" : "0fr" }}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="flex flex-wrap gap-1.5 pt-2">
            {tags.map((tag, index) => (
              <span key={`${tag.label}-${index}`} className={`${tag.className} ${compact ? "rounded px-1.5" : "rounded-full px-2"} py-1 text-[10px]`}>
                {tag.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

type SidebarBlock = { id: string; title: string; body: string; icon?: string; parentMainBlockId?: string; imageUrl?: string; altText?: string; includeImage?: boolean };
type SidebarBlocksByStep = Partial<Record<"warm_up" | "lesson" | "listening" | "reading" | "writing" | "speaking", SidebarBlock[]>>;

const SIDEBAR_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

function StepSidebarEditorPanel({
  sidebarStep,
  setSidebarStep,
  sidebarBlocksByStep,
  setSidebarBlocksByStep,
  mainBlocks,
}: {
  sidebarStep: keyof SidebarBlocksByStep;
  setSidebarStep: (step: keyof SidebarBlocksByStep) => void;
  sidebarBlocksByStep: SidebarBlocksByStep;
  setSidebarBlocksByStep: React.Dispatch<React.SetStateAction<SidebarBlocksByStep>>;
  mainBlocks: ContentBlock[];
}) {
  const lessonBuilderFormatting = useContext(LessonBuilderFormattingContext);
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [imageUploadStatus, setImageUploadStatus] = useState<Record<string, string>>({});
  const [deleteConfirmation, setDeleteConfirmation] = useState<DeleteConfirmationRequest | null>(null);
  const [draggedSidebarBlockId, setDraggedSidebarBlockId] = useState<string | null>(null);
  const draggedSidebarBlockIdRef = useRef<string | null>(null);
  const contentId = "step-sidebar-editor-content";
  const moveSidebarBlock = (fromIndex: number, toIndex: number) => {
    setSidebarBlocksByStep((current) => {
      const blocks = [...(current[sidebarStep] || [])];
      if (fromIndex < 0 || fromIndex >= blocks.length || toIndex < 0 || toIndex >= blocks.length) return current;
      const [movedBlock] = blocks.splice(fromIndex, 1);
      blocks.splice(toIndex, 0, movedBlock);
      return { ...current, [sidebarStep]: blocks };
    });
  };
  const dropSidebarBlock = (targetBlockId: string) => {
    const blocks = sidebarBlocksByStep[sidebarStep] || [];
    const fromIndex = blocks.findIndex((block) => block.id === draggedSidebarBlockIdRef.current);
    const toIndex = blocks.findIndex((block) => block.id === targetBlockId);
    if (fromIndex !== -1 && toIndex !== -1 && fromIndex !== toIndex) moveSidebarBlock(fromIndex, toIndex);
    draggedSidebarBlockIdRef.current = null;
    setDraggedSidebarBlockId(null);
  };
  const updateSidebarBlock = (blockId: string, patch: Partial<SidebarBlock>) => {
    setSidebarBlocksByStep((current) => ({
      ...current,
      [sidebarStep]: (current[sidebarStep] || []).map((item) => item.id === blockId ? { ...item, ...patch } : item),
    }));
  };
  const uploadSidebarImage = async (block: SidebarBlock, file?: File) => {
    if (!file) return;
    if (!SIDEBAR_IMAGE_TYPES.has(file.type)) {
      setImageUploadStatus((current) => ({ ...current, [block.id]: "Choose a PNG, JPG, or WebP image." }));
      return;
    }
    setImageUploadStatus((current) => ({ ...current, [block.id]: "Uploading image..." }));
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    try {
      const url = await uploadAsset(file, safeName, "images/instructor");
      updateSidebarBlock(block.id, { imageUrl: url });
      setImageUploadStatus((current) => ({ ...current, [block.id]: "Image uploaded." }));
    } catch (error) {
      console.error("Sidebar image upload failed:", error);
      const message = error instanceof Error && error.message ? error.message : "Unable to store the image.";
      setImageUploadStatus((current) => ({ ...current, [block.id]: `Upload failed: ${message}` }));
    }
  };

  return (
    <section className="rounded-xl border border-border bg-surface/60 p-5">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setIsCollapsed((collapsed) => !collapsed)}
          aria-expanded={!isCollapsed}
          aria-controls={contentId}
          className="flex min-w-0 items-center gap-2 text-left"
        >
          <ChevronDown className={`h-4 w-4 shrink-0 text-stone-400 transition-transform duration-200 ${isCollapsed ? "-rotate-90" : ""}`} aria-hidden="true" />
          <h3 className="font-sans text-xl font-semibold text-stone-100">Step Sidebar</h3>
        </button>
        <button
          type="button"
          onClick={() => setSidebarBlocksByStep((current) => ({
            ...current,
            [sidebarStep]: [...(current[sidebarStep] || []), { id: `sidebar-${Date.now()}`, title: "", body: "", includeImage: false }],
          }))}
          className="inline-flex min-h-9 items-center gap-1.5 rounded border border-amber-500/40 bg-background px-3 text-xs font-normal text-stone-200 transition hover:border-amber-500/40"
        >
          <Plus className="h-3.5 w-3.5" /> Add Block
        </button>
      </div>
      <div
        id={contentId}
        aria-hidden={isCollapsed}
        inert={isCollapsed}
        className="grid transition-[grid-template-rows] duration-200 ease-in-out"
        style={{ gridTemplateRows: isCollapsed ? "0fr" : "1fr" }}
      >
        <div className="min-h-0 overflow-hidden">
          <label className="mt-3 block text-xs text-stone-500">
        Editing step
        <select value={sidebarStep} onChange={(event) => setSidebarStep(event.target.value as keyof SidebarBlocksByStep)} className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200 [color-scheme:dark]" aria-label="Sidebar step">
          <option value="warm_up">Warm-up</option>
          <option value="lesson">Lesson</option>
          <option value="listening">Listening</option>
          <option value="reading">Reading</option>
          <option value="writing">Writing</option>
          <option value="speaking">Speaking</option>
        </select>
          </label>
          <div className="mt-4 space-y-3">
        {(sidebarBlocksByStep[sidebarStep] || []).map((block) => (
          <div
            key={block.id}
            onFocusCapture={() => lessonBuilderFormatting?.onIconTargetChange({
              kind: "sidebar",
              step: sidebarStep,
              blockId: block.id,
              label: block.title || "Sidebar block",
              icon: block.icon || "",
              onChange: (icon) => updateSidebarBlock(block.id, { icon: icon || undefined }),
            })}
            onDragOver={(event) => {
              if (!draggedSidebarBlockIdRef.current) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
            }}
            onDrop={(event) => {
              event.preventDefault();
              dropSidebarBlock(block.id);
            }}
            className={`space-y-3 rounded-md border border-border bg-surface p-3 transition-all duration-200 ${draggedSidebarBlockId === block.id ? "scale-[0.99] opacity-50" : "opacity-100"}`}
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                draggable
                onDragStart={(event) => {
                  draggedSidebarBlockIdRef.current = block.id;
                  setDraggedSidebarBlockId(block.id);
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", block.id);
                }}
                onDragEnd={() => {
                  draggedSidebarBlockIdRef.current = null;
                  setDraggedSidebarBlockId(null);
                }}
                className="flex h-9 w-7 shrink-0 cursor-grab items-center justify-center rounded text-stone-500 transition hover:bg-background hover:text-amber-400 active:cursor-grabbing"
                aria-label={`Drag to reorder ${block.title || "sidebar block"}`}
                title="Drag to reorder"
              >
                <GripVertical className="h-4 w-4" aria-hidden="true" />
              </button>
              <input
                value={block.title.trim().toLowerCase() === "sidebar note" ? "" : block.title}
                onChange={(event) => setSidebarBlocksByStep((current) => ({
                  ...current,
                  [sidebarStep]: (current[sidebarStep] || []).map((item) => item.id === block.id ? { ...item, title: event.target.value } : item),
                }))}
                className="h-9 min-w-0 flex-1 rounded border border-border bg-background px-2.5 text-xs font-semibold text-stone-200 outline-none focus:border-amber-500/40"
                aria-label="Sidebar block title"
                placeholder="Enter sidebar block title..."
              />
              <button
                type="button"
                onClick={() => moveSidebarBlock((sidebarBlocksByStep[sidebarStep] || []).findIndex((item) => item.id === block.id), (sidebarBlocksByStep[sidebarStep] || []).findIndex((item) => item.id === block.id) - 1)}
                disabled={(sidebarBlocksByStep[sidebarStep] || []).findIndex((item) => item.id === block.id) === 0}
                className="flex h-9 w-8 shrink-0 items-center justify-center rounded border border-border text-stone-400 transition hover:border-amber-500/40 hover:text-amber-400 disabled:opacity-30"
                aria-label={`Move ${block.title || "sidebar block"} up`}
              >
                <MoveUp className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => moveSidebarBlock((sidebarBlocksByStep[sidebarStep] || []).findIndex((item) => item.id === block.id), (sidebarBlocksByStep[sidebarStep] || []).findIndex((item) => item.id === block.id) + 1)}
                disabled={(sidebarBlocksByStep[sidebarStep] || []).findIndex((item) => item.id === block.id) === (sidebarBlocksByStep[sidebarStep] || []).length - 1}
                className="flex h-9 w-8 shrink-0 items-center justify-center rounded border border-border text-stone-400 transition hover:border-amber-500/40 hover:text-amber-400 disabled:opacity-30"
                aria-label={`Move ${block.title || "sidebar block"} down`}
              >
                <MoveDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <Tooltip content="Delete sidebar block">
              <button
                type="button"
                onClick={() => setDeleteConfirmation({
                  title: `Delete ${block.title || "sidebar block"}?`,
                  description: "Are you sure you want to delete this sidebar block? This action cannot be undone.",
                  onConfirm: () => setSidebarBlocksByStep((current) => ({
                    ...current,
                    [sidebarStep]: (current[sidebarStep] || []).filter((item) => item.id !== block.id),
                  })),
                })}
                aria-label={`Delete ${block.title}`}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-border text-stone-400 transition hover:border-red-500/60 hover:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              </Tooltip>
            </div>
            <div className="space-y-3 rounded-md border border-border bg-background/40 p-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-stone-300">
                <input
                  type="checkbox"
                  checked={block.includeImage ?? Boolean(block.imageUrl?.trim() || block.altText?.trim())}
                  onChange={(event) => updateSidebarBlock(block.id, { includeImage: event.target.checked })}
                  className="h-4 w-4 accent-amber-500"
                  aria-label={`Include image in ${block.title || "sidebar block"}`}
                />
                Include Image
              </label>
              <div
                aria-hidden={!(block.includeImage ?? Boolean(block.imageUrl?.trim() || block.altText?.trim()))}
                inert={!(block.includeImage ?? Boolean(block.imageUrl?.trim() || block.altText?.trim()))}
                className="grid transition-[grid-template-rows,opacity] duration-300 ease-in-out"
                style={{ gridTemplateRows: (block.includeImage ?? Boolean(block.imageUrl?.trim() || block.altText?.trim())) ? "1fr" : "0fr", opacity: (block.includeImage ?? Boolean(block.imageUrl?.trim() || block.altText?.trim())) ? 1 : 0 }}
              >
              <div className="min-h-0 space-y-3 overflow-hidden">
              <label className="block text-[11px] text-stone-500">
                Image URL
                <input
                  type="url"
                  value={block.imageUrl || ""}
                  onChange={(event) => {
                    updateSidebarBlock(block.id, { imageUrl: event.target.value });
                    setImageUploadStatus((current) => ({ ...current, [block.id]: "" }));
                  }}
                  placeholder="https://example.com/image.jpg"
                  className="mt-1 w-full rounded border border-border bg-surface p-2 text-xs text-stone-200 outline-none focus:border-amber-500/40"
                  aria-label={`Image URL for ${block.title || "sidebar block"}`}
                />
              </label>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded border border-dashed border-border px-3 py-2 text-xs text-stone-300 transition hover:border-amber-500/40 hover:text-amber-400">
                <Image className="h-4 w-4" aria-hidden="true" />
                Upload Image
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  aria-label={`Upload sidebar image for ${block.title || "sidebar block"}`}
                  onChange={(event) => {
                    void uploadSidebarImage(block, event.target.files?.[0]);
                    event.currentTarget.value = "";
                  }}
                />
              </label>
              {imageUploadStatus[block.id] && <p className="text-[11px] text-stone-400" role="status">{imageUploadStatus[block.id]}</p>}
              <label className="block text-[11px] text-stone-500">
                Alt Text / Caption (Optional)
                <input
                  value={block.altText || ""}
                  onChange={(event) => updateSidebarBlock(block.id, { altText: event.target.value })}
                  placeholder="Describe the image for students"
                  className="mt-1 w-full rounded border border-border bg-surface p-2 text-xs text-stone-200 outline-none focus:border-amber-500/40"
                  aria-label={`Image alt text or caption for ${block.title || "sidebar block"}`}
                />
              </label>
              {block.imageUrl?.trim() && (
                <figure className="overflow-hidden rounded-lg border border-border bg-background">
                  <img
                    src={block.imageUrl}
                    alt={block.altText || ""}
                    loading="lazy"
                    onError={(event) => { event.currentTarget.style.display = "none"; }}
                    className="aspect-[4/3] w-full object-cover transition-opacity duration-300"
                  />
                  {block.altText?.trim() && <figcaption className="px-2.5 py-2 text-[11px] leading-relaxed text-stone-500">{block.altText}</figcaption>}
                </figure>
              )}
              </div>
              </div>
            </div>
            <label className="block text-[11px] text-stone-500">
              Align Next To (Main Block)
              <select
                value={block.parentMainBlockId || ""}
                onChange={(event) => setSidebarBlocksByStep((current) => ({
                  ...current,
                  [sidebarStep]: (current[sidebarStep] || []).map((item) => item.id === block.id ? { ...item, parentMainBlockId: event.target.value || undefined } : item),
                }))}
                className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200 [color-scheme:dark] focus:border-amber-500/40"
                aria-label={`Align ${block.title || "sidebar block"} next to main block`}
              >
                <option value="">Unlinked (Use sidebar sequence)</option>
                {mainBlocks.map((mainBlock, mainIndex) => <option key={mainBlock.id} value={mainBlock.id}>{mainIndex + 1}. {mainBlock.title || `${mainBlock.type} block`}</option>)}
              </select>
            </label>
            <TiptapEditor
              value={block.body}
              onChange={(body) => updateSidebarBlock(block.id, { body })}
              placeholder="Start typing sidebar content or use formatting options..."
              ariaLabel={`Sidebar content for ${block.title || "sidebar block"}`}
              compact
              wrapToolbar
            />
          </div>
        ))}
        {(sidebarBlocksByStep[sidebarStep] || []).length === 0 && <p className="rounded-md border border-dashed border-border p-4 text-xs text-stone-500">No sidebar blocks for this step.</p>}
          </div>
        </div>
      </div>
      <DeleteConfirmationDialog request={deleteConfirmation} onCancel={() => setDeleteConfirmation(null)} />
    </section>
  );
}

type AddStudentDraft = {
  fullName: string;
  email: string;
  currentLevel: StudentCefrLevel | "";
  assignedInstructor: string;
  focusWeaknesses: string;
  coreGoal: string;
  dashboardNote: string;
};
type AddInstructorDraft = {
  fullName: string;
  email: string;
  specialization: string;
  status: InstructorStatus;
  bio: string;
};
const EMPTY_ADD_STUDENT_DRAFT: AddStudentDraft = {
  fullName: "",
  email: "",
  currentLevel: "",
  assignedInstructor: "",
  focusWeaknesses: "",
  coreGoal: "",
  dashboardNote: "",
};
const EMPTY_ADD_INSTRUCTOR_DRAFT: AddInstructorDraft = {
  fullName: "",
  email: "",
  specialization: "",
  status: "active",
  bio: "",
};

function normalizeInstructorRecord(value: unknown, assignedCount = 0): InstructorDirectoryEntry {
  const record = value as Record<string, unknown>;
  return {
    id: typeof record.id === "string" ? record.id : "",
    name: typeof record.name === "string" ? record.name : "",
    email: typeof record.email === "string" ? record.email : "",
    slug: typeof record.slug === "string" ? record.slug : "",
    token: typeof record.token === "string" ? record.token : "",
    specialization: typeof record.specialization === "string" ? record.specialization : "",
    status: record.status === "on_leave" ? "on_leave" : "active",
    maxStudentCapacity: Number.isFinite(record.max_student_capacity) ? Number(record.max_student_capacity) : 20,
    assignedCount,
    bio: typeof record.bio === "string" ? record.bio : "",
    createdAt: typeof record.created_at === "string" ? record.created_at : "",
    updatedAt: typeof record.updated_at === "string" ? record.updated_at : "",
  };
}

const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
const EMPTY_LESSON_TAGS: LessonTags = { domain: "", skill_focus: "", practice_type: "", custom: [] };

function normalizeCefrLevel(value: unknown) {
  const normalized = typeof value === "string" ? value.trim().toUpperCase() : "";
  return CEFR_LEVELS.includes(normalized as (typeof CEFR_LEVELS)[number]) ? normalized : "B1";
}

function normalizeLessonTags(value: unknown, content: Record<string, any> = {}): LessonTags {
  const embeddedTags = content.tags && typeof content.tags === "object" && !Array.isArray(content.tags)
    ? content.tags as Record<string, unknown>
    : {};
  const source = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : embeddedTags;
  const custom = Array.isArray(source.custom) ? source.custom : Array.isArray(source.custom_tags) ? source.custom_tags : [];
  const stringValue = (candidate: unknown, fallback: unknown) => typeof candidate === "string" ? candidate : typeof fallback === "string" ? fallback : "";
  return {
    domain: stringValue(source.domain, content.domain || content.topicDomain),
    skill_focus: stringValue(source.skill_focus, content.skill_focus || content.skillFocus || content.primarySkill),
    practice_type: stringValue(source.practice_type, content.practice_type || content.practiceType),
    custom: custom.filter((tag): tag is string => typeof tag === "string").map((tag) => tag.trim()).filter(Boolean),
  };
}

function normalizeBannerPosition(value: unknown): BannerPosition {
  if (typeof value === "number" && Number.isFinite(value)) {
    const y = Math.max(0, Math.min(100, value));
    return { x: 50, y };
  }
  if (!value || typeof value !== "object") return { x: 50, y: 50 };
  const position = value as { x?: unknown; y?: unknown };
  return {
    x: typeof position.x === "number" && Number.isFinite(position.x) ? Math.max(0, Math.min(100, position.x)) : 50,
    y: typeof position.y === "number" && Number.isFinite(position.y) ? Math.max(0, Math.min(100, position.y)) : 50,
  };
}

function parseCustomLessonTags(value: string) {
  return [...new Set(value.split(",").map((tag) => tag.trim()).filter(Boolean))];
}

const SIDEBAR_STEP_KEYS = ["warm_up", "lesson", "listening", "reading", "writing", "speaking"] as const;

function normalizeSidebarBlocksByStep(raw: unknown): SidebarBlocksByStep {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const source = raw as Record<string, unknown>;
  const out: SidebarBlocksByStep = {};
  for (const key of SIDEBAR_STEP_KEYS) {
    const value = source[key];
    if (Array.isArray(value)) {
      const blocks: SidebarBlock[] = value
        .filter((item): item is Record<string, unknown> => !!item && typeof item === "object" && !Array.isArray(item))
        .map((item, index) => ({
          id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `sidebar-${key}-${Date.now()}-${index}`,
          title: typeof item.title === "string" ? item.title : typeof item.name === "string" ? item.name : "",
          body: typeof item.body === "string" ? item.body : typeof item.text === "string" ? item.text : "",
          imageUrl: typeof item.imageUrl === "string" ? item.imageUrl : undefined,
          altText: typeof item.altText === "string" ? item.altText : undefined,
          includeImage: typeof item.includeImage === "boolean" ? item.includeImage : undefined,
          icon: typeof item.icon === "string" ? item.icon : undefined,
          parentMainBlockId: typeof item.parentMainBlockId === "string" && item.parentMainBlockId.trim() ? item.parentMainBlockId.trim() : undefined,
        }));
      if (blocks.length) out[key] = blocks;
    }
  }

  const nestedMap = source.sidebarBlocksByStep ?? source.sidebar_blocks_by_step ?? source.sidebarBlocks ?? source.sidebar_blocks;
  if (nestedMap && typeof nestedMap === "object" && !Array.isArray(nestedMap)) {
    for (const [rawKey, value] of Object.entries(nestedMap as Record<string, unknown>)) {
      const normalizedKey = SIDEBAR_STEP_KEYS.find((key) => key === rawKey || key === rawKey.replace(/[-_ ]+/g, "_")) ?? undefined;
      if (!normalizedKey || !Array.isArray(value)) continue;
      const blocks = value
        .filter((item): item is Record<string, unknown> => !!item && typeof item === "object" && !Array.isArray(item))
        .map((item, index) => ({
          id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `sidebar-${normalizedKey}-${Date.now()}-${index}`,
          title: typeof item.title === "string" ? item.title : typeof item.name === "string" ? item.name : "",
          body: typeof item.body === "string" ? item.body : typeof item.text === "string" ? item.text : "",
          imageUrl: typeof item.imageUrl === "string" ? item.imageUrl : undefined,
          altText: typeof item.altText === "string" ? item.altText : undefined,
          includeImage: typeof item.includeImage === "boolean" ? item.includeImage : undefined,
          icon: typeof item.icon === "string" ? item.icon : undefined,
          parentMainBlockId: typeof item.parentMainBlockId === "string" && item.parentMainBlockId.trim() ? item.parentMainBlockId.trim() : undefined,
        }));
      if (blocks.length) out[normalizedKey] = blocks;
    }
  }
  return out;
}

function cloneSidebarBlocksByStep(blocks: SidebarBlocksByStep): SidebarBlocksByStep {
  const out: SidebarBlocksByStep = {};
  for (const key of SIDEBAR_STEP_KEYS) {
    const list = blocks[key];
    if (list?.length) out[key] = list.map((block) => ({ ...block }));
  }
  return out;
}

type StudentResourceType = "note" | "reading" | "flashcard" | "flashcards" | "quiz" | "audio" | "data_table" | "file" | "image" | "video" | "links";
type ResourceEditorType = Exclude<StudentResourceType, "flashcards">;
type FlashcardItem = {
  id?: string;
  front: string;
  back: string;
  explanation?: string;
};
type StudentResourceEntry = {
  id: string;
  student_id: string;
  student_token: string;
  lesson_id: string | null;
  type?: StudentResourceType;
  resource_type: StudentResourceType;
  title: string;
  body?: string | null;
  link_url?: string | null;
  question?: string | null;
  answer?: string | null;
  explanation?: string | null;
  subtitle?: string | null;
  sub_title?: string | null;
  example?: string | null;
  cards?: FlashcardItem[] | null;
  original_filename?: string | null;
  media_type?: string | null;
  storage_path?: string | null;
  is_external_url?: boolean;
  created_at?: string;
  updated_at?: string;
};

type PendingReviewSubmission = {
  id: string;
  lessonId: string;
  studentId: string;
  submittedAt: string | null;
  status: string;
  evaluationStatus: "pending" | "published" | "archived";
  evaluationScore?: number | null;
  evaluationArchivedAt?: string | null;
  submission: StudentSubmission;
};

const REVIEWABLE_SUBMISSION_STATUSES = new Set([
  "submitted",
  "pending_evaluation",
  "completed",
  "reviewed",
  "evaluated",
]);

function normalizeReviewSubmissionStatus(status: unknown) {
  return typeof status === "string" && REVIEWABLE_SUBMISSION_STATUSES.has(status)
    ? status
    : "pending_evaluation";
}

type EvaluationArchiveEntry = {
  submission_id: string;
  student_id: string;
  assignment_id: string;
  title: string;
  submitted_at: string | null;
  status: "published" | "archived";
  assignment_type: "lesson" | "test";
  average_score: number | string | null;
  max_score: number | string | null;
  archived_at: string | null;
};

function isRecordValue(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

type LessonBuilderFormState = {
  studentId: string;
  title: string;
  slug: string;
  subtitle: string;
  instructorGuidance: string;
  moduleNumber: string;
  level: string;
  tags: LessonTags;
  customTagsText: string;
  status: "draft" | "published";
};

type LessonBuilderDraftSnapshot = {
  version: 1;
  lessonId: string | null;
  signature: string;
  syncedSignature: string;
  savedAt: string;
  lesson: LessonBuilderFormState;
  content: StrictStepContent;
  bannerUrl: string;
  customBannerUrl: string;
  bannerPosition: BannerPosition;
  bannerDimness: number;
  sidebarBlocksByStep: SidebarBlocksByStep;
  lessonResources: LessonResource[];
  lessonStatus: "draft" | "published";
};

function isLessonBuilderDraftSnapshot(value: unknown): value is LessonBuilderDraftSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const snapshot = value as Record<string, unknown>;
  const lesson = snapshot.lesson && typeof snapshot.lesson === "object" && !Array.isArray(snapshot.lesson)
    ? snapshot.lesson as Record<string, unknown>
    : null;
  const tags = lesson?.tags && typeof lesson.tags === "object" && !Array.isArray(lesson.tags)
    ? lesson.tags as Record<string, unknown>
    : null;
  const position = snapshot.bannerPosition && typeof snapshot.bannerPosition === "object" && !Array.isArray(snapshot.bannerPosition)
    ? snapshot.bannerPosition as Record<string, unknown>
    : null;
  return snapshot.version === 1
    && (snapshot.lessonId === null || typeof snapshot.lessonId === "string")
    && typeof snapshot.signature === "string"
    && typeof snapshot.syncedSignature === "string"
    && typeof snapshot.savedAt === "string"
    && !!lesson
    && typeof lesson.studentId === "string"
    && typeof lesson.title === "string"
    && typeof lesson.slug === "string"
    && typeof lesson.subtitle === "string"
    && typeof lesson.instructorGuidance === "string"
    && typeof lesson.moduleNumber === "string"
    && typeof lesson.level === "string"
    && !!tags
    && Array.isArray(tags.custom)
    && (lesson.status === "draft" || lesson.status === "published")
    && !!snapshot.content
    && typeof snapshot.content === "object"
    && !Array.isArray(snapshot.content)
    && typeof snapshot.bannerUrl === "string"
    && typeof snapshot.customBannerUrl === "string"
    && typeof snapshot.bannerDimness === "number"
    && !!position
    && typeof position.x === "number"
    && typeof position.y === "number"
    && !!snapshot.sidebarBlocksByStep
    && typeof snapshot.sidebarBlocksByStep === "object"
    && !Array.isArray(snapshot.sidebarBlocksByStep)
    && Array.isArray(snapshot.lessonResources)
    && (snapshot.lessonStatus === "draft" || snapshot.lessonStatus === "published");
}

type DashboardActivity = {
  id: string;
  type: "Evaluation" | "Active Workspace" | "Lesson Edit" | "Lesson Created";
  description: string;
  timestamp: number;
  actionLabel: string;
  onAction: () => void;
};

type InstructorReviewStage = UnifiedReportStage & { id: InstructorReviewStageId };

function canonicalResponseText(
  response: CanonicalTaskResponse | undefined,
  matchingPairs?: readonly { left: string; right: string }[],
) {
  const text = response?.text?.trim();
  if (text) return matchingPairs?.length
    ? formatMatchingAnswer(response?.text || "", matchingPairs)
    : response?.text || "";
  const selectedOption = response?.selectedOption?.trim();
  if (selectedOption) return response?.selectedOption || "";
  if (response?.pairs?.length) {
    return response.pairs.map(({ left, right }) => `${left} -> ${right}`).join("\n");
  }
  if (response?.blanks?.length) {
    return response.blanks.map((blank, index) => `Blank ${index + 1}: ${blank}`).join("\n");
  }
  if (response?.transcript?.trim()) return response.transcript;
  return "";
}

function formatRelativeActivityTime(timestamp: number) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "Time unavailable";
  const elapsed = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  if (hours < 48) return "Yesterday";
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return new Date(timestamp).toLocaleDateString();
}

function stripReviewMarkdown(value: string) {
  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|h[1-6]|li|blockquote|div)>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/^\s{0,3}#{1,6}\s*/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1$2")
    .replace(/(^|[^_])_([^_\n]+)_(?!_)/g, "$1$2")
    .replace(/[*_~`]/g, "")
    .trim();
}

function normalizeReviewAnswer(value: string) {
  return stripReviewMarkdown(value)
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function getReviewPrompt(...candidates: Array<string | undefined>) {
  const genericPrompt = /^(audio response|text response|reflection question|writing response|speaking recording|student response)$/i;
  return candidates.find((candidate) => candidate?.trim() && !genericPrompt.test(candidate.trim()))?.trim();
}

function getSpeakingBlockPrompt(block: ContentBlock): string | undefined {
  const definition = block as ContentBlock & {
    prompt?: string;
    question?: string;
    questionPrompt?: string;
    question_prompt?: string;
    body?: string;
    transcript?: string;
  };
  const explicitPrompt = getReviewPrompt(
    definition.prompt,
    definition.question,
    definition.questionPrompt,
    definition.question_prompt,
    definition.transcript,
  );
  if (explicitPrompt) return explicitPrompt;

  const body = definition.body?.trim();
  if (!body) return undefined;
  const quotedPrompt = body.match(/^\s*>\s*(.+?)\s*$/m)?.[1]
    || body.match(/["“]([^"”\n]*\?[^"”\n]*)["”]/)?.[1];
  if (quotedPrompt) return stripReviewMarkdown(quotedPrompt).replace(/^["“]|["”]$/g, "").trim();
  return body.split(/\r?\n/)
    .map((line) => stripReviewMarkdown(line))
    .find((line) => line.includes("?"));
}

const EMPTY_RESOURCE_DRAFT = {
  type: "note" as ResourceEditorType,
  title: "",
  body: "",
  linkUrl: "",
  question: "",
  answer: "",
  explanation: "",
  cards: [] as FlashcardItem[],
};

function getLessonResourceAssetInput(resource: LessonResource): ResourceAssetInput {
  const resourceType = resource.resourceType || "reading";
  const mainCategory: MainCategory = resourceType === "audio"
    ? "audios"
    : resourceType === "video"
      ? "videos"
      : ["image", "flashcard", "flashcards"].includes(resourceType)
        ? "visuals"
        : ["note", "reading", "quiz", "file", "data_table"].includes(resourceType)
          ? "documents"
          : "others";
  const subCategory: SubCategory = resource.subCategory || (
    resourceType === "audio" ? "Podcasts"
      : resourceType === "video" ? "Other Videos"
        : resourceType === "image" ? "Images"
          : resourceType === "flashcard" || resourceType === "flashcards" ? "Flashcards"
            : resourceType === "file" ? "PDFs"
              : mainCategory === "documents" ? "Texts" : "General"
  );
  const content: Record<string, unknown> = {
    body: resource.body ?? null,
    question: resource.question ?? null,
    answer: resource.answer ?? null,
    explanation: resource.explanation ?? null,
    subtitle: resource.subtitle ?? null,
    sub_title: resource.sub_title ?? null,
    example: resource.example ?? null,
    cards: resource.cards ?? [],
  };
  return {
    title: resource.title,
    description: resource.description || undefined,
    mainCategory,
    subCategory,
    url: resource.url,
    isDownloadable: resource.isDownloadable ?? true,
    cefrLevel: resource.cefrLevel || "All Levels",
    tags: resource.tags || [],
    resourceType,
    content,
    originalFilename: resource.original_filename ?? null,
    mediaType: resource.media_type ?? null,
    storagePath: resource.storage_path ?? null,
  };
}

function getResourceFlashcards(resource: StudentResourceEntry): FlashcardItem[] {
  const savedCards = resource.cards?.filter((card) => (
    card && typeof card.front === "string" && typeof card.back === "string"
  ));
  if (savedCards?.length) return savedCards;
  if (resource.resource_type === "flashcard" && resource.question && resource.answer) {
    return [{
      front: resource.question,
      back: resource.answer,
      explanation: resource.explanation || undefined,
    }];
  }
  return [];
}

function collectStudentFlashcards(resources: StudentResourceEntry[]) {
  const flashcardResources = resources
    .filter((resource) => resource.resource_type === "flashcard" || resource.resource_type === "flashcards")
    .slice()
    .sort((left, right) => {
      const leftTime = left.created_at ? new Date(left.created_at).getTime() : 0;
      const rightTime = right.created_at ? new Date(right.created_at).getTime() : 0;
      return leftTime - rightTime || left.id.localeCompare(right.id);
    });
  return flashcardResources.flatMap((resource) => getResourceFlashcards(resource).map((card, index) => ({
    ...card,
    id: card.id || `${resource.id}-${index}`,
    deckTitle: resource.title,
  })));
}

function FlashcardDraftList({
  cards,
  onRemove,
  onEdit,
  onMove,
}: {
  cards: FlashcardItem[];
  onRemove?: (index: number) => void;
  onEdit?: (index: number) => void;
  onMove?: (index: number, direction: -1 | 1) => void;
}) {
  if (cards.length === 0) {
    return <p className="rounded-md border border-dashed border-border px-3 py-3 text-xs text-stone-500">Cards you add will appear here before the deck is saved.</p>;
  }
  return (
    <ol className="space-y-2" aria-label="Cards in this draft deck">
      {cards.map((card, index) => (
        <li key={card.id || index} className="rounded-md border border-border bg-background p-3 text-xs text-stone-300">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="font-semibold text-amber-400">Card {index + 1}</span>
            <div className="flex items-center gap-2">
              {onEdit && <button type="button" onClick={() => onEdit(index)} className="text-stone-400 hover:text-amber-300" aria-label={`Edit card ${index + 1}`}>Edit</button>}
              {onMove && <>
                <button type="button" onClick={() => onMove(index, -1)} disabled={index === 0} className="text-stone-400 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40" aria-label={`Move card ${index + 1} up`}><MoveUp className="h-3.5 w-3.5" aria-hidden="true" /></button>
                <button type="button" onClick={() => onMove(index, 1)} disabled={index === cards.length - 1} className="text-stone-400 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-40" aria-label={`Move card ${index + 1} down`}><MoveDown className="h-3.5 w-3.5" aria-hidden="true" /></button>
              </>}
              {onRemove && <button type="button" onClick={() => onRemove(index)} className="text-stone-500 hover:text-red-300" aria-label={`Remove card ${index + 1}`}>Remove</button>}
            </div>
          </div>
          <p><span className="font-semibold text-stone-100">Front:</span> <MarkdownContent value={card.front} /></p>
          <p className="mt-1"><span className="font-semibold text-stone-100">Back:</span> <MarkdownContent value={card.back} /></p>
          {card.explanation && <MarkdownContent value={card.explanation} className="mt-1 text-stone-400" />}
        </li>
      ))}
    </ol>
  );
}

function SavedResourcePreview({ resource, title }: { resource: StudentResourceEntry; title: string }) {
  const cards = getResourceFlashcards(resource);
  const isDataTable = resource.resource_type === "data_table" || isDataTableResourceTitle(resource.title);

  if (resource.resource_type === "flashcard" || resource.resource_type === "flashcards") {
    const studyCards = cards.map((card) => ({
      id: card.id,
      question: card.front,
      answer: card.back,
      explanation: card.explanation,
    }));
    return studyCards.length > 0
      ? <StudyHubFlashcardDeck cards={studyCards} active renderDownloadButton={(card) => <StudyHubDownloadButton title={card.question} content={`${card.question}\n\n${card.answer}${card.explanation ? `\n\n${card.explanation}` : ""}`} />} />
      : <p className="text-sm text-stone-500">This deck does not contain any saved cards.</p>;
  }

  return (
    <StudyHubResourceCard
      resource={{ ...resource, resource_type: isDataTable ? "data_table" : resource.resource_type, title }}
      downloadButton={resource.resource_type === "note" || resource.resource_type === "reading" || resource.resource_type === "quiz" || resource.resource_type === "audio" || resource.resource_type === "video" || resource.resource_type === "image"
        ? <div className="mt-3"><StudyHubDownloadButton title={title} href={resource.link_url} content={resource.body} /></div>
        : undefined}
    />
  );
}

function DraftResourcePreview({
  type,
  title,
  body,
  bodyHtml,
  href,
  mediaType,
  filename,
}: {
  type: ResourceEditorType;
  title: string;
  body: string;
  bodyHtml: string;
  href: string | null;
  mediaType?: string;
  filename?: string;
}) {
  const resource = {
    id: "draft-preview",
    resource_type: type,
    title: title || "Untitled resource",
    body: body || null,
    bodyHtml: bodyHtml || null,
    link_url: href,
    media_type: mediaType,
    original_filename: filename,
  };
  return (
    <StudyHubResourceCard
      resource={resource}
      downloadButton={type === "note" || type === "reading" || type === "quiz" || type === "audio" || type === "video" || type === "image"
        ? <div className="mt-3"><StudyHubDownloadButton title={resource.title} href={href} content={body} /></div>
        : undefined}
    />
  );
}

function ResourceRichTextPreview({ html, fallback, className = "" }: { html: string; fallback: string; className?: string }) {
  const hasContent = html.trim() !== "" && html.trim() !== "<p></p>";
  return hasContent ? (
    <MarkdownContent value={html} className={className} dataTables />
  ) : (
    <p className={className}>{fallback}</p>
  );
}

function getResourcePreviewHref(value?: string | null) {
  if (!value?.trim()) return null;
  const rawUrl = value.trim();
  if (!/^https?:\/\//i.test(rawUrl)) return null;
  try {
    const url = new URL(rawUrl);
    return url.protocol === "http:" || url.protocol === "https:" ? rawUrl : null;
  } catch {
    return null;
  }
}

const RESOURCE_FILE_MEDIA_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  rtf: "application/rtf",
  odt: "application/vnd.oasis.opendocument.text",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

function getSupportedResourceMediaType(file: File) {
  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  const extensionType = RESOURCE_FILE_MEDIA_TYPES[extension];
  if (extensionType && (!file.type || file.type === "application/octet-stream")) return extensionType;
  return Object.values(RESOURCE_FILE_MEDIA_TYPES).includes(file.type.toLowerCase()) ? file.type.toLowerCase() : null;
}

function AudioTranscriptAccordion({ resourceId, transcript }: { resourceId: string; transcript: string }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const richTextTranscript = /<\/?(?:p|h[1-6]|ul|ol|li|blockquote|table|thead|tbody|tr|th|td|span|a|strong|em|s|code|pre|hr|br)\b/i.test(transcript);
  const transcriptLines = richTextTranscript ? [] : parseInteractiveTranscript(transcript);
  const contentId = `audio-transcript-${resourceId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-background/70">
      <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls={contentId}
        onClick={() => setIsExpanded((expanded) => !expanded)}
        className="flex w-full items-center justify-between gap-3 border-b border-border px-3 py-2 text-left text-[10px]  uppercase tracking-[0.14em] text-stone-400 transition hover:bg-amber-500/20 hover:text-amber-400"
      >
        <span>Transcript</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-amber-400 transition-transform duration-300 ${isExpanded ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      <div id={contentId} className={`grid transition-[grid-template-rows] duration-300 ease-out ${isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className="min-h-0 overflow-hidden">
          {richTextTranscript ? <MarkdownContent value={transcript} className="p-3 text-xs leading-relaxed text-stone-300" /> : transcriptLines.length > 0 ? <div className="divide-y divide-border">
            {transcriptLines.map((line, index) => <div key={`${line.seconds}-${index}`} className="flex items-start gap-3 px-3 py-2.5">
              <span className="shrink-0 rounded border border-amber-500/40 bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-amber-400">{line.timestamp}</span>
              <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-stone-300">{line.text}</p>
            </div>)}
          </div> : <p className="whitespace-pre-wrap break-words p-3 text-xs leading-relaxed text-stone-300">{transcript}</p>}
        </div>
      </div>
    </div>
  );
}

export default function InstructorWorkstationPage({
  instructorId,
  lessonSlug,
}: InstructorWorkstationProps) {
  const router = useRouter();
  const lessonId = lessonSlug;
  const resetStore = useLessonEditorStore((state) => state.resetStore);
  const bindLesson = useLessonEditorStore((state) => state.bindLesson);
  const editorLesson = useLessonEditorStore((state) => state.lesson);

  const [isMounted, setIsMounted] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const studentSelectionRequestId = useRef(0);
  const [resourceLessonId, setResourceLessonId] = useState<string | null>(null);

  const [students, setStudents] = useState<StudentUser[]>([]);
  const [instructors, setInstructors] = useState<InstructorDirectoryEntry[]>([]);
  const [instructorsLoading, setInstructorsLoading] = useState(false);
  const [instructorsError, setInstructorsError] = useState<string | null>(null);
  const [expandedInstructorIds, setExpandedInstructorIds] = useState<Set<string>>(() => new Set());
  const [savingInstructorId, setSavingInstructorId] = useState<string | null>(null);
  const [instructorSaveMessages, setInstructorSaveMessages] = useState<Record<string, string>>({});
  const [isAddInstructorOpen, setIsAddInstructorOpen] = useState(false);
  const [addInstructorDraft, setAddInstructorDraft] = useState<AddInstructorDraft>(EMPTY_ADD_INSTRUCTOR_DRAFT);
  const [isAddingInstructor, setIsAddingInstructor] = useState(false);
  const [addInstructorError, setAddInstructorError] = useState<string | null>(null);
  const selectedStudent = students.find((student) => student.id === selectedStudentId) || null;
  const [studentsLoading, setStudentsLoading] = useState(true);
  const [studentsError, setStudentsError] = useState<string | null>(null);
  const [publishStatus, setPublishStatus] = useState<string | null>(null);
  const [isImportingRichDraft, setIsImportingRichDraft] = useState(false);
  const [richDraftError, setRichDraftError] = useState<string | null>(null);
  const [lessonJsonInput, setLessonJsonInput] = useState("");
  const [lessonJsonErrors, setLessonJsonErrors] = useState<string[]>([]);
  const [lessonJsonStatus, setLessonJsonStatus] = useState<string | null>(null);
  const lessonJsonFileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedLessonJsonFile, setSelectedLessonJsonFile] = useState<{ name: string; size: number } | null>(null);
  const [isReadingLessonJson, setIsReadingLessonJson] = useState(false);
  const [lessonExportError, setLessonExportError] = useState<string | null>(null);
  const [lessonJsonCopied, setLessonJsonCopied] = useState(false);
  const [lessonToolbarTarget, setLessonToolbarTarget] = useState<{ editor: Editor; label: string } | null>(null);
  const [activeLessonIconTarget, setActiveLessonIconTarget] = useState<LessonBuilderIconTarget | null>(null);
  const handleLessonEditorFocus = useCallback((editor: Editor, label: string) => {
    setLessonToolbarTarget({ editor, label });
  }, []);
  const handleLessonEditorSelectionUpdate = useCallback((editor: Editor, label: string) => {
    setLessonToolbarTarget((current) => current?.editor === editor ? { editor, label } : current);
  }, []);
  const lessonBuilderFormattingContext = useMemo(() => ({
    onEditorFocus: handleLessonEditorFocus,
    onSelectionUpdate: handleLessonEditorSelectionUpdate,
    onIconTargetChange: setActiveLessonIconTarget,
  }), [handleLessonEditorFocus, handleLessonEditorSelectionUpdate]);

  const [databaseLessonId, setDatabaseLessonId] = useState<string | null>(null);
  const [reviewSubmissionId, setReviewSubmissionId] = useState<string | null>(null);
  const reviewSubmissionIdRef = useRef<string | null>(null);
  const submissionOpenRequestRef = useRef(0);
  const [reviewHydrationKey, setReviewHydrationKey] = useState(0);
  reviewSubmissionIdRef.current = reviewSubmissionId;
  const [reviewSubmissionLessonId, setReviewSubmissionLessonId] = useState<string | null>(null);
  const [openingSubmissionId, setOpeningSubmissionId] = useState<string | null>(null);
  const [canonicalSubmissionAnswers, setCanonicalSubmissionAnswers] = useState<{
    submissionId: string;
    answers: unknown;
  } | null>(null);
  const [submittedAssignments, setSubmittedAssignments] = useState<PendingReviewSubmission[]>([]);
  const [evaluationArchiveEntries, setEvaluationArchiveEntries] = useState<EvaluationArchiveEntry[]>([]);
  const [pendingSubmissionCount, setPendingSubmissionCount] = useState(0);
  const [pendingSubmissions, setPendingSubmissions] = useState<PendingReviewSubmission[]>([]);
  const [pendingSubmissionError, setPendingSubmissionError] = useState<string | null>(null);
  const [resubmissionSavingId, setResubmissionSavingId] = useState<string | null>(null);
  const [resubmissionError, setResubmissionError] = useState<string | null>(null);
  const [isPendingSubmissionsExpanded, setIsPendingSubmissionsExpanded] = useState(false);
  const [isRecentActivitiesExpanded, setIsRecentActivitiesExpanded] = useState(false);
  const [publishedLessonCount, setPublishedLessonCount] = useState(0);
  const [draftLessonCount, setDraftLessonCount] = useState(0);
  const [lessonStatus, setLessonStatus] = useState<"draft" | "published">("published");
  const [activeTab, setActiveTab] = useState<InstructorWorkspaceTab>(getWorkspaceTabFromUrl);
  const [evaluationSubTab, setEvaluationSubTab] = useState<"lessons" | "tests">("lessons");
  const [evaluationStatusFilter, setEvaluationStatusFilter] = useState<"pending" | "published" | "archived" | "all">("pending");
  const [evaluationSearch, setEvaluationSearch] = useState("");
  const [requestedTestAttemptId, setRequestedTestAttemptId] = useState<string | null>(null);
  const [requestedTestAttemptStatus, setRequestedTestAttemptStatus] = useState<"published" | "archived" | undefined>(undefined);
  const [directoryTab, setDirectoryTab] = useState<"students" | "instructors">(getDirectoryTabFromUrl);
  const [studentLevelFilter, setStudentLevelFilter] = useState<"All" | StudentCefrLevel>("All");
  const [studentInstructorFilter, setStudentInstructorFilter] = useState("All instructors");
  const [isAddStudentOpen, setIsAddStudentOpen] = useState(false);
  const [addStudentDraft, setAddStudentDraft] = useState<AddStudentDraft>(EMPTY_ADD_STUDENT_DRAFT);
  const [isAddingStudent, setIsAddingStudent] = useState(false);
  const [addStudentError, setAddStudentError] = useState<string | null>(null);
  const [savingProfileStudentId, setSavingProfileStudentId] = useState<string | null>(null);
  const [profileSaveMessages, setProfileSaveMessages] = useState<Record<string, string>>({});
  const [profileSaveToast, setProfileSaveToast] = useState<string | null>(null);
  const [expandedStudentIds, setExpandedStudentIds] = useState<Set<string>>(() => new Set());
  const [librarySearch, setLibrarySearch] = useState("");
  const [libraryLevel, setLibraryLevel] = useState("all");
  const [libraryDomain, setLibraryDomain] = useState("all");
  const [libraryStatusTab, setLibraryStatusTab] = useState<"published" | "draft">("published");
  const [librarySortBy, setLibrarySortBy] = useState<"title" | "domain" | "practiceType" | "skillFocus">("title");
  const [libraryView, setLibraryView] = useState<"grid" | "table">("grid");
  const [expandedLibraryMetadata, setExpandedLibraryMetadata] = useState<Set<string>>(() => new Set());
  const [assignmentEditorLessonId, setAssignmentEditorLessonId] = useState<string | null>(null);
  const [assignmentResourceRequest, setAssignmentResourceRequest] = useState<{ lesson: LessonWithVersion; studentIds: string[]; assignAll: boolean } | null>(null);
  const [isSavingAssignmentResources, setIsSavingAssignmentResources] = useState(false);
  const [assignmentResourceError, setAssignmentResourceError] = useState<string | null>(null);
  const [studentLessonResourceIds, setStudentLessonResourceIds] = useState<string[]>([]);
  const [studentLessonCustomResources, setStudentLessonCustomResources] = useState<Array<{ source_resource_id: string; resource: Record<string, unknown> }>>([]);
  const [studentLessonResourceError, setStudentLessonResourceError] = useState<string | null>(null);
  const [savingStudentLessonResourceId, setSavingStudentLessonResourceId] = useState<string | null>(null);
  const [quickTagEditor, setQuickTagEditor] = useState<{ lessonId: string; level: string; tags: LessonTags; customTagsText: string } | null>(null);
  const [quickTagSaving, setQuickTagSaving] = useState(false);
  const [quickTagError, setQuickTagError] = useState<string | null>(null);
  const [heroBannerOpen, setHeroBannerOpen] = useState(false);
  const [guidanceOpen, setGuidanceOpen] = useState(false);
  const [isLessonGuidanceExpanded, setIsLessonGuidanceExpanded] = useState(false);
  const [activeStudentsOpen, setActiveStudentsOpen] = useState(false);
  const [sidebarStep, setSidebarStep] = useState<keyof SidebarBlocksByStep>("warm_up");
  const [isBuilderSidebarCollapsed, setIsBuilderSidebarCollapsed] = useState(false);
  const pendingBuilderBlockRef = useRef<string | null>(null);
  const [sidebarBlocksByStep, setSidebarBlocksByStep] = useState<SidebarBlocksByStep>({});
  const [lessonResources, setLessonResources] = useState<LessonResource[]>([]);
  const [isResourceHubImportOpen, setIsResourceHubImportOpen] = useState(false);
  const [isManualLessonResourceOpen, setIsManualLessonResourceOpen] = useState(false);
  const [editingLessonResourceId, setEditingLessonResourceId] = useState<string | null>(null);
  const [isSavingLessonResources, setIsSavingLessonResources] = useState(false);
  const [isSavingResourceDraft, setIsSavingResourceDraft] = useState(false);
  const [studentResources, setStudentResources] = useState<StudentResourceEntry[]>([]);
  const [builderResourcesExpanded, setBuilderResourcesExpanded] = useState(false);
  const [resourceStudyHubPreviewOpen, setResourceStudyHubPreviewOpen] = useState(false);
  const [editingStudentResourceId, setEditingStudentResourceId] = useState<string | null>(null);
  const [expandedStudentResourceIds, setExpandedStudentResourceIds] = useState<Set<string>>(() => new Set());
  const [resourceDraft, setResourceDraft] = useState(EMPTY_RESOURCE_DRAFT);
  const [resourceBodyHtml, setResourceBodyHtml] = useState("");
  const [resourceQuestionHtml, setResourceQuestionHtml] = useState("");
  const [resourceAnswerHtml, setResourceAnswerHtml] = useState("");
  const [resourceExplanationHtml, setResourceExplanationHtml] = useState("");
  const [resourceInputMode, setResourceInputMode] = useState<"upload" | "url">("upload");
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioFilePreviewUrl, setAudioFilePreviewUrl] = useState<string | null>(null);
  const [resourceFile, setResourceFile] = useState<File | null>(null);
  const [resourceFilePreviewUrl, setResourceFilePreviewUrl] = useState<string | null>(null);
  const [isResourceFileDragging, setIsResourceFileDragging] = useState(false);
  const [resourceStatus, setResourceStatus] = useState<string | null>(null);
  const [flashcardIndex, setFlashcardIndex] = useState(0);
  const [editingFlashcardIndex, setEditingFlashcardIndex] = useState<number | null>(null);
  const [flashcardFlipped, setFlashcardFlipped] = useState(false);
  const [draftFlashcardFlipped, setDraftFlashcardFlipped] = useState(false);
  const [showFlashcardExplanation, setShowFlashcardExplanation] = useState(false);
  const [wrongCount, setWrongCount] = useState(0);
  const [rightCount, setRightCount] = useState(0);

  useEffect(() => {
    if (!audioFile) {
      setAudioFilePreviewUrl(null);
      return;
    }
    const previewUrl = URL.createObjectURL(audioFile);
    setAudioFilePreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [audioFile]);

  useEffect(() => {
    if (!resourceFile) {
      setResourceFilePreviewUrl(null);
      return;
    }
    const previewUrl = URL.createObjectURL(resourceFile);
    setResourceFilePreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [resourceFile]);

  const [workstationState, setWorkstationState] = useState<{
    content: StrictStepContent;
    bannerUrl: string;
    bannerPosition: BannerPosition;
    bannerDimness: number;
    customBannerUrl: string;
    studentProfile: StudentProfile;
    evaluation: LessonEvaluation;
    submission?: StudentSubmission;
  }>({
    content: {},
    bannerUrl: "",
    bannerPosition: { x: 50, y: 50 },
    bannerDimness: 20,
    customBannerUrl: "",
    studentProfile: {
      fullName: "",
      level: "",
      targetGoal: "",
      weaknesses: [],
      teacherNotes: "",
      attendanceRate: 0,
      completedModulesCount: 0,
    },
    evaluation: {
      scores: { task: 4, coherence: 4, lexical: 3, grammar: 4 },
      comments: "Great work on incorporating specific behavioral terms.",
      criterionFeedback: {},
      published: false,
    },
    submission: undefined,
  });
  const [isPublishing, setIsPublishing] = useState(false);
  const [isSplitPreviewOpen, setIsSplitPreviewOpen] = useState(false);
  const [isInlineStudentViewOpen, setIsInlineStudentViewOpen] = useState(false);
  const addBlockMenuOpenerRef = useRef<() => void>(() => undefined);
  const registerAddBlockMenuOpener = useCallback((openMenu: () => void) => {
    addBlockMenuOpenerRef.current = openMenu;
  }, []);
  const [previewStep, setPreviewStep] = useState<"warm_up" | "lesson" | "listening" | "reading" | "writing" | "speaking" | "results">("warm_up");
  const previewChannelRef = useRef<BroadcastChannel | null>(null);
  const [saveIndicator, setSaveIndicator] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [consecutiveSaveFailures, setConsecutiveSaveFailures] = useState(0);
  const [persistentSaveError, setPersistentSaveError] = useState<string | null>(null);
  const [localDraftError, setLocalDraftError] = useState<string | null>(null);
  const [cacheSyncVersion, setCacheSyncVersion] = useState(0);
  const [pendingRecoveryDraft, setPendingRecoveryDraft] = useState<LessonBuilderDraftSnapshot | null>(null);
  const [reauthenticationOpen, setReauthenticationOpen] = useState(false);
  const [reauthenticationEmail, setReauthenticationEmail] = useState("");
  const [reauthenticationPassword, setReauthenticationPassword] = useState("");
  const [showReauthenticationPassword, setShowReauthenticationPassword] = useState(false);
  const [reauthenticationError, setReauthenticationError] = useState<string | null>(null);
  const [reauthenticationLoading, setReauthenticationLoading] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [showSuccessCheck, setShowSuccessCheck] = useState(false);
  const hasLoadedLesson = useRef(false);
  const lastSavedDraftSignature = useRef<string | null>(null);
  const saveRequestId = useRef(0);
  const consecutiveSaveFailuresRef = useRef(0);
  const cacheSyncedSignatureRef = useRef<string | null>(null);
  const pendingRecoveryKeyRef = useRef<string | null>(null);
  const recoveryCheckedKeyRef = useRef<string | null>(null);
  const activeLessonIdRef = useRef<string | null>(null);
  const jsonImportPendingSaveRef = useRef(false);
  const lastEditQueryRef = useRef<string | null>(null);
  const workstationMountedRef = useRef(false);
  const saveInFlight = useRef(false);
  const pendingAutoSave = useRef(false);
  const lastInputAt = useRef(0);
  const inputTimer = useRef<number | null>(null);
  const autoSaveTimer = useRef<number | null>(null);
  const savedIndicatorTimer = useRef<number | null>(null);
  const getBuilderDraftStorageKey = useCallback(
    (lessonId: string | null = databaseLessonId) => `fluentia:lesson-builder-draft:${instructorId}:${lessonId || "new"}`,
    [databaseLessonId, instructorId],
  );
  const [validationErrors, setValidationErrors] = useState<Partial<Record<"selectedStudentId" | "title" | "slug" | "moduleNumber", string>>>({});
  const [createdLessons, setCreatedLessons] = useState<LessonWithVersion[]>([]);
  const isV2EvaluationModule = useMemo(() => {
    if (!reviewSubmissionId || !reviewSubmissionLessonId) return false;
    const lesson = createdLessons.find((item) => item.id === reviewSubmissionLessonId);
    const source = lesson || (
      databaseLessonId === reviewSubmissionLessonId
        ? { content: workstationState.content }
        : undefined
    );
    return isContractV2Module(source);
  }, [
    reviewSubmissionId,
    reviewSubmissionLessonId,
    createdLessons,
    databaseLessonId,
    workstationState.content,
  ]);
  const [lessonTracks, setLessonTracks] = useState<LessonTrack[]>([]);
  const [newTrackName, setNewTrackName] = useState("");
  const [editingTrack, setEditingTrack] = useState<{ id: string; name: string } | null>(null);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [libraryArchiveTab, setLibraryArchiveTab] = useState<"active" | "archived">("active");
  const [lessonPendingDelete, setLessonPendingDelete] = useState<LessonWithVersion | null>(null);
  const [isDeletingLesson, setIsDeletingLesson] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState<DeleteConfirmationRequest | null>(null);
  const activeBuilderStudent = selectedStudent;
  const activeBuilderLessonId = resourceLessonId || databaseLessonId || null;
  const [openLessonMenuId, setOpenLessonMenuId] = useState<string | null>(null);
  const [newLesson, setNewLesson] = useState({
    studentId: "",
    title: "",
    slug: "",
    subtitle: "",
    instructorGuidance: "",
    moduleNumber: "",
    level: "B1",
    tags: { ...EMPTY_LESSON_TAGS },
    customTagsText: "",
    status: "draft" as "draft" | "published",
  });
  const lessonTitleTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lessonSubtitleTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const livePreviewSnapshot: StudentPreviewSnapshot = {
    content: workstationState.content,
    sidebarBlocksByStep,
    studyHubResources: studentResources.map(({ id, lesson_id, resource_type, title, body, link_url, question, answer, explanation, subtitle, sub_title, example, cards, original_filename, media_type, storage_path }) => ({
      id,
      lesson_id,
      resource_type,
      title,
      body,
      link_url,
      question,
      answer,
      explanation,
      subtitle,
      sub_title,
      example,
      cards,
      original_filename,
      media_type,
      storage_path,
    })),
    step: previewStep,
    title: newLesson.title,
    subtitle: newLesson.subtitle,
    bannerUrl: workstationState.bannerUrl,
    bannerPosition: workstationState.bannerPosition,
    bannerDimness: workstationState.bannerDimness,
    moduleNumber: Number(newLesson.moduleNumber) || 1,
  };
  const livePreviewSnapshotRef = useRef(livePreviewSnapshot);
  livePreviewSnapshotRef.current = livePreviewSnapshot;

  useEffect(() => {
    if (!("BroadcastChannel" in window)) return;
    const channel = new BroadcastChannel(STUDENT_PREVIEW_CHANNEL);
    previewChannelRef.current = channel;
    channel.onmessage = (event: MessageEvent<{ type?: string; step?: StudentPreviewStep }>) => {
      if (event.data?.type === "preview-ready") {
        channel.postMessage({ type: "preview-state", snapshot: livePreviewSnapshotRef.current });
      }
      if (event.data?.type === "preview-step" && event.data.step) {
        setPreviewStep(event.data.step);
      }
    };
    return () => {
      channel.close();
      if (previewChannelRef.current === channel) previewChannelRef.current = null;
    };
  }, []);

  useEffect(() => {
    previewChannelRef.current?.postMessage({ type: "preview-state", snapshot: livePreviewSnapshot });
  }, [workstationState.content, sidebarBlocksByStep, studentResources, previewStep, newLesson.title, newLesson.subtitle, newLesson.moduleNumber, workstationState.bannerUrl, workstationState.bannerPosition, workstationState.bannerDimness]);

  useEffect(() => {
    resizeTextareaToContent(lessonTitleTextareaRef.current);
    resizeTextareaToContent(lessonSubtitleTextareaRef.current);
  }, [newLesson.title, newLesson.subtitle]);

  useEffect(() => {
    if (!profileSaveToast) return;
    const timeout = window.setTimeout(() => setProfileSaveToast(null), 4000);
    return () => window.clearTimeout(timeout);
  }, [profileSaveToast]);

  useEffect(() => {
    if (!isMounted || activeTab !== "directory" || directoryTab !== "instructors") return;
    let cancelled = false;
    setInstructorsLoading(true);
    setInstructorsError(null);
    getInstructorDirectory()
      .then((directory) => {
        if (cancelled) return;
        setInstructors(directory.map((instructor) => ({
          ...instructor,
          assignedCount: students.filter((student) => student.profile.assignedInstructor?.trim().toLowerCase() === instructor.name.trim().toLowerCase()).length,
        })));
      })
      .catch((error) => {
        if (!cancelled) setInstructorsError(error instanceof Error ? error.message : "Unable to load instructor profiles.");
      })
      .finally(() => {
        if (!cancelled) setInstructorsLoading(false);
      });
    return () => { cancelled = true; };
  }, [activeTab, directoryTab, isMounted, students]);

  const updateBuilderLevel = (level: string) => {
    setNewLesson((previous) => ({ ...previous, level }));
    setWorkstationState((previous) => ({ ...previous, content: { ...previous.content, level } }));
  };

  const updateBuilderTags = (tags: LessonTags, customTagsText = tags.custom.join(", ")) => {
    setNewLesson((previous) => ({ ...previous, tags, customTagsText }));
    setWorkstationState((previous) => ({
      ...previous,
      content: {
        ...previous.content,
        tags,
        domain: tags.domain,
        skill_focus: tags.skill_focus,
        practice_type: tags.practice_type,
      },
    }));
  };

  const readEditLessonQuery = () => {
    const params = new URLSearchParams(window.location.search);
    return params.get("lessonId") || params.get("edit");
  };

  const writeEditLessonQuery = (lessonId: string | null) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.delete("lessonId");
    url.searchParams.delete("edit");
    if (lessonId) url.searchParams.set("lessonId", lessonId);
    window.history.pushState({}, "", url);
    lastEditQueryRef.current = lessonId;
  };

  const resetBuilderState = (studentId = "") => {
    jsonImportPendingSaveRef.current = false;
    saveRequestId.current += 1;
    if (autoSaveTimer.current !== null) window.clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = null;
    if (savedIndicatorTimer.current !== null) window.clearTimeout(savedIndicatorTimer.current);
    savedIndicatorTimer.current = null;
    pendingAutoSave.current = false;
    saveInFlight.current = false;
    activeLessonIdRef.current = null;
    hasLoadedLesson.current = false;
    lastSavedDraftSignature.current = null;
    cacheSyncedSignatureRef.current = null;
    pendingRecoveryKeyRef.current = null;
    recoveryCheckedKeyRef.current = null;
    setPendingRecoveryDraft(null);
    resetStore();
    setDatabaseLessonId(null);
    setResourceLessonId(null);
    setReviewSubmissionId(null);
    setReviewSubmissionLessonId(null);
    setSidebarBlocksByStep({});
    setSidebarStep("warm_up");
    setLessonResources([]);
    setIsResourceHubImportOpen(false);
    setIsManualLessonResourceOpen(false);
    setEditingLessonResourceId(null);
    setEditingFlashcardIndex(null);
    setSelectedStudentId(studentId || null);
    setNewLesson({ studentId, title: "", slug: "", subtitle: "", instructorGuidance: "", moduleNumber: "", level: "B1", tags: { ...EMPTY_LESSON_TAGS }, customTagsText: "", status: "draft" });
    setWorkstationState((previous) => ({
      ...previous,
      content: {},
      bannerUrl: "",
      bannerPosition: { x: 50, y: 50 },
      bannerDimness: 20,
      customBannerUrl: "",
      studentProfile: { fullName: "", level: "", targetGoal: "", weaknesses: [], teacherNotes: "", attendanceRate: 0, completedModulesCount: 0 },
      evaluation: { scores: { task: 4, coherence: 4, lexical: 3, grammar: 4 }, comments: "", criterionFeedback: {}, published: false },
      submission: undefined,
    }));
    setLessonStatus("draft");
    setSaveIndicator("idle");
    setLocalDraftError(null);
    setIsDirty(false);
    setShowSuccessCheck(false);
    setValidationErrors({});
    setPublishStatus(null);
    setPreviewStep("warm_up");
    setAudioFile(null);
    setResourceFile(null);
    setResourceDraft(EMPTY_RESOURCE_DRAFT);
    setEditingStudentResourceId(null);
    setExpandedStudentResourceIds(new Set());
    setResourceStatus(null);
  };

  const resetNewLessonForm = (studentId = "") => {
    setNewLesson({
      studentId,
      title: "",
      slug: "",
      subtitle: "",
      instructorGuidance: "",
      moduleNumber: "",
      level: "B1",
      tags: { ...EMPTY_LESSON_TAGS },
      customTagsText: "",
      status: "draft",
    });
    setLessonResources([]);
    setIsResourceHubImportOpen(false);
    setIsManualLessonResourceOpen(false);
    setEditingLessonResourceId(null);
    setEditingFlashcardIndex(null);
  };

  const startNewLesson = () => {
    writeEditLessonQuery(null);
    resetBuilderState();
    hasLoadedLesson.current = true;
    setActiveTab("builder");
  };

  const getDraftSignature = (content: StrictStepContent, title: string, subtitle: string, moduleNumber: string, slug = newLesson.slug) =>
    JSON.stringify({
      content,
      title: title.trim() || "Untitled Lesson",
      subtitle: subtitle.trim() || "A new Fluentia learning journey.",
      moduleNumber: Number(moduleNumber) || 1,
      slug: slug.trim().toLowerCase(),
      level: normalizeCefrLevel(newLesson.level),
      tags: newLesson.tags,
      customTagsText: newLesson.customTagsText,
      studentId: selectedStudentId || newLesson.studentId || "",
      bannerUrl: workstationState.bannerUrl,
      bannerPosition: workstationState.bannerPosition,
      bannerDimness: workstationState.bannerDimness,
      sidebarBlocksByStep,
      instructorGuidance: newLesson.instructorGuidance,
      lessonResources,
    });
  const currentDraftSignature = getDraftSignature(
    workstationState.content,
    newLesson.title,
    newLesson.subtitle,
    newLesson.moduleNumber,
  );
  const currentDraftSignatureRef = useRef(currentDraftSignature);
  currentDraftSignatureRef.current = currentDraftSignature;
  const isDraftDirty = lastSavedDraftSignature.current === null
    ? isDirty
    : currentDraftSignature !== lastSavedDraftSignature.current;
  const isSaveBarVisible = isDraftDirty || saveIndicator === "saving" || showSuccessCheck;
  const saveLessonChangesRef = useRef<((status: "draft" | "published", isAutoSave?: boolean, isPublishAction?: boolean) => Promise<boolean>) | null>(null);

  async function handleStudentChange(student: StudentUser) {
    const id = student?.id?.trim();
    if (!id) {
      writeEditLessonQuery(null);
      resetBuilderState();
      return;
    }
    writeEditLessonQuery(null);
    resetBuilderState(id);
    setSelectedStudentId(id);
    setNewLesson((previous) => ({
      ...previous,
      studentId: id,
      level: normalizeStudentLevel(student.profile.targetLevel || student.profile.level) || previous.level,
    }));
    setWorkstationState((previous) => ({ ...previous, studentProfile: student.profile }));
    const studentToken = student.token || student.id;
    const savedProfile = await getStudentProfile(studentToken).catch(() => null);
    if (savedProfile) {
      setWorkstationState((previous) => ({
        ...previous,
        studentProfile: {
          ...previous.studentProfile,
          ...savedProfile,
          id: student.id,
          fullName: savedProfile.fullName || previous.studentProfile.fullName || student.name,
          targetLevel: normalizeStudentLevel(savedProfile.targetLevel || savedProfile.level) || undefined,
          level: normalizeStudentLevel(savedProfile.targetLevel || savedProfile.level) || previous.studentProfile.level,
          targetGoal: savedProfile.targetGoal || previous.studentProfile.targetGoal,
          teacherNotes: savedProfile.teacherNotes || previous.studentProfile.teacherNotes,
        },
      }));
      const profileLevel = normalizeStudentLevel(savedProfile.targetLevel || savedProfile.level);
      if (profileLevel) setNewLesson((previous) => ({ ...previous, level: profileLevel }));
    }
  }

  async function handleBuilderStudentSelection(student: StudentUser) {
    const id = student.id.trim();
    if (!id) return;
    const requestId = ++studentSelectionRequestId.current;
    setSelectedStudentId(id);
    setNewLesson((previous) => ({ ...previous, studentId: id }));
    setWorkstationState((previous) => ({ ...previous, studentProfile: student.profile }));

    const savedProfile = await getStudentProfile(student.token || student.id).catch(() => null);
    if (!savedProfile || requestId !== studentSelectionRequestId.current) return;
    setWorkstationState((previous) => ({
      ...previous,
      studentProfile: {
        ...previous.studentProfile,
        ...savedProfile,
        id: student.id,
        fullName: savedProfile.fullName || student.name,
        targetLevel: normalizeStudentLevel(savedProfile.targetLevel || savedProfile.level) || undefined,
        level: normalizeStudentLevel(savedProfile.targetLevel || savedProfile.level) || previous.studentProfile.level,
        targetGoal: savedProfile.targetGoal || previous.studentProfile.targetGoal,
        teacherNotes: savedProfile.teacherNotes || previous.studentProfile.teacherNotes,
      },
    }));
  }

  async function handleStudentLevelChange(student: StudentUser, targetLevel: StudentCefrLevel) {
    const previousStudent = student;
    setStudents((current) => current.map((item) => item.id === student.id
      ? { ...item, profile: { ...item.profile, level: targetLevel, targetLevel } }
      : item));
    if (selectedStudentId === student.id) {
      setWorkstationState((current) => ({
        ...current,
        studentProfile: { ...current.studentProfile, level: targetLevel, targetLevel },
      }));
    }
    setPublishStatus(`${student.name}'s level updated locally. Click Save Changes to persist it.`);
    void Promise.resolve(previousStudent);
  }

  async function saveStudentProfileEntry(student: StudentUser, profile: StudentProfile) {
    const studentToken = student.token || student.id;
    const targetLevel = normalizeStudentLevel(profile.targetLevel || profile.level);
    const nextProfile = {
      ...profile,
      id: student.id,
      fullName: profile.fullName.trim() || student.name,
      email: profile.email?.trim() ?? student.email ?? "",
      targetLevel: targetLevel || undefined,
      level: targetLevel || "",
      weaknesses: profile.weaknesses || [],
    };
    const saveMode = await saveStudentProfile(studentToken, nextProfile);
    setStudents((current) => current.map((currentStudent) => currentStudent.id === student.id ? {
      ...currentStudent,
      name: nextProfile.fullName,
      email: nextProfile.email ?? currentStudent.email,
      profile: nextProfile,
    } : currentStudent));
    if (selectedStudentId === student.id) setWorkstationState((current) => ({ ...current, studentProfile: nextProfile }));
    window.dispatchEvent(new CustomEvent(FLUENTIA_DATA_UPDATED_EVENT, { detail: { type: "student-profile", studentToken } }));
    return saveMode;
  }

  function updateDirectoryStudentProfile(studentId: string, changes: Partial<StudentProfile>) {
    setStudents((current) => current.map((student) => student.id === studentId ? {
      ...student,
      ...(changes.email !== undefined ? { email: changes.email } : {}),
      profile: { ...student.profile, ...changes },
    } : student));
    if (selectedStudentId === studentId) {
      setWorkstationState((current) => ({ ...current, studentProfile: { ...current.studentProfile, ...changes } }));
    }
  }

  function toggleStudentProfile(studentId: string) {
    setExpandedStudentIds((current) => {
      const next = new Set(current);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  }

  function toggleInstructorProfile(instructorId: string) {
    setExpandedInstructorIds((current) => {
      const next = new Set(current);
      if (next.has(instructorId)) next.delete(instructorId);
      else next.add(instructorId);
      return next;
    });
  }

  function updateInstructorProfile(instructorId: string, changes: Partial<InstructorDirectoryEntry>) {
    setInstructors((current) => current.map((instructor) => instructor.id === instructorId
      ? { ...instructor, ...changes }
      : instructor));
  }

  async function handleSaveDirectoryStudent(event: React.MouseEvent<HTMLButtonElement>, student: StudentUser) {
    event.preventDefault();
    setSavingProfileStudentId(student.id);
    setProfileSaveMessages((current) => ({ ...current, [student.id]: "" }));
    setProfileSaveToast(null);
    try {
      await saveStudentProfileEntry(student, student.profile);
      setProfileSaveMessages((current) => ({ ...current, [student.id]: "Profile saved successfully!" }));
      setProfileSaveToast("Profile saved successfully!");
    } catch (error) {
      setProfileSaveMessages((current) => ({ ...current, [student.id]: error instanceof Error ? error.message : "Unable to save student profile." }));
    } finally {
      setSavingProfileStudentId(null);
    }
  }

  async function handleCreateStudent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsAddingStudent(true);
    setAddStudentError(null);
    try {
      const response = await fetch("/api/instructor/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(addStudentDraft),
      });
      const result = await response.json() as { student?: StudentUser; error?: string };
      if (!response.ok || !result.student) {
        throw new Error(result.error || "Unable to add student.");
      }

      const createdStudent = result.student;
      setStudents((current) => [createdStudent, ...current.filter((student) => student.id !== createdStudent.id)]);
      setStudentLevelFilter("All");
      setStudentInstructorFilter("All instructors");
      setExpandedStudentIds((current) => new Set(current).add(createdStudent.id));
      setAddStudentDraft(EMPTY_ADD_STUDENT_DRAFT);
      setIsAddStudentOpen(false);
      setProfileSaveToast("Student added successfully!");
    } catch (error) {
      setAddStudentError(error instanceof Error ? error.message : "Unable to add student.");
    } finally {
      setIsAddingStudent(false);
    }
  }

  async function handleCreateInstructor(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsAddingInstructor(true);
    setAddInstructorError(null);
    try {
      const response = await fetch("/api/instructor/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(addInstructorDraft),
      });
      const result = await response.json() as { instructor?: unknown; error?: string };
      if (!response.ok || !result.instructor) throw new Error(result.error || "Unable to create instructor.");
      const createdInstructor = normalizeInstructorRecord(result.instructor);
      setInstructors((current) => [createdInstructor, ...current.filter((instructor) => instructor.id !== createdInstructor.id)]);
      setExpandedInstructorIds((current) => new Set(current).add(createdInstructor.id));
      setAddInstructorDraft(EMPTY_ADD_INSTRUCTOR_DRAFT);
      setIsAddInstructorOpen(false);
    } catch (error) {
      setAddInstructorError(error instanceof Error ? error.message : "Unable to create instructor.");
    } finally {
      setIsAddingInstructor(false);
    }
  }

  async function persistInstructorUpdate(instructor: InstructorDirectoryEntry, changes: Partial<InstructorDirectoryEntry>) {
    const response = await fetch(`/api/instructor/${encodeURIComponent(instructor.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: changes.name ?? instructor.name,
        email: changes.email ?? instructor.email,
        specialization: changes.specialization ?? instructor.specialization,
        status: changes.status ?? instructor.status,
        maxStudentCapacity: changes.maxStudentCapacity ?? instructor.maxStudentCapacity,
        bio: changes.bio ?? instructor.bio,
      }),
    });
    const result = await response.json() as { instructor?: unknown; error?: string };
    if (!response.ok || !result.instructor) throw new Error(result.error || "Unable to save instructor profile.");
    const updatedInstructor = normalizeInstructorRecord(result.instructor, instructor.assignedCount);
    setInstructors((current) => current.map((item) => item.id === instructor.id ? updatedInstructor : item));
    return updatedInstructor;
  }

  async function handleSaveInstructor(event: React.MouseEvent<HTMLButtonElement>, instructor: InstructorDirectoryEntry) {
    event.preventDefault();
    setSavingInstructorId(instructor.id);
    setInstructorSaveMessages((current) => ({ ...current, [instructor.id]: "" }));
    try {
      await persistInstructorUpdate(instructor, instructor);
      setInstructorSaveMessages((current) => ({ ...current, [instructor.id]: "Instructor profile saved." }));
    } catch (error) {
      setInstructorSaveMessages((current) => ({ ...current, [instructor.id]: error instanceof Error ? error.message : "Unable to save instructor profile." }));
    } finally {
      setSavingInstructorId(null);
    }
  }

  async function handleDeactivateInstructor(event: React.MouseEvent<HTMLButtonElement>, instructor: InstructorDirectoryEntry) {
    event.preventDefault();
    if (instructor.status === "on_leave" || !window.confirm(`Place ${instructor.name} on leave? Their profile will remain available for reactivation.`)) return;
    setSavingInstructorId(instructor.id);
    setInstructorSaveMessages((current) => ({ ...current, [instructor.id]: "" }));
    try {
      await persistInstructorUpdate(instructor, { status: "on_leave" });
      setInstructorSaveMessages((current) => ({ ...current, [instructor.id]: "Instructor placed on leave." }));
    } catch (error) {
      setInstructorSaveMessages((current) => ({ ...current, [instructor.id]: error instanceof Error ? error.message : "Unable to deactivate instructor." }));
    } finally {
      setSavingInstructorId(null);
    }
  }

  const persistLessonResourceList = async (nextResources: LessonResource[], removedResourceId?: string) => {
    setIsSavingLessonResources(true);
    try {
      const updatedLesson = databaseLessonId
        ? removedResourceId
          ? await removeLessonResource(databaseLessonId, removedResourceId)
          : await saveLessonResources(databaseLessonId, nextResources)
        : null;
      const nextContent = { ...workstationState.content, lessonResources: nextResources };
      setLessonResources(nextResources);
      setWorkstationState((previous) => ({ ...previous, content: { ...previous.content, lessonResources: nextResources } }));
      if (updatedLesson) {
        setCreatedLessons((current) => current.map((lesson) => lesson.id === updatedLesson.id ? updatedLesson : lesson));
        const savedSignature = getDraftSignature(
          nextContent,
          newLesson.title,
          newLesson.subtitle,
          newLesson.moduleNumber,
        );
        lastSavedDraftSignature.current = savedSignature;
        currentDraftSignatureRef.current = savedSignature;
        cacheSyncedSignatureRef.current = savedSignature;
        setIsDirty(false);
        setSaveIndicator("saved");
        setCacheSyncVersion((version) => version + 1);
        consecutiveSaveFailuresRef.current = 0;
        setConsecutiveSaveFailures(0);
        setPersistentSaveError(null);
        setPublishStatus(lessonStatus === "published"
          ? "Resource changes saved and synced to active student Study Hubs."
          : "Resources saved to the lesson draft.");
      } else {
        setIsDirty(true);
      }
      return updatedLesson;
    } finally {
      setIsSavingLessonResources(false);
    }
  };

  const importResourceHubAssets = async (assets: ResourceAsset[]) => {
    const existingAssetIds = new Set(lessonResources.flatMap((resource) => resource.resourceHubAssetId ? [resource.resourceHubAssetId] : []));
    const importedResources: LessonResource[] = assets
      .filter((asset) => !existingAssetIds.has(asset.id))
      .map((asset) => {
        const content = asset.content || {};
        const allowedResourceTypes: NonNullable<LessonResource["resourceType"]>[] = [
          "note", "reading", "flashcard", "flashcards", "quiz", "audio",
          "data_table", "file", "image", "video", "links",
        ];
        const inferredType: NonNullable<LessonResource["resourceType"]> = asset.mainCategory === "videos"
          ? "video"
          : asset.mainCategory === "audios"
            ? "audio"
            : asset.subCategory === "Flashcards"
              ? "flashcard"
              : asset.mainCategory === "visuals"
                ? "image"
                : asset.mainCategory === "documents" && asset.subCategory === "PDFs"
                  ? "file"
                  : "reading";
        const resourceType = asset.resourceType && allowedResourceTypes.includes(asset.resourceType as NonNullable<LessonResource["resourceType"]>)
          ? asset.resourceType as NonNullable<LessonResource["resourceType"]>
          : inferredType;
        const asString = (value: unknown) => typeof value === "string" ? value : null;
        return {
          id: crypto.randomUUID(),
          title: asset.title,
          url: asset.url,
          type: resourceType === "audio"
            ? "Audio"
            : resourceType === "video"
              ? "Video"
              : resourceType === "image"
                ? "Image"
                : resourceType === "file"
                  ? "PDF"
                  : "Article",
          resourceType,
          description: asset.description,
          body: asString(content.body),
          question: asString(content.question),
          answer: asString(content.answer),
          explanation: asString(content.explanation),
          subtitle: asString(content.subtitle),
          sub_title: asString(content.sub_title),
          example: asString(content.example),
          cards: Array.isArray(content.cards)
            ? content.cards.filter((card): card is { front: string; back: string; id?: string; explanation?: string } => (
                typeof card === "object" && card !== null && "front" in card && "back" in card
                && typeof card.front === "string" && typeof card.back === "string"
              ))
            : null,
          original_filename: asset.originalFilename || null,
          media_type: asset.mediaType || null,
          storage_path: asset.storagePath || null,
          mainCategory: asset.mainCategory,
          subCategory: asset.subCategory,
          cefrLevel: asset.cefrLevel,
          isDownloadable: asset.isDownloadable,
          tags: asset.tags,
          importedFromResourceHub: true,
          resourceHubAssetId: asset.id,
        };
      });
    if (importedResources.length) {
      try {
        await persistLessonResourceList([...lessonResources, ...importedResources]);
        setIsResourceHubImportOpen(false);
      } catch (error) {
        setPublishStatus(`Unable to attach Resource Hub assets: ${error instanceof Error ? error.message : "The request failed."}`);
      }
    } else {
      setIsResourceHubImportOpen(false);
    }
  };

  const handleWorkspaceTabChange = (tab: typeof activeTab) => {
    if (tab === "builder") {
      if (!readEditLessonQuery()) {
        writeEditLessonQuery(null);
        resetBuilderState();
        hasLoadedLesson.current = true;
      }
    } else if (activeTab === "builder") {
      writeEditLessonQuery(null);
      resetBuilderState();
    }
    setActiveTab(tab);
  };

  const createSlug = (title: string) => {
    const normalizedTitle = title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    return normalizedTitle || `lesson-${Date.now()}`;
  };

  const refreshCreatedLessons = async () => {
    const [lessonResult, trackResult] = await Promise.allSettled([getLessons(), getLessonTracks()]);
    if (lessonResult.status === "fulfilled") {
      setCreatedLessons(lessonResult.value);
    } else {
      console.error("Failed to load lessons from PostgreSQL:", lessonResult.reason);
      setPublishStatus("Unable to refresh lessons. Previously loaded lessons remain available.");
    }
    if (trackResult.status === "fulfilled") setLessonTracks(trackResult.value);
    else {
      console.error("Failed to load lesson tracks:", trackResult.reason);
      setTrackError(trackResult.reason instanceof Error ? trackResult.reason.message : "Unable to load lesson tracks.");
    }
  };

  const handleCreateTrack = async () => {
    const name = newTrackName.trim();
    if (!name) return;
    setTrackError(null);
    try {
      const track = await createLessonTrack(name);
      setLessonTracks((current) => [...current, track].sort((a, b) => a.name.localeCompare(b.name)));
      setNewTrackName("");
    } catch (error) {
      setTrackError(error instanceof Error ? error.message : "Unable to create the track.");
    }
  };

  const handleTrackUpdate = async (track: LessonTrack, changes: { name?: string; is_archived?: boolean }) => {
    setTrackError(null);
    try {
      const updatedTrack = await updateLessonTrack(track.id, changes);
      setLessonTracks((current) => current.map((item) => item.id === track.id ? updatedTrack : item));
      setEditingTrack(null);
    } catch (error) {
      setTrackError(error instanceof Error ? error.message : "Unable to update the track.");
    }
  };

  const handleLessonTrackChange = async (lesson: LessonWithVersion, trackId: string) => {
    setTrackError(null);
    try {
      const updatedLesson = await updateLesson(lesson.id, { track_id: trackId || null });
      setCreatedLessons((current) => current.map((item) => item.id === lesson.id ? updatedLesson : item));
    } catch (error) {
      setTrackError(error instanceof Error ? error.message : "Unable to assign the lesson to that track.");
    }
  };

  const handleLessonArchiveChange = async (lesson: LessonWithVersion) => {
    setTrackError(null);
    try {
      const updatedLesson = await updateLesson(lesson.id, { is_archived: !lesson.is_archived });
      setCreatedLessons((current) => current.map((item) => item.id === lesson.id ? updatedLesson : item));
    } catch (error) {
      setTrackError(error instanceof Error ? error.message : "Unable to update the lesson archive state.");
    }
  };

  const getSavedStudentId = (lesson: LessonWithVersion) => {
    const metadata = (lesson.content || {}) as Record<string, any>;
    const nestedMetadata = metadata.metadata && typeof metadata.metadata === "object"
      ? metadata.metadata
      : {};
    const candidates = [
      lesson.student_id,
      lesson.student_token,
      metadata.student_id,
      metadata.studentId,
      metadata.student_token,
      metadata.studentToken,
      nestedMetadata.student_id,
      nestedMetadata.studentId,
      nestedMetadata.student_token,
      nestedMetadata.studentToken,
    ];
    return candidates.find((value): value is string => typeof value === "string" && value.trim().length > 0)?.trim() || null;
  };

  const activateLesson = (lesson: LessonWithVersion) => {
    jsonImportPendingSaveRef.current = false;
    saveRequestId.current += 1;
    if (autoSaveTimer.current !== null) window.clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = null;
    if (savedIndicatorTimer.current !== null) window.clearTimeout(savedIndicatorTimer.current);
    savedIndicatorTimer.current = null;
    pendingAutoSave.current = false;
    saveInFlight.current = false;
    activeLessonIdRef.current = lesson.id;
    lastSavedDraftSignature.current = null;
    cacheSyncedSignatureRef.current = null;
    pendingRecoveryKeyRef.current = null;
    setPendingRecoveryDraft(null);
    setIsDirty(false);
    setSaveIndicator("idle");
    setShowSuccessCheck(false);
    bindLesson(lesson);
    const content = lesson.content || {};
    const lessonSlug = typeof content.slug === "string" ? content.slug : lesson.id;
    const savedStudentId = getSavedStudentId(lesson);
    const savedStudent = savedStudentId
      ? students.find((student) => student.id === savedStudentId || student.token === savedStudentId)
      : undefined;
    hasLoadedLesson.current = false;
    setSelectedStudentId(savedStudent?.id || null);
    setReviewSubmissionId(null);
    setReviewSubmissionLessonId(null);
    setNewLesson((previous) => ({
      ...previous,
      studentId: savedStudentId || previous.studentId,
      title: lesson.title,
      slug: lessonSlug,
      subtitle: typeof content.subtitle === "string" ? content.subtitle : lesson.subtitle || "",
      instructorGuidance: typeof content.instructorGuidance === "string" ? content.instructorGuidance : "",
      moduleNumber: String(content.moduleNumber || lesson.module_number || 1),
      level: normalizeCefrLevel(lesson.grade || content.level || content.cefrLevel),
      tags: normalizeLessonTags(lesson.tags, { ...content, domain: content.domain ?? lesson.subject }),
      customTagsText: normalizeLessonTags(lesson.tags, { ...content, domain: content.domain ?? lesson.subject }).custom.join(", "),
      status: lesson.status === "published" ? "published" : "draft",
    }));
    setWorkstationState((previous) => ({
      ...previous,
      content,
      bannerUrl: typeof content.coverImage === "string" ? content.coverImage : lesson.banner_url || "",
      bannerPosition: normalizeBannerPosition(content.bannerPosition ?? content.banner_position),
      bannerDimness: normalizeBannerDimness(content.bannerDimness ?? content.banner_dimness),
    }));
    setSidebarBlocksByStep(normalizeSidebarBlocksByStep((content as Record<string, any>).sidebarBlocks));
    const rawResources = (content as Record<string, any>).lessonResources;
    setLessonResources(
      Array.isArray(rawResources)
        ? rawResources.filter((r: unknown): r is LessonResource => !!r && typeof (r as LessonResource).id === "string" && typeof (r as LessonResource).url === "string")
        : []
    );
    setDatabaseLessonId(lesson.id);
    setResourceLessonId(lesson.id);
    setResourceFile(null);
    setLessonStatus(lesson.status === "published" ? "published" : "draft");
    hasLoadedLesson.current = true;
  };

  const handleEditLesson = (lesson: LessonWithVersion) => {
    writeEditLessonQuery(lesson.id);
    activateLesson(lesson);
    setActiveTab("builder");
  };

  const loadLessonBuilderJson = (jsonText = lessonJsonInput, validateOnly = false) => {
    setLessonJsonErrors([]);
    setLessonJsonStatus(null);

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch (error) {
      const message = error instanceof Error ? error.message : "The JSON could not be parsed.";
      setLessonJsonErrors([`Invalid JSON: ${message}`]);
      return;
    }

    const errors: string[] = [];
    if (!isRecordValue(parsed)) {
      setLessonJsonErrors(["The JSON must be an object containing lesson details and content."]);
      return;
    }

    const root = parsed;
    const source = isRecordValue(root.lesson) ? root.lesson : root;
    const details = isRecordValue(root.lesson_details)
      ? root.lesson_details
      : isRecordValue(source.lesson_details)
        ? source.lesson_details
        : {};
    const titleCandidate = details.lesson_title ?? source.title ?? source.lesson_title ?? root.title;
    const title = typeof titleCandidate === "string" ? titleCandidate.trim() : "";
    if (!title) errors.push("Enter a lesson title using title or lesson_details.lesson_title.");

    const rawContent = source.content ?? root.content ?? details.content;
    if (!isRecordValue(rawContent)) {
      errors.push("Lesson content is required and must be an object.");
    }

    const stepAliases: Record<string, keyof SidebarBlocksByStep> = {
      warm_up: "warm_up",
      warmup: "warm_up",
      intro: "warm_up",
      introduction: "warm_up",
      stage_1: "warm_up",
      step_0: "warm_up",
      lesson: "lesson",
      core_lesson: "lesson",
      stage_2: "lesson",
      step_1: "lesson",
      listening: "listening",
      stage_3: "listening",
      step_2: "listening",
      reading: "reading",
      stage_4: "reading",
      step_3: "reading",
      writing: "writing",
      stage_5: "writing",
      step_4: "writing",
      speaking: "speaking",
      stage_6: "speaking",
      step_5: "speaking",
    };
    const supportedBlockTypes = new Set([
      "text",
      "audio",
      "video",
      "image",
      "resource",
      "question",
      "quiz",
      "fill-in-the-blanks",
      "writing",
    ]);
    const importedStages: Partial<Record<keyof SidebarBlocksByStep, Record<string, unknown>>> = {};
    let importedBlockCount = 0;
    const contentSource = isRecordValue(rawContent) ? rawContent : {};
    const stageContainers = [contentSource, contentSource.steps, contentSource.stages];

    for (const container of stageContainers) {
      const entries: Array<[string, unknown]> = Array.isArray(container)
        ? container
          .filter(isRecordValue)
          .map((stage, index) => [
            String(stage.id ?? stage.stage_id ?? stage.stageId ?? stage.title ?? stage.step_id ?? stage.stepId ?? index),
            stage,
          ])
        : isRecordValue(container)
          ? Object.entries(container)
          : [];

      for (const [rawStep, rawStage] of entries) {
        const normalizedStep = rawStep.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
        const step = stepAliases[normalizedStep];
        if (!step || importedStages[step]) continue;

        const stage = Array.isArray(rawStage)
          ? { blocks: rawStage }
          : isRecordValue(rawStage)
            ? rawStage
            : null;
        if (!stage) {
          errors.push(`content.${rawStep} must contain a blocks array.`);
          continue;
        }
        const nestedStageContent = isRecordValue(stage.content) ? stage.content : null;
        const blocks = stage.blocks ?? nestedStageContent?.blocks;
        if (!Array.isArray(blocks)) {
          errors.push(`content.${rawStep}.blocks must be an array.`);
          continue;
        }
        blocks.forEach((block, index) => {
          if (!isRecordValue(block) || typeof block.type !== "string" || !supportedBlockTypes.has(block.type)) {
            errors.push(`content.${rawStep}.blocks[${index}] must have a supported content block type.`);
          }
        });
        importedBlockCount += blocks.length;
        const normalizedBlocks = blocks.map((block, blockIndex) => {
          if (!isRecordValue(block) || block.type !== "quiz" || !Array.isArray(block.questions)) return block;
          const blockId = typeof block.id === "string" && block.id.trim() ? block.id : `${step}-block-${blockIndex + 1}`;
          return {
            ...block,
            questions: block.questions.map((question, questionIndex) =>
              normalizeQuizQuestion(question, `${blockId}-q${questionIndex + 1}`) ?? question,
            ),
          };
        });
        importedStages[step] = { ...stage, blocks: normalizedBlocks };
      }
    }

    if (Object.keys(importedStages).length === 0) {
      errors.push("Add at least one lesson stage with a blocks array to content.");
    } else if (importedBlockCount === 0) {
      errors.push("Add at least one content block to a lesson stage.");
    }
    if (errors.length > 0) {
      setLessonJsonErrors(errors);
      return;
    }
    if (validateOnly) {
      setLessonJsonStatus("File validated. Review the JSON, then choose Validate and load JSON.");
      return;
    }

    const content = {
      ...contentSource,
      ...importedStages,
    } as Record<string, unknown>;
    const sidebarCandidate = content.sidebarBlocks
      ?? content.sidebar_blocks
      ?? content.sidebarBlocksByStep
      ?? content.sidebar_blocks_by_step
      ?? root.sidebarBlocks
      ?? root.sidebar_blocks
      ?? root.sidebarBlocksByStep
      ?? root.sidebar_blocks_by_step;
    const nextSidebarBlocks = normalizeSidebarBlocksByStep(sidebarCandidate);
    const nextContent = {
      ...content,
      sidebarBlocks: nextSidebarBlocks,
    } as unknown as StrictStepContent;
    const importedTags = normalizeLessonTags(
      {
        ...(isRecordValue(source.tags) ? source.tags : {}),
        domain: details.domain ?? source.domain ?? (isRecordValue(source.tags) ? source.tags.domain : undefined),
        skill_focus: details.skill_focus ?? source.skill_focus ?? source.skillFocus ?? (isRecordValue(source.tags) ? source.tags.skill_focus : undefined),
        practice_type: details.practice_type ?? source.practice_type ?? source.practiceType ?? (isRecordValue(source.tags) ? source.tags.practice_type : undefined),
        custom: details.custom_tags ?? source.custom_tags ?? (isRecordValue(source.tags) ? source.tags.custom : undefined),
      },
      content,
    );
    const moduleCandidate = details.module_number ?? source.module_number ?? source.moduleNumber ?? content.moduleNumber;
    const moduleNumber = typeof moduleCandidate === "number" && Number.isFinite(moduleCandidate)
      ? String(moduleCandidate)
      : typeof moduleCandidate === "string"
        ? moduleCandidate
        : newLesson.moduleNumber;
    const levelCandidate = details.cefr_level ?? source.level ?? source.cefrLevel ?? content.level;
    const importedStudentReference = details.student_id
      ?? details.studentId
      ?? details.student_token
      ?? details.studentToken
      ?? details.student_email
      ?? source.student_id
      ?? source.studentId
      ?? source.student_token
      ?? source.studentToken
      ?? source.student_email;
    const importedStudent = typeof importedStudentReference === "string"
      ? students.find((student) =>
        student.id === importedStudentReference
        || student.token === importedStudentReference
        || student.email?.trim().toLowerCase() === importedStudentReference.trim().toLowerCase(),
      )
      : undefined;
    const resources = Array.isArray(content.lessonResources)
      ? content.lessonResources.filter((resource): resource is LessonResource =>
        isRecordValue(resource) && typeof resource.id === "string" && typeof resource.url === "string",
      )
      : [];
    const bannerUrl = typeof content.coverImage === "string"
      ? content.coverImage
      : typeof content.bannerUrl === "string"
        ? content.bannerUrl
        : typeof source.banner_url === "string"
          ? source.banner_url
          : "";

    if (autoSaveTimer.current !== null) window.clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = null;
    jsonImportPendingSaveRef.current = true;
    if (importedStudent) setSelectedStudentId(importedStudent.id);
    setNewLesson((previous) => ({
      ...previous,
      ...(importedStudent ? { studentId: importedStudent.id } : {}),
      title,
      slug: typeof content.slug === "string" ? content.slug : typeof source.slug === "string" ? source.slug : previous.slug,
      subtitle: typeof details.subtitle === "string"
        ? details.subtitle
        : typeof source.subtitle === "string"
          ? source.subtitle
          : previous.subtitle,
      instructorGuidance: typeof details.lesson_specific_guidance === "string"
        ? details.lesson_specific_guidance
        : typeof source.instructorGuidance === "string"
          ? source.instructorGuidance
          : previous.instructorGuidance,
      moduleNumber,
      level: normalizeCefrLevel(levelCandidate ?? previous.level),
      tags: importedTags,
      customTagsText: importedTags.custom.join(", "),
      status: lessonStatus,
    }));
    setWorkstationState((previous) => ({
      ...previous,
      content: nextContent,
      bannerUrl,
      bannerPosition: normalizeBannerPosition(content.bannerPosition ?? content.banner_position),
      bannerDimness: normalizeBannerDimness(content.bannerDimness ?? content.banner_dimness),
      customBannerUrl: "",
    }));
    setSidebarBlocksByStep(nextSidebarBlocks);
    setLessonResources(resources);
    setLessonStatus(lessonStatus);
    setPublishStatus(null);
    setValidationErrors({});
    setLessonJsonStatus("JSON validated and loaded. Review the lesson before saving or publishing.");
  };

  const handleLessonJsonFileUpload = async (file: File) => {
    setSelectedLessonJsonFile({ name: file.name, size: file.size });
    setLessonJsonInput("");
    setLessonJsonErrors([]);
    setLessonJsonStatus(null);
    setIsReadingLessonJson(true);
    try {
      const { text, error } = await readBuilderJsonFile(file);
      setLessonJsonInput(text);
      if (error) {
        setLessonJsonErrors([error]);
        return;
      }
      loadLessonBuilderJson(text, true);
    } catch (error) {
      setLessonJsonErrors([error instanceof Error ? error.message : "Unable to read the selected JSON file."]);
    } finally {
      setIsReadingLessonJson(false);
    }
  };

  const buildLessonExportPayload = () => {
    const title = newLesson.title.trim() || "Untitled Lesson";
    const slug = newLesson.slug.trim().toLowerCase() || createSlug(title);
    const moduleNumber = Number(newLesson.moduleNumber) || 1;
    const tags = { ...newLesson.tags, custom: parseCustomLessonTags(newLesson.customTagsText) };
    const content = serializeLessonDefinition({
      ...workstationState.content,
      slug,
      title,
      subtitle: newLesson.subtitle,
      moduleNumber,
      level: normalizeCefrLevel(newLesson.level),
      tags,
      domain: tags.domain,
      skill_focus: tags.skill_focus,
      practice_type: tags.practice_type,
      coverImage: workstationState.bannerUrl,
      bannerUrl: workstationState.bannerUrl,
      bannerPosition: workstationState.bannerPosition,
      bannerDimness: workstationState.bannerDimness,
      sidebarBlocks: sidebarBlocksByStep,
      instructorGuidance: newLesson.instructorGuidance,
      lessonResources,
    });

    return {
      title,
      slug,
      subtitle: newLesson.subtitle,
      instructorGuidance: newLesson.instructorGuidance,
      moduleNumber,
      level: normalizeCefrLevel(newLesson.level),
      tags,
      content,
    };
  };

  const copyLessonJson = async () => {
    try {
      await navigator.clipboard.writeText(formatBuilderJson(buildLessonExportPayload()));
      setLessonJsonCopied(true);
      setLessonExportError(null);
      window.setTimeout(() => setLessonJsonCopied(false), 1800);
    } catch (error) {
      setLessonJsonCopied(false);
      setLessonExportError(error instanceof Error ? error.message : "Unable to copy the lesson JSON.");
    }
  };

  const downloadLessonJson = () => {
    try {
      downloadBuilderJson(newLesson.title, buildLessonExportPayload());
      setLessonExportError(null);
    } catch (error) {
      setLessonExportError(error instanceof Error ? error.message : "Unable to download the lesson JSON.");
    }
  };

  const handleImportRichModuleDraft = async () => {
    setIsImportingRichDraft(true);
    setRichDraftError(null);
    try {
      const draft = getRichModuleDraft();
      const directory = await getStudentDirectory();
      const student = directory.find(
        (entry) => entry.email.trim().toLowerCase() === draft.lesson_details.student_email.trim().toLowerCase(),
      );
      if (!student?.id) {
        throw new Error(`The student ${draft.lesson_details.student_email} was not found in the student directory.`);
      }

      const created = await createLesson(buildRichModuleLessonInput(student.id, student.token, draft));
      try {
        const assigned = await setLessonAssignments(created.id, [student.id]);
        setCreatedLessons((current) => [assigned, ...current.filter((lesson) => lesson.id !== assigned.id)]);
        handleEditLesson(assigned);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown assignment error";
        setRichDraftError(`Draft ${created.id} was created, but assignment failed: ${message}`);
        setCreatedLessons((current) => [created, ...current.filter((lesson) => lesson.id !== created.id)]);
        handleEditLesson(created);
      }
    } catch (error) {
      setRichDraftError(error instanceof Error ? error.message : "Unable to import the rich module draft.");
    } finally {
      setIsImportingRichDraft(false);
    }
  };

  const duplicateLesson = (lesson?: LessonWithVersion) => {
    writeEditLessonQuery(null);
    saveRequestId.current += 1;
    if (autoSaveTimer.current !== null) window.clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = null;
    if (savedIndicatorTimer.current !== null) window.clearTimeout(savedIndicatorTimer.current);
    savedIndicatorTimer.current = null;
    pendingAutoSave.current = false;
    saveInFlight.current = false;
    activeLessonIdRef.current = null;
    lastSavedDraftSignature.current = null;
    setIsDirty(false);
    setSaveIndicator("idle");
    setShowSuccessCheck(false);
    resetStore();
    const sourceContent = (lesson?.content || workstationState.content) as Record<string, any>;
    const sourceTitle = lesson?.title || newLesson.title || "Untitled Lesson";
    const sourceSlug = typeof sourceContent.slug === "string" ? sourceContent.slug : createSlug(sourceTitle);
    const copySlug = `${sourceSlug.replace(/-copy(?:-\d+)?$/, "")}-copy-${Date.now()}`;
    let copyContent: Record<string, any> = {
      ...sourceContent,
      slug: copySlug,
      title: `${sourceTitle} Copy`,
      student_id: undefined,
      student_token: undefined,
      status: "draft",
    };
    const nextSidebar = cloneSidebarBlocksByStep(normalizeSidebarBlocksByStep((sourceContent as Record<string, any>).sidebarBlocks));
    // Deep-copy sidebar blocks so mutating the duplicated draft cannot alias the source lesson.
    const nextResources: LessonResource[] = Array.isArray(sourceContent.lessonResources)
      ? (sourceContent.lessonResources as LessonResource[]).map((r) => ({ ...r }))
      : [];
    copyContent = { ...copyContent, sidebarBlocks: nextSidebar, lessonResources: nextResources };
    hasLoadedLesson.current = false;
    setDatabaseLessonId(null);
    setResourceLessonId(null);
    setResourceFile(null);
    setSelectedStudentId(null);
    setReviewSubmissionId(null);
    setReviewSubmissionLessonId(null);
    setNewLesson((previous) => ({
      ...previous,
      studentId: "",
      title: `${sourceTitle} Copy`,
      slug: copySlug,
      subtitle: typeof copyContent.subtitle === "string" ? copyContent.subtitle : "",
      moduleNumber: String(copyContent.moduleNumber || 1),
      level: normalizeCefrLevel(lesson?.grade || copyContent.level || copyContent.cefrLevel),
      tags: normalizeLessonTags(lesson?.tags, copyContent),
      customTagsText: normalizeLessonTags(lesson?.tags, copyContent).custom.join(", "),
      status: "draft",
    }));
    setWorkstationState((previous) => ({
      ...previous,
      content: copyContent,
      bannerUrl: typeof copyContent.coverImage === "string" ? copyContent.coverImage : previous.bannerUrl,
    }));
    setSidebarBlocksByStep(nextSidebar);
    setLessonResources(nextResources);
    setLessonStatus("draft");
    hasLoadedLesson.current = true;
    setSaveIndicator("idle");
    setPublishStatus("Copy ready. Save this draft now, then assign it to students when you are ready.");
    setActiveTab("builder");
  };

  const handleDeleteLesson = async () => {
    if (!lessonPendingDelete || isDeletingLesson) return;
    const lesson = lessonPendingDelete;
    setIsDeletingLesson(true);
    setCreatedLessons((current) => current.filter((item) => item.id !== lesson.id));
    if (databaseLessonId === lesson.id) {
      setDatabaseLessonId(null);
      setSaveIndicator("idle");
    }
    try {
      await deleteLesson(lesson.id);
      setLessonPendingDelete(null);
      window.dispatchEvent(new Event("fluentia:lesson-updated"));
      setPublishStatus(`Lesson '${lesson.title}' deleted.`);
    } catch (error) {
      const details = error && typeof error === "object" ? error as { code?: string; message?: string; details?: string; hint?: string; status?: number } : undefined;
      console.error("Lesson deletion failed:", {
        code: details?.code,
        message: error instanceof Error ? error.message : details?.message || String(error),
        details: details?.details,
        hint: details?.hint,
        status: details?.status,
      });
      setCreatedLessons((current) => current.some((item) => item.id === lesson.id) ? current : [lesson, ...current]);
      const failureMessage = error instanceof Error ? error.message : details?.message || "Unknown deletion error";
      const isPermissionFailure = details?.code === "42501" || /permission|row-level security|rls/i.test(`${failureMessage} ${details?.details || ""}`);
      const isConstraintFailure = details?.code === "23503" || /foreign key|constraint|referenced/i.test(`${failureMessage} ${details?.details || ""}`);
      setPublishStatus(
        isPermissionFailure
          ? "Lesson deletion blocked by PostgreSQL access rules. Check instructor access."
          : isConstraintFailure
            ? "Lesson deletion blocked by related records. Remove the related records or check cascade rules."
            : `Lesson deletion failed: ${failureMessage}`,
      );
    } finally {
      setIsDeletingLesson(false);
    }
  };

  const isAssignedToAllStudents = (lesson: LessonWithVersion) => {
    const metadata = (lesson.content || {}) as Record<string, any>;
    return metadata.assignedAllStudents === true
      || metadata.assigned_all_students === true
      || metadata.assignmentMode === "all";
  };

  const hasDisplayableStudentName = (student: StudentUser) =>
    Boolean(student.name.trim()) && !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(student.name.trim());

  const getAssignedStudentRecords = (lesson: LessonWithVersion) => {
    if (isAssignedToAllStudents(lesson)) return [];
    const metadata = (lesson.content || {}) as Record<string, any>;
    const assignedStudents = lesson.assigned_student_ids?.length
      ? lesson.assigned_student_ids
      : metadata.assignedStudents || metadata.assigned_students;
    if (Array.isArray(assignedStudents) && assignedStudents.length > 0) {
      const resolvedStudents = assignedStudents.map((assignedStudent: unknown) => {
        const identifier = typeof assignedStudent === "string"
          ? assignedStudent
          : typeof assignedStudent === "object" && assignedStudent !== null
            ? String((assignedStudent as Record<string, unknown>).id || (assignedStudent as Record<string, unknown>).token || (assignedStudent as Record<string, unknown>).name || "")
            : "";
        return students.find((student) =>
          student.id === identifier
          || student.token === identifier
          || student.name.trim().toLowerCase() === identifier.trim().toLowerCase(),
        ) || null;
      }).filter((student): student is StudentUser => Boolean(student));
      return resolvedStudents.filter((student, index, all) =>
        hasDisplayableStudentName(student) && all.findIndex((candidate) => candidate.id === student.id) === index,
      );
    }

    const assignedStudentId = getSavedStudentId(lesson);
    const assignedStudent = students.find((student) =>
      student.id === assignedStudentId || student.token === assignedStudentId,
    );
    return assignedStudent && hasDisplayableStudentName(assignedStudent) ? [assignedStudent] : [];
  };

  const getAssignedStudentNames = (lesson: LessonWithVersion) => {
    if (isAssignedToAllStudents(lesson)) return ["All Students"];
    return getAssignedStudentRecords(lesson).map((student) => student.name);
  };

  const renderAssignedStudents = (lesson: LessonWithVersion) => {
    const names = getAssignedStudentNames(lesson);
    if (names.length === 0) return <span className="text-stone-500">Not assigned</span>;
    const label = names[0] === "All Students"
      ? names[0]
      : names.length > 1
        ? `${names[0]} +${names.length - 1} more`
        : names[0];
    return <span className="group relative inline-flex min-w-0 flex-1">
      <span className="min-w-0 truncate rounded-md border border-border bg-background px-2 py-1 text-[11px] text-stone-300">{label}</span>
      {(names.length > 1 || names[0] === "All Students") && <span role="tooltip" className="pointer-events-none invisible absolute left-0 top-full z-20 mt-2 w-56 rounded-md border border-border bg-surface p-2 text-[11px] leading-relaxed text-stone-300 opacity-0 shadow-xl transition group-hover:visible group-hover:opacity-100">{names[0] === "All Students" ? "Available to every student" : names.join(", ")}</span>}
    </span>;
  };

  const refreshLessonListAfterAssignment = async (updatedLesson: LessonWithVersion) => {
    setCreatedLessons((current) => current.map((item) => item.id === updatedLesson.id ? updatedLesson : item));
    await refreshCreatedLessons();
    window.dispatchEvent(new Event("fluentia:lesson-updated"));
  };

  const logAssignmentError = (context: string, error: unknown) => {
    const backendError = error && typeof error === "object" ? error as { code?: string; message?: string; details?: string; hint?: string; status?: number } : undefined;
    const message = error instanceof Error
      ? error.message
      : backendError?.message
        || (typeof error === "string" ? error : "Unknown assignment error");
    console.error(context, {
      code: backendError?.code,
      message,
      details: backendError?.details,
      hint: backendError?.hint,
      status: backendError?.status,
    });
  };

  const openSubmissionForReview = async (submissionId: string) => {
    const normalizedSubmissionId = submissionId.trim();
    if (!normalizedSubmissionId) {
      setPendingSubmissionError("Select a valid submission to review.");
      return;
    }
    const requestId = ++submissionOpenRequestRef.current;
    setOpeningSubmissionId(normalizedSubmissionId);
    setPendingSubmissionError(null);
    try {
      const loadedSubmission = await getSubmissionById(normalizedSubmissionId, undefined, undefined, true);
      if (!loadedSubmission) throw new Error("The selected submission could not be found.");
      if (requestId !== submissionOpenRequestRef.current) return;
      const lesson = await getLessonBaseById(loadedSubmission.lesson_id);
      if (!lesson) throw new Error("The lesson for this submission could not be found.");
      if (requestId !== submissionOpenRequestRef.current) return;

      const student = students.find((candidate) =>
        candidate.id === loadedSubmission.student_id || candidate.token === loadedSubmission.student_id,
      );
      if (!student) throw new Error("The student for this submission could not be found.");
      const currentSubmissionMeta = submittedAssignments.find((item) => item.id === loadedSubmission.id);

      const answers = normalizeSubmissionAnswers(
        loadedSubmission.answers,
        `hydrated instructor review submission ${loadedSubmission.id}`,
      );
      const hydratedSubmission: PendingReviewSubmission = {
        id: loadedSubmission.id,
        lessonId: loadedSubmission.lesson_id,
        studentId: loadedSubmission.student_id,
        submittedAt: loadedSubmission.submitted_at,
        status: loadedSubmission.status,
        evaluationStatus: currentSubmissionMeta?.evaluationStatus || "pending",
        evaluationScore: currentSubmissionMeta?.evaluationScore ?? null,
        evaluationArchivedAt: currentSubmissionMeta?.evaluationArchivedAt ?? null,
        submission: {
          status: (loadedSubmission.status === "completed"
            ? "pending_evaluation"
            : loadedSubmission.status) as StudentSubmission["status"],
          allowResubmission: loadedSubmission.allow_resubmission === true,
          listeningAnswers: answers.listeningAnswers || {},
          readingAnswers: answers.readingAnswers || {},
          writingText: answers.writingText || "",
          writing_responses: answers.writing_responses || {},
          speakingAudioUrl: answers.speakingAudioUrl,
          student_transcript: answers.student_transcript,
          studentTranscript: answers.studentTranscript,
          transcription: answers.transcription,
          transcript: answers.transcript,
          audioTranscripts: answers.audioTranscripts || {},
          studentTranscripts: answers.studentTranscripts || {},
          transcripts: answers.transcripts || {},
          blockResponses: answers.blockResponses || {},
          quizSelections: answers.quizSelections || {},
          audioUploads: answers.audioUploads || {},
          submittedAt: loadedSubmission.submitted_at || undefined,
        },
      };

      setCreatedLessons((current) => current.some((item) => item.id === lesson.id)
        ? current.map((item) => item.id === lesson.id ? lesson : item)
        : [...current, lesson]);
      activateLesson(lesson);
      setSelectedStudentId(student.id);
      setReviewSubmissionId(hydratedSubmission.id);
      setReviewSubmissionLessonId(hydratedSubmission.lessonId);
      setReviewHydrationKey(requestId);
      setNewLesson((previous) => ({ ...previous, studentId: student.id }));
      setSubmittedAssignments((current) => current.map((item) =>
        item.id === hydratedSubmission.id ? hydratedSubmission : item,
      ));
      setPendingSubmissions((current) => current.map((item) =>
        item.id === hydratedSubmission.id ? hydratedSubmission : item,
      ));
      setCanonicalSubmissionAnswers(loadedSubmission.rawAnswers === undefined
        ? null
        : { submissionId: hydratedSubmission.id, answers: loadedSubmission.rawAnswers });
      setWorkstationState((previous) => ({
        ...previous,
        submission: hydratedSubmission.submission,
        studentProfile: student.profile,
        evaluation: reviewSubmissionIdRef.current === hydratedSubmission.id
          ? previous.evaluation
          : {
            scores: { task: 4, coherence: 4, lexical: 3, grammar: 4 },
            comments: "",
            criterionFeedback: {},
            published: hydratedSubmission.evaluationStatus === "published",
            evaluationStatus: hydratedSubmission.evaluationStatus,
            archivedAt: hydratedSubmission.evaluationArchivedAt || null,
          },
      }));
      setIsPendingSubmissionsExpanded(false);
      setEvaluationSubTab("lessons");
      setActiveTab("evaluation");
    } catch (error) {
      if (requestId !== submissionOpenRequestRef.current) return;
      console.error("Failed to hydrate the selected submission for Evaluation Studio:", error);
      setPendingSubmissionError(error instanceof Error
        ? error.message
        : "Unable to open the selected submission.");
    } finally {
      if (requestId === submissionOpenRequestRef.current) setOpeningSubmissionId(null);
    }
  };

  const updateLessonEvaluationArchiveStatus = async (
    submission: PendingReviewSubmission,
    status: "published" | "archived",
  ) => {
    if (status === "archived") {
      const studentName = students.find((student) => student.id === submission.studentId || student.token === submission.studentId)?.name || "this student";
      const lessonTitle = createdLessons.find((lesson) => lesson.id === submission.lessonId)?.title || "this assignment";
      if (!window.confirm(`Archive the published evaluation for ${studentName} · ${lessonTitle}? The record and feedback will be retained.`)) return;
    }

    setPendingSubmissionError(null);
    try {
      const result = await setInstructorEvaluationStatus(submission.id, status);
      const nextStatus = result.status === "archived" ? "archived" : "published";
      setSubmittedAssignments((current) => current.map((item) => item.lessonId === submission.lessonId && item.studentId === submission.studentId
          ? { ...item, evaluationStatus: nextStatus, evaluationScore: result.score, evaluationArchivedAt: result.archived_at || null }
        : item));
      setWorkstationState((current) => reviewSubmissionIdRef.current === submission.id
        ? {
          ...current,
          evaluation: {
            ...current.evaluation,
            evaluationStatus: nextStatus,
            published: nextStatus === "published",
            archivedAt: result.archived_at || null,
            archivedBy: result.archived_by || null,
          },
        }
        : current);
      setPendingSubmissions((current) => current.filter((item) => (
        item.lessonId !== submission.lessonId || item.studentId !== submission.studentId
      )));
      setEvaluationArchiveEntries((current) => current.map((entry) => (
        entry.assignment_type === "lesson"
          && entry.assignment_id === submission.lessonId
          && entry.student_id === submission.studentId
          ? { ...entry, status: nextStatus, archived_at: nextStatus === "archived" ? new Date().toISOString() : null }
          : entry
      )));
    } catch (error) {
      setPendingSubmissionError(error instanceof Error ? error.message : "Unable to update the evaluation archive status.");
    }
  };

  const openEvaluationArchiveEntry = (entry: EvaluationArchiveEntry) => {
    if (entry.assignment_type === "lesson") {
      setEvaluationStatusFilter(entry.status);
      void openSubmissionForReview(entry.submission_id);
      return;
    }
    setRequestedTestAttemptId(entry.submission_id);
    setRequestedTestAttemptStatus(entry.status);
    setEvaluationSubTab("tests");
    setActiveTab("evaluation");
  };

  const clearEvaluationSelection = () => {
    submissionOpenRequestRef.current += 1;
    setOpeningSubmissionId(null);
    setSelectedStudentId(null);
    setReviewSubmissionId(null);
    setReviewSubmissionLessonId(null);
    setDatabaseLessonId(null);
    setCanonicalSubmissionAnswers(null);
    setNewLesson((previous) => ({ ...previous, studentId: "" }));
    setWorkstationState((previous) => ({
      ...previous,
      submission: undefined,
      evaluation: { scores: { task: 4, coherence: 4, lexical: 3, grammar: 4 }, comments: "", criterionFeedback: {}, published: false },
    }));
    setIsPendingSubmissionsExpanded(true);
  };

  const openAssignmentResourceDialog = (lesson: LessonWithVersion, studentIds: string[], assignAll = false) => {
    const validStudentIds = [...new Set(studentIds.filter((studentId) => students.some((student) => student.id === studentId)))];
    if (validStudentIds.length === 0) {
      setPublishStatus("Select at least one valid student before assigning.");
      return;
    }
    setAssignmentResourceError(null);
    setAssignmentResourceRequest({ lesson, studentIds: validStudentIds, assignAll });
  };

  const getAssignedStudentIds = (lesson: LessonWithVersion) => {
    return getAssignedStudentRecords(lesson).map((student) => student.id);
  };

  const handleAssignmentToggle = async (lesson: LessonWithVersion, studentId: string) => {
    const currentIds = getAssignedStudentIds(lesson);
    if (!currentIds.includes(studentId)) {
      openAssignmentResourceDialog(lesson, [studentId]);
      return;
    }
    const nextIds = currentIds.includes(studentId)
      ? currentIds.filter((id) => id !== studentId)
      : [...currentIds, studentId];
    try {
      await refreshLessonListAfterAssignment(await setLessonAssignments(lesson.id, nextIds, undefined, []));
      await clearStudentLessonResources(lesson.id, [studentId]);
      setPublishStatus(nextIds.length ? "Lesson assignments updated." : "Lesson unassigned.");
    } catch (error) {
      logAssignmentError("Lesson assignments update failed:", error);
      setPublishStatus("Lesson assignments update failed. Check the assignment details and try again.");
    }
  };

  const saveAssignmentWithResources = async (
    resourceOptions: LessonAssignmentResourceOptions,
    customResources: LessonAssignmentCustomResourceDraft[],
  ) => {
    if (!assignmentResourceRequest) return;
    setIsSavingAssignmentResources(true);
    setAssignmentResourceError(null);
    const uploadedAssets: string[] = [];
    let resourceRowsWriteStarted = false;
    try {
      const customResourcesByStudentId: NonNullable<LessonAssignmentResourceOptions["customResourcesByStudentId"]> = {};
      for (const studentId of assignmentResourceRequest.studentIds) {
        const student = students.find((candidate) => candidate.id === studentId);
        if (!student) throw new Error("A selected student is no longer available.");
        const studentResources = [];
        for (const customResource of customResources) {
          let linkUrl: string | null = null;
          let resourceUrl: string | null = null;
          let resourceType: "links" | "note" | "file";
          if (customResource.kind === "file") {
            const file = customResource.file;
            if (!file) throw new Error(`Choose a file for ${customResource.title}.`);
            const safeFilename = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
            resourceUrl = await uploadAsset(file, safeFilename, "resource-hub");
            uploadedAssets.push(resourceUrl);
            linkUrl = resourceUrl;
            resourceType = "file";
          } else if (customResource.kind === "note") {
            resourceType = "note";
          } else {
            resourceType = "links";
            linkUrl = customResource.url.trim();
          }
          studentResources.push({
            id: customResource.id,
            resource: {
              id: customResource.id,
              resource_type: resourceType,
              title: customResource.title,
              body: customResource.kind === "note" ? customResource.note.trim() : null,
              link_url: linkUrl,
              original_filename: customResource.file?.name || null,
              media_type: customResource.file?.type || null,
              storage_path: null,
              is_external_url: customResource.kind === "url",
            },
          });
        }
        customResourcesByStudentId[student.id] = studentResources;
      }

      const options = { ...resourceOptions, customResourcesByStudentId };
      let updatedLesson: LessonWithVersion;
      resourceRowsWriteStarted = true;
      if (assignmentResourceRequest.assignAll) {
        updatedLesson = await assignLessonToAllActiveStudents(
          assignmentResourceRequest.lesson.id,
          assignmentResourceRequest.studentIds,
          options,
        );
      } else {
        updatedLesson = await setLessonAssignments(
          assignmentResourceRequest.lesson.id,
          [...new Set([...getAssignedStudentIds(assignmentResourceRequest.lesson), ...assignmentResourceRequest.studentIds])],
          options,
          assignmentResourceRequest.studentIds,
        );
      }
      await refreshLessonListAfterAssignment(updatedLesson);
      setPublishStatus(assignmentResourceRequest.assignAll
        ? "Lesson and resources assigned to all active students."
        : "Lesson and resources assigned to the selected student.");
      setAssignmentResourceRequest(null);
    } catch (error) {
      if (!resourceRowsWriteStarted && uploadedAssets.length > 0) {
        await Promise.all(uploadedAssets.map(async (url) => {
          try {
            await deleteAsset(url);
          } catch (cleanupError) {
            console.error("Failed to clean up unassigned lesson resource upload:", cleanupError);
          }
        }));
      }
      logAssignmentError("Lesson resource assignment failed:", error);
      setAssignmentResourceError(error instanceof Error ? error.message : "Lesson resources could not be assigned.");
    } finally {
      setIsSavingAssignmentResources(false);
    }
  };

  const localStudentResourcesKey = (studentToken: string) => `fluentia:student-resources:${studentToken}`;

  const readStudentResourcesLocally = (studentToken: string): StudentResourceEntry[] => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(localStudentResourcesKey(studentToken));
      return raw ? (JSON.parse(raw) as StudentResourceEntry[]) : [];
    } catch {
      return [];
    }
  };

  const writeStudentResourcesLocally = (studentToken: string, resources: StudentResourceEntry[]) => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(localStudentResourcesKey(studentToken), JSON.stringify(resources));
    } catch {
      // Ignore local storage quota issues.
    }
  };

  const loadStudentResources = async (student: StudentUser | null, lessonId: string | null) => {
    if (!student || !lessonId) {
      setStudentResources([]);
      return;
    }
    const studentToken = student.token || student.id;
    const localFallback = () => {
      const localResources = readStudentResourcesLocally(studentToken).filter((item) => item.lesson_id === lessonId);
      setStudentResources(localResources);
    };

    try {
      const params = new URLSearchParams({ studentId: student.id, lessonId });
      const response = await fetch(`/api/student-resources?${params}`, { cache: "no-store" });
      const result = await response.json() as { resources?: StudentResourceEntry[]; error?: string };
      if (!response.ok) throw new Error(result.error || "Unable to load student resources.");

      const nextResources = (Array.isArray(result.resources) ? result.resources : []).sort((left, right) => {
        const leftTime = left.created_at ? new Date(left.created_at).getTime() : 0;
        const rightTime = right.created_at ? new Date(right.created_at).getTime() : 0;
        return rightTime - leftTime;
      });
      setStudentResources(nextResources);
      writeStudentResourcesLocally(studentToken, nextResources);
    } catch (error) {
      console.warn("Student resources unavailable; using local fallback:", error);
      localFallback();
    }
  };

  const handleResourceFileSelection = (file: File | undefined) => {
    if (!file) return;
    if (!getSupportedResourceMediaType(file)) {
      setResourceFile(null);
      setResourceStatus("Choose an image, text document, PDF, audio, or video file.");
      return;
    }
    setResourceFile(file);
    setResourceStatus(null);
    setResourceDraft((previous) => ({
      ...previous,
      title: previous.title.trim() ? previous.title : file.name.replace(/\.[^.]+$/, ""),
    }));
  };

  const addFlashcardToDeck = () => {
    if (!resourceDraft.question.trim() || !resourceDraft.answer.trim()) {
      setResourceStatus("Add both a front and a back before adding this card to the deck.");
      return;
    }
    const previousCard = editingFlashcardIndex === null ? undefined : resourceDraft.cards[editingFlashcardIndex];
    const card: FlashcardItem = {
      id: previousCard?.id || crypto.randomUUID(),
      front: resourceDraft.question.trim(),
      back: resourceDraft.answer.trim(),
      ...(resourceDraft.explanation.trim() ? { explanation: resourceDraft.explanation.trim() } : {}),
    };
    setResourceDraft((previous) => ({
      ...previous,
      cards: editingFlashcardIndex === null
        ? [...previous.cards, card]
        : previous.cards.map((existing, index) => index === editingFlashcardIndex ? card : existing),
      question: "",
      answer: "",
      explanation: "",
    }));
    setResourceQuestionHtml("");
    setResourceAnswerHtml("");
    setResourceExplanationHtml("");
    setDraftFlashcardFlipped(false);
    setEditingFlashcardIndex(null);
    setResourceStatus(editingFlashcardIndex === null
      ? `Card added to this deck (${resourceDraft.cards.length + 1} total).`
      : "Flashcard updated.");
  };

  const editStudentResource = (resource: StudentResourceEntry) => {
    const type: ResourceEditorType = resource.resource_type === "flashcards" ? "flashcard" : resource.resource_type;
    setEditingStudentResourceId(resource.id);
    setEditingLessonResourceId(null);
    setIsManualLessonResourceOpen(false);
    setEditingFlashcardIndex(null);
    setResourceDraft({
      ...EMPTY_RESOURCE_DRAFT,
      type,
      title: resource.title,
      body: resource.body || "",
      linkUrl: resource.link_url || "",
      cards: getResourceFlashcards(resource).map((card) => ({ ...card })),
    });
    setResourceBodyHtml(resource.body || "");
    setResourceQuestionHtml("");
    setResourceAnswerHtml("");
    setResourceExplanationHtml("");
    setResourceInputMode(resource.link_url ? "url" : "upload");
    setAudioFile(null);
    setResourceFile(null);
    setResourceStatus(null);
    setActiveTab("builder");
    window.setTimeout(() => document.getElementById("student-resource-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  };

  const editLessonResource = (resource: LessonResource) => {
    const resourceType: ResourceEditorType = resource.resourceType && resource.resourceType !== "flashcards"
      ? resource.resourceType
      : resource.resourceType === "flashcards"
        ? "flashcard"
        : resource.cards?.length || (resource.question && resource.answer)
          ? "flashcard"
        : resource.type === "Audio"
          ? "audio"
          : resource.type === "Video"
            ? "video"
            : resource.type === "Image"
              ? "image"
              : resource.type === "PDF"
                ? "file"
                : "reading";
    setEditingLessonResourceId(resource.id);
    setEditingStudentResourceId(null);
    setIsManualLessonResourceOpen(false);
    setEditingFlashcardIndex(null);
    setResourceDraft({
      ...EMPTY_RESOURCE_DRAFT,
      type: resourceType,
      title: resource.title,
      body: resource.body ?? resource.description ?? "",
      linkUrl: resource.url || "",
      question: resource.question || "",
      answer: resource.answer || "",
      explanation: resource.explanation || "",
      cards: (resource.cards || []).map((card) => ({
        id: card.id || crypto.randomUUID(),
        front: card.front,
        back: card.back,
        ...(card.explanation ? { explanation: card.explanation } : {}),
      })),
    });
    setResourceBodyHtml(resource.body ?? resource.description ?? "");
    setResourceQuestionHtml(resource.question || "");
    setResourceAnswerHtml(resource.answer || "");
    setResourceExplanationHtml(resource.explanation || "");
    setResourceInputMode(resource.url ? "url" : "upload");
    setAudioFile(null);
    setAudioFilePreviewUrl(null);
    setResourceFile(null);
    setResourceFilePreviewUrl(null);
    setResourceStatus(null);
    setActiveTab("builder");
    window.setTimeout(() => document.getElementById("student-resource-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  };

  const startNewLessonResource = () => {
    setBuilderResourcesExpanded(true);
    setIsManualLessonResourceOpen(true);
    setEditingLessonResourceId(null);
    setEditingStudentResourceId(null);
    setEditingFlashcardIndex(null);
    setResourceDraft(EMPTY_RESOURCE_DRAFT);
    setResourceBodyHtml("");
    setResourceQuestionHtml("");
    setResourceAnswerHtml("");
    setResourceExplanationHtml("");
    setResourceInputMode("upload");
    setAudioFile(null);
    setAudioFilePreviewUrl(null);
    setResourceFile(null);
    setResourceFilePreviewUrl(null);
    setResourceStatus(null);
    window.setTimeout(() => document.getElementById("student-resource-editor")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  };

  const cancelStudentResourceEdit = () => {
    setEditingStudentResourceId(null);
    setEditingLessonResourceId(null);
    setIsManualLessonResourceOpen(false);
    setEditingFlashcardIndex(null);
    setResourceDraft(EMPTY_RESOURCE_DRAFT);
    setResourceBodyHtml("");
    setResourceQuestionHtml("");
    setResourceAnswerHtml("");
    setResourceExplanationHtml("");
    setAudioFile(null);
    setAudioFilePreviewUrl(null);
    setResourceFile(null);
    setResourceFilePreviewUrl(null);
    setResourceStatus(null);
  };

  const saveStudentResource = async () => {
    const resolvedStudent = selectedStudent ?? (selectedStudentId ? students.find((student) => student.id === selectedStudentId) ?? null : null);
    const resolvedLessonId = resourceLessonId || databaseLessonId || null;

    const resourceType = resourceDraft.type;
    const trimmedTitle = resourceDraft.title.trim();
    if (!trimmedTitle && resourceType !== "data_table") {
      setResourceStatus("Add a title before saving this resource.");
      return;
    }
    const resourceBeingEdited = editingStudentResourceId
      ? studentResources.find((resource) => resource.id === editingStudentResourceId) || null
      : null;
    const lessonResourceBeingEdited = editingLessonResourceId
      ? lessonResources.find((resource) => resource.id === editingLessonResourceId) || null
      : null;
    if (editingStudentResourceId && !resourceBeingEdited) {
      setResourceStatus("This resource is no longer available. Refresh the list and try again.");
      return;
    }
    if (editingLessonResourceId && !lessonResourceBeingEdited) {
      setResourceStatus("This lesson resource is no longer available. Refresh the list and try again.");
      return;
    }
    const resetDraftAfterSave = () => {
      setResourceDraft({ ...EMPTY_RESOURCE_DRAFT, type: resourceType });
      setResourceBodyHtml("");
      setResourceQuestionHtml("");
      setResourceAnswerHtml("");
      setResourceExplanationHtml("");
      setDraftFlashcardFlipped(false);
      setEditingStudentResourceId(null);
      setEditingLessonResourceId(null);
      setIsManualLessonResourceOpen(false);
      setEditingFlashcardIndex(null);
    };

    if (resourceType === "flashcard" && resourceDraft.cards.length === 0) {
      setResourceStatus("Add at least one card to the deck before saving it.");
      return;
    }
    if (resourceType === "flashcard" && (resourceDraft.question.trim() || resourceDraft.answer.trim() || resourceDraft.explanation.trim())) {
      setResourceStatus("Add the current front and back to the deck before saving the resource.");
      return;
    }

    const mediaUploadFile = resourceType === "audio" ? audioFile : resourceFile;
    const usesMediaUrl = ["reading", "audio", "file", "image", "video", "data_table"].includes(resourceType)
      && Boolean(resourceDraft.linkUrl.trim())
      && !(resourceInputMode === "upload" && mediaUploadFile);
    const usesMediaUpload = (["reading", "audio", "file", "image", "video"].includes(resourceType)
      && resourceInputMode === "upload"
      || resourceType === "data_table")
      && Boolean(mediaUploadFile);

    if (resourceType === "reading" && !resourceDraft.linkUrl.trim() && !resourceDraft.body.trim() && !resourceFile) {
      setResourceStatus("Add a link or reading notes for this resource.");
      return;
    }

    if (resourceType === "data_table"
      && !trimmedTitle
      && !resourceDraft.linkUrl.trim()
      && !resourceFile
      && !resourceDraft.body.trim()) {
      setResourceStatus("Add a title, data source URL, file, or table content before saving this Data Table.");
      return;
    }

    if (resourceType === "links" && !resourceDraft.linkUrl.trim()) {
      setResourceStatus("Add a URL for this link.");
      return;
    }

    if ((resourceType === "links" || (resourceType === "data_table" && resourceDraft.linkUrl.trim() && !usesMediaUpload))
      && !getResourcePreviewHref(resourceDraft.linkUrl)) {
      setResourceStatus("Enter a valid URL starting with http:// or https://.");
      return;
    }

    if (["audio", "file", "image", "video"].includes(resourceType) && !usesMediaUrl && !usesMediaUpload) {
      setResourceStatus(`Add a ${resourceType} URL or choose a file to upload.`);
      return;
    }

    if (usesMediaUrl && !getResourcePreviewHref(resourceDraft.linkUrl)) {
      setResourceStatus("Enter a valid external URL starting with http:// or https://.");
      return;
    }

    const resourceFileMediaType = usesMediaUpload && mediaUploadFile ? getSupportedResourceMediaType(mediaUploadFile) : null;
    if (usesMediaUpload && mediaUploadFile && !resourceFileMediaType) {
      setResourceStatus("Choose a supported image, document, audio, or video file.");
      return;
    }

    if (resourceType === "audio" && usesMediaUpload && !resourceFileMediaType?.startsWith("audio/")) {
      setResourceStatus("Choose a valid audio file.");
      return;
    }
    if (resourceType === "image" && usesMediaUpload && !resourceFileMediaType?.startsWith("image/")) {
      setResourceStatus("Choose a valid image file.");
      return;
    }
    if (resourceType === "video" && usesMediaUpload && !resourceFileMediaType?.startsWith("video/")) {
      setResourceStatus("Choose a valid video file.");
      return;
    }

    const storedResourceType: StudentResourceType = resourceType === "flashcard" ? "flashcards" : resourceType;
    let resourceFileStoragePath: string | null = null;
    let oldFileCleanupFailed = false;
    const preserveExistingAttachment = Boolean(
      resourceBeingEdited?.link_url
      && resourceBeingEdited.link_url === resourceDraft.linkUrl.trim()
      && (resourceBeingEdited.storage_path || resourceBeingEdited.original_filename || resourceBeingEdited.media_type),
    );
    const preserveExistingLessonAttachment = Boolean(
      lessonResourceBeingEdited?.url
      && lessonResourceBeingEdited.url === resourceDraft.linkUrl.trim()
      && !usesMediaUpload,
    );
    setIsSavingResourceDraft(true);
    try {
      let resourceUrl = resourceDraft.linkUrl.trim();
      if (usesMediaUpload && mediaUploadFile && resourceFileMediaType) {
        const safeFileName = mediaUploadFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        resourceFileStoragePath = await uploadAsset(mediaUploadFile, safeFileName, "resource-hub");
        resourceUrl = resourceFileStoragePath;
      }
      if (lessonResourceBeingEdited || isManualLessonResourceOpen || !resolvedLessonId || !resolvedStudent || lessonStatus === "draft") {
        const lessonResourceType: LessonResource["type"] = resourceType === "audio"
          ? "Audio"
          : resourceType === "video"
            ? "Video"
            : resourceType === "image"
              ? "Image"
              : resourceType === "file"
                ? "PDF"
                : "Article";
        const draftResource: LessonResource = {
          ...(lessonResourceBeingEdited || {}),
          id: lessonResourceBeingEdited?.id || crypto.randomUUID(),
          title: trimmedTitle || (resourceType === "data_table" ? "Data Table" : "Untitled resource"),
          url: resourceUrl || "",
          type: lessonResourceType,
          resourceType: storedResourceType,
          description: resourceDraft.body.trim() || undefined,
          body: resourceDraft.body.trim() || null,
          question: resourceType === "flashcard" ? null : resourceDraft.question.trim() || null,
          answer: resourceType === "flashcard" ? null : resourceDraft.answer.trim() || null,
          explanation: resourceType === "flashcard" ? null : resourceDraft.explanation.trim() || null,
          cards: resourceType === "flashcard" ? resourceDraft.cards.map((card) => ({ ...card })) : null,
          original_filename: usesMediaUpload
            ? mediaUploadFile?.name || null
            : preserveExistingLessonAttachment ? lessonResourceBeingEdited?.original_filename || null : null,
          media_type: usesMediaUpload
            ? resourceFileMediaType
            : preserveExistingLessonAttachment ? lessonResourceBeingEdited?.media_type || null : null,
          storage_path: usesMediaUpload
            ? resourceFileStoragePath
            : preserveExistingLessonAttachment ? lessonResourceBeingEdited?.storage_path || null : null,
        };
        let canonicalResource = draftResource;
        if (!resolvedLessonId) {
          const assetInput = getLessonResourceAssetInput(draftResource);
          const savedAsset = lessonResourceBeingEdited?.resourceHubAssetId
            ? await updateResourceAsset(lessonResourceBeingEdited.resourceHubAssetId, assetInput)
            : await addResourceAsset(assetInput, instructorId);
          canonicalResource = {
            ...draftResource,
            resourceHubAssetId: savedAsset.id,
            importedFromResourceHub: true,
            mainCategory: savedAsset.mainCategory,
            subCategory: savedAsset.subCategory,
            cefrLevel: savedAsset.cefrLevel,
            isDownloadable: savedAsset.isDownloadable,
          };
        }
        const hasDraftResource = lessonResources.some((resource) => resource.id === canonicalResource.id);
        const nextLessonResources = hasDraftResource
          ? lessonResources.map((resource) => resource.id === canonicalResource.id ? canonicalResource : resource)
          : [...lessonResources, canonicalResource];
        await persistLessonResourceList(nextLessonResources);
        setResourceFile(null);
        setResourceFilePreviewUrl(null);
        setAudioFile(null);
        setAudioFilePreviewUrl(null);
        resetDraftAfterSave();
        setResourceStatus(lessonStatus === "published"
          ? "Lesson resource saved and synced to active student Study Hubs."
          : resolvedLessonId
            ? "Resource saved to the lesson draft. Assign the lesson to make it available to students."
            : "Resource saved to the Resource Hub and lesson draft. Save the lesson to attach it.");
        const previousAttachment = lessonResourceBeingEdited?.storage_path || lessonResourceBeingEdited?.url;
        if (previousAttachment
          && previousAttachment !== canonicalResource.storage_path
          && previousAttachment !== canonicalResource.url) {
          try {
            await deleteAsset(previousAttachment);
          } catch (cleanupError) {
            console.error("Replaced lesson draft resource file cleanup failed:", cleanupError);
            setResourceStatus("Resource saved, but its previous uploaded file could not be removed.");
          }
        }
        return;
      }
      const studentToken = resolvedStudent.token || resolvedStudent.id;
      const payload = {
        student_id: resolvedStudent.id,
        student_token: studentToken,
        lesson_id: resolvedLessonId,
        type: storedResourceType,
        resource_type: storedResourceType,
        title: trimmedTitle || (resourceType === "data_table"
          ? resourceFile?.name.replace(/\.[^.]+$/, "") || "Data Table"
          : trimmedTitle),
        updated_at: new Date().toISOString(),
        body: ["note", "reading", "quiz", "audio", "video", "image", "file", "data_table"].includes(resourceType)
          ? resourceDraft.body.trim() || null
          : null,
        link_url: ["reading", "audio", "file", "image", "video", "data_table", "links"].includes(resourceType)
          ? resourceUrl || null
          : null,
        storage_path: usesMediaUpload
          ? resourceFileStoragePath
          : preserveExistingAttachment ? resourceBeingEdited?.storage_path || null : null,
        ...(["reading", "audio", "file", "image", "video", "data_table"].includes(resourceType)
          ? {
              original_filename: usesMediaUpload && mediaUploadFile
                ? mediaUploadFile.name
                : preserveExistingAttachment ? resourceBeingEdited?.original_filename || null : null,
              media_type: usesMediaUpload
                ? resourceFileMediaType
                : preserveExistingAttachment ? resourceBeingEdited?.media_type || null : null,
            }
          : {}),
        ...(resourceType === "flashcard"
          ? {
              cards: resourceDraft.cards.map((card) => ({ ...card })),
              question: null,
              answer: null,
              explanation: null,
            }
          : {}),
      } as Pick<StudentResourceEntry, "student_id" | "student_token" | "lesson_id" | "resource_type" | "title">
        & Partial<Pick<StudentResourceEntry, "type" | "body" | "link_url" | "question" | "answer" | "explanation" | "cards" | "original_filename" | "media_type" | "storage_path">>
        & { updated_at: string };

      if (resourceBeingEdited?.id.startsWith("local-")) {
        const savedResource = { ...resourceBeingEdited, ...payload } as StudentResourceEntry;
        const next = studentResources.map((resource) => resource.id === resourceBeingEdited.id ? savedResource : resource);
        setStudentResources(next);
        writeStudentResourcesLocally(studentToken, next);
        resetDraftAfterSave();
        setAudioFile(null);
        setResourceFile(null);
        setResourceStatus("Resource updated for the selected student.");
        return;
      }

      const response = await fetch("/api/student-resources", {
        method: resourceBeingEdited ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: resourceBeingEdited?.id,
          studentId: resolvedStudent.id,
          lessonId: resolvedLessonId,
          resource: payload,
        }),
      });
      const result = await response.json().catch(() => ({})) as { resource?: StudentResourceEntry; error?: string };
      const data = result.resource;

      if (!response.ok || !data) {
        if (!resourceBeingEdited && /student_resources.*(does not exist|not ready)|42P01/i.test(result.error || "")) {
          if (usesMediaUpload) throw new Error("Apply migration 028 before saving uploaded resource attachments.");
          if (resourceType === "file" || resourceType === "image" || resourceType === "video") throw new Error("Apply migration 028 before saving image and video resources.");
          const localEntry: StudentResourceEntry = {
            id: `local-${Date.now()}`,
            ...payload,
            created_at: new Date().toISOString(),
          };
          const next = [localEntry, ...readStudentResourcesLocally(studentToken)];
          setStudentResources(next);
          writeStudentResourcesLocally(studentToken, next);
          resetDraftAfterSave();
          setAudioFile(null);
          setResourceFile(null);
          setResourceStatus("Resource saved locally because the student_resources table is not available yet.");
          return;
        }
        if (/original_filename|media_type/i.test(result.error || "")) {
          throw new Error("Apply migration 022 before saving uploaded media resources.");
        }
        if (resourceType === "flashcard" && (
          /cards/i.test(result.error || "")
        )) {
          throw new Error("Apply migration 029 before saving flashcard decks.");
        }
        throw new Error(result.error || `Resource request failed (${response.status}).`);
      }

      const savedResource = {
        ...payload,
        ...data,
        id: data?.id || resourceBeingEdited?.id || `local-${Date.now()}`,
        created_at: data?.created_at || resourceBeingEdited?.created_at || new Date().toISOString(),
        updated_at: data?.updated_at || new Date().toISOString(),
      } as StudentResourceEntry;
      const next = resourceBeingEdited
        ? studentResources.map((resource) => resource.id === resourceBeingEdited.id ? savedResource : resource)
        : [savedResource, ...studentResources];
      setStudentResources(next);
      writeStudentResourcesLocally(studentToken, next);
      if (resourceBeingEdited && resourceFileStoragePath && resourceBeingEdited.link_url) {
        try {
          await deleteAsset(resourceBeingEdited.storage_path || resourceBeingEdited.link_url);
        } catch (cleanupError) {
          console.error("Replaced student resource file cleanup failed:", cleanupError);
          oldFileCleanupFailed = true;
        }
      }
      resetDraftAfterSave();
      setAudioFile(null);
      setResourceFile(null);
      setResourceStatus(oldFileCleanupFailed
        ? "Resource updated, but its previous stored file could not be removed."
        : resourceBeingEdited ? "Resource updated for the selected student." : "Resource saved to the selected student.");
    } catch (error: unknown) {
      if (resourceFileStoragePath) {
        try {
          await deleteAsset(resourceFileStoragePath);
        } catch (cleanupError) {
          console.error("Failed to clean up resource upload after save failure:", cleanupError);
        }
      }
      console.error("Full Student resource save error:", error);
      const errorObject = error && typeof error === "object" ? error as Record<string, unknown> : null;
      let serializedError = "";
      if (errorObject) {
        try {
          serializedError = JSON.stringify(errorObject) || "";
        } catch {
          serializedError = "";
        }
      }
      const fallbackMessage = errorObject
        ? "Unknown server error"
        : error instanceof Error ? error.message : String(error || "Unknown save error");
      const message =
        (typeof errorObject?.message === "string" && errorObject.message) ||
        (typeof errorObject?.error_description === "string" && errorObject.error_description) ||
        (serializedError && serializedError !== "{}" ? serializedError : fallbackMessage);
      const details = typeof errorObject?.details === "string" ? errorObject.details : "";
      const hint = typeof errorObject?.hint === "string" ? errorObject.hint : "";
      const diagnostic = [details, hint].filter(Boolean).join(" ");
      console.error("Student resource save failed:", { message, details, hint, code: errorObject?.code, constraint: errorObject?.constraint });
      setResourceStatus(`Resource save failed: ${message}${diagnostic ? ` (${diagnostic})` : ""}`);
    } finally {
      setIsSavingResourceDraft(false);
    }
  };

  const deleteStudentResource = async (resource: StudentResourceEntry) => {
    const resolvedStudent = selectedStudent ?? (selectedStudentId ? students.find((student) => student.id === selectedStudentId) ?? null : null);
    if (!resolvedStudent) throw new Error("Select a student before deleting this resource.");
    const studentToken = resolvedStudent.token || resolvedStudent.id;

    if (resource.id.startsWith("local-")) {
      const next = studentResources.filter((item) => item.id !== resource.id);
      setStudentResources(next);
      writeStudentResourcesLocally(studentToken, next);
      return;
    }

    const response = await fetch("/api/student-resources", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: resource.id,
        studentId: resolvedStudent.id,
        lessonId: resource.lesson_id,
      }),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({})) as { error?: string };
      console.error("Student resource delete failed:", result.error || response.status);
      throw new Error(result.error || "Resource could not be deleted.");
    }

    const next = studentResources.filter((item) => item.id !== resource.id);
    setStudentResources(next);
    writeStudentResourcesLocally(studentToken, next);
    if (resource.storage_path || resource.link_url) {
      try {
        await deleteAsset(resource.storage_path || resource.link_url || "");
      } catch (error) {
        console.error("Student resource file cleanup failed:", error);
        setResourceStatus("Resource deleted, but its stored file could not be removed.");
        return;
      }
    }
    setResourceStatus("Resource deleted.");
  };

  const handleAssignmentChange = async (lesson: LessonWithVersion, value: string) => {
    if (value === "__all_active__") {
      openAssignmentResourceDialog(lesson, students.map((student) => student.id), true);
      return;
    }
    if (value === "__unassign__") {
      await handleUnassignLesson(lesson);
      return;
    }
    openAssignmentResourceDialog(lesson, [value]);
  };

  const handleUnassignLesson = async (lesson: LessonWithVersion) => {
    try {
      await refreshLessonListAfterAssignment(await unassignLesson(lesson.id));
      await clearStudentLessonResources(
        lesson.id,
        isAssignedToAllStudents(lesson) ? students.map((student) => student.id) : getAssignedStudentIds(lesson),
      );
      setPublishStatus("Lesson unassigned.");
    } catch (error) {
      logAssignmentError("Lesson unassignment failed:", error);
      setPublishStatus("Lesson unassignment failed. Check the assignment details and try again.");
    }
  };

  useEffect(() => {
    if (reviewSubmissionId || selectedStudentId || !databaseLessonId || students.length === 0) return;
    const currentLesson = createdLessons.find((lesson) => lesson.id === databaseLessonId);
    if (!currentLesson) return;
    const savedStudentId = getSavedStudentId(currentLesson);
    if (!savedStudentId) return;
    const matchingStudent = students.find(
      (student) => student.id === savedStudentId
    );
    if (!matchingStudent) return;
    setSelectedStudentId(matchingStudent.id);
    setNewLesson((previous) => ({ ...previous, studentId: matchingStudent.id }));
  }, [databaseLessonId, createdLessons, students, reviewSubmissionId, selectedStudentId]);

  async function handleCreateLesson() {
    const draftStudentId = selectedStudentId || newLesson.studentId || selectedStudent?.id || "";
    const student = students.find((item) => item.id === draftStudentId)
      || (selectedStudent?.id === draftStudentId ? selectedStudent : null);
    const title = newLesson.title.trim() || "Untitled Lesson";
    const slug = newLesson.slug.trim().toLowerCase() || `draft-${Date.now()}`;
    const moduleNumber = Number(newLesson.moduleNumber) || 1;
    const assignedStudentId = student?.id;
    const assignedStudentToken = student?.token;

    try {
      const content = {
        ...workstationState.content,
        slug,
        title,
        subtitle: newLesson.subtitle.trim() || "A new Fluentia learning journey.",
        moduleNumber,
        level: normalizeCefrLevel(newLesson.level),
        tags: { ...newLesson.tags, custom: parseCustomLessonTags(newLesson.customTagsText) },
        domain: newLesson.tags.domain,
        skill_focus: newLesson.tags.skill_focus,
        practice_type: newLesson.tags.practice_type,
        ...(assignedStudentId ? { student_id: assignedStudentId } : {}),
        ...(assignedStudentToken ? { student_token: assignedStudentToken } : {}),
        coverImage: workstationState.bannerUrl,
        bannerUrl: workstationState.bannerUrl,
        bannerPosition: workstationState.bannerPosition,
        bannerDimness: workstationState.bannerDimness,
        sidebarBlocks: sidebarBlocksByStep,
      instructorGuidance: newLesson.instructorGuidance,
      lessonResources,
      };
      const created = await createLesson({
        title,
        banner_url: workstationState.bannerUrl,
        student_id: student?.id || null,
        ...(student?.token ? { student_token: student.token } : {}),
        instructor_id: instructorId,
        grade: normalizeCefrLevel(newLesson.level),
        tags: { ...newLesson.tags, custom: parseCustomLessonTags(newLesson.customTagsText) },
        status: "draft",
        instructor_note: newLesson.instructorGuidance,
        content,
        changes_summary: "Initial lesson created in Lesson Builder",
      });
      const lesson = created;
      bindLesson(lesson);
      if (student) setSelectedStudentId(student.id);
      setNewLesson((previous) => ({ ...previous, studentId: student?.id || "", title: lesson.title, slug, moduleNumber: String(moduleNumber), status: "draft" }));
      setWorkstationState((previous) => ({ ...previous, content: created.content || previous.content }));
      setDatabaseLessonId(created.id);
      activeLessonIdRef.current = created.id;
      hasLoadedLesson.current = true;
      lastSavedDraftSignature.current = currentDraftSignatureRef.current;
      cacheSyncedSignatureRef.current = currentDraftSignatureRef.current;
      setCacheSyncVersion((version) => version + 1);
      try {
        window.localStorage.removeItem(getBuilderDraftStorageKey(null));
      } catch (error) {
        console.warn("Unable to remove the temporary Lesson Builder recovery draft:", error);
      }
      setSaveIndicator("saved");
      await refreshCreatedLessons();
      setValidationErrors({});
      setLessonStatus("draft");
      setPublishStatus(`Lesson '${lesson.title}' created successfully as draft.`);
    } catch (error) {
      const details = error && typeof error === "object" ? error as { code?: string; message?: string; details?: string; hint?: string; status?: number } : undefined;
      console.error("Lesson creation failed:", {
        code: details?.code,
        message: error instanceof Error ? error.message : details?.message || String(error),
        details: details?.details,
        hint: details?.hint,
        status: details?.status,
      });
      setPublishStatus(`Lesson creation failed: ${error instanceof Error ? error.message : "The PostgreSQL request failed."}`);
    }
  }

  useEffect(() => setIsMounted(true), []);

  useEffect(() => {
    if (!isMounted) return;
    const syncTabFromHistory = () => {
      setActiveTab(getWorkspaceTabFromUrl());
      setDirectoryTab(getDirectoryTabFromUrl());
    };
    window.addEventListener("popstate", syncTabFromHistory);
    return () => window.removeEventListener("popstate", syncTabFromHistory);
  }, [isMounted]);

  useEffect(() => {
    if (!isMounted) return;
    const url = new URL(window.location.href);
    const currentTab = getWorkspaceTabFromUrl();
    if (activeTab === "directory") {
      const desiredDirectoryTab = directoryTab === "instructors" ? "instructors" : null;
      if (currentTab === activeTab && url.searchParams.get("directory") === desiredDirectoryTab) return;
      url.searchParams.set("tab", "directory");
      if (desiredDirectoryTab) url.searchParams.set("directory", desiredDirectoryTab);
      else url.searchParams.delete("directory");
      router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
      return;
    }
    if (currentTab === activeTab && (activeTab !== "dashboard" || !url.searchParams.has("tab"))) return;
    if (activeTab === "dashboard") url.searchParams.delete("tab");
    else url.searchParams.set("tab", activeTab);
    router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
  }, [activeTab, directoryTab, isMounted, router]);

  useEffect(() => {
    workstationMountedRef.current = true;
    return () => {
      workstationMountedRef.current = false;
      window.setTimeout(() => {
        if (workstationMountedRef.current) return;
        saveRequestId.current += 1;
        pendingAutoSave.current = false;
        activeLessonIdRef.current = null;
        hasLoadedLesson.current = false;
        resetStore();
      }, 0);
    };
  }, [resetStore]);

  useEffect(() => {
    void refreshCreatedLessons();
  }, []);

  useEffect(() => {
    const syncLessonFromUrl = () => {
      const editId = readEditLessonQuery();
      const previousEditId = lastEditQueryRef.current;
      lastEditQueryRef.current = editId;
      if (!editId) {
        if (activeTab === "builder" && !databaseLessonId) hasLoadedLesson.current = true;
        if (activeTab === "builder" && previousEditId) {
          resetBuilderState();
          hasLoadedLesson.current = true;
        }
        if (window.location.pathname.endsWith("/builder") && activeTab !== "builder") {
          resetBuilderState();
          hasLoadedLesson.current = true;
          setActiveTab("builder");
        }
        return;
      }
      const requestedLesson = createdLessons.find((lesson) =>
        lesson.id === editId || lesson.slug === editId || lesson.content?.slug === editId,
      );
      if (requestedLesson && requestedLesson.id !== databaseLessonId) {
        activateLesson(requestedLesson);
        setActiveTab("builder");
      } else if (!requestedLesson && databaseLessonId) {
        resetBuilderState();
      }
    };
    syncLessonFromUrl();
    window.addEventListener("popstate", syncLessonFromUrl);
    return () => window.removeEventListener("popstate", syncLessonFromUrl);
  }, [createdLessons, activeTab, databaseLessonId]);

  useEffect(() => {
    if (databaseLessonId && !hasLoadedLesson.current) return;
    if (lastSavedDraftSignature.current === null) {
      lastSavedDraftSignature.current = currentDraftSignature;
      setIsDirty(false);
      return;
    }
    const draftIsDirty = currentDraftSignature !== lastSavedDraftSignature.current;
    setIsDirty(draftIsDirty);
    if (draftIsDirty) setShowSuccessCheck(false);
  }, [currentDraftSignature, databaseLessonId]);

  useEffect(() => {
    if (activeTab !== "builder" || !hasLoadedLesson.current) return;
    const key = getBuilderDraftStorageKey();
    const recoveryIdentity = `${key}:${databaseLessonId || "new"}`;
    if (recoveryCheckedKeyRef.current === recoveryIdentity) return;
    recoveryCheckedKeyRef.current = recoveryIdentity;
    try {
      const rawSnapshot = window.localStorage.getItem(key);
      if (!rawSnapshot) return;
      const parsed: unknown = JSON.parse(rawSnapshot);
      if (!isLessonBuilderDraftSnapshot(parsed) || parsed.lessonId !== databaseLessonId) return;
      if (parsed.signature === parsed.syncedSignature) return;
      pendingRecoveryKeyRef.current = key;
      setPendingRecoveryDraft(parsed);
    } catch (error) {
      console.warn("Unable to read the local Lesson Builder recovery draft:", error);
      setLocalDraftError("A local recovery draft could not be read. The current editor contents remain unchanged.");
    }
  }, [activeTab, currentDraftSignature, databaseLessonId, getBuilderDraftStorageKey]);

  useEffect(() => {
    if (activeTab !== "builder" || !hasLoadedLesson.current) return;
    const key = getBuilderDraftStorageKey();
    if (pendingRecoveryKeyRef.current === key) return;
    const syncedSignature = cacheSyncedSignatureRef.current
      ?? lastSavedDraftSignature.current
      ?? currentDraftSignature;
    const snapshot: LessonBuilderDraftSnapshot = {
      version: 1,
      lessonId: databaseLessonId,
      signature: currentDraftSignature,
      syncedSignature,
      savedAt: new Date().toISOString(),
      lesson: { ...newLesson, tags: { ...newLesson.tags, custom: [...newLesson.tags.custom] } },
      content: workstationState.content,
      bannerUrl: workstationState.bannerUrl,
      customBannerUrl: workstationState.customBannerUrl,
      bannerPosition: workstationState.bannerPosition,
      bannerDimness: workstationState.bannerDimness,
      sidebarBlocksByStep,
      lessonResources,
      lessonStatus,
    };
    try {
      window.localStorage.setItem(key, JSON.stringify(snapshot));
      setLocalDraftError(null);
    } catch (error) {
      console.error("Unable to back up Lesson Builder draft locally:", error);
      setLocalDraftError("Browser storage is unavailable or full. Keep this page open while you retry synchronization.");
    }
  }, [
    activeTab,
    currentDraftSignature,
    databaseLessonId,
    getBuilderDraftStorageKey,
    lessonResources,
    lessonStatus,
    newLesson,
    sidebarBlocksByStep,
    cacheSyncVersion,
    workstationState.customBannerUrl,
    workstationState.bannerDimness,
    workstationState.bannerPosition,
    workstationState.bannerUrl,
    workstationState.content,
  ]);

  useEffect(() => {
    if (!databaseLessonId || !hasLoadedLesson.current || jsonImportPendingSaveRef.current) return;
    const draftSignature = currentDraftSignature;
    if (lastSavedDraftSignature.current === null) {
      lastSavedDraftSignature.current = draftSignature;
      setIsDirty(false);
      return;
    }
    if (lastSavedDraftSignature.current === draftSignature) {
      setIsDirty(false);
      return;
    }
    setIsDirty(true);
    const saveAfterInactivity = () => {
      autoSaveTimer.current = null;
      const elapsed = Date.now() - lastInputAt.current;
      if (elapsed < 3000) {
        autoSaveTimer.current = window.setTimeout(saveAfterInactivity, 3000 - elapsed);
        return;
      }
      void saveLessonChanges(newLesson.status === "published" ? "published" : "draft", true);
    };
    autoSaveTimer.current = window.setTimeout(saveAfterInactivity, 5000);
    return () => {
      if (autoSaveTimer.current !== null) window.clearTimeout(autoSaveTimer.current);
      autoSaveTimer.current = null;
    };
  }, [currentDraftSignature, databaseLessonId, newLesson.status]);

  useEffect(() => {
    if (saveIndicator !== "saved") return;
    savedIndicatorTimer.current = window.setTimeout(() => {
      savedIndicatorTimer.current = null;
      setSaveIndicator((current) => current === "saved" ? "idle" : current);
    }, 2000);
    return () => {
      if (savedIndicatorTimer.current !== null) window.clearTimeout(savedIndicatorTimer.current);
      savedIndicatorTimer.current = null;
    };
  }, [saveIndicator]);

  useEffect(() => {
    if (!showSuccessCheck) return;
    const timer = window.setTimeout(() => setShowSuccessCheck(false), 2000);
    return () => window.clearTimeout(timer);
  }, [showSuccessCheck]);

  useEffect(() => {
    const handleInput = () => {
      lastInputAt.current = Date.now();
      if (inputTimer.current) window.clearTimeout(inputTimer.current);
      inputTimer.current = window.setTimeout(() => { inputTimer.current = null; }, 3000);
    };
    document.addEventListener("input", handleInput, true);
    return () => {
      document.removeEventListener("input", handleInput, true);
      if (inputTimer.current) window.clearTimeout(inputTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!publishStatus) return;
    const timer = window.setTimeout(() => setPublishStatus(null), 3000);
    return () => window.clearTimeout(timer);
  }, [publishStatus]);

  useEffect(() => {
    let cancelled = false;
    const loadCounts = async () => {
      setStudentsLoading(true);
      setStudentsError(null);
      try {
        const summaryResponse = await fetch("/api/instructor/summary", { credentials: "same-origin" });
        const summary = await summaryResponse.json().catch(() => ({})) as {
          error?: string;
          submissions?: Array<{
            id: string;
            lesson_id: string;
            student_id: string;
            status: string | null;
            submitted_at: string;
            answers: unknown;
            allow_resubmission: boolean;
            evaluation_status?: "pending" | "published" | "archived";
            evaluation_score?: number | null;
            evaluation_archived_at?: string | null;
          }>;
          evaluationArchive?: EvaluationArchiveEntry[];
          publishedLessonCount?: number;
          draftLessonCount?: number;
        };
        if (!summaryResponse.ok) throw new Error(summary.error || "Unable to load instructor dashboard data.");
        const allAssignments: PendingReviewSubmission[] = [];
        for (const row of summary.submissions || []) {
          const answers = normalizeSubmissionAnswers(row.answers, `instructor summary submission ${row.id}`);
          const normalizedStatus = normalizeReviewSubmissionStatus(row.status);
          const submissionStatus = normalizedStatus === "completed" ? "pending_evaluation" : normalizedStatus;
          allAssignments.push({
            id: row.id,
            lessonId: row.lesson_id,
            studentId: row.student_id,
            submittedAt: row.submitted_at,
            status: normalizedStatus,
            evaluationStatus: row.evaluation_status === "published" || row.evaluation_status === "archived"
              ? row.evaluation_status
              : "pending",
            evaluationScore: row.evaluation_score ?? null,
            evaluationArchivedAt: row.evaluation_archived_at ?? null,
            submission: {
              status: submissionStatus as StudentSubmission["status"],
              allowResubmission: row.allow_resubmission === true,
              listeningAnswers: answers.listeningAnswers || {},
              readingAnswers: answers.readingAnswers || {},
              writingText: answers.writingText || "",
              writing_responses: answers.writing_responses || {},
              speakingAudioUrl: answers.speakingAudioUrl,
              student_transcript: answers.student_transcript,
              studentTranscript: answers.studentTranscript,
              transcription: answers.transcription,
              transcript: answers.transcript,
              audioTranscripts: answers.audioTranscripts || {},
              studentTranscripts: answers.studentTranscripts || {},
              transcripts: answers.transcripts || {},
              blockResponses: answers.blockResponses || {},
              quizSelections: answers.quizSelections || {},
              audioUploads: answers.audioUploads || {},
              submittedAt: row.submitted_at || undefined,
            },
          });
        }
        setSubmittedAssignments(allAssignments);
        const nextPendingSubmissions = allAssignments.filter((submission) => submission.evaluationStatus === "pending");
        setPendingSubmissions(nextPendingSubmissions);
        setPendingSubmissionCount(nextPendingSubmissions.length);
        setEvaluationArchiveEntries(summary.evaluationArchive || []);
        setPendingSubmissionError(null);
        setPublishedLessonCount(summary.publishedLessonCount || 0);
        setDraftLessonCount(summary.draftLessonCount || 0);

        const studentDirectory = await getStudentDirectory();
        if (cancelled) return;
        const nextStudents: StudentUser[] = deduplicateStudents(studentDirectory)
          .filter((student) => student.name.trim() !== "Navid Kabazi")
          .map((student) => ({
            id: student.id,
            token: student.token,
            name: student.name,
            email: student.email,
            enrolledDate: student.enrolledDate,
            role: "student",
            profile: student.profile,
          }));
        setStudents(nextStudents);
        if (nextStudents.length > 0 && (!selectedStudentId || !nextStudents.some((student) => student.id === selectedStudentId))) {
          setSelectedStudentId(nextStudents[0].id);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to load students";
        if (!cancelled) {
          setStudentsError(message);
          setPendingSubmissionError(message);
          console.error("Instructor workstation student loading failed:", message);
        }
      } finally {
        if (!cancelled) setStudentsLoading(false);
      }
    };
    const refreshCounts = () => void loadCounts();
    const refreshCountsFromStorage = (event: StorageEvent) => {
      if (event.key === "fluentia:data-updated") refreshCounts();
    };
    void loadCounts();
    window.addEventListener(FLUENTIA_DATA_UPDATED_EVENT, refreshCounts);
    window.addEventListener("fluentia:lesson-updated", refreshCounts);
    window.addEventListener("storage", refreshCountsFromStorage);
    return () => {
      cancelled = true;
      window.removeEventListener(FLUENTIA_DATA_UPDATED_EVENT, refreshCounts);
      window.removeEventListener("fluentia:lesson-updated", refreshCounts);
      window.removeEventListener("storage", refreshCountsFromStorage);
    };
  }, []);

  useEffect(() => {
    if (activeTab !== "resources") return;
    if (!selectedStudent || !resourceLessonId) {
      setStudentResources([]);
      return;
    }
    void loadStudentResources(selectedStudent, resourceLessonId);
  }, [activeTab, selectedStudent?.id, selectedStudent?.token, resourceLessonId]);

  useEffect(() => {
    let cancelled = false;
    setStudentLessonResourceIds([]);
    setStudentLessonCustomResources([]);
    setStudentLessonResourceError(null);
    if (!selectedStudent || !resourceLessonId) return () => { cancelled = true; };

    void (async () => {
      const response = await fetch(
        `/api/student-lesson-resources?studentId=${encodeURIComponent(selectedStudent.id)}&lessonId=${encodeURIComponent(resourceLessonId)}`,
        { credentials: "same-origin" },
      );
      const result: {
        error?: string;
        resources?: { source_resource_id: string; source_type: string; resource: unknown }[];
      } = await response.json().catch(() => ({}));
      if (cancelled) return;
      if (!response.ok) {
        setStudentLessonResourceError(result.error || "Unable to load lesson resource assignments.");
        return;
      }
      const data = result.resources || [];
      setStudentLessonResourceIds(data
        .filter((row) => row.source_type === "lesson")
        .map((row) => String(row.source_resource_id)));
      setStudentLessonCustomResources(data
        .filter((row): row is typeof row & { resource: Record<string, unknown> } =>
          row.source_type === "custom" && row.resource !== null && typeof row.resource === "object" && !Array.isArray(row.resource))
        .map((row) => ({ source_resource_id: String(row.source_resource_id), resource: row.resource })));
    })().catch((error: unknown) => {
        if (!cancelled) setStudentLessonResourceError(error instanceof Error ? error.message : "Unable to load lesson resource assignments.");
      });

    return () => { cancelled = true; };
  }, [selectedStudent?.id, resourceLessonId]);

  const toggleStudentLessonResource = async (resource: LessonResource, selected: boolean) => {
    if (!selectedStudent || !resourceLessonId) return;
    const previousIds = studentLessonResourceIds;
    setStudentLessonResourceIds(selected
      ? [...new Set([...previousIds, resource.id])]
      : previousIds.filter((id) => id !== resource.id));
    setSavingStudentLessonResourceId(resource.id);
    setStudentLessonResourceError(null);
    try {
      await setStudentLessonResourceSelected(selectedStudent.id, resourceLessonId, resource, selected);
    } catch (error) {
      setStudentLessonResourceIds(previousIds);
      setStudentLessonResourceError(error instanceof Error ? error.message : "Unable to update this student's lesson resources.");
    } finally {
      setSavingStudentLessonResourceId(null);
    }
  };

  const deleteStudentLessonCustomResource = async (sourceResourceId: string) => {
    if (!selectedStudent || !resourceLessonId) return;
    const previousResources = studentLessonCustomResources;
    setStudentLessonCustomResources((current) => current.filter((item) => item.source_resource_id !== sourceResourceId));
    setStudentLessonResourceError(null);
    try {
      await removeStudentLessonCustomResource(selectedStudent.id, resourceLessonId, sourceResourceId);
    } catch (error) {
      setStudentLessonCustomResources(previousResources);
      setStudentLessonResourceError(error instanceof Error ? error.message : "Unable to remove this student's custom lesson resource.");
    }
  };

  const flashcards = collectStudentFlashcards(studentResources);

  useEffect(() => {
    if (activeTab !== "resources" || flashcards.length === 0) return;
    const updateIndex = (nextIndex: number) => {
      setFlashcardIndex(Math.max(0, Math.min(nextIndex, flashcards.length - 1)));
      setFlashcardFlipped(false);
      setShowFlashcardExplanation(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (event.code === "Space") {
        event.preventDefault();
        setFlashcardFlipped((current) => !current);
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        updateIndex(flashcardIndex + 1);
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        updateIndex(flashcardIndex - 1);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeTab, flashcards.length, flashcardIndex]);

  const clearValidationError = (field: keyof typeof validationErrors) => {
    setValidationErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  };

  const setLessonTitle = (title: string) => {
    clearValidationError("title");
    setNewLesson((previous) => ({ ...previous, title }));
  };
  const setSlug = (slug: string) => {
    clearValidationError("slug");
    setNewLesson((previous) => ({ ...previous, slug }));
  };

  const saveLessonChanges = async (status: "draft" | "published", isAutoSave = false, isPublishAction = false) => {
    const selectedLessonId = databaseLessonId;
    if (isAutoSave && jsonImportPendingSaveRef.current) return false;
    if (selectedLessonId && activeLessonIdRef.current !== selectedLessonId) return false;
    if (isAutoSave && saveInFlight.current) {
      pendingAutoSave.current = true;
      return false;
    }
    saveInFlight.current = true;
    const title = newLesson.title.trim() || "Untitled Lesson";
    const slug = newLesson.slug.trim().toLowerCase() || `draft-${Date.now()}`;
    const moduleNumber = Number(newLesson.moduleNumber) || 1;
    const studentId = selectedStudentId || newLesson.studentId || selectedStudent?.id || "";
    if (isPublishAction) {
      const errors: typeof validationErrors = {};
      if (!studentId) errors.selectedStudentId = "Select a student.";
      if (!newLesson.title.trim()) errors.title = "Enter a lesson title.";
      else if (newLesson.slug.trim() && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(newLesson.slug.trim().toLowerCase())) errors.slug = "Use lowercase letters, numbers, and hyphens only.";
      if (Object.keys(errors).length > 0) {
        setValidationErrors(errors);
        setPublishStatus("Fix the highlighted fields before publishing.");
        saveInFlight.current = false;
        return false;
      }
    }
    setValidationErrors({});
    setSaveIndicator("saving");
    setShowSuccessCheck(false);
    if (!isAutoSave) setIsPublishing(true);
    const assignedStudent = students.find(
      (student) => student.id === studentId
    ) || (selectedStudent?.id === studentId ? selectedStudent : null);
    if (status === "published" && !assignedStudent?.id) {
      setSaveIndicator("error");
      setValidationErrors({ selectedStudentId: "Select a valid student before publishing." });
      setPublishStatus("Select a valid student before publishing.");
      if (!isAutoSave) setIsPublishing(false);
      saveInFlight.current = false;
      return false;
    }
    const content = {
      ...workstationState.content,
      slug,
      title,
      subtitle: newLesson.subtitle.trim() || "A new Fluentia learning journey.",
      moduleNumber,
      level: normalizeCefrLevel(newLesson.level),
      tags: { ...newLesson.tags, custom: parseCustomLessonTags(newLesson.customTagsText) },
      domain: newLesson.tags.domain,
      skill_focus: newLesson.tags.skill_focus,
      practice_type: newLesson.tags.practice_type,
      ...(assignedStudent ? { student_id: assignedStudent.id, student_token: assignedStudent.token } : {}),
      coverImage: workstationState.bannerUrl,
      bannerUrl: workstationState.bannerUrl,
      bannerPosition: workstationState.bannerPosition,
      bannerDimness: workstationState.bannerDimness,
      sidebarBlocks: sidebarBlocksByStep,
      instructorGuidance: newLesson.instructorGuidance,
      lessonResources,
    };
    const requestId = ++saveRequestId.current;
    let saveSucceeded = false;
    try {
      if (selectedLessonId && editorLesson?.id !== selectedLessonId) {
        throw new Error("The active lesson identity is not synchronized with the database record");
      }
      const lesson = selectedLessonId
        ? await updateLesson(selectedLessonId, {
          title,
          subtitle: newLesson.subtitle.trim() || "A new Fluentia learning journey.",
          module_number: moduleNumber,
          banner_url: workstationState.bannerUrl,
            ...(assignedStudent ? { student_id: assignedStudent.id, student_token: assignedStudent.token } : {}),
            instructor_id: instructorId,
            status,
            grade: normalizeCefrLevel(newLesson.level),
            tags: { ...newLesson.tags, custom: parseCustomLessonTags(newLesson.customTagsText) },
            is_published: status === "published",
            instructor_note: newLesson.instructorGuidance,
            instructor_guidance: newLesson.instructorGuidance,
            content,
            changes_summary: `Lesson updated as ${status}`,
          })
        : await createLesson({
            title,
            banner_url: workstationState.bannerUrl,
            ...(assignedStudent ? { student_id: assignedStudent.id, student_token: assignedStudent.token } : {}),
            instructor_id: instructorId,
            status,
            grade: normalizeCefrLevel(newLesson.level),
            tags: { ...newLesson.tags, custom: parseCustomLessonTags(newLesson.customTagsText) },
            is_published: status === "published",
            instructor_note: newLesson.instructorGuidance,
            content,
            changes_summary: `Initial lesson created as ${status}`,
          });
      const savedSlug = typeof lesson.content?.slug === "string" ? lesson.content.slug : slug;
      if (requestId !== saveRequestId.current || activeLessonIdRef.current !== selectedLessonId) return false;
      saveSucceeded = true;
      if (!isAutoSave) jsonImportPendingSaveRef.current = false;
      const savedDraftSignature = getDraftSignature(
        workstationState.content,
        newLesson.title,
        newLesson.subtitle,
        newLesson.moduleNumber,
        savedSlug,
      );
      lastSavedDraftSignature.current = savedDraftSignature;
      const draftIsDirty = currentDraftSignatureRef.current !== savedDraftSignature;
      setIsDirty(draftIsDirty);
      setShowSuccessCheck(!draftIsDirty);
      if (currentDraftSignatureRef.current === savedDraftSignature) {
        if (autoSaveTimer.current !== null) window.clearTimeout(autoSaveTimer.current);
        autoSaveTimer.current = null;
      }
      setDatabaseLessonId(lesson.id);
      activeLessonIdRef.current = lesson.id;
      bindLesson(lesson);
      setNewLesson((previous) => ({
        ...previous,
        studentId,
        title,
        slug: savedSlug,
        moduleNumber: String(moduleNumber),
        status,
      }));
      setWorkstationState((previous) => ({
        ...previous,
        bannerUrl: workstationState.bannerUrl,
        bannerPosition: workstationState.bannerPosition,
        bannerDimness: workstationState.bannerDimness,
      }));
      hasLoadedLesson.current = true;
      await refreshCreatedLessons();
      window.dispatchEvent(new Event("fluentia:lesson-updated"));
      setLessonStatus(status);
      setSaveIndicator("saved");
      let assignmentSyncWarning = "";
      if (status === "published" && assignedStudent?.id) {
        try {
          await publishLessonAndAssign(lesson.id, assignedStudent.id, instructorId);
        } catch (assignmentError) {
          const assignmentDetails = assignmentError && typeof assignmentError === "object"
            ? assignmentError as { code?: string; message?: string; details?: string; hint?: string }
            : undefined;
          console.error("Lesson saved, but assignment sync failed:", {
            code: assignmentDetails?.code,
            message: assignmentError instanceof Error ? assignmentError.message : assignmentDetails?.message || String(assignmentError),
            details: assignmentDetails?.details,
            hint: assignmentDetails?.hint,
          });
          assignmentSyncWarning = " Assignment sync needs attention.";
        }
      }
      console.log("Lesson saved successfully", { lessonId: lesson.id, status });
      if (!isAutoSave) setPublishStatus(`Lesson saved as ${status}.${assignmentSyncWarning || " Synced with student view."}`);
      consecutiveSaveFailuresRef.current = 0;
      setConsecutiveSaveFailures(0);
      setPersistentSaveError(null);
      setLocalDraftError(null);
      cacheSyncedSignatureRef.current = savedDraftSignature;
      setCacheSyncVersion((version) => version + 1);
      if (!selectedLessonId) {
        try {
          window.localStorage.removeItem(getBuilderDraftStorageKey(null));
        } catch (error) {
          console.warn("Unable to remove the temporary Lesson Builder recovery draft:", error);
        }
      }
      return true;
    } catch (error) {
      if (requestId !== saveRequestId.current || activeLessonIdRef.current !== selectedLessonId) return false;
      console.error("Lesson save failed raw:", JSON.stringify(error, Object.getOwnPropertyNames(error)), error);
      const details = error && typeof error === "object"
        ? error as { code?: string; message?: string; details?: string; hint?: string; status?: number }
        : undefined;
      console.error("Lesson save failed:", {
        code: details?.code,
        message: error instanceof Error ? error.message : details?.message || String(error),
        details: details?.details,
        hint: details?.hint,
        status: details?.status,
      });
      if (status === "published") {
        console.error(
          "Publish Error Detail:",
          error instanceof Error ? error.message : details?.message || String(error),
          details?.details,
          details?.hint,
        );
      }
      setSaveIndicator("error");
      const errorMessage = error instanceof Error ? error.message : details?.message || "The PostgreSQL request failed.";
      const unauthorized = details?.status === 401 || /unauthori[sz]ed|session (?:has )?expired|sign in to/i.test(errorMessage);
      consecutiveSaveFailuresRef.current += 1;
      const failureCount = consecutiveSaveFailuresRef.current;
      setConsecutiveSaveFailures(failureCount);
      if (!isAutoSave || failureCount >= 2 || unauthorized) {
        setPersistentSaveError(unauthorized
          ? "Save failed: your session may have expired. Changes are backed up in this browser but are not syncing."
          : `Save failed after ${failureCount} attempt${failureCount === 1 ? "" : "s"}. Changes are backed up in this browser but are not syncing.`);
      }
      if (unauthorized) {
        setReauthenticationError(null);
        setReauthenticationOpen(true);
      } else if (isAutoSave && activeLessonIdRef.current === selectedLessonId) {
        if (autoSaveTimer.current !== null) window.clearTimeout(autoSaveTimer.current);
        autoSaveTimer.current = window.setTimeout(() => {
          autoSaveTimer.current = null;
          void saveLessonChangesRef.current?.(status, true);
        }, 5000);
      }
      if (!isAutoSave) setPublishStatus(`Lesson save failed: ${error instanceof Error ? error.message : "The PostgreSQL request failed."}`);
      return false;
    } finally {
      if (requestId === saveRequestId.current) {
        saveInFlight.current = false;
        if (!isAutoSave) setIsPublishing(false);
        pendingAutoSave.current = false;
        if (saveSucceeded && currentDraftSignatureRef.current !== lastSavedDraftSignature.current) {
          window.setTimeout(() => {
            void saveLessonChangesRef.current?.(status, true);
          }, 0);
        }
      }
    }
  };

  saveLessonChangesRef.current = saveLessonChanges;

  const restoreLocalBuilderDraft = () => {
    if (!pendingRecoveryDraft) return;
    const snapshot = pendingRecoveryDraft;
    pendingRecoveryKeyRef.current = null;
    cacheSyncedSignatureRef.current = snapshot.syncedSignature;
    lastSavedDraftSignature.current = snapshot.syncedSignature;
    setNewLesson(snapshot.lesson);
    setSelectedStudentId(snapshot.lesson.studentId || null);
    setWorkstationState((previous) => ({
      ...previous,
      content: snapshot.content,
      bannerUrl: snapshot.bannerUrl,
      customBannerUrl: snapshot.customBannerUrl,
      bannerPosition: snapshot.bannerPosition,
      bannerDimness: snapshot.bannerDimness,
    }));
    setSidebarBlocksByStep(snapshot.sidebarBlocksByStep);
    setLessonResources(snapshot.lessonResources);
    setLessonStatus(snapshot.lessonStatus);
    setIsDirty(true);
    setPendingRecoveryDraft(null);
    setPersistentSaveError("Recovered local changes are ready to sync. Saving will retry automatically.");
  };

  const discardLocalBuilderDraft = () => {
    const key = pendingRecoveryKeyRef.current;
    pendingRecoveryKeyRef.current = null;
    if (key) {
      try {
        window.localStorage.removeItem(key);
      } catch (error) {
        console.error("Unable to discard the local Lesson Builder recovery draft:", error);
        setLocalDraftError("Unable to remove the discarded local recovery draft from browser storage.");
      }
    }
    const currentSignature = currentDraftSignatureRef.current;
    cacheSyncedSignatureRef.current = currentSignature;
    lastSavedDraftSignature.current = currentSignature;
    setIsDirty(false);
    setPendingRecoveryDraft(null);
  };

  const handleReauthentication = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setReauthenticationLoading(true);
    setReauthenticationError(null);
    try {
      const response = await fetch("/api/auth/signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email: reauthenticationEmail.trim(), password: reauthenticationPassword }),
      });
      const result = await response.json().catch(() => ({})) as {
        error?: string;
        user?: { id?: string; email?: string; role?: string };
      };
      if (!response.ok || !result.user) {
        setReauthenticationError(result.error || "Unable to re-authenticate. Check your credentials and try again.");
        return;
      }
      if ((result.user.role !== "instructor" && result.user.role !== "admin") || result.user.id !== instructorId) {
        await fetch("/api/auth/signout", { method: "POST", credentials: "same-origin" }).catch((error) => {
          console.error("Unable to end a mismatched re-authenticated session:", error);
        });
        setReauthenticationError("Sign in with the same instructor account that owns this workstation.");
        return;
      }
      setReauthenticationPassword("");
      setReauthenticationOpen(false);
      setReauthenticationError(null);
      setPersistentSaveError("Session restored. Retrying synchronization…");
      await saveLessonChangesRef.current?.(lessonStatus);
    } catch (error) {
      setReauthenticationError(error instanceof Error ? error.message : "Re-authentication failed. Please try again.");
    } finally {
      setReauthenticationLoading(false);
    }
  };

  const handleSaveDraft = () => {
    console.log("Saving lesson...", { ...newLesson, content: workstationState.content });
    void saveLessonChanges(lessonStatus);
  };

  const handleSaveBanner = async () => saveLessonChanges(lessonStatus);

  const openQuickTagEditor = (lesson: LessonWithVersion) => {
    const content = (lesson.content || {}) as Record<string, any>;
    const tags = normalizeLessonTags(lesson.tags, content);
    setQuickTagError(null);
    setQuickTagEditor({
      lessonId: lesson.id,
      level: normalizeCefrLevel(lesson.grade || content.level || content.cefrLevel),
      tags,
      customTagsText: tags.custom.join(", "),
    });
  };

  const saveQuickTagEditor = async () => {
    if (!quickTagEditor) return;
    const lesson = createdLessons.find((item) => item.id === quickTagEditor.lessonId);
    if (!lesson) return;
    const tags = { ...quickTagEditor.tags, custom: parseCustomLessonTags(quickTagEditor.customTagsText) };
    const lessonFields = lesson as LessonWithVersion & { image_url?: string | null; banner?: string | null };
    const lessonContent = (lesson.content || {}) as Record<string, unknown>;
    const bannerUrl = [
      lesson.banner_url,
      lessonFields.image_url,
      lessonFields.banner,
      lessonContent.coverImage,
      lessonContent.bannerUrl,
      lessonContent.banner_url,
      lessonContent.image_url,
      lessonContent.banner,
    ].find((value): value is string => typeof value === "string" && value.trim().length > 0)?.trim();
    const content = {
      ...(lesson.content || {}),
      ...(bannerUrl ? {
        coverImage: bannerUrl,
        bannerUrl,
        banner_url: bannerUrl,
        image_url: bannerUrl,
        banner: bannerUrl,
      } : {}),
      level: normalizeCefrLevel(quickTagEditor.level),
      tags,
      domain: tags.domain,
      skill_focus: tags.skill_focus,
      practice_type: tags.practice_type,
    };
    setQuickTagSaving(true);
    setQuickTagError(null);
    try {
      const updatedLesson = await updateLesson(lesson.id, {
        grade: normalizeCefrLevel(quickTagEditor.level),
        tags,
        ...(bannerUrl ? { banner_url: bannerUrl } : {}),
        content,
        changes_summary: "Lesson level and tags updated",
      });
      setCreatedLessons((current) => current.map((item) => item.id === updatedLesson.id
        ? {
            ...updatedLesson,
            banner_url: updatedLesson.banner_url || bannerUrl || item.banner_url,
            content: {
              ...(updatedLesson.content || {}),
              ...(bannerUrl ? {
                coverImage: bannerUrl,
                bannerUrl,
                banner_url: bannerUrl,
                image_url: bannerUrl,
                banner: bannerUrl,
              } : {}),
            },
            assigned_student_ids: item.assigned_student_ids || [],
          }
        : item));
      if (databaseLessonId === lesson.id && bannerUrl) {
        setWorkstationState((previous) => ({ ...previous, bannerUrl }));
      }
      window.dispatchEvent(new Event("fluentia:lesson-updated"));
      setQuickTagEditor(null);
    } catch (error) {
      const details = error && typeof error === "object"
        ? error as { code?: string; message?: string; details?: string; hint?: string }
        : undefined;
      console.error("Quick tag update failed:", {
        code: details?.code,
        message: error instanceof Error ? error.message : details?.message || String(error),
        details: details?.details,
        hint: details?.hint,
        raw: error && typeof error === "object"
          ? JSON.stringify(error, Object.getOwnPropertyNames(error))
          : String(error),
      });
      setQuickTagError(error instanceof Error ? error.message : details?.message || "Unable to save lesson tags.");
    } finally {
      setQuickTagSaving(false);
    }
  };

  const handleConfirmPublish = () => {
    void saveLessonChanges("published", false, true);
  };

  const handleUnpublish = () => {
    if (lessonStatus !== "published") return;
    void saveLessonChanges("draft");
  };

  const lifecycleStatus = workstationState.evaluation.evaluationStatus
    || (workstationState.evaluation.published ? "published" : "pending");
  const submissionState = lifecycleStatus === "archived"
    ? "Archived"
    : lifecycleStatus === "published"
      ? "Published"
      : workstationState.submission?.status === "reviewed" || workstationState.submission?.status === "evaluated"
    ? "Evaluated"
    : workstationState.submission?.status === "submitted" || workstationState.submission?.status === "pending_evaluation"
      ? "Pending Evaluation"
      : workstationState.submission?.status === "in_progress"
        ? "In Progress"
        : "Not Started";
  const submissionStateClass = submissionState === "Evaluated"
    ? "border-amber-500/40 bg-amber-500/20 text-amber-400"
    : submissionState === "Published"
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
      : submissionState === "Archived"
        ? "border-slate-500/30 bg-slate-500/10 text-slate-300"
    : submissionState === "Pending Evaluation"
      ? "border-amber-500/40 bg-amber-500/20 text-amber-400"
      : "border-border bg-surface text-stone-400";
  const submittedAnswers = workstationState.submission;
  const reviewContent = workstationState.content as Record<string, any>;
  const warmUpContent = getReviewStageContent(reviewContent, "warm_up");
  const lessonStageContent = getReviewStageContent(reviewContent, "lesson");
  const listeningContent = getReviewStageContent(reviewContent, "listening");
  const readingContent = getReviewStageContent(reviewContent, "reading");
  const writingContent = getReviewStageContent(reviewContent, "writing");
  const speakingContent = getReviewStageContent(reviewContent, "speaking");
  const warmUpPrompt = getReviewPrompt(
    warmUpContent.prompt?.text,
    ...(warmUpContent.quick_prompts || []).map((item: { text?: string }) => item.text),
    warmUpContent.intro_narrative?.text,
    warmUpContent.quote?.text,
  );
  const reviewStages: InstructorReviewStage[] = [
    { id: "warm_up", title: "Warm-up", prompt: warmUpPrompt, tasks: [] },
    { id: "lesson", title: "Lesson", prompt: lessonStageContent.core_concept?.text, tasks: [] },
    {
      id: "listening",
      title: "Listening",
      referenceText: listeningContent.transcript?.text?.trim() || undefined,
      referenceAudioUrl: listeningContent.audio_url?.trim() || undefined,
      tasks: [],
    },
    {
      id: "reading",
      title: "Reading",
      referenceText: readingContent.article_markdown?.text?.trim()
        || readingContent.mainArticle?.text?.trim()
        || reviewContent.mainArticle?.text?.trim()
        || undefined,
      tasks: [],
    },
    { id: "writing", title: "Writing", prompt: writingContent.prompt?.text, tasks: [] },
    { id: "speaking", title: "Speaking", prompt: speakingContent.scenario?.text, tasks: [] },
  ];
  const reviewReferenceKey = (stageId: InstructorReviewStageId, taskId: string) => JSON.stringify([stageId, taskId]);
  const reviewQuestionText: Record<string, string> = {};
  const reviewQuestionMarkdownText: Record<string, string> = {};
  const reviewTaskTitles: Record<string, string> = {};
  const reviewTaskQuestionPrompts: Record<string, string> = {};
  const reviewTaskInstructions: Record<string, string> = {};
  const reviewEvaluationModes: Record<string, "rubric" | "quick"> = {};
  const writingPrompt = getReviewPrompt(writingContent.prompt?.text);
  const speakingPrompt = getReviewPrompt(
    speakingContent.scenario?.text,
    ...(speakingContent.discussion_points || []).map((point: { text?: string }) => point.text),
  );
  if (warmUpPrompt) reviewQuestionText[reviewReferenceKey("warm_up", "warm_up")] = stripReviewMarkdown(warmUpPrompt);
  if (writingPrompt) reviewQuestionText[reviewReferenceKey("writing", "writingText")] = stripReviewMarkdown(writingPrompt);
  if (speakingPrompt) reviewQuestionText[reviewReferenceKey("speaking", "speaking")] = stripReviewMarkdown(speakingPrompt);
  const reviewModelAnswers: Record<string, string> = {};
  const reviewAutoCheckKeys = new Set<string>();
  const matchingQuestionsById: Record<string, QuizQuestion> = {};
  const reviewTaskNumbers: Record<string, number> = {};
  const reviewReferenceTranscripts: Record<string, string> = {};
  const reviewTaskCounters: Record<InstructorReviewStageId, number> = {
    warm_up: 0,
    lesson: 0,
    listening: 0,
    reading: 0,
    writing: 0,
    speaking: 0,
  };
  const reviewReferenceIds: Record<string, string> = {
    [reviewReferenceKey("warm_up", "warm_up")]: "warm_up",
    [reviewReferenceKey("writing", "writingText")]: "writingText",
    [reviewReferenceKey("speaking", "speaking")]: "speaking",
  };
  const reviewStageForKey: Record<string, InstructorReviewStageId> = {
    [reviewReferenceKey("warm_up", "warm_up")]: "warm_up",
    [reviewReferenceKey("writing", "writingText")]: "writing",
    [reviewReferenceKey("speaking", "speaking")]: "speaking",
  };
  const reviewReferenceKeyFor = (stageId: InstructorReviewStageId, taskId: string) => {
    const scopedKey = reviewReferenceKey(stageId, taskId);
    return reviewStageForKey[scopedKey] ? scopedKey : undefined;
  };
  const reviewFillInBlankGroups: Array<{
    id: string;
    stage: InstructorReviewStageId;
    responseKeys: string[];
    responses: string[];
  }> = [];
  const reviewFillInBlankSubmissionKeys: Record<string, string[]> = {};
  const answeredReviewTaskKeys = new Set<string>();
  const normalizeReviewResponseKey = (key: string) => key.trim().normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const isReviewTranscriptText = (value: unknown): value is string => (
    typeof value === "string"
    && Boolean(value.trim())
    && !/^(?:https?:\/\/|blob:|data:audio\/)/i.test(value.trim())
  );
  const isSpeakingVoiceBlock = (block: ContentBlock) => (
    (block.type === "audio" && block.allowStudentVoiceResponse === true)
    || (block.type !== "audio"
      && (block.hasStudentResponseInput === true || block.studentResponseConfig?.enabled === true)
      && (block.allowStudentVoiceResponse === true
        || block.studentResponseType === "voice"
        || block.studentResponseType === "audio"
        || block.studentResponseConfig?.allowedTypes.includes("audio") === true))
  );
  const reviewTranscripts: Record<string, string> = {};
  const getReviewTranscript = (value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const record = value as Record<string, unknown>;
    const transcript = [record.student_transcript, record.studentTranscript, record.transcription, record.transcript, record.transcribed_text, record.transcribedText]
      .find(isReviewTranscriptText);
    return transcript?.trim();
  };
  for (const transcriptMap of [
    submittedAnswers?.audioTranscripts,
    submittedAnswers?.studentTranscripts,
    submittedAnswers?.transcripts,
  ]) {
    Object.entries(transcriptMap || {}).forEach(([key, transcript]) => {
      if (isReviewTranscriptText(transcript)) reviewTranscripts[key] = transcript.trim();
    });
  }
  const defaultSpeakingTranscript = [
    submittedAnswers?.student_transcript,
    submittedAnswers?.studentTranscript,
    submittedAnswers?.transcription,
    submittedAnswers?.transcript,
  ].find(isReviewTranscriptText);
  if (defaultSpeakingTranscript) reviewTranscripts.speaking = defaultSpeakingTranscript.trim();
  const normalizeReviewStageId = (value: string): InstructorReviewStageId | undefined => {
    const stageAliases: Record<InstructorReviewStageId, string[]> = {
      warm_up: ["warm_up", "warmup", "wu", "introduction", "intro", "stage_1", "step_0"],
      lesson: ["lesson", "les", "core_lesson", "stage_2", "step_1"],
      listening: ["listening", "lis", "stage_3", "step_2"],
      reading: ["reading", "read", "rd", "stage_4", "step_3"],
      writing: ["writing", "wrt", "stage_5", "step_4"],
      speaking: ["speaking", "speak", "spk", "stage_6", "step_5"],
    };
    const stage = reviewStages.find((candidate) => (
      matchesReviewStageAlias(value, stageAliases[candidate.id])
      || normalizeReviewStageLabel(candidate.title) === normalizeReviewStageLabel(value)
    ));
    return stage?.id;
  };
  const reviewStageFromIndex = (index: number) => reviewStages[index]?.id;
  const resolveReviewStage = (
    key: string,
    metadata?: Record<string, unknown>,
    fallbackStage?: InstructorReviewStageId,
  ) => {
    const explicitStageId = metadata?.stage_id ?? metadata?.stageId ?? metadata?.stage ?? metadata?.step;
    if (typeof explicitStageId === "string") {
      const stageId = normalizeReviewStageId(explicitStageId);
      if (stageId) return stageId;
      if (/^\d+$/.test(explicitStageId)) {
        const index = Number(explicitStageId);
        const stage = index === 0 ? reviewStageFromIndex(0) : reviewStageFromIndex(index - 1);
        if (stage) return stage;
      }
    } else if (typeof explicitStageId === "number" && Number.isInteger(explicitStageId)) {
      const stage = reviewStageFromIndex(explicitStageId === 0 ? 0 : explicitStageId - 1);
      if (stage) return stage;
    }
    const stepIndex = metadata?.step_index ?? metadata?.stepIndex ?? metadata?.stageIndex ?? metadata?.stage_index;
    if (typeof stepIndex === "number" && Number.isInteger(stepIndex)) {
      const stage = reviewStageFromIndex(stepIndex);
      if (stage) return stage;
    }
    for (const part of key.split(/[-_:|/.]/)) {
      const stageId = normalizeReviewStageId(part);
      if (stageId) return stageId;
      const stepMatch = part.match(/^(step|stage)_?(\d+)$/i);
      if (stepMatch) {
        const index = Number(stepMatch[2]);
        const stage = stepMatch[1].toLowerCase() === "stage" && index > 0
          ? reviewStageFromIndex(index - 1)
          : reviewStageFromIndex(index);
        if (stage) return stage;
      }
    }
    if (fallbackStage && reviewReferenceKeyFor(fallbackStage, key)) return fallbackStage;
    const normalizedKey = normalizeReviewResponseKey(key);
    const matchingStages = Object.entries(reviewReferenceIds)
      .filter(([, referenceId]) => normalizeReviewResponseKey(referenceId) === normalizedKey)
      .map(([referenceKey]) => reviewStageForKey[referenceKey])
      .filter((stageId, index, stages) => stages.indexOf(stageId) === index);
    if (matchingStages.length === 1) return matchingStages[0];
    return undefined;
  };
  const nextReviewTaskNumber = (stage: InstructorReviewStageId) => ++reviewTaskCounters[stage];
  const addReviewReference = (
    stage: InstructorReviewStageId,
    key: string,
    question: string | undefined,
    answer?: string,
    shouldAutoCheck = Boolean(answer?.trim()),
    taskNumber = nextReviewTaskNumber(stage),
    evaluationMode?: "rubric" | "quick",
  ) => {
    const prompt = getReviewPrompt(question);
    const scopedKey = reviewReferenceKey(stage, key);
    reviewReferenceIds[scopedKey] = key;
    if (prompt) reviewQuestionText[scopedKey] = stripReviewMarkdown(prompt);
    reviewEvaluationModes[scopedKey] = evaluationMode
      || (stage === "listening" || stage === "reading" || shouldAutoCheck ? "quick" : "rubric");
    reviewStageForKey[scopedKey] = stage;
    reviewTaskNumbers[scopedKey] = taskNumber;
    if (answer?.trim()) {
      reviewModelAnswers[scopedKey] = answer;
      if (shouldAutoCheck) reviewAutoCheckKeys.add(scopedKey);
    }
  };
  const resolveReviewExpectedAnswer = (answer: string | undefined, options: string[] = []) => {
    const answerKey = answer?.trim();
    if (!answerKey) return undefined;
    const optionIndex = options.findIndex((option, index) => option.trim() === answerKey
      || String.fromCharCode(65 + index).toLowerCase() === answerKey.toLowerCase()
      || String(index + 1) === answerKey);
    return optionIndex >= 0 ? options[optionIndex] : answerKey;
  };
  const addFillInBlankReference = (
    stage: InstructorReviewStageId,
    key: string,
    text: string,
    acceptableAnswers: string[][],
    taskNumber: number,
  ) => {
    const parsedBlanks = parseFillInBlanks(text, acceptableAnswers.map((answers) => answers[0] || ""));
    const blankCount = Math.max(parsedBlanks.length, acceptableAnswers.length);
    if (!blankCount) return;

    const expectedAnswers = Array.from({ length: blankCount }, (_, index) =>
      acceptableAnswers[index]?.length
        ? acceptableAnswers[index]
        : parsedBlanks[index]?.answer ? [parsedBlanks[index].answer] : [],
    );
    const prompt = normalizeFillInBlankTokens(text, [], false).replace(
      FILL_IN_BLANKS_PATTERN,
      '<span class="inline-block min-w-[4rem] border-b border-current align-baseline">-----</span>',
    );
    const modelAnswer = expectedAnswers.length === 1
      ? expectedAnswers[0].join(" / ")
      : expectedAnswers.map((answers, index) => `Blank ${index + 1}: ${answers.join(" / ")}`).join("\n");
    addReviewReference(stage, key, prompt, modelAnswer || undefined, expectedAnswers.length === 1, taskNumber, "quick");
    reviewQuestionMarkdownText[reviewReferenceKey(stage, key)] = prompt;
    reviewFillInBlankGroups.push({
      id: key,
      stage,
      responseKeys: expectedAnswers.map((_, index) => `${key}-blank-${index}`),
      responses: Array.from({ length: expectedAnswers.length }, () => ""),
    });
  };
  if (!(warmUpContent.blocks || []).length) {
    addReviewReference("warm_up", "warm_up", warmUpPrompt || "Warm-up reflection");
  }
  const speakingVoiceBlocks: ContentBlock[] = ((speakingContent.blocks || []) as ContentBlock[])
    .filter((block) => isSpeakingVoiceBlock(block));
  const speakingReferenceKeys: string[] = speakingVoiceBlocks.map((block) => block.id);
  const findSpeakingReferenceKey = (identifier: string) => {
    const normalizedIdentifier = normalizeReviewResponseKey(identifier);
    const exactMatch = speakingReferenceKeys.find((key) => (
      normalizeReviewResponseKey(key) === normalizedIdentifier
    ));
    if (exactMatch) return exactMatch;

    const voiceTaskNumber = normalizedIdentifier.match(/voice(?:task)?(\d+)$/)?.[1];
    if (!voiceTaskNumber) return undefined;
    const matchingBlock = speakingVoiceBlocks.find((block: ContentBlock) => (
      normalizeReviewResponseKey(block.id).match(/voice(?:task)?(\d+)$/)?.[1] === voiceTaskNumber
    )) || speakingVoiceBlocks[Number(voiceTaskNumber) - 1];
    return matchingBlock && speakingReferenceKeys.find((key) => (
      normalizeReviewResponseKey(key) === normalizeReviewResponseKey(matchingBlock.id)
    ));
  };
  (reviewStages.map((stage) => stage.id)).forEach((step) => {
    (getReviewStageContent(reviewContent, step).blocks || []).forEach((block: ContentBlock) => {
      if (step === "speaking" && !isSpeakingVoiceBlock(block)) return;
      if (step === "speaking" && isSpeakingVoiceBlock(block)) {
        const prompt = getSpeakingBlockPrompt(block);
        addReviewReference(step, block.id, prompt || block.title);
        const scopedKey = reviewReferenceKey(step, block.id);
        if (block.title?.trim()) reviewTaskTitles[scopedKey] = block.title.trim();
        if (prompt) reviewTaskQuestionPrompts[scopedKey] = prompt;
      } else if (block.type === "question") {
        const taskDefinition = block as unknown as { prompt?: string; question?: string };
        const taskNumber = nextReviewTaskNumber(step);
        const expectedAnswer = block.question_type === "open_ended"
          ? block.sample_answer
          : resolveReviewExpectedAnswer(block.correct_answer, block.options);
        addReviewReference(step, block.id, getReviewPrompt(taskDefinition.prompt, taskDefinition.question, block.title), expectedAnswer, block.question_type !== "open_ended", taskNumber);
      } else if (block.type === "quiz") {
        block.questions.forEach((question) => {
          if (question.type === "matching") matchingQuestionsById[question.id] = question;
          const taskNumber = nextReviewTaskNumber(step);
          const taskDefinition = question as typeof question & { title?: string; question?: string };
          const questionText = getQuizQuestionPrompt(taskDefinition);
          const prompt = getReviewPrompt(questionText, taskDefinition.title, taskDefinition.question);
          if (question.type === "matching") {
            const pairs = question.pairs || [];
            addReviewReference(
              step,
              question.id,
              prompt,
              formatMatchingSelections(pairs.map((pair) => pair.right), pairs),
              true,
              taskNumber,
            );
            return;
          }
          if (normalizeQuizQuestionType(question.type, question.question_type) === "fill_in_the_blanks") {
            const mappedAcceptableAnswers = getQuizQuestionAcceptableAnswers(question);
            addFillInBlankReference(step, question.id, questionText, mappedAcceptableAnswers, taskNumber);
          } else {
            const answerKey = question.correct_answer
              || question.correctAnswer
              || question.sample_answer
              || reviewContent.results?.answer_keys?.[step]?.[question.id];
            const correctOptionIndex = question.type === "multiple_choice"
              ? (question.options || []).findIndex((option, index) => {
                const key = (answerKey || "").trim();
                return Boolean(key) && (option.trim() === key
                  || String.fromCharCode(65 + index).toLowerCase() === key.toLowerCase()
                  || String(index + 1) === key);
              })
              : -1;
            addReviewReference(
              step,
              question.id,
              prompt,
              correctOptionIndex >= 0
                ? question.options?.[correctOptionIndex]
                : answerKey,
              question.type !== "short_answer",
              taskNumber,
              question.type === "short_answer" && answerKey ? "quick" : undefined,
            );
          }
        });
      } else if (block.type === "fill-in-the-blanks") {
        const taskNumber = nextReviewTaskNumber(step);
        addFillInBlankReference(step, block.id, block.textWithBlanks, block.acceptableAnswers, taskNumber);
      } else if (block.type === "video" && block.reflection_prompt_text) {
        addReviewReference(step, `${block.id}-reflection`, block.reflection_prompt_text);
      } else if (block.type === "writing") {
        const taskDefinition = block as unknown as { prompt?: string; question?: string };
        addReviewReference(step, block.id, getReviewPrompt(taskDefinition.prompt, taskDefinition.question, block.title));
        if (block.guidance?.trim()) reviewTaskInstructions[reviewReferenceKey(step, block.id)] = block.guidance.trim();
      } else if (block.type === "text" && (block.hasStudentResponseInput === true || block.studentResponseConfig?.enabled === true)) {
        const taskDefinition = block as ContentBlock & { prompt?: string; question?: string; body?: string };
        addReviewReference(step, block.id, getReviewPrompt(taskDefinition.prompt, taskDefinition.question, taskDefinition.body, block.title, reviewStages.find((stage) => stage.id === step)?.prompt));
      } else if (block.type === "audio" && block.allowStudentVoiceResponse) {
        const taskDefinition = block as ContentBlock & { prompt?: string; question?: string };
        addReviewReference(step, block.id, getReviewPrompt(taskDefinition.prompt, taskDefinition.question, block.title, reviewStages.find((stage) => stage.id === step)?.prompt));
        if (block.transcript?.trim()) reviewReferenceTranscripts[reviewReferenceKey(step, block.id)] = block.transcript.trim();
      }
    });
  });
  (listeningContent.questions || []).forEach((question: { id: string; question?: string; prompt?: string; title?: string; options?: string[]; correct_answer?: string }) => {
    const alreadyMapped = Object.keys(reviewTaskNumbers).some((key) => (
      reviewStageForKey[key] === "listening"
      && normalizeReviewResponseKey(reviewReferenceIds[key]) === normalizeReviewResponseKey(question.id)
    ));
    if (!alreadyMapped) {
      addReviewReference(
        "listening",
        question.id,
        getReviewPrompt(question.prompt, question.title, question.question),
        resolveReviewExpectedAnswer(
          question.correct_answer || reviewContent.results?.answer_keys?.listening?.[question.id],
          question.options,
        ),
      );
    }
  });
  (readingContent.analytical_questions || []).forEach((question: { id: string; question?: string; prompt?: string; title?: string; options?: string[]; correct_answer?: string }) => {
    const alreadyMapped = Object.keys(reviewTaskNumbers).some((key) => (
      reviewStageForKey[key] === "reading"
      && normalizeReviewResponseKey(reviewReferenceIds[key]) === normalizeReviewResponseKey(question.id)
    ));
    if (!alreadyMapped) {
      addReviewReference(
        "reading",
        question.id,
        getReviewPrompt(question.prompt, question.title, question.question),
        resolveReviewExpectedAnswer(
          question.correct_answer || reviewContent.results?.answer_keys?.reading?.[question.id],
          question.options,
        ),
      );
    }
  });
  const getDisplayQuestion = (key: string, fallbackStage: InstructorReviewStageId) => {
    const normalizedKey = normalizeReviewResponseKey(key);
    const scopedKey = reviewReferenceKey(fallbackStage, key);
    const matchingMarkdownQuestion = reviewQuestionMarkdownText[scopedKey];
    if (matchingMarkdownQuestion) return matchingMarkdownQuestion;
    const exactQuestion = reviewQuestionText[scopedKey];
    if (exactQuestion) return stripReviewMarkdown(exactQuestion);
    const matchingQuestion = Object.entries(reviewQuestionText).find(([questionKey, question]) => (
      reviewStageForKey[questionKey] === fallbackStage
      && question.trim()
      && normalizeReviewResponseKey(reviewReferenceIds[questionKey] || "") === normalizedKey
    ))?.[1];
    if (matchingQuestion) return stripReviewMarkdown(matchingQuestion);
    const blankMatch = key.match(/-blank-(\d+)$/i);
    if (blankMatch) return `Fill in the blank #${Number(blankMatch[1]) + 1}`;
    const stage = reviewStages.find((candidate) => candidate.id === fallbackStage);
    if (/(?:read|reading|rd|lis|listening|lesson|les|warmup|wu).*q\d+$/i.test(normalizedKey)) {
      return `${stage?.title || "Lesson"} question`;
    }
    return stripReviewMarkdown(/^[0-9a-f-]{32,}$/i.test(key)
      ? stage?.prompt || `${stage?.title || "Lesson"} prompt not provided`
      : key.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()));
  };
  const addReviewAnswer = (
    stageId: InstructorReviewStageId,
    key: string,
    answer: string,
    audioUrl?: string,
    markedIsCorrect?: boolean,
    transcript?: string,
    submissionKey?: string,
  ) => {
    const stage = reviewStages.find((item) => item.id === stageId);
    if (!stage) return;
    const scopedTaskKey = Object.keys(reviewTaskNumbers).find((referenceKey) => (
      reviewStageForKey[referenceKey] === stageId
      && normalizeReviewResponseKey(reviewReferenceIds[referenceKey] || "") === normalizeReviewResponseKey(key)
    ));
    const taskKey = scopedTaskKey ? reviewReferenceIds[scopedTaskKey] : key;
    const taskReferenceKey = reviewReferenceKey(stageId, taskKey);
    const isUrl = /^(?:https?:|blob:|data:audio\/)/i.test(answer.trim());
    const studentTranscript = transcript?.trim()
      || reviewTranscripts[key]
      || reviewTranscripts[taskKey]
      || (stageId === "speaking" ? reviewTranscripts.speaking : undefined);
    const modelAnswer = reviewModelAnswers[taskReferenceKey];
    const normalizedStudentAnswer = normalizeReviewAnswer(answer);
    const isCorrect = answer.trim()
      ? typeof markedIsCorrect === "boolean"
        ? markedIsCorrect
        : modelAnswer && reviewAutoCheckKeys.has(taskReferenceKey)
          ? modelAnswer.split(/[\/|]/).some((candidate) => normalizeReviewAnswer(candidate) === normalizedStudentAnswer)
          : undefined
      : undefined;
    const prompt = getDisplayQuestion(taskKey, stageId);
    const promptIsMarkdown = Boolean(reviewQuestionMarkdownText[taskReferenceKey]);
    const normalizedTaskKey = normalizeReviewResponseKey(taskKey);
    const evaluationMode = reviewEvaluationModes[taskReferenceKey]
      || Object.entries(reviewEvaluationModes).find(([referenceKey]) => (
        reviewStageForKey[referenceKey] === stageId
        && normalizeReviewResponseKey(reviewReferenceIds[referenceKey] || "") === normalizedTaskKey
      ))?.[1]
      || (stageId === "listening" || stageId === "reading" || reviewAutoCheckKeys.has(taskReferenceKey) ? "quick" : "rubric");
    const task = {
      id: taskKey,
      title: reviewTaskTitles[taskReferenceKey] || (promptIsMarkdown ? stripReviewMarkdown(prompt) : prompt),
      prompt,
      promptIsMarkdown,
      lessonBlockId: reviewTaskTitles[taskReferenceKey] ? taskKey : undefined,
      questionPrompt: reviewTaskQuestionPrompts[taskReferenceKey],
      instructions: reviewTaskInstructions[taskReferenceKey],
      evaluationMode,
      studentAnswer: audioUrl || isUrl ? studentTranscript || "Audio response submitted" : answer,
      studentTranscript,
      referenceTranscript: reviewReferenceTranscripts[taskReferenceKey],
      taskNumber: reviewTaskNumbers[taskReferenceKey],
      submissionKeys: submissionKey ? [submissionKey] : undefined,
      modelAnswer,
      isCorrect,
      autoCheck: reviewAutoCheckKeys.has(taskReferenceKey),
      audioUrls: audioUrl || isUrl ? [audioUrl || answer] : undefined,
    };
    const normalizedKey = normalizeReviewResponseKey(taskKey);
    const isWritingTextAlias = stageId === "writing" && normalizedKey === "writingtext";
    if (stageId === "writing" && normalizedStudentAnswer) {
      const responseAliasIndex = stage.tasks.findIndex((existingTask) => {
        const existingAnswer = normalizeReviewAnswer(existingTask.studentAnswer);
        const existingIsWritingTextAlias = normalizeReviewResponseKey(existingTask.id) === "writingtext";
        return existingAnswer === normalizedStudentAnswer
          && (isWritingTextAlias || existingIsWritingTextAlias);
      });
      if (responseAliasIndex >= 0) {
        const existingTask = stage.tasks[responseAliasIndex];
        const existingIsWritingTextAlias = normalizeReviewResponseKey(existingTask.id) === "writingtext";
        if (isWritingTextAlias && !existingIsWritingTextAlias) return;
        if (!isWritingTextAlias && existingIsWritingTextAlias) {
          stage.tasks[responseAliasIndex] = task;
          return;
        }
      }
    }
    const existingTaskIndex = stage.tasks.findIndex((existingTask) => existingTask.id === taskKey
      || (isWritingTextAlias && normalizeReviewResponseKey(existingTask.id) === normalizedKey));
    if (existingTaskIndex >= 0) {
      const existingTask = stage.tasks[existingTaskIndex];
      stage.tasks[existingTaskIndex] = {
        ...existingTask,
        ...task,
        id: existingTask.id,
        questionPrompt: task.questionPrompt ?? existingTask.questionPrompt,
        instructions: task.instructions ?? existingTask.instructions,
        modelAnswer: task.modelAnswer ?? existingTask.modelAnswer,
        studentAnswer: studentTranscript || (audioUrl || isUrl ? existingTask.studentAnswer.trim() || "Audio response submitted" : answer),
        studentTranscript: studentTranscript || existingTask.studentTranscript,
        submissionKeys: [...new Set([...(existingTask.submissionKeys || []), ...(task.submissionKeys || [])])],
        audioUrls: [...new Set([...(existingTask.audioUrls || []), ...(task.audioUrls || [])])],
      };
      return;
    }
    stage.tasks.push(task);
  };
  Object.entries(reviewTaskNumbers)
    .sort(([, firstNumber], [, secondNumber]) => firstNumber - secondNumber)
    .forEach(([referenceKey]) => {
      const stageId = reviewStageForKey[referenceKey];
      if (stageId) addReviewAnswer(stageId, reviewReferenceIds[referenceKey], "");
    });
  if (submittedAnswers?.writingText?.trim()) addReviewAnswer("writing", "writingText", submittedAnswers.writingText);
  const appendAnswers = (answers: Record<string, unknown> | undefined, fallbackStage?: InstructorReviewStageId) => {
    Object.entries(answers || {}).forEach(([key, response]) => {
      if (isSubmissionMetadataKey(key)) return;
      const transcript = getReviewTranscript(response);
      if (transcript) reviewTranscripts[key] = transcript;
      const answer = typeof response === "string"
        ? response
        : response && typeof response === "object" && !Array.isArray(response)
          ? ["answer", "response", "value", "text", "studentAnswer", "student_answer", "selectedOption", "selected_option", "transcript", "studentTranscript", "student_transcript"]
            .map((field) => (response as Record<string, unknown>)[field])
            .find((value): value is string | number | boolean => typeof value === "string" || typeof value === "number" || typeof value === "boolean")
            ?.toString() || transcript
          : typeof response === "number" || typeof response === "boolean"
            ? String(response)
            : Array.isArray(response) ? response.map(String).join("\n") : transcript;
      if (answer === undefined || !answer.trim()) return;
      const metadata = response && typeof response === "object" && !Array.isArray(response)
        ? response as Record<string, unknown>
        : undefined;
      const responseIdentifiers = [
        key,
        ...key.split(/[:|/]/),
        metadata?.questionId,
        metadata?.question_id,
        metadata?.taskId,
        metadata?.task_id,
        metadata?.blockId,
        metadata?.block_id,
        metadata?.id,
      ].filter((identifier): identifier is string => typeof identifier === "string" && Boolean(identifier.trim()));
      const normalizedResponseKeys = responseIdentifiers.map(normalizeReviewResponseKey);
      const stageFromIdentifier = responseIdentifiers
        .map((identifier) => resolveReviewStage(identifier, metadata, fallbackStage))
        .find((stageId): stageId is InstructorReviewStageId => Boolean(stageId));
      const expectedStage = stageFromIdentifier || fallbackStage;
      const matchedReferenceKey = responseIdentifiers
        .map((identifier) => {
          if (expectedStage === "speaking") {
            const speakingTaskKey = findSpeakingReferenceKey(identifier);
            return speakingTaskKey ? reviewReferenceKey("speaking", speakingTaskKey) : undefined;
          }
          return Object.keys(reviewTaskNumbers).find((referenceKey) => (
            (!expectedStage || reviewStageForKey[referenceKey] === expectedStage)
            && normalizeReviewResponseKey(reviewReferenceIds[referenceKey] || "") === normalizeReviewResponseKey(identifier)
          ));
        })
        .find((referenceKey): referenceKey is string => Boolean(referenceKey));
      const resolvedStage = stageFromIdentifier || (matchedReferenceKey ? reviewStageForKey[matchedReferenceKey] : undefined);
      const stage = resolvedStage || fallbackStage || "lesson";
      const fillInBlankGroup = reviewFillInBlankGroups.find((group) => (
        normalizedResponseKeys.includes(normalizeReviewResponseKey(group.id))
        || group.responseKeys.some((responseKey) => normalizedResponseKeys.includes(normalizeReviewResponseKey(responseKey)))
      ));
      if (fillInBlankGroup) {
        reviewFillInBlankSubmissionKeys[fillInBlankGroup.id] = [
          ...new Set([...(reviewFillInBlankSubmissionKeys[fillInBlankGroup.id] || []), key]),
        ];
        if (normalizedResponseKeys.includes(normalizeReviewResponseKey(fillInBlankGroup.id))) {
          const responses = Array.isArray(response)
            ? response.map(String)
            : parseFillInBlankResponses(answer, fillInBlankGroup.responses.length);
          responses.forEach((value, index) => {
            if (value?.trim() && index < fillInBlankGroup.responses.length) fillInBlankGroup.responses[index] = value;
          });
        } else {
          const blankIndex = fillInBlankGroup.responseKeys.findIndex(
            (responseKey) => normalizedResponseKeys.includes(normalizeReviewResponseKey(responseKey)),
          );
          if (blankIndex >= 0) fillInBlankGroup.responses[blankIndex] = answer;
        }
        answeredReviewTaskKeys.add(fillInBlankGroup.id);
        return;
      }
      let taskKey = matchedReferenceKey ? reviewReferenceIds[matchedReferenceKey] : key;
        let submissionKey = matchedReferenceKey
          && taskKey !== key
        ? key
        : undefined;
      let mappedByLessonOrder = false;
      if (matchedReferenceKey) {
        answeredReviewTaskKeys.add(matchedReferenceKey);
      } else if (stage === "lesson") {
        const orderedLessonReferences = Object.keys(reviewTaskNumbers)
          .filter((referenceKey) => reviewStageForKey[referenceKey] === "lesson")
          .sort((first, second) => reviewTaskNumbers[first] - reviewTaskNumbers[second]);
        const nextReference = orderedLessonReferences.find((referenceKey) => !answeredReviewTaskKeys.has(referenceKey));
        if (nextReference) {
          const nextReferenceId = reviewReferenceIds[nextReference];
          const fallbackFillGroup = reviewFillInBlankGroups.find((group) => group.id === nextReferenceId);
          if (fallbackFillGroup) {
            const parsedResponses = Array.isArray(response)
              ? response.map(String)
              : parseFillInBlankResponses(answer, fallbackFillGroup.responses.length);
            if (parsedResponses.length > 1) {
              parsedResponses.forEach((value, index) => {
                if (value?.trim() && index < fallbackFillGroup.responses.length) fallbackFillGroup.responses[index] = value;
              });
            } else {
              const blankIndex = fallbackFillGroup.responses.findIndex((value) => !value.trim());
              if (blankIndex >= 0) fallbackFillGroup.responses[blankIndex] = parsedResponses[0] || answer;
            }
            reviewFillInBlankSubmissionKeys[fallbackFillGroup.id] = [
              ...new Set([...(reviewFillInBlankSubmissionKeys[fallbackFillGroup.id] || []), key]),
            ];
            if (fallbackFillGroup.responses.every((value) => value.trim())) answeredReviewTaskKeys.add(nextReference);
            return;
          }
          taskKey = nextReferenceId;
          submissionKey = key;
          answeredReviewTaskKeys.add(nextReference);
          mappedByLessonOrder = true;
        }
      }
      if (!resolvedStage && !matchedReferenceKey && !mappedByLessonOrder) {
        console.warn("[instructor-evaluation-mapper] Preserving a response with an unknown stage under a fallback stage.", {
          submissionId: reviewSubmissionId,
          responseKey: key,
          fallbackStage: stage,
        });
      }
      const matchingQuestion = matchingQuestionsById[taskKey]
        || Object.entries(matchingQuestionsById).find(([questionId]) => (
          normalizeReviewResponseKey(questionId) === normalizeReviewResponseKey(taskKey)
        ))?.[1];
      const matchingAnswer = matchingQuestion?.type === "matching"
        ? formatMatchingAnswer(answer, matchingQuestion.pairs || [])
        : (() => {
          try {
            const parsed: unknown = JSON.parse(answer);
            if (Array.isArray(parsed)) {
              return parsed.map((value, index) => `${index + 1}. ${String(value)}`).join("\n");
            }
            if (parsed !== null && typeof parsed === "object") {
              return Object.entries(parsed as Record<string, unknown>)
                .map(([label, value]) => `${label} -> ${String(value)}`)
                .join("\n");
            }
          } catch {
            return answer;
          }
          return answer;
        })();
      const matchingExpected = matchingQuestion?.type === "matching"
        ? formatMatchingSelections(
          matchingQuestion.pairs?.map((pair) => pair.right) || [],
          matchingQuestion.pairs || [],
        )
        : undefined;
      addReviewAnswer(
        stage,
        taskKey,
        matchingAnswer,
        undefined,
        matchingExpected === undefined
          ? undefined
          : normalizeReviewAnswer(matchingAnswer) === normalizeReviewAnswer(matchingExpected),
        transcript,
        submissionKey,
      );
    });
  };
  appendAnswers(submittedAnswers?.listeningAnswers, "listening");
  appendAnswers(submittedAnswers?.readingAnswers, "reading");
  appendAnswers(submittedAnswers?.writing_responses, "writing");
  appendAnswers(submittedAnswers?.quizSelections, "lesson");
  appendAnswers(submittedAnswers?.blockResponses, "lesson");
  reviewFillInBlankGroups.forEach((group) => {
    const hasResponses = group.responses.some((response) => response.trim());
    const studentAnswer = hasResponses
      ? group.responses.length === 1
        ? group.responses[0].trim()
        : group.responses.map((response, index) => `Blank ${index + 1}: ${response.trim() || "(no response)"}`).join("\n")
      : "";
    addReviewAnswer(
      group.stage,
      group.id,
      studentAnswer,
      undefined,
      undefined,
      undefined,
      reviewFillInBlankSubmissionKeys[group.id]?.join(", "),
    );
  });
  const assignedSpeakingAudioKeys = new Set<string>();
  Object.entries((submittedAnswers?.audioUploads || {}) as Record<string, unknown>).forEach(([key, upload]) => {
    const uploadRecord = upload && typeof upload === "object" && !Array.isArray(upload)
      ? upload as Record<string, unknown>
      : undefined;
    const url = typeof upload === "string"
      ? upload
      : [uploadRecord?.url, uploadRecord?.audio_url, uploadRecord?.audioUrl].find((candidate): candidate is string => typeof candidate === "string");
    const transcript = getReviewTranscript(upload) || reviewTranscripts[key];
    if (!url?.trim() && !transcript) return;
    const referenceKey = findSpeakingReferenceKey(key);
    const speakingBlock = Boolean(referenceKey);
    const declaredStage = resolveReviewStage(key, uploadRecord);
    const isSpeakingUpload = Boolean(referenceKey || speakingBlock || declaredStage === "speaking" || key === "speaking");
    if (isSpeakingUpload) {
      const taskKey = referenceKey || speakingReferenceKeys.find((candidate) => !assignedSpeakingAudioKeys.has(candidate));
      if (taskKey) {
        assignedSpeakingAudioKeys.add(taskKey);
        addReviewAnswer(
          "speaking",
          taskKey,
          "Audio response submitted",
          url,
          undefined,
          transcript,
          taskKey !== key ? key : undefined,
        );
        return;
      }
      if (speakingReferenceKeys.length) {
        console.warn("[instructor-evaluation-mapper] Ignoring an unmatched Stage 6 audio response.", {
          submissionId: reviewSubmissionId,
          responseKey: key,
        });
        return;
      }
      addReviewAnswer("speaking", key, "Audio response submitted", url, undefined, transcript);
      return;
    }
    const stage = declaredStage || "lesson";
    if (stage === "lesson" && key !== "speaking" && !speakingBlock) {
      console.warn("[instructor-evaluation-mapper] Preserving an audio response with an unknown stage under Lesson.", {
        submissionId: reviewSubmissionId,
        responseKey: key,
      });
    }
    addReviewAnswer(stage, key, url ? "Audio response submitted" : transcript, url, undefined, transcript);
  });
  if (submittedAnswers?.speakingAudioUrl?.trim() && !reviewStages.some((stage) => stage.tasks.some((task) => task.audioUrls?.includes(submittedAnswers.speakingAudioUrl!)))) {
    const firstUnassignedSpeakingTask = speakingReferenceKeys.find((key) => !assignedSpeakingAudioKeys.has(key));
    if (firstUnassignedSpeakingTask) {
      assignedSpeakingAudioKeys.add(firstUnassignedSpeakingTask);
      addReviewAnswer("speaking", firstUnassignedSpeakingTask, "Audio response submitted", submittedAnswers.speakingAudioUrl);
    } else {
      addReviewAnswer("speaking", "speaking", "Audio response submitted", submittedAnswers.speakingAudioUrl);
    }
  }
  reviewStages.forEach((stage) => {
    stage.tasks.sort((first, second) => (first.taskNumber ?? Number.MAX_SAFE_INTEGER) - (second.taskNumber ?? Number.MAX_SAFE_INTEGER));
    if (stage.id === "speaking" && speakingReferenceKeys.length) {
      const validSpeakingTaskKeys = new Set(speakingReferenceKeys.map(normalizeReviewResponseKey));
      stage.tasks = stage.tasks.filter((task) => validSpeakingTaskKeys.has(normalizeReviewResponseKey(task.id)));
    }
    if (stage.id !== "lesson") return;
    const clozeTaskGroups = new Map<string, typeof stage.tasks>();
    stage.tasks.forEach((task) => {
      const sourceKey = task.submissionKeys?.[0] || task.id;
      if (!/(?:fill\s*in\s*the\s*blank|cloze|[-_: ]blank[-_: ]?\d+$)/i.test(`${task.title || ""} ${task.prompt || ""} ${sourceKey}`)) return;
      const clozeSuffix = sourceKey.match(/(?:[-_: ]blank[-_: ]?|#\s*)(\d+)$/i);
      if (!clozeSuffix) return;
      const groupKey = sourceKey.slice(0, clozeSuffix.index ?? 0);
      clozeTaskGroups.set(groupKey, [...(clozeTaskGroups.get(groupKey) || []), task]);
    });
    const mergedTaskIds = new Set<string>();
    clozeTaskGroups.forEach((tasks) => {
      if (tasks.length < 2) return;
      const firstTask = tasks[0];
      const clozeAnswer = (task: typeof firstTask, field: "studentAnswer" | "modelAnswer") => {
        const answer = task[field]?.trim();
        if (!answer) return undefined;
        const titleNumber = task.title?.match(/#\s*(\d+)/)?.[1];
        const keyNumber = task.submissionKeys?.[0]?.match(/(?:[-_: ]blank[-_: ]?|#\s*)(\d+)$/i)?.[1];
        const blankNumber = Number(titleNumber || (keyNumber ? Number(keyNumber) + 1 : 1));
        return `Blank ${blankNumber}: ${answer}`;
      };
      const prompts = tasks.map((task) => (task.prompt || task.title || "").replace(/\bfill in the blank\s*#?\s*\d+\b/i, "").trim());
      const sharedPrompt = prompts.every((prompt) => prompt === prompts[0]) ? prompts[0] : "";
      const mergedTask = {
        ...firstTask,
        title: sharedPrompt || "Fill in the blanks",
        prompt: sharedPrompt || "Fill in the blanks",
        studentAnswer: tasks.map((task) => clozeAnswer(task, "studentAnswer")).filter(Boolean).join("\n"),
        modelAnswer: tasks.map((task) => clozeAnswer(task, "modelAnswer")).filter(Boolean).join("\n"),
        evaluationMode: tasks.some((task) => task.evaluationMode === "quick") ? "quick" as const : firstTask.evaluationMode,
        autoCheck: tasks.every((task) => task.autoCheck === true),
        isCorrect: tasks.every((task) => task.isCorrect !== undefined)
          ? tasks.every((task) => task.isCorrect === true)
          : undefined,
        submissionKeys: [...new Set(tasks.flatMap((task) => task.submissionKeys || []))],
      };
      stage.tasks[stage.tasks.indexOf(firstTask)] = mergedTask;
      tasks.slice(1).forEach((task) => mergedTaskIds.add(task.id));
    });
    if (mergedTaskIds.size) stage.tasks = stage.tasks.filter((task) => !mergedTaskIds.has(task.id));
  });

  const canonicalReviewStages: UnifiedReportStage[] = [];
  if (isV2EvaluationModule) {
    const lesson = createdLessons.find((item) => item.id === reviewSubmissionLessonId);
    const source = lesson || (
      databaseLessonId === reviewSubmissionLessonId
        ? { content: workstationState.content }
        : undefined
    );
    const canonicalTasks: EvaluatableTaskContract[] = buildCanonicalTasksFromLessonV2(source);
    const rawAnswers = canonicalSubmissionAnswers?.submissionId === reviewSubmissionId
      ? canonicalSubmissionAnswers.answers
      : undefined;
    const stagesById = new Map<string, UnifiedReportStage>(
      groupCanonicalTasksByStage(canonicalTasks).map((stage) => [
        stage.id,
        { id: stage.id, title: stage.title, tasks: [] },
      ]),
    );
    for (const task of canonicalTasks) {
      let stage = stagesById.get(task.stageId);
      if (!stage) {
        stage = { id: task.stageId, title: task.stageTitle, tasks: [] };
        stagesById.set(task.stageId, stage);
      }
      const response = resolveCanonicalResponse(rawAnswers, task.taskId, {
        stageId: task.stageId,
        taskType: task.taskType,
        submissionKeys: task.submissionKeys,
        tasks: canonicalTasks,
      });
      const studentAnswer = canonicalResponseText(response, task.matchingPairs);
      const modelAnswer = task.matchingPairs?.length
        ? formatMatchingSelections(task.matchingPairs.map((pair) => pair.right), task.matchingPairs)
        : task.modelAnswer;
      const reportTask: UnifiedReportStage["tasks"][number] = {
        id: task.taskId,
        taskId: task.taskId,
        stageId: task.stageId,
        orderIndex: task.orderIndex,
        taskType: task.taskType,
        title: task.title,
        prompt: task.promptText,
        promptText: task.promptText,
        lessonBlockId: task.taskId,
        questionPrompt: task.promptText,
        referenceTranscript: task.referenceTranscript ?? undefined,
        wordCountRange: task.wordCountRange,
        instructions: task.instructions,
        studentAnswer,
        studentTranscript: response?.transcript,
        audioUrls: response?.audioUrls,
        modelAnswer,
        evaluationMode: task.evaluationMode,
        autoCheck: ["mcq", "true_false_ng", "matching", "cloze"].includes(task.taskType)
          && Boolean(modelAnswer?.trim()),
        submissionKeys: [task.taskId],
      };
      stage.tasks.push(reportTask);
    }
    canonicalReviewStages.push(...stagesById.values());
  }
  const evaluationReviewStages = isV2EvaluationModule ? canonicalReviewStages : reviewStages;

  const previewSteps = [
    ["warm_up", "Warm-up"],
    ["lesson", "Lesson"],
    ["listening", "Listening"],
    ["reading", "Reading"],
    ["writing", "Writing"],
    ["speaking", "Speaking"],
    ["results", "Results"],
  ] as const;
  const previewContent = previewStep==="results" ? undefined : workstationState.content[previewStep as Exclude<typeof previewStep,"results">] as Record<string, any> | undefined;
  const previewBlocks: ContentBlock[] = previewStep==="results" ? [] : Array.isArray(previewContent?.blocks)
    ? (previewContent.blocks as ContentBlock[]).filter((block: ContentBlock) => block.is_active !== false && block.enabled !== false)
    : [];
  const renderPreviewStep = () => {
    if (previewStep==="results") {
      const answerKeys: Record<string,string> = {};
      for (const k of ["warm_up","lesson","listening","reading"] as const) {
        const bs=((workstationState.content[k] as {blocks?:ContentBlock[]}|undefined)?.blocks||[]) as ContentBlock[];
        bs.forEach(b=>{ if(b.type==="question"&&b.correct_answer) answerKeys[b.id]=b.correct_answer; if(b.type==="quiz") (b.questions||[]).forEach(q=>{ const v=q.correct_answer||q.correctAnswer||""; if(v) answerKeys[q.id]=v; }); });
      }
      return (
        <div className="space-y-4">
          <div className="rounded-lg border border-amber-500/40 bg-background p-4 text-sm text-stone-400">Results — correct answers as the student will see after submission.</div>
          {Object.keys(answerKeys).length? Object.entries(answerKeys).map(([id,ans])=><div key={id} className="rounded-lg border border-border bg-background p-3"><p className="text-xs text-stone-500">{id}</p><p className="text-sm text-amber-400">{ans}</p></div>) : <p className="text-xs text-stone-500">No answer keys configured.</p>}
        </div>
      );
    }
    const previewSidebarBlocks = sidebarBlocksByStep[previewStep as keyof SidebarBlocksByStep] || [];
    const sidebarBlocksByMainBlock = mapSidebarBlocksToMainBlocks(previewBlocks, previewSidebarBlocks);
    const stageItems = previewBlocks.map((block: ContentBlock) => {
        const linkedSidebarBlocks = sidebarBlocksByMainBlock.get(block.id) || [];
        const article = (
        <article key={block.id} className="rounded-xl border border-border bg-surface p-5">
          {block.title && <h3 className="mb-3 font-sans text-xl font-semibold text-stone-100">{block.title}</h3>}
          {block.type === "text" && <>
            <MarkdownContent value={block.body || ""} className="text-sm leading-relaxed text-stone-300" />
            {block.modelAudioUrl && block.modelAudioEnabled !== false && (
              <div className="mt-4">
                <CustomAudioPlayer src={block.modelAudioUrl} label={`${block.title || "Model"} audio`} />
              </div>
            )}
            {(block.hasStudentResponseInput === true || block.studentResponseConfig?.enabled === true) && (
              block.studentResponseType === "voice"
                || block.studentResponseType === "audio"
                || (!block.studentResponseType && block.studentResponseConfig?.allowedTypes.includes("audio"))
                ? <div className="mt-4 rounded border border-border bg-background p-3 text-xs text-stone-400">Voice recorder preview</div>
                : <WordCountedTextarea value="" onChange={() => undefined} wordCountConfig={block.wordCountConfig} rows={6} placeholder="Write your response here..." readOnly className="mt-4 min-h-[140px] w-full resize-y rounded border border-border bg-surface p-3 text-sm text-stone-400" ariaLabel="Student response field preview" />
            )}
          </>}
          {block.type === "image" && <ImageBlockRenderer imageUrl={block.imageUrl} title={block.title} caption={block.caption} />}
          {block.type === "audio" && <>{block.audioUrl && <CustomAudioPlayer src={block.audioUrl} label={block.title || "Audio lesson"} playbackRate={block.playbackRate} subtitlesEnabled={block.subtitlesEnabled} subtitlesVtt={block.subtitlesVtt} captionDisplayMode={block.captionDisplayMode} captionMaxWidth={block.captionMaxWidth} captionFontWeight={block.captionFontWeight} captionBackground={block.captionBackground} />}<MediaTranscriptAccordion transcript={block.transcript} isUnlocked={block.transcriptUnlockedByDefault === true} openByDefault={block.transcriptUnlockedByDefault === true} showIntonationNote={isShadowingPractice(block, workstationState.content)} /></>}
          {block.type === "video" && <><InteractiveVideoBlock videoUrl={block.videoUrl} title={block.title || "Lesson video"} playbackRate={block.playbackRate} subtitlesEnabled={block.subtitlesEnabled} subtitlesVtt={block.subtitlesVtt} captionDisplayMode={block.captionDisplayMode} captionMaxWidth={block.captionMaxWidth} captionFontWeight={block.captionFontWeight} captionBackground={block.captionBackground} transcript={block.transcript} />{block.show_reflection_prompt !== false && block.reflection_prompt_text?.trim() && <div className="mt-4 p-0"><p className="text-sm font-semibold text-amber-400">Reflection Question</p><MarkdownContent value={block.reflection_prompt_text.trim()} className="mt-2 text-sm leading-relaxed text-stone-300" /><textarea rows={4} placeholder="Write your reflection here..." readOnly className="mt-3 w-full resize-y rounded border border-border bg-surface p-3 text-sm text-stone-400" aria-label="Reflection question response preview" /></div>}</>}
          {block.type === "resource" && block.resourceUrl && <a href={block.resourceUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded border border-amber-500/40 bg-amber-500/20 p-3 text-sm text-amber-400 hover:border-amber-500/40">Open document{block.description ? `: ${block.description}` : ""}</a>}
          {block.type === "fill-in-the-blanks" && <div className="space-y-3">{block.sectionHeader?.trim() && <MarkdownContent value={block.sectionHeader} className="text-sm leading-relaxed text-stone-300" />}<FillInBlanksMarkdown blockId={block.id} text={block.textWithBlanks} acceptableAnswers={block.acceptableAnswers} wordBank={block.wordBank} caseSensitive={block.caseSensitive} values={{}} readOnly className="text-sm leading-relaxed text-stone-300" /></div>}
          {block.type === "question" && <ExerciseQuestions mode="interactive" questions={[{ id: block.id, type: block.question_type === "open_ended" ? "short_answer" : "multiple_choice", prompt: block.prompt || "", options: block.options, correct_answer: block.correct_answer, sample_answer: block.sample_answer }]} readOnly />}
          {block.type === "quiz" && <ExerciseQuestions mode="interactive" questions={block.questions || []} readOnly />}
          {block.type === "writing" && <WritingBlockRenderer block={block} isPreview showPrompt />}
        </article>
        );
        return {
            id: block.id,
            layoutMode: block.layoutMode || "global",
            main: article,
            sidebar: linkedSidebarBlocks.length > 0 ? (
              <>
                {linkedSidebarBlocks.map((sidebarItem) => <SidebarBlockCard key={sidebarItem.id} {...sidebarItem} />)}
              </>
            ) : undefined,
            fullWidth: isFullWidthWhenSidebarEmpty(block, linkedSidebarBlocks.length),
          };
        });
    return (
      <>
        <StudyRoomStageLayout items={stageItems} />
      {previewBlocks.length === 0 && <p className="rounded-lg border border-dashed border-border p-6 text-sm text-stone-500">This step has no content blocks yet.</p>}
      </>
  );};

  const getLessonMetadata = (lesson: LessonWithVersion) => {
    const content = (lesson.content || {}) as Record<string, any>;
    const tags = normalizeLessonTags(lesson.tags, { ...content, domain: content.domain ?? lesson.subject });
    const hasStoredDomain = Object.prototype.hasOwnProperty.call(lesson.tags || {}, "domain")
      || Object.prototype.hasOwnProperty.call(content, "domain")
      || Object.prototype.hasOwnProperty.call(content, "topicDomain");
    return {
      level: normalizeCefrLevel(lesson.grade || content.level || content.cefrLevel),
      domain: hasStoredDomain ? tags.domain || "General" : lesson.subject || "General",
      theme: String(content.theme || content.lessonTheme || "Open practice"),
      skillFocus: tags.skill_focus || "Integrated skills",
      practiceType: tags.practice_type,
      customTags: tags.custom,
      subtitle: String(content.subtitle || lesson.subtitle || "No subtitle"),
    };
  };
  const getLibraryMetadataTags = (metadata: ReturnType<typeof getLessonMetadata>) => [
    { label: metadata.domain, className: "bg-sky-500/15 text-sky-300" },
    { label: metadata.theme, className: "bg-stone-500/15 text-stone-300" },
    { label: metadata.skillFocus, className: "bg-emerald-500/15 text-emerald-300" },
    ...(metadata.practiceType ? [{ label: metadata.practiceType, className: "bg-rose-500/15 text-rose-300" }] : []),
    ...metadata.customTags.map((tag) => ({ label: tag, className: "bg-stone-500/15 text-stone-300" })),
  ];
  const toggleLibraryMetadata = (lessonId: string) => {
    setExpandedLibraryMetadata((current) => {
      const next = new Set(current);
      if (next.has(lessonId)) next.delete(lessonId);
      else next.add(lessonId);
      return next;
    });
  };
  const archiveFilteredLibraryLessons = createdLessons.filter((lesson) =>
    (lesson.is_archived === true) === (libraryArchiveTab === "archived"),
  );
  const publishedLibraryCount = archiveFilteredLibraryLessons.filter((lesson) => lesson.status === "published").length;
  const draftLibraryCount = archiveFilteredLibraryLessons.filter((lesson) => lesson.status === "draft").length;
  const statusLibraryLessons = archiveFilteredLibraryLessons.filter((lesson) => lesson.status === libraryStatusTab);
  const filteredLibraryLessons = statusLibraryLessons.filter((lesson) => {
    const metadata = getLessonMetadata(lesson);
    const query = librarySearch.trim().toLowerCase();
    return (!query || lesson.title.toLowerCase().includes(query) || metadata.subtitle.toLowerCase().includes(query))
      && (libraryLevel === "all" || metadata.level.toUpperCase() === libraryLevel)
      && (libraryDomain === "all" || metadata.domain === libraryDomain);
  }).sort((first, second) => {
    const firstMetadata = getLessonMetadata(first);
    const secondMetadata = getLessonMetadata(second);
    const firstValue = librarySortBy === "title" ? first.title : firstMetadata[librarySortBy];
    const secondValue = librarySortBy === "title" ? second.title : secondMetadata[librarySortBy];
    return firstValue.localeCompare(secondValue, undefined, { sensitivity: "base" }) || first.title.localeCompare(second.title);
  });
  const libraryDomains = [...new Set(createdLessons.map((lesson) => getLessonMetadata(lesson).domain))].sort();
  const studentInstructorOptions = [...new Set(students
    .map((student) => student.profile.assignedInstructor?.trim())
    .filter((instructor): instructor is string => Boolean(instructor)))].sort((first, second) => first.localeCompare(second));
  const filteredStudentDirectory = students.filter((student) => (studentLevelFilter === "All"
    || normalizeStudentLevel(student.profile.targetLevel || student.profile.level) === studentLevelFilter)
    && (studentInstructorFilter === "All instructors" || student.profile.assignedInstructor?.trim() === studentInstructorFilter));
  const activeResourceType = resourceDraft.type;
  const resourceAccept = activeResourceType === "image"
    ? "image/*"
    : activeResourceType === "video"
      ? "video/*"
      : activeResourceType === "audio"
        ? "audio/*"
        : activeResourceType === "reading"
          ? "application/pdf,.pdf,.doc,.docx,.rtf,.odt"
          : undefined;
  const studyHubTabByResourceType: Record<ResourceEditorType, LearningTab> = {
    note: "notes",
    reading: "reading",
    flashcard: "flashcards",
    quiz: "quizzes",
    audio: "audio",
    video: "video",
    image: "image",
    data_table: "data_table",
    file: "files",
    links: "links",
  };
  const studyHubPreviewResources: StudyHubResource[] = studentResources.map((resource) => ({
    ...resource,
    resource_type: resource.resource_type,
  }));
  const draftPreviewHref = activeResourceType === "links" || activeResourceType === "data_table"
    ? activeResourceType === "data_table" && resourceFile
      ? resourceFilePreviewUrl
      : getResourcePreviewHref(resourceDraft.linkUrl)
    : resourceInputMode === "upload"
      ? activeResourceType === "audio" ? audioFilePreviewUrl : resourceFilePreviewUrl
      : getResourcePreviewHref(resourceDraft.linkUrl);
  const draftResourceHasContent = Boolean(
    editingStudentResourceId
    || resourceDraft.title.trim()
    || resourceDraft.body.trim()
    || resourceDraft.linkUrl.trim()
    || resourceDraft.cards.length
    || draftPreviewHref
    || resourceDraft.question.trim()
    || resourceDraft.answer.trim(),
  );
  const currentDraftStudyHubResource: StudyHubResource | null = draftResourceHasContent ? {
    id: editingStudentResourceId || "resource-draft-preview",
    lesson_id: activeBuilderLessonId || null,
    resource_type: activeResourceType,
    title: resourceDraft.title.trim() || "Untitled resource",
    body: resourceDraft.body.trim() ? resourceBodyHtml || resourceDraft.body : null,
    link_url: draftPreviewHref,
    cards: activeResourceType === "flashcard"
      ? [
        ...resourceDraft.cards,
        ...(resourceDraft.question.trim() && resourceDraft.answer.trim()
          ? [{ front: resourceQuestionHtml || resourceDraft.question, back: resourceAnswerHtml || resourceDraft.answer, explanation: resourceExplanationHtml || resourceDraft.explanation }]
          : []),
      ]
      : undefined,
    question: activeResourceType === "flashcard" ? resourceQuestionHtml || resourceDraft.question : undefined,
    answer: activeResourceType === "flashcard" ? resourceAnswerHtml || resourceDraft.answer : undefined,
    explanation: activeResourceType === "flashcard" ? resourceExplanationHtml || resourceDraft.explanation : undefined,
    media_type: resourceFile ? getSupportedResourceMediaType(resourceFile) || undefined : audioFile ? getSupportedResourceMediaType(audioFile) || undefined : undefined,
    original_filename: resourceFile?.name || audioFile?.name,
  } : null;
  const resourceStudyHubPreviewResources = currentDraftStudyHubResource
    ? [
      ...studyHubPreviewResources.filter((resource) => resource.id !== currentDraftStudyHubResource.id),
      currentDraftStudyHubResource,
    ]
    : studyHubPreviewResources;
  const recentActivities: DashboardActivity[] = [
    ...pendingSubmissions.map((pendingSubmission) => {
      const studentName = students.find((student) =>
        student.id === pendingSubmission.studentId || student.token === pendingSubmission.studentId,
      )?.name || "Student";
      const lessonTitle = createdLessons.find((lesson) => lesson.id === pendingSubmission.lessonId)?.title || "Lesson";
      return {
        id: `submission-${pendingSubmission.id}`,
        type: "Evaluation" as const,
        description: `Review ${lessonTitle} for ${studentName}`,
        timestamp: pendingSubmission.submittedAt ? new Date(pendingSubmission.submittedAt).getTime() : 0,
        actionLabel: "Review",
        onAction: () => void openSubmissionForReview(pendingSubmission.id),
      };
    }),
    ...createdLessons.flatMap((lesson) => {
      const updatedAt = new Date(lesson.updated_at).getTime();
      const createdAt = new Date(lesson.created_at).getTime();
      const timestamp = Number.isFinite(updatedAt) && updatedAt > createdAt ? updatedAt : createdAt;
      if (!Number.isFinite(timestamp) || timestamp <= 0) return [];
      const wasEdited = Number.isFinite(updatedAt) && updatedAt > createdAt;
      return [{
        id: `lesson-${lesson.id}`,
        type: wasEdited ? "Lesson Edit" as const : "Lesson Created" as const,
        description: `${lesson.title} ${wasEdited ? "lesson updated" : "lesson created"}`,
        timestamp,
        actionLabel: "Edit",
        onAction: () => handleEditLesson(lesson),
      }];
    }),
    ...(selectedStudent ? [{
      id: `workspace-${selectedStudent.id}`,
      type: "Active Workspace" as const,
      description: `${selectedStudent.name} workspace open`,
      timestamp: Date.now(),
      actionLabel: "Resume",
      onAction: () => {
        void handleStudentChange(selectedStudent);
        setDirectoryTab("students");
        setActiveTab("directory");
      },
    }] : []),
  ].sort((first, second) => second.timestamp - first.timestamp).slice(0, 5);
  const selectedStudentEvaluationSubmissions = submittedAssignments.filter((submission) =>
    selectedStudent && (submission.studentId === selectedStudent.id || submission.studentId === selectedStudent.token),
  );
  const selectedReviewSubmission = submittedAssignments.find((submission) =>
    submission.id === reviewSubmissionId
    && submission.lessonId === reviewSubmissionLessonId
    && selectedStudent
    && (submission.studentId === selectedStudent.id || submission.studentId === selectedStudent.token),
  ) || null;
  const evaluationSearchTerm = evaluationSearch.trim().toLocaleLowerCase();
  const filteredEvaluationSubmissions = submittedAssignments
    .filter((submission) => evaluationStatusFilter === "all" || submission.evaluationStatus === evaluationStatusFilter)
    .filter((submission) => {
      if (!evaluationSearchTerm) return true;
      const studentName = students.find((student) => student.id === submission.studentId || student.token === submission.studentId)?.name || "";
      const lessonTitle = createdLessons.find((lesson) => lesson.id === submission.lessonId)?.title || "";
      return `${studentName} ${lessonTitle}`.toLocaleLowerCase().includes(evaluationSearchTerm);
    })
    .sort((first, second) => (second.submittedAt || "").localeCompare(first.submittedAt || ""));
  const selectedReviewLesson = selectedReviewSubmission
    ? createdLessons.find((lesson) => lesson.id === selectedReviewSubmission.lessonId)
    : undefined;
  const isLegacyEvaluationSubmission = Boolean(selectedReviewSubmission && !isV2EvaluationModule);

  async function handleAllowResubmissionChange(allowResubmission: boolean) {
    if (!selectedReviewSubmission) return;
    setResubmissionSavingId(selectedReviewSubmission.id);
    setResubmissionError(null);
    try {
      await updateSubmission(selectedReviewSubmission.id, { allow_resubmission: allowResubmission });
      setSubmittedAssignments((current) => current.map((submission) =>
        submission.id === selectedReviewSubmission.id
          ? { ...submission, submission: { ...submission.submission, allowResubmission } }
          : submission,
      ));
    } catch (error) {
      setResubmissionError(error instanceof Error ? error.message : "Unable to update resubmission access.");
    } finally {
      setResubmissionSavingId(null);
    }
  }

  useEffect(() => {
    const blockId = pendingBuilderBlockRef.current;
    if (!blockId) return;
    pendingBuilderBlockRef.current = null;
    window.requestAnimationFrame(() => {
      document.getElementById(`lesson-builder-block-${blockId}`)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
  }, [sidebarStep]);

  if (!isMounted) return null;
  if (accessDenied) return <AccessCard title="Access Denied" message="Your instructor account does not have access to this workspace." />;

  const navigateToBuilderBlock = (step: Exclude<StudyStepId, "results">, blockId: string) => {
    if (sidebarStep === step) {
      window.requestAnimationFrame(() => {
        document.getElementById(`lesson-builder-block-${blockId}`)?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
      return;
    }
    pendingBuilderBlockRef.current = blockId;
    setSidebarStep(step);
  };

  const lessonEditorPanel = (
    <LessonTailorEditor
      key={databaseLessonId || "new-lesson"}
      content={workstationState.content}
      sidebarBlocksByStep={sidebarBlocksByStep}
      activeStepOverride={sidebarStep}
      onActiveStepChange={setSidebarStep}
      hideStageNavigation
      onAddBlockMenuReady={registerAddBlockMenuOpener}
      onChange={(content: StrictStepContent) => setWorkstationState((previous) => ({ ...previous, content }))}
    />
  );
  const lessonBuilderSidebar = (
    <LessonBuilderSidebar
      content={workstationState.content}
      activeStep={sidebarStep}
      onStepChange={setSidebarStep}
      onAddContentBlock={() => addBlockMenuOpenerRef.current()}
      onPreview={() => {
        setIsSplitPreviewOpen(false);
        setIsInlineStudentViewOpen((open) => !open);
      }}
      onPopOut={() => {
        window.open("/instructor/preview", "_blank", "noopener,noreferrer");
      }}
      onSaveChanges={handleSaveDraft}
      onPublish={handleConfirmPublish}
      onUnpublish={handleUnpublish}
      lessonStatus={lessonStatus}
      isPublishing={isPublishing}
      saveStatus={databaseLessonId ? saveIndicator === "saving" ? "Saving" : saveIndicator === "saved" ? "Saved" : saveIndicator === "error" ? "Save failed" : "Ready" : undefined}
      publishStatus={publishStatus || undefined}
      canUnpublish={Boolean(databaseLessonId)}
      collapsed={isBuilderSidebarCollapsed}
      onToggleCollapsed={() => setIsBuilderSidebarCollapsed((collapsed) => !collapsed)}
      onNavigateToBlock={navigateToBuilderBlock}
    />
  );
  const heroBannerPanel = (
    <details className="rounded-xl border border-border bg-surface/60 p-5" open={heroBannerOpen} onToggle={(event) => setHeroBannerOpen(event.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-stone-200">
        <span className="flex min-w-0 items-center gap-2"><Image className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" /><span className="truncate">Hero Banner</span></span>
        <span className="flex shrink-0 items-center gap-3"><span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[10px] font-medium text-amber-300">16:9 · Dynamic Storage</span><ChevronDown className={`h-4 w-4 text-amber-400 transition-transform ${heroBannerOpen ? "rotate-180" : ""}`} aria-hidden="true" /></span>
      </summary>
      <div className="mt-4 border-t border-border pt-4">
        <InstructorBannerManager
          bannerUrl={workstationState.bannerUrl}
          customInput={workstationState.customBannerUrl}
          position={workstationState.bannerPosition}
          dimness={workstationState.bannerDimness}
          embedded
          onUpdateBanner={(bannerUrl) => setWorkstationState((previous) => ({ ...previous, bannerUrl }))}
          onUpdatePosition={(bannerPosition) => setWorkstationState((previous) => ({ ...previous, bannerPosition }))}
          onUpdateDimness={(bannerDimness) => setWorkstationState((previous) => ({ ...previous, bannerDimness }))}
          onUpdateCustomInput={(customBannerUrl) => setWorkstationState((previous) => ({ ...previous, customBannerUrl }))}
          onSaveBanner={handleSaveBanner}
        />
      </div>
    </details>
  );
  const sidebarEditorPanel = (
    <StepSidebarEditorPanel
      sidebarStep={sidebarStep}
      setSidebarStep={setSidebarStep}
      sidebarBlocksByStep={sidebarBlocksByStep}
      setSidebarBlocksByStep={setSidebarBlocksByStep}
      mainBlocks={((workstationState.content[sidebarStep] as { blocks?: ContentBlock[] } | undefined)?.blocks || []) as ContentBlock[]}
    />
  );

  return (
    <div className="min-h-screen w-full bg-background font-sans text-[#e8e7e4]">
      {(persistentSaveError || localDraftError) && (
        <aside
          role="alert"
          aria-live="assertive"
          className="sticky top-0 z-[90] border-b border-amber-300 bg-amber-400 px-4 py-3 text-stone-950 shadow-lg"
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">{persistentSaveError || "Local draft backup needs attention."}</p>
              {localDraftError && <p className="mt-1 text-xs text-stone-900">{localDraftError}</p>}
              {consecutiveSaveFailures > 1 && <p className="mt-1 text-xs text-stone-900">Consecutive save failures: {consecutiveSaveFailures}</p>}
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              {persistentSaveError && (
                <button
                  type="button"
                  onClick={() => reauthenticationOpen ? setReauthenticationOpen(false) : void saveLessonChangesRef.current?.(lessonStatus)}
                  disabled={saveIndicator === "saving"}
                  className="rounded-md border border-stone-950/40 px-3 py-1.5 text-xs font-semibold text-stone-950 hover:bg-stone-950/10 disabled:opacity-50"
                >
                  {reauthenticationOpen ? "Close sign-in" : "Retry Save"}
                </button>
              )}
              {persistentSaveError && !reauthenticationOpen && /session may have expired|unauthori[sz]ed/i.test(persistentSaveError) && (
                <button
                  type="button"
                  onClick={() => {
                    setReauthenticationError(null);
                    setReauthenticationOpen(true);
                  }}
                  className="rounded-md bg-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-200"
                >
                  Re-authenticate
                </button>
              )}
            </div>
          </div>
        </aside>
      )}
      <div className={`mx-auto w-full ${activeTab === "builder" || activeTab === "evaluation" ? "max-w-none px-4 md:px-8" : "max-w-7xl px-4 sm:px-6 lg:px-8"} py-6 md:py-8 ${activeTab === "builder" ? "pb-28" : ""}`}>
        <div className="mb-6 flex items-center">
          <img src="/logo.png" alt="Fluentia" className="h-10 w-auto object-contain" />
        </div>
        <header className="mb-8 flex flex-col justify-between gap-4 border-b border-border pb-4 md:flex-row md:items-center">
          <div>
<span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-400">Fluentia Instructor Studio</span>
<h1 className="mt-2 font-sans text-2xl font-semibold text-[#f1eee8]">Instructor Workstation</h1>
</div>
          {activeTab === "evaluation" && evaluationSubTab === "lessons" && reviewSubmissionId && <button
            type="button"
            onClick={clearEvaluationSelection}
            className="inline-flex items-center gap-2 self-start rounded-md border border-border px-3 py-2 text-xs text-stone-300 transition hover:border-amber-500/40 hover:text-amber-300 md:self-center"
          >
            <ChevronRight className="h-3.5 w-3.5 rotate-180" aria-hidden="true" />
            Back to Submissions Queue
          </button>}
          {activeTab === "builder" && <div className="flex min-w-0 flex-col items-stretch gap-2 md:items-end">
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold ${lessonStatus === "published" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" : "border-amber-500/40 bg-amber-500/20 text-amber-400"}`}><span className={`h-1.5 w-1.5 rounded-full ${lessonStatus === "published" ? "bg-emerald-400" : "bg-amber-500/20"}`} />{lessonStatus === "published" ? "Published" : "Draft"}</span>
              <button
                type="button"
                onClick={handleImportRichModuleDraft}
                disabled={isImportingRichDraft || saveIndicator === "saving" || isPublishing}
                title="Imports drafts/rich-module-draft.json as a new assigned Draft."
                className="rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20 disabled:cursor-wait disabled:opacity-60"
              >
                {isImportingRichDraft ? "Importing draft..." : "Import Rich Module Draft"}
              </button>
              <button type="button" aria-pressed={isSplitPreviewOpen} onClick={() => setIsSplitPreviewOpen((open) => !open)} className={`rounded border px-2.5 py-1.5 text-[11px]  transition ${isSplitPreviewOpen ? "border-amber-500/40 bg-amber-500/20 text-amber-400" : "border-border bg-background text-stone-300 hover:border-amber-500/40 hover:text-stone-100"}`}>Split Preview</button>
              <button type="button" onClick={() => { window.open("/instructor/preview", "fluentia-student-live-preview"); }} className="rounded border border-border bg-background px-2.5 py-1.5 text-[11px]  text-stone-300 transition hover:border-amber-500/40 hover:text-stone-100">Pop-out Preview</button>
              <Tooltip content="Save changes"><button type="button" onClick={handleSaveDraft} className="rounded-md bg-amber-500/20 px-3 py-2 text-xs  text-amber-400 transition hover:bg-amber-500/20">Save Changes</button></Tooltip>
              {lessonStatus === "published" ? <Tooltip content="Remove this lesson from student access"><button type="button" onClick={handleUnpublish} disabled={isPublishing || !databaseLessonId} className="rounded-md border border-border px-3 py-2 text-xs  text-stone-300 transition hover:border-red-400 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-50">Unpublish</button></Tooltip> : <Tooltip content="Publish this lesson for students"><button type="button" onClick={handleConfirmPublish} disabled={isPublishing} className="rounded-md border border-border px-3 py-2 text-xs  text-stone-300 transition hover:border-amber-500/40 hover:text-amber-400 disabled:cursor-wait disabled:opacity-60">Publish</button></Tooltip>}
            </div>
            <div className="flex min-h-5 w-full max-w-xl justify-end gap-3 text-xs" aria-live="polite">
              {richDraftError && <span className="truncate text-red-300" role="alert">{richDraftError}</span>}
              {publishStatus && <span className="truncate text-amber-400">{publishStatus}</span>}
              {databaseLessonId && <span className={saveIndicator === "error" ? "text-red-300" : "text-stone-500"}>{saveIndicator === "saving" ? "Saving" : saveIndicator === "saved" ? "Saved" : saveIndicator === "error" ? "Save failed" : "Ready"}</span>}
            </div>
          </div>}
        </header>

        <div className="sticky top-0 z-30 bg-background">
          <nav className={`border-b border-border bg-background ${activeTab === "builder" && !isInlineStudentViewOpen ? "" : "mb-8"}`} aria-label="Instructor workstation views">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-wrap gap-x-1">
                {([["dashboard", "Dashboard"], ["library", "Lesson Library"], ["builder", "Lesson Builder"], ["tests", "Tests"], ["resource-hub", "Resource Hub"], ["directory", "Directory"], ["membership", "Membership & Wallet"], ["evaluation", "Student Evaluation"]] as const).map(([tab, label]) => <Tooltip key={tab} content={`Open ${label}`}><button type="button" onClick={() => handleWorkspaceTabChange(tab)} className={`whitespace-nowrap border-b-2 px-3 py-3 text-xs  transition sm:px-4 ${activeTab === tab ? "border-amber-500/40 text-amber-400" : "border-transparent text-stone-500 hover:text-stone-200"}`}>{label}</button></Tooltip>)}
              </div>
              <Tooltip content="Display and appearance"><DisplaySettingsControl /></Tooltip>
            </div>
          </nav>
          {activeTab === "builder" && !isInlineStudentViewOpen && <LessonBuilderFormattingToolbar
            editor={lessonToolbarTarget?.editor || null}
            targetLabel={lessonToolbarTarget?.label || null}
            iconTarget={activeLessonIconTarget}
            onIconTargetChange={setActiveLessonIconTarget}
          />}
        </div>

        {activeTab === "membership" && <MembershipWalletPanel />}

        {activeTab === "directory" && (
          <div className="mb-6 flex gap-2 border-b border-border" role="tablist" aria-label="Directory type">
            {(["students", "instructors"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={directoryTab === tab}
                onClick={() => setDirectoryTab(tab)}
                className={`border-b-2 px-4 py-3 text-sm transition ${directoryTab === tab ? "border-amber-500/40 text-amber-400" : "border-transparent text-stone-500 hover:text-stone-200"}`}
              >
                {tab === "students" ? "Students" : "Instructors"}
              </button>
            ))}
          </div>
        )}

        {activeTab === "dashboard" && <section className="space-y-6" aria-label="Instructor dashboard overview">
          <div className="grid items-start gap-4 md:grid-cols-4">
            <button type="button" onClick={() => setActiveTab("evaluation")} className="rounded-xl border border-border bg-surface/60 p-5 text-left transition hover:border-amber-500/40">
<p className="text-[10px] uppercase tracking-[0.14em] text-amber-400">Pending Evaluations</p>
<p className="mt-2 text-2xl  text-stone-100">{pendingSubmissionCount}</p>
<p className="mt-1 text-xs text-stone-500">Student submissions awaiting review</p>
</button>
            <button type="button" onClick={() => handleWorkspaceTabChange("builder")} className="rounded-xl border border-border bg-surface/60 p-5 text-left transition hover:border-amber-500/40">
<p className="text-[10px] uppercase tracking-[0.14em] text-amber-400">Drafts</p>
<p className="mt-2 text-2xl  text-stone-100">{draftLessonCount}</p>
<p className="mt-1 text-xs text-stone-500">Open the lesson builder</p>
</button>
            <button type="button" onClick={() => handleWorkspaceTabChange("builder")} className="rounded-xl border border-border bg-surface/60 p-5 text-left transition hover:border-amber-500/40">
<p className="text-[10px] uppercase tracking-[0.14em] text-amber-400">Published Lessons</p>
<p className="mt-2 text-2xl  text-stone-100">{publishedLessonCount}</p>
<p className="mt-1 text-xs text-stone-500">Open the lesson builder</p>
</button>
            <details open={activeStudentsOpen} onToggle={(event) => setActiveStudentsOpen(event.currentTarget.open)} className="relative self-start rounded-xl border border-border bg-surface/60 text-left transition hover:border-amber-500/40">
              <summary className="flex cursor-pointer list-none items-start justify-between p-5 [&::-webkit-details-marker]:hidden">
                <span>
                  <span className="block text-[10px] uppercase tracking-[0.14em] text-amber-400">Active Students</span>
                  <span className="mt-2 block text-2xl font-semibold text-stone-100">{students.length}</span>
                  <span className="mt-1 block text-xs text-stone-500">Select an active student</span>
                </span>
                <ChevronDown className={`mt-0.5 h-4 w-4 text-amber-400 transition-transform ${activeStudentsOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              </summary>
              <div className="absolute left-0 right-0 top-full z-50 mt-2 rounded-lg border border-border bg-surface p-3 shadow-2xl">
                <label className="sr-only" htmlFor="active-student-selector">Select active student</label>
                <select id="active-student-selector" value={selectedStudentId || ""} onChange={(event) => { const nextStudent = students.find((student) => student.id === event.target.value); if (nextStudent) { void handleStudentChange(nextStudent); setActiveStudentsOpen(false); } }} className="w-full rounded-md border border-border bg-background p-2.5 text-xs text-white [color-scheme:dark]" aria-label="Select active student">
                  <option value="" className="bg-background text-white">{studentsLoading ? "Loading students..." : studentsError ? "Unable to load students" : students.length === 0 ? "No registered students" : "Choose a student"}</option>
                  {students.map((student) => <option key={student.id} value={student.id} className="bg-background text-white">{student.name}</option>)}
                </select>
              </div>
            </details>
          </div>
          <div className="grid items-start gap-6 lg:grid-cols-2">
<div className="h-fit rounded-xl border border-border bg-surface/60 p-5">
          <button
            type="button"
            onClick={() => setIsPendingSubmissionsExpanded((expanded) => !expanded)}
            aria-expanded={isPendingSubmissionsExpanded}
            aria-controls="pending-submissions-list"
            className="flex w-full items-center justify-between gap-4 text-left"
          >
            <span className="min-w-0">
              <h2 className="font-sans text-xl font-semibold text-stone-100">Pending Submissions</h2>
              <span className="mt-1 block text-sm text-stone-400">Submissions are awaiting review.</span>
            </span>
            <span className="flex shrink-0 items-center gap-3">
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300">{pendingSubmissionCount} pending</span>
              <ChevronDown className={`h-4 w-4 text-stone-400 transition-transform ${isPendingSubmissionsExpanded ? "rotate-180" : ""}`} aria-hidden="true" />
            </span>
          </button>
          {pendingSubmissionError && <p role="alert" className="mt-3 text-xs text-red-300">{pendingSubmissionError}</p>}
          {isPendingSubmissionsExpanded && <div id="pending-submissions-list">
          {pendingSubmissionCount === 0 && !pendingSubmissionError && <p className="mt-4 text-sm text-stone-500">No submissions are currently awaiting feedback.</p>}
          {pendingSubmissions.length > 0 && <ul className="mt-4 divide-y divide-border">
            {pendingSubmissions.map((pendingSubmission) => {
              const studentName = students.find((student) => student.id === pendingSubmission.studentId || student.token === pendingSubmission.studentId)?.name || "Student";
              const lessonTitle = createdLessons.find((lesson) => lesson.id === pendingSubmission.lessonId)?.title || "Lesson submission";
    return <li key={pendingSubmission.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-stone-200">{studentName}</p>
        <p className="truncate text-xs text-stone-500">{lessonTitle}</p>
        {pendingSubmission.submittedAt && <p className="mt-1 text-[10px] text-stone-600">{new Date(pendingSubmission.submittedAt).toLocaleString()}</p>}
      </div>
      <button type="button" onClick={() => void openSubmissionForReview(pendingSubmission.id)} disabled={openingSubmissionId !== null} className="shrink-0 rounded-md border border-amber-500/40 px-3 py-2 text-xs text-amber-400 hover:border-amber-500/40 hover:bg-amber-500/20 disabled:cursor-wait disabled:opacity-50">{openingSubmissionId === pendingSubmission.id ? "Loading..." : "Review"}</button>
    </li>;
  })}
</ul>}
</div>}
</div>
<div className="h-fit rounded-xl border border-border bg-surface/60 p-5">
<button
  type="button"
  onClick={() => setIsRecentActivitiesExpanded((expanded) => !expanded)}
  aria-expanded={isRecentActivitiesExpanded}
  aria-controls="recent-activities-list"
  className="flex w-full items-center justify-between gap-4 text-left"
>
  <span className="min-w-0">
    <h2 className="font-sans text-xl font-semibold text-stone-100">Recent Activities</h2>
    <span className="mt-2 block text-sm text-stone-400">Quick access to your recent workspace actions and student reviews.</span>
  </span>
  <span className="flex shrink-0 items-center gap-3">
    <span className="rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium text-stone-300">{recentActivities.length} {recentActivities.length === 1 ? "activity" : "activities"}</span>
    <ChevronDown className={`h-4 w-4 text-stone-400 transition-transform ${isRecentActivitiesExpanded ? "rotate-180" : ""}`} aria-hidden="true" />
  </span>
</button>
{isRecentActivitiesExpanded && <div id="recent-activities-list">
{recentActivities.length > 0 ? (
  <ul className="mt-4 divide-y divide-border">
    {recentActivities.map((activity) => (
      <li key={activity.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
        <div className="min-w-0">
          <span className="inline-flex rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-amber-300">{activity.type}</span>
          <p className="mt-1 truncate text-sm text-stone-200">{activity.description}</p>
          <p className="mt-1 text-[10px] text-stone-500">{formatRelativeActivityTime(activity.timestamp)}</p>
        </div>
        <button type="button" onClick={activity.onAction} className="shrink-0 rounded-md border border-amber-500/40 px-3 py-2 text-xs text-amber-400 transition hover:bg-amber-500/20">{activity.actionLabel}</button>
      </li>
    ))}
  </ul>
) : <p className="mt-4 text-sm text-stone-500">No recent activity yet.</p>}
</div>}
</div>
</div>
          {false && <section className="overflow-visible rounded-xl border border-border bg-surface/60" aria-labelledby="lesson-management-title">
            <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-400">Lesson Management</p>
                <h2 id="lesson-management-title" className="mt-1 font-sans text-xl font-semibold text-stone-100">All Lessons</h2>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-stone-500">{createdLessons.length} lessons</span>
                <button type="button" onClick={startNewLesson} className="rounded-md bg-amber-500/20 px-3 py-2 text-xs  text-amber-400 transition hover:bg-amber-500/20">Create New Lesson</button>
              </div>
            </div>
            <div className="overflow-visible">
              <table className="min-w-[980px] w-full table-fixed text-left text-xs">
                <colgroup>
                  <col className="w-[29%]" />
                  <col className="w-[25%]" />
                  <col className="w-[13%]" />
                  <col className="w-[13%]" />
                  <col className="w-[20%]" />
                </colgroup>
                <thead className="border-b border-border bg-background text-[10px] uppercase tracking-[0.12em] text-stone-500">
                  <tr><th className="px-5 py-3 font-semibold">Lesson</th><th className="px-4 py-3 font-semibold">Assigned Students</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3 font-semibold">Module</th><th className="px-4 py-3 text-right font-semibold">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {createdLessons.map((lesson) => <tr key={lesson.id} onClick={() => handleEditLesson(lesson)} className="cursor-pointer text-stone-300 transition hover:bg-border/30">
                    <td className="min-w-0 px-5 py-4"><button type="button" onClick={() => handleEditLesson(lesson)} className="block min-w-0 max-w-full text-left"><p className="truncate  text-stone-100" title={lesson.title}>{lesson.title}</p><p className="mt-1 truncate text-[11px] text-stone-400" title={lesson.content?.subtitle || lesson.subtitle || "No subtitle"}>{lesson.content?.subtitle || lesson.subtitle || "No subtitle"}</p><p className="mt-1 truncate text-[10px] text-stone-600" title={lesson.content?.slug || lesson.id}>{lesson.content?.slug || lesson.id}</p></button></td>
                    <td className="min-w-0 px-4 py-4 text-stone-300" onClick={(event) => event.stopPropagation()}><div className="flex min-w-0 items-center gap-2">{renderAssignedStudents(lesson)}<Tooltip content="Assign lesson to a student"><select defaultValue="" onChange={(event) => void handleAssignmentChange(lesson, event.target.value)} aria-label={`Assign ${lesson.title} to a student`} className="w-[4.5rem] shrink-0 rounded-md border border-amber-500/40 bg-background px-2 py-1.5 text-[11px] text-white outline-none [color-scheme:dark]"><option value="" className="bg-background text-white">Assign</option><option value="__all_active__" className="bg-background text-white">All active</option>{getAssignedStudentNames(lesson).length > 0 && <option value="__unassign__" className="bg-background text-white">Unassign</option>}{students.map((student) => <option key={student.id} value={student.id} className="bg-background text-white">{student.name}</option>)}</select></Tooltip></div></td>
                    <td className="px-4 py-4"><span className={`rounded-sm border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] ${lesson.status === "published" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" : "border-amber-500/40 bg-amber-500/20 text-amber-400"}`}>{lesson.status === "published" ? "Published" : "Draft"}</span></td>
                    <td className="px-4 py-4 text-stone-300">Module {lesson.content?.moduleNumber || lesson.module_number || 1}</td>
                    <td className="px-4 py-4"><div className="flex items-center justify-end gap-2" onClick={(event) => event.stopPropagation()}>
                      <button type="button" onClick={() => handleEditLesson(lesson)} className="whitespace-nowrap rounded-md border border-amber-500/40 px-3 py-2 text-xs  text-amber-400 hover:bg-amber-500/20 hover:text-amber-400">Edit / Continue</button>
                      <div className="relative">
                        <Tooltip content="More actions"><button type="button" onClick={() => setOpenLessonMenuId((current) => current === lesson.id ? null : lesson.id)} aria-label={`More actions for ${lesson.title}`} aria-expanded={openLessonMenuId === lesson.id} className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-stone-300 hover:border-amber-500/40 hover:text-amber-400"><MoreVertical className="h-4 w-4" /></button></Tooltip>
                        {openLessonMenuId === lesson.id && <div className="absolute right-0 top-full z-50 mt-2 w-36 rounded-md border border-border bg-surface p-1 shadow-xl">
                          <button type="button" onClick={() => { duplicateLesson(lesson); setOpenLessonMenuId(null); }} className="block w-full rounded px-3 py-2 text-left text-xs text-stone-300 hover:bg-border hover:text-stone-100">Duplicate</button>
                          <button type="button" onClick={() => { setLessonPendingDelete(lesson); setOpenLessonMenuId(null); }} className="block w-full rounded px-3 py-2 text-left text-xs text-red-300 hover:bg-red-500/10">Delete</button>
                        </div>}
                      </div>
                    </div></td>
                  </tr>)}
                  {createdLessons.length === 0 && <tr><td colSpan={5} className="px-5 py-10 text-center text-stone-500">No lessons have been created yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>}
        </section>}

        {activeTab === "library" && <section className="space-y-5" aria-labelledby="lesson-library-title">
          <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface/60 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-400">Lesson Management</p><h2 id="lesson-library-title" className="mt-1 font-sans text-2xl font-semibold text-stone-100">Lesson Library</h2><p className="mt-1 text-sm text-stone-500">{filteredLibraryLessons.length} of {statusLibraryLessons.length} {libraryStatusTab} lessons</p></div>
              <Tooltip content="Start a new lesson draft"><button type="button" onClick={startNewLesson} className="rounded-md bg-amber-500/20 px-3 py-2 text-xs  text-amber-400 transition hover:bg-amber-500/20">Create New Lesson</button></Tooltip>
            </div>
            <div className="flex w-fit rounded-lg border border-border bg-background/70 p-1" role="tablist" aria-label="Filter lesson library by status">
              <button
                type="button"
                role="tab"
                aria-selected={libraryStatusTab === "published"}
                onClick={() => setLibraryStatusTab("published")}
                className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs transition ${libraryStatusTab === "published" ? "bg-emerald-500/15 text-emerald-300" : "text-stone-400 hover:text-stone-200"}`}
              >
                <span aria-hidden="true">●</span>Published<span className="rounded-full bg-background/70 px-2 py-0.5 text-[10px]">{publishedLibraryCount}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={libraryStatusTab === "draft"}
                onClick={() => setLibraryStatusTab("draft")}
                className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs transition ${libraryStatusTab === "draft" ? "bg-amber-500/15 text-amber-300" : "text-stone-400 hover:text-stone-200"}`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />Drafts<span className="rounded-full bg-background/70 px-2 py-0.5 text-[10px]">{draftLibraryCount}</span>
              </button>
            </div>
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <label className="relative min-w-0 flex-1"><span className="sr-only">Search lessons</span><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-500" /><input value={librarySearch} onChange={(event) => setLibrarySearch(event.target.value)} placeholder="Search by title or subtitle" className="w-full rounded-md border border-border bg-background py-2.5 pl-9 pr-3 text-xs text-stone-200 outline-none focus:border-amber-500/40" /></label>
              <Tooltip content="Filter lessons by CEFR level"><select value={libraryLevel} onChange={(event) => setLibraryLevel(event.target.value)} aria-label="Filter by level" className="rounded-md border border-border bg-background px-3 py-2.5 text-xs text-white [color-scheme:dark]"><option value="all">All levels</option>{CEFR_LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}</select></Tooltip>
              <Tooltip content="Filter lessons by subject domain"><select value={libraryDomain} onChange={(event) => setLibraryDomain(event.target.value)} aria-label="Filter by domain" className="rounded-md border border-border bg-background px-3 py-2.5 text-xs text-white [color-scheme:dark]"><option value="all">All domains</option>{libraryDomains.map((domain) => <option key={domain} value={domain}>{domain}</option>)}</select></Tooltip>
              <Tooltip content="Choose how matching lessons are sorted"><label><span className="sr-only">Sort lessons</span><select value={librarySortBy} onChange={(event) => setLibrarySortBy(event.target.value as typeof librarySortBy)} aria-label="Sort lessons by tag" className="rounded-md border border-border bg-background px-3 py-2.5 text-xs text-white [color-scheme:dark]"><option value="title">Sort: Title</option><option value="domain">Sort: Domain</option><option value="practiceType">Sort: Practice Type</option><option value="skillFocus">Sort: Skill Focus</option></select></label></Tooltip>
              <div className="flex rounded-md border border-border bg-background p-1" role="group" aria-label="Lesson view mode"><Tooltip content="Show lessons as cards"><button type="button" onClick={() => setLibraryView("grid")} aria-label="Grid view" className={`rounded p-1.5 ${libraryView === "grid" ? "bg-amber-500/20 text-amber-400" : "text-stone-500 hover:text-stone-200"}`}><Grid3X3 className="h-4 w-4" /></button></Tooltip><Tooltip content="Show lessons in a table"><button type="button" onClick={() => setLibraryView("table")} aria-label="Table view" className={`rounded p-1.5 ${libraryView === "table" ? "bg-amber-500/20 text-amber-400" : "text-stone-500 hover:text-stone-200"}`}><List className="h-4 w-4" /></button></Tooltip></div>
            </div>
          </div>
          <section className="space-y-4 rounded-xl border border-border bg-surface/60 p-5" aria-label="Lesson tracks and archive">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-stone-100"><Folder className="h-4 w-4 text-amber-400" />Tracks &amp; Collections</h3>
                <p className="mt-1 text-xs text-stone-500">Group lessons into student-facing collections, rename tracks, and archive lessons you no longer want students to see.</p>
              </div>
              <div className="flex rounded-md border border-border bg-background p-1" role="tablist" aria-label="Show active or archived lessons">
                <button type="button" role="tab" aria-selected={libraryArchiveTab === "active"} onClick={() => setLibraryArchiveTab("active")} className={`rounded px-3 py-1.5 text-xs ${libraryArchiveTab === "active" ? "bg-amber-500/20 text-amber-300" : "text-stone-400"}`}>Active</button>
                <button type="button" role="tab" aria-selected={libraryArchiveTab === "archived"} onClick={() => setLibraryArchiveTab("archived")} className={`rounded px-3 py-1.5 text-xs ${libraryArchiveTab === "archived" ? "bg-amber-500/20 text-amber-300" : "text-stone-400"}`}>Archived ({createdLessons.filter((lesson) => lesson.is_archived).length})</button>
              </div>
            </div>
            <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); void handleCreateTrack(); }}>
              <input value={newTrackName} onChange={(event) => setNewTrackName(event.target.value)} maxLength={120} placeholder="New track name (e.g. Master Track: Learning to Learn)" aria-label="New track name" className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-2 text-xs text-stone-200 outline-none focus:border-amber-500/40" />
              <button type="submit" disabled={!newTrackName.trim()} className="inline-flex items-center justify-center gap-1.5 rounded-md border border-amber-500/40 px-3 py-2 text-xs text-amber-300 disabled:opacity-50"><Plus className="h-3.5 w-3.5" />Create Track</button>
            </form>
            {lessonTracks.length > 0 && <div className="flex flex-wrap gap-2">
              {lessonTracks.map((track) => (
                <div key={track.id} className="flex min-w-0 items-center gap-2 rounded-md border border-border bg-background/70 px-2.5 py-2">
                  {editingTrack?.id === track.id ? (
                    <>
                      <input value={editingTrack.name} onChange={(event) => setEditingTrack({ ...editingTrack, name: event.target.value })} maxLength={120} aria-label={`Rename ${track.name}`} className="w-40 min-w-0 rounded border border-border bg-background px-2 py-1 text-xs text-stone-200" />
                      <button type="button" onClick={() => void handleTrackUpdate(track, { name: editingTrack.name })} className="text-[11px] text-emerald-300">Save</button>
                      <button type="button" onClick={() => setEditingTrack(null)} className="text-[11px] text-stone-400">Cancel</button>
                    </>
                  ) : (
                    <>
                      <span className={`max-w-48 truncate text-xs ${track.is_archived ? "text-stone-500" : "text-stone-200"}`}>{track.name}{track.is_archived ? " (Archived)" : ""}</span>
                      <button type="button" onClick={() => setEditingTrack({ id: track.id, name: track.name })} aria-label={`Rename ${track.name}`} className="text-stone-400 hover:text-amber-300"><Pencil className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => void handleTrackUpdate(track, { is_archived: !track.is_archived })} aria-label={`${track.is_archived ? "Restore" : "Archive"} ${track.name}`} className="text-stone-400 hover:text-amber-300">{track.is_archived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}</button>
                    </>
                  )}
                </div>
              ))}
            </div>}
            {trackError && <p role="alert" className="text-xs text-red-300">{trackError}</p>}
          </section>
          {libraryView === "grid" ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredLibraryLessons.map((lesson) => {
                const metadata = getLessonMetadata(lesson);
                const tags = getLibraryMetadataTags(metadata);
                const assignedStudents = getAssignedStudentRecords(lesson);
                return (
                  <article key={lesson.id} className="flex h-full flex-col rounded-xl border border-border bg-surface/60 p-5 transition hover:border-amber-500/40">
                    <div className="flex items-start justify-between gap-3">
                      <button type="button" onClick={() => handleEditLesson(lesson)} className="min-w-0 text-left">
                        <h3 className="truncate text-stone-100">{lesson.title}</h3>
                        <p className="mt-1 min-h-8 line-clamp-2 text-xs leading-relaxed text-stone-500">{metadata.subtitle}</p>
                      </button>
                      <span className={`shrink-0 rounded-sm border px-2 py-1 text-[10px] font-semibold uppercase ${lesson.status === "published" ? "border-emerald-500/30 text-emerald-300" : "border-amber-500/40 text-amber-400"}`}>{lesson.status}</span>
                    </div>
                    <div className="mt-4">
                      <LessonMetadataDisclosure
                        lessonId={lesson.id}
                        lessonTitle={lesson.title}
                        level={metadata.level}
                        tags={tags}
                        expanded={expandedLibraryMetadata.has(lesson.id)}
                        onToggle={() => toggleLibraryMetadata(lesson.id)}
                      />
                      <button type="button" onClick={() => openQuickTagEditor(lesson)} aria-label={`Edit tags for ${lesson.title}`} className="mt-2 inline-flex items-center gap-1 text-[11px] text-amber-400 hover:text-amber-300">
                        <Pencil className="h-3 w-3" />Edit level & tags
                      </button>
                    </div>
                    <div className="relative mt-auto border-t border-border pt-4" onClick={(event) => event.stopPropagation()}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap gap-1">
                          {assignedStudents.length === 0 ? <span className="text-xs text-stone-500">{isAssignedToAllStudents(lesson) ? "All Students" : "No students assigned"}</span> : assignedStudents.map((student) => (
                            <span key={student.id} title={student.name} aria-label={student.name} className="flex h-7 w-7 items-center justify-center rounded-full border border-amber-500/40 bg-amber-500/20 text-[10px] font-semibold text-amber-400">{student.name.trim().slice(0, 2).toUpperCase()}</span>
                          ))}
                        </div>
                        <button type="button" onClick={() => setAssignmentEditorLessonId((current) => current === lesson.id ? null : lesson.id)} className="rounded-md border border-amber-500/40 px-2.5 py-1.5 text-[11px] text-amber-400">Assign</button>
                      </div>
                      {assignmentEditorLessonId === lesson.id && <div className="absolute left-0 right-0 top-full z-30 mt-2 rounded-lg border border-border bg-surface p-3 shadow-xl">
                        <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-500">Assign students</p>
                        {students.map((student) => <label key={student.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs text-stone-300 hover:bg-border">
                          <input type="checkbox" checked={assignedStudents.some((assignedStudent) => assignedStudent.id === student.id)} onChange={() => void handleAssignmentToggle(lesson, student.id)} className="accent-amber-500" />
                          <span className="min-w-0 flex-1 truncate">{student.name}</span>
                          {assignedStudents.some((assignedStudent) => assignedStudent.id === student.id) && <Check className="h-3.5 w-3.5 text-amber-400" />}
                        </label>)}
                        <button type="button" onClick={() => setAssignmentEditorLessonId(null)} className="mt-2 w-full rounded border border-border px-2 py-1.5 text-[11px] text-stone-400">Done</button>
                      </div>}
                    </div>
                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-[11px] text-stone-500">Module {lesson.content?.moduleNumber || lesson.module_number || 1}</span>
                      <div className="flex items-center gap-2">
                        <select value={lesson.track_id || ""} onChange={(event) => void handleLessonTrackChange(lesson, event.target.value)} aria-label={`Assign ${lesson.title} to a track`} className="max-w-36 rounded-md border border-border bg-background px-2 py-1.5 text-[10px] text-stone-300 [color-scheme:dark]">
                          <option value="">No track</option>
                          {lessonTracks.map((track) => <option key={track.id} value={track.id}>{track.name}{track.is_archived ? " (Archived)" : ""}</option>)}
                        </select>
                        <button type="button" onClick={() => void handleLessonArchiveChange(lesson)} aria-label={`${lesson.is_archived ? "Restore" : "Archive"} ${lesson.title}`} title={lesson.is_archived ? "Restore lesson" : "Archive lesson"} className="rounded-md border border-border p-1.5 text-stone-400 hover:text-amber-300">{lesson.is_archived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}</button>
                        <button type="button" onClick={() => handleEditLesson(lesson)} className="text-xs text-amber-400 hover:text-amber-300">Edit / Continue</button>
                        <Tooltip content="Delete lesson"><button type="button" onClick={() => setLessonPendingDelete(lesson)} aria-label={`Delete ${lesson.title}`} className="flex h-8 w-8 items-center justify-center rounded-md border border-red-500/30 text-red-300 transition hover:bg-red-500/10"><Trash2 className="h-4 w-4" /></button></Tooltip>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="w-full overflow-x-auto rounded-xl border border-border bg-surface/60">
              <table className="min-w-[900px] w-full text-left text-xs">
                <thead className="border-b border-border bg-background text-[10px] uppercase tracking-[0.12em] text-stone-500">
                  <tr><th className="w-2/5 px-5 py-3">Lesson</th><th className="px-4 py-3">Metadata</th><th className="px-4 py-3">Assigned students</th><th className="px-4 py-3">Status</th><th className="min-w-[160px] px-4 py-3 text-right whitespace-nowrap">Action</th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredLibraryLessons.map((lesson) => {
                    const metadata = getLessonMetadata(lesson);
                    const tags = getLibraryMetadataTags(metadata);
                    return (
                      <tr key={lesson.id} className="text-stone-300 hover:bg-border/30">
                        <td className="px-5 py-4 align-middle">
                          <button type="button" onClick={() => handleEditLesson(lesson)} className="block w-full min-w-0 text-left">
                            <p className="line-clamp-2 break-words text-stone-100" title={lesson.title}>{lesson.title}</p>
                            <p className="mt-1 line-clamp-2 break-words text-[11px] text-stone-500" title={metadata.subtitle}>{metadata.subtitle}</p>
                          </button>
                        </td>
                        <td className="px-4 py-4 align-middle">
                          <LessonMetadataDisclosure
                            lessonId={lesson.id}
                            lessonTitle={lesson.title}
                            level={metadata.level}
                            tags={tags}
                            expanded={expandedLibraryMetadata.has(lesson.id)}
                            compact
                            onToggle={() => toggleLibraryMetadata(lesson.id)}
                          />
                        </td>
                        <td className="px-4 py-4 align-middle">{renderAssignedStudents(lesson)}</td>
                        <td className="px-4 py-4 align-middle capitalize">{lesson.status}</td>
                        <td className="min-w-[160px] px-4 py-4 text-right align-middle">
                          <div className="flex items-center justify-end gap-3 whitespace-nowrap">
                            <select value={lesson.track_id || ""} onChange={(event) => void handleLessonTrackChange(lesson, event.target.value)} aria-label={`Assign ${lesson.title} to a track`} className="max-w-36 rounded-md border border-border bg-background px-2 py-1.5 text-[10px] text-stone-300 [color-scheme:dark]">
                              <option value="">No track</option>
                              {lessonTracks.map((track) => <option key={track.id} value={track.id}>{track.name}{track.is_archived ? " (Archived)" : ""}</option>)}
                            </select>
                            <button type="button" onClick={() => void handleLessonArchiveChange(lesson)} aria-label={`${lesson.is_archived ? "Restore" : "Archive"} ${lesson.title}`} title={lesson.is_archived ? "Restore lesson" : "Archive lesson"} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border text-stone-400 hover:text-amber-300">{lesson.is_archived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}</button>
                            <button type="button" onClick={() => openQuickTagEditor(lesson)} className="whitespace-nowrap text-xs text-amber-400">Edit tags</button>
                            <button type="button" onClick={() => handleEditLesson(lesson)} className="whitespace-nowrap text-xs text-amber-400">Edit</button>
                            <Tooltip content="Delete lesson"><button type="button" onClick={() => setLessonPendingDelete(lesson)} aria-label={`Delete ${lesson.title}`} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-red-500/30 text-red-300 hover:bg-red-500/10"><Trash2 className="h-4 w-4" /></button></Tooltip>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {filteredLibraryLessons.length === 0 && (
            <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-stone-500">
              {statusLibraryLessons.length === 0
                ? libraryArchiveTab === "archived"
                  ? `No archived ${libraryStatusTab} lessons found.`
                  : libraryStatusTab === "draft"
                    ? "No draft lessons found. Click 'Create New Lesson' to start one."
                    : "No published lessons found."
                : `No ${libraryStatusTab} lessons match these filters.`}
            </div>
          )}
          {quickTagEditor && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !quickTagSaving) setQuickTagEditor(null); }}><section role="dialog" aria-modal="true" aria-labelledby="quick-tag-editor-title" className="w-full max-w-lg rounded-lg border border-border bg-surface p-5 shadow-2xl"><div className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-400">Lesson metadata</p><h3 id="quick-tag-editor-title" className="mt-1 text-lg font-semibold text-stone-100">Edit level & tags</h3></div><button type="button" aria-label="Close tag editor" disabled={quickTagSaving} onClick={() => setQuickTagEditor(null)} className="rounded border border-border p-1.5 text-stone-400 hover:text-stone-100 disabled:opacity-50"><X className="h-4 w-4" /></button></div><div className="mt-5 grid gap-3 sm:grid-cols-2"><label className="text-xs text-stone-400">CEFR Level<select value={quickTagEditor.level} onChange={(event) => setQuickTagEditor((current) => current ? { ...current, level: event.target.value } : current)} className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-white [color-scheme:dark]">{CEFR_LEVELS.map((level) => <option key={level}>{level}</option>)}</select></label><label className="text-xs text-stone-400">Domain<input value={quickTagEditor.tags.domain} onChange={(event) => setQuickTagEditor((current) => current ? { ...current, tags: { ...current.tags, domain: event.target.value } } : current)} className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200" /></label><label className="text-xs text-stone-400">Skill Focus<input value={quickTagEditor.tags.skill_focus} onChange={(event) => setQuickTagEditor((current) => current ? { ...current, tags: { ...current.tags, skill_focus: event.target.value } } : current)} className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200" /></label><label className="text-xs text-stone-400">Practice Type<input value={quickTagEditor.tags.practice_type} onChange={(event) => setQuickTagEditor((current) => current ? { ...current, tags: { ...current.tags, practice_type: event.target.value } } : current)} className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200" /></label><label className="text-xs text-stone-400 sm:col-span-2">Custom Tags<input value={quickTagEditor.customTagsText} onChange={(event) => setQuickTagEditor((current) => current ? { ...current, customTagsText: event.target.value } : current)} placeholder="Comma-separated custom tags" className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200" /></label></div>{quickTagError && <p role="alert" className="mt-3 text-xs text-red-300">{quickTagError}</p>}<div className="mt-5 flex justify-end gap-2"><button type="button" disabled={quickTagSaving} onClick={() => setQuickTagEditor(null)} className="rounded-md border border-border px-3 py-2 text-xs text-stone-300 disabled:opacity-50">Cancel</button><button type="button" disabled={quickTagSaving} onClick={() => void saveQuickTagEditor()} className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/20 px-3 py-2 text-xs  text-amber-400 disabled:opacity-50">{quickTagSaving ? "Saving..." : <><Check className="h-3.5 w-3.5" />Save tags</>}</button></div></section></div>}
        </section>}

        {activeTab === "directory" && directoryTab === "students" && <section className="w-full min-w-0 space-y-5" aria-labelledby="students-profile-title">
          {profileSaveToast && <div role="status" aria-live="polite" className="fixed right-6 top-6 z-[70] flex items-center gap-2.5 rounded-lg border border-emerald-400/40 bg-[#11251d] px-4 py-3 text-sm font-medium text-emerald-200 shadow-xl"><Check className="h-4 w-4 shrink-0" aria-hidden="true" />{profileSaveToast}</div>}
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-400">Student Directory</p>
              <h2 id="students-profile-title" className="mt-1 font-sans text-2xl font-semibold text-stone-100">Students Profile</h2>
              <p className="mt-1 text-sm text-stone-500">{filteredStudentDirectory.length} of {students.length} students</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs font-medium text-stone-400">
                <span>Level</span>
                <select value={studentLevelFilter} onChange={(event) => setStudentLevelFilter(event.target.value as typeof studentLevelFilter)} className="rounded-md border border-border bg-background px-3 py-2 text-xs text-white [color-scheme:dark]" aria-label="Filter students by level">
                  <option value="All">All levels</option>
                  {STUDENT_CEFR_LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-stone-400">
                <span>Instructor</span>
                <select value={studentInstructorFilter} onChange={(event) => setStudentInstructorFilter(event.target.value)} className="max-w-[15rem] rounded-md border border-border bg-background px-3 py-2 text-xs text-white [color-scheme:dark]" aria-label="Filter students by instructor">
                  <option>All instructors</option>
                  {studentInstructorOptions.map((instructor) => <option key={instructor}>{instructor}</option>)}
                </select>
              </label>
              <button type="button" onClick={() => { setAddStudentError(null); setIsAddStudentOpen(true); }} className="inline-flex h-10 items-center gap-2 rounded-md bg-amber-500/20 px-4 text-xs  text-amber-400 transition hover:bg-amber-500/20">
                <Plus className="h-4 w-4" aria-hidden="true" />Add Student
              </button>
            </div>
          </div>
          {isAddStudentOpen && <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !isAddingStudent) setIsAddStudentOpen(false); }}>
            <section role="dialog" aria-modal="true" aria-labelledby="add-student-title" className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-border bg-[#141a23] p-5 shadow-2xl sm:p-6">
              <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
                <div><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-400">Student Directory</p><h3 id="add-student-title" className="mt-1 text-xl font-semibold text-stone-100">Add Student</h3></div>
                <button type="button" onClick={() => setIsAddStudentOpen(false)} disabled={isAddingStudent} aria-label="Close add student dialog" className="rounded-md p-2 text-stone-400 transition hover:bg-white/5 hover:text-stone-100 disabled:opacity-50"><X className="h-4 w-4" /></button>
              </div>
              <form onSubmit={(event) => void handleCreateStudent(event)} className="mt-5 space-y-5">
                <div className="grid gap-4 md:grid-cols-2">
                  <label className="space-y-1.5 text-xs font-medium text-stone-400">Full Name<input required maxLength={120} value={addStudentDraft.fullName} onChange={(event) => setAddStudentDraft((current) => ({ ...current, fullName: event.target.value }))} className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-stone-200 outline-none focus:border-amber-500/40" /></label>
                  <label className="space-y-1.5 text-xs font-medium text-stone-400">Email<input required type="email" maxLength={254} value={addStudentDraft.email} onChange={(event) => setAddStudentDraft((current) => ({ ...current, email: event.target.value }))} className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-stone-200 outline-none focus:border-amber-500/40" /></label>
                  <label className="space-y-1.5 text-xs font-medium text-stone-400">Current Level<select required value={addStudentDraft.currentLevel} onChange={(event) => setAddStudentDraft((current) => ({ ...current, currentLevel: event.target.value as StudentCefrLevel | "" }))} className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-amber-400 outline-none [color-scheme:dark] focus:border-amber-500/40"><option value="" disabled>Select a level</option>{STUDENT_CEFR_LEVELS.map((level) => <option key={level}>{level}</option>)}</select></label>
                  <label className="space-y-1.5 text-xs font-medium text-stone-400">Assigned Instructor<input value={addStudentDraft.assignedInstructor} onChange={(event) => setAddStudentDraft((current) => ({ ...current, assignedInstructor: event.target.value }))} className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-stone-200 outline-none focus:border-amber-500/40" /></label>
                  <label className="space-y-1.5 text-xs font-medium text-stone-400">Focus Weaknesses<textarea value={addStudentDraft.focusWeaknesses} onChange={(event) => setAddStudentDraft((current) => ({ ...current, focusWeaknesses: event.target.value }))} placeholder="Separate with commas" className="min-h-20 w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-stone-200 outline-none focus:border-amber-500/40" /></label>
                  <label className="space-y-1.5 text-xs font-medium text-stone-400">Core Goal<textarea value={addStudentDraft.coreGoal} onChange={(event) => setAddStudentDraft((current) => ({ ...current, coreGoal: event.target.value }))} className="min-h-20 w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-stone-200 outline-none focus:border-amber-500/40" /></label>
                  <label className="space-y-1.5 text-xs font-medium text-stone-400 md:col-span-2">Dashboard Note<textarea value={addStudentDraft.dashboardNote} onChange={(event) => setAddStudentDraft((current) => ({ ...current, dashboardNote: event.target.value }))} className="min-h-24 w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-stone-200 outline-none focus:border-amber-500/40" /></label>
                </div>
                {addStudentError && <p role="alert" className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{addStudentError}</p>}
                <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:justify-end">
                  <button type="button" onClick={() => setIsAddStudentOpen(false)} disabled={isAddingStudent} className="h-10 rounded-md border border-border px-4 text-xs  text-stone-300 transition hover:bg-white/5 disabled:opacity-50">Cancel</button>
                  <button type="submit" disabled={isAddingStudent} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-amber-500/20 px-4 text-xs  text-amber-400 transition hover:bg-amber-500/20 disabled:cursor-wait disabled:opacity-60">{isAddingStudent ? "Adding..." : "Add Student"}</button>
                </div>
              </form>
            </section>
          </div>}
          {studentsError && <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{studentsError}</p>}
          {studentsLoading ? <p className="py-10 text-center text-sm text-stone-500">Loading student profiles...</p> : filteredStudentDirectory.length > 0 ? <div className="w-full space-y-3">
            {filteredStudentDirectory.map((student) => {
              const isExpanded = expandedStudentIds.has(student.id);
              const level = normalizeStudentLevel(student.profile.targetLevel || student.profile.level);
              const saveMessage = profileSaveMessages[student.id];
              const isSaving = savingProfileStudentId === student.id;
              const isSaved = saveMessage === "Profile saved successfully!";
              const hasSaveError = Boolean(saveMessage) && !isSaved;
              const studentEvaluationArchive = evaluationArchiveEntries
                .filter((entry) => entry.student_id === student.id || entry.student_id === student.token)
                .sort((first, second) => (second.submitted_at || second.archived_at || "").localeCompare(first.submitted_at || first.archived_at || ""));
              return <article key={student.id} className="w-full overflow-hidden rounded-xl border border-border bg-[#141a23] shadow-sm shadow-black/10">
                <button type="button" onClick={() => toggleStudentProfile(student.id)} aria-expanded={isExpanded} aria-controls={`student-profile-${student.id}`} className="flex w-full flex-col gap-3 px-4 py-4 text-left transition-colors hover:bg-white/[0.025] sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <span className="flex w-full min-w-0 flex-col gap-1.5 sm:flex-1">
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="break-words text-sm  text-stone-100">{student.name}</span>
                      <span className={`rounded border px-2 py-0.5 text-[10px]  ${level ? "border-amber-500/40 bg-amber-500/20 text-amber-400" : "border-border text-stone-500"}`}>{level || "Not set"}</span>
                    </span>
                    <span className="break-all text-xs text-stone-400">{student.email || "No email"}</span>
                  </span>
                  <span className="flex w-full shrink-0 items-center justify-between gap-3 sm:w-auto sm:justify-end sm:gap-5">
                    <span className="inline-flex items-center gap-2 text-xs text-stone-400">
                      <span className={`h-2 w-2 rounded-full ${isSaving ? "animate-pulse bg-amber-500/20" : isSaved ? "bg-emerald-400" : hasSaveError ? "bg-rose-400" : "bg-stone-600"}`} />
                      {isSaving ? "Saving" : isSaved ? "Saved" : hasSaveError ? "Needs attention" : "Profile"}
                    </span>
                    <span className="text-right text-[11px] text-stone-500 sm:text-xs">{student.enrolledDate ? `Enrolled ${new Date(student.enrolledDate).toLocaleDateString()}` : "Date unavailable"}</span>
                    <ChevronDown className={`h-4 w-4 text-stone-400 transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`} aria-hidden="true" />
                  </span>
                </button>
                <div id={`student-profile-${student.id}`} aria-hidden={!isExpanded} inert={!isExpanded} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                  <div className="min-h-0 overflow-hidden">
                    <div className="border-t border-border px-4 py-5 sm:px-5">
                      <div className="grid min-w-0 gap-5 md:grid-cols-2 2xl:grid-cols-3">
                        <section className="min-w-0 space-y-4" aria-label={`${student.name} identity and assignment`}>
                          <label className="block space-y-1.5 text-xs font-medium text-stone-400">Email address<input type="email" value={student.email ?? ""} onChange={(event) => updateDirectoryStudentProfile(student.id, { email: event.target.value })} className="h-10 w-full rounded-md border border-border bg-background px-3 text-xs text-stone-200 outline-none focus:border-amber-500/40" /></label>
                          <label className="block space-y-1.5 text-xs font-medium text-stone-400">Current Level<select value={level} onChange={(event) => void handleStudentLevelChange(student, event.target.value as StudentCefrLevel)} className="h-10 w-full rounded-md border border-border bg-background px-3 text-xs text-amber-400 [color-scheme:dark]">{!level && <option value="" disabled>Not set</option>}{STUDENT_CEFR_LEVELS.map((optionLevel) => <option key={optionLevel} value={optionLevel}>{optionLevel}</option>)}</select></label>
                          <label className="block space-y-1.5 text-xs font-medium text-stone-400">Assigned Instructor<input value={student.profile.assignedInstructor || ""} onChange={(event) => updateDirectoryStudentProfile(student.id, { assignedInstructor: event.target.value })} className="h-10 w-full rounded-md border border-border bg-background px-3 text-xs text-stone-200 outline-none focus:border-amber-500/40" /></label>
                        </section>
                        <section className="min-w-0 space-y-4" aria-label={`${student.name} goals and focus`}>
                          <label className="block space-y-1.5 text-xs font-medium text-stone-400">Focus Weaknesses<input value={(student.profile.weaknesses || []).join(", ")} onChange={(event) => updateDirectoryStudentProfile(student.id, { weaknesses: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) })} placeholder="Separate with commas" className="h-10 w-full rounded-md border border-border bg-background px-3 text-xs text-stone-200 outline-none focus:border-amber-500/40" /></label>
                          <label className="block space-y-1.5 text-xs font-medium text-stone-400">Core Goal<textarea value={student.profile.targetGoal || ""} onChange={(event) => updateDirectoryStudentProfile(student.id, { targetGoal: event.target.value })} rows={3} className="min-h-20 w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-xs text-stone-200 outline-none focus:border-amber-500/40" /></label>
                        </section>
                        <section className="min-w-0 space-y-1.5 md:col-span-2 2xl:col-span-1" aria-label={`${student.name} dashboard note`}>
                          <label className="block text-xs font-medium text-stone-400">Dashboard Note</label>
                          <textarea value={student.profile.teacherNotes || ""} onChange={(event) => updateDirectoryStudentProfile(student.id, { teacherNotes: event.target.value })} rows={4} className="student-profile-note h-24 w-full resize-y overflow-x-hidden overflow-y-auto rounded-md border border-border bg-background px-3 py-2 text-xs leading-relaxed text-stone-200 outline-none focus:border-amber-500/40" />
                        </section>
                      </div>
                      <div className="mt-5 flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-h-5 text-xs" role="status" aria-live="polite">
                          {saveMessage && <span className={isSaved ? "text-emerald-300" : "text-rose-300"}>{saveMessage}</span>}
                        </div>
                        <button type="button" onClick={(event) => void handleSaveDirectoryStudent(event, student)} disabled={isSaving} className="inline-flex h-10 items-center justify-center gap-2 self-end rounded-md bg-amber-500/20 px-4 text-xs  text-amber-400 transition hover:bg-amber-500/20 disabled:cursor-wait disabled:opacity-60">
                          {isSaving && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-950/30 border-t-slate-950" aria-hidden="true" />}
                          {isSaving ? "Saving..." : "Save Changes"}
                        </button>
                      </div>
                      <section className="mt-6 border-t border-border pt-5" aria-label={`${student.name} evaluations and archive`}>
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-stone-300">Evaluations &amp; Archive</h3>
                          <span className="text-[11px] text-stone-500">{studentEvaluationArchive.length} published or archived</span>
                        </div>
                        {studentEvaluationArchive.length ? <ul className="divide-y divide-border rounded-lg border border-border bg-background/50">
                          {studentEvaluationArchive.map((entry) => {
                            const averageScore = entry.average_score === null ? null : Number(entry.average_score);
                            const scoreLabel = averageScore !== null && Number.isFinite(averageScore) ? `${averageScore.toFixed(1)} / 100` : "Score unavailable";
                            const statusClass = entry.status === "published"
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              : "border-slate-500/30 bg-slate-500/10 text-slate-300";
                            return <li key={`${entry.assignment_type}-${entry.submission_id}`} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="truncate text-xs font-medium text-stone-200">{entry.assignment_type === "test" ? "Test" : "Lesson"} · {entry.title}</p>
                                  <span className={`rounded-full border px-2 py-0.5 text-[10px] capitalize ${statusClass}`}>{entry.status}</span>
                                </div>
                                <p className="mt-1 text-[11px] text-stone-500">{entry.submitted_at ? new Date(entry.submitted_at).toLocaleDateString() : entry.archived_at ? new Date(entry.archived_at).toLocaleDateString() : "Date unavailable"} · Average {scoreLabel}</p>
                              </div>
                              <button type="button" onClick={() => openEvaluationArchiveEntry(entry)} className="rounded-md border border-amber-500/30 px-3 py-1.5 text-[11px] text-amber-300 transition hover:bg-amber-500/10">Open in Evaluation</button>
                            </li>;
                          })}
                        </ul> : <p className="rounded-lg border border-dashed border-border px-3 py-4 text-xs text-stone-500">No published or archived evaluations.</p>}
                      </section>
                    </div>
                  </div>
                </div>
              </article>;
            })}
          </div> : <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center text-sm text-stone-500">No student profiles match this level.</div>}
        </section>}

        {activeTab === "directory" && directoryTab === "instructors" && <section className="w-full min-w-0 space-y-5" aria-labelledby="instructors-profile-title">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-400">Instructor Directory</p>
              <h2 id="instructors-profile-title" className="mt-1 font-sans text-2xl font-semibold text-stone-100">Instructors Profile</h2>
              <p className="mt-1 text-sm text-stone-500">{instructors.length} instructor{instructors.length === 1 ? "" : "s"}</p>
            </div>
            <button type="button" onClick={() => { setAddInstructorError(null); setIsAddInstructorOpen(true); }} className="inline-flex h-10 items-center gap-2 rounded-md bg-amber-500/20 px-4 text-xs  text-amber-400 transition hover:bg-amber-500/20"><Plus className="h-4 w-4" aria-hidden="true" />Add Instructor</button>
          </div>
          {instructorsError && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">{instructorsError}</p>}
          {instructorsLoading ? <p className="py-10 text-center text-sm text-stone-500">Loading instructor profiles...</p> : instructors.length > 0 ? <div className="w-full space-y-3">
            {instructors.map((instructor) => {
              const isExpanded = expandedInstructorIds.has(instructor.id);
              const isSaving = savingInstructorId === instructor.id;
              const saveMessage = instructorSaveMessages[instructor.id];
              const isSaved = saveMessage === "Instructor profile saved." || saveMessage === "Instructor placed on leave.";
              const updatedLabel = instructor.updatedAt ? `Updated ${new Date(instructor.updatedAt).toLocaleDateString()}` : "Date unavailable";
              return <article key={instructor.id} className="w-full overflow-hidden rounded-xl border border-border bg-[#141a23] shadow-sm shadow-black/10">
                <button type="button" onClick={() => toggleInstructorProfile(instructor.id)} aria-expanded={isExpanded} aria-controls={`instructor-profile-${instructor.id}`} className="flex w-full flex-col gap-3 px-4 py-4 text-left transition-colors hover:bg-white/[0.025] sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <span className="flex w-full min-w-0 flex-col gap-1.5 sm:flex-1">
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="break-words text-sm  text-stone-100">{instructor.name}</span>
                      <span className="max-w-full truncate rounded border border-sky-400/25 bg-sky-400/10 px-2 py-0.5 text-[10px]  text-sky-200">{instructor.specialization || "Specialization not set"}</span>
                    </span>
                    <span className="break-all text-xs text-stone-400">{instructor.email}</span>
                  </span>
                  <span className="flex w-full shrink-0 items-center justify-between gap-3 sm:w-auto sm:justify-end sm:gap-5">
                    <span className={`rounded border px-2 py-1 text-[10px]  uppercase ${instructor.status === "active" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" : "border-amber-500/40 bg-amber-500/20 text-amber-400"}`}>{instructor.status === "active" ? "Active" : "On Leave"}</span>
                    <span className="text-right text-[11px] text-stone-500 sm:text-xs">{updatedLabel}</span>
                    <ChevronDown className={`h-4 w-4 text-stone-400 transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`} aria-hidden="true" />
                  </span>
                </button>
                <div id={`instructor-profile-${instructor.id}`} aria-hidden={!isExpanded} inert={!isExpanded} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                  <div className="min-h-0 overflow-hidden">
                    <div className="border-t border-border px-4 py-5 sm:px-5">
                      <div className="grid min-w-0 gap-5 md:grid-cols-2 2xl:grid-cols-3">
                        <section className="min-w-0 space-y-4" aria-label={`${instructor.name} contact and availability`}>
                          <label className="block space-y-1.5 text-xs font-medium text-stone-400">Email<input type="email" value={instructor.email} onChange={(event) => updateInstructorProfile(instructor.id, { email: event.target.value })} className="h-10 w-full rounded-md border border-border bg-background px-3 text-xs text-stone-200 outline-none focus:border-amber-500/40" /></label>
                          <label className="block space-y-1.5 text-xs font-medium text-stone-400">Specialization / Area of Expertise<input value={instructor.specialization} onChange={(event) => updateInstructorProfile(instructor.id, { specialization: event.target.value })} className="h-10 w-full rounded-md border border-border bg-background px-3 text-xs text-stone-200 outline-none focus:border-amber-500/40" /></label>
                          <label className="block space-y-1.5 text-xs font-medium text-stone-400">Status / Availability<select value={instructor.status} onChange={(event) => updateInstructorProfile(instructor.id, { status: event.target.value as InstructorStatus })} className="h-10 w-full rounded-md border border-border bg-background px-3 text-xs text-stone-200 outline-none [color-scheme:dark] focus:border-amber-500/40"><option value="active">Active</option><option value="on_leave">On Leave</option></select></label>
                        </section>
                        <section className="min-w-0 space-y-4 md:col-span-1 2xl:col-span-2" aria-label={`${instructor.name} capacity and bio`}>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <label className="block space-y-1.5 text-xs font-medium text-stone-400">Max Student Capacity<input type="number" min={1} max={1000} value={instructor.maxStudentCapacity} onChange={(event) => updateInstructorProfile(instructor.id, { maxStudentCapacity: Number(event.target.value) })} className="h-10 w-full rounded-md border border-border bg-background px-3 text-xs text-stone-200 outline-none focus:border-amber-500/40" /></label>
                            <div className="flex items-end pb-2 text-xs text-stone-400">Assigned Students <span className="ml-2 font-semibold text-stone-200">{instructor.assignedCount}</span></div>
                          </div>
                          <label className="block space-y-1.5 text-xs font-medium text-stone-400">Bio / Instructor Note<textarea value={instructor.bio} onChange={(event) => updateInstructorProfile(instructor.id, { bio: event.target.value })} rows={4} className="h-24 w-full resize-y overflow-y-auto rounded-md border border-border bg-background px-3 py-2 text-xs leading-relaxed text-stone-200 outline-none focus:border-amber-500/40" /></label>
                        </section>
                      </div>
                      <div className="mt-5 flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-h-5 text-xs" role="status" aria-live="polite">{saveMessage && <span className={isSaved ? "text-emerald-300" : "text-rose-300"}>{saveMessage}</span>}</div>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {instructor.status === "active" && <button type="button" onClick={(event) => void handleDeactivateInstructor(event, instructor)} disabled={isSaving} className="h-10 rounded-md border border-rose-400/30 px-3 text-xs  text-rose-300 transition hover:bg-rose-400/10 disabled:opacity-50">Deactivate</button>}
                          <button type="button" onClick={(event) => void handleSaveInstructor(event, instructor)} disabled={isSaving} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-amber-500/20 px-4 text-xs  text-amber-400 transition hover:bg-amber-500/20 disabled:cursor-wait disabled:opacity-60">{isSaving && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-950/30 border-t-slate-950" aria-hidden="true" />}{isSaving ? "Saving..." : "Save Changes"}</button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </article>;
            })}
          </div> : <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center text-sm text-stone-500">No instructor profiles are available.</div>}

          {isAddInstructorOpen && <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !isAddingInstructor) setIsAddInstructorOpen(false); }}>
            <section role="dialog" aria-modal="true" aria-labelledby="add-instructor-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-[#141a23] p-5 shadow-2xl sm:p-6">
              <div className="flex items-start justify-between gap-4 border-b border-border pb-4"><div><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-400">Instructor Directory</p><h3 id="add-instructor-title" className="mt-1 text-xl font-semibold text-stone-100">Add Instructor</h3></div><button type="button" onClick={() => setIsAddInstructorOpen(false)} disabled={isAddingInstructor} aria-label="Close add instructor dialog" className="rounded-md p-2 text-stone-400 transition hover:bg-white/5 hover:text-stone-100 disabled:opacity-50"><X className="h-4 w-4" /></button></div>
              <form onSubmit={(event) => void handleCreateInstructor(event)} className="mt-5 space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block space-y-1.5 text-xs font-medium text-stone-400">Full Name<input required maxLength={120} value={addInstructorDraft.fullName} onChange={(event) => setAddInstructorDraft((current) => ({ ...current, fullName: event.target.value }))} className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-stone-200 outline-none focus:border-amber-500/40" /></label>
                  <label className="block space-y-1.5 text-xs font-medium text-stone-400">Email<input required type="email" maxLength={254} value={addInstructorDraft.email} onChange={(event) => setAddInstructorDraft((current) => ({ ...current, email: event.target.value }))} className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-stone-200 outline-none focus:border-amber-500/40" /></label>
                  <label className="block space-y-1.5 text-xs font-medium text-stone-400">Specialization<input value={addInstructorDraft.specialization} onChange={(event) => setAddInstructorDraft((current) => ({ ...current, specialization: event.target.value }))} className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-stone-200 outline-none focus:border-amber-500/40" /></label>
                  <label className="block space-y-1.5 text-xs font-medium text-stone-400">Status<select value={addInstructorDraft.status} onChange={(event) => setAddInstructorDraft((current) => ({ ...current, status: event.target.value as InstructorStatus }))} className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-stone-200 outline-none [color-scheme:dark] focus:border-amber-500/40"><option value="active">Active</option><option value="on_leave">On Leave</option></select></label>
                  <label className="block space-y-1.5 text-xs font-medium text-stone-400 sm:col-span-2">Bio<textarea value={addInstructorDraft.bio} onChange={(event) => setAddInstructorDraft((current) => ({ ...current, bio: event.target.value }))} rows={4} className="h-24 w-full resize-y overflow-y-auto rounded-md border border-border bg-background px-3 py-2 text-sm text-stone-200 outline-none focus:border-amber-500/40" /></label>
                </div>
                {addInstructorError && <p role="alert" className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{addInstructorError}</p>}
                <div className="flex flex-col-reverse gap-3 border-t border-border pt-4 sm:flex-row sm:justify-end"><button type="button" onClick={() => setIsAddInstructorOpen(false)} disabled={isAddingInstructor} className="h-10 rounded-md border border-border px-4 text-xs  text-stone-300 transition hover:bg-white/5 disabled:opacity-50">Cancel</button><button type="submit" disabled={isAddingInstructor} className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-amber-500/20 px-4 text-xs  text-amber-400 transition hover:bg-amber-500/20 disabled:cursor-wait disabled:opacity-60">{isAddingInstructor ? "Adding..." : "Add Instructor"}</button></div>
              </form>
            </section>
          </div>}
        </section>}

        {activeTab === "resources" && (() => {
          const flashcards = collectStudentFlashcards(studentResources);
          const currentFlashcard = flashcards[flashcardIndex] || null;
          const selectedResourceLesson = createdLessons.find((lesson) => lesson.id === resourceLessonId);
          const lessonPoolResources = Array.isArray(selectedResourceLesson?.content?.lessonResources)
            ? selectedResourceLesson.content.lessonResources as LessonResource[]
            : [];
          return (
            <section className="mx-auto w-full min-w-0 max-w-6xl space-y-6" aria-label="Student resources panel">
              <div className="rounded-2xl border border-border bg-surface/60 p-5">
                <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-400">Student Materials</p>
                    <h2 className="mt-1 font-sans text-2xl font-semibold text-stone-100">Resources</h2>
                  </div>
                  <label className="flex flex-col gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-stone-400">
                    <span>Student</span>
                    <select
                      value={selectedStudentId || ""}
                      onChange={(event) => {
                        const student = students.find((item) => item.id === event.target.value);
                        if (student) {
                          setResourceLessonId(null);
                          setSelectedStudentId(student.id);
                        }
                      }}
                      className="min-w-[220px] rounded-md border border-border bg-background px-3 py-2 text-xs font-medium normal-case tracking-normal text-white outline-none [color-scheme:dark]"
                    >
                      <option value="">Select a student</option>
                      {students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-2 text-[11px] font-medium uppercase tracking-[0.12em] text-stone-400">
                    <span>Lesson</span>
                    <select
                      value={resourceLessonId || ""}
                      onChange={(event) => setResourceLessonId(event.target.value || null)}
                      disabled={createdLessons.length === 0}
                      className="min-w-[220px] rounded-md border border-border bg-background px-3 py-2 text-xs font-medium normal-case tracking-normal text-white outline-none [color-scheme:dark] disabled:opacity-50"
                    >
                      <option value="">Select a lesson</option>
                      {createdLessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}
                    </select>
                  </label>
                </div>
              </div>

              {selectedStudent && resourceLessonId && (
                <section className="rounded-xl border border-border bg-surface/60 p-4" aria-label="Lesson resource assignment override">
                  <h3 className="text-sm font-semibold text-stone-100">Lesson resource defaults for {selectedStudent.name}</h3>
                  <p className="mt-1 text-xs text-stone-500">Choose which resources from the lesson pool appear in this student’s study room. Changes here do not modify the lesson template.</p>
                  {studentLessonResourceError && <p role="alert" className="mt-2 text-xs text-red-300">Resource assignments could not be loaded or saved: {studentLessonResourceError}</p>}
                  {lessonPoolResources.length === 0
                    ? <p className="mt-3 rounded-md border border-dashed border-border p-3 text-xs text-stone-500">This lesson has no resources in its default pool.</p>
                    : <ul className="mt-3 divide-y divide-border rounded-md border border-border">
                      {lessonPoolResources.map((resource) => (
                        <li key={resource.id} className="flex items-center gap-3 px-3 py-2.5">
                          <input
                            type="checkbox"
                            checked={studentLessonResourceIds.includes(resource.id)}
                            disabled={savingStudentLessonResourceId === resource.id}
                            onChange={(event) => void toggleStudentLessonResource(resource, event.target.checked)}
                            className="accent-amber-500"
                            aria-label={`Include ${resource.title} for ${selectedStudent.name}`}
                          />
                          <span className="min-w-0 flex-1 truncate text-xs text-stone-300">{resource.title}</span>
                          <span className="text-[10px] text-stone-500">{resource.type}</span>
                        </li>
                      ))}
                    </ul>}
                  <div className="mt-4">
                    <h4 className="text-xs font-semibold text-stone-200">Custom resources for this student</h4>
                    <p className="mt-1 text-[11px] text-stone-500">These assignment-only resources do not affect the lesson pool. Add more using the student resource form below.</p>
                    {studentLessonCustomResources.length > 0 ? (
                      <ul className="mt-2 divide-y divide-border rounded-md border border-border">
                        {studentLessonCustomResources.map(({ source_resource_id, resource }) => (
                          <li key={source_resource_id} className="flex items-center gap-3 px-3 py-2.5">
                            <span className="min-w-0 flex-1 truncate text-xs text-stone-300">
                              {typeof resource.title === "string" ? resource.title : "Custom resource"}
                            </span>
                            <span className="text-[10px] text-stone-500">{typeof resource.type === "string" ? resource.type : "resource"}</span>
                            <button
                              type="button"
                              onClick={() => void deleteStudentLessonCustomResource(source_resource_id)}
                              className="text-[11px] text-rose-300 transition hover:text-rose-200"
                              aria-label={`Remove ${typeof resource.title === "string" ? resource.title : "custom resource"} from ${selectedStudent.name}`}
                            >
                              Remove
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="mt-2 text-[11px] text-stone-500">No custom resources assigned to this student.</p>}
                  </div>
                </section>
              )}

              <div className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(280px,0.85fr)_minmax(0,1.35fr)]">
                <div className="w-full min-w-0 rounded-2xl border border-border bg-surface/60 p-5">
                  <div className="mb-4 flex flex-wrap gap-2">
                    {([['note', 'Notes'], ['reading', 'Reading'], ['flashcard', 'Flashcards'], ['quiz', 'Quiz'], ['audio', 'Audio'], ['data_table', 'Data Table'], ['links', 'Links']] as const).map(([type, label]) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setResourceDraft((previous) => ({ ...previous, type }))}
                        className={`rounded-full border px-3 py-1.5 text-[11px]  transition ${resourceDraft.type === type ? 'border-amber-500/40 bg-amber-500/20 text-amber-400' : 'border-border text-stone-400 hover:text-stone-200'}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-3">
                    <label className="block text-xs text-stone-400">
                      {resourceDraft.type === "links" ? "Link Title" : "Title"}
                      <input
                        value={resourceDraft.title}
                        onChange={(event) => setResourceDraft((previous) => ({ ...previous, title: event.target.value }))}
                        placeholder={resourceDraft.type === "audio" ? "Podcast / Deep Dive Audio" : resourceDraft.type === "data_table" ? "Lesson 3: Core Summary Matrix" : "Vocabulary set / reading summary / quiz idea"}
                        className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200 outline-none focus:border-amber-500/40"
                      />
                    </label>

                    {resourceDraft.type === "links" && (
                      <label className="block text-xs text-stone-400">
                        URL
                        <input
                          type="url"
                          value={resourceDraft.linkUrl}
                          onChange={(event) => setResourceDraft((previous) => ({ ...previous, linkUrl: event.target.value }))}
                          placeholder="https://..."
                          className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200 outline-none focus:border-amber-500/40"
                        />
                      </label>
                    )}

                    {resourceDraft.type === "reading" && (
                      <>
                        <label className="block text-xs text-stone-400">
                          Reading link or file
                          <input
                            value={resourceDraft.linkUrl}
                            onChange={(event) => setResourceDraft((previous) => ({ ...previous, linkUrl: event.target.value }))}
                            placeholder="https://… or PDF file name"
                            className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200 outline-none focus:border-amber-500/40"
                          />
                        </label>
                        <label className="block text-xs text-stone-400">
                          Reading notes
                          <TiptapEditor
                            value={resourceDraft.body}
                            onChange={(body) => setResourceDraft((previous) => ({ ...previous, body }))}
                            onHtmlChange={setResourceBodyHtml}
                            placeholder="Add a short introduction or reading notes."
                            ariaLabel="Reading notes"
                          />
                        </label>
                      </>
                    )}

                    {resourceDraft.type === "audio" && (
                      <>
                        <label className="block text-xs text-stone-400">
                          Audio file URL
                          <input
                            type="url"
                            value={resourceDraft.linkUrl}
                            onChange={(event) => setResourceDraft((previous) => ({ ...previous, linkUrl: event.target.value }))}
                            placeholder="https://…"
                            className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200 outline-none focus:border-amber-500/40"
                          />
                        </label>
                        <label className="block text-xs text-stone-400">
                          Or upload an audio file
                          <input
                            type="file"
                            accept="audio/*"
                            onChange={(event) => setAudioFile(event.target.files?.[0] || null)}
                            className="mt-1 block w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-300 file:mr-3 file:rounded file:border-0 file:bg-amber-500/20 file:px-3 file:py-1.5 file:text-xs file: file:text-amber-400"
                          />
                        </label>
                        <label className="block text-xs text-stone-400">
                          Optional description / transcript notes
                          <TiptapEditor
                            value={resourceDraft.body}
                            onChange={(body) => setResourceDraft((previous) => ({ ...previous, body }))}
                            onHtmlChange={setResourceBodyHtml}
                            placeholder="Add context or transcript notes for the student."
                            ariaLabel="Optional audio description and transcript notes"
                          />
                        </label>
                      </>
                    )}

                    {resourceDraft.type === "data_table" && (
                      <>
                        <label className="block text-xs text-stone-400">
                          Attach File / CSV / Data Source (URL)
                          <input
                            type="url"
                            value={resourceDraft.linkUrl}
                            onChange={(event) => setResourceDraft((previous) => ({ ...previous, linkUrl: event.target.value }))}
                            placeholder="https://..."
                            className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200 outline-none focus:border-amber-500/40"
                          />
                        </label>
                        <label className="block text-xs text-stone-400">
                          Attach File / CSV / Data Source (upload)
                          <input
                            type="file"
                            accept=".csv,.txt,.pdf,.doc,.docx,.rtf,.odt"
                            onChange={(event) => handleResourceFileSelection(event.target.files?.[0])}
                            className="mt-1 block w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-300 file:mr-3 file:rounded file:border-0 file:bg-amber-500/20 file:px-3 file:py-1.5 file:text-xs file:text-amber-400"
                          />
                          {(resourceFile || (editingStudentResourceId && studentResources.find((resource) => resource.id === editingStudentResourceId)?.original_filename)) && (
                            <span className="mt-1 block truncate text-[11px] text-stone-500">
                              {resourceFile?.name || studentResources.find((resource) => resource.id === editingStudentResourceId)?.original_filename}
                            </span>
                          )}
                        </label>
                        <label className="block text-xs text-stone-400">
                          Data table content
                          <TiptapEditor
                            value={resourceDraft.body}
                            onChange={(body) => setResourceDraft((previous) => ({ ...previous, body }))}
                            onHtmlChange={setResourceBodyHtml}
                            placeholder="Write content or insert a table with the toolbar."
                            ariaLabel="Data table content"
                          />
                        </label>
                      </>
                    )}

                    {(resourceDraft.type === "note" || resourceDraft.type === "quiz") && (
                      <label className="block text-xs text-stone-400">
                        {resourceDraft.type === "quiz" ? "Practice prompt" : "Notes"}
                        <TiptapEditor
                          value={resourceDraft.body}
                          onChange={(body) => setResourceDraft((previous) => ({ ...previous, body }))}
                          onHtmlChange={setResourceBodyHtml}
                          placeholder={resourceDraft.type === "quiz" ? "Write a practice exercise or prompt for the student." : "Add the material notes the student should review."}
                          ariaLabel={resourceDraft.type === "quiz" ? "Practice prompt" : "Notes"}
                        />
                      </label>
                    )}

                    {resourceDraft.type === "flashcard" && (
                      <>
                        <label className="block text-xs text-stone-400">
                          Front / Question
                          <TiptapEditor
                            value={resourceDraft.question}
                            onChange={(question) => setResourceDraft((previous) => ({ ...previous, question }))}
                            onHtmlChange={setResourceQuestionHtml}
                            placeholder="What is the term for … ?"
                            ariaLabel="Flashcard front question"
                          />
                        </label>
                        <label className="block text-xs text-stone-400">
                          Back / Answer
                          <TiptapEditor
                            value={resourceDraft.answer}
                            onChange={(answer) => setResourceDraft((previous) => ({ ...previous, answer }))}
                            onHtmlChange={setResourceAnswerHtml}
                            placeholder="A clear, student-friendly definition or explanation."
                            ariaLabel="Flashcard back answer"
                          />
                        </label>
                        <label className="block text-xs text-stone-400">
                          Optional explanation
                          <TiptapEditor
                            value={resourceDraft.explanation}
                            onChange={(explanation) => setResourceDraft((previous) => ({ ...previous, explanation }))}
                            onHtmlChange={setResourceExplanationHtml}
                            placeholder="Optional AI-friendly nuance or extra context."
                            ariaLabel="Optional flashcard explanation"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={addFlashcardToDeck}
                          className="w-full rounded-md border border-border px-4 py-2.5 text-xs text-stone-200 transition hover:border-amber-500/40 hover:text-amber-400"
                        >
                          + Add Card to Deck
                        </button>
                        <FlashcardDraftList
                          cards={resourceDraft.cards}
                          onRemove={(index) => setDeleteConfirmation({
                            title: `Remove flashcard ${index + 1}?`,
                            description: "Are you sure you want to remove this card from the draft deck? This action cannot be undone.",
                            onConfirm: () => setResourceDraft((previous) => ({
                              ...previous,
                              cards: previous.cards.filter((_, cardIndex) => cardIndex !== index),
                            })),
                          })}
                        />
                      </>
                    )}

                    <button type="button" onClick={() => void saveStudentResource()} className="w-full rounded-md bg-amber-500/20 px-4 py-2.5 text-xs  text-amber-400 transition hover:bg-amber-500/20">
                      {resourceDraft.type === "data_table" ? "Save Data Table" : resourceDraft.type === "flashcard" ? "Save Deck" : "Save resource"}
                    </button>
                    {resourceStatus && <p role="status" className="text-xs leading-relaxed text-amber-400">{resourceStatus}</p>}
                  </div>
                </div>

                <div className="w-full min-w-0 rounded-2xl border border-border bg-[#0b1018] p-5 shadow-[0_0_0_1px_rgba(255,255,255,0.02)]">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-400">Study Deck</p>
                      <h3 className="mt-1 font-sans text-xl font-semibold text-stone-100">Flashcards</h3>
                    </div>
                    <span className="rounded-full border border-border bg-surface px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-stone-300">
                      {flashcards.length} cards
                    </span>
                  </div>

                  {currentFlashcard ? (
                    <>
                      <div className="relative h-[360px] w-full [perspective:1800px]">
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => setFlashcardFlipped((current) => !current)}
                          onKeyDown={(event) => {
                            if (event.target !== event.currentTarget || !["Enter", " "].includes(event.key)) return;
                            event.preventDefault();
                            setFlashcardFlipped((current) => !current);
                          }}
                          className={`relative h-full w-full rounded-2xl border border-[#2b3342] bg-[#10181f] p-6 text-left shadow-[0_24px_60px_rgba(0,0,0,0.45)] transition-transform duration-700 [transform-style:preserve-3d] ${flashcardFlipped ? "[transform:rotateY(180deg)]" : ""}`}
                        >
                          <div className="absolute inset-0 flex flex-col justify-between rounded-2xl p-5 [backface-visibility:hidden]">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px]  uppercase tracking-[0.18em] text-amber-400">{flashcardIndex + 1} / {flashcards.length}</span>
                              <span className="rounded-full border border-amber-500/40 bg-amber-500/20 px-2 py-1 text-[10px]  uppercase tracking-[0.12em] text-amber-400">Term</span>
                            </div>
                            <div className="flex-1 pt-8">
                              <MarkdownContent value={currentFlashcard.front} className="text-2xl leading-snug text-stone-100" />
                            </div>
                            <div className="flex justify-center">
                              <span className="rounded-full border border-border bg-surface px-4 py-2 text-[11px]  text-stone-300">See answer</span>
                            </div>
                          </div>

                          <div className="absolute inset-0 flex flex-col justify-between rounded-2xl p-5 [backface-visibility:hidden] [transform:rotateY(180deg)]">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px]  uppercase tracking-[0.18em] text-emerald-300">Answer</span>
                              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px]  uppercase tracking-[0.12em] text-emerald-200">Key idea</span>
                            </div>
                            <div className="flex-1 pt-8">
                              <MarkdownContent value={currentFlashcard.back || "No answer yet."} className="text-xl leading-relaxed text-stone-100" />
                              {currentFlashcard.explanation && (
                                <div className="mt-5">
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      setShowFlashcardExplanation((value) => !value);
                                    }}
                                    className="rounded-full border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-[10px]  uppercase tracking-[0.14em] text-sky-200"
                                  >
                                    {showFlashcardExplanation ? "Hide explain" : "Explain"}
                                  </button>
                                  {showFlashcardExplanation && <MarkdownContent value={currentFlashcard.explanation} className="mt-3 text-sm leading-relaxed text-stone-300" />}
                                </div>
                              )}
                            </div>
                            <div className="text-[11px] text-stone-400">Press Space to flip, ← / → to navigate</div>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-border bg-[#0f141b] px-3 py-2">
                        <button
                          type="button"
                          onClick={() => {
                            setFlashcardIndex((current) => Math.max(0, current - 1));
                            setFlashcardFlipped(false);
                            setShowFlashcardExplanation(false);
                          }}
                          disabled={flashcardIndex === 0}
                          className="rounded-md border border-border px-3 py-2 text-xs  text-stone-200 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          ←
                        </button>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setWrongCount((count) => count + 1);
                              setFlashcardIndex((current) => Math.min(current + 1, flashcards.length - 1));
                              setFlashcardFlipped(false);
                              setShowFlashcardExplanation(false);
                            }}
                            className="flex items-center gap-2 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs  text-red-200"
                          >
                            <span>✕</span>
                            <span>{wrongCount}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRightCount((count) => count + 1);
                              setFlashcardIndex((current) => Math.min(current + 1, flashcards.length - 1));
                              setFlashcardFlipped(false);
                              setShowFlashcardExplanation(false);
                            }}
                            className="flex items-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs  text-emerald-200"
                          >
                            <span>✓</span>
                            <span>{rightCount}</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setFlashcardIndex((current) => Math.min(current + 1, flashcards.length - 1));
                            setFlashcardFlipped(false);
                            setShowFlashcardExplanation(false);
                          }}
                          disabled={flashcardIndex >= flashcards.length - 1}
                          className="rounded-md border border-border px-3 py-2 text-xs  text-stone-200 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          →
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-border bg-[#10181f] p-10 text-center text-sm text-stone-500">
                      Add one or more flashcards to turn this deck on.
                    </div>
                  )}

                  <div className="mt-5 space-y-3">
                    {studentResources.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-border bg-[#10181f] p-6 text-center text-sm text-stone-500">
                        No student resources yet for this student.
                      </div>
                    ) : (
                      studentResources.map((resource) => {
                        const resourceCards = getResourceFlashcards(resource);
                        const isFlashcardDeck = resource.resource_type === "flashcard" || resource.resource_type === "flashcards";
                        const isDataTable = resource.resource_type === "data_table" || isDataTableResourceTitle(resource.title);
                        const resourceTitle = isDataTable ? getDataTableResourceTitle(resource.title) : resource.title;
                        return (
                        <div key={resource.id} className="rounded-xl border border-border bg-[#10181f] p-3">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-400">{isDataTable ? "data_table" : isFlashcardDeck ? "Flashcard Deck" : resource.resource_type}</p>
                              {!isDataTable && <h4 className="mt-1 font-semibold text-stone-100">{resourceTitle}{isFlashcardDeck ? ` (${resourceCards.length} ${resourceCards.length === 1 ? "Card" : "Cards"})` : ""}</h4>}
                            </div>
                            <button type="button" onClick={() => setDeleteConfirmation({
                              title: `Delete ${resource.title}?`,
                              description: "This permanently deletes the saved student resource. This action cannot be undone.",
                              onConfirm: () => deleteStudentResource(resource),
                            })} className="text-stone-500 hover:text-red-300" aria-label={`Delete ${resource.title}`}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {isFlashcardDeck && (
                            <div className="mt-3">
                              <FlashcardDraftList cards={resourceCards} />
                            </div>
                          )}
                          {resource.resource_type === "reading" && resource.link_url && (
                            <a href={resource.link_url} target="_blank" rel="noreferrer" className="mt-3 block truncate text-sm text-sky-300 underline">{resource.link_url}</a>
                          )}
                          {resource.resource_type === "audio" && (
                            <div className="mt-3 space-y-3">
                              {resource.link_url ? <CustomAudioPlayer src={resource.link_url} label={resource.title} /> : <p className="text-xs text-stone-500">No audio URL is available.</p>}
                              {resource.link_url && <a href={resource.link_url} target="_blank" rel="noreferrer" className="block truncate text-[11px] text-sky-300 underline">Open audio file</a>}
                              {resource.body && <AudioTranscriptAccordion resourceId={resource.id} transcript={resource.body} />}
                            </div>
                          )}
                          {resource.resource_type === "links" && <div className="mt-3"><StudyHubResourceCard resource={resource} /></div>}
                          {isDataTable && resource.body && <div className="mt-3"><DataTableResource title={resourceTitle} markdown={resource.body} sourceUrl={getStudyHubResourceHref(resource.link_url)} /></div>}
                          {isDataTable && resource.link_url && resource.original_filename && (
                            <a href={getStudyHubResourceHref(resource.link_url) || undefined} download={resource.original_filename} target="_blank" rel="noreferrer" className="mt-3 inline-flex rounded-md border border-amber-500/40 px-3 py-2 text-xs text-amber-300 hover:bg-amber-500/10">
                              Download {resource.original_filename}
                            </a>
                          )}
                          {resource.resource_type === "reading" && resource.body && <MarkdownContent value={resource.body} className="mt-3 text-sm leading-relaxed text-stone-300" />}
                          {resource.resource_type === "note" && !isDataTable && resource.body && <MarkdownContent value={resource.body} className="mt-3 text-sm leading-relaxed text-stone-300" />}
                          {resource.resource_type === "quiz" && resource.body && <MarkdownContent value={resource.body} className="mt-3 text-sm leading-relaxed text-stone-300" />}
                        </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </section>
          );
        })()}

        {activeTab === "tests" && (
          <InstructorTestsPanel
            students={students}
            studentsLoading={studentsLoading}
            studentsError={studentsError}
            lessons={createdLessons
              .filter((lesson) => lesson.instructor_id === instructorId && lesson.is_archived !== true)
              .map(({ id, title, status }) => ({ id, title, status }))}
          />
        )}
        {activeTab === "resource-hub" && <ResourceHubPage instructorId={instructorId} />}

        {activeTab === "builder" && <>
          <LessonBuilderFormattingContext.Provider value={lessonBuilderFormattingContext}>
          <div onFocusCapture={(event) => {
            const target = event.target;
            if (target instanceof HTMLElement
              && !target.closest(".tiptap-editor")
              && !target.closest("[data-lesson-formatting-toolbar]")) {
              setLessonToolbarTarget(null);
            }
          }}>
          {!isInlineStudentViewOpen && <section className="mb-6 rounded-xl border border-border bg-surface/60 p-5" aria-labelledby="lesson-details-title">
                {Object.keys(validationErrors).length > 0 && <div className="mb-4 space-y-1 rounded-md border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300" role="alert">{Object.entries(validationErrors).map(([field, message]) => <p key={field}>{message}</p>)}</div>}
            <div className="mb-4">
<p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-400">Lesson Builder</p>
<h2 id="lesson-details-title" className="mt-1 font-sans text-xl font-semibold text-stone-100">Lesson Details</h2>
</div>
            <details open className="mb-4 rounded-lg border border-border bg-background/60 p-4">
              <summary className="cursor-pointer list-none text-sm font-semibold text-stone-100">
                <span className="inline-flex items-center gap-2">
                  <FileJson2 className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  Load from JSON
                </span>
              </summary>
              <p className="mt-2 text-xs leading-5 text-stone-400">
                Load lesson details, stage content, and sidebar blocks into this editor. Review the draft before saving or publishing.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  ref={lessonJsonFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  aria-label="Upload lesson JSON file"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (file) void handleLessonJsonFileUpload(file);
                  }}
                />
                <button
                  type="button"
                  onClick={() => lessonJsonFileInputRef.current?.click()}
                  disabled={isReadingLessonJson || saveIndicator === "saving" || isPublishing}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs font-medium text-stone-200 transition hover:bg-border/60 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                  {isReadingLessonJson ? "Reading JSON..." : "Upload JSON"}
                </button>
                {selectedLessonJsonFile && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-stone-400">
                    <span>{selectedLessonJsonFile.name} ({formatJsonFileSize(selectedLessonJsonFile.size)})</span>
                    <button
                      type="button"
                      aria-label="Clear selected lesson JSON file"
                      disabled={isReadingLessonJson}
                      onClick={() => setSelectedLessonJsonFile(null)}
                      className="rounded p-0.5 text-stone-500 transition hover:text-stone-100 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </span>
                )}
              </div>
              <textarea
                rows={7}
                value={lessonJsonInput}
                onChange={(event) => {
                  setLessonJsonInput(event.target.value);
                  setLessonJsonErrors([]);
                  setLessonJsonStatus(null);
                }}
                placeholder={'{\n  "title": "Sample lesson",\n  "subtitle": "A short lesson summary",\n  "moduleNumber": 1,\n  "level": "B1",\n  "content": {\n    "lesson": {\n      "blocks": [{ "id": "lesson-text-1", "type": "text", "title": "Introduction", "body": "Lesson content" }]\n    }\n  },\n  "sidebarBlocks": { "lesson": [] }\n}'}
                aria-label="Lesson JSON input"
                className="mt-3 w-full rounded-md border border-border bg-background p-3 font-mono text-xs leading-5 text-stone-200 outline-none focus:border-amber-500/40"
              />
              {lessonJsonErrors.length > 0 && (
                <div role="alert" className="mt-3 rounded-md border border-red-500/30 bg-red-500/[0.05] px-3 py-2 text-xs text-red-300">
                  <p className="font-medium">JSON validation issues</p>
                  <ul className="mt-1 space-y-1">
                    {lessonJsonErrors.map((message, index) => <li key={`${message}-${index}`}>{message}</li>)}
                  </ul>
                </div>
              )}
              {lessonJsonStatus && (
                <p role="status" className="mt-3 text-xs text-emerald-300">{lessonJsonStatus}</p>
              )}
              <button
                type="button"
                onClick={() => loadLessonBuilderJson()}
                disabled={!lessonJsonInput.trim() || saveIndicator === "saving" || isPublishing}
                className="mt-3 rounded-md border border-amber-500/30 px-3 py-2 text-xs font-medium text-amber-200 transition hover:bg-amber-500/10 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Validate and load JSON
              </button>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
                <button
                  type="button"
                  onClick={downloadLessonJson}
                  disabled={!newLesson.title.trim() || saveIndicator === "saving" || isPublishing}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs font-medium text-stone-200 transition hover:bg-border/60 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export JSON
                </button>
                <button
                  type="button"
                  onClick={() => void copyLessonJson()}
                  disabled={!newLesson.title.trim() || saveIndicator === "saving" || isPublishing}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs font-medium text-stone-200 transition hover:bg-border/60 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy JSON
                </button>
                {lessonJsonCopied && <span role="status" className="text-xs text-emerald-300">Copied!</span>}
              </div>
              {lessonExportError && <p role="alert" className="mt-2 text-xs text-red-300">{lessonExportError}</p>}
            </details>
            <div className="grid gap-3">
              <label className="block text-xs text-stone-400">Lesson Title
                <textarea
                  ref={lessonTitleTextareaRef}
                  value={newLesson.title}
                  onChange={(event) => setLessonTitle(event.target.value)}
                  onInput={(event) => resizeTextareaToContent(event.currentTarget)}
                  placeholder="A new lesson"
                  rows={1}
                  className="mt-1 min-h-10 w-full resize-none overflow-hidden rounded-md border border-border bg-background p-2.5 text-xs leading-relaxed text-stone-200 outline-none focus:border-amber-500/40"
                />
              </label>
              <label className="block text-xs text-stone-400">Subtitle
                <textarea
                  ref={lessonSubtitleTextareaRef}
                  value={newLesson.subtitle}
                  onChange={(event) => setNewLesson((previous) => ({ ...previous, subtitle: event.target.value }))}
                  onInput={(event) => resizeTextareaToContent(event.currentTarget)}
                  placeholder="Lesson summary"
                  rows={1}
                  className="mt-1 min-h-10 w-full resize-none overflow-hidden rounded-md border border-border bg-background p-2.5 text-xs leading-relaxed text-stone-200 outline-none focus:border-amber-500/40"
                />
              </label>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs text-stone-400">Select Student<select value={selectedStudentId || ""} onChange={(event) => { const nextStudent = students.find((student) => student.id === event.target.value); if (nextStudent) void handleBuilderStudentSelection(nextStudent); }} className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-white [color-scheme:dark]" aria-label="Select student for lesson"><option value="" className="bg-background text-white">{studentsLoading ? "Loading students..." : studentsError ? "Unable to load students" : students.length === 0 ? "No registered students" : "Choose a student"}</option>{students.map((student) => <option key={student.id} value={student.id} className="bg-background text-white">{student.name}</option>)}</select>
              </label>
              <label className="text-xs text-stone-400">Module Number<input value={newLesson.moduleNumber} onChange={(event) => setNewLesson((previous) => ({ ...previous, moduleNumber: event.target.value }))} placeholder="1" className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200" />
              </label>
              <label className="text-xs text-stone-400">CEFR Level<select value={newLesson.level} onChange={(event) => updateBuilderLevel(event.target.value)} className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-white [color-scheme:dark]" aria-label="Lesson CEFR level">{CEFR_LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}</select>
              </label>
              <div className="text-xs text-stone-400">Visibility<p className="mt-1 rounded-md border border-border bg-background p-2.5 text-xs text-stone-200">{lessonStatus === "published" ? "Published" : "Draft"}</p></div>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <label className="text-xs text-stone-400">Domain<input value={newLesson.tags.domain} onChange={(event) => updateBuilderTags({ ...newLesson.tags, domain: event.target.value }, newLesson.customTagsText)} placeholder="Work, travel, culture..." className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200" /></label>
              <label className="text-xs text-stone-400">Skill Focus<input value={newLesson.tags.skill_focus} onChange={(event) => updateBuilderTags({ ...newLesson.tags, skill_focus: event.target.value }, newLesson.customTagsText)} placeholder="Speaking, listening..." className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200" /></label>
              <label className="text-xs text-stone-400">Practice Type<input value={newLesson.tags.practice_type} onChange={(event) => updateBuilderTags({ ...newLesson.tags, practice_type: event.target.value }, newLesson.customTagsText)} placeholder="Role-play, reflection..." className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200" /></label>
              <label className="text-xs text-stone-400 md:col-span-3">Custom Tags<input value={newLesson.customTagsText} onChange={(event) => updateBuilderTags({ ...newLesson.tags, custom: parseCustomLessonTags(event.target.value) }, event.target.value)} placeholder="Comma-separated custom tags" className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200" /></label>
            </div>
            <div className="mt-3 overflow-hidden rounded-md border border-border bg-background/60">
              <button type="button" aria-expanded={isLessonGuidanceExpanded} onClick={() => setIsLessonGuidanceExpanded((expanded) => !expanded)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-xs  text-stone-300 transition hover:bg-amber-500/20 hover:text-stone-100">
                <span>Lesson-Specific Guidance</span>
                {isLessonGuidanceExpanded ? <ChevronDown className="h-4 w-4 text-amber-400" aria-hidden="true" /> : <ChevronRight className="h-4 w-4 text-amber-400" aria-hidden="true" />}
              </button>
              {isLessonGuidanceExpanded && <div className="border-t border-border p-3"><TiptapEditor value={newLesson.instructorGuidance} onChange={(instructorGuidance) => setNewLesson((previous) => ({ ...previous, instructorGuidance }))} placeholder="Guidance shown inside this lesson's Study Room" ariaLabel="Lesson-specific guidance" compact /></div>}
            </div>
            <div className="mt-4">
              {heroBannerPanel}
            </div>
          </section>}
          {isInlineStudentViewOpen ? (
            <section className="min-w-0" aria-label="Student lesson preview">
              <div className="mb-4 flex items-center justify-between gap-3">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-400">Student View</p>
                <button
                  type="button"
                  onClick={() => setIsInlineStudentViewOpen(false)}
                  className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-xs text-stone-200 transition hover:border-amber-500/40 hover:text-amber-300"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" /> Return to Lesson Builder
                </button>
              </div>
              <div className="min-w-0 overflow-hidden rounded-xl border border-border">
                <StudentStudyRoomPreview {...livePreviewSnapshot} onStepChange={setPreviewStep} />
              </div>
            </section>
          ) : (
            <div className="flex min-w-0 items-start gap-3">
              {lessonBuilderSidebar}
              <div className="min-w-0 flex-1 transition-[width] duration-300 ease-in-out">
                {isSplitPreviewOpen ? (
                <main className="grid min-w-0 grid-cols-1 items-stretch gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                  <div className="h-[calc(100dvh-20rem)] min-h-[480px] min-w-0 space-y-6 overflow-y-auto overscroll-contain pr-1">
                    <div className="min-w-0 space-y-5" style={{ zoom: 0.85 }}>
                      {lessonEditorPanel}
                      {sidebarEditorPanel}
                    </div>
                  </div>
                  <div className="h-[calc(100dvh-20rem)] min-h-[480px] min-w-0 overflow-y-auto overscroll-contain rounded-xl border border-border">
                    <div className="min-w-0" style={{ zoom: 0.85 }}>
                      <StudentStudyRoomPreview {...livePreviewSnapshot} onStepChange={setPreviewStep} embedded />
                    </div>
                  </div>
                </main>
                ) : (
                  <main className="grid min-w-0 grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
                    <div className="h-full min-w-0 lg:col-span-8">{lessonEditorPanel}</div>
                    <aside className="h-full min-w-0 space-y-6 lg:col-span-4">
                      {sidebarEditorPanel}
                    </aside>
                  </main>
                )}
              </div>
            </div>
          )}

          {!isInlineStudentViewOpen && <section className="mt-6 rounded-xl border border-border bg-surface/60 p-5" aria-label="Lesson builder resource panel">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <button
                type="button"
                onClick={() => setBuilderResourcesExpanded((expanded) => !expanded)}
                aria-expanded={builderResourcesExpanded}
                aria-controls="lesson-builder-resources-content"
                className="flex min-w-0 items-center gap-3 text-left"
              >
                <ChevronDown className={`h-4 w-4 shrink-0 text-amber-400 transition-transform duration-200 ${builderResourcesExpanded ? "rotate-180" : "-rotate-90"}`} aria-hidden="true" />
                <span>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-400">Student Materials</p>
                  <h3 className="mt-1 font-sans text-xl font-semibold text-stone-100">Resources</h3>
                </span>
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                  {studentResources.length}
                </span>
              </button>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isSavingResourceDraft || isSavingLessonResources}
                  onClick={startNewLessonResource}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-xs font-medium text-stone-300 transition hover:border-amber-500/40 hover:text-stone-100"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add Resource
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBuilderResourcesExpanded(true);
                    setIsResourceHubImportOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-300 transition hover:bg-amber-500/20"
                >
                  Import from Resource Hub
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBuilderResourcesExpanded(true);
                    setResourceStudyHubPreviewOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-300 transition hover:bg-amber-500/20"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Preview as Student
                </button>
                <div className="rounded-full border border-border bg-background px-3 py-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-stone-300">
                  {activeBuilderStudent ? `${activeBuilderStudent.name} · ${activeBuilderLessonId ? "Bound" : "Lesson not saved yet"}` : `${activeBuilderLessonId ? "Unassigned draft" : "Save draft to add resources"}`}
                </div>
              </div>
            </div>
            <div
              id="lesson-builder-resources-content"
              aria-hidden={!builderResourcesExpanded}
              inert={!builderResourcesExpanded}
              className="grid transition-[grid-template-rows] duration-300 ease-in-out"
              style={{ gridTemplateRows: builderResourcesExpanded ? "1fr" : "0fr" }}
            >
              <div className="min-h-0 overflow-hidden">
                <div className="mt-4 rounded-lg border border-border bg-background/50 p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-semibold text-stone-100">Lesson Resources</h4>
                      <p className="mt-1 text-xs text-stone-500">Resources attached to this lesson.</p>
                    </div>
                    <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-stone-400">{lessonResources.length}</span>
                  </div>
                  {lessonResources.length === 0 ? (
                    <p className="rounded-md border border-dashed border-border px-3 py-5 text-center text-xs text-stone-500">No lesson resources yet. Add one or import assets from the Resource Hub.</p>
                  ) : (
                    <ul className="divide-y divide-border rounded-md border border-border">
                      {lessonResources.map((resource) => (
                        <li key={resource.id} className="p-3">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-medium text-stone-100">{resource.title}</span>
                                  {resource.importedFromResourceHub && (
                                    <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[9px] font-medium text-amber-300">Imported from Resource Hub</span>
                                  )}
                                </div>
                                <a href={resource.url} target="_blank" rel="noreferrer" className="mt-1 block truncate text-xs text-stone-400 hover:text-amber-300">{resource.url}</a>
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {[resource.type, resource.mainCategory, resource.subCategory, resource.cefrLevel].filter(Boolean).map((label) => (
                                    <span key={label} className="rounded-full border border-border px-2 py-0.5 text-[10px] text-stone-400">{label}</span>
                                  ))}
                                  {resource.isDownloadable && <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300">Downloadable</span>}
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isSavingResourceDraft || isSavingLessonResources}
                                  onClick={() => editLessonResource(resource)}
                                  aria-label={`Edit ${resource.title}`}
                                  className="rounded-md border border-border p-2 text-stone-400 hover:text-stone-100"
                                ><Pencil className="h-3.5 w-3.5" aria-hidden="true" /></button>
                                <button
                                  type="button"
                                  disabled={isSavingResourceDraft || isSavingLessonResources}
                                  onClick={() => setDeleteConfirmation({
                                    title: `Remove ${resource.title} from this lesson?`,
                                    description: "This removes the resource from the lesson. The source resource itself will not be deleted.",
                                    onConfirm: async () => {
                                      const nextResources = lessonResources.filter(({ id }) => id !== resource.id);
                                      await persistLessonResourceList(nextResources, resource.id);
                                    },
                                  })}
                                  aria-label={`Remove ${resource.title} from this lesson`}
                                  className="rounded-md border border-border p-2 text-stone-400 hover:border-red-500/40 hover:text-red-300"
                                ><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button>
                              </div>
                            </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5" role="group" aria-label="Resource type">
                  {([['note', 'Notes'], ['reading', 'Reading'], ['flashcard', 'Flashcards'], ['quiz', 'Quiz'], ['audio', 'Audio'], ['video', 'Video'], ['image', 'Image'], ['data_table', 'Data Table'], ['file', 'File Upload'], ['links', 'Links']] as const).map(([type, label]) => (
                    <button
                      key={type}
                      type="button"
                      disabled={isSavingResourceDraft || isSavingLessonResources || Boolean((editingStudentResourceId || editingLessonResourceId) && activeResourceType !== type)}
                      aria-pressed={activeResourceType === type}
                      onClick={() => setResourceDraft((previous) => ({ ...previous, type }))}
                      className={`min-w-0 truncate rounded-md border px-2 py-2 text-xs transition disabled:cursor-not-allowed disabled:opacity-50 ${activeResourceType === type ? 'border-amber-500/40 bg-amber-500/20 text-amber-400 shadow-sm' : 'border-border bg-background text-stone-400 hover:border-amber-500/40 hover:text-stone-100'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {!activeBuilderLessonId ? (
              <div className="mt-4 rounded-lg border border-dashed border-border bg-background px-4 py-5 text-sm text-stone-400">
                Save the lesson draft in Lesson Details to attach resources. A student is not required until you assign the lesson.
              </div>
            ) : (
              <div className="mt-5 space-y-6">
                <div className="grid min-w-0 grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(280px,0.85fr)_minmax(0,1.35fr)]">
                  <div className="w-full min-w-0 rounded-2xl border border-border bg-surface/60 p-5">
                    <div id="student-resource-editor" className="mb-4 border-b border-border pb-3">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-400">
                        {editingStudentResourceId || editingLessonResourceId ? "Edit resource content" : isManualLessonResourceOpen ? "New lesson resource" : "Resource Editor"}
                      </p>
                      <h4 className="mt-1 font-sans text-lg font-semibold text-stone-100">
                        {activeResourceType === "note" ? "Note Editor" : activeResourceType === "reading" ? "Reading Editor" : activeResourceType === "flashcard" ? "Flashcard Builder" : activeResourceType === "quiz" ? "Quiz Editor" : activeResourceType === "audio" ? "Audio Editor" : activeResourceType === "video" ? "Video Editor" : activeResourceType === "image" ? "Image Editor" : activeResourceType === "file" ? "File Upload" : activeResourceType === "links" ? "Links Editor" : "Data Table Editor"}
                      </h4>
                    </div>

                    <fieldset disabled={isSavingResourceDraft || isSavingLessonResources} className="space-y-3">
                      <label className="block text-xs text-stone-400">
                        {activeResourceType === "links" ? "Link Title" : "Title"}
                        <input
                          value={resourceDraft.title}
                          onChange={(event) => setResourceDraft((previous) => ({ ...previous, title: event.target.value }))}
                          placeholder={resourceDraft.type === "audio" ? "Podcast / Deep Dive Audio" : resourceDraft.type === "data_table" ? "Lesson 3: Core Summary Matrix" : resourceDraft.type === "links" ? "Helpful website or learning resource" : resourceDraft.type === "file" ? "Resource title" : "Vocabulary set / reading summary / quiz idea"}
                          className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200 outline-none focus:border-amber-500/40"
                        />
                      </label>

                      {resourceDraft.type === "links" && (
                        <label className="block text-xs text-stone-400">
                          URL
                          <input
                            type="url"
                            value={resourceDraft.linkUrl}
                            onChange={(event) => setResourceDraft((previous) => ({ ...previous, linkUrl: event.target.value }))}
                            placeholder="https://..."
                            className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200 outline-none focus:border-amber-500/40"
                          />
                        </label>
                      )}

                      {(["reading", "audio", "file", "image", "video"] as StudentResourceType[]).includes(resourceDraft.type) && (
                        <div className="grid grid-cols-2 rounded-md border border-border bg-background p-1" role="tablist" aria-label="Media input method">
                          <button type="button" role="tab" aria-selected={resourceInputMode === "upload"} onClick={() => setResourceInputMode("upload")} className={`rounded px-3 py-2 text-xs  transition ${resourceInputMode === "upload" ? "bg-amber-500/20 text-amber-400" : "text-stone-400 hover:text-stone-200"}`}>Upload File</button>
                          <button type="button" role="tab" aria-selected={resourceInputMode === "url"} onClick={() => setResourceInputMode("url")} className={`rounded px-3 py-2 text-xs  transition ${resourceInputMode === "url" ? "bg-amber-500/20 text-amber-400" : "text-stone-400 hover:text-stone-200"}`}>Paste URL</button>
                        </div>
                      )}
                      {editingLessonResourceId && lessonResources.find((resource) => resource.id === editingLessonResourceId)?.url && (
                        <p className="break-all rounded-md border border-border bg-background px-3 py-2 text-[11px] leading-relaxed text-stone-400">
                          Current attachment: {lessonResources.find((resource) => resource.id === editingLessonResourceId)?.original_filename || lessonResources.find((resource) => resource.id === editingLessonResourceId)?.url}. It is retained unless you choose a replacement.
                        </p>
                      )}

                      {resourceDraft.type !== "audio" && (["file", "image", "video"].includes(resourceDraft.type) || (resourceDraft.type === "reading" && resourceInputMode === "upload")) && resourceInputMode === "upload" && (
                        <div
                          onDragOver={(event) => { event.preventDefault(); setIsResourceFileDragging(true); }}
                          onDragLeave={() => setIsResourceFileDragging(false)}
                          onDrop={(event) => {
                            event.preventDefault();
                            setIsResourceFileDragging(false);
                            handleResourceFileSelection(event.dataTransfer.files[0]);
                          }}
                          className={`rounded-lg border border-dashed p-5 text-center transition ${isResourceFileDragging ? "border-amber-500/40 bg-amber-500/20" : "border-border bg-background"}`}
                        >
                          <input
                            id="student-resource-file-input"
                            type="file"
                            accept={resourceAccept}
                            onChange={(event) => handleResourceFileSelection(event.target.files?.[0])}
                            className="sr-only"
                          />
                          <UploadCloud className="mx-auto h-7 w-7 text-amber-400" aria-hidden="true" />
                          <p className="mt-2 text-sm font-medium text-stone-200">{isResourceFileDragging ? "Drop file to attach" : "Drag a file here or choose a file"}</p>
                          <p className="mt-1 text-[11px] leading-relaxed text-stone-500">{resourceDraft.type === "image" ? "Image files" : resourceDraft.type === "video" ? "Video files" : resourceDraft.type === "reading" ? "PDF or document attachments" : "Images, text documents, PDFs, audio, and video"}</p>
                          <label htmlFor="student-resource-file-input" className="mt-3 inline-flex cursor-pointer items-center rounded-md border border-amber-500/40 px-3 py-2 text-xs font-semibold text-amber-400 hover:border-amber-500/40">
                            Choose file
                          </label>
                          {resourceFile && <div className="mt-3 flex items-center justify-center gap-2 text-xs text-stone-300"><span className="max-w-[220px] truncate">{resourceFile.name}</span><button type="button" onClick={() => setResourceFile(null)} className="text-red-300 hover:text-red-200">Remove</button></div>}
                        </div>
                      )}

                      {resourceDraft.type === "reading" && resourceInputMode === "url" && (
                        <label className="block text-xs text-stone-400">
                          Reading attachment URL
                          <input
                            value={resourceDraft.linkUrl}
                            onChange={(event) => setResourceDraft((previous) => ({ ...previous, linkUrl: event.target.value }))}
                            placeholder="https://..."
                            className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200 outline-none focus:border-amber-500/40"
                          />
                        </label>
                      )}

                      {resourceDraft.type === "reading" && (
                        <label className="block text-xs text-stone-400">
                          Reading notes
                          <TiptapEditor
                            value={resourceDraft.body}
                            onChange={(body) => setResourceDraft((previous) => ({ ...previous, body }))}
                            onHtmlChange={setResourceBodyHtml}
                            placeholder="Add an introduction or notes to accompany the reading."
                            ariaLabel="Reading notes"
                          />
                        </label>
                      )}

                      {resourceDraft.type === "audio" && resourceInputMode === "url" && (
                        <label className="block text-xs text-stone-400">
                          Audio file URL
                          <input
                            type="url"
                            value={resourceDraft.linkUrl}
                            onChange={(event) => setResourceDraft((previous) => ({ ...previous, linkUrl: event.target.value }))}
                            placeholder="https://…"
                            className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200 outline-none focus:border-amber-500/40"
                          />
                        </label>
                      )}

                      {resourceDraft.type === "audio" && (
                        <label className="block text-xs text-stone-400">
                          Optional description / transcript notes
                          <TiptapEditor
                            value={resourceDraft.body}
                            onChange={(body) => setResourceDraft((previous) => ({ ...previous, body }))}
                            onHtmlChange={setResourceBodyHtml}
                            placeholder="Add context or transcript notes for the student."
                            ariaLabel="Optional audio description and transcript notes"
                          />
                        </label>
                      )}

                      {resourceDraft.type === "video" && (
                        <label className="block text-xs text-stone-400">
                          Optional video transcript / subtitles
                          <textarea
                            value={resourceDraft.body}
                            onChange={(event) => setResourceDraft((previous) => ({ ...previous, body: event.target.value }))}
                            placeholder="Paste transcript or VTT/SRT content here. Timestamp examples: 00:00:12 Welcome..."
                            rows={8}
                            className="mt-1 max-h-80 min-h-[140px] w-full resize-y overflow-y-auto rounded-md border border-border bg-background p-2.5 text-xs leading-relaxed text-stone-200 outline-none focus:border-amber-500/40"
                            aria-label="Optional video transcript and subtitles"
                          />
                          <span className="mt-1 block text-[11px] leading-relaxed text-stone-500">Timestamped lines appear as clickable subtitles in the Study Hub video player.</span>
                        </label>
                      )}

                      {["file", "image"].includes(resourceDraft.type) && (
                        <label className="block text-xs text-stone-400">
                          Optional description
                          <TiptapEditor
                            value={resourceDraft.body}
                            onChange={(body) => setResourceDraft((previous) => ({ ...previous, body }))}
                            onHtmlChange={setResourceBodyHtml}
                            placeholder="Describe this attachment for students."
                            ariaLabel="Optional attachment description"
                          />
                        </label>
                      )}

                      {resourceDraft.type === "audio" && resourceInputMode === "upload" && (
                        <label className="block text-xs text-stone-400">Upload audio file
                          <input type="file" accept="audio/*" onChange={(event) => setAudioFile(event.target.files?.[0] || null)} className="mt-1 block w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-300 file:mr-3 file:rounded file:border-0 file:bg-amber-500/20 file:px-3 file:py-1.5 file:text-xs file: file:text-amber-400" />
                          {audioFile && <span className="mt-2 block truncate text-stone-300">{audioFile.name}</span>}
                        </label>
                      )}

                      {(["file", "image", "video"] as StudentResourceType[]).includes(resourceDraft.type) && resourceInputMode === "url" && (
                        <label className="block text-xs text-stone-400">{resourceDraft.type === "image" ? "Image URL" : resourceDraft.type === "video" ? "Video URL (direct, YouTube, or Vimeo)" : "File URL"}
                          <input type="url" value={resourceDraft.linkUrl} onChange={(event) => setResourceDraft((previous) => ({ ...previous, linkUrl: event.target.value }))} placeholder="https://..." className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200 outline-none focus:border-amber-500/40" />
                        </label>
                      )}

                      {resourceDraft.type === "data_table" && (
                        <>
                          <label className="block text-xs text-stone-400">
                            Attach File / CSV / Data Source (URL)
                            <input
                              type="url"
                              value={resourceDraft.linkUrl}
                              onChange={(event) => setResourceDraft((previous) => ({ ...previous, linkUrl: event.target.value }))}
                              placeholder="https://..."
                              className="mt-1 w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-200 outline-none focus:border-amber-500/40"
                            />
                          </label>
                          <label className="block text-xs text-stone-400">
                            Attach File / CSV / Data Source (upload)
                            <input
                              type="file"
                              accept=".csv,.txt,.pdf,.doc,.docx,.rtf,.odt"
                              onChange={(event) => handleResourceFileSelection(event.target.files?.[0])}
                              className="mt-1 block w-full rounded-md border border-border bg-background p-2.5 text-xs text-stone-300 file:mr-3 file:rounded file:border-0 file:bg-amber-500/20 file:px-3 file:py-1.5 file:text-xs file:text-amber-400"
                            />
                            {(resourceFile || (editingStudentResourceId && studentResources.find((resource) => resource.id === editingStudentResourceId)?.original_filename)) && (
                              <span className="mt-1 block truncate text-[11px] text-stone-500">
                                {resourceFile?.name || studentResources.find((resource) => resource.id === editingStudentResourceId)?.original_filename}
                              </span>
                            )}
                          </label>
                          <label className="block text-xs text-stone-400">
                            Data table content
                            <TiptapEditor
                              value={resourceDraft.body}
                              onChange={(body) => setResourceDraft((previous) => ({ ...previous, body }))}
                              onHtmlChange={setResourceBodyHtml}
                              placeholder="Write content or insert a table with the toolbar."
                              ariaLabel="Data table content"
                            />
                          </label>
                        </>
                      )}

                      {(resourceDraft.type === "note" || resourceDraft.type === "quiz") && (
                        <label className="block text-xs text-stone-400">
                          {resourceDraft.type === "quiz" ? "Practice prompt" : "Notes"}
                          <TiptapEditor
                            value={resourceDraft.body}
                            onChange={(body) => setResourceDraft((previous) => ({ ...previous, body }))}
                            onHtmlChange={setResourceBodyHtml}
                            placeholder={resourceDraft.type === "quiz" ? "Write a practice exercise or prompt for the student." : "Add the material notes the student should review."}
                            ariaLabel={resourceDraft.type === "quiz" ? "Practice prompt" : "Notes"}
                          />
                        </label>
                      )}

                      {resourceDraft.type === "flashcard" && (
                        <>
                          <label className="block text-xs text-stone-400">
                            Front / Question
                            <TiptapEditor
                              value={resourceDraft.question}
                              onChange={(question) => setResourceDraft((previous) => ({ ...previous, question }))}
                              onHtmlChange={setResourceQuestionHtml}
                              placeholder="What is the term for … ?"
                              ariaLabel="Flashcard front question"
                            />
                          </label>
                          <label className="block text-xs text-stone-400">
                            Back / Answer
                            <TiptapEditor
                              value={resourceDraft.answer}
                              onChange={(answer) => setResourceDraft((previous) => ({ ...previous, answer }))}
                              onHtmlChange={setResourceAnswerHtml}
                              placeholder="A clear, student-friendly definition or explanation."
                              ariaLabel="Flashcard back answer"
                            />
                          </label>
                          <label className="block text-xs text-stone-400">
                            Optional explanation
                            <TiptapEditor
                              value={resourceDraft.explanation}
                              onChange={(explanation) => setResourceDraft((previous) => ({ ...previous, explanation }))}
                              onHtmlChange={setResourceExplanationHtml}
                              placeholder="Optional AI-friendly nuance or extra context."
                              ariaLabel="Optional flashcard explanation"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={addFlashcardToDeck}
                            className="w-full rounded-md border border-border px-4 py-2.5 text-xs text-stone-200 transition hover:border-amber-500/40 hover:text-amber-400"
                          >
                            {editingFlashcardIndex === null ? "+ Add Card to Deck" : "Update Card"}
                          </button>
                          <FlashcardDraftList
                            cards={resourceDraft.cards}
                            onEdit={(index) => {
                              const card = resourceDraft.cards[index];
                              if (!card) return;
                              setEditingFlashcardIndex(index);
                              setResourceDraft((previous) => ({
                                ...previous,
                                question: card.front,
                                answer: card.back,
                                explanation: card.explanation || "",
                              }));
                              setResourceQuestionHtml(card.front);
                              setResourceAnswerHtml(card.back);
                              setResourceExplanationHtml(card.explanation || "");
                              setResourceStatus(null);
                            }}
                            onMove={(index, direction) => {
                              const destination = index + direction;
                              if (destination < 0 || destination >= resourceDraft.cards.length) return;
                              setResourceDraft((previous) => {
                                const cards = [...previous.cards];
                                [cards[index], cards[destination]] = [cards[destination], cards[index]];
                                return { ...previous, cards };
                              });
                              if (editingFlashcardIndex === index) setEditingFlashcardIndex(destination);
                              else if (editingFlashcardIndex === destination) setEditingFlashcardIndex(index);
                            }}
                            onRemove={(index) => setDeleteConfirmation({
                              title: `Remove flashcard ${index + 1}?`,
                              description: "Are you sure you want to remove this card from the draft deck? This action cannot be undone.",
                              onConfirm: () => {
                                setResourceDraft((previous) => ({
                                  ...previous,
                                  cards: previous.cards.filter((_, cardIndex) => cardIndex !== index),
                                }));
                                setEditingFlashcardIndex((current) => current === index ? null : current !== null && current > index ? current - 1 : current);
                              },
                            })}
                          />
                        </>
                      )}

                      <button type="button" disabled={isSavingResourceDraft || isSavingLessonResources} onClick={() => void saveStudentResource()} className="w-full rounded-md bg-amber-500/20 px-4 py-2.5 text-xs text-amber-400 transition hover:bg-amber-500/30 disabled:cursor-wait disabled:opacity-50">
                        {isSavingResourceDraft || isSavingLessonResources ? "Saving..." : editingStudentResourceId || editingLessonResourceId
                          ? resourceDraft.type === "flashcard" ? "Update Deck" : "Update resource"
                          : resourceDraft.type === "data_table" ? "Save Data Table" : resourceDraft.type === "flashcard" ? "Save Deck" : "Save resource"}
                      </button>
                      {(editingStudentResourceId || editingLessonResourceId || isManualLessonResourceOpen) && <button type="button" disabled={isSavingResourceDraft || isSavingLessonResources} onClick={cancelStudentResourceEdit} className="w-full rounded-md border border-border px-4 py-2.5 text-xs text-stone-300 transition hover:border-stone-300 hover:text-stone-100 disabled:opacity-50">Cancel</button>}
                      {resourceStatus && <p role="status" className="text-xs leading-relaxed text-amber-400">{resourceStatus}</p>}
                    </fieldset>
                  </div>

                  {activeResourceType === "flashcard" ? (
                  <div className="w-full min-w-0 rounded-2xl border border-border bg-[#0b1018] p-5 shadow-[0_0_0_1px_rgba(255,255,255,0.02)]">
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-400">Deck Preview</p>
                        <h3 className="mt-1 font-sans text-xl font-semibold text-stone-100">Live Student Card Preview</h3>
                      </div>
                      <span className="rounded-full border border-border bg-surface px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-stone-300">
                        {collectStudentFlashcards(studentResources).length} saved cards
                      </span>
                    </div>

                    <p className="mb-3 text-xs font-medium text-stone-400">{resourceDraft.title.trim() || "Untitled flashcard"}</p>
                    <div className="relative mb-6 h-[280px] w-full [perspective:1600px]">
                      <div
                        role="button"
                        tabIndex={0}
                        aria-label={draftFlashcardFlipped ? "Draft flashcard answer; activate to show question" : "Draft flashcard question; activate to show answer"}
                        onClick={() => setDraftFlashcardFlipped((current) => !current)}
                        onKeyDown={(event) => {
                          if (event.target !== event.currentTarget || !["Enter", " "].includes(event.key)) return;
                          event.preventDefault();
                          setDraftFlashcardFlipped((current) => !current);
                        }}
                        className={`relative h-full w-full cursor-pointer rounded-2xl border border-[#2b3342] bg-[#10181f] p-5 text-left shadow-[0_24px_60px_rgba(0,0,0,0.4)] transition-transform duration-700 [transform-style:preserve-3d] ${draftFlashcardFlipped ? "[transform:rotateY(180deg)]" : ""}`}
                      >
                        <div className="absolute inset-0 flex flex-col justify-between rounded-2xl p-5 [backface-visibility:hidden]">
                          <div className="flex items-center justify-between gap-2"><span className="text-[10px]  uppercase tracking-[0.16em] text-amber-400">Draft question</span><span className="rounded-full border border-amber-500/40 bg-amber-500/20 px-2 py-1 text-[10px]  uppercase text-amber-400">Question</span></div>
                          <div className="max-h-[170px] overflow-y-auto break-words text-xl leading-snug text-stone-100"><ResourceRichTextPreview html={resourceQuestionHtml} fallback="Your question will appear here as you type." /></div>
                          <div className="flex justify-center"><span className="rounded-full border border-border bg-surface px-4 py-2 text-[11px]  text-stone-300">See answer</span></div>
                        </div>
                        <div className="absolute inset-0 flex flex-col justify-between rounded-2xl p-5 [backface-visibility:hidden] [transform:rotateY(180deg)]">
                          <div className="flex items-center justify-between gap-2"><span className="text-[10px]  uppercase tracking-[0.16em] text-emerald-300">Draft answer</span><span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px]  uppercase text-emerald-200">Key idea</span></div>
                          <div className="max-h-[170px] overflow-y-auto break-words text-lg leading-relaxed text-stone-100"><ResourceRichTextPreview html={resourceAnswerHtml} fallback="Your answer will appear here as you type." />{resourceDraft.explanation.trim() && <ResourceRichTextPreview html={resourceExplanationHtml} fallback="" className="mt-3 text-xs leading-relaxed text-stone-400" />}</div>
                          <div className="flex justify-center"><span className="rounded-full border border-border bg-surface px-4 py-2 text-[11px]  text-stone-300">Flip back</span></div>
                        </div>
                      </div>
                    </div>

                    <h4 className="mb-3 border-t border-border pt-4 text-xs font-semibold uppercase tracking-[0.12em] text-stone-400">Saved deck</h4>

                    {(() => {
                      const flashcards = collectStudentFlashcards(studentResources);
                      const currentFlashcard = flashcards[flashcardIndex] || null;
                      return currentFlashcard ? (
                        <>
                          <div className="relative h-[360px] w-full [perspective:1800px]">
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() => setFlashcardFlipped((current) => !current)}
                              onKeyDown={(event) => {
                                if (event.target !== event.currentTarget || !["Enter", " "].includes(event.key)) return;
                                event.preventDefault();
                                setFlashcardFlipped((current) => !current);
                              }}
                              className={`relative h-full w-full rounded-2xl border border-[#2b3342] bg-[#10181f] p-6 text-left shadow-[0_24px_60px_rgba(0,0,0,0.45)] transition-transform duration-700 [transform-style:preserve-3d] ${flashcardFlipped ? "[transform:rotateY(180deg)]" : ""}`}
                            >
                              <div className="absolute inset-0 flex flex-col justify-between rounded-2xl p-5 [backface-visibility:hidden]">
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px]  uppercase tracking-[0.18em] text-amber-400">{flashcardIndex + 1} / {flashcards.length}</span>
                                  <span className="rounded-full border border-amber-500/40 bg-amber-500/20 px-2 py-1 text-[10px]  uppercase tracking-[0.12em] text-amber-400">Term</span>
                                </div>
                                <div className="flex-1 pt-8">
                                  <MarkdownContent value={currentFlashcard.front} className="text-2xl leading-snug text-stone-100" />
                                </div>
                                <div className="flex justify-center">
                                  <span className="rounded-full border border-border bg-surface px-4 py-2 text-[11px]  text-stone-300">See answer</span>
                                </div>
                              </div>

                              <div className="absolute inset-0 flex flex-col justify-between rounded-2xl p-5 [backface-visibility:hidden] [transform:rotateY(180deg)]">
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px]  uppercase tracking-[0.18em] text-emerald-300">Answer</span>
                                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px]  uppercase tracking-[0.12em] text-emerald-200">Key idea</span>
                                </div>
                                <div className="flex-1 pt-8">
                                  <MarkdownContent value={currentFlashcard.back || "No answer yet."} className="text-xl leading-relaxed text-stone-100" />
                                  {currentFlashcard.explanation && (
                                    <div className="mt-5">
                                      <button
                                        type="button"
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          setShowFlashcardExplanation((value) => !value);
                                        }}
                                        className="rounded-full border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-[10px]  uppercase tracking-[0.14em] text-sky-200"
                                      >
                                        {showFlashcardExplanation ? "Hide note" : "Show note"}
                                      </button>
                                      {showFlashcardExplanation && <MarkdownContent value={currentFlashcard.explanation} className="mt-3 text-sm leading-relaxed text-stone-300" />}
                                    </div>
                                  )}
                                </div>
                                <div className="flex justify-center">
                                  <span className="rounded-full border border-border bg-surface px-4 py-2 text-[11px]  text-stone-300">Flip back</span>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="mt-5 flex items-center justify-between gap-3">
                            <button type="button" onClick={() => setFlashcardIndex((index) => (index === 0 ? flashcards.length - 1 : index - 1))} className="rounded-md border border-border bg-surface px-3 py-2 text-xs  text-stone-300 hover:text-stone-100">
                              Previous
                            </button>
                            <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-stone-500">
                              <button type="button" onClick={() => setRightCount((count) => count + 1)} className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-emerald-300">
                                Right
                              </button>
                              <button type="button" onClick={() => setWrongCount((count) => count + 1)} className="rounded-full border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-red-300">
                                Wrong
                              </button>
                            </div>
                            <button type="button" onClick={() => setFlashcardIndex((index) => (index + 1) % flashcards.length)} className="rounded-md border border-border bg-surface px-3 py-2 text-xs  text-stone-300 hover:text-stone-100">
                              Next
                            </button>
                          </div>

                          <div className="mt-4 flex items-center justify-between rounded-xl border border-border bg-background px-3 py-2 text-[10px] uppercase tracking-[0.14em] text-stone-500">
                            <span>Right: {rightCount}</span>
                            <span>Wrong: {wrongCount}</span>
                          </div>
                        </>
                      ) : (
                        <div className="rounded-xl border border-dashed border-border bg-background p-6 text-center text-sm text-stone-500">
                          No flashcards saved for this active student and lesson yet.
                        </div>
                      );
                    })()}
                  </div>
                  ) : (
                    <DraftResourcePreview
                      type={activeResourceType}
                      title={resourceDraft.title.trim()}
                      body={resourceDraft.body.trim() ? resourceBodyHtml : ""}
                      bodyHtml={resourceBodyHtml}
                      href={activeResourceType === "data_table" && resourceFile
                        ? resourceFilePreviewUrl
                        : resourceInputMode === "upload"
                          ? activeResourceType === "audio" ? audioFilePreviewUrl : resourceFilePreviewUrl
                          : getResourcePreviewHref(resourceDraft.linkUrl)}
                      mediaType={resourceFile ? getSupportedResourceMediaType(resourceFile) || undefined : audioFile ? getSupportedResourceMediaType(audioFile) || undefined : undefined}
                      filename={resourceFile?.name || audioFile?.name}
                    />
                  )}
                </div>

                <div className="rounded-2xl border border-border bg-background p-5">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-400">Library</p>
                      <h4 className="mt-1 font-sans text-lg font-semibold text-stone-100">Saved resources</h4>
                    </div>
                    <span className="rounded-full border border-border bg-surface px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-stone-300">
                      {studentResources.length} items
                    </span>
                  </div>

                  {studentResources.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border bg-[#0b1018] px-4 py-5 text-sm text-stone-500">
                      No resources yet for the active student in this lesson context.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {studentResources.map((resource) => {
                        const isDataTable = resource.resource_type === "data_table" || isDataTableResourceTitle(resource.title);
                        const resourceTitle = isDataTable ? getDataTableResourceTitle(resource.title) : resource.title;
                        const resourceCards = getResourceFlashcards(resource);
                        const isFlashcardDeck = resource.resource_type === "flashcard" || resource.resource_type === "flashcards";
                        const isExpanded = expandedStudentResourceIds.has(resource.id);
                        const previewId = `saved-resource-preview-${resource.id}`;
                        return (
                          <div key={resource.id} className="rounded-xl border border-border bg-surface/60 p-4">
                            <div className="flex items-start justify-between gap-3">
                              <button
                                type="button"
                                onClick={() => setExpandedStudentResourceIds((current) => {
                                  const next = new Set(current);
                                  if (next.has(resource.id)) next.delete(resource.id);
                                  else next.add(resource.id);
                                  return next;
                                })}
                                aria-expanded={isExpanded}
                                aria-controls={previewId}
                                className="flex min-w-0 flex-1 items-start gap-2 text-left"
                              >
                                {isExpanded ? <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" /> : <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />}
                                <span className="min-w-0">
                                  <span className="block truncate text-sm font-semibold text-stone-100">{resourceTitle}</span>
                                  <span className="mt-1 block text-[10px] uppercase tracking-[0.12em] text-stone-500">
                                    {isFlashcardDeck ? `Flashcard deck · ${resourceCards.length} ${resourceCards.length === 1 ? "card" : "cards"}` : resource.resource_type}
                                  </span>
                                </span>
                              </button>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => editStudentResource(resource)}
                                  className="rounded-md p-1.5 text-stone-500 transition hover:bg-amber-500/10 hover:text-amber-400"
                                  aria-label={`Edit ${resource.title}`}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmation({
                                    title: `Delete ${resource.title}?`,
                                    description: "This permanently deletes the saved student resource. This action cannot be undone.",
                                    onConfirm: () => deleteStudentResource(resource),
                                  })}
                                  className="rounded-md p-1.5 text-stone-500 transition hover:bg-red-500/10 hover:text-red-400"
                                  aria-label={`Delete ${resource.title}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                            {isExpanded && (
                              <div id={previewId} className="mt-4 border-t border-border pt-4">
                                <SavedResourcePreview resource={resource} title={resourceTitle} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
              </div>
            </div>
          </section>}
          <LearningSidebar
            open={resourceStudyHubPreviewOpen}
            previewResources={resourceStudyHubPreviewResources}
            initialTab={studyHubTabByResourceType[activeResourceType]}
            words={[]}
            notes={[]}
            onClose={() => setResourceStudyHubPreviewOpen(false)}
            onSaveNote={() => undefined}
            onRemoveWord={() => undefined}
          />
          </div>
          </LessonBuilderFormattingContext.Provider>
        </>}

        {activeTab === "evaluation" && (
          <section className="space-y-6" aria-label="Student evaluation workspace">
            <div className="flex gap-2 border-b border-border" role="tablist" aria-label="Evaluation type">
              <button
                type="button"
                role="tab"
                aria-selected={evaluationSubTab === "lessons"}
                onClick={() => setEvaluationSubTab("lessons")}
                className={`border-b-2 px-4 py-3 text-xs transition ${evaluationSubTab === "lessons" ? "border-amber-500/40 text-amber-300" : "border-transparent text-stone-500 hover:text-stone-200"}`}
              >
                Lesson Evaluations
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={evaluationSubTab === "tests"}
                onClick={() => {
                  setRequestedTestAttemptId(null);
                  setRequestedTestAttemptStatus(undefined);
                  setEvaluationSubTab("tests");
                }}
                className={`border-b-2 px-4 py-3 text-xs transition ${evaluationSubTab === "tests" ? "border-amber-500/40 text-amber-300" : "border-transparent text-stone-500 hover:text-stone-200"}`}
              >
                Test Evaluations
              </button>
            </div>
            {evaluationSubTab === "lessons" ? <div className="space-y-6">
            <div className="space-y-4 rounded-xl border border-border bg-surface/60 p-5">
              <div className="grid gap-4 md:grid-cols-2">
              <label className="block text-xs font-medium text-stone-400">
                Select Student
                <select
                  value={selectedStudentId || ""}
                  disabled={openingSubmissionId !== null}
                  onChange={(event) => {
                    const student = students.find((candidate) => candidate.id === event.target.value);
                    if (!student) {
                      clearEvaluationSelection();
                    } else {
                      submissionOpenRequestRef.current += 1;
                      setOpeningSubmissionId(null);
                      setCanonicalSubmissionAnswers(null);
                      setSelectedStudentId(student.id);
                      setReviewSubmissionId(null);
                      setReviewSubmissionLessonId(null);
                      setDatabaseLessonId(null);
                      setWorkstationState((previous) => ({
                        ...previous,
                        submission: undefined,
                        studentProfile: student.profile,
                        evaluation: { scores: { task: 4, coherence: 4, lexical: 3, grammar: 4 }, comments: "", criterionFeedback: {}, published: false },
                      }));
                      setIsPendingSubmissionsExpanded(true);
                    }
                  }}
                  className="mt-2 w-full rounded-md border border-border bg-background px-3 py-2.5 text-sm text-stone-200 [color-scheme:dark]"
                  aria-label="Select student for evaluation"
                >
                  <option value="">Select a student</option>
                  {students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
                </select>
              </label>
              <label className="block text-xs font-medium text-stone-400">
                Select Submission / Lesson
                <select
                  value={reviewSubmissionId || ""}
                  onChange={(event) => {
                    if (event.target.value) {
                      void openSubmissionForReview(event.target.value);
                    } else {
                      submissionOpenRequestRef.current += 1;
                      setOpeningSubmissionId(null);
                      setCanonicalSubmissionAnswers(null);
                      setReviewSubmissionId(null);
                      setReviewSubmissionLessonId(null);
                      setDatabaseLessonId(null);
                      setWorkstationState((previous) => ({ ...previous, submission: undefined }));
                    }
                  }}
                  disabled={!selectedStudent || openingSubmissionId !== null}
                  className="mt-2 w-full rounded-md border border-border bg-background px-3 py-2.5 text-sm text-stone-200 [color-scheme:dark] disabled:cursor-not-allowed disabled:opacity-50"
                  aria-label="Select submitted assignment"
                >
                  <option value="">{selectedStudentEvaluationSubmissions.length ? "Select a submission" : "No submissions for this student"}</option>
                  {selectedStudentEvaluationSubmissions.map((submission) => {
                    const lessonTitle = createdLessons.find((lesson) => lesson.id === submission.lessonId)?.title || "Lesson";
                    const submittedDate = submission.submittedAt ? new Date(submission.submittedAt).toLocaleString() : "Date unavailable";
                    const statusLabel = submission.status.replace(/_/g, " ");
                    return <option key={submission.id} value={submission.id}>{lessonTitle} ({submittedDate}) · {submission.evaluationStatus} · {statusLabel}</option>;
                  })}
                </select>
              </label>
              </div>
            </div>

            {selectedStudent && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface/40 px-4 py-3" aria-label="Read-only student context">
                <span className="text-sm font-semibold text-stone-200">{selectedStudent.name}</span>
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-300">Level: {selectedStudent.profile.targetLevel || selectedStudent.profile.level || "Not set"}</span>
                <span className="text-xs text-stone-400">Core Goal: {selectedStudent.profile.targetGoal?.trim() || "Not set"}</span>
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-stone-400">
                  Weaknesses:
                  {selectedStudent.profile.weaknesses.length
                    ? selectedStudent.profile.weaknesses.map((weakness) => <span key={weakness} className="rounded-md border border-border bg-background px-2 py-0.5 text-stone-300">{weakness}</span>)
                    : <span>Not set</span>}
                </span>
              </div>
            )}

            {!reviewSubmissionId ? (
              <div className="rounded-xl border border-border bg-surface/60 p-5">
                <button
                  type="button"
                  onClick={() => setIsPendingSubmissionsExpanded((expanded) => !expanded)}
                  aria-expanded={isPendingSubmissionsExpanded}
                  aria-controls="evaluation-pending-submissions-list"
                  className="flex w-full flex-wrap items-center justify-between gap-3 border-b border-border pb-4 text-left"
                >
                  <div>
                    <h2 className="font-sans text-xl font-semibold text-stone-100">Pending Submissions Queue</h2>
                    <p className="mt-1 text-sm text-stone-400">Select a student submission to open its evaluation workspace.</p>
                  </div>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300">{filteredEvaluationSubmissions.length} {evaluationStatusFilter}</span>
                    <ChevronDown className={`h-4 w-4 text-stone-400 transition-transform ${isPendingSubmissionsExpanded ? "rotate-180" : ""}`} aria-hidden="true" />
                  </span>
                </button>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-4">
                  <div className="flex flex-wrap gap-2" role="tablist" aria-label="Evaluation status filter">
                    {(["pending", "published", "archived", "all"] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        role="tab"
                        aria-selected={evaluationStatusFilter === status}
                        onClick={() => setEvaluationStatusFilter(status)}
                        className={`rounded-md border px-3 py-1.5 text-xs capitalize transition ${evaluationStatusFilter === status ? "border-amber-500/40 bg-amber-500/10 text-amber-300" : "border-border text-stone-400 hover:text-stone-200"}`}
                      >
                        {status === "all" ? "All" : status}
                      </button>
                    ))}
                  </div>
                  <label className="min-w-[220px] flex-1 sm:max-w-sm">
                    <span className="sr-only">Search student or lesson</span>
                    <input
                      type="search"
                      value={evaluationSearch}
                      onChange={(event) => setEvaluationSearch(event.target.value)}
                      placeholder="Search student or lesson..."
                      className="h-9 w-full rounded-md border border-border bg-background px-3 text-xs text-stone-200 outline-none placeholder:text-stone-600 focus:border-amber-500/40"
                    />
                  </label>
                </div>
                {isPendingSubmissionsExpanded && <div id="evaluation-pending-submissions-list" className="pointer-events-auto max-h-[380px] overflow-y-auto overscroll-contain">
                {pendingSubmissionError && <p role="alert" className="mt-4 text-sm text-red-300">{pendingSubmissionError}</p>}
                {filteredEvaluationSubmissions.length > 0 ? (
                  <ul className="divide-y divide-border">
                    {filteredEvaluationSubmissions.map((submission) => {
                      const studentName = students.find((student) => student.id === submission.studentId || student.token === submission.studentId)?.name || "Student";
                      const lessonTitle = createdLessons.find((lesson) => lesson.id === submission.lessonId)?.title || "Lesson submission";
                      return (
                        <li key={submission.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-stone-200">{studentName}</p>
                            <p className="truncate text-xs text-stone-400">{lessonTitle}</p>
                            <p className="mt-1 text-[10px] text-stone-500">{submission.submittedAt ? new Date(submission.submittedAt).toLocaleString() : "Submission date unavailable"}</p>
                            <span className={`mt-2 inline-flex rounded-full border px-2 py-0.5 text-[10px] capitalize ${submission.evaluationStatus === "published" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" : submission.evaluationStatus === "archived" ? "border-slate-500/30 bg-slate-500/10 text-slate-300" : "border-amber-500/30 bg-amber-500/10 text-amber-300"}`}>{submission.evaluationStatus}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button type="button" onClick={() => void openSubmissionForReview(submission.id)} disabled={openingSubmissionId !== null} className="shrink-0 rounded-md border border-amber-500/40 px-3 py-2 text-xs text-amber-400 transition hover:bg-amber-500/20 disabled:cursor-wait disabled:opacity-50">{openingSubmissionId === submission.id ? "Loading..." : submission.evaluationStatus === "pending" ? "Review" : "Re-open"}</button>
                            {submission.evaluationStatus === "published" && <button type="button" onClick={() => void updateLessonEvaluationArchiveStatus(submission, "archived")} className="shrink-0 rounded-md border border-border px-3 py-2 text-xs text-stone-300 transition hover:border-rose-500/40 hover:text-rose-300">Archive</button>}
                            {submission.evaluationStatus === "archived" && evaluationStatusFilter === "archived" && <button type="button" onClick={() => void updateLessonEvaluationArchiveStatus(submission, "published")} className="shrink-0 rounded-md border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300 transition hover:bg-emerald-500/10">Restore / Unarchive</button>}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : !pendingSubmissionError ? <p className="mt-4 text-sm text-stone-500">No {evaluationStatusFilter === "all" ? "" : `${evaluationStatusFilter} `}evaluations match this search.</p> : null}
                </div>}
              </div>
            ) : selectedReviewSubmission && selectedStudent && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-400">Submission Review Workspace</p>
                    <h2 className="mt-1 font-sans text-xl font-semibold text-stone-100">{selectedStudent.name}&apos;s answers</h2>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <p className="text-xs text-stone-400">{selectedReviewLesson?.title || "Lesson"} · {selectedReviewSubmission.submittedAt ? new Date(selectedReviewSubmission.submittedAt).toLocaleString() : "Submission date unavailable"}</p>
                      {isLegacyEvaluationSubmission && <span
                        title="This module uses legacy evaluation mapping; manual review may be needed."
                        className="rounded border border-stone-600/50 bg-stone-800/50 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-stone-400"
                      >Legacy</span>}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 text-xs text-stone-300">
                      <input
                        type="checkbox"
                        checked={selectedReviewSubmission.submission.allowResubmission === true}
                        disabled={resubmissionSavingId === selectedReviewSubmission.id}
                        onChange={(event) => void handleAllowResubmissionChange(event.target.checked)}
                        className="h-4 w-4 accent-amber-500"
                        aria-label="Allow this student to edit and resubmit this lesson"
                      />
                      <span>{resubmissionSavingId === selectedReviewSubmission.id ? "Updating access..." : "Allow Resubmission"}</span>
                    </label>
                    <span className={`w-fit rounded-sm border px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${submissionStateClass}`}>{submissionState}</span>
                  </div>
                </div>
                {resubmissionError && <p role="alert" className="rounded-md border border-red-500/30 bg-red-950/30 px-3 py-2 text-sm text-red-200">{resubmissionError}</p>}
                {pendingSubmissionError && <p role="alert" className="rounded-md border border-red-500/30 bg-red-950/30 px-3 py-2 text-sm text-red-200">{pendingSubmissionError}</p>}
                {openingSubmissionId && <p role="status" className="text-sm text-stone-400">Loading the selected submission and lesson context...</p>}
                <SubmissionEvaluator
                  key={`${reviewSubmissionId}:${selectedStudent.id}:${reviewHydrationKey}`}
                  lessonId={selectedReviewSubmission.lessonId}
                  studentId={selectedStudent.id}
                  pendingSubmissionId={selectedReviewSubmission.id}
                  instructorId={instructorId}
                  studentName={selectedStudent.name}
                  reportCardStages={evaluationReviewStages}
                  useProvidedReportStages={isV2EvaluationModule}
                  usePostgres
                  evaluation={workstationState.evaluation}
                  onUpdateEvaluation={(evaluation: LessonEvaluation) => setWorkstationState((previous) => ({ ...previous, evaluation }))}
                  onSubmissionAnswersLoaded={(answers, rawAnswers) => {
                    if (rawAnswers !== null && rawAnswers !== undefined) {
                      setCanonicalSubmissionAnswers({
                        submissionId: selectedReviewSubmission.id,
                        answers: rawAnswers,
                      });
                    }
                    if (answers === null || answers === undefined) return;
                    const normalizedAnswers = normalizeSubmissionAnswers(
                      answers,
                      `fresh instructor evaluation submission ${selectedReviewSubmission.id}`,
                    );
                    setWorkstationState((previous) => ({
                      ...previous,
                      submission: {
                        ...selectedReviewSubmission.submission,
                        ...previous.submission,
                        ...normalizedAnswers,
                        status: selectedReviewSubmission.submission.status,
                        allowResubmission: selectedReviewSubmission.submission.allowResubmission,
                      },
                    }));
                  }}
                  onRetryStageHydration={async (submissionId, stageId) => {
                    if (reviewSubmissionIdRef.current !== submissionId
                      || selectedReviewSubmission.id !== submissionId
                      || !evaluationReviewStages.some((stage) => stage.id === stageId)) {
                      throw new Error("The selected submission changed before stage hydration could retry.");
                    }
                    if (!reviewSubmissionLessonId
                      || activeLessonIdRef.current !== reviewSubmissionLessonId
                      || isDirty) {
                      throw new Error("The lesson stage source is unavailable for retry.");
                    }
                    const lesson = await getLessonBaseById(reviewSubmissionLessonId);
                    if (!lesson
                      || lesson.id !== reviewSubmissionLessonId
                      || reviewSubmissionIdRef.current !== submissionId
                      || activeLessonIdRef.current !== lesson.id) {
                      throw new Error("The selected submission lesson could not be refreshed.");
                    }
                    setCreatedLessons((current) => current.some((item) => item.id === lesson.id)
                      ? current.map((item) => item.id === lesson.id ? lesson : item)
                      : [...current, lesson]);
                    if (activeLessonIdRef.current === lesson.id) {
                      setWorkstationState((previous) => ({
                        ...previous,
                        content: lesson.content || {},
                      }));
                    }
                  }}
                  onSaveDraft={async (feedback: FeedbackPayload, publishToStudent = false) => {
                    const evaluation = {
                      ...workstationState.evaluation,
                      scores: feedback.scores,
                      totalScore: feedback.totalScore,
                      criterionFeedback: feedback.criterionFeedback,
                      comments: feedback.comments,
                      stageFeedback: feedback.stageFeedback,
                      stageScores: feedback.stageScores,
                      stageRubricScales: feedback.stageRubricScales,
                      taskScores: feedback.taskScores,
                      taskRubricScales: feedback.taskRubricScales,
                      taskAnswerOverrides: feedback.taskAnswerOverrides,
                      taskModelAnswerOverrides: feedback.taskModelAnswerOverrides,
                      taskOverrideAudit: feedback.taskOverrideAudit,
                      globalRubricScale: feedback.globalRubricScale,
                      reportCardScoreOverrides: feedback.reportCardScoreOverrides,
                      taskRubricFeedback: feedback.taskRubricFeedback,
                      taskResponseAnnotations: feedback.taskResponseAnnotations,
                      taskFeedback: feedback.taskFeedback,
                      inlineCorrections: feedback.inlineCorrections,
                      taskVoiceFeedback: feedback.taskVoiceFeedback,
                      stageVoiceFeedback: feedback.stageVoiceFeedback,
                      published: publishToStudent,
                      evaluationStatus: publishToStudent
                        ? "published"
                        : workstationState.evaluation?.evaluationStatus || "pending",
                      archivedAt: publishToStudent ? null : workstationState.evaluation?.archivedAt,
                      archivedBy: publishToStudent ? null : workstationState.evaluation?.archivedBy,
                    };
                    const saved = await saveInstructorFeedback(
                      selectedReviewSubmission.lessonId,
                      selectedStudent.id,
                      evaluation,
                      selectedReviewSubmission.id,
                      publishToStudent,
                    );
                    if (reviewSubmissionIdRef.current !== selectedReviewSubmission.id) return;
                    setWorkstationState((previous) => ({ ...previous, submission: saved.submission || previous.submission, evaluation: saved.evaluation }));
                    if (publishToStudent) {
                      const rubricValues = ["task", "coherence", "lexical", "grammar"]
                        .map((criterion) => Number(feedback.scores[criterion]))
                        .filter(Number.isFinite);
                      const averageScore = rubricValues.length
                        ? Number((rubricValues.reduce((total, score) => total + score, 0) / rubricValues.length * 20).toFixed(1))
                        : null;
                      setSubmittedAssignments((current) => current.map((item) => item.lessonId === selectedReviewSubmission.lessonId
                        && item.studentId === selectedReviewSubmission.studentId
                        ? { ...item, evaluationStatus: "published", evaluationScore: feedback.totalScore, evaluationArchivedAt: null }
                        : item));
                      setEvaluationArchiveEntries((current) => {
                        const entry: EvaluationArchiveEntry = {
                          submission_id: selectedReviewSubmission.id,
                          student_id: selectedReviewSubmission.studentId,
                          assignment_id: selectedReviewSubmission.lessonId,
                          title: createdLessons.find((lesson) => lesson.id === selectedReviewSubmission.lessonId)?.title || "Lesson",
                          submitted_at: selectedReviewSubmission.submittedAt,
                          status: "published",
                          assignment_type: "lesson",
                          average_score: averageScore,
                          max_score: null,
                          archived_at: null,
                        };
                        return [entry, ...current.filter((item) => (
                          item.assignment_type !== "lesson"
                          || item.assignment_id !== entry.assignment_id
                          || item.student_id !== entry.student_id
                        ))];
                      });
                      setPublishStatus("Published evaluation changes saved and synced with student view.");
                    } else {
                      setPublishStatus("Evaluation draft saved. It has not been sent to the student.");
                    }
                  }}
                  onSubmitFeedback={async (feedback: FeedbackPayload) => {
                    const evaluation = {
                      ...workstationState.evaluation,
                      scores: feedback.scores,
                      totalScore: feedback.totalScore,
                      criterionFeedback: feedback.criterionFeedback,
                      comments: feedback.comments,
                      stageFeedback: feedback.stageFeedback,
                      stageScores: feedback.stageScores,
                      stageRubricScales: feedback.stageRubricScales,
                      taskScores: feedback.taskScores,
                      taskRubricScales: feedback.taskRubricScales,
                      taskAnswerOverrides: feedback.taskAnswerOverrides,
                      taskModelAnswerOverrides: feedback.taskModelAnswerOverrides,
                      taskOverrideAudit: feedback.taskOverrideAudit,
                      globalRubricScale: feedback.globalRubricScale,
                      reportCardScoreOverrides: feedback.reportCardScoreOverrides,
                      taskRubricFeedback: feedback.taskRubricFeedback,
                      taskResponseAnnotations: feedback.taskResponseAnnotations,
                      taskFeedback: feedback.taskFeedback,
                      inlineCorrections: feedback.inlineCorrections,
                      taskVoiceFeedback: feedback.taskVoiceFeedback,
                      stageVoiceFeedback: feedback.stageVoiceFeedback,
                      published: true,
                    };
                    const saved = await saveInstructorFeedback(selectedReviewSubmission.lessonId, selectedStudent.id, evaluation, selectedReviewSubmission.id);
                    if (reviewSubmissionIdRef.current !== selectedReviewSubmission.id) return;
                    setWorkstationState((previous) => ({ ...previous, submission: saved.submission || previous.submission, evaluation: saved.evaluation }));
                    const rubricValues = ["task", "coherence", "lexical", "grammar"]
                      .map((criterion) => Number(feedback.scores[criterion]))
                      .filter(Number.isFinite);
                    const averageScore = rubricValues.length
                      ? Number((rubricValues.reduce((total, score) => total + score, 0) / rubricValues.length * 20).toFixed(1))
                      : null;
                    const pendingRecordsResolved = pendingSubmissions.filter((item) => (
                      item.lessonId === selectedReviewSubmission.lessonId
                      && item.studentId === selectedReviewSubmission.studentId
                    )).length;
                    setSubmittedAssignments((current) => current.map((item) => item.lessonId === selectedReviewSubmission.lessonId
                      && item.studentId === selectedReviewSubmission.studentId
                      ? { ...item, evaluationStatus: "published", evaluationScore: evaluation.totalScore ?? null, evaluationArchivedAt: null }
                      : item));
                    setPendingSubmissions((current) => current.filter((item) => (
                      item.lessonId !== selectedReviewSubmission.lessonId
                      || item.studentId !== selectedReviewSubmission.studentId
                    )));
                    setPendingSubmissionCount((current) => Math.max(0, current - pendingRecordsResolved));
                    setEvaluationArchiveEntries((current) => {
                      const entry: EvaluationArchiveEntry = {
                        submission_id: selectedReviewSubmission.id,
                        student_id: selectedReviewSubmission.studentId,
                        assignment_id: selectedReviewSubmission.lessonId,
                        title: createdLessons.find((lesson) => lesson.id === selectedReviewSubmission.lessonId)?.title || "Lesson",
                        submitted_at: selectedReviewSubmission.submittedAt,
                        status: "published",
                        assignment_type: "lesson",
                        average_score: averageScore,
                        max_score: null,
                        archived_at: null,
                      };
                      return [entry, ...current.filter((item) => (
                        item.assignment_type !== "lesson"
                        || item.assignment_id !== entry.assignment_id
                        || item.student_id !== entry.student_id
                      ))];
                    });
                    setPublishStatus("Strengths, study plan, and evaluation synced with student view!");
                  }}
                />
              </div>
            )}
            </div> : <TestEvaluationPanel
              students={students.map((student) => ({ id: student.id, name: student.name }))}
              initialAttemptId={requestedTestAttemptId}
              initialAttemptStatus={requestedTestAttemptStatus}
              onEvaluationArchiveChange={(entry, attemptId) => setEvaluationArchiveEntries((current) => entry
                ? [entry, ...current.filter((item) => item.submission_id !== attemptId)]
                : current.filter((item) => item.submission_id !== attemptId))}
            />}
          </section>
        )}
      </div>
      {isResourceHubImportOpen && (
        <ResourceHubImportDialog
          instructorId={instructorId}
          importedAssetIds={lessonResources.flatMap((resource) => resource.resourceHubAssetId ? [resource.resourceHubAssetId] : [])}
          onClose={() => setIsResourceHubImportOpen(false)}
          onImport={importResourceHubAssets}
        />
      )}
      {activeTab === "builder" && isSaveBarVisible && <div className="animate-save-bar fixed bottom-6 left-1/2 z-40 -translate-x-1/2 rounded-full border border-slate-800 bg-slate-900/90 px-5 py-2.5 shadow-2xl backdrop-blur">
        {showSuccessCheck && !isDraftDirty ? (
          <span role="status" className="whitespace-nowrap text-sm font-medium text-emerald-400">Saved ✓</span>
        ) : (
          <button
            type="button"
            onClick={handleSaveDraft}
            disabled={saveIndicator === "saving"}
            className="whitespace-nowrap text-sm font-medium text-amber-400 transition hover:text-amber-300 disabled:cursor-wait disabled:opacity-60"
          >
            {saveIndicator === "saving" ? "Saving..." : "Save Changes"}
          </button>
        )}
      </div>}
      <div className={`fixed inset-0 z-[70] bg-black/50 backdrop-blur-sm transition-opacity duration-300 ease-in-out ${guidanceOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"}`} role="presentation" onClick={() => setGuidanceOpen(false)} aria-hidden={!guidanceOpen}>
        <aside className={`absolute right-0 top-0 flex h-full w-full max-w-md flex-col border-l border-amber-500/40 bg-background/95 p-5 text-stone-200 shadow-2xl backdrop-blur-md transition-transform duration-300 ease-in-out ${guidanceOpen ? "translate-x-0" : "translate-x-full"}`} role="dialog" aria-modal={guidanceOpen} aria-labelledby="workstation-guidance-title" onClick={(event) => event.stopPropagation()}>
          <div className="flex items-center justify-between border-b border-border pb-4"><h2 id="workstation-guidance-title" className="flex items-center gap-2 text-sm font-semibold text-amber-400"><Lightbulb className="h-4 w-4" />Lesson Guidance</h2><button type="button" onClick={() => setGuidanceOpen(false)} aria-label="Close lesson guidance" className="rounded-md p-2 text-stone-400 transition hover:bg-white/10 hover:text-stone-100"><X className="h-4 w-4" /></button></div>
          <div className="min-h-0 flex-1 overflow-y-auto py-5"><MarkdownContent value={newLesson.instructorGuidance} className="text-sm leading-relaxed text-stone-300" /></div>
        </aside>
      </div>
  <InstructorChatWidget
    activeStudent={selectedStudent}
    students={students}
        instructorId={instructorId}
    lessonContext={newLesson.title || newLesson.slug || lessonId}
  />
      {assignmentResourceRequest && <LessonAssignmentResourceDialog
        lessonTitle={assignmentResourceRequest.lesson.title}
        targetLabel={assignmentResourceRequest.assignAll
          ? `${assignmentResourceRequest.studentIds.length} active students`
          : students.find((student) => student.id === assignmentResourceRequest.studentIds[0])?.name || "the selected student"}
        resources={Array.isArray(assignmentResourceRequest.lesson.content?.lessonResources)
          ? assignmentResourceRequest.lesson.content.lessonResources as LessonResource[]
          : []}
        isSaving={isSavingAssignmentResources}
        error={assignmentResourceError}
        onCancel={() => setAssignmentResourceRequest(null)}
        onAssign={(options, customResources) => void saveAssignmentWithResources(options, customResources)}
      />}
      {lessonPendingDelete && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="delete-lesson-title" aria-describedby="delete-lesson-warning"><div className="w-full max-w-md rounded-xl border border-red-500/30 bg-surface p-6 shadow-2xl"><h2 id="delete-lesson-title" className="font-sans text-xl font-semibold text-stone-100">Delete lesson permanently?</h2><p id="delete-lesson-warning" className="mt-3 text-sm leading-relaxed text-stone-300">This permanently deletes the lesson, its versions, assignments, submissions, feedback, and lesson-linked student resources. This action cannot be undone.</p><p className="mt-2 truncate text-xs text-amber-400">{lessonPendingDelete.title}</p><div className="mt-6 flex justify-end gap-3"><button type="button" disabled={isDeletingLesson} onClick={() => setLessonPendingDelete(null)} className="rounded-md border border-border px-4 py-2 text-xs  text-stone-300 hover:border-stone-300 disabled:cursor-not-allowed disabled:opacity-50">Cancel</button><button type="button" disabled={isDeletingLesson} onClick={() => void handleDeleteLesson()} className="rounded-md bg-red-500 px-4 py-2 text-xs  text-white hover:bg-red-400 disabled:cursor-wait disabled:opacity-60">{isDeletingLesson ? "Deleting..." : "Delete lesson"}</button></div></div></div>}
      {pendingRecoveryDraft && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="lesson-draft-recovery-title"
            className="w-full max-w-lg rounded-xl border border-amber-500/40 bg-surface p-6 shadow-2xl"
          >
            <h2 id="lesson-draft-recovery-title" className="text-lg font-semibold text-stone-100">Recover local lesson changes?</h2>
            <p className="mt-2 text-sm leading-relaxed text-stone-300">
              This browser has Lesson Builder changes that were not confirmed as saved to the server
              {pendingRecoveryDraft.savedAt ? ` (backed up ${new Date(pendingRecoveryDraft.savedAt).toLocaleString()})` : ""}.
              Restore them to continue, or discard the local copy and use the saved lesson.
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-3">
              <button type="button" onClick={discardLocalBuilderDraft} className="rounded-md border border-border px-4 py-2 text-sm text-stone-300 hover:border-stone-500">
                Use saved lesson
              </button>
              <button type="button" onClick={restoreLocalBuilderDraft} className="rounded-md bg-amber-500/20 px-4 py-2 text-sm font-medium text-amber-300 hover:bg-amber-500/30">
                Restore local changes
              </button>
            </div>
          </section>
        </div>
      )}
      {reauthenticationOpen && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/75 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="workstation-reauth-title"
            className="w-full max-w-md rounded-xl border border-amber-500/40 bg-surface p-6 shadow-2xl"
          >
            <h2 id="workstation-reauth-title" className="text-lg font-semibold text-stone-100">Sign in to restore saving</h2>
            <p className="mt-2 text-sm leading-relaxed text-stone-300">
              Your local draft is protected in this browser. Sign back in with the same instructor account to resume synchronization without leaving this page.
            </p>
            <form onSubmit={(event) => void handleReauthentication(event)} className="mt-5 space-y-4">
              <label className="block text-sm text-stone-300">
                Email address
                <input
                  type="email"
                  name="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  value={reauthenticationEmail}
                  onChange={(event) => setReauthenticationEmail(event.target.value)}
                  className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2.5 text-stone-100 outline-none focus:border-amber-500/40"
                />
              </label>
              <label className="block text-sm text-stone-300">
                Password
                <span className="relative mt-1 block">
                  <input
                    type={showReauthenticationPassword ? "text" : "password"}
                    name="password"
                    autoComplete="current-password"
                    required
                    value={reauthenticationPassword}
                    onChange={(event) => setReauthenticationPassword(event.target.value)}
                    className="w-full rounded-md border border-border bg-background px-3 py-2.5 pr-11 text-stone-100 outline-none focus:border-amber-500/40"
                  />
                  <button
                    type="button"
                    onClick={() => setShowReauthenticationPassword((visible) => !visible)}
                    aria-label={showReauthenticationPassword ? "Hide password" : "Show password"}
                    aria-pressed={showReauthenticationPassword}
                    className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center rounded-r-md text-stone-400 transition hover:text-amber-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500"
                  >
                    {showReauthenticationPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </span>
              </label>
              {reauthenticationError && <p role="alert" className="rounded-md border border-red-500/30 bg-red-950/30 px-3 py-2 text-sm text-red-200">{reauthenticationError}</p>}
              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => setReauthenticationOpen(false)} disabled={reauthenticationLoading} className="rounded-md border border-border px-4 py-2 text-sm text-stone-300 hover:border-stone-500 disabled:opacity-50">
                  Later
                </button>
                <button type="submit" disabled={reauthenticationLoading} className="rounded-md bg-amber-500/20 px-4 py-2 text-sm font-medium text-amber-300 hover:bg-amber-500/30 disabled:cursor-wait disabled:opacity-50">
                  {reauthenticationLoading ? "Signing in..." : "Sign in and sync"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      <DeleteConfirmationDialog request={deleteConfirmation} onCancel={() => setDeleteConfirmation(null)} />
    </div>
  );
}