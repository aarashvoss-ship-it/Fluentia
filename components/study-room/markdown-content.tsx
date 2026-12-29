"use client";

import React, { type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import remarkGfm from "remark-gfm";
import { CheckCircle2, XCircle } from "lucide-react";
import { DynamicLucideIcon } from "@/components/shared/lucide-icon-picker";
import { normalizeLegacyAmberMarkup } from "@/lib/brand-colors";

function getTextContent(children: ReactNode): string {
  return React.Children.toArray(children).map((child) => typeof child === "string" ? child : "").join("").trim();
}

function splitListMarker(children: ReactNode) {
  const childNodes = React.Children.toArray(children);
  const firstTextIndex = childNodes.findIndex((child) => typeof child === "string");
  if (firstTextIndex < 0 || typeof childNodes[firstTextIndex] !== "string") return null;
  const firstText = childNodes[firstTextIndex] as string;
  const marker = firstText.match(/^(❌|✅)\s*/);
  if (!marker) return null;
  const isSuccess = marker[1] === "✅";
  childNodes[firstTextIndex] = firstText.slice(marker[0].length);
  return { isSuccess, children: childNodes };
}

function renderComparison(children: ReactNode) {
  const text = getTextContent(children);
  const match = text.match(/^(Before|Incorrect|After|Preferred)\s*:\s*/i);
  if (!match) return null;
  const isBefore = /^(Before|Incorrect)/i.test(match[1]);
  const label = isBefore ? "Before / Incorrect" : "After / Preferred";
  const badgeClass = isBefore
    ? "bg-red-500/10 text-red-400 border border-red-500/20"
    : "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20";
  return { label, badgeClass, prefixLength: match[0].length };
}

function normalizeMarkdown(value: string) {
  const normalized = value.replace(/\\n/g, "\n").trim();
  if (normalized.startsWith('"') && normalized.endsWith('"')) {
    return normalized.slice(1, -1).replace(/\\"/g, '"');
  }
  return normalized;
}

function renderLucideIconTokens(value: string) {
  return value.replace(
    /\{\{lucide:([A-Za-z][A-Za-z0-9]*)(?:\|(#[A-Fa-f0-9]{3,8}))?\}\}/g,
    (_match, iconName: string, color?: string) => `<span data-lucide-icon="${iconName}"${color ? ` style="color: ${color}"` : ""}></span>`,
  );
}

export function MarkdownContent({ value, className = "", plainCode = false, dataTables = false }: { value: string; className?: string; plainCode?: boolean; dataTables?: boolean }) {
  const renderPlainCode = plainCode || className.includes("text-slate-300");
  const markdown = typeof value === "string" ? value : "";
  return (
    <div className={`prose prose-invert max-w-none [&_ul]:mb-3 [&_ol]:mb-3 ${className}`} data-reading-content>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw]}
        components={{
          span: ({ children, style, ...props }) => {
            const iconName = (props as { "data-lucide-icon"?: string })["data-lucide-icon"];
            if (iconName) return <DynamicLucideIcon name={iconName} className="mx-1 inline-block h-4 w-4 align-middle text-current" style={style} aria-label={iconName} />;
            return <span {...props} style={style}>{children}</span>;
          },
          mark: ({ children, ...props }) => <mark {...props} className="rounded-sm px-0.5 text-inherit">{children}</mark>,
          h1: ({ children }) => <h1 className="text-stone-100">{children}</h1>,
          h2: ({ children }) => <h2 className="text-stone-100">{children}</h2>,
          h3: ({ children }) => <h3 className="text-stone-100">{children}</h3>,
          h4: ({ children }) => <h4 className="text-stone-100">{children}</h4>,
          h5: ({ children }) => <h5 className="mb-2 mt-3 text-sm font-semibold leading-snug text-stone-200">{children}</h5>,
          h6: ({ children }) => <h6 className="mb-2 mt-3 text-xs font-semibold leading-snug text-stone-300">{children}</h6>,
          strong: ({ children }) => <strong>{children}</strong>,
          p: ({ children, style, className: paragraphClassName, ...props }) => {
            const lineHeight = (props as { "data-line-height"?: string })["data-line-height"];
            const paragraphLineHeight = lineHeight === "1.6" || lineHeight === "1.85" ? lineHeight : undefined;
            const comparison = renderComparison(children);
            if (!comparison) return <p data-line-height={paragraphLineHeight} style={style} className={`whitespace-pre-wrap last:mb-0 ${paragraphClassName || ""}`}>{children}</p>;
            const text = getTextContent(children);
            return <p data-line-height={paragraphLineHeight} style={style} className={`whitespace-pre-wrap last:mb-0 ${paragraphClassName || ""}`}><span className={`mr-2 inline-flex rounded px-2 py-0.5 text-xs font-semibold ${comparison.badgeClass}`}>{comparison.label}</span>{text.slice(comparison.prefixLength)}</p>;
          },
          ul: ({ children }) => <ul className="mb-4 mt-2 list-disc space-y-1 pl-5 leading-7">{children}</ul>,
          ol: ({ children }) => <ol className="mb-4 mt-2 list-decimal space-y-1 pl-5 leading-7">{children}</ol>,
          li: ({ children }) => {
            const markedChildren = splitListMarker(children);
            if (!markedChildren) return <li className="pl-1 text-slate-300">{children}</li>;
            const { isSuccess } = markedChildren;
            const Icon = isSuccess ? CheckCircle2 : XCircle;
            return <li className="flex items-start gap-2"><Icon className={`mt-1 h-4 w-4 shrink-0 ${isSuccess ? "text-emerald-400" : "text-red-400"}`} aria-hidden="true" /><span className="min-w-0">{markedChildren.children}</span></li>;
          },
          blockquote: ({ children }) => <blockquote>{children}</blockquote>,
          hr: () => <hr className="my-5 border-border" />,
          table: ({ children }) => dataTables ? (
            <div className="my-4 max-w-full overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-max border-collapse text-left text-xs text-stone-300">{children}</table>
            </div>
          ) : <table>{children}</table>,
          thead: ({ children }) => <thead className={dataTables ? "bg-amber-500/20 text-amber-400" : undefined}>{children}</thead>,
          th: ({ children }) => <th className={dataTables ? "border-b border-border px-3 py-2.5 text-left text-[11px] font-semibold text-amber-400" : undefined}>{children}</th>,
          tbody: ({ children }) => <tbody>{children}</tbody>,
          tr: ({ children }) => <tr className={dataTables ? "odd:bg-[#10151d] even:bg-surface hover:bg-amber-500/20" : undefined}>{children}</tr>,
          td: ({ children }) => <td className={dataTables ? "border-t border-border px-3 py-2.5 align-top leading-relaxed" : undefined}>{children}</td>,
          pre: ({ children }) => renderPlainCode
            ? <p className="mb-4 whitespace-pre-wrap leading-7 last:mb-0">{children}</p>
            : <pre className="mb-4 max-w-full overflow-x-auto rounded-lg border border-white/10 bg-black/30 p-3 text-sm leading-6 text-stone-200">{children}</pre>,
          code: ({ className, children, ...props }) => {
            if (renderPlainCode) return <span {...props}>{children}</span>;
            const isBlock = Boolean(className) || String(children).includes("\n");
            return isBlock ? (
              <code className="block whitespace-pre-wrap break-words font-mono text-sm text-indigo-100" {...props}>{children}</code>
            ) : (
              <code className="break-words rounded bg-black/30 px-1.5 py-0.5 font-mono text-[0.9em] text-amber-400" {...props}>{children}</code>
            );
          },
        }}
      >
        {renderLucideIconTokens(normalizeLegacyAmberMarkup(normalizeMarkdown(markdown)))}
      </ReactMarkdown>
    </div>
  );
}
