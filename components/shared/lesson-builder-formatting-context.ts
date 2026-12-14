"use client";

import { createContext } from "react";
import type { Editor } from "@tiptap/core";
import type { StudyStepId } from "@/types/lesson";

export type LessonBuilderIconTarget = {
  kind: "content" | "sidebar";
  step: Exclude<StudyStepId, "results">;
  blockId: string;
  label: string;
  icon: string;
  onChange: (icon: string) => void;
};

export type LessonBuilderFormattingContextValue = {
  onEditorFocus: (editor: Editor, label: string) => void;
  onSelectionUpdate: (editor: Editor, label: string) => void;
  onIconTargetChange: (target: LessonBuilderIconTarget) => void;
};

export const LessonBuilderFormattingContext = createContext<LessonBuilderFormattingContextValue | null>(null);
