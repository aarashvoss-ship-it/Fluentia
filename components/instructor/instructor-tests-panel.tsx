"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, FocusEvent, ReactNode, SyntheticEvent } from "react";
import type { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import {
  Archive,
  ArrowLeft,
  Bold,
  BookOpen,
  Code2,
  ChevronDown,
  Copy,
  Download,
  Eraser,
  Eye,
  FileJson2,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Highlighter,
  Info,
  Italic,
  Lightbulb,
  Link2,
  List,
  ListOrdered,
  Minus,
  Palette,
  Plus,
  Save,
  Sparkles,
  Strikethrough,
  Table2,
  Trash2,
  UsersRound,
  Underline as UnderlineIcon,
  UploadCloud,
  X,
} from "lucide-react";
import { CustomAudioPlayer } from "@/components/study-room/custom-audio-player";
import { FillInBlanksMarkdown } from "@/components/study-room/fill-in-blanks-markdown";
import { MarkdownContent } from "@/components/study-room/markdown-content";
import { DeleteConfirmationDialog, type DeleteConfirmationRequest } from "@/components/shared/delete-confirmation-dialog";
import { DynamicLucideIcon, LucideIconPicker } from "@/components/shared/lucide-icon-picker";
import { TiptapEditor } from "@/components/shared/tiptap-editor";
import { validateTestDefinition } from "@/lib/tests/validation";
import type {
  InstructorTestRecord,
  TestDefinition,
  TestQuestion,
  TestQuestionGroup,
  TestSection,
  TestTrack,
} from "@/types/tests";
import { getDefaultSectionMinutes, getTestTotalMinutes } from "@/types/tests";
import type { StudentUser } from "@/lib/users";
import { downloadBuilderJson, formatBuilderJson, serializeTestDefinition } from "@/lib/builder-json-export";
import { formatJsonFileSize, readBuilderJsonFile } from "@/lib/json-file-import";
import { parseFillInBlanks } from "@/lib/fill-in-blanks";

interface InstructorTestsPanelProps {
  students: StudentUser[];
  studentsLoading: boolean;
  studentsError: string | null;
  lessons: Array<{
    id: string;
    title: string;
    status: string;
  }>;
}

type PanelView = "list" | "edit" | "preview" | "archive";
type ArchiveTab = "lessons" | "tests";
type ArchiveAction = "view" | "copy" | "download";
type ArchiveJson = {
  kind: ArchiveTab;
  id: string;
  title: string;
  json: string;
};
interface UploadedLessonSource {
  name: string;
  json: string;
}

type TextEditorElement = HTMLInputElement | HTMLTextAreaElement;

interface TextEditorTarget {
  element: TextEditorElement;
  value: string;
  updateValue: (value: string) => void;
  label: string;
  selectionStart: number;
  selectionEnd: number;
}

type ToolbarTarget =
  | { kind: "rich"; editor: Editor; label: string }
  | { kind: "text"; label: string }
  | null;

const MAX_LESSON_JSON_BYTES = 1024 * 1024;
const MAX_UPLOADED_LESSONS = 5;
const MAX_TEST_AUDIO_BYTES = 20 * 1024 * 1024;
const TEST_AUDIO_MIME_TYPES: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
};

const TRACKS: TestTrack[] = [
  "full",
  "lite",
  "listening",
  "reading",
  "writing",
  "speaking",
];
const SKILLS = ["listening", "reading", "writing", "speaking"] as const;
const QUESTION_TYPES: TestQuestion["type"][] = [
  "multiple_choice",
  "short_answer",
  "long_answer",
  "true_false_not_given",
  "yes_no_not_given",
  "fill_in_the_blank",
  "matching",
];
const FIELD_CLASS =
  "mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-stone-100 outline-none transition placeholder:text-stone-600 focus:border-amber-500/40";

function createSection(track: TestTrack, skill: TestSection["skill"]): TestSection {
  const sectionId = crypto.randomUUID();
  const groupId = crypto.randomUUID();
  return {
    id: sectionId,
    skill,
    title: skill.charAt(0).toUpperCase() + skill.slice(1),
    timeLimitMinutes: getDefaultSectionMinutes(track, skill),
    groups: [
      {
        id: groupId,
        title: "Question group",
        instructions: "Read the prompt and answer the questions.",
        questions: [
          {
            id: crypto.randomUUID(),
            type: "short_answer",
            prompt: "Enter the question prompt.",
            placeholder: "Enter your answer...",
          },
        ],
      },
    ],
  };
}

function createBlankTest(): TestDefinition {
  const sections = (["listening", "reading", "writing", "speaking"] as const)
    .map((skill) => createSection("full", skill));
  return {
    id: "draft-test",
    examFamily: "ielts",
    track: "full",
    title: "New IELTS Test",
    description: "",
    timeLimits: { totalMinutes: getTestTotalMinutes(sections) },
    freezeOnTimeExpiry: false,
    trackingMode: "active_tab",
    expiryBehavior: "overtime",
    overtimeCapRatio: 1 / 3,
    clampOvertimeAtCap: true,
    softExpiryMessage: "Time has expired. You can continue working during overtime.",
    sections,
  };
}

function questionCount(test: TestDefinition) {
  return test.sections.reduce(
    (total, section) =>
      total + section.groups.reduce((groupTotal, group) => groupTotal + group.questions.length, 0),
    0,
  );
}

function getTestDefinition(test: InstructorTestRecord): TestDefinition {
  const { assignedStudentIds: _assigned, createdAt: _createdAt, updatedAt: _updatedAt, ...definition } = test;
  const expiryBehavior = definition.expiryBehavior
    ?? (definition.freezeOnTimeExpiry === true ? "freeze" : "overtime");
  return {
    ...definition,
    freezeOnTimeExpiry: expiryBehavior === "freeze",
    trackingMode: definition.trackingMode ?? "active_tab",
    expiryBehavior,
    overtimeCapRatio: definition.overtimeCapRatio ?? 1 / 3,
    clampOvertimeAtCap: definition.clampOvertimeAtCap ?? true,
    softExpiryMessage: definition.softExpiryMessage
      ?? "Time has expired. You can continue working during overtime.",
  };
}

