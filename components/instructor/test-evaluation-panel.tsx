"use client";

import { useEffect, useState } from "react";
import { Check, LoaderCircle, Save, Send } from "lucide-react";
import { CustomAudioPlayer } from "@/components/study-room/custom-audio-player";
import { formatFillInBlankResponses, parseFillInBlanks } from "@/lib/fill-in-blanks";
import { getTestAnswerAudio } from "@/lib/tests/answers";
import type { TestAnswers, TestDefinition, TestQuestionScore } from "@/types/tests";

interface EvaluationData {
  questionScores: Record<string, TestQuestionScore>;
  sectionScores: Record<string, { score: number; maxScore: number; percentage: number }>;
  autoScore: number;
  manualScore: number;
  totalScore: number;
  maxScore: number;
  overallFeedback: string;
  status: "draft" | "published" | "archived";
  archivedAt?: string | null;
  archivedBy?: string | null;
  complete: boolean;
}

interface TestReviewAttempt {
  id: string;
  testId: string;
  studentId: string;
  testTitle: string;
  answers: TestAnswers;
  definitionSnapshot: TestDefinition;
  submittedAt: string | null;
  evaluation: EvaluationData;
}

interface TestEvaluationPanelProps {
  students: Array<{ id: string; name: string }>;
  initialAttemptId?: string | null;
  initialAttemptStatus?: "published" | "archived";
  onEvaluationArchiveChange?: (entry: {
    submission_id: string;
    student_id: string;
    assignment_id: string;
    title: string;
    submitted_at: string | null;
    status: "published" | "archived";
    assignment_type: "test";
    average_score: number | null;
    max_score: number;
    archived_at: string | null;
  } | null, attemptId: string) => void;
}

