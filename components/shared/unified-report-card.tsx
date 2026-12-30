"use client";

import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CustomAudioPlayer } from "@/components/study-room/custom-audio-player";
import { TiptapEditor } from "@/components/shared/tiptap-editor";
import { combineTaskFeedback } from "@/lib/evaluation-feedback";
import {
  applyTaskEvaluationOverrides,
  getEvaluationTaskKey,
  getStageTaskValue,
  getStageTaskValues,
} from "@/lib/evaluation-overrides";
import type { UnifiedReportStage, UnifiedReportTask } from "@/types/lesson";
import { parseMarkdownReportTable, replaceAcademisBreakTags } from "@/lib/academis-report";
import {
  DEFAULT_RUBRIC_SCALE,
  aggregateTaskRubricScoresForStage,
  aggregateOverallRubric,
  calculateStageOverallScore,
  aggregateReportCardTestPercentage,
  normalizeReportCardTestSummaries,
  type ReportCardTestSummary,
  formatOverallRubricTotal,
  formatRubricScore,
  getRubricTier,
  getRubricScale,
  convertRubricScore,
  normalizeRubricScore,
  roundRubricScoreForScale,
} from "@/lib/rubric-scoring";

export type { UnifiedReportStage, UnifiedReportTask } from "@/types/lesson";

export interface UnifiedReportCardProps {
  stages: UnifiedReportStage[];
  moduleId?: string;
  isInstructorView: boolean;
  isEvaluationView?: boolean;
  isEvaluated: boolean;
  scores: Record<string, number>;
  criterionFeedback: Record<string, string>;
  stageFeedback: Record<string, string>;
  stageScores?: Record<string, Record<string, number>>;
  stageRubricScales?: Record<string, string>;
  taskScores?: Record<string, Record<string, number>>;
  taskRubricScales?: Record<string, string>;
  taskAnswerOverrides?: Record<string, string>;
  taskModelAnswerOverrides?: Record<string, string>;
  taskOverrideAudit?: Record<string, { fields: string[]; editedAt: string; instructorId?: string }>;
  globalRubricScale?: string;
  reportCardScoreOverrides?: Record<string, number>;
  taskRubricFeedback?: Record<string, import("@/types/lesson").TaskRubricFeedback>;
  taskFeedback?: Record<string, string>;
  inlineCorrections?: Record<string, string>;
  stageVoiceFeedback?: Record<string, string>;
  comments: string;
  strengths?: string;
  areasToImprove?: string;
  studyHubPrescription?: string;
  onScoreChange?: (criterion: string, score: number) => void;
  onCriterionFeedbackChange?: (criterion: string, value: string) => void;
  onStageFeedbackChange?: (stageId: string, value: string) => void;
  onGeneralFeedbackChange?: (field: "comments" | "strengths" | "areasToImprove" | "studyHubPrescription", value: string) => void;
  onPublish?: () => void;
  isSubmitting?: boolean;
  isSubmitted?: boolean;
  submitError?: string | null;
  testSummary?: ReportCardTestSummary | ReportCardTestSummary[];
}

const RUBRIC_CRITERIA = [
  { id: "task", label: "Task Achievement & Depth" },
  { id: "coherence", label: "Coherence & Flow" },
  { id: "lexical", label: "Lexical Precision & Range" },
  { id: "grammar", label: "Grammatical Accuracy" },
];

const STUDENT_REPORT_TABS = [
  { id: "warm-up", title: "Warm-up", aliases: ["warm-up", "warm_up", "warmup"] },
  { id: "lesson", title: "Lesson", aliases: ["lesson"] },
  { id: "listening", title: "Listening", aliases: ["listening"] },
  { id: "reading", title: "Reading", aliases: ["reading"] },
  { id: "writing", title: "Writing", aliases: ["writing"] },
  { id: "speaking", title: "Speaking", aliases: ["speaking"] },
] as const;

function getAcademisReportKey(stageId: string, taskId: string) {
  const normalizedStageId = stageId.trim().toLocaleLowerCase().replace(/[_\s]+/g, "-");
  return JSON.stringify([normalizedStageId, taskId]);
}