function downloadJsonFile(title: string, json: string) {
  const filename = title.trim().replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "") || "archive";
  const url = URL.createObjectURL(new Blob([json], { type: "application/json;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${filename}.json`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function getErrorMessage(value: unknown, fallback: string) {
  return value instanceof Error ? value.message : fallback;
}

function TestBuilderToolbarButton({
  label,
  active = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`flex h-8 min-w-8 items-center justify-center rounded px-2 text-xs transition disabled:cursor-not-allowed disabled:opacity-40 ${active ? "bg-amber-500/20 text-amber-300" : "text-stone-300 hover:bg-border hover:text-white"}`}
    >
      {children}
    </button>
  );
}

export function InstructorTestsPanel({
  students,
  studentsLoading,
  studentsError,
  lessons,
}: InstructorTestsPanelProps) {
  const [tests, setTests] = useState<InstructorTestRecord[]>([]);
  const [view, setView] = useState<PanelView>("list");
  const [draft, setDraft] = useState<TestDefinition | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [assignedStudentIds, setAssignedStudentIds] = useState<string[]>([]);
  const [assignmentOnly, setAssignmentOnly] = useState(false);
  const [previewTest, setPreviewTest] = useState<InstructorTestRecord | null>(null);
  const [previewFillBlankValues, setPreviewFillBlankValues] = useState<Record<string, string>>({});
  const [archiveTab, setArchiveTab] = useState<ArchiveTab>("lessons");
  const [archiveJson, setArchiveJson] = useState<ArchiveJson | null>(null);
  const [archiveLoadingId, setArchiveLoadingId] = useState<string | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [archiveNotice, setArchiveNotice] = useState<string | null>(null);
  const [jsonInput, setJsonInput] = useState("");
  const [jsonErrors, setJsonErrors] = useState<string[]>([]);
  const [jsonImportOpen, setJsonImportOpen] = useState(false);
  const testJsonFileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedTestJsonFile, setSelectedTestJsonFile] = useState<{ name: string; size: number } | null>(null);
  const [isReadingTestJson, setIsReadingTestJson] = useState(false);
  const [testJsonCopied, setTestJsonCopied] = useState(false);
  const [timerBehaviorOpen, setTimerBehaviorOpen] = useState(false);
  const [generationTrack, setGenerationTrack] = useState<TestTrack>("full");
  const [generationPanelOpen, setGenerationPanelOpen] = useState(false);
  const [generationFocusNotes, setGenerationFocusNotes] = useState("");
  const [selectedLessonIds, setSelectedLessonIds] = useState<string[]>([]);
  const [uploadedLessonSources, setUploadedLessonSources] = useState<UploadedLessonSource[]>([]);
  const [pastedLessonJson, setPastedLessonJson] = useState("");
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [audioUploads, setAudioUploads] = useState<Record<string, boolean>>({});
  const [audioUploadErrors, setAudioUploadErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState<DeleteConfirmationRequest | null>(null);
  const [toolbarTarget, setToolbarTarget] = useState<ToolbarTarget>(null);
  const activeTextTargetRef = useRef<TextEditorTarget | null>(null);

  const loadTests = useCallback(async (signal?: AbortSignal): Promise<boolean> => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/instructor/tests", {
        cache: "no-store",
        signal,
      });
      const result = await response.json() as {
        error?: string;
        tests?: InstructorTestRecord[];
      };
      if (!response.ok) throw new Error(result.error || "Unable to load instructor tests.");
      setTests(result.tests || []);
      return true;
    } catch (loadError) {
      if (loadError instanceof Error && loadError.name === "AbortError") return false;
      setError(getErrorMessage(loadError, "Unable to load instructor tests."));
      return false;
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  async function deleteTest(test: InstructorTestRecord) {
    const response = await fetch(`/api/instructor/tests?id=${encodeURIComponent(test.id)}`, {
      method: "DELETE",
    });
    const result = await response.json() as { error?: string };
    if (!response.ok) {
      throw new Error(result.error || "Unable to delete the test.");
    }

    setTests((current) => current.filter((item) => item.id !== test.id));
    setNotice(`"${test.title}" was permanently deleted.`);
    setError(null);
  }

  useEffect(() => {
    const controller = new AbortController();
    void loadTests(controller.signal);
    return () => controller.abort();
  }, [loadTests]);

  function bindTextField(
    value: string,
    updateValue: (value: string) => void,
    label: string,
  ) {
    function syncTarget(element: TextEditorElement, nextValue: string) {
      const activeTarget = activeTextTargetRef.current;
      if (activeTarget?.element !== element) return;
      activeTarget.value = nextValue;
      activeTarget.updateValue = updateValue;
      activeTarget.selectionStart = element.selectionStart ?? nextValue.length;
      activeTarget.selectionEnd = element.selectionEnd ?? nextValue.length;
    }

    return {
      onFocus: (event: FocusEvent<TextEditorElement>) => {
        const element = event.currentTarget;
        activeTextTargetRef.current = {
          element,
          value,
          updateValue,
          label,
          selectionStart: element.selectionStart ?? value.length,
          selectionEnd: element.selectionEnd ?? value.length,
        };
        setToolbarTarget({ kind: "text", label });
      },
      onSelect: (event: SyntheticEvent<TextEditorElement>) => {
        syncTarget(event.currentTarget, event.currentTarget.value);
      },
      onChange: (event: ChangeEvent<TextEditorElement>) => {
        const nextValue = event.currentTarget.value;
        updateValue(nextValue);
        syncTarget(event.currentTarget, nextValue);
      },
    };
  }

  function focusRichField(editor: Editor, label: string) {
    activeTextTargetRef.current = null;
    setToolbarTarget({ kind: "rich", editor, label });
  }

  function handleRichSelectionUpdate(editor: Editor, label: string) {
    setToolbarTarget((current) => (
      current?.kind === "rich" && current.editor === editor
        ? { kind: "rich", editor, label }
        : current
    ));
  }

  function updateActiveText(
    update: (value: string, start: number, end: number) => {
      value: string;
      selectionStart: number;
      selectionEnd: number;
    },
  ) {
    const target = activeTextTargetRef.current;
    if (!target || !target.element.isConnected) return;
    const start = target.element.selectionStart ?? target.selectionStart;
    const end = target.element.selectionEnd ?? target.selectionEnd;
    const result = update(target.value, start, end);
    target.value = result.value;
    target.selectionStart = result.selectionStart;
    target.selectionEnd = result.selectionEnd;
    target.updateValue(result.value);
    window.requestAnimationFrame(() => {
      if (activeTextTargetRef.current?.element !== target.element) return;
      target.element.focus({ preventScroll: true });
      target.element.setSelectionRange(result.selectionStart, result.selectionEnd);
    });
  }

  function wrapActiveText(prefix: string, suffix: string) {
    updateActiveText((value, start, end) => {
      const selectedText = value.slice(start, end);
      const nextValue = `${value.slice(0, start)}${prefix}${selectedText}${suffix}${value.slice(end)}`;
      const selectionStart = start + prefix.length;
      const selectionEnd = selectionStart + selectedText.length;
      return {
        value: nextValue,
        selectionStart: selectedText ? selectionStart : selectionEnd,
        selectionEnd,
      };
    });
  }

  function toggleActiveTextMark(prefix: string, suffix: string) {
    updateActiveText((value, start, end) => {
      const wrappedStart = start - prefix.length;
      const isWrapped = wrappedStart >= 0
        && value.slice(wrappedStart, start) === prefix
        && value.slice(end, end + suffix.length) === suffix;
      if (isWrapped) {
        const nextValue = `${value.slice(0, wrappedStart)}${value.slice(start, end)}${value.slice(end + suffix.length)}`;
        return {
          value: nextValue,
          selectionStart: wrappedStart,
          selectionEnd: wrappedStart + end - start,
        };
      }
      const selectedText = value.slice(start, end);
      const nextValue = `${value.slice(0, start)}${prefix}${selectedText}${suffix}${value.slice(end)}`;
      const selectionStart = start + prefix.length;
      return {
        value: nextValue,
        selectionStart,
        selectionEnd: selectionStart + selectedText.length,
      };
    });
  }

  function prefixActiveTextLines(prefix: string) {
    updateActiveText((value, start, end) => {
      const lineStart = start === 0 ? 0 : value.lastIndexOf("\n", start - 1) + 1;
      const nextLineBreak = value.indexOf("\n", end);
      const lineEnd = nextLineBreak < 0 ? value.length : nextLineBreak;
      const lines = value.slice(lineStart, lineEnd).split("\n");
      const removePrefix = lines.every((line) => line.startsWith(prefix));
      const updatedLines = lines.map((line) => (
        removePrefix ? line.slice(prefix.length) : `${prefix}${line}`
      ));
      const updated = updatedLines.join("\n");
      return {
        value: `${value.slice(0, lineStart)}${updated}${value.slice(lineEnd)}`,
        selectionStart: lineStart,
        selectionEnd: lineStart + updated.length,
      };
    });
  }

  function applyTextLink() {
    updateActiveText((value, start, end) => {
      const selectedText = value.slice(start, end) || "link text";
      const link = `[${selectedText}](https://)`;
      const nextValue = `${value.slice(0, start)}${link}${value.slice(end)}`;
      return {
        value: nextValue,
        selectionStart: start + 1,
        selectionEnd: start + 1 + selectedText.length,
      };
    });
  }

  function insertTextIcon(iconName: string) {
    updateActiveText((value, start, end) => {
      const token = `{{lucide:${iconName}}}`;
      const nextValue = `${value.slice(0, start)}${token}${value.slice(end)}`;
      const cursor = start + token.length;
      return { value: nextValue, selectionStart: cursor, selectionEnd: cursor };
    });
  }

  function applyTextColor(color: string) {
    updateActiveText((value, start, end) => {
      const selectedText = value.slice(start, end);
      const span = `<span style="color: ${color}">${selectedText}</span>`;
      const nextValue = `${value.slice(0, start)}${span}${value.slice(end)}`;
      const selectionStart = start + `<span style="color: ${color}">`.length;
      const selectionEnd = selectionStart + selectedText.length;
      return {
        value: nextValue,
        selectionStart: selectedText ? selectionStart : selectionEnd,
        selectionEnd,
      };
    });
  }

  function applyPlainTextParagraphStyle(variant: "lead" | "sub") {
    updateActiveText((value, start, end) => {
      const hasSelection = start !== end;
      const selectedText = hasSelection ? value.slice(start, end) : value;
      const unstyled = selectedText.replace(
        /<span style="font-size: (?:1\.125rem|1\.05rem); line-height: 1\.7">([\s\S]*?)<\/span>/g,
        "$1",
      );
      const size = variant === "lead" ? "1.125rem" : "1.05rem";
      const styled = unstyled.split("\n").map((line) => line
        ? `<span style="font-size: ${size}; line-height: 1.7">${line}</span>`
        : line).join("\n");
      const nextValue = hasSelection
        ? `${value.slice(0, start)}${styled}${value.slice(end)}`
        : styled;
      const selectionStart = hasSelection ? start : 0;
      return {
        value: nextValue,
        selectionStart,
        selectionEnd: selectionStart + styled.length,
      };
    });
  }

  function runFormatting(action: string) {
    const editor = toolbarTarget?.kind === "rich" ? toolbarTarget.editor : null;
    if (editor && !editor.isDestroyed) {
      const chain = editor.chain().focus();
      switch (action) {
        case "paragraph": chain.setParagraph().updateAttributes("paragraph", { textVariant: null }).run(); return;
        case "paragraph-lead": chain.setParagraph().updateAttributes("paragraph", { textVariant: "lead" }).run(); return;
        case "paragraph-sub": chain.setParagraph().updateAttributes("paragraph", { textVariant: "sub" }).run(); return;
        case "bold": chain.toggleBold().run(); return;
        case "italic": chain.toggleItalic().run(); return;
        case "underline": chain.toggleUnderline().run(); return;
        case "strike": chain.toggleStrike().run(); return;
        case "heading-1": chain.setHeading({ level: 1 }).run(); return;
        case "heading-2": chain.setHeading({ level: 2 }).run(); return;
        case "heading-3": chain.setHeading({ level: 3 }).run(); return;
        case "heading-4": chain.setHeading({ level: 4 }).run(); return;
        case "bullet-list": chain.toggleBulletList().run(); return;
        case "ordered-list": chain.toggleOrderedList().run(); return;
        case "quote": chain.toggleBlockquote().run(); return;
        case "code": chain.toggleCode().run(); return;
        case "highlight": chain.toggleHighlight({ color: "rgba(245, 158, 11, 0.3)" }).run(); return;
        case "rule": chain.setHorizontalRule().run(); return;
        case "table": chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); return;
        case "clear": chain.unsetAllMarks().clearNodes().run(); return;
        case "link": {
          if (editor.isActive("link")) {
            chain.unsetLink().run();
          } else {
            const href = window.prompt("Enter link URL", "https://");
            if (href?.trim()) editor.chain().focus().setLink({ href: href.trim() }).run();
          }
          return;
        }
        default: return;
      }
    }

    switch (action) {
      case "paragraph":
        updateActiveText((value, start, end) => {
          const selected = value.slice(start, end);
          const unheaded = (selected || value)
            .replace(/<span style="font-size: (?:1\.125rem|1\.05rem); line-height: 1\.7">([\s\S]*?)<\/span>/g, "$1")
            .replace(/^#{1,4}\s+/gm, "");
          const nextValue = selected ? `${value.slice(0, start)}${unheaded}${value.slice(end)}` : unheaded;
          const cursorStart = selected ? start : 0;
          return { value: nextValue, selectionStart: cursorStart, selectionEnd: cursorStart + unheaded.length };
        });
        return;
      case "paragraph-lead": applyPlainTextParagraphStyle("lead"); return;
      case "paragraph-sub": applyPlainTextParagraphStyle("sub"); return;
      case "bold": toggleActiveTextMark("**", "**"); return;
      case "italic": toggleActiveTextMark("*", "*"); return;
      case "underline": toggleActiveTextMark("<u>", "</u>"); return;
      case "strike": toggleActiveTextMark("~~", "~~"); return;
      case "heading-1": prefixActiveTextLines("# "); return;
      case "heading-2": prefixActiveTextLines("## "); return;
      case "heading-3": prefixActiveTextLines("### "); return;
      case "heading-4": prefixActiveTextLines("#### "); return;
      case "bullet-list": prefixActiveTextLines("- "); return;
      case "ordered-list": prefixActiveTextLines("1. "); return;
      case "quote": prefixActiveTextLines("> "); return;
      case "code": toggleActiveTextMark("`", "`"); return;
      case "highlight": toggleActiveTextMark("<mark>", "</mark>"); return;
      case "rule": wrapActiveText("\n---\n", ""); return;
      case "table": wrapActiveText("| Heading | Heading |\n| --- | --- |\n| Cell | Cell |", ""); return;
      case "link": applyTextLink(); return;
      case "clear":
        updateActiveText((value, start, end) => {
          const selected = value.slice(start, end);
          const plainText = (selected || value).replace(/<\/?u>|<\/?mark>|<span[^>]*>|<\/span>|[*_~`#]/g, "");
          const nextValue = selected
            ? `${value.slice(0, start)}${plainText}${value.slice(end)}`
            : plainText;
          const cursorStart = selected ? start : 0;
          return { value: nextValue, selectionStart: cursorStart, selectionEnd: cursorStart + plainText.length };
        });
        return;
      default: return;
    }
  }

  function insertIcon(iconName: string) {
    const editor = toolbarTarget?.kind === "rich" ? toolbarTarget.editor : null;
    if (editor && !editor.isDestroyed) {
      editor.chain().focus().insertContent({
        type: "inlineLucideIcon",
        attrs: { name: iconName },
      }).run();
      return;
    }
    insertTextIcon(iconName);
  }

  function setActiveTextColor(color: string) {
    const editor = toolbarTarget?.kind === "rich" ? toolbarTarget.editor : null;
    if (editor && !editor.isDestroyed) {
      const selection = editor.state.selection;
      if (selection instanceof NodeSelection && selection.node.type.name === "inlineLucideIcon") {
        editor.chain().focus().updateAttributes("inlineLucideIcon", { color }).run();
      } else {
        editor.chain().focus().setColor(color).run();
      }
      return;
    }
    applyTextColor(color);
  }

  function clearToolbarTarget() {
    activeTextTargetRef.current = null;
    setToolbarTarget(null);
  }

  function closeEditor() {
    clearToolbarTarget();
    setView("list");
    setDraft(null);
    setEditingId(null);
    setAssignmentOnly(false);
    setAssignedStudentIds([]);
    setJsonInput("");
    setJsonErrors([]);
    setGenerationPanelOpen(false);
    setSelectedLessonIds([]);
    setUploadedLessonSources([]);
    setPastedLessonJson("");
    setGenerationFocusNotes("");
    setGenerationError(null);
    setError(null);
    setNotice(null);
  }

  function beginNewTest(lessonIds: string[] = []) {
    clearToolbarTarget();
    setDraft(createBlankTest());
    setEditingId(null);
    setAssignedStudentIds([]);
    setAssignmentOnly(false);
    setJsonInput("");
    setJsonErrors([]);
    setGenerationTrack("full");
    setGenerationPanelOpen(lessonIds.length > 0);
    setGenerationFocusNotes("");
    setSelectedLessonIds(lessonIds);
    setUploadedLessonSources([]);
    setPastedLessonJson("");
    setGenerationError(null);
    setError(null);
    setNotice(null);
    setView("edit");
  }

  function beginEdit(test: InstructorTestRecord, assignmentsOnly = false) {
    clearToolbarTarget();
    const { assignedStudentIds: assigned, createdAt: _createdAt, updatedAt: _updatedAt, ...definition } = test;
    setDraft(definition);
    setEditingId(test.id);
    setAssignedStudentIds([...assigned]);
    setAssignmentOnly(assignmentsOnly);
    setJsonInput("");
    setJsonErrors([]);
    setGenerationPanelOpen(false);
    setError(null);
    setNotice(null);
    setView("edit");
  }

  function beginTestClone(test: InstructorTestRecord) {
    clearToolbarTarget();
    const { assignedStudentIds: _assigned, createdAt: _createdAt, updatedAt: _updatedAt, ...definition } = test;
    setDraft({
      ...definition,
      id: "draft-test",
      title: `${definition.title} (Copy)`,
      sections: definition.sections.map((section) => ({
        ...section,
        id: crypto.randomUUID(),
        groups: section.groups.map((group) => ({
          ...group,
          id: crypto.randomUUID(),
          questions: group.questions.map((question) => ({
            ...question,
            id: crypto.randomUUID(),
          })),
        })),
      })),
    });
    setEditingId(null);
    setAssignedStudentIds([]);
    setAssignmentOnly(false);
    setJsonInput("");
    setJsonErrors([]);
    setGenerationPanelOpen(false);
    setError(null);
    setNotice("Test copied into the builder as an unsaved draft.");
    setView("edit");
  }

  function updateSection(sectionId: string, update: Partial<TestSection>) {
    setDraft((current) => {
      if (!current) return current;
      const sections = current.sections.map((section) =>
        section.id === sectionId
          ? {
              ...section,
              ...update,
              ...(update.skill && update.skill !== section.skill && update.timeLimitMinutes === undefined
                ? { timeLimitMinutes: getDefaultSectionMinutes(current.track, update.skill) }
                : {}),
            }
          : section,
      );
      return {
        ...current,
        sections,
        timeLimits: { ...current.timeLimits, totalMinutes: getTestTotalMinutes(sections) },
      };
    });
  }

  function updateGroup(sectionId: string, groupId: string, update: Partial<TestQuestionGroup>) {
    setDraft((current) =>
      current
        ? {
            ...current,
            sections: current.sections.map((section) =>
              section.id === sectionId
                ? {
                    ...section,
                    groups: section.groups.map((group) =>
                      group.id === groupId ? { ...group, ...update } : group,
                    ),
                  }
                : section,
            ),
          }
        : current,
    );
  }

  async function uploadAudioFile(
    sectionId: string,
    group: TestQuestionGroup,
    file: File,
    questionId?: string,
  ) {
    const audioKey = questionId ? `${group.id}:${questionId}` : group.id;
    const extension = file.name.split(".").pop()?.toLowerCase() || "";
    const contentType = TEST_AUDIO_MIME_TYPES[extension];
    if (!contentType) {
      setAudioUploadErrors((current) => ({ ...current, [audioKey]: "Choose an MP3, WAV, OGG, or M4A audio file." }));
      return;
    }
    if (file.size === 0 || file.size > MAX_TEST_AUDIO_BYTES) {
      setAudioUploadErrors((current) => ({ ...current, [audioKey]: "Choose a non-empty audio file no larger than 20 MB." }));
      return;
    }

    setAudioUploads((current) => ({ ...current, [audioKey]: true }));
    setAudioUploadErrors((current) => ({ ...current, [audioKey]: "" }));
    try {
      const response = await fetch(`/api/instructor/tests/audio?extension=${extension}`, {
        method: "POST",
        headers: {
          "Content-Type": contentType,
          "X-File-Size": String(file.size),
        },
        body: file,
      });
      const result = await response.json() as { error?: string; url?: string };
      if (!response.ok || !result.url) {
        throw new Error(result.error || "Unable to upload the audio file.");
      }

      setDraft((current) => current ? {
        ...current,
        sections: current.sections.map((section) => section.id === sectionId
          ? {
              ...section,
              groups: section.groups.map((currentGroup) => {
                if (currentGroup.id !== group.id) return currentGroup;
                if (questionId) {
                  return {
                    ...currentGroup,
                    questions: currentGroup.questions.map((question) => (
                      question.id === questionId && question.audioPrompt
                        ? { ...question, audioPrompt: { ...question.audioPrompt, audioUrl: result.url } }
                        : question
                    )),
                  };
                }
                return currentGroup.audioPrompt
                  ? { ...currentGroup, audioPrompt: { ...currentGroup.audioPrompt, audioUrl: result.url } }
                  : currentGroup;
              }),
            }
          : section),
      } : current);
    } catch (uploadError) {
      setAudioUploadErrors((current) => ({
        ...current,
        [audioKey]: getErrorMessage(uploadError, "Unable to upload the audio file."),
      }));
    } finally {
      setAudioUploads((current) => ({ ...current, [audioKey]: false }));
    }
  }

  function updateQuestion(
    sectionId: string,
    groupId: string,
    questionId: string,
    update: Partial<TestQuestion>,
  ) {
    setDraft((current) =>
      current
        ? {
            ...current,
            sections: current.sections.map((section) =>
              section.id === sectionId
                ? {
                    ...section,
                    groups: section.groups.map((group) =>
                      group.id === groupId
                        ? {
                            ...group,
                            questions: group.questions.map((question) =>
                              question.id === questionId
                                ? { ...question, ...update }
                                : question,
                            ),
                          }
                        : group,
                    ),
                  }
                : section,
            ),
          }
        : current,
    );
  }

  function loadJsonDefinition() {
    setJsonErrors([]);
    let value: unknown;
    try {
      value = JSON.parse(jsonInput);
    } catch (parseError) {
      setJsonErrors([
        `JSON syntax error: ${getErrorMessage(parseError, "Check commas, quotes, and brackets.")}`,
      ]);
      return;
    }
    const validation = validateTestDefinition(value);
    if (!validation.valid) {
      setJsonErrors(validation.errors);
      return;
    }
    clearToolbarTarget();
    setDraft((current) => ({
      ...validation.definition,
      id: current?.id || validation.definition.id,
    }));
    setJsonInput("");
    setNotice("JSON definition validated and loaded. Review it in the editor before saving.");
  }

  async function handleTestJsonFileUpload(file: File) {
    setSelectedTestJsonFile({ name: file.name, size: file.size });
    setJsonInput("");
    setJsonErrors([]);
    setNotice(null);
    setIsReadingTestJson(true);
    try {
      const { text, error } = await readBuilderJsonFile(file);
      setJsonInput(text);
      if (error) {
        setJsonErrors([error]);
        return;
      }
      let value: unknown;
      try {
        value = JSON.parse(text);
      } catch (parseError) {
        setJsonErrors([
          `JSON syntax error: ${getErrorMessage(parseError, "Check commas, quotes, and brackets.")}`,
        ]);
        return;
      }

      const validation = validateTestDefinition(value);
      if (!validation.valid) {
        setJsonErrors(validation.errors);
        return;
      }
      setNotice("File loaded and validated. Review the JSON, then choose Validate and load JSON.");
    } catch (readError) {
      setJsonErrors([getErrorMessage(readError, "Unable to read the selected JSON file.")]);
    } finally {
      setIsReadingTestJson(false);
    }
  }

  async function copyTestJson() {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(formatBuilderJson(serializeTestDefinition(draft)));
      setTestJsonCopied(true);
      setError(null);
      window.setTimeout(() => setTestJsonCopied(false), 1800);
    } catch (copyError) {
      setTestJsonCopied(false);
      setError(getErrorMessage(copyError, "Unable to copy the test JSON."));
    }
  }

  function downloadTestJson() {
    if (!draft) return;
    try {
      downloadBuilderJson(draft.title, serializeTestDefinition(draft));
      setError(null);
    } catch (downloadError) {
      setError(getErrorMessage(downloadError, "Unable to download the test JSON."));
    }
  }

  async function saveTest() {
    if (!draft) return;
    const validation = validateTestDefinition(draft);
    if (!validation.valid) {
      setJsonErrors(validation.errors);
      setError("Review the test details and fix the highlighted validation issues.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/instructor/tests", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          definition: { ...validation.definition, ...(editingId ? { id: editingId } : {}) },
          assignedStudentIds,
        }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Unable to save the test.");
      const refreshed = await loadTests();
      closeEditor();
      if (refreshed) {
        setNotice(editingId ? "Test changes saved." : "Test created.");
      } else {
        setNotice("The test was saved, but the list could not be refreshed. Reload the Tests tab to see it.");
      }
    } catch (saveError) {
      setError(getErrorMessage(saveError, "Unable to save the test."));
    } finally {
      setSaving(false);
    }
  }

  function toggleAssignedStudent(studentId: string) {
    setAssignedStudentIds((current) =>
      current.includes(studentId)
        ? current.filter((id) => id !== studentId)
        : [...current, studentId],
    );
  }

  function toggleLessonSource(lessonId: string) {
    setSelectedLessonIds((current) =>
      current.includes(lessonId)
        ? current.filter((id) => id !== lessonId)
        : [...current, lessonId],
    );
    setGenerationError(null);
  }

  async function performArchiveAction(entry: ArchiveJson, action: ArchiveAction) {
    setArchiveJson(entry);
    if (action === "copy") {
      await navigator.clipboard.writeText(entry.json);
      setArchiveNotice(`${entry.title} JSON copied to the clipboard.`);
    } else if (action === "download") {
      downloadJsonFile(entry.title, entry.json);
      setArchiveNotice(`${entry.title} JSON downloaded.`);
    } else {
      setArchiveNotice(null);
    }
  }

  async function handleLessonArchiveAction(
    lesson: InstructorTestsPanelProps["lessons"][number],
    action: ArchiveAction,
  ) {
    setArchiveError(null);
    setArchiveNotice(null);
    setArchiveLoadingId(lesson.id);
    try {
      let json = archiveJson?.kind === "lessons" && archiveJson.id === lesson.id
        ? archiveJson.json
        : "";
      if (!json) {
        const response = await fetch(
          `/api/instructor/tests/archive/lessons/${encodeURIComponent(lesson.id)}`,
          { cache: "no-store" },
        );
        const result = await response.json() as { error?: string; lesson?: unknown };
        if (!response.ok) throw new Error(result.error || "Unable to load lesson JSON.");
        if (!result.lesson) throw new Error("The lesson JSON response was empty.");
        json = JSON.stringify(result.lesson, null, 2);
      }
      await performArchiveAction({ kind: "lessons", id: lesson.id, title: lesson.title, json }, action);
    } catch (actionError) {
      setArchiveError(getErrorMessage(actionError, "Unable to process lesson JSON."));
    } finally {
      setArchiveLoadingId(null);
    }
  }

  async function handleTestArchiveAction(test: InstructorTestRecord, action: ArchiveAction) {
    setArchiveError(null);
    setArchiveNotice(null);
    try {
      const entry = {
        kind: "tests" as const,
        id: test.id,
        title: test.title,
        json: JSON.stringify(getTestDefinition(test), null, 2),
      };
      await performArchiveAction(entry, action);
    } catch (actionError) {
      setArchiveError(getErrorMessage(actionError, "Unable to process test JSON."));
    }
  }

  async function addLessonJsonFiles(files: FileList | null) {
    const selectedFiles = Array.from(files || []);
    if (uploadedLessonSources.length + selectedFiles.length > MAX_UPLOADED_LESSONS) {
      setGenerationError(`Choose no more than ${MAX_UPLOADED_LESSONS} uploaded lesson files.`);
      return;
    }
    try {
      const newSources = await Promise.all(selectedFiles.map(async (file) => {
        if (!file.name.toLowerCase().endsWith(".json") || file.size > MAX_LESSON_JSON_BYTES) {
          throw new Error("Choose JSON files no larger than 1 MB each.");
        }
        return { name: file.name, json: await file.text() };
      }));
      setUploadedLessonSources((current) => [...current, ...newSources]);
      setGenerationError(null);
    } catch (fileError) {
      setGenerationError(getErrorMessage(fileError, "Unable to read the selected lesson JSON."));
    }
  }

  async function generateTestDraft() {
    setGenerationError(null);
    let uploadedSources = [...uploadedLessonSources];
    if (pastedLessonJson.trim()) {
      try {
        const parsed: unknown = JSON.parse(pastedLessonJson);
        const pastedValues = Array.isArray(parsed) ? parsed : [parsed];
        uploadedSources = [
          ...uploadedSources,
          ...pastedValues.map((value, index) => ({
            name: `Pasted lesson ${index + 1}.json`,
            json: JSON.stringify(value),
          })),
        ];
      } catch (parseError) {
        setGenerationError(`Pasted lesson JSON is invalid: ${getErrorMessage(parseError, "Check the JSON syntax.")}`);
        return;
      }
    }
    if (selectedLessonIds.length === 0 && uploadedSources.length === 0) {
      setGenerationError("Select or provide at least one lesson source.");
      return;
    }
    if (uploadedSources.length > MAX_UPLOADED_LESSONS) {
      setGenerationError(`Choose no more than ${MAX_UPLOADED_LESSONS} uploaded or pasted lesson sources.`);
      return;
    }
    if (selectedLessonIds.length + uploadedSources.length > 6) {
      setGenerationError("Choose no more than six lesson sources at a time.");
      return;
    }
    const uploadedBytes = uploadedSources.reduce(
      (total, source) => total + new TextEncoder().encode(source.json).byteLength,
      0,
    );
    if (uploadedBytes > 3 * 1024 * 1024
      || uploadedSources.some((source) => new TextEncoder().encode(source.json).byteLength > MAX_LESSON_JSON_BYTES)) {
      setGenerationError("Keep each lesson JSON under 1 MB and all uploaded sources under 3 MB.");
      return;
    }

    setGenerating(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/instructor/tests/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          track: generationTrack,
          focusNotes: generationFocusNotes,
          databaseLessonIds: selectedLessonIds,
          uploadedSources,
        }),
      });
      const result = await response.json() as { error?: string; definition?: unknown };
      if (!response.ok) throw new Error(result.error || "Unable to generate a test draft.");
      const validation = validateTestDefinition(result.definition);
      if (!validation.valid) {
        throw new Error(`The generated draft did not pass validation: ${validation.errors.join(" ")}`);
      }
      clearToolbarTarget();
      setDraft({ ...validation.definition, id: "draft-test" });
      setEditingId(null);
      setAssignmentOnly(false);
      setAssignedStudentIds([]);
      setJsonErrors([]);
      setNotice("AI-generated draft loaded. Review and edit every section before saving; nothing has been saved yet.");
    } catch (generationFailure) {
      setGenerationError(getErrorMessage(generationFailure, "Unable to generate a test draft."));
    } finally {
      setGenerating(false);
    }
  }

  function renderAssignmentEditor() {
    return (
      <section className="rounded-lg border border-border bg-background/60 p-4" aria-labelledby="test-assignment-title">
        <div className="flex items-start gap-3">
          <UsersRound className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
          <div>
            <h3 id="test-assignment-title" className="text-sm font-semibold text-stone-100">
              Assign students
            </h3>
            <p className="mt-1 text-xs leading-5 text-stone-500">
              Assignments are saved for instructor tracking. Student Tests access remains limited to the designated test account during this phase.
            </p>
          </div>
        </div>
        {studentsError && <p role="alert" className="mt-3 text-xs text-rose-300">{studentsError}</p>}
        {studentsLoading ? (
          <p className="mt-4 text-xs text-stone-500">Loading student directory...</p>
        ) : students.length === 0 ? (
          <p className="mt-4 text-xs text-stone-500">No student accounts are available to assign.</p>
        ) : (
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {students.map((student) => (
              <li key={student.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-md border border-border px-3 py-2.5 transition hover:border-amber-500/30">
                  <input
                    type="checkbox"
                    checked={assignedStudentIds.includes(student.id)}
                    onChange={() => toggleAssignedStudent(student.id)}
                    className="accent-amber-400"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-medium text-stone-200">{student.name}</span>
                    <span className="block truncate text-[11px] text-stone-500">{student.email}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  function renderFormattingToolbar() {
    const activeEditor = toolbarTarget?.kind === "rich" ? toolbarTarget.editor : null;
    const disabled = !toolbarTarget
      || (toolbarTarget.kind === "rich" && toolbarTarget.editor.isDestroyed)
      || (toolbarTarget.kind === "text" && !activeTextTargetRef.current?.element.isConnected);
    const colors = [
      { label: "Amber", value: "#F59E0B" },
      { label: "Indigo", value: "#818CF8" },
      { label: "Emerald", value: "#34D399" },
      { label: "Rose", value: "#FB7185" },
      { label: "Muted gray", value: "#94A3B8" },
    ];
    const buttons = [
      { label: "Normal paragraph", action: "paragraph", active: activeEditor?.isActive("paragraph") && !activeEditor?.getAttributes("paragraph").textVariant, icon: <span className="text-sm font-semibold">P</span> },
      { label: "Lead paragraph", action: "paragraph-lead", active: activeEditor?.isActive("paragraph") && activeEditor?.getAttributes("paragraph").textVariant === "lead", icon: <span className="text-xs font-semibold">P1</span> },
      { label: "Sub-heading paragraph", action: "paragraph-sub", active: activeEditor?.isActive("paragraph") && activeEditor?.getAttributes("paragraph").textVariant === "sub", icon: <span className="text-xs font-semibold">P2</span> },
      { label: "Heading 1", action: "heading-1", active: activeEditor?.isActive("heading", { level: 1 }), icon: <Heading1 className="h-4 w-4" /> },
      { label: "Heading 2", action: "heading-2", active: activeEditor?.isActive("heading", { level: 2 }), icon: <Heading2 className="h-4 w-4" /> },
      { label: "Heading 3", action: "heading-3", active: activeEditor?.isActive("heading", { level: 3 }), icon: <Heading3 className="h-4 w-4" /> },
      { label: "Heading 4", action: "heading-4", active: activeEditor?.isActive("heading", { level: 4 }), icon: <Heading4 className="h-4 w-4" /> },
      { label: "Bold", action: "bold", active: activeEditor?.isActive("bold"), icon: <Bold className="h-4 w-4" /> },
      { label: "Italic", action: "italic", active: activeEditor?.isActive("italic"), icon: <Italic className="h-4 w-4" /> },
      { label: "Underline", action: "underline", active: activeEditor?.isActive("underline"), icon: <UnderlineIcon className="h-4 w-4" /> },
      { label: "Strikethrough", action: "strike", active: activeEditor?.isActive("strike"), icon: <Strikethrough className="h-4 w-4" /> },
      { label: "Bullet list", action: "bullet-list", active: activeEditor?.isActive("bulletList"), icon: <List className="h-4 w-4" /> },
      { label: "Numbered list", action: "ordered-list", active: activeEditor?.isActive("orderedList"), icon: <ListOrdered className="h-4 w-4" /> },
      { label: "Callout", action: "quote", active: activeEditor?.isActive("blockquote"), icon: <Lightbulb className="h-4 w-4" /> },
      { label: "Inline code", action: "code", active: activeEditor?.isActive("code"), icon: <Code2 className="h-4 w-4" /> },
      { label: "Highlight", action: "highlight", active: activeEditor?.isActive("highlight"), icon: <Highlighter className="h-4 w-4" /> },
      { label: activeEditor?.isActive("link") ? "Remove link" : "Add link", action: "link", active: activeEditor?.isActive("link"), icon: <Link2 className="h-4 w-4" /> },
      { label: "Horizontal rule", action: "rule", active: false, icon: <Minus className="h-4 w-4" /> },
      { label: "Insert table", action: "table", active: activeEditor?.isActive("table"), icon: <Table2 className="h-4 w-4" /> },
      { label: "Clear formatting", action: "clear", active: false, icon: <Eraser className="h-4 w-4" /> },
    ];

    return (
      <div className="sticky top-0 z-30 rounded-lg border border-border bg-surface/95 p-2 shadow-lg backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-2">
          <div className="flex items-center gap-2">
            <Palette className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            <p className="text-[11px] font-semibold text-stone-200">Formatting toolbar</p>
          </div>
          <p aria-live="polite" className="text-[10px] text-stone-500">
            {toolbarTarget
              ? `${toolbarTarget.kind === "rich" ? "Rich text" : "Plain text"} · ${toolbarTarget.label}`
              : "Focus an editable field to choose a formatting target."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1 border-t border-border pt-2" role="toolbar" aria-label="Test content formatting">
          {buttons.map(({ label, action, active, icon }) => (
            <TestBuilderToolbarButton
              key={action}
              label={label}
              active={Boolean(active)}
              disabled={disabled}
              onClick={() => runFormatting(action)}
            >
              {icon}
            </TestBuilderToolbarButton>
          ))}
          <label className="flex items-center gap-1.5 px-1 text-[10px] text-stone-400">
            Line spacing
            <select
              aria-label="Line spacing"
              value={activeEditor?.getAttributes("paragraph").lineHeight || ""}
              disabled={disabled || !activeEditor?.isActive("paragraph")}
              onChange={(event) => activeEditor?.chain().focus().updateAttributes("paragraph", { lineHeight: event.target.value || null }).run()}
              className="h-8 rounded border border-border bg-background px-2 text-[11px] text-stone-200 outline-none focus:border-amber-500/40 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <option value="">Default</option>
              <option value="1.6">Comfortable (1.6)</option>
              <option value="1.85">Relaxed (1.85)</option>
            </select>
          </label>
          <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
          {colors.map(({ label, value }) => (
            <TestBuilderToolbarButton
              key={value}
              label={`Text color: ${label}`}
              disabled={disabled}
              onClick={() => setActiveTextColor(value)}
            >
              <span className="h-3.5 w-3.5 rounded-full border border-white/30" style={{ backgroundColor: value }} />
            </TestBuilderToolbarButton>
          ))}
          <LucideIconPicker compact triggerLabel="Insert icon" disabled={disabled} onChange={insertIcon} />
        </div>
      </div>
    );
  }

  function renderDefinitionEditor() {
    if (!draft) return null;
    const timerExpiryBehavior = draft.expiryBehavior
      ?? (draft.freezeOnTimeExpiry === true ? "freeze" : "overtime");
    const capExampleSection = draft.sections[0];
    const capRatio = draft.overtimeCapRatio ?? 1 / 3;
    return (
      <>
        <section className="rounded-lg border border-border bg-surface p-4 sm:p-5" aria-labelledby="test-details-title">
          <h3 id="test-details-title" className="text-sm font-semibold text-stone-100">Test details</h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-xs text-stone-400">
              Test title
              <input
                value={draft.title}
                onChange={(event) => setDraft((current) => current ? { ...current, title: event.target.value } : current)}
                className={FIELD_CLASS}
              />
            </label>
            <label className="text-xs text-stone-400">
              Exam family
              <input
                value={draft.examFamily}
                onChange={(event) => setDraft((current) => current ? { ...current, examFamily: event.target.value } : current)}
                placeholder="IELTS"
                className={FIELD_CLASS}
              />
            </label>
            <label className="text-xs text-stone-400">
              Test track
              <select
                value={draft.track}
                onChange={(event) => setDraft((current) => {
                  if (!current) return current;
                  const track = event.target.value as TestTrack;
                  const sections = current.sections.map((section) => ({
                    ...section,
                    timeLimitMinutes: getDefaultSectionMinutes(track, section.skill),
                  }));
                  return {
                    ...current,
                    track,
                    sections,
                    timeLimits: { ...current.timeLimits, totalMinutes: getTestTotalMinutes(sections) },
                  };
                })}
                className={FIELD_CLASS}
              >
                {TRACKS.map((track) => <option key={track} value={track}>{track}</option>)}
              </select>
            </label>
            <div className="rounded-md border border-border bg-background/60 px-3 py-2.5 text-xs text-stone-400">
              <p className="font-medium text-stone-200">
                Estimated total: {getTestTotalMinutes(draft.sections)} minutes
              </p>
              <p className="mt-1 leading-5">
                Based on section time limits: {draft.sections.map((section) => `${section.title} ${section.timeLimitMinutes} min`).join(" · ")}
              </p>
            </div>
            <label className="text-xs text-stone-400 sm:col-span-2">
              Description
              <textarea
                rows={2}
                value={draft.description}
                onChange={(event) => setDraft((current) => current ? { ...current, description: event.target.value } : current)}
                className={FIELD_CLASS}
              />
            </label>
            <div className="space-y-3 rounded-md border border-border bg-background/60 p-3 sm:col-span-2">
              <button
                type="button"
                aria-expanded={timerBehaviorOpen}
                aria-controls="test-timer-behavior-fields"
                onClick={() => setTimerBehaviorOpen((open) => !open)}
                className="flex w-full items-center justify-between gap-3 text-left text-xs font-semibold text-stone-200"
              >
                Timer behavior
                <ChevronDown className={`h-4 w-4 shrink-0 text-stone-500 transition-transform duration-200 ${timerBehaviorOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
              <div id="test-timer-behavior-fields" hidden={!timerBehaviorOpen} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-stone-400">
                  <span className="flex items-center gap-1.5">
                    Tracking mode
                    <span title="Active tab only pauses while this tab or app is hidden. Wall-clock time keeps running while the student is away." aria-label="Tracking mode information" className="inline-flex text-stone-500">
                      <Info className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </span>
                  <select
                    value={draft.trackingMode ?? "active_tab"}
                    onChange={(event) => setDraft((current) => current
                      ? { ...current, trackingMode: event.target.value as TestDefinition["trackingMode"] }
                      : current)}
                    className={FIELD_CLASS}
                  >
                    <option value="active_tab">Active tab only</option>
                    <option value="wall_clock">Wall-clock</option>
                  </select>
                </label>
                <label className="text-xs text-stone-400">
                  <span className="flex items-center gap-1.5">
                    Expiry behavior
                    <span title="Overtime keeps the student working with a red negative timer. Freeze preserves the existing section-expiry behavior. Auto-submit submits when the active section expires." aria-label="Expiry behavior information" className="inline-flex text-stone-500">
                      <Info className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </span>
                  <select
                    value={timerExpiryBehavior}
                    onChange={(event) => {
                      const expiryBehavior = event.target.value as NonNullable<TestDefinition["expiryBehavior"]>;
                      setDraft((current) => current ? {
                        ...current,
                        expiryBehavior,
                        freezeOnTimeExpiry: expiryBehavior === "freeze",
                      } : current);
                    }}
                    className={FIELD_CLASS}
                  >
                    <option value="overtime">Overtime (red negative)</option>
                    <option value="freeze">Freeze on expiry</option>
                    <option value="auto_submit">Auto-submit</option>
                  </select>
                </label>
              </div>
                {timerExpiryBehavior === "overtime" && <div className="space-y-3 border-t border-border pt-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs text-stone-400">
                    <span className="flex items-center gap-1.5">
                      Overtime cap (%)
                      <span title="The cap is applied to each section. The default is one-third of its duration, such as 5 minutes for a 15-minute section." aria-label="Overtime cap information" className="inline-flex text-stone-500">
                        <Info className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </span>
                    <input
                      type="number"
                      min="0.1"
                      max="100"
                      step="0.1"
                      value={capRatio * 100}
                      onChange={(event) => {
                        const nextRatio = Number(event.target.value) / 100;
                        if (!Number.isFinite(nextRatio) || nextRatio <= 0 || nextRatio > 1) return;
                        setDraft((current) => current ? { ...current, overtimeCapRatio: nextRatio } : current);
                      }}
                      className={FIELD_CLASS}
                    />
                    {capExampleSection && <span className="mt-1 block text-[11px] text-stone-500">
                      {Math.max(1, Math.ceil(capExampleSection.timeLimitMinutes * capRatio))} min for a {capExampleSection.timeLimitMinutes} min section
                    </span>}
                  </label>
                  <label className="flex items-start gap-2.5 rounded-md border border-border px-3 py-2.5 text-xs text-stone-300">
                    <input
                      type="checkbox"
                      checked={draft.clampOvertimeAtCap !== false}
                      onChange={(event) => setDraft((current) => current
                        ? { ...current, clampOvertimeAtCap: event.target.checked }
                        : current)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-amber-500"
                    />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 font-medium">
                        Clamp display at cap
                        <span title="When on, the display stays at the negative cap. When off, it returns to 00:00 and shows the soft notice after reaching the cap." aria-label="Timer display cap information" className="inline-flex text-stone-500">
                          <Info className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      </span>
                      <span className="mt-1 block leading-4 text-stone-500">Turn off to reset to 00:00 at the cap.</span>
                    </span>
                  </label>
                </div>
                <label className="block text-xs text-stone-400">
                  <span className="flex items-center gap-1.5">
                    Soft expiry/cap message
                    <span title="Shown as a non-blocking notice in Overtime mode. It never locks the test or submits it." aria-label="Soft expiry message information" className="inline-flex text-stone-500">
                      <Info className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </span>
                  <input
                    value={draft.softExpiryMessage ?? ""}
                    maxLength={500}
                    onChange={(event) => setDraft((current) => current
                      ? { ...current, softExpiryMessage: event.target.value }
                      : current)}
                    className={FIELD_CLASS}
                  />
                </label>
                </div>}
              </div>
            </div>
          </div>
        </section>

        <section className="space-y-4" aria-labelledby="test-sections-title">
          <div className="flex items-center justify-between gap-3">
            <h3 id="test-sections-title" className="text-sm font-semibold text-stone-100">Sections and questions</h3>
            <button
              type="button"
              onClick={() => setDraft((current) => {
                if (!current) return current;
                const newSection = createSection(
                  current.track,
                  SKILLS.includes(current.track as typeof SKILLS[number])
                    ? current.track as typeof SKILLS[number]
                    : "reading",
                );
                const sections = [...current.sections, newSection];
                return {
                  ...current,
                  sections,
                  timeLimits: { ...current.timeLimits, totalMinutes: getTestTotalMinutes(sections) },
                };
              })}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs text-stone-300 transition hover:border-amber-500/40 hover:text-amber-200"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add section
            </button>
          </div>

          {draft.sections.map((section, sectionIndex) => (
            <article key={section.id} className="rounded-lg border border-border bg-surface p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-amber-300">
                  {section.icon && <DynamicLucideIcon name={section.icon} className="h-4 w-4" aria-hidden="true" />}
                  Section {sectionIndex + 1}
                </h4>
                <div className="flex items-center gap-3">
                  <LucideIconPicker
                    value={section.icon}
                    triggerLabel="Section icon"
                    compact
                    onChange={(icon) => updateSection(section.id, { icon })}
                  />
                  <button
                    type="button"
                    onClick={() => setDraft((current) => {
                      if (!current) return current;
                      const sections = current.sections.filter((item) => item.id !== section.id);
                      return {
                        ...current,
                        sections,
                        timeLimits: { ...current.timeLimits, totalMinutes: getTestTotalMinutes(sections) },
                      };
                    })}
                    className="text-[11px] text-stone-500 transition hover:text-rose-300"
                  >
                    Remove section
                  </button>
                </div>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <label className="text-xs text-stone-400">
                  Skill
                  <select
                    value={section.skill}
                    onChange={(event) => updateSection(section.id, { skill: event.target.value as TestSection["skill"] })}
                    className={FIELD_CLASS}
                  >
                    {SKILLS.map((skill) => <option key={skill} value={skill}>{skill}</option>)}
                  </select>
                </label>
                <label className="text-xs text-stone-400">
                  Section title
                  <input value={section.title} onChange={(event) => updateSection(section.id, { title: event.target.value })} className={FIELD_CLASS} />
                </label>
                <label className="text-xs text-stone-400">
                  Time limit (minutes)
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={section.timeLimitMinutes ?? ""}
                    onChange={(event) => updateSection(section.id, { timeLimitMinutes: Number(event.target.value) })}
                    className={FIELD_CLASS}
                  />
                </label>
              </div>

              <div className="mt-5 space-y-4">
                {section.groups.map((group, groupIndex) => (
                  <div key={group.id} className="rounded-md border border-border/80 bg-background/50 p-3 sm:p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h5 className="flex items-center gap-2 text-xs font-semibold text-stone-200">
                        {group.icon && <DynamicLucideIcon name={group.icon} className="h-4 w-4 text-amber-300" aria-hidden="true" />}
                        Question group {groupIndex + 1}
                      </h5>
                      <div className="flex items-center gap-3">
                        <LucideIconPicker
                          value={group.icon}
                          triggerLabel="Question group icon"
                          compact
                          onChange={(icon) => updateGroup(section.id, group.id, { icon })}
                        />
                        <button
                          type="button"
                          onClick={() => updateSection(section.id, { groups: section.groups.filter((item) => item.id !== group.id) })}
                          className="text-[11px] text-stone-500 transition hover:text-rose-300"
                        >
                          Remove group
                        </button>
                      </div>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <label className="text-xs text-stone-400">
                        Group title
                        <input value={group.title} onChange={(event) => updateGroup(section.id, group.id, { title: event.target.value })} className={FIELD_CLASS} />
                      </label>
                      <label className="text-xs text-stone-400">
                        Instructions
                        <input
                          value={group.instructions}
                          {...bindTextField(
                            group.instructions,
                            (instructions) => updateGroup(section.id, group.id, { instructions }),
                            "Group instructions",
                          )}
                          className={FIELD_CLASS}
                        />
                      </label>
                    </div>

                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      <div className="rounded-md border border-border p-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-medium text-stone-300">Passage</p>
                          {group.passage ? (
                            <button type="button" onClick={() => {
                              const { passage: _passage, ...rest } = group;
                              updateGroup(section.id, group.id, rest);
                            }} className="text-[11px] text-stone-500 hover:text-rose-300">Remove</button>
                          ) : (
                            <button type="button" onClick={() => updateGroup(section.id, group.id, { passage: { title: "", body: "" } })} className="text-[11px] text-amber-300 hover:text-amber-200">Add passage</button>
                          )}
                        </div>
                        {group.passage && (
                          <div className="mt-3 space-y-2">
                            <input aria-label="Passage title" value={group.passage.title} onChange={(event) => updateGroup(section.id, group.id, { passage: { ...group.passage!, title: event.target.value } })} placeholder="Passage title" className={FIELD_CLASS} />
                            <TiptapEditor
                              value={group.passage.body}
                              onChange={(body) => updateGroup(section.id, group.id, { passage: { ...group.passage!, body } })}
                              onEditorFocus={(editor) => focusRichField(editor, "Passage text")}
                              onSelectionUpdate={(editor) => handleRichSelectionUpdate(editor, "Passage text")}
                              hideToolbar
                              placeholder="Passage text"
                              ariaLabel="Passage text"
                            />
                          </div>
                        )}
                      </div>
                      <div className="rounded-md border border-border p-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-medium text-stone-300">Audio prompt</p>
                          {group.audioPrompt ? (
                            <button type="button" disabled={audioUploads[group.id]} onClick={() => {
                              const { audioPrompt: _audioPrompt, ...rest } = group;
                              updateGroup(section.id, group.id, rest);
                            }} className="text-[11px] text-stone-500 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-50">Remove</button>
                          ) : (
                            <button type="button" onClick={() => updateGroup(section.id, group.id, { audioPrompt: { title: "", instructions: "" } })} className="text-[11px] text-amber-300 hover:text-amber-200">Add audio prompt</button>
                          )}
                        </div>
                        {group.audioPrompt && (
                          <div className="mt-3 space-y-2">
                            <input aria-label="Audio prompt title" value={group.audioPrompt.title} onChange={(event) => updateGroup(section.id, group.id, { audioPrompt: { ...group.audioPrompt!, title: event.target.value } })} placeholder="Prompt title" className={FIELD_CLASS} />
                            <input
                              aria-label="Audio instructions"
                              value={group.audioPrompt.instructions}
                              {...bindTextField(
                                group.audioPrompt.instructions,
                                (instructions) => updateGroup(section.id, group.id, { audioPrompt: { ...group.audioPrompt!, instructions } }),
                                "Audio instructions",
                              )}
                              placeholder="Instructions"
                              className={FIELD_CLASS}
                            />
                            <input aria-label="Audio URL" value={group.audioPrompt.audioUrl || ""} onChange={(event) => updateGroup(section.id, group.id, { audioPrompt: { ...group.audioPrompt!, audioUrl: event.target.value } })} placeholder="Audio URL (optional)" className={FIELD_CLASS} />
                            <label className="block text-xs text-stone-400">
                              Upload audio file (MP3, WAV, OGG, or M4A · up to 20 MB)
                              <input
                                type="file"
                                accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,.mp3,.wav,.ogg,.m4a"
                                aria-label={`Upload audio file for ${group.title}`}
                                disabled={audioUploads[group.id]}
                                onChange={(event) => {
                                  const file = event.currentTarget.files?.[0];
                                  if (file) void uploadAudioFile(section.id, group, file);
                                  event.currentTarget.value = "";
                                }}
                                className="mt-1 block w-full text-xs text-stone-400 file:mr-3 file:rounded file:border-0 file:bg-amber-500/10 file:px-2 file:py-1.5 file:text-xs file:text-amber-200"
                              />
                              {audioUploads[group.id] && <span role="status" className="mt-1 block text-[11px] text-amber-300">Uploading audio...</span>}
                              {audioUploadErrors[group.id] && <span role="alert" className="mt-1 block text-[11px] text-rose-300">{audioUploadErrors[group.id]}</span>}
                            </label>
                            {group.audioPrompt.audioUrl?.trim() && (
                              <CustomAudioPlayer
                                src={group.audioPrompt.audioUrl.trim()}
                                label={group.audioPrompt.title || "Audio prompt"}
                              />
                            )}
                            <input aria-label="Audio description" value={group.audioPrompt.sampleDescription || ""} onChange={(event) => updateGroup(section.id, group.id, { audioPrompt: { ...group.audioPrompt!, sampleDescription: event.target.value } })} placeholder="Prompt description (optional)" className={FIELD_CLASS} />
                            <label className="block text-xs text-stone-400">
                              Transcript (optional)
                              <TiptapEditor
                                value={group.audioPrompt.transcript || ""}
                                onChange={(transcript) => updateGroup(section.id, group.id, { audioPrompt: { ...group.audioPrompt!, transcript } })}
                                onEditorFocus={(editor) => focusRichField(editor, "Audio transcript")}
                                onSelectionUpdate={(editor) => handleRichSelectionUpdate(editor, "Audio transcript")}
                                hideToolbar
                                placeholder="Paste the audio transcript here."
                                ariaLabel="Audio transcript"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    </div>

                    {group.questions.some((question) => question.type === "matching") && (
                      <label className="mt-4 block text-xs text-stone-400">
                        Shared matching options (one per line)
                        <textarea
                          rows={3}
                          value={(group.matchingOptions || []).join("\n")}
                          onChange={(event) => updateGroup(section.id, group.id, { matchingOptions: event.target.value.split("\n") })}
                          className={FIELD_CLASS}
                        />
                      </label>
                    )}
                    <div className="mt-4 space-y-3">
                      {group.questions.map((question, questionIndex) => (
                        <div key={question.id} className="rounded-md border border-border p-3">
                          <div className="flex items-center justify-between gap-3">
                            <p className="text-xs font-medium text-stone-300">Question {questionIndex + 1}</p>
                            <button
                              type="button"
                              onClick={() => updateGroup(section.id, group.id, { questions: group.questions.filter((item) => item.id !== question.id) })}
                              className="text-[11px] text-stone-500 transition hover:text-rose-300"
                            >
                              Remove question
                            </button>
                          </div>
                          <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
                            <label className="text-xs text-stone-400">
                              Prompt
                              <TiptapEditor
                                value={question.prompt}
                                onChange={(prompt) => updateQuestion(section.id, group.id, question.id, { prompt })}
                                onEditorFocus={(editor) => focusRichField(editor, `Question ${questionIndex + 1} prompt`)}
                                onSelectionUpdate={(editor) => handleRichSelectionUpdate(editor, `Question ${questionIndex + 1} prompt`)}
                                hideToolbar
                                compact
                                placeholder="Question prompt"
                                ariaLabel={`Question ${questionIndex + 1} prompt`}
                              />
                            </label>
                            <label className="text-xs text-stone-400">
                              Response type
                              <select
                                value={question.type}
                                onChange={(event) => updateQuestion(section.id, group.id, question.id, {
                                  type: event.target.value as TestQuestion["type"],
                                  correctAnswer: undefined,
                                })}
                                className={FIELD_CLASS}
                              >
                                {QUESTION_TYPES.map((type) => <option key={type} value={type}>{type.replace(/_/g, " ")}</option>)}
                              </select>
                            </label>
                          </div>
                          {question.type === "fill_in_the_blank" && (
                            <p className="mt-2 text-[11px] leading-relaxed text-stone-500">
                              Supported blanks: [answer] or [blank], ___, and repeated em/en dashes (——). Use [answer] in JSON imports.
                            </p>
                          )}
                          {question.type === "multiple_choice" && (
                            <label className="mt-3 block text-xs text-stone-400">
                              Choices (one per line)
                              <textarea
                                rows={3}
                                value={(question.options || []).join("\n")}
                                {...bindTextField(
                                  (question.options || []).join("\n"),
                                  (value) => updateQuestion(section.id, group.id, question.id, { options: value.split("\n") }),
                                  `Question ${questionIndex + 1} choices`,
                                )}
                                className={FIELD_CLASS}
                              />
                            </label>
                          )}
                          {question.type !== "multiple_choice" && question.type !== "matching" && (
                            <label className="mt-3 block text-xs text-stone-400">
                              Answer placeholder (optional)
                              <input value={question.placeholder || ""} onChange={(event) => updateQuestion(section.id, group.id, question.id, { placeholder: event.target.value })} className={FIELD_CLASS} />
                            </label>
                          )}
                          {["multiple_choice", "matching", "true_false_not_given", "yes_no_not_given"].includes(question.type) && (
                            <label className="mt-3 block text-xs text-stone-400">
                              Correct answer (optional)
                              <select
                                value={question.correctAnswer || ""}
                                onChange={(event) => updateQuestion(section.id, group.id, question.id, { correctAnswer: event.target.value || undefined })}
                                className={FIELD_CLASS}
                              >
                                <option value="">No answer key</option>
                                {(question.type === "multiple_choice"
                                  ? question.options || []
                                  : question.type === "matching"
                                    ? group.matchingOptions || []
                                    : question.type === "true_false_not_given"
                                      ? ["True", "False", "Not Given"]
                                      : ["Yes", "No", "Not Given"]
                                ).map((answer) => <option key={answer} value={answer}>{answer}</option>)}
                              </select>
                            </label>
                          )}
                          {(question.type === "fill_in_the_blank" || question.type === "short_answer" || question.type === "long_answer") && (
                            <label className="mt-3 block text-xs text-stone-400">
                              Answer key (optional)
                              <input value={question.correctAnswer || ""} onChange={(event) => updateQuestion(section.id, group.id, question.id, { correctAnswer: event.target.value || undefined })} className={FIELD_CLASS} />
                            </label>
                          )}
                          {(section.skill === "speaking" || question.responseMode === "spoken") && (
                            <div className="mt-4 rounded-md border border-border p-3">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-medium text-stone-300">Examiner audio prompt</p>
                                {question.audioPrompt ? (
                                  <button
                                    type="button"
                                    disabled={audioUploads[`${group.id}:${question.id}`]}
                                    onClick={() => updateQuestion(section.id, group.id, question.id, { audioPrompt: undefined })}
                                    className="text-[11px] text-stone-500 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    Remove
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => updateQuestion(section.id, group.id, question.id, {
                                      audioPrompt: { title: "", instructions: "" },
                                    })}
                                    className="text-[11px] text-amber-300 hover:text-amber-200"
                                  >
                                    Add examiner audio prompt
                                  </button>
                                )}
                              </div>
                              {question.audioPrompt && (
                                <div className="mt-3 space-y-2">
                                  <input
                                    aria-label={`Examiner audio prompt title for question ${questionIndex + 1}`}
                                    value={question.audioPrompt.title}
                                    onChange={(event) => updateQuestion(section.id, group.id, question.id, {
                                      audioPrompt: { ...question.audioPrompt!, title: event.target.value },
                                    })}
                                    placeholder="Prompt title"
                                    className={FIELD_CLASS}
                                  />
                                  <input
                                    aria-label={`Examiner audio instructions for question ${questionIndex + 1}`}
                                    value={question.audioPrompt.instructions}
                                    {...bindTextField(
                                      question.audioPrompt.instructions,
                                      (instructions) => updateQuestion(section.id, group.id, question.id, {
                                        audioPrompt: { ...question.audioPrompt!, instructions },
                                      }),
                                      `Question ${questionIndex + 1} examiner audio instructions`,
                                    )}
                                    placeholder="Instructions"
                                    className={FIELD_CLASS}
                                  />
                                  <input
                                    aria-label={`Examiner audio URL for question ${questionIndex + 1}`}
                                    value={question.audioPrompt.audioUrl || ""}
                                    onChange={(event) => updateQuestion(section.id, group.id, question.id, {
                                      audioPrompt: { ...question.audioPrompt!, audioUrl: event.target.value },
                                    })}
                                    placeholder="Audio URL (optional)"
                                    className={FIELD_CLASS}
                                  />
                                  <label className="block text-xs text-stone-400">
                                    Upload audio file (MP3, WAV, OGG, or M4A · up to 20 MB)
                                    <input
                                      type="file"
                                      accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,.mp3,.wav,.ogg,.m4a"
                                      aria-label={`Upload examiner audio for question ${questionIndex + 1}`}
                                      disabled={audioUploads[`${group.id}:${question.id}`]}
                                      onChange={(event) => {
                                        const file = event.currentTarget.files?.[0];
                                        if (file) void uploadAudioFile(section.id, group, file, question.id);
                                        event.currentTarget.value = "";
                                      }}
                                      className="mt-1 block w-full text-xs text-stone-400 file:mr-3 file:rounded file:border-0 file:bg-amber-500/10 file:px-2 file:py-1.5 file:text-xs file:text-amber-200"
                                    />
                                    {audioUploads[`${group.id}:${question.id}`] && <span role="status" className="mt-1 block text-[11px] text-amber-300">Uploading audio...</span>}
                                    {audioUploadErrors[`${group.id}:${question.id}`] && <span role="alert" className="mt-1 block text-[11px] text-rose-300">{audioUploadErrors[`${group.id}:${question.id}`]}</span>}
                                  </label>
                                  {question.audioPrompt.audioUrl?.trim() && (
                                    <CustomAudioPlayer
                                      src={question.audioPrompt.audioUrl.trim()}
                                      label={question.audioPrompt.title || "Examiner audio prompt"}
                                    />
                                  )}
                                  <input
                                    aria-label={`Examiner audio description for question ${questionIndex + 1}`}
                                    value={question.audioPrompt.sampleDescription || ""}
                                    onChange={(event) => updateQuestion(section.id, group.id, question.id, {
                                      audioPrompt: { ...question.audioPrompt!, sampleDescription: event.target.value },
                                    })}
                                    placeholder="Prompt description (optional)"
                                    className={FIELD_CLASS}
                                  />
                                  <label className="block text-xs text-stone-400">
                                    Transcript (optional)
                                    <TiptapEditor
                                      value={question.audioPrompt.transcript || ""}
                                      onChange={(transcript) => updateQuestion(section.id, group.id, question.id, {
                                        audioPrompt: { ...question.audioPrompt!, transcript },
                                      })}
                                      onEditorFocus={(editor) => focusRichField(editor, `Question ${questionIndex + 1} examiner audio transcript`)}
                                      onSelectionUpdate={(editor) => handleRichSelectionUpdate(editor, `Question ${questionIndex + 1} examiner audio transcript`)}
                                      hideToolbar
                                      placeholder="Paste the examiner audio transcript here."
                                      ariaLabel={`Examiner audio transcript for question ${questionIndex + 1}`}
                                    />
                                  </label>
                                  <label className="flex items-center gap-2 text-xs text-stone-400">
                                    <input
                                      type="checkbox"
                                      checked={question.audioPrompt.allowStudentTranscript !== false}
                                      onChange={(event) => updateQuestion(section.id, group.id, question.id, {
                                        audioPrompt: {
                                          ...question.audioPrompt!,
                                          allowStudentTranscript: event.target.checked,
                                        },
                                      })}
                                      className="accent-amber-400"
                                    />
                                    Allow student transcript
                                  </label>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => updateGroup(section.id, group.id, {
                        questions: [...group.questions, {
                          id: crypto.randomUUID(),
                          type: "short_answer",
                          prompt: "Enter the question prompt.",
                        }],
                      })}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs text-stone-300 transition hover:border-amber-500/40 hover:text-amber-200"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add question
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => updateSection(section.id, {
                  groups: [...section.groups, {
                    id: crypto.randomUUID(),
                    title: "Question group",
                    instructions: "Enter instructions.",
                    questions: [{
                      id: crypto.randomUUID(),
                      type: "short_answer",
                      prompt: "Enter the question prompt.",
                    }],
                  }],
                })}
                className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs text-stone-300 transition hover:border-amber-500/40 hover:text-amber-200"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add question group
              </button>
            </article>
          ))}
        </section>
      </>
    );
  }

  if (view === "archive") {
    const activeJson = archiveJson?.kind === archiveTab ? archiveJson : null;
    return (
      <section className="space-y-5" aria-labelledby="test-json-archive-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <button type="button" onClick={() => setView("list")} className="inline-flex items-center gap-2 text-xs text-stone-500 transition hover:text-amber-300">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Tests
            </button>
            <h2 id="test-json-archive-title" className="mt-2 text-xl font-semibold text-stone-100">JSON Archive</h2>
            <p className="mt-1 text-xs text-stone-500">Inspect, copy, or download lesson and test JSON.</p>
          </div>
        </div>

        <div className="flex gap-1 rounded-lg border border-border bg-background/60 p-1" role="tablist" aria-label="JSON archive sections">
          <button
            type="button"
            role="tab"
            aria-selected={archiveTab === "lessons"}
            onClick={() => {
              setArchiveTab("lessons");
              setArchiveError(null);
              setArchiveNotice(null);
            }}
            className={`rounded-md px-3 py-2 text-xs transition ${archiveTab === "lessons" ? "bg-amber-500/15 text-amber-200" : "text-stone-400 hover:text-stone-200"}`}
          >
            Lesson JSONs
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={archiveTab === "tests"}
            onClick={() => {
              setArchiveTab("tests");
              setArchiveError(null);
              setArchiveNotice(null);
            }}
            className={`rounded-md px-3 py-2 text-xs transition ${archiveTab === "tests" ? "bg-amber-500/15 text-amber-200" : "text-stone-400 hover:text-stone-200"}`}
          >
            Test JSONs
          </button>
        </div>

        {archiveNotice && <p role="status" className="rounded-md border border-emerald-500/20 bg-emerald-500/[0.05] px-3 py-2 text-xs text-emerald-300">{archiveNotice}</p>}
        {archiveError && <p role="alert" className="rounded-md border border-rose-500/20 bg-rose-500/[0.05] px-3 py-2 text-xs text-rose-200">{archiveError}</p>}
        {archiveTab === "tests" && error && <p role="alert" className="rounded-md border border-rose-500/20 bg-rose-500/[0.05] px-3 py-2 text-xs text-rose-200">{error}</p>}

        <div className="grid gap-4 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <div className="space-y-3" role="tabpanel">
            {archiveTab === "lessons" ? (
              lessons.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-surface/40 px-5 py-10 text-center">
                  <p className="text-sm font-medium text-stone-200">No instructor lessons available</p>
                  <p className="mt-1 text-xs text-stone-500">Lessons you own will appear here.</p>
                </div>
              ) : lessons.map((lesson) => (
                <article key={lesson.id} className="rounded-lg border border-border bg-surface p-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-medium text-stone-100">{lesson.title}</h3>
                      <p className="mt-1 text-[11px] capitalize text-stone-500">{lesson.status} lesson</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {(["view", "copy", "download"] as const).map((action) => (
                          <button
                            key={action}
                            type="button"
                            onClick={() => void handleLessonArchiveAction(lesson, action)}
                            disabled={archiveLoadingId !== null}
                            className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-[11px] text-stone-300 transition hover:border-amber-500/30 hover:text-amber-200 disabled:cursor-wait disabled:opacity-50"
                          >
                            {action === "view" ? <Eye className="h-3 w-3" aria-hidden="true" />
                              : action === "copy" ? <Copy className="h-3 w-3" aria-hidden="true" />
                                : <Download className="h-3 w-3" aria-hidden="true" />}
                            {archiveLoadingId === lesson.id ? "Loading..." : action === "view" ? "View JSON" : action === "copy" ? "Copy JSON" : "Download"}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => beginNewTest([lesson.id])}
                          className="rounded-md border border-amber-500/20 bg-amber-500/[0.05] px-2.5 py-1.5 text-[11px] text-amber-200 transition hover:bg-amber-500/10"
                        >
                          Generate from this lesson
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              ))
            ) : loading ? (
              <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-stone-500">Loading saved tests...</div>
            ) : error ? null : tests.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-surface/40 px-5 py-10 text-center">
                <p className="text-sm font-medium text-stone-200">No saved test JSONs</p>
                <p className="mt-1 text-xs text-stone-500">Tests you save will appear here.</p>
              </div>
            ) : tests.map((test) => (
              <article key={test.id} className="rounded-lg border border-border bg-surface p-4">
                <div className="flex min-w-0 items-start gap-3">
                  <FileJson2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-medium text-stone-100">{test.title}</h3>
                    <p className="mt-1 text-[11px] text-stone-500">{test.track} · {getTestTotalMinutes(test.sections)} min · {test.sections.length} sections</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {(["view", "copy", "download"] as const).map((action) => (
                        <button
                          key={action}
                          type="button"
                          onClick={() => void handleTestArchiveAction(test, action)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-[11px] text-stone-300 transition hover:border-amber-500/30 hover:text-amber-200"
                        >
                          {action === "view" ? <Eye className="h-3 w-3" aria-hidden="true" />
                            : action === "copy" ? <Copy className="h-3 w-3" aria-hidden="true" />
                              : <Download className="h-3 w-3" aria-hidden="true" />}
                          {action === "view" ? "View JSON" : action === "copy" ? "Copy JSON" : "Download"}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => beginTestClone(test)}
                        className="rounded-md border border-amber-500/20 bg-amber-500/[0.05] px-2.5 py-1.5 text-[11px] text-amber-200 transition hover:bg-amber-500/10"
                      >
                        Load as copy
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>

          <aside className="min-h-64 rounded-xl border border-border bg-surface p-4" aria-label="Formatted JSON preview">
            {activeJson ? (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-stone-100">{activeJson.title}</h3>
                    <p className="text-[10px] uppercase tracking-wide text-stone-500">{archiveTab === "lessons" ? "Lesson JSON" : "Test definition JSON"}</p>
                  </div>
                  <span className="text-[10px] text-emerald-300">Formatted</span>
                </div>
                <pre className="max-h-[70vh] overflow-auto rounded-md border border-border/70 bg-background p-3 text-[11px] leading-5 text-stone-300">
                  <code>{activeJson.json}</code>
                </pre>
              </>
            ) : (
              <div className="flex min-h-56 flex-col items-center justify-center text-center">
                <FileJson2 className="h-6 w-6 text-stone-600" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-stone-300">Select an item to inspect its JSON</p>
                <p className="mt-1 max-w-xs text-xs leading-5 text-stone-500">
                  {archiveTab === "lessons"
                    ? "Lesson content is fetched only when you view, copy, or download it."
                    : "Saved test definitions are ready to inspect, export, or load as a copy."}
                </p>
              </div>
            )}
          </aside>
        </div>
      </section>
    );
  }

  if (view === "preview" && previewTest) {
    return (
      <section className="space-y-5" aria-labelledby="test-preview-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={() => setView("list")} className="inline-flex items-center gap-2 text-sm text-stone-400 hover:text-amber-300">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Tests
          </button>
          <button type="button" onClick={() => beginEdit(previewTest)} className="rounded-md border border-border px-3 py-2 text-xs text-stone-300 hover:border-amber-500/40 hover:text-amber-200">Edit test</button>
        </div>
        <div className="rounded-xl border border-border bg-surface p-5 sm:p-7">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-400">
            {previewTest.examFamily} · {previewTest.track} · {getTestTotalMinutes(previewTest.sections)} min total
          </p>
          <h2 id="test-preview-title" className="mt-2 text-2xl font-semibold text-stone-100">{previewTest.title}</h2>
          <p className="mt-2 text-sm text-stone-400">{previewTest.description}</p>
          <div className="mt-5 space-y-4">
            {previewTest.sections.map((section, sectionIndex) => (
              <article key={section.id} className="rounded-lg border border-border bg-background/60 p-4">
                <h3 className="flex items-center gap-2 font-semibold text-stone-100">
                  {section.icon && <DynamicLucideIcon name={section.icon} className="h-4 w-4 text-amber-300" aria-hidden="true" />}
                  Section {sectionIndex + 1}: {section.title} · {section.timeLimitMinutes} min
                </h3>
                <div className="mt-3 space-y-3">
                  {section.groups.map((group) => (
                    <div key={group.id} className="rounded-md border border-border/70 p-3">
                      <h4 className="flex items-center gap-2 text-sm font-medium text-stone-200">
                        {group.icon && <DynamicLucideIcon name={group.icon} className="h-4 w-4 text-amber-300" aria-hidden="true" />}
                        {group.title}
                      </h4>
                      <MarkdownContent value={group.instructions} className="mt-1 text-xs text-stone-500" />
                      {group.audioPrompt && (
                        <div className="mt-2">
                          <p className="text-xs text-stone-400">
                            Audio: {group.audioPrompt.title}
                            {group.audioPrompt.audioUrl ? ` · ${group.audioPrompt.audioUrl}` : ""}
                          </p>
                          {group.audioPrompt.audioUrl && (
                            <div className="mt-2">
                              <CustomAudioPlayer
                                src={group.audioPrompt.audioUrl}
                                label={group.audioPrompt.title || "Audio prompt"}
                              />
                            </div>
                          )}
                        </div>
                      )}
                      {group.passage && (
                        <div className="mt-3 rounded bg-background p-3">
                          <p className="text-xs font-medium text-stone-300">{group.passage.title}</p>
                          <MarkdownContent value={group.passage.body} className="mt-1 text-xs leading-5 text-stone-400" />
                        </div>
                      )}
                      {group.matchingOptions && (
                        <p className="mt-3 text-xs text-stone-500">
                          Shared matching options: {group.matchingOptions.join(" · ")}
                        </p>
                      )}
                      <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-stone-300">
                        {group.questions.map((question) => {
                          const fillBlanks = question.type === "fill_in_the_blank"
                            ? parseFillInBlanks(
                              question.prompt,
                              question.correctAnswer ? [question.correctAnswer] : [],
                            )
                            : [];
                          return (
                            <li key={question.id}>
                              {fillBlanks.length > 0 ? (
                                <FillInBlanksMarkdown
                                  blockId={question.id}
                                  text={question.prompt}
                                  acceptableAnswers={fillBlanks.map((blank) =>
                                    blank.answer ? [blank.answer] : [],
                                  )}
                                  values={Object.fromEntries(fillBlanks.map((_, blankIndex) => [
                                    `${question.id}-blank-${blankIndex}`,
                                    previewFillBlankValues[`${question.id}-blank-${blankIndex}`] || "",
                                  ]))}
                                  onChange={(blankIndex, value) =>
                                    setPreviewFillBlankValues((current) => ({
                                      ...current,
                                      [`${question.id}-blank-${blankIndex}`]: value,
                                    }))
                                  }
                                  className="text-sm text-stone-300"
                                />
                              ) : (
                                <MarkdownContent value={question.prompt} className="text-sm text-stone-300" />
                              )}
                              {question.options && (
                                <ul className="mt-1 list-disc pl-5 text-xs text-stone-500">
                                  {question.options.map((option) => (
                                    <li key={option}><MarkdownContent value={option} className="text-xs text-stone-500 [&_p]:my-0" /></li>
                                  ))}
                                </ul>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (view === "edit" && draft) {
    return (
      <section className="space-y-5" aria-labelledby="test-editor-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <button type="button" onClick={closeEditor} className="inline-flex items-center gap-2 text-xs text-stone-500 transition hover:text-amber-300">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Tests list
            </button>
            <h2 id="test-editor-title" className="mt-2 text-xl font-semibold text-stone-100">
              {assignmentOnly ? "Assign students" : editingId ? "Edit test" : "Create test"}
            </h2>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={closeEditor} disabled={saving || generating} className="rounded-md border border-border px-3 py-2 text-xs text-stone-300 hover:border-stone-600">Cancel</button>
            <button type="button" onClick={() => void saveTest()} disabled={saving || generating} className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-3 py-2 text-xs font-semibold text-stone-950 transition hover:bg-amber-400 disabled:opacity-60">
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {saving ? "Saving..." : editingId ? "Save test" : "Create test"}
            </button>
          </div>
        </div>

        {notice && <p role="status" className="rounded-md border border-emerald-500/20 bg-emerald-500/[0.05] px-3 py-2 text-xs text-emerald-300">{notice}</p>}
        {error && <p role="alert" className="rounded-md border border-rose-500/20 bg-rose-500/[0.05] px-3 py-2 text-xs text-rose-200">{error}</p>}

        {!assignmentOnly && renderFormattingToolbar()}

        {!assignmentOnly && (
          <>
            {!editingId && (
              <details open={generationPanelOpen} onToggle={(event) => setGenerationPanelOpen(event.currentTarget.open)} className="rounded-lg border border-border bg-surface p-4 sm:p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-stone-100 [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
                    Generate from Lesson(s)
                  </span>
                  <ChevronDown className="h-4 w-4 text-stone-500" aria-hidden="true" />
                </summary>
                <div className="mt-4 space-y-4 border-t border-border pt-4">
                  <p className="text-xs leading-5 text-stone-500">
                    Create an editable IELTS test draft from lesson content. Generated content is checked against source excerpts and is not saved until you choose Create test.
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-xs text-stone-400">
                      Test track
                      <select
                        value={generationTrack}
                        onChange={(event) => setGenerationTrack(event.target.value as TestTrack)}
                        disabled={generating}
                        className={FIELD_CLASS}
                      >
                        {TRACKS.map((track) => (
                          <option key={track} value={track}>{track}</option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs text-stone-400">
                      Focus or notes (optional)
                      <textarea
                        rows={2}
                        maxLength={1200}
                        value={generationFocusNotes}
                        onChange={(event) => setGenerationFocusNotes(event.target.value)}
                        disabled={generating}
                        placeholder="For example: focus on travel vocabulary and reading for detail."
                        className={FIELD_CLASS}
                      />
                    </label>
                  </div>

                  <fieldset>
                    <legend className="text-xs font-medium text-stone-300">Existing instructor lessons</legend>
                    {lessons.length === 0 ? (
                      <p className="mt-2 rounded-md border border-dashed border-border px-3 py-3 text-xs text-stone-500">
                        No instructor lessons are available. You can upload or paste lesson JSON below.
                      </p>
                    ) : (
                      <ul className="mt-2 grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
                        {lessons.map((lesson) => (
                          <li key={lesson.id}>
                            <label className="flex cursor-pointer items-start gap-3 rounded-md border border-border px-3 py-2.5 transition hover:border-amber-500/30">
                              <input
                                type="checkbox"
                                checked={selectedLessonIds.includes(lesson.id)}
                                onChange={() => toggleLessonSource(lesson.id)}
                                disabled={generating}
                                className="mt-0.5 accent-amber-400"
                              />
                              <span className="min-w-0">
                                <span className="block truncate text-xs font-medium text-stone-200">{lesson.title}</span>
                                <span className="mt-0.5 block text-[10px] capitalize text-stone-500">{lesson.status}</span>
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    )}
                  </fieldset>

                  <label className="block text-xs text-stone-400">
                    Upload lesson JSON files (up to 5 files, 1 MB each)
                    <span className="mt-2 flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2.5 text-xs text-stone-400">
                      <UploadCloud className="h-4 w-4 text-amber-300" aria-hidden="true" />
                      <input
                        type="file"
                        accept=".json,application/json"
                        multiple
                        disabled={generating}
                        onChange={(event) => {
                          void addLessonJsonFiles(event.target.files);
                          event.target.value = "";
                        }}
                        className="min-w-0 text-xs file:mr-3 file:rounded file:border-0 file:bg-amber-500/10 file:px-2 file:py-1 file:text-xs file:text-amber-200"
                      />
                    </span>
                  </label>
                  {uploadedLessonSources.length > 0 && (
                    <ul className="space-y-1">
                      {uploadedLessonSources.map((source, index) => (
                        <li key={`${source.name}-${index}`} className="flex items-center justify-between gap-3 rounded border border-border/70 px-3 py-2 text-xs text-stone-400">
                          <span className="truncate">{source.name}</span>
                          <button
                            type="button"
                            onClick={() => setUploadedLessonSources((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                            disabled={generating}
                            aria-label={`Remove ${source.name}`}
                            className="text-stone-500 transition hover:text-rose-300"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <label className="block text-xs text-stone-400">
                    Or paste lesson JSON
                    <textarea
                      rows={5}
                      value={pastedLessonJson}
                      onChange={(event) => {
                        setPastedLessonJson(event.target.value);
                        setGenerationError(null);
                      }}
                      disabled={generating}
                      placeholder={'Paste one lesson JSON object or an array of lesson JSON objects.'}
                      className={`${FIELD_CLASS} font-mono text-xs`}
                    />
                  </label>
                  <p className="text-[11px] leading-5 text-stone-500">
                    Selected lesson text is sent to Fluentia&apos;s configured AI provider for draft generation. Review the result before saving.
                  </p>
                  {generationError && (
                    <p role="alert" className="rounded-md border border-rose-500/20 bg-rose-500/[0.05] px-3 py-2 text-xs text-rose-200">
                      {generationError}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => void generateTestDraft()}
                    disabled={generating}
                    className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-3.5 py-2.5 text-xs font-semibold text-stone-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    {generating ? "Generating draft..." : "Generate editable draft"}
                  </button>
                </div>
              </details>
            )}
            <section className="rounded-lg border border-border bg-surface p-4 sm:p-5" aria-labelledby="json-import-title">
              <button
                type="button"
                aria-expanded={jsonImportOpen}
                aria-controls="json-import-fields"
                onClick={() => setJsonImportOpen((open) => !open)}
                className="flex w-full items-center justify-between gap-3 text-left"
              >
                <span className="flex items-center gap-2">
                  <FileJson2 className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  <span id="json-import-title" className="text-sm font-semibold text-stone-100">Load from JSON</span>
                </span>
                <ChevronDown className={`h-4 w-4 shrink-0 text-stone-500 transition-transform duration-200 ${jsonImportOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>
              <div id="json-import-fields" hidden={!jsonImportOpen}>
                <p className="mt-1 text-xs leading-5 text-stone-500">
                Add a timeLimitMinutes value to each section. The total is calculated from those section limits.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input
                    ref={testJsonFileInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    aria-label="Upload test JSON file"
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = "";
                      if (file) void handleTestJsonFileUpload(file);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => testJsonFileInputRef.current?.click()}
                    disabled={isReadingTestJson || saving}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs font-medium text-stone-200 transition hover:bg-border/60 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                    {isReadingTestJson ? "Reading JSON..." : "Upload JSON"}
                  </button>
                  {selectedTestJsonFile && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-stone-400">
                      <span>{selectedTestJsonFile.name} ({formatJsonFileSize(selectedTestJsonFile.size)})</span>
                      <button
                        type="button"
                        aria-label="Clear selected test JSON file"
                        disabled={isReadingTestJson}
                        onClick={() => setSelectedTestJsonFile(null)}
                        className="rounded p-0.5 text-stone-500 transition hover:text-stone-100 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </span>
                  )}
                </div>
                <textarea
                rows={7}
                value={jsonInput}
                onChange={(event) => {
                  setJsonInput(event.target.value);
                  setJsonErrors([]);
                }}
                placeholder={'{\n  "examFamily": "ielts",\n  "track": "full",\n  "title": "Sample test",\n  "description": "A complete practice test",\n  "timeLimits": { "totalMinutes": 60 },\n  "sections": [{\n    "id": "reading",\n    "skill": "reading",\n    "title": "Reading",\n    "timeLimitMinutes": 60,\n    "groups": [{\n      "id": "reading-group-1",\n      "title": "Short passage",\n      "instructions": "Read the passage and answer the questions.",\n      "passage": { "title": "A short text", "body": "Passage text goes here." },\n      "matchingOptions": ["Heading A", "Heading B"],\n      "questions": [\n        { "id": "reading-q1", "type": "true_false_not_given", "prompt": "The text supports this statement.", "correctAnswer": "True" },\n        { "id": "reading-q2", "type": "fill_in_the_blank", "prompt": "The main idea is [shared access]." },\n        { "id": "reading-q3", "type": "matching", "prompt": "Match this heading.", "correctAnswer": "Heading A" }\n      ]\n    }]\n  }]\n}'}
                className={`${FIELD_CLASS} mt-3 font-mono text-xs`}
                />
                {jsonErrors.length > 0 && (
                <div role="alert" className="mt-3 text-xs text-rose-300">
                  <p className="font-medium">{jsonInput.trim() ? "JSON validation feedback" : "Test definition issues"}</p>
                  <ul className="mt-1 space-y-1">
                    {jsonErrors.map((message, index) => <li key={`${message}-${index}`}>{message}</li>)}
                  </ul>
                </div>
                )}
                <button type="button" onClick={loadJsonDefinition} disabled={!jsonInput.trim()} className="mt-3 rounded-md border border-amber-500/30 px-3 py-2 text-xs font-medium text-amber-200 transition hover:bg-amber-500/10 disabled:opacity-50">
                  Validate and load JSON
                </button>
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
                  <button
                    type="button"
                    onClick={downloadTestJson}
                    disabled={!draft || saving || Object.values(audioUploads).some(Boolean)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs font-medium text-stone-200 transition hover:bg-border/60 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Export JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyTestJson()}
                    disabled={!draft || saving || Object.values(audioUploads).some(Boolean)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs font-medium text-stone-200 transition hover:bg-border/60 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy JSON
                  </button>
                  {testJsonCopied && <span role="status" className="text-xs text-emerald-300">Copied!</span>}
                </div>
              </div>
            </section>
            {renderDefinitionEditor()}
          </>
        )}

        {renderAssignmentEditor()}
      </section>
    );
  }

  return (
    <section className="space-y-5" aria-labelledby="instructor-tests-title">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-400">Independent assessment</p>
          <h2 id="instructor-tests-title" className="mt-1 text-2xl font-semibold text-stone-100">Tests</h2>
          <p className="mt-1 text-sm text-stone-500">Build, review, and assign standalone exam practice.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setArchiveTab("lessons");
              setArchiveJson(null);
              setArchiveError(null);
              setArchiveNotice(null);
              setView("archive");
            }}
            className="inline-flex items-center gap-2 rounded-md border border-border px-3.5 py-2.5 text-xs font-medium text-stone-300 transition hover:border-amber-500/30 hover:text-amber-200"
          >
            <Archive className="h-4 w-4" aria-hidden="true" />
            JSON Archive
          </button>
          <button type="button" onClick={() => beginNewTest()} className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-3.5 py-2.5 text-xs font-semibold text-stone-950 transition hover:bg-amber-400">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create test
          </button>
        </div>
      </div>

      {notice && <p role="status" className="rounded-md border border-emerald-500/20 bg-emerald-500/[0.05] px-3 py-2 text-xs text-emerald-300">{notice}</p>}
      {error && <p role="alert" className="rounded-md border border-rose-500/20 bg-rose-500/[0.05] px-3 py-2 text-xs text-rose-200">{error}</p>}
      {studentsError && <p className="text-xs text-stone-500">Student assignment directory: {studentsError}</p>}

      {loading ? (
        <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-stone-500">Loading tests...</div>
      ) : tests.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-surface/40 px-5 py-12 text-center">
          <p className="text-sm font-medium text-stone-200">No tests created yet</p>
          <p className="mt-1 text-xs text-stone-500">Create a test or load a JSON definition to get started.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {tests.map((test) => {
            const assignedNames = test.assignedStudentIds.map((id) =>
              students.find((student) => student.id === id)?.name || "Student account",
            );
            return (
              <li key={test.id} className="rounded-xl border border-border bg-surface p-4 sm:p-5">
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-stone-100">{test.title}</h3>
                      <span className="rounded-full border border-amber-500/20 bg-amber-500/[0.06] px-2 py-0.5 text-[10px] font-medium uppercase text-amber-300">{test.examFamily}</span>
                      <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-stone-400">{test.track}</span>
                    </div>
                    <p className="mt-1 text-xs text-stone-500">{test.description}</p>
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-stone-400">
                      <span>{getTestTotalMinutes(test.sections)} min total</span>
                      <span>{test.sections.map((section) => `${section.title} ${section.timeLimitMinutes} min`).join(" · ")}</span>
                      <span>{test.sections.length} sections</span>
                      <span>{questionCount(test)} questions</span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <UsersRound className="mr-1 h-3.5 w-3.5 text-stone-500" aria-hidden="true" />
                      {assignedNames.length === 0 ? (
                        <span className="text-[11px] text-stone-500">No students assigned</span>
                      ) : assignedNames.map((name, index) => (
                        <span key={`${test.assignedStudentIds[index]}-${index}`} className="rounded-full border border-border px-2 py-1 text-[10px] text-stone-400">{name}</span>
                      ))}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button type="button" onClick={() => { setPreviewTest(test); setView("preview"); }} className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs text-stone-300 transition hover:border-amber-500/30 hover:text-amber-200">
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Preview
                    </button>
                    <button type="button" onClick={() => beginEdit(test)} className="rounded-md border border-border px-3 py-2 text-xs text-stone-300 transition hover:border-amber-500/30 hover:text-amber-200">Edit</button>
                    <button type="button" onClick={() => beginEdit(test, true)} className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs text-stone-300 transition hover:border-amber-500/30 hover:text-amber-200">
                      <UsersRound className="h-3.5 w-3.5" aria-hidden="true" />
                      Assign
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmation({
                        title: "Delete test permanently?",
                        description: `Permanently delete "${test.title}" and all assignments, attempts, and evaluations associated with it? This action cannot be undone.`,
                        confirmLabel: "Delete test",
                        onConfirm: () => deleteTest(test),
                      })}
                      className="inline-flex items-center gap-1.5 rounded-md border border-red-500/30 px-3 py-2 text-xs text-red-300 transition hover:border-red-500/60 hover:bg-red-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <DeleteConfirmationDialog
        request={deleteConfirmation}
        onCancel={() => setDeleteConfirmation(null)}
      />
    </section>
  );
}
