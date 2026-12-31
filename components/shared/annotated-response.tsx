"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Mark, mergeAttributes, type JSONContent } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import { Bold, Eraser, Highlighter, Italic, MessageSquarePlus, Strikethrough, X } from "lucide-react";
import type { TaskResponseAnnotation } from "@/types/lesson";

const RESPONSE_HIGHLIGHTS = [
  { name: "Green", color: "rgba(16, 185, 129, 0.24)", className: "bg-emerald-500/20 text-emerald-200" },
  { name: "Amber", color: "rgba(245, 158, 11, 0.24)", className: "bg-amber-500/20 text-amber-100" },
  { name: "Coral / Red", color: "rgba(244, 63, 94, 0.24)", className: "bg-rose-500/20 text-rose-200" },
] as const;

const InlineComment = Mark.create({
  name: "inlineComment",
  inclusive: false,

  addAttributes() {
    return {
      note: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-inline-note"),
        renderHTML: (attributes) => attributes.note
          ? { "data-inline-note": attributes.note, title: attributes.note }
          : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-inline-note]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, {
      class: "border-b border-dotted border-amber-300/70 decoration-amber-300/70",
    }), 0];
  },
});

function isDocument(value: unknown): value is JSONContent {
  return Boolean(value && typeof value === "object" && !Array.isArray(value)
    && (value as Record<string, unknown>).type === "doc"
    && Array.isArray((value as Record<string, unknown>).content));
}

function plainTextDocument(value: string): JSONContent {
  const paragraphs = value.split(/\r?\n/).map((line) => ({
    type: "paragraph",
    ...(line ? { content: [{ type: "text", text: line }] } : {}),
  }));
  return { type: "doc", content: paragraphs.length ? paragraphs : [{ type: "paragraph" }] };
}

function annotationContent(response: string, annotation?: TaskResponseAnnotation) {
  if (isDocument(annotation?.annotatedResponseJson)) {
    return { content: annotation.annotatedResponseJson, contentType: "json" as const };
  }
  if (typeof annotation?.annotatedResponseHtml === "string" && annotation.annotatedResponseHtml) {
    return { content: annotation.annotatedResponseHtml, contentType: "html" as const };
  }
  return { content: plainTextDocument(response), contentType: "json" as const };
}

function AnnotationToolbarButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return <button
    type="button"
    aria-label={label}
    title={label}
    disabled={disabled}
    onMouseDown={(event) => event.preventDefault()}
    onClick={onClick}
    className="inline-flex h-7 min-w-7 items-center justify-center rounded border border-border px-1.5 text-stone-300 transition hover:border-amber-500/40 hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-40"
  >{children}</button>;
}