function stripMarkdown(value: string) {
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

function normalizeAnswer(value: string) {
  return value.trim().toLowerCase().replace(/^[a-z]\s*[).]\s*/, "").trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function StudentPublishedContent({ value }: { value: unknown }) {
  const markdown = typeof value === "string"
    ? value
    : isRecord(value) && typeof value.content === "string" ? value.content : null;
  const explicitTable = isRecord(value) && value.format === "markdown_table"
    && Array.isArray(value.headers) && Array.isArray(value.rows)
    ? {
      headers: value.headers.filter((header): header is string => typeof header === "string"),
      rows: value.rows.filter((row): row is string[] => Array.isArray(row)
        && row.every((cell) => typeof cell === "string")),
    }
    : null;
  const parsedTable = markdown && !explicitTable ? parseMarkdownReportTable(markdown) : null;
  const tableHeaders = (explicitTable?.headers || parsedTable?.headers)?.slice(0, 3) || null;
  const tableRows = (explicitTable?.rows || parsedTable?.rows)
    ?.map((row) => row.slice(0, 3)) || null;
  const headers = tableHeaders;
  const rows = tableRows;
  if (headers && rows) {
    return <div className="max-w-full overflow-x-auto">
      <table className="w-full min-w-max border-collapse text-left text-sm text-stone-200">
        <thead><tr>{headers.map((header, index) => <th key={`${header}-${index}`} className="whitespace-pre-wrap border-b border-border px-3 py-2 font-semibold text-amber-200">{replaceAcademisBreakTags(header)}</th>)}</tr></thead>
        <tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>
          {headers.map((_, columnIndex) => <td key={columnIndex} className="whitespace-pre-wrap border-b border-border/60 px-3 py-2 align-top">{replaceAcademisBreakTags(row[columnIndex] || "")}</td>)}
        </tr>)}</tbody>
      </table>
    </div>;
  }
  if (markdown !== null) {
    return <div className="prose prose-invert max-w-none break-words text-sm leading-relaxed text-stone-200">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          table: ({ children }) => <div className="max-w-full overflow-x-auto"><table className="w-full min-w-max border-collapse text-left text-sm text-stone-200">{children}</table></div>,
          th: ({ children }) => <th className="border-b border-border px-3 py-2 text-left font-semibold text-amber-200">{children}</th>,
          td: ({ children }) => <td className="border-b border-border/60 px-3 py-2 align-top">{children}</td>,
        }}
      >
        {typeof markdown === "string" ? replaceAcademisBreakTags(markdown) : ""}
      </ReactMarkdown>
    </div>;
  }
  const content = isRecord(value) && "content" in value ? value.content : value;
  return <pre className="whitespace-pre-wrap break-words text-sm leading-relaxed text-stone-200">{JSON.stringify(content, null, 2) || ""}</pre>;
}

function FeedbackValue({ value, isEvaluated }: { value?: string; isEvaluated: boolean }) {
  return <p className="mt-1 whitespace-pre-wrap text-base leading-relaxed text-white">{value?.trim() || <span className="italic text-white/70">{isEvaluated ? "No comment provided." : "Pending Review"}</span>}</p>;
}

