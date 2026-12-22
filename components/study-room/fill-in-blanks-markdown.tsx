"use client";

import React, { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeRaw from "rehype-raw";
import remarkGfm from "remark-gfm";
import {
  FILL_IN_BLANKS_PATTERN,
  getFillBlankWidthCh,
  isFillInBlankAnswerCorrect,
  normalizeFillInBlankTokens,
  parseFillInBlanks,
} from "@/lib/fill-in-blanks";

const DEFAULT_ANSWER = "";

type FillInBlanksMarkdownProps = {
  blockId: string;
  text: string;
  acceptableAnswers: string[][];
  wordBank?: string[];
  caseSensitive?: boolean;
  values: Record<string, string>;
  onChange?: (blankIndex: number, value: string) => void;
  readOnly?: boolean;
  showFeedback?: boolean;
  showResults?: boolean;
  isEvaluationView?: boolean;
  className?: string;
};

function FillBlankInput({
  value,
  placeholder,
  widthCh,
  label,
  readOnly,
  acceptableAnswerCount,
  onChange,
  onDrop,
}: {
  value: string;
  placeholder: string;
  widthCh: number;
  label: string;
  readOnly: boolean;
  acceptableAnswerCount: number;
  onChange: (value: string) => void;
  onDrop: (event: React.DragEvent<HTMLTextAreaElement>) => void;
}) {
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;

    const fitHeight = () => {
      input.style.height = "auto";
      const lineHeight = Number.parseFloat(window.getComputedStyle(input).lineHeight) || 24;
      input.style.height = `${Math.max(input.scrollHeight, lineHeight)}px`;
    };

    fitHeight();
    if (typeof ResizeObserver === "undefined" || !input.parentElement) return;
    let previousWidth = input.parentElement.getBoundingClientRect().width;
    const observer = new ResizeObserver((entries) => {
      const nextWidth = entries[0]?.contentRect.width;
      if (nextWidth === undefined || Math.abs(nextWidth - previousWidth) < 1) return;
      previousWidth = nextWidth;
      fitHeight();
    });
    observer.observe(input.parentElement);
    return () => observer.disconnect();
  }, [value, widthCh, placeholder]);

  return (
    <textarea
      ref={inputRef}
      rows={1}
      wrap="soft"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.preventDefault();
      }}
      onDragOver={(event) => {
        if (!readOnly) event.preventDefault();
      }}
      onDrop={onDrop}
      readOnly={readOnly}
      disabled={readOnly}
      placeholder={placeholder}
      aria-label={label}
      data-acceptable-answer-count={acceptableAnswerCount}
      style={{ width: `${widthCh}ch` }}
      className="ml-1 mr-0 inline-block min-w-[7ch] max-w-full resize-none overflow-hidden whitespace-pre-wrap break-words border-b-2 bg-transparent px-2 py-0.5 text-center align-middle text-inherit text-stone-100 outline-none focus:border-amber-500/40 disabled:cursor-default"
    />
  );
}

