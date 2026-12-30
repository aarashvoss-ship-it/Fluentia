"use client";

import { useLayoutEffect, useRef } from "react";
import type { TaskRubricFeedback } from "@/types/lesson";
import {
  calculateRubricFeedbackSummary,
  formatRubricScore,
  normalizeRubricDiagnosticNote,
  type RubricTier,
} from "@/lib/rubric-scoring";

export const TASK_RUBRIC_CRITERIA = [
  { id: "task", label: "Task Achievement & Depth", max: 5 },
  { id: "coherence", label: "Coherence & Flow", max: 5 },
  { id: "lexical", label: "Lexical Precision & Range", max: 5 },
  { id: "grammar", label: "Grammatical Accuracy", max: 5 },
] as const;

interface RubricFeedbackCardBaseProps {
  taskLabel?: string;
  className?: string;
  scores?: Record<string, number>;
  scaleId?: string;
  feedback?: TaskRubricFeedback;
}

interface RubricFeedbackCardInstructorProps extends RubricFeedbackCardBaseProps {
  mode: "instructor";
  disabled?: boolean;
  instructorOverride?: boolean;
  onScoreChange: (criterionId: string, score: number) => void;
  onCriterionNoteChange: (criterionId: string, field: "strength" | "gapFix", value: string) => void;
  onExtraNoteChange: (value: string) => void;
}

interface RubricFeedbackCardStudentProps extends RubricFeedbackCardBaseProps {
  mode: "student";
}

type RubricFeedbackCardProps = RubricFeedbackCardInstructorProps | RubricFeedbackCardStudentProps;

function AutoResizeTextarea({
  value,
  disabled,
  label,
  placeholder,
  tone,
  className = "",
  normalizeIndicators = false,
  onChange,
}: {
  value: string;
  disabled: boolean;
  label: string;
  placeholder: string;
  tone: "strength" | "gap" | "note";
  className?: string;
  normalizeIndicators?: boolean;
  onChange: (value: string) => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const displayValue = normalizeIndicators ? normalizeRubricDiagnosticNote(value) : value;

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const resize = () => {
      textarea.style.height = "auto";
      textarea.style.height = `${textarea.scrollHeight}px`;
    };
    resize();
    const observer = new ResizeObserver(resize);
    if (textarea.parentElement) observer.observe(textarea.parentElement);
    return () => observer.disconnect();
  }, [displayValue]);

  const toneClass = tone === "strength"
    ? "text-emerald-200"
    : tone === "gap"
      ? "text-amber-200"
      : "text-stone-200";

  return <textarea
    ref={textareaRef}
    value={displayValue}
    disabled={disabled}
    onChange={(event) => onChange(normalizeIndicators
      ? normalizeRubricDiagnosticNote(event.target.value)
      : event.target.value)}
    rows={2}
    aria-label={label}
    placeholder={placeholder}
    className={`block w-full resize-none overflow-hidden text-[11px] leading-relaxed outline-none placeholder:text-stone-500 disabled:opacity-60 ${toneClass} ${className}`}
  />;
}

function getTierBadgeClass(tier: RubricTier) {
  switch (tier) {
    case "Weak":
      return "border-rose-400/30 bg-rose-500/10 text-rose-200";
    case "Developing":
      return "border-sky-400/30 bg-sky-500/10 text-sky-200";
    case "Satisfactory":
      return "border-amber-400/35 bg-amber-500/10 text-amber-200";
    case "Strong":
      return "border-emerald-400/35 bg-emerald-500/10 text-emerald-200";
    case "Band-Ready":
      return "border-green-400/40 bg-green-500/15 text-green-200";
  }
}