export function UnifiedReportCard({
  stages,
  moduleId,
  isInstructorView,
  isEvaluationView = false,
  isEvaluated,
  scores,
  criterionFeedback,
  stageFeedback,
  stageScores = {},
  stageRubricScales = {},
  taskScores = {},
  taskRubricScales = {},
  taskAnswerOverrides = {},
  taskModelAnswerOverrides = {},
  taskOverrideAudit = {},
  globalRubricScale = DEFAULT_RUBRIC_SCALE,
  reportCardScoreOverrides = {},
  taskRubricFeedback = {},
  taskFeedback = {},
  inlineCorrections = {},
  stageVoiceFeedback = {},
  comments,
  strengths,
  areasToImprove,
  studyHubPrescription,
  onScoreChange,
  onCriterionFeedbackChange,
  onStageFeedbackChange,
  onGeneralFeedbackChange,
  onPublish,
  isSubmitting = false,
  isSubmitted = false,
  submitError,
  testSummary,
}: UnifiedReportCardProps) {
  const [activeStudentTab, setActiveStudentTab] = useState<string>("warm-up");
  const [publishedAcademisReports, setPublishedAcademisReports] = useState<Record<string, { publishedContent: unknown; reportData?: Record<string, unknown> }>>({});
  const [isLoadingAcademisReports, setIsLoadingAcademisReports] = useState(false);
  const [academisReportsError, setAcademisReportsError] = useState<string | null>(null);

  const displayStages = applyTaskEvaluationOverrides(stages, taskAnswerOverrides, taskModelAnswerOverrides);
  useEffect(() => {
    if (isInstructorView || !moduleId) {
      setPublishedAcademisReports({});
      setAcademisReportsError(null);
      setIsLoadingAcademisReports(false);
      return;
    }

    const controller = new AbortController();
    const loadPublishedReports = async () => {
      setPublishedAcademisReports({});
      setIsLoadingAcademisReports(true);
      setAcademisReportsError(null);
      try {
        const params = new URLSearchParams({ moduleId });
        const response = await fetch(`/api/student/academis-reports?${params}`, {
          credentials: "same-origin",
          signal: controller.signal,
        });
        let payload: { reports?: unknown; error?: string };
        try {
          payload = await response.json() as { reports?: unknown; error?: string };
        } catch {
          throw new Error("The published feedback response was invalid.");
        }
        if (!response.ok) throw new Error(payload.error || "Unable to load published Academis feedback.");
        if (!Array.isArray(payload.reports)) throw new Error("The published feedback response was invalid.");
        const reports: Record<string, { publishedContent: unknown; reportData?: Record<string, unknown> }> = {};
        for (const report of payload.reports) {
          if (!isRecord(report) || typeof report.stageId !== "string"
            || typeof report.taskId !== "string" || !("publishedContent" in report)) continue;
          reports[getAcademisReportKey(report.stageId, report.taskId)] = {
            publishedContent: report.publishedContent,
            reportData: isRecord(report.reportData) ? report.reportData : undefined,
          };
        }
        setPublishedAcademisReports(reports);
      } catch (error) {
        if (controller.signal.aborted) return;
        setAcademisReportsError(error instanceof Error ? error.message : "Unable to load published Academis feedback.");
      } finally {
        if (!controller.signal.aborted) setIsLoadingAcademisReports(false);
      }
    };

    void loadPublishedReports();
    return () => controller.abort();
  }, [isInstructorView, moduleId]);

  const effectiveStageRubricScales = Object.fromEntries(displayStages.map((stage) => [
    stage.id,
    stageRubricScales[stage.id] || globalRubricScale,
  ]));
  const effectiveStageScores = Object.fromEntries(displayStages.map((stage) => [
    stage.id,
    {
      ...aggregateTaskRubricScoresForStage(
        stage.tasks.map((task) => getEvaluationTaskKey(stage.id, task.id)),
        getStageTaskValues(displayStages, taskScores, stage.id),
        getStageTaskValues(displayStages, taskRubricScales, stage.id),
        effectiveStageRubricScales[stage.id],
      ),
      ...(stageScores[stage.id] || {}),
    },
  ]));
  const overallAggregation = aggregateOverallRubric({
    criterionIds: RUBRIC_CRITERIA.map(({ id }) => id),
    stageScores: effectiveStageScores,
    stageRubricScales: effectiveStageRubricScales,
    reportCardScoreOverrides,
    fallbackScores: scores,
  });
  const overallScaleId = overallAggregation.scaleId;
  const overallScale = getRubricScale(overallScaleId);
  const displayScores = overallAggregation.displayCriterionScores;
  const totalScore = overallAggregation.totalScore;
  const normalizedTestSummaries = normalizeReportCardTestSummaries(testSummary);
  const testSummaryAggregate = aggregateReportCardTestPercentage(testSummary);
  const studentTabs = [
    ...STUDENT_REPORT_TABS.map((tab) => ({
      id: tab.id,
      title: tab.title,
      stage: displayStages.find((stage) => tab.aliases.some((alias: string) => alias === stage.id)),
    })),
    { id: "report-card", title: "Report Card", stage: undefined },
  ];
  const activeStudentTabIndex = studentTabs.findIndex((tab) => tab.id === activeStudentTab);
  const activeStudentStage = studentTabs[activeStudentTabIndex]?.stage;
  const changeStudentTab = (nextIndex: number) => {
    const nextTab = studentTabs[nextIndex];
    if (nextTab) setActiveStudentTab(nextTab.id);
  };

  const renderGeneralField = (
    field: "comments" | "strengths" | "areasToImprove" | "studyHubPrescription",
    label: string,
    value?: string,
    placeholder = "",
  ) => <div key={field} className="rounded-lg border border-blue-500/20 bg-blue-950/30 p-4">
    <p className="text-base font-semibold text-white">{label}</p>
    {isInstructorView ? <textarea
      value={value || ""}
      onChange={(event) => onGeneralFeedbackChange?.(field, event.target.value)}
      placeholder={placeholder}
      rows={4}
      className="mt-2 w-full resize-y rounded-md border border-border bg-surface p-3 text-base leading-relaxed text-white outline-none placeholder:text-white/60 focus:border-amber-500/40"
    /> : <FeedbackValue value={value} isEvaluated={isEvaluated} />}
  </div>;

  return <div className="w-full space-y-5 text-left">
    {!isInstructorView && <nav className="w-full min-w-0 overflow-x-auto border-b border-border" role="tablist" aria-label="Results and review stages">
      <div className="flex w-full min-w-max items-center justify-between gap-5 sm:gap-7">
        {studentTabs.map((tab, index) => <button
          key={tab.id}
          id={`student-report-tab-${tab.id}`}
          type="button"
          role="tab"
          aria-selected={activeStudentTab === tab.id}
          aria-controls={`student-report-panel-${tab.id}`}
          onClick={() => setActiveStudentTab(tab.id)}
          className={`shrink-0 whitespace-nowrap border-b-2 px-1 py-3 text-left text-xs transition ${
            activeStudentTab === tab.id
              ? "border-amber-400 text-amber-300"
              : "border-transparent text-stone-500 hover:text-stone-200"
          }`}
        >
          <span className="mr-1.5 font-mono text-[10px] text-stone-600">{String(index + 1).padStart(2, "0")}</span>{tab.title}
        </button>)}
      </div>
    </nav>}

    {(!isInstructorView || activeStudentTab !== "report-card") && <section
      aria-label="Report card tasks"
      role={!isInstructorView ? "tabpanel" : undefined}
      id={!isInstructorView ? `student-report-panel-${activeStudentTab}` : undefined}
      aria-labelledby={!isInstructorView ? `student-report-tab-${activeStudentTab}` : undefined}
      className="space-y-4"
    >
      <div className="flex items-end justify-between gap-4 border-b border-border pb-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-400">{isInstructorView ? "Submission Report Card" : "Results & Review"}</p>
          <h2 className="mt-1 text-xl font-semibold text-stone-100">{isInstructorView ? "Lesson Tasks" : activeStudentStage?.title || "Lesson Tasks"}</h2>
        </div>
      </div>
      <div className="flex w-full min-w-0 flex-col gap-4">
        {displayStages.filter((stage) => isInstructorView || stage.id === activeStudentStage?.id).map((stage) => {
          const stageHasTaskReview = stage.tasks.some((task) => {
            const taskScoresForStage = getStageTaskValue(displayStages, taskScores, stage.id, task.id);
            const taskNotes = getStageTaskValue(displayStages, taskRubricFeedback, stage.id, task.id);
            return Boolean((taskScoresForStage && Object.keys(taskScoresForStage).length > 0)
              || getStageTaskValue(displayStages, taskFeedback, stage.id, task.id)?.trim()
              || getStageTaskValue(displayStages, inlineCorrections, stage.id, task.id)?.trim()
              || taskNotes?.extraNote?.trim()
              || Object.values(taskNotes?.criteria || {}).some((note) => note.strength?.trim() || note.gapFix?.trim()));
          });
          return <section key={stage.id} className="w-full min-w-0 space-y-3 rounded-xl border border-border bg-surface/60 p-5">
          <div className="border-b border-border pb-3">
            <h3 className="text-sm font-semibold uppercase tracking-[0.12em] text-amber-400">{stage.title}</h3>
            {stage.prompt && <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-stone-400">{stripMarkdown(stage.prompt)}</p>}
          </div>
          {isInstructorView && (stage.id === "reading" || stage.id === "listening") && <details className="mb-4 rounded-lg border border-slate-800 bg-slate-900/50 p-4">
            <summary className="cursor-pointer text-sm font-medium text-stone-200">Show Lesson Reference / Passage</summary>
            {stage.referenceText && <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-stone-300">{stripMarkdown(stage.referenceText)}</p>}
            {stage.referenceAudioUrl && <div className="mt-3"><CustomAudioPlayer src={stage.referenceAudioUrl} label={`${stage.title} lesson reference audio`} /></div>}
            {!stage.referenceText && !stage.referenceAudioUrl && <p className="mt-3 text-sm text-stone-400">No lesson reference is available.</p>}
          </details>}
          {stage.tasks.length > 0 ? <div className="space-y-3">
            {stage.tasks.map((task, index) => {
              const taskPrompt = task.prompt?.trim() || task.title?.trim() || "Task prompt not available.";
              const normalizedStudentAnswer = normalizeAnswer(task.studentAnswer);
              const matchesModelAnswer = task.modelAnswer?.split(/[\/|]/).some(
                (candidate) => normalizeAnswer(candidate) === normalizedStudentAnswer,
              ) ?? false;
              const hasObjectiveAnswer = task.isCorrect !== undefined || task.autoCheck === true;
              const isCorrect = task.isCorrect !== undefined
                ? task.isCorrect
                : task.autoCheck === true && matchesModelAnswer;
              const isIncorrect = hasObjectiveAnswer && !isCorrect;
              const responseCardClass = isEvaluationView && isCorrect
                ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-100"
                : isEvaluationView && isIncorrect
                  ? "border-rose-500/30 bg-rose-500/5 text-rose-100"
                  : "border-border bg-surface text-stone-200";
              const responseLabelClass = isEvaluationView && isCorrect
                ? "text-emerald-300"
                : isEvaluationView && isIncorrect
                  ? "text-rose-300"
                  : "text-stone-400";
              const responseTextClass = isEvaluationView && isCorrect
                ? "text-emerald-100"
                : isEvaluationView && isIncorrect
                  ? "text-rose-100"
                  : "text-stone-200";
              const modelCardClass = "border-emerald-500/30 bg-emerald-500/5 text-emerald-100";
              const modelLabelClass = "text-emerald-300";
              const modelTextClass = "text-emerald-100";
              const taskAudit = getStageTaskValue(displayStages, taskOverrideAudit, stage.id, task.id);
              const taskFeedbackText = getStageTaskValue(displayStages, taskFeedback, stage.id, task.id);
              const taskInlineCorrection = getStageTaskValue(displayStages, inlineCorrections, stage.id, task.id);
              const taskRubricFeedbackForStage = getStageTaskValue(displayStages, taskRubricFeedback, stage.id, task.id);
              const taskScoresForStage = getStageTaskValue(displayStages, taskScores, stage.id, task.id);
              const taskScaleForStage = getStageTaskValue(displayStages, taskRubricScales, stage.id, task.id);
              const hasTaskFeedback = Boolean(combineTaskFeedback(taskFeedbackText, taskInlineCorrection, 3)
                || taskRubricFeedbackForStage?.extraNote?.trim()
                || Object.values(taskRubricFeedbackForStage?.criteria || {}).some((note) => note.strength?.trim() || note.gapFix?.trim()));
              return <article key={getEvaluationTaskKey(stage.id, task.id)} className="w-full min-w-0 rounded-lg border border-border bg-background p-4">
              <div className="rounded-md border border-zinc-800 bg-zinc-900/90 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-500">Task Prompt</p>
                <h4 className="mt-1 whitespace-pre-wrap break-words text-sm font-medium leading-relaxed text-stone-100">{index + 1}. {stripMarkdown(taskPrompt)}</h4>
              </div>
              <div className={`mt-3 rounded-md border p-4 ${responseCardClass}`}>
                <p className={`text-[10px] font-semibold uppercase tracking-[0.12em] ${responseLabelClass}`}>Your Response</p>
                {isInstructorView && taskAudit?.fields.includes("studentAnswer") && <span className="mt-1 inline-block rounded-full border border-amber-500/30 px-2 py-0.5 text-[9px] font-semibold text-amber-300">Instructor Override</span>}
                <p className={`mt-2 whitespace-pre-wrap break-words rounded-sm px-2 py-3 text-sm leading-relaxed ${isEvaluationView && isCorrect ? "bg-emerald-300/10" : isEvaluationView && isIncorrect ? "bg-rose-300/10" : "bg-surface"} ${responseTextClass}`}>{stripMarkdown(task.studentAnswer) || (task.audioUrls?.length || task.fileUrls?.length ? "Response submitted" : <span className={`italic ${responseLabelClass}`}>No response submitted.</span>)}</p>
                {task.audioUrls?.map((url, mediaIndex) => <div key={`${url}-${mediaIndex}`} className="mt-2 min-w-0 max-w-full overflow-hidden"><CustomAudioPlayer src={url} label={`${stripMarkdown(taskPrompt)} recording`} /></div>)}
                {task.fileUrls?.map((url, mediaIndex) => <a key={`${url}-${mediaIndex}`} href={url} target="_blank" rel="noreferrer" className="mt-2 inline-flex max-w-full break-all text-sm text-amber-300 underline underline-offset-2 hover:text-amber-200">Open uploaded file</a>)}
              </div>
              {task.modelAnswer && <div className={`mt-3 rounded-md border p-4 ${modelCardClass}`}>
                <p className={`text-[10px] font-semibold uppercase tracking-wider ${modelLabelClass}`}>Correct / Model Answer</p>
                {isInstructorView && taskAudit?.fields.includes("modelAnswer") && <span className="mt-1 inline-block rounded-full border border-amber-500/30 px-2 py-0.5 text-[9px] font-semibold text-amber-300">Instructor Override</span>}
                <p className={`mt-2 whitespace-pre-wrap break-words py-2 text-sm leading-relaxed ${modelTextClass}`}>{stripMarkdown(task.modelAnswer)}</p>
              </div>}
              {!isInstructorView && (taskScoresForStage || hasTaskFeedback) && <div className="mt-3 rounded-md border border-amber-500/20 bg-amber-500/5 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-200">Task rubric &amp; feedback</p>
                {(taskScoresForStage || taskRubricFeedbackForStage?.criteria) && <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[620px] table-fixed border-collapse text-left">
                    <colgroup><col className="w-[34%]" /><col className="w-[15%]" /><col className="w-[15%]" /><col className="w-[18%]" /><col className="w-[18%]" /></colgroup>
                    <thead>
                      <tr className="border-b border-border text-[9px] font-semibold uppercase tracking-[0.1em] text-stone-500">
                        <th className="px-2 py-1.5">Criterion</th>
                        <th className="px-2 py-1.5">Score</th>
                        <th className="px-2 py-1.5">Tier</th>
                        <th className="px-2 py-1.5">+</th>
                        <th className="px-2 py-1.5">-</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                    {RUBRIC_CRITERIA.map((criterion) => {
                    const criterionNote = taskRubricFeedbackForStage?.criteria?.[criterion.id];
                    const scaleId = taskScaleForStage || effectiveStageRubricScales[stage.id];
                    const rawScore = taskScoresForStage?.[criterion.id];
                    const score = typeof rawScore === "number" && Number.isFinite(rawScore)
                      ? convertRubricScore(rawScore, scaleId, "percentage")
                      : undefined;
                    return <tr key={criterion.id}>
                      <th scope="row" className="px-2 py-2 text-[10px] font-medium leading-relaxed text-stone-300">{criterion.label}</th>
                      <td className="px-2 py-2 text-xs text-amber-200">{score === undefined ? "—" : `${formatRubricScore(score)}/100`}</td>
                      <td className="px-2 py-2">{score === undefined ? <span className="text-[10px] text-stone-500">—</span> : <span className="inline-flex rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-1 text-[10px] font-medium text-amber-200">{getRubricTier(score)}</span>}</td>
                      <td className="whitespace-pre-wrap break-words px-2 py-2 text-[10px] leading-relaxed text-emerald-300">{criterionNote?.strength?.trim() || "—"}</td>
                      <td className="whitespace-pre-wrap break-words px-2 py-2 text-[10px] leading-relaxed text-rose-300">{criterionNote?.gapFix?.trim() || "—"}</td>
                    </tr>;
                  })}
                    </tbody>
                    {(() => {
                      const scores = RUBRIC_CRITERIA
                        .map(({ id }) => taskScoresForStage?.[id])
                        .filter((score): score is number => typeof score === "number" && Number.isFinite(score))
                        .map((score) => convertRubricScore(score, taskScaleForStage || effectiveStageRubricScales[stage.id], "percentage"));
                      const average = scores.length
                        ? Math.round(scores.reduce((total, score) => total + score, 0) / scores.length)
                        : undefined;
                      return <tfoot>
                        <tr className="border-t border-amber-500/20 bg-amber-500/5">
                          <th colSpan={2} className="px-2 py-2 text-left text-[10px] font-semibold text-stone-300">Average Score {average === undefined ? "—" : `${average}/100`}</th>
                          <td colSpan={3} className="px-2 py-2 text-[10px] font-medium text-amber-200">{average === undefined ? "—" : getRubricTier(average)}</td>
                        </tr>
                      </tfoot>;
                    })()}
                  </table>
                </div>}
                {taskRubricFeedbackForStage?.extraNote?.trim() && <p className="mt-2 whitespace-pre-wrap break-words border-t border-border pt-2 text-xs text-stone-300"><span className="font-medium text-stone-400">Instructor note:</span> {taskRubricFeedbackForStage.extraNote.trim()}</p>}
                {combineTaskFeedback(taskFeedbackText, taskInlineCorrection, 3) && <div className="mt-3 border-t border-border pt-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-300">Instructor feedback &amp; correction</p>
                  <TiptapEditor value={combineTaskFeedback(taskFeedbackText, taskInlineCorrection, 3)} onChange={() => {}} ariaLabel={`${stripMarkdown(taskPrompt)} instructor feedback`} readOnly />
                </div>}
              </div>}
              {task.explanation && <div className="mt-3 border-t border-border pt-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-500">Explanation</p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-stone-400">{stripMarkdown(task.explanation)}</p>
              </div>}
            </article>;
            })}
          </div> : <div className="rounded-lg border border-dashed border-border bg-background/60 px-4 py-5 text-center">
            <p className="text-sm font-medium text-stone-300">{stage.id === "speaking" ? "No speaking recording submitted" : "Instructional Step Completed"}</p>
            {stage.id !== "speaking" && <p className="mt-1 text-xs leading-relaxed text-stone-500">This stage focused on learning content and required no interactive response.</p>}
          </div>}
          {(isInstructorView || stageFeedback[stage.id]?.trim() || !stageHasTaskReview) && <div className={`rounded-lg border p-4 ${isInstructorView ? "border-border bg-background" : "border-border bg-surface"}`}>
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-500">Instructor Task Feedback</p>
            {isInstructorView ? <textarea
              value={stageFeedback[stage.id] || ""}
              onChange={(event) => onStageFeedbackChange?.(stage.id, event.target.value)}
              placeholder="Add feedback for this section (optional)..."
              rows={3}
              className="mt-2 w-full resize-y rounded-md border border-border bg-surface p-3 text-sm text-stone-200 outline-none focus:border-amber-500/40"
            /> : stageFeedback[stage.id]?.trim() ? <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-stone-300">{stageFeedback[stage.id]}</p> : !stageHasTaskReview && <p className="mt-1 text-sm text-stone-500">{isEvaluated ? "No comment provided." : "Pending Instructor Review"}</p>}
          </div>}
          {!isInstructorView && Object.keys(effectiveStageScores[stage.id] || {}).length > 0 && <div className="grid gap-2 sm:grid-cols-3">
            {Object.entries(effectiveStageScores[stage.id] || {}).map(([criterion, score]) => {
              const scaleId = effectiveStageRubricScales[stage.id];
              const scale = getRubricScale(scaleId);
              const criterionLabel = RUBRIC_CRITERIA.find(({ id }) => id === criterion)?.label || criterion;
              return <div key={criterion} className="rounded-md border border-border bg-background px-3 py-2 text-xs text-stone-400">
                <span>{criterionLabel}</span><span className="float-right text-amber-300">{formatRubricScore(roundRubricScoreForScale(score, scaleId))}/{scale.max}</span>
              </div>;
            })}
            {(() => {
              const scaleId = effectiveStageRubricScales[stage.id];
              const scale = getRubricScale(scaleId);
              const stageOverallScore = calculateStageOverallScore(
                effectiveStageScores[stage.id] || {},
                RUBRIC_CRITERIA.map(({ id }) => id),
                scaleId,
              );
              return stageOverallScore === undefined ? null : <div className="rounded-md border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-400">
                <span>Stage Overall Score</span><span className="float-right">{formatRubricScore(stageOverallScore)}/{scale.max}</span>
              </div>;
            })()}
          </div>}
          {!isInstructorView && stageVoiceFeedback[stage.id] && <div className="rounded-lg border border-border bg-background p-3">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-500">Instructor voice feedback</p>
            <CustomAudioPlayer src={stageVoiceFeedback[stage.id]} label={`${stage.title} instructor voice feedback`} />
          </div>}
        </section>;
        })}
      </div>
    </section>}

    {(isInstructorView || activeStudentTab === "report-card") && <div
      role={!isInstructorView ? "tabpanel" : undefined}
      id={!isInstructorView ? "student-report-panel-report-card" : undefined}
      aria-labelledby={!isInstructorView ? "student-report-tab-report-card" : undefined}
      className="space-y-5"
    >
    {!isInstructorView && <section aria-label="Published Academis task feedback" className="space-y-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.04] p-4 sm:p-5">
      <div className="border-b border-amber-500/20 pb-3">
        <h3 className="text-lg font-semibold text-white">ACADEMIS Task Feedback</h3>
        <p className="mt-1 text-xs text-stone-400">Instructor-approved feedback for each task appears here after publication.</p>
      </div>
      {isLoadingAcademisReports && <p className="text-sm text-stone-400" role="status">Loading published task feedback…</p>}
      {academisReportsError && <p className="text-sm text-red-300" role="alert">{academisReportsError}</p>}
      {!isLoadingAcademisReports && !academisReportsError && Object.keys(publishedAcademisReports).length === 0
        && <p className="text-sm text-stone-400">No ACADEMIS task feedback has been published for this lesson.</p>}
      <div className="space-y-4">
        {displayStages.map((stage) => {
          const reports = stage.tasks.flatMap((task) => {
            const report = publishedAcademisReports[getAcademisReportKey(stage.id, task.id)];
            return report === undefined ? [] : [{ task, report }];
          });
          if (!reports.length) return null;
          return <section key={stage.id} className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-200">{stage.title}</h4>
            {reports.map(({ task, report }) => <article key={task.id} className="rounded-lg border border-border bg-background p-4">
              <h5 className="mb-2 text-sm font-medium text-stone-100">{task.title?.trim() || task.prompt?.trim() || "Task feedback"}</h5>
              {(() => {
                const status = report.reportData?.evaluation_status;
                const basis = report.reportData?.grading_basis;
                if (status !== "completed" && status !== "fallback" && status !== "ungraded_missing_audio_transcript") return null;
                const statusLabel = status === "completed"
                  ? "Completed"
                  : status === "fallback"
                    ? "Fallback"
                    : "Ungraded · missing audio transcript";
                const statusClass = status === "completed"
                  ? "border-emerald-500/30 text-emerald-300"
                  : status === "fallback"
                    ? "border-amber-500/30 text-amber-300"
                    : "border-rose-500/30 text-rose-300";
                return <div className="mb-3 flex flex-wrap gap-2 text-[10px] font-semibold uppercase">
                  <span className={`rounded-full border px-2 py-1 ${statusClass}`}>{statusLabel}</span>
                  {basis === "text_transcript" && <span className="rounded-full border border-sky-500/30 px-2 py-1 text-sky-300">Graded from transcript/text only</span>}
                  {basis === "text" && status === "completed" && <span className="rounded-full border border-sky-500/30 px-2 py-1 text-sky-300">Graded from text only</span>}
                </div>;
              })()}
              <StudentPublishedContent value={report.publishedContent} />
            </article>)}
          </section>;
        })}
      </div>
    </section>}
    {normalizedTestSummaries.length > 0 && <section aria-label="Lesson test evaluations" className="space-y-3 rounded-xl border border-sky-500/25 bg-sky-950/20 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-800/40 pb-3">
        <div>
          <h3 className="text-lg font-semibold text-white">{normalizedTestSummaries.some((summary) => summary.linkedToLesson) ? "Linked Test Evaluations" : "Standalone Published Test Evaluations"}</h3>
          <p className="mt-1 text-xs text-stone-400">{normalizedTestSummaries.some((summary) => summary.linkedToLesson) ? "Published tests explicitly linked to this lesson." : "No lesson-test links exist yet; showing standalone published tests for this student as a fallback."}</p>
        </div>
        {testSummaryAggregate && <span className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-1.5 text-sm font-semibold text-sky-100">
          Test average: {testSummaryAggregate.percentage.toFixed(1)}% · {testSummaryAggregate.publishedCount} published
        </span>}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {normalizedTestSummaries.map((summary, index) => <article key={summary.attemptId || `${summary.title}-${index}`} className="rounded-lg border border-border bg-background p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h4 className="truncate text-sm font-semibold text-stone-100">{summary.title}</h4>
              <p className="mt-1 text-xs text-stone-500">{summary.totalScore.toFixed(0)} / {summary.maxScore.toFixed(0)} points</p>
            </div>
            <span className={`shrink-0 rounded-full border px-2 py-1 text-[10px] font-semibold uppercase ${summary.status === "published" ? "border-emerald-500/30 text-emerald-300" : "border-amber-500/30 text-amber-300"}`}>
              {summary.status}
            </span>
          </div>
          <p className="mt-3 text-2xl font-semibold text-sky-100">{summary.percentage.toFixed(1)}%</p>
          {summary.overallFeedback?.trim() && <p className="mt-3 border-t border-border pt-3 whitespace-pre-wrap text-sm leading-relaxed text-stone-300">{summary.overallFeedback.trim()}</p>}
        </article>)}
      </div>
    </section>}
    <section aria-label="Overall Performance Breakdown" className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 sm:p-5">
      <div className="flex items-center justify-between border-b border-emerald-800/40 pb-3">
        <h3 className="text-lg font-semibold text-white">Overall Performance Breakdown</h3>
        <span className="inline-flex items-baseline gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 px-2.5 py-1 text-white font-bold leading-tight">
          {overallScaleId === "ielts" ? <>
            <span className="text-sm">Overall Band Score:</span>
            <span className="text-base">{totalScore.toFixed(1)} / {overallAggregation.totalDenominator}</span>
          </> : <span className="text-base">{formatOverallRubricTotal(totalScore, overallScaleId, overallAggregation.totalDenominator)}</span>}
        </span>
      </div>
      <div className="flex flex-col gap-3">
        {RUBRIC_CRITERIA.map((criterion) => <div key={criterion.id} className="space-y-3 rounded-lg border border-emerald-500/20 bg-emerald-950/30 p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-base font-semibold text-white">{criterion.label}</span>
            <span className="text-base font-semibold text-white">{displayScores[criterion.id] === undefined ? (!isInstructorView && !isEvaluated ? "Pending Review" : `—/${overallScale.max}`) : `${formatRubricScore(displayScores[criterion.id])}/${overallScale.max}`}</span>
          </div>
          {isInstructorView ? <>
            <div className="flex items-center gap-2">
              <input type="range" min={overallScale.min} max={overallScale.max} step={overallScale.step} value={displayScores[criterion.id] ?? overallScale.min} onChange={(event) => onScoreChange?.(criterion.id, normalizeRubricScore(Number(event.target.value), overallScaleId))} className="w-full accent-amber-500" aria-label={`${criterion.label} score`} />
              <input type="number" min={overallScale.min} max={overallScale.max} step={overallScale.step} value={displayScores[criterion.id] ?? overallScale.min} onChange={(event) => {
                const value = Number(event.target.value);
                if (event.target.value !== "" && Number.isFinite(value) && value >= overallScale.min && value <= overallScale.max) {
                  onScoreChange?.(criterion.id, normalizeRubricScore(value, overallScaleId));
                }
              }} className="rubric-score-input w-20 rounded-md border border-border bg-surface px-2 py-1.5 text-center text-sm text-white outline-none focus:border-amber-500/40" aria-label={`${criterion.label} score value`} />
            </div>
            <textarea value={criterionFeedback[criterion.id] || ""} onChange={(event) => onCriterionFeedbackChange?.(criterion.id, event.target.value)} placeholder={`Written feedback for ${criterion.label.toLowerCase()}...`} rows={2} className="w-full resize-y rounded-md border border-border bg-surface p-2.5 text-base text-white outline-none placeholder:text-white/60 focus:border-amber-500/40" aria-label={`${criterion.label} feedback`} />
          </> : <FeedbackValue value={criterionFeedback[criterion.id]} isEvaluated={isEvaluated} />}
        </div>)}
      </div>
    </section>

    <section aria-label="General feedback" className="space-y-3 rounded-xl border border-blue-500/30 bg-blue-950/20 p-4 sm:p-5">
      <div className="border-b border-blue-800/40 pb-3"><h3 className="text-lg font-semibold text-white">General Feedback</h3></div>
      <div className="flex flex-col gap-3">
        {renderGeneralField("comments", "Personalized Feedback & Corrections", comments, "Provide detailed feedback for the student...")}
        {renderGeneralField("strengths", "Strengths", strengths, "Record specific strengths or successful choices...")}
        {renderGeneralField("areasToImprove", "Areas to Improve", areasToImprove, "List focused next steps or recurring issues...")}
        {renderGeneralField("studyHubPrescription", "Study Hub Prescription", studyHubPrescription, "Add a resource link or recommended topic...")}
      </div>
    </section>

    {submitError && <p role="alert" className="rounded-lg border border-red-700 bg-red-900/30 p-3 text-xs text-red-200">{submitError}</p>}
    </div>}
    {!isInstructorView && <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
      <button
        type="button"
        onClick={() => changeStudentTab(activeStudentTabIndex - 1)}
        disabled={activeStudentTabIndex <= 0}
        className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-xs text-stone-300 transition hover:border-amber-500/40 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <span aria-hidden="true">←</span> Previous Stage
      </button>
      <span className="text-[10px] text-stone-500">{String(activeStudentTabIndex + 1).padStart(2, "0")} / {String(studentTabs.length).padStart(2, "0")}</span>
      <button
        type="button"
        onClick={() => changeStudentTab(activeStudentTabIndex + 1)}
        disabled={activeStudentTabIndex >= studentTabs.length - 1}
        className="inline-flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Next Stage <span aria-hidden="true">→</span>
      </button>
    </div>}
    {isInstructorView && <button type="button" onClick={onPublish} disabled={isSubmitting || isSubmitted} className="w-full rounded-lg bg-amber-500/20 px-6 py-3 text-sm  text-amber-400 transition hover:bg-amber-500/20 disabled:cursor-wait disabled:opacity-50">
      {isSubmitting ? "Saving..." : isSubmitted ? "Evaluation Published" : "Publish Evaluation & Send to Student"}
    </button>}
  </div>;
}