export function FillInBlanksMarkdown({
  blockId,
  text,
  acceptableAnswers,
  wordBank = [],
  caseSensitive = false,
  values,
  onChange,
  readOnly = false,
  showFeedback = false,
  showResults = false,
  isEvaluationView = false,
  className = "",
}: FillInBlanksMarkdownProps) {
  const fallbackAnswers = acceptableAnswers.map((answers) => answers[0] || "");
  const normalizedText = normalizeFillInBlankTokens(text, fallbackAnswers);
  const blankAnswers = parseFillInBlanks(text, fallbackAnswers).map((blank) => blank.answer);
  const globalBlankIndex = useRef(0);
  const inputState = useRef({
    blankAnswers,
    acceptableAnswers,
    wordBank,
    caseSensitive,
    values,
    onChange,
    readOnly,
    showFeedback,
    showResults,
    isEvaluationView,
  });
  inputState.current = {
    blankAnswers,
    acceptableAnswers,
    wordBank,
    caseSensitive,
    values,
    onChange,
    readOnly,
    showFeedback,
    showResults,
    isEvaluationView,
  };
  let replacementIndex = 0;
  const markdownWithInputs = normalizedText.replace(FILL_IN_BLANKS_PATTERN, () => {
    const index = replacementIndex++;
    return `<input data-fill-blank-index="${index}" />`;
  });

  const renderInput = useCallback((blankIndex: number) => {
    const {
      blankAnswers,
      acceptableAnswers,
      wordBank,
      caseSensitive,
      values,
      onChange,
      readOnly,
      showFeedback,
      showResults,
      isEvaluationView,
    } = inputState.current;
    const answer = blankAnswers[blankIndex] || "";
    const responseKey = `${blockId}-blank-${blankIndex}`;
    const acceptable = acceptableAnswers[blankIndex]?.length ? acceptableAnswers[blankIndex] : [answer || DEFAULT_ANSWER];
    const response = values[responseKey] || "";
    const placeholder = readOnly ? answer || "answer" : "Answer";
    const widthCh = getFillBlankWidthCh({
      currentValue: response,
      expectedAnswers: [answer, ...acceptable],
      placeholder,
      wordBank,
      blankCount: blankAnswers.length,
    });
    const shouldShowFeedback = isEvaluationView && showResults && showFeedback;
    const isCorrect = shouldShowFeedback && response.trim().length > 0 && isFillInBlankAnswerCorrect(response, acceptable, caseSensitive);
    return <React.Fragment key={responseKey}><FillBlankInput value={response} placeholder={placeholder} widthCh={widthCh} label={`Blank ${blankIndex + 1}`} readOnly={readOnly} acceptableAnswerCount={acceptable.length} onChange={(value) => onChange?.(blankIndex, value)} onDrop={(event) => { if (readOnly) return; event.preventDefault(); const droppedWord = event.dataTransfer.getData("text/plain").trim(); if (droppedWord) onChange?.(blankIndex, droppedWord); }} />{shouldShowFeedback && <span className={`text-xs ${isCorrect ? "text-emerald-300" : "text-red-300"}`}>{isCorrect ? "Correct" : "Incorrect"}</span>}</React.Fragment>;
  }, [blockId]);

  const components = useMemo<Components>(() => ({
    h1: ({ children }) => <h1 className="mb-4 mt-6 text-2xl font-semibold leading-tight text-stone-100">{children}</h1>,
    h2: ({ children }) => <h2 className="mb-3 mt-5 text-xl font-semibold leading-tight text-stone-100">{children}</h2>,
    h3: ({ children }) => <h3 className="mb-3 mt-4 text-lg font-semibold leading-tight text-stone-100">{children}</h3>,
    h4: ({ children }) => <h4 className="mb-2 mt-3 text-[1.0625rem] font-semibold leading-tight text-stone-100">{children}</h4>,
    p: ({ children }) => <p className="mb-4 whitespace-pre-wrap leading-7 last:mb-0">{children}</p>,
    ul: ({ children }) => <ul className="mb-4 mt-2 list-disc space-y-1 pl-5 leading-7">{children}</ul>,
    ol: ({ children }) => <ol className="mb-4 mt-2 list-decimal space-y-1 pl-5 leading-7">{children}</ol>,
    li: ({ children }) => <li className="pl-1 text-slate-300">{children}</li>,
    strong: ({ children }) => <strong>{children}</strong>,
    em: ({ children }) => <em className="italic text-stone-200">{children}</em>,
    code: ({ children }) => <code className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-xs text-amber-400">{children}</code>,
    a: ({ children, href }) => <a href={href} target="_blank" rel="noreferrer" className="text-amber-400 underline decoration-amber-400 underline-offset-2 hover:text-amber-400">{children}</a>,
    input: ({ node }) => {
      const properties = (node as unknown as { properties?: { dataFillBlankIndex?: number | string } }).properties;
      const blankIndex = Number(properties?.dataFillBlankIndex ?? globalBlankIndex.current++);
      return renderInput(blankIndex);
    },
  }), [renderInput]);
  globalBlankIndex.current = 0;

  return (
    <div className={`flex h-auto min-h-0 flex-col ${className}`}>
      {text
        ? <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw]} components={components}>{markdownWithInputs}</ReactMarkdown>
        : null}
      {wordBank.length > 0 && (
        <div className="mt-6 h-auto min-h-0 border-t border-border pb-2 pt-6">
          <div className="flex flex-col gap-3">
            <p className="m-0 text-xs font-semibold uppercase tracking-[0.12em] text-amber-400">Word Bank</p>
            <div className="flex flex-wrap gap-2" aria-label="Fill in the blanks word bank">
              {wordBank.map((word, wordIndex) => (
                <button
                  key={`${word}-${wordIndex}`}
                  type="button"
                  draggable={!readOnly}
                  onDragStart={(event) => {
                    if (!readOnly) event.dataTransfer.setData("text/plain", word);
                  }}
                  disabled={readOnly}
                  className="rounded-md border border-amber-500/40 bg-amber-500/20 px-3 py-1.5 text-xs text-amber-400 transition hover:border-amber-500/40 hover:bg-amber-500/20 disabled:cursor-default disabled:opacity-70"
                >
                  {word}
                </button>
              ))}
            </div>
            <p className="m-0 text-[11px] text-stone-500">Drag a word onto a blank, or type your answer.</p>
          </div>
        </div>
      )}
    </div>
  );
}