export function TestEvaluationPanel({ students, initialAttemptId, initialAttemptStatus, onEvaluationArchiveChange }: TestEvaluationPanelProps) {
  const [attempts, setAttempts] = useState<TestReviewAttempt[]>([]);
  const [selectedAttemptId, setSelectedAttemptId] = useState("");
  const [questionScores, setQuestionScores] = useState<Record<string, TestQuestionScore>>({});
  const [overallFeedback, setOverallFeedback] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"pending" | "published" | "archived" | "all">(initialAttemptStatus || "pending");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/instructor/test-evaluations", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { error?: string; attempts?: TestReviewAttempt[] };
        if (!response.ok) throw new Error(result.error || "Unable to load submitted tests.");
        if (active) {
          const nextAttempts = result.attempts || [];
          setAttempts(nextAttempts);
          setSelectedAttemptId((current) => (
            (initialAttemptId && nextAttempts.some((attempt) => attempt.id === initialAttemptId) && initialAttemptId)
            || (current && nextAttempts.some((attempt) => attempt.id === current) && current)
            || nextAttempts[0]?.id
            || ""
          ));
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load submitted tests.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [initialAttemptId, initialAttemptStatus]);

  const selectedAttempt = attempts.find((attempt) => attempt.id === selectedAttemptId) || null;

  useEffect(() => {
    if (!selectedAttempt) return;
    setQuestionScores(selectedAttempt.evaluation.questionScores);
    setOverallFeedback(selectedAttempt.evaluation.overallFeedback);
    setError(null);
    setNotice(null);
  }, [selectedAttemptId]);

  async function saveEvaluation(status: "draft" | "published") {
    if (!selectedAttempt) return;
    if (status === "published" && selectedAttempt.evaluation.status === "archived"
      && !window.confirm("Republish this archived test evaluation so it is visible to the student again?")) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/instructor/test-evaluations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attemptId: selectedAttempt.id,
          questionScores,
          overallFeedback,
          status,
        }),
      });
      const result = await response.json() as { error?: string; evaluation?: EvaluationData };
      if (!response.ok || !result.evaluation) throw new Error(result.error || "Unable to save this evaluation.");
      setAttempts((current) => current.map((attempt) => attempt.id === selectedAttempt.id
        ? { ...attempt, evaluation: result.evaluation! }
        : attempt));
      if (result.evaluation.status === "published" || result.evaluation.status === "archived") {
        onEvaluationArchiveChange?.({
          submission_id: selectedAttempt.id,
          student_id: selectedAttempt.studentId,
          assignment_id: selectedAttempt.testId,
          title: selectedAttempt.testTitle,
          submitted_at: selectedAttempt.submittedAt,
          status: result.evaluation.status,
          assignment_type: "test",
          average_score: result.evaluation.maxScore > 0
            ? Number((result.evaluation.totalScore / result.evaluation.maxScore * 100).toFixed(1))
            : null,
          max_score: 100,
          archived_at: result.evaluation.archivedAt || null,
        }, selectedAttempt.id);
      } else {
        onEvaluationArchiveChange?.(null, selectedAttempt.id);
      }
      setNotice(status === "published" ? "Results published to the student." : "Evaluation draft saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save this evaluation.");
    } finally {
      setSaving(false);
    }
  }

  async function updateArchiveStatus(attempt: TestReviewAttempt, status: "published" | "archived") {
    if (status === "archived"
      && !window.confirm(`Archive ${attempt.testTitle}'s published evaluation? The result and feedback will be retained.`)) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/instructor/test-evaluations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attemptId: attempt.id, status }),
      });
      const result = await response.json() as { error?: string; status?: "published" | "archived" };
      if (!response.ok || !result.status) throw new Error(result.error || "Unable to update this evaluation status.");
      setAttempts((current) => current.map((item) => item.id === attempt.id
        ? {
          ...item,
          evaluation: {
            ...item.evaluation,
            status: result.status!,
            archivedAt: result.status === "archived" ? new Date().toISOString() : null,
            archivedBy: result.status === "archived" ? item.evaluation.archivedBy : null,
          },
        }
        : item));
      onEvaluationArchiveChange?.({
        submission_id: attempt.id,
        student_id: attempt.studentId,
        assignment_id: attempt.testId,
        title: attempt.testTitle,
        submitted_at: attempt.submittedAt,
        status: result.status,
        assignment_type: "test",
        average_score: attempt.evaluation.maxScore > 0
          ? Number((attempt.evaluation.totalScore / attempt.evaluation.maxScore * 100).toFixed(1))
          : null,
        max_score: 100,
        archived_at: result.status === "archived" ? new Date().toISOString() : null,
      }, attempt.id);
      setNotice(status === "archived" ? "Evaluation archived; its result and feedback remain available." : "Evaluation restored and published to the student.");
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : "Unable to update this evaluation status.");
    } finally {
      setSaving(false);
    }
  }

  function updateQuestion(questionId: string, update: Partial<TestQuestionScore>) {
    setQuestionScores((current) => ({
      ...current,
      [questionId]: { ...current[questionId], ...update },
    }));
  }

  const currentName = selectedAttempt
    ? students.find((student) => student.id === selectedAttempt.studentId)?.name || "Student"
    : "";
  const currentScore = Object.values(questionScores).reduce((total, item) => (
    total + (item.scoreOverride ?? item.manualScore ?? item.autoScore ?? 0)
  ), 0);
  const currentMax = Object.values(questionScores).reduce((total, item) => total + item.maxScore, 0);
  const manualComplete = Object.values(questionScores).every((item) => !item.manualRequired || item.manualScore !== null);
  const searchTerm = search.trim().toLocaleLowerCase();
  const visibleAttempts = attempts.filter((attempt) => {
    const matchesStatus = statusFilter === "all"
      || (statusFilter === "pending" ? attempt.evaluation.status === "draft" : attempt.evaluation.status === statusFilter);
    const studentName = students.find((student) => student.id === attempt.studentId)?.name || "";
    return matchesStatus && (!searchTerm || `${studentName} ${attempt.testTitle}`.toLocaleLowerCase().includes(searchTerm));
  });

  useEffect(() => {
    if (visibleAttempts.length && !visibleAttempts.some((attempt) => attempt.id === selectedAttemptId)) {
      setSelectedAttemptId(visibleAttempts[0].id);
    }
  }, [selectedAttemptId, visibleAttempts]);

  return (
    <section className="space-y-5" aria-label="Test evaluation workspace">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-amber-400">Standalone tests</p>
          <h2 className="mt-1 text-xl font-semibold text-stone-100">Test Evaluations</h2>
        </div>
        {selectedAttempt && <div className="text-right text-xs text-stone-400">
          <p>{currentScore.toFixed(0)} / {currentMax.toFixed(0)} points</p>
          <span className={`mt-1 inline-flex rounded-full border px-2.5 py-1 text-[10px] font-medium uppercase ${selectedAttempt.evaluation.status === "published" ? "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-300" : selectedAttempt.evaluation.status === "archived" ? "border-slate-500/30 bg-slate-500/[0.06] text-slate-300" : "border-amber-500/30 bg-amber-500/[0.06] text-amber-300"}`}>
            {selectedAttempt.evaluation.status === "draft" ? "Pending" : selectedAttempt.evaluation.status}
          </span>
        </div>}
      </header>

      {error && <p role="alert" aria-live="assertive" className="rounded-md border border-rose-500/30 bg-rose-500/[0.06] px-3 py-2 text-sm text-rose-200">{error}</p>}
      {notice && <p role="status" aria-live="polite" className="rounded-md border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-2 text-sm text-emerald-200">{notice}</p>}

      {!loading && attempts.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Test evaluation status filter">
          {(["pending", "published", "archived", "all"] as const).map((status) => (
            <button key={status} type="button" role="tab" aria-selected={statusFilter === status} onClick={() => setStatusFilter(status)} className={`rounded-md border px-3 py-1.5 text-xs capitalize transition ${statusFilter === status ? "border-amber-500/40 bg-amber-500/10 text-amber-300" : "border-border text-stone-400 hover:text-stone-200"}`}>
              {status === "all" ? "All" : status}
            </button>
          ))}
        </div>
        <label className="min-w-[220px] flex-1 sm:max-w-sm">
          <span className="sr-only">Search student or test</span>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search student or test..." className="h-9 w-full rounded-md border border-border bg-background px-3 text-xs text-stone-200 outline-none placeholder:text-stone-600 focus:border-amber-500/40" />
        </label>
      </div>}

      {loading ? (
        <p className="py-10 text-center text-sm text-stone-400">Loading submitted tests...</p>
      ) : attempts.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border px-5 py-10 text-center">
          <p className="text-sm font-medium text-stone-200">No test submissions to review</p>
          <p className="mt-1 text-xs text-stone-500">Submitted assigned tests will appear here.</p>
        </div>
      ) : visibleAttempts.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-5 py-10 text-center text-sm text-stone-500">No {statusFilter === "all" ? "" : `${statusFilter} `}test evaluations match this search.</p>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(240px,0.8fr)_minmax(0,2fr)]">
          <aside className="max-h-[70vh] overflow-y-auto rounded-lg border border-border bg-surface/50">
            <ul className="divide-y divide-border">
              {visibleAttempts.map((attempt) => {
                const studentName = students.find((student) => student.id === attempt.studentId)?.name || "Student";
                const attemptStatus = attempt.evaluation.status === "draft" ? "pending" : attempt.evaluation.status;
                return <li key={attempt.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedAttemptId(attempt.id)}
                    aria-current={attempt.id === selectedAttemptId ? "true" : undefined}
                    className={`w-full px-4 py-3 text-left transition ${attempt.id === selectedAttemptId ? "bg-amber-500/[0.08]" : "hover:bg-background/70"}`}
                  >
                    <span className="block truncate text-sm font-medium text-stone-100">{studentName}</span>
                    <span className="mt-1 block truncate text-xs text-stone-400">{attempt.testTitle}</span>
                    <span className="mt-1 block text-[10px] text-stone-500">
                      {attempt.submittedAt ? new Date(attempt.submittedAt).toLocaleString() : "Submission date unavailable"}
                    </span>
                    <span className={`mt-2 inline-flex rounded-sm border px-2 py-0.5 text-[10px] uppercase ${attemptStatus === "published" ? "border-emerald-500/30 text-emerald-300" : attemptStatus === "archived" ? "border-slate-500/30 text-slate-300" : "border-amber-500/30 text-amber-300"}`}>
                      {attemptStatus}
                    </span>
                  </button>
                </li>;
              })}
            </ul>
          </aside>

          {selectedAttempt && <div className="min-w-0 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
              <div>
                <h3 className="text-lg font-semibold text-stone-100">{selectedAttempt.testTitle}</h3>
                <p className="mt-1 text-sm text-stone-400">{currentName} · submitted {selectedAttempt.submittedAt ? new Date(selectedAttempt.submittedAt).toLocaleString() : "date unavailable"}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void saveEvaluation("draft")} disabled={saving} className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-xs text-stone-200 hover:border-amber-500/40 disabled:opacity-50">
                  {saving ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Save draft
                </button>
                <button type="button" onClick={() => void saveEvaluation("published")} disabled={saving || !manualComplete} className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-3 py-2 text-xs font-semibold text-stone-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50">
                  {saving ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  {selectedAttempt.evaluation.status === "archived" ? "Republish results" : "Publish results"}
                </button>
                {selectedAttempt.evaluation.status === "published" && <button type="button" onClick={() => void updateArchiveStatus(selectedAttempt, "archived")} disabled={saving} className="rounded-md border border-border px-3 py-2 text-xs text-stone-300 transition hover:border-rose-500/40 hover:text-rose-300 disabled:opacity-50">Archive</button>}
                {selectedAttempt.evaluation.status === "archived" && statusFilter === "archived" && <button type="button" onClick={() => void updateArchiveStatus(selectedAttempt, "published")} disabled={saving} className="rounded-md border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300 transition hover:bg-emerald-500/10 disabled:opacity-50">Restore / Unarchive</button>}
              </div>
            </div>

            {selectedAttempt.definitionSnapshot.sections.map((section) => {
              const sectionQuestions = section.groups.flatMap((group) => group.questions);
              const sectionScore = sectionQuestions.reduce((total, question) => {
                const item = questionScores[question.id];
                return total + (item?.scoreOverride ?? item?.manualScore ?? item?.autoScore ?? 0);
              }, 0);
              const sectionMax = sectionQuestions.reduce((total, question) => total + (questionScores[question.id]?.maxScore || 100), 0);
              return <section key={section.id} className="space-y-3" aria-label={`${section.title} test evaluation`}>
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                  <h4 className="text-sm font-semibold text-amber-200">{section.title} <span className="font-normal capitalize text-stone-500">· {section.skill}</span></h4>
                  <span className="text-xs tabular-nums text-stone-400">{sectionScore.toFixed(0)} / {sectionMax.toFixed(0)}</span>
                </header>
                {section.groups.map((group) => <div key={group.id} className="space-y-3">
                  <h5 className="text-xs font-medium text-stone-300">{group.title}</h5>
                  {group.questions.map((question) => {
                    const item = questionScores[question.id];
                    if (!item) return null;
                    const responseAudio = section.skill === "speaking"
                      ? getTestAnswerAudio(selectedAttempt.answers[question.id])
                      : null;
                    const blankCount = question.type === "fill_in_the_blank"
                      ? parseFillInBlanks(question.prompt).length
                      : 0;
                    const studentAnswer = blankCount > 1
                      ? formatFillInBlankResponses(item.studentAnswer, blankCount)
                      : item.studentAnswer;
                    const scoreValue = item.manualRequired ? item.manualScore : item.scoreOverride;
                    return <article key={question.id} className="rounded-lg border border-border bg-surface/40 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-stone-100">{question.prompt}</p>
                          <p className="mt-2 text-[10px] uppercase text-stone-500">{item.autoGraded ? (item.isCorrect ? "Auto-graded · correct" : "Auto-graded · incorrect") : "Manual review required"}</p>
                        </div>
                        <label className="w-28 shrink-0 text-[10px] text-stone-400">
                          {item.manualRequired ? "Manual score / 100" : "Override / 100"}
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="1"
                            value={scoreValue ?? ""}
                            onChange={(event) => {
                              const parsed = event.target.value === "" ? null : Number(event.target.value);
                              updateQuestion(question.id, item.manualRequired
                                ? { manualScore: parsed }
                                : { scoreOverride: parsed });
                            }}
                            className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm text-stone-100 outline-none focus:border-amber-500/40"
                          />
                        </label>
                      </div>
                      <div className="mt-3 grid gap-3 md:grid-cols-2">
                        <div>
                          <p className="text-[10px] uppercase text-stone-500">Student answer</p>
                          <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-stone-300">{studentAnswer || (responseAudio ? "Audio response submitted." : "No answer")}</p>
                          {responseAudio && <div className="mt-2"><CustomAudioPlayer src={responseAudio.url} label="Student speaking response" /></div>}
                        </div>
                        {item.correctAnswer && <div>
                          <p className="text-[10px] uppercase text-stone-500">Answer key</p>
                          <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-emerald-200">{item.correctAnswer}</p>
                        </div>}
                      </div>
                      <label className="mt-3 block text-[10px] text-stone-400">
                        Question feedback
                        <textarea value={item.feedback} onChange={(event) => updateQuestion(question.id, { feedback: event.target.value })} rows={2} maxLength={5000} className="mt-1 w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-xs text-stone-200 outline-none focus:border-amber-500/40" />
                      </label>
                    </article>;
                  })}
                </div>)}
              </section>;
            })}

            <label className="block text-xs text-stone-300">
              Overall feedback
              <textarea value={overallFeedback} onChange={(event) => setOverallFeedback(event.target.value)} rows={4} maxLength={20000} className="mt-2 w-full resize-y rounded-md border border-border bg-background px-3 py-2.5 text-sm text-stone-100 outline-none focus:border-amber-500/40" />
            </label>
            {!manualComplete && <p className="text-xs text-amber-300">Score each manual-review question before publishing.</p>}
            {selectedAttempt.evaluation.status === "published" && <p className="flex items-center gap-1.5 text-xs text-emerald-300"><Check className="h-3.5 w-3.5" />Published results are visible to the student.</p>}
            {selectedAttempt.evaluation.status === "archived" && <p className="text-xs text-slate-300">This evaluation is archived and hidden from the student until republished.</p>}
          </div>}
        </div>
      )}
    </section>
  );
}