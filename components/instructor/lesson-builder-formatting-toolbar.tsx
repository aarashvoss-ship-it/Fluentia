"use client";

import type { ReactNode } from "react";
import type { Editor } from "@tiptap/core";
import {
  Bold,
  Code2,
  Eraser,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Highlighter,
  Italic,
  Lightbulb,
  Link2,
  List,
  ListOrdered,
  Minus,
  Palette,
  Strikethrough,
  Table2,
  Underline as UnderlineIcon,
} from "lucide-react";
import { LucideIconPicker } from "@/components/shared/lucide-icon-picker";
import type { LessonBuilderIconTarget } from "@/components/shared/lesson-builder-formatting-context";

function ToolbarButton({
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

export function LessonBuilderFormattingToolbar({
  editor,
  targetLabel,
  iconTarget,
  onIconTargetChange,
}: {
  editor: Editor | null;
  targetLabel: string | null;
  iconTarget: LessonBuilderIconTarget | null;
  onIconTargetChange: (target: LessonBuilderIconTarget | null) => void;
}) {
  const disabled = !editor || editor.isDestroyed;
  const colors = [
    { label: "Amber", value: "#F59E0B" },
    { label: "Indigo", value: "#818CF8" },
    { label: "Emerald", value: "#34D399" },
    { label: "Rose", value: "#FB7185" },
    { label: "Muted gray", value: "#94A3B8" },
  ];

  const run = (action: string) => {
    if (!editor || editor.isDestroyed) return;
    const chain = editor.chain().focus();
    switch (action) {
      case "paragraph": chain.setParagraph().updateAttributes("paragraph", { textVariant: null }).run(); return;
      case "lead": chain.setParagraph().updateAttributes("paragraph", { textVariant: "lead" }).run(); return;
      case "sub": chain.setParagraph().updateAttributes("paragraph", { textVariant: "sub" }).run(); return;
      case "heading-1": chain.setHeading({ level: 1 }).run(); return;
      case "heading-2": chain.setHeading({ level: 2 }).run(); return;
      case "heading-3": chain.setHeading({ level: 3 }).run(); return;
      case "heading-4": chain.setHeading({ level: 4 }).run(); return;
      case "bold": chain.toggleBold().run(); return;
      case "italic": chain.toggleItalic().run(); return;
      case "underline": chain.toggleUnderline().run(); return;
      case "strike": chain.toggleStrike().run(); return;
      case "bullet-list": chain.toggleBulletList().run(); return;
      case "ordered-list": chain.toggleOrderedList().run(); return;
      case "quote": chain.toggleBlockquote().run(); return;
      case "code": chain.toggleCodeBlock().run(); return;
      case "highlight": chain.toggleHighlight({ color: "rgba(245, 158, 11, 0.3)" }).run(); return;
      case "rule": chain.setHorizontalRule().run(); return;
      case "table": chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); return;
      case "add-row": chain.addRowAfter().run(); return;
      case "delete-row": chain.deleteRow().run(); return;
      case "add-column": chain.addColumnAfter().run(); return;
      case "delete-column": chain.deleteColumn().run(); return;
      case "delete-table": chain.deleteTable().run(); return;
      case "clear": chain.unsetAllMarks().clearNodes().run(); return;
      case "link":
        if (editor.isActive("link")) {
          chain.unsetLink().run();
        } else {
          const href = window.prompt("Enter link URL", "https://");
          if (href?.trim()) editor.chain().focus().setLink({ href: href.trim() }).run();
        }
        return;
    }
  };

  return (
    <div data-lesson-formatting-toolbar className="sticky top-16 z-30 rounded-lg border border-border bg-surface/95 p-2 shadow-lg backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-2">
        <div className="flex items-center gap-2">
          <Palette className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
          <p className="text-[11px] font-semibold text-stone-200">Formatting toolbar</p>
        </div>
        <p aria-live="polite" className="text-[10px] text-stone-500">
          {targetLabel || "Focus a lesson text field to use formatting controls."}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1 border-t border-border pt-2" role="toolbar" aria-label="Lesson formatting">
        <fieldset disabled={disabled} className="flex flex-wrap items-center gap-1 border-0 p-0">
        <ToolbarButton label="Normal paragraph" active={Boolean(editor?.isActive("paragraph") && !editor?.getAttributes("paragraph").textVariant)} onClick={() => run("paragraph")}>P</ToolbarButton>
        <ToolbarButton label="Lead paragraph" active={editor?.getAttributes("paragraph").textVariant === "lead"} onClick={() => run("lead")}>P1</ToolbarButton>
        <ToolbarButton label="Sub-heading paragraph" active={editor?.getAttributes("paragraph").textVariant === "sub"} onClick={() => run("sub")}>P2</ToolbarButton>
        <label className="flex items-center gap-1.5 px-1 text-[10px] text-stone-400">
          Line spacing
          <select
            aria-label="Line spacing"
            value={editor?.getAttributes("paragraph").lineHeight || ""}
            disabled={!editor || editor.isDestroyed || !editor.isActive("paragraph")}
            onChange={(event) => editor?.chain().focus().updateAttributes("paragraph", { lineHeight: event.target.value || null }).run()}
            className="h-8 rounded border border-border bg-background px-2 text-[11px] text-stone-200 outline-none focus:border-amber-500/40 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <option value="">Default</option>
            <option value="1.6">Comfortable (1.6)</option>
            <option value="1.85">Relaxed (1.85)</option>
          </select>
        </label>
        <ToolbarButton label="Heading 1" active={Boolean(editor?.isActive("heading", { level: 1 }))} onClick={() => run("heading-1")}><Heading1 className="h-4 w-4" /></ToolbarButton>
        <ToolbarButton label="Heading 2" active={Boolean(editor?.isActive("heading", { level: 2 }))} onClick={() => run("heading-2")}><Heading2 className="h-4 w-4" /></ToolbarButton>
        <ToolbarButton label="Heading 3" active={Boolean(editor?.isActive("heading", { level: 3 }))} onClick={() => run("heading-3")}><Heading3 className="h-4 w-4" /></ToolbarButton>
        <ToolbarButton label="Heading 4" active={Boolean(editor?.isActive("heading", { level: 4 }))} onClick={() => run("heading-4")}><Heading4 className="h-4 w-4" /></ToolbarButton>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
        <ToolbarButton label="Bold" active={Boolean(editor?.isActive("bold"))} onClick={() => run("bold")}><Bold className="h-4 w-4" /></ToolbarButton>
        <ToolbarButton label="Italic" active={Boolean(editor?.isActive("italic"))} onClick={() => run("italic")}><Italic className="h-4 w-4" /></ToolbarButton>
        <ToolbarButton label="Underline" active={Boolean(editor?.isActive("underline"))} onClick={() => run("underline")}><UnderlineIcon className="h-4 w-4" /></ToolbarButton>
        <ToolbarButton label="Strikethrough" active={Boolean(editor?.isActive("strike"))} onClick={() => run("strike")}><Strikethrough className="h-4 w-4" /></ToolbarButton>
        <ToolbarButton label="Highlight" active={Boolean(editor?.isActive("highlight"))} onClick={() => run("highlight")}><Highlighter className="h-4 w-4" /></ToolbarButton>
        <ToolbarButton label="Bullet list" active={Boolean(editor?.isActive("bulletList"))} onClick={() => run("bullet-list")}><List className="h-4 w-4" /></ToolbarButton>
        <ToolbarButton label="Numbered list" active={Boolean(editor?.isActive("orderedList"))} onClick={() => run("ordered-list")}><ListOrdered className="h-4 w-4" /></ToolbarButton>
        <ToolbarButton label="Callout" active={Boolean(editor?.isActive("blockquote"))} onClick={() => run("quote")}><Lightbulb className="h-4 w-4" /></ToolbarButton>
        <ToolbarButton label="Code block" active={Boolean(editor?.isActive("codeBlock"))} onClick={() => run("code")}><Code2 className="h-4 w-4" /></ToolbarButton>
        <ToolbarButton label={editor?.isActive("link") ? "Remove link" : "Add link"} active={Boolean(editor?.isActive("link"))} onClick={() => run("link")}><Link2 className="h-4 w-4" /></ToolbarButton>
        <ToolbarButton label="Horizontal rule" onClick={() => run("rule")}><Minus className="h-4 w-4" /></ToolbarButton>
        <ToolbarButton label="Insert table" active={Boolean(editor?.isActive("table"))} onClick={() => run("table")}><Table2 className="h-4 w-4" /></ToolbarButton>
        {editor?.isActive("table") && <>
          <ToolbarButton label="Add table row" onClick={() => run("add-row")}>+Row</ToolbarButton>
          <ToolbarButton label="Delete table row" onClick={() => run("delete-row")}>-Row</ToolbarButton>
          <ToolbarButton label="Add table column" onClick={() => run("add-column")}>+Col</ToolbarButton>
          <ToolbarButton label="Delete table column" onClick={() => run("delete-column")}>-Col</ToolbarButton>
          <ToolbarButton label="Delete table" onClick={() => run("delete-table")}>×Table</ToolbarButton>
        </>}
        <ToolbarButton label="Clear formatting" onClick={() => run("clear")}><Eraser className="h-4 w-4" /></ToolbarButton>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
        {colors.map(({ label, value }) => (
          <ToolbarButton key={value} label={`Text color: ${label}`} disabled={disabled} onClick={() => editor?.chain().focus().setColor(value).run()}>
            <span className="h-3.5 w-3.5 rounded-full border border-white/30" style={{ backgroundColor: value }} />
          </ToolbarButton>
        ))}
        </fieldset>
        <LucideIconPicker
          compact
          triggerLabel={iconTarget ? `Set icon for ${iconTarget.label}` : "Focus a block to set its icon"}
          disabled={!iconTarget}
          onChange={(icon) => {
            if (!iconTarget) return;
            iconTarget.onChange(icon);
            onIconTargetChange({ ...iconTarget, icon });
          }}
        />
        {iconTarget?.icon && (
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              iconTarget.onChange("");
              onIconTargetChange({ ...iconTarget, icon: "" });
            }}
            className="rounded px-2 py-1 text-[10px] text-stone-400 hover:bg-border hover:text-stone-200"
          >
            Clear icon
          </button>
        )}
      </div>
    </div>
  );
}