export function RubricFeedbackCard(props: RubricFeedbackCardProps) {
  const { taskLabel = "Task", className = "", scores, scaleId, feedback } = props;
  const summary = calculateRubricFeedbackSummary(
    scores,
    TASK_RUBRIC_CRITERIA.map(({ id }) => id),
    scaleId,
  );
  const extraNote = feedback?.extraNote?.trim();
  const hasStudentFeedback = TASK_RUBRIC_CRITERIA.some(({ id }) =>
    feedback?.criteria?.[id]?.strength?.trim() || feedback?.criteria?.[id]?.gapFix?.trim(),
  );
  if (props.mode === "student"
    && Object.keys(summary.criterionScores).length === 0
    && !hasStudentFeedback
    && !extraNote) return null;

  return <section
    aria-label={`${taskLabel} rubric feedback`}
    className={`${className} rounded-md border border-amber-500/20 bg-amber-500/5 p-3`}
  >
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h4 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-200">Task rubric &amp; feedback</h4>
      {props.mode === "instructor" && props.instructorOverride && <span className="rounded-full border border-amber-500/30 px-2 py-0.5 text-[9px] font-semibold text-amber-300">Instructor Override</span>}
    </div>
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] table-fixed border-collapse text-left">
        <colgroup><col className="w-[23%]" /><col className="w-[50%]" /><col className="w-[13%]" /><col className="w-[14%]" /></colgroup>
        <thead>
          <tr className="border-b border-border text-[9px] font-semibold uppercase tracking-[0.1em] text-stone-500">
            <th scope="col" className="px-2 py-1.5">CRITERION</th>
            <th scope="col" className="px-2 py-1.5 pr-4">
              <span className="mb-1 block">DIAGNOSTIC NOTES</span>
              <span className="grid grid-cols-2 gap-4 pr-2 normal-case tracking-normal">
                <span className="text-emerald-300/80">+ Strength</span>
                <span className="text-amber-300/80">- Gap / fix</span>
              </span>
            </th>
            <th scope="col" className="px-2 py-1.5 pl-4">Tier</th>
            <th scope="col" className="px-2 py-1.5">Score</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {TASK_RUBRIC_CRITERIA.map((criterion) => {
            const criterionNote = feedback?.criteria?.[criterion.id];
            const score = summary.criterionScores[criterion.id];
            const tier = summary.criterionTiers[criterion.id];

            return <tr key={criterion.id}>
              <th scope="row" className="px-2 py-2 text-[10px] font-medium leading-relaxed text-stone-300">{criterion.label}</th>
              <td className="px-2 py-2 pr-4">
                <div className="grid grid-cols-2 items-stretch gap-4 pr-2">
                  {props.mode === "instructor" ? <>
                    <div className="flex h-full min-h-12 items-stretch rounded-md border border-border/70 border-l-2 border-l-emerald-500/40 bg-background/60 pr-2 focus-within:border-emerald-500/40">
                      <span className="shrink-0 px-2 pt-2 text-[11px] font-semibold text-emerald-300/80">+</span>
                      <AutoResizeTextarea
                        value={criterionNote?.strength || ""}
                        disabled={props.disabled || false}
                        label={`${taskLabel} ${criterion.label} strength`}
                        placeholder="Strength..."
                        tone="strength"
                        normalizeIndicators
                        className="h-full min-h-12 flex-1 py-2"
                        onChange={(value) => props.onCriterionNoteChange(criterion.id, "strength", value)}
                      />
                    </div>
                    <div className="flex h-full min-h-12 items-stretch rounded-md border border-border/70 border-l-2 border-l-amber-500/40 bg-background/60 pr-2 focus-within:border-amber-500/40">
                      <span className="shrink-0 px-2 pt-2 text-[11px] font-semibold text-amber-300/80">-</span>
                      <AutoResizeTextarea
                        value={criterionNote?.gapFix || ""}
                        disabled={props.disabled || false}
                        label={`${taskLabel} ${criterion.label} gap or fix`}
                        placeholder="Gap / fix..."
                        tone="gap"
                        normalizeIndicators
                        className="h-full min-h-12 flex-1 py-2"
                        onChange={(value) => props.onCriterionNoteChange(criterion.id, "gapFix", value)}
                      />
                    </div>
                  </> : <>
                    <div className="flex h-full min-h-12 items-stretch rounded-md border border-border/70 border-l-2 border-l-emerald-500/40 bg-background/60 pr-2">
                      <span className="shrink-0 px-2 pt-2 text-[11px] font-semibold text-emerald-300/80">+</span>
                      <p className="h-full min-h-12 flex-1 whitespace-pre-wrap break-words py-2 pr-1 text-[11px] leading-relaxed text-emerald-200/90">
                        {normalizeRubricDiagnosticNote(criterionNote?.strength || "") || "—"}
                      </p>
                    </div>
                    <div className="flex h-full min-h-12 items-stretch rounded-md border border-border/70 border-l-2 border-l-amber-500/40 bg-background/60 pr-2">
                      <span className="shrink-0 px-2 pt-2 text-[11px] font-semibold text-amber-300/80">-</span>
                      <p className="h-full min-h-12 flex-1 whitespace-pre-wrap break-words py-2 pr-1 text-[11px] leading-relaxed text-amber-200/90">
                        {normalizeRubricDiagnosticNote(criterionNote?.gapFix || "") || "—"}
                      </p>
                    </div>
                  </>}
                </div>
              </td>
              <td className="px-2 py-2 pl-4">
                {tier ? <span className={`inline-flex rounded-full border px-2 py-1 text-[10px] font-medium ${getTierBadgeClass(tier)}`}>{tier}</span> : <span className="text-[10px] text-stone-500">—</span>}
              </td>
              <td className="px-2 py-2">
                {props.mode === "instructor" ? <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={score ?? ""}
                    disabled={props.disabled}
                    onChange={(event) => {
                      if (event.target.value === "") return;
                      const value = Number(event.target.value);
                      if (Number.isFinite(value) && value >= 0 && value <= 100) {
                        props.onScoreChange(criterion.id, value);
                      }
                    }}
                    aria-label={`${taskLabel} ${criterion.label} score`}
                    className="w-full min-w-0 rounded-md border border-border bg-background px-2 py-1.5 text-center text-xs text-amber-300 outline-none focus:border-amber-500/40"
                  />
                  <span className="shrink-0 text-[10px] text-stone-500">/100</span>
                </div> : <span className="text-xs text-amber-200">{score === undefined ? "—" : `${formatRubricScore(score)} / 100`}</span>}
              </td>
            </tr>;
          })}
        </tbody>
        <tfoot>
          <tr className="border-t border-amber-500/20 bg-amber-500/5">
            <th colSpan={2} className="px-2 py-2 text-left text-[10px] font-semibold text-stone-300">Average Score</th>
            <td className="px-2 py-2">
              {summary.overallTier ? <span className={`inline-flex rounded-full border px-2 py-1 text-[10px] font-medium ${getTierBadgeClass(summary.overallTier)}`}>{summary.overallTier}</span> : <span className="text-[10px] text-stone-500">—</span>}
            </td>
            <td className="px-2 py-2 text-xs font-semibold text-amber-200">{summary.averageScore === undefined ? "—" : `${summary.averageScore.toFixed(1)} / 100`}</td>
          </tr>
        </tfoot>
      </table>
    </div>
    {props.mode === "instructor" ? <label className="mt-2 block">
      <span className="text-[10px] text-stone-500">Optional instructor note</span>
      <div className="mt-1 rounded-md border border-border bg-background px-2.5 py-2 focus-within:border-amber-500/40">
        <AutoResizeTextarea
          value={feedback?.extraNote || ""}
          disabled={props.disabled || false}
          label={`${taskLabel} optional instructor note`}
          placeholder="Optional note for the student..."
          tone="note"
          className="min-h-10"
          onChange={props.onExtraNoteChange}
        />
      </div>
    </label> : extraNote && <p className="mt-2 whitespace-pre-wrap break-words border-t border-border pt-2 text-xs leading-relaxed text-stone-300">
      <span className="font-medium text-stone-400">Instructor note: </span>{extraNote}
    </p>}
  </section>;
}
