"use client";

import { useEffect, useRef } from "react";
import { MarkdownContent } from "@/components/study-room/markdown-content";
import { TiptapEditor } from "@/components/shared/tiptap-editor";
import type { WritingContentBlock } from "@/types/lesson";

export interface WritingBlockEditorProps {
  block: WritingContentBlock;
  onChange: (changes: Partial<WritingContentBlock>) => void;
}

export function WritingBlockEditor({ block, onChange }: WritingBlockEditorProps) {
  return (
    <div className="space-y-3">
      <label className="block text-xs text-stone-500">
        Prompt title
        <input
          value={block.title}
          onChange={(event) => onChange({ title: event.target.value })}
          placeholder="Writing prompt title"
          className="mt-1 w-full rounded border border-border bg-background p-2 text-xs text-stone-200 outline-none focus:border-amber-500/40"
        />
      </label>
      <label className="block text-xs text-stone-500">
        Instructions
        <TiptapEditor
          value={block.prompt}
          onChange={(prompt) => onChange({ prompt })}
          placeholder="Describe the writing task and any requirements..."
          ariaLabel="Writing prompt instructions"
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs text-stone-500">
          Minimum word count
          <input
            type="number"
            min={0}
            value={block.minWordCount}
            onChange={(event) => onChange({ minWordCount: Math.max(0, Number(event.target.value) || 0) })}
            className="mt-1 w-full rounded border border-border bg-background p-2 text-xs text-stone-200 outline-none focus:border-amber-500/40"
          />
        </label>
        <label className="block text-xs text-stone-500">
          Maximum word count
          <input
            type="number"
            min={0}
            value={block.maxWordCount}
            onChange={(event) => onChange({ maxWordCount: Math.max(0, Number(event.target.value) || 0) })}
            className="mt-1 w-full rounded border border-border bg-background p-2 text-xs text-stone-200 outline-none focus:border-amber-500/40"
          />
        </label>
      </div>
      <label className="block text-xs text-stone-500">
        Guidance / model answer notes (optional)
        <TiptapEditor
          value={block.guidance || ""}
          onChange={(guidance) => onChange({ guidance })}
          placeholder="Private guidance for evaluation or a model answer..."
          ariaLabel="Writing guidance or model answer notes"
        />
      </label>
      <div className="rounded border border-border bg-background/50 p-3">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-400">Student preview</p>
        {block.prompt.trim() ? <MarkdownContent value={block.prompt} className="text-sm leading-relaxed text-stone-300" /> : <p className="text-sm text-stone-500">Add instructions to preview this writing task.</p>}
        <WritingBlockRenderer block={block} value="" isPreview />
      </div>
    </div>
  );
}

export interface WritingBlockRendererProps {
  block: Pick<WritingContentBlock, "id" | "prompt" | "minWordCount" | "maxWordCount">;
  value?: string;
  onChange?: (value: string) => void;
  isPreview?: boolean;
  showPrompt?: boolean;
  readOnly?: boolean;
  className?: string;
}

function countWords(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function WritingBlockRenderer({ block, value = "", onChange, isPreview = false, showPrompt = !isPreview, readOnly = false, className = "" }: WritingBlockRendererProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const wordCount = countWords(value);
  const characterCount = value.length;
  const minimumReached = wordCount >= block.minWordCount;
  const overMaximum = block.maxWordCount > 0 && wordCount > block.maxWordCount;

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.max(textarea.scrollHeight, 180)}px`;
  }, [value]);

  return (
    <div className={`mt-4 space-y-2 ${className}`}>
      {showPrompt && block.prompt.trim() && <MarkdownContent value={block.prompt} className="text-sm leading-relaxed text-stone-300" />}
      <div className="relative">
        <textarea
          ref={textareaRef}
          value={value}
          readOnly={isPreview || readOnly}
          onChange={(event) => onChange?.(event.target.value)}
          placeholder={isPreview ? "Student essay response" : "Start writing your response..."}
          className="min-h-[180px] w-full resize-none overflow-hidden rounded-lg border border-border bg-background p-4 pb-12 text-sm leading-7 text-stone-200 outline-none transition focus:border-amber-500/40 read-only:cursor-default read-only:opacity-80"
          aria-label="Writing response"
        />
        <div className="pointer-events-none absolute bottom-3 right-3 flex flex-wrap justify-end gap-x-3 gap-y-1 text-[11px] tabular-nums text-stone-500">
          <span className={minimumReached ? "text-amber-400" : ""}>{wordCount} / {block.minWordCount} words</span>
          <span>{characterCount} characters</span>
          {overMaximum && <span className="text-red-300">Maximum exceeded</span>}
        </div>
      </div>
    </div>
  );
}