export function AnnotatedResponseEditor({
  response,
  annotation,
  disabled = false,
  ariaLabel,
  onChange,
}: {
  response: string;
  annotation?: TaskResponseAnnotation;
  disabled?: boolean;
  ariaLabel: string;
  onChange: (annotation: TaskResponseAnnotation) => void;
}) {
  const initial = useMemo(() => annotationContent(response, annotation), []);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const selectionRef = useRef<{ from: number; to: number } | null>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const editor = useEditor({
    extensions: [
      StarterKit,
      Highlight.configure({ multicolor: true }),
      InlineComment,
    ],
    content: initial.content,
    contentType: initial.contentType,
    editable: !disabled,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        "aria-label": ariaLabel,
        class: "min-h-[72px] whitespace-pre-wrap break-words px-3 py-2 text-sm leading-relaxed text-stone-200 outline-none [&_p]:my-0 [&_p+_p]:mt-2 [&_mark]:rounded-sm [&_s]:text-rose-200/70",
      },
    },
    onUpdate: ({ editor: updatedEditor }) => {
      onChangeRef.current({
        annotatedResponseHtml: updatedEditor.getHTML(),
        annotatedResponseJson: updatedEditor.getJSON() as Record<string, unknown>,
      });
    },
    onSelectionUpdate: ({ editor: updatedEditor }) => {
      setHasSelection(!updatedEditor.state.selection.empty);
    },
  });

  useEffect(() => {
    if (!editor) return;
    const next = annotationContent(response, annotation);
    const nextJson = next.contentType === "json"
      ? next.content
      : undefined;
    if (nextJson && JSON.stringify(editor.getJSON()) === JSON.stringify(nextJson)) return;
    if (next.contentType === "html" && editor.getHTML() === next.content) return;
    editor.commands.setContent(next.content, { contentType: next.contentType, emitUpdate: false });
  }, [annotation?.annotatedResponseHtml, annotation?.annotatedResponseJson, editor, response]);

  useEffect(() => {
    editor?.setEditable(!disabled);
  }, [disabled, editor]);

  const openCommentEditor = () => {
    if (!editor || editor.state.selection.empty) return;
    selectionRef.current = {
      from: editor.state.selection.from,
      to: editor.state.selection.to,
    };
    setCommentDraft("");
    setCommentOpen(true);
  };

  const applyComment = () => {
    const selection = selectionRef.current;
    const note = commentDraft.trim();
    if (!editor || !selection || !note) return;
    editor.chain()
      .focus()
      .setTextSelection(selection)
      .setMark("inlineComment", { note })
      .run();
    setCommentOpen(false);
  };

  return <div className="response-annotation-editor mt-2 space-y-2">
    <div className="flex flex-wrap items-center gap-1 rounded-md border border-border bg-surface p-1" role="toolbar" aria-label="Response annotation formatting">
      <AnnotationToolbarButton label="Bold" disabled={disabled} onClick={() => editor?.chain().focus().toggleBold().run()}><Bold className="h-3.5 w-3.5" /></AnnotationToolbarButton>
      <AnnotationToolbarButton label="Italic" disabled={disabled} onClick={() => editor?.chain().focus().toggleItalic().run()}><Italic className="h-3.5 w-3.5" /></AnnotationToolbarButton>
      <AnnotationToolbarButton label="Strike through" disabled={disabled} onClick={() => editor?.chain().focus().toggleStrike().run()}><Strikethrough className="h-3.5 w-3.5" /></AnnotationToolbarButton>
      <AnnotationToolbarButton label="Clear formatting" disabled={disabled} onClick={() => editor?.chain().focus().unsetAllMarks().clearNodes().run()}><Eraser className="h-3.5 w-3.5" /></AnnotationToolbarButton>
      <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
      {RESPONSE_HIGHLIGHTS.map(({ name, color, className }) => <AnnotationToolbarButton
        key={name}
        label={`${name} semantic highlight`}
        disabled={disabled}
        onClick={() => editor?.chain().focus().setHighlight({ color }).run()}
      ><Highlighter className={`h-3.5 w-3.5 ${className}`} /></AnnotationToolbarButton>)}
      <AnnotationToolbarButton label="Add inline comment to selected text" disabled={disabled || !hasSelection} onClick={openCommentEditor}>
        <MessageSquarePlus className="h-3.5 w-3.5" />
      </AnnotationToolbarButton>
    </div>
    <div className="flex flex-wrap gap-x-3 gap-y-1 px-1 text-[10px] text-stone-500" aria-label="Semantic highlight legend">
      <span className="text-emerald-300">Green · strong / natural</span>
      <span className="text-amber-300">Amber · needs polish / hedging</span>
      <span className="text-rose-300">Coral / red · grammar / relevance</span>
    </div>
    {commentOpen && <div className="flex gap-2 rounded-md border border-amber-500/30 bg-background p-2">
      <input
        autoFocus
        value={commentDraft}
        onChange={(event) => setCommentDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            applyComment();
          } else if (event.key === "Escape") {
            setCommentOpen(false);
          }
        }}
        maxLength={500}
        aria-label="Inline comment for selected response text"
        placeholder="Add a short note for this phrase..."
        className="min-w-0 flex-1 bg-transparent px-1 text-xs text-stone-200 outline-none placeholder:text-stone-500"
      />
      <button type="button" onClick={applyComment} disabled={!commentDraft.trim()} className="rounded px-2 text-[10px] font-medium text-amber-300 disabled:opacity-40">Attach</button>
      <button type="button" onClick={() => setCommentOpen(false)} aria-label="Close inline comment editor" className="rounded p-1 text-stone-500 hover:text-stone-200"><X className="h-3.5 w-3.5" /></button>
    </div>}
    <div className="rounded-md border border-border bg-surface focus-within:border-amber-500/40">
      <EditorContent editor={editor} />
    </div>
  </div>;
}

export function AnnotatedResponseView({
  annotation,
  ariaLabel,
}: {
  annotation: TaskResponseAnnotation;
  ariaLabel: string;
}) {
  const initial = useMemo(() => annotationContent("", annotation), []);
  const [activeNote, setActiveNote] = useState("");
  const editor = useEditor({
    extensions: [
      StarterKit,
      Highlight.configure({ multicolor: true }),
      InlineComment,
    ],
    content: initial.content,
    contentType: initial.contentType,
    editable: false,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        "aria-label": ariaLabel,
        class: "min-h-0 whitespace-pre-wrap break-words px-2 py-3 text-sm leading-relaxed text-stone-200 [&_p]:my-0 [&_p+_p]:mt-2 [&_mark]:rounded-sm [&_s]:text-rose-200/70",
      },
    },
  });

  useEffect(() => {
    if (!editor) return;
    const next = annotationContent("", annotation);
    if (next.contentType === "json" && JSON.stringify(editor.getJSON()) === JSON.stringify(next.content)) return;
    if (next.contentType === "html" && editor.getHTML() === next.content) return;
    editor.commands.setContent(next.content, { contentType: next.contentType, emitUpdate: false });
  }, [annotation.annotatedResponseHtml, annotation.annotatedResponseJson, editor]);

  return <div className="response-annotation-view relative" onClick={(event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const markedSpan = target.closest<HTMLElement>("[data-inline-note]");
    setActiveNote(markedSpan?.dataset.inlineNote || "");
  }}>
    <EditorContent editor={editor} />
    {activeNote && <div role="tooltip" className="absolute bottom-full left-2 z-10 mb-1 max-w-xs rounded-md border border-amber-500/30 bg-[#111827] px-2.5 py-2 text-xs text-amber-100 shadow-xl">
      {activeNote}
    </div>}
  </div>;
}
