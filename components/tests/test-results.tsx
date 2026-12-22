"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, Clock3 } from "lucide-react";
import { CustomAudioPlayer } from "@/components/study-room/custom-audio-player";
import { MarkdownContent } from "@/components/study-room/markdown-content";
import { formatFillInBlankResponses, parseFillInBlanks } from "@/lib/fill-in-blanks";
import { getTestAnswerAudio, getTestAnswerText } from "@/lib/tests/answers";
import type { TestAnswers, TestDefinition, TestQuestionScore } from "@/types/tests";

interface TestResultData {
  attemptId: string;
  testTitle: string;
  submittedAt: string | null;
  publishedAt: string | null;
  answers: TestAnswers;
  definitionSnapshot: TestDefinition;
  questionScores: Record<string, TestQuestionScore>;
  sectionScores: Record<string, { score: number; maxScore: number; percentage: number }>;
  autoScore: number;
  manualScore: number;
  totalScore: number;
  maxScore: number;
  overallFeedback: string;
}

export function TestResults({ attemptId }: { attemptId: string }) {
  const [result, setResult] = useState<TestResultData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch(`/api/student/tests/results?attemptId=${encodeURIComponent(attemptId)}`, {
      cache: "no-store",
      credentials: "same-origin",
    })
      .then(async (response) => {
        const payload = await response.json() as { error?: string; result?: TestResultData };
        if (!response.ok || !payload.result) throw new Error(payload.error || "Unable to load test results.");
        if (active) setResult(payload.result);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load test results.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attemptId]);

  if (loading) return <main className="min-h-screen bg-background px-5 py-10 text-stone-100"><p className="mx-auto max-w-4xl text-sm text-stone-400">Loading test results...</p></main>;
  if (error || !result) return (
    <main className="min-h-screen bg-background px-5 py-10 text-stone-100">
      <div className="mx-auto max-w-4xl">
        <Link href="/dashboard/tests" className="inline-flex items-center gap-2 text-sm text-stone-400 hover:text-amber-300"><ArrowLeft className="h-4 w-4" />Tests</Link>
        <p role="alert" className="mt-6 rounded-md border border-rose-500/30 bg-rose-500/[0.06] px-4 py-3 text-sm text-rose-200">{error || "Published test results were not found."}</p>
      </div>
    </main>
  );

  const percentage = result.maxScore > 0 ? Math.round((result.totalScore / result.maxScore) * 100) : 0;
  return (
    <main className="min-h-screen bg-background px-5 py-8 text-stone-100 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link href="/dashboard/tests" className="inline-flex items-center gap-2 text-sm text-stone-400 transition hover:text-amber-300"><ArrowLeft className="h-4 w-4" />Tests</Link>
        <header className="mt-7 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-300">Evaluated test</p>
            <h1 className="mt-2 text-2xl font-semibold">{result.testTitle}</h1>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-stone-500"><Clock3 className="h-3.5 w-3.5" />Published {result.publishedAt ? new Date(result.publishedAt).toLocaleString() : ""}</p>
          </div>
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] px-5 py-3 text-right">
            <p className="text-[10px] uppercase tracking-[0.14em] text-emerald-300">Overall score</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{percentage}%</p>
            <p className="text-xs text-stone-400">{result.totalScore.toFixed(0)} / {result.maxScore.toFixed(0)} points</p>
          </div>
        </header>

        {result.overallFeedback && <section className="mt-6 border-l-2 border-amber-500/50 pl-4" aria-label="Instructor feedback">
          <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-300">Instructor feedback</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-stone-300">{result.overallFeedback}</p>
        </section>}

        <div className="mt-7 space-y-8">
          {result.definitionSnapshot.sections.map((section) => {
            const score = result.sectionScores[section.id];
            return <section key={section.id} aria-label={`${section.title} results`}>
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                <div>
                  <h2 className="text-lg font-semibold">{section.title}</h2>
                  <p className="mt-1 text-xs capitalize text-stone-500">{section.skill}</p>
                </div>
                {score && <span className="rounded-full border border-border px-3 py-1 text-xs tabular-nums text-stone-300">{score.percentage}% · {score.score.toFixed(0)} / {score.maxScore.toFixed(0)}</span>}
              </header>
              <div className="mt-4 space-y-4">
                {section.groups.map((group) => <div key={group.id}>
                  <h3 className="mb-2 text-sm font-medium text-stone-200">{group.title}</h3>
                  {group.audioPrompt?.transcript?.trim() && <section className="mb-3 rounded-lg border border-border bg-background/50 p-4" aria-label={`${group.audioPrompt.title} transcript`}>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-300">Audio transcript</p>
                    <MarkdownContent value={group.audioPrompt.transcript} className="mt-2 text-sm leading-6 text-stone-300" />
                  </section>}
                  <div className="space-y-2">
                    {group.questions.map((question, index) => {
                      const scoreItem = result.questionScores[question.id];
                      const answer = result.answers[question.id];
                      const responseAudio = section.skill === "speaking" ? getTestAnswerAudio(answer) : null;
                      const answerText = getTestAnswerText(answer);
                      const fillBlankCount = question.type === "fill_in_the_blank"
                        ? parseFillInBlanks(
                          question.prompt,
                          question.correctAnswer ? [question.correctAnswer] : [],
                        ).length
                        : 0;
                      const displayedAnswer = fillBlankCount > 1
                        ? formatFillInBlankResponses(answerText, fillBlankCount)
                        : answerText;
                      return <article key={question.id} className="rounded-lg border border-border bg-surface/40 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <span className="mr-1 text-sm text-stone-500">{index + 1}.</span>
                            <MarkdownContent value={question.prompt} className="inline-block text-sm leading-6 text-stone-100" />
                          </div>
                          {scoreItem && <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs tabular-nums text-stone-300">
                            {scoreItem.isCorrect === true && <Check className="h-3 w-3 text-emerald-300" />}
                            {scoreItem.score?.toFixed(0) ?? "0"} / {scoreItem.maxScore}
                          </span>}
                        </div>
                        <div className="mt-3 grid gap-3 md:grid-cols-2">
                          <div>
                            <p className="text-[10px] uppercase tracking-wide text-stone-500">Your answer</p>
                            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-stone-300">{displayedAnswer || (responseAudio ? "Audio response submitted." : "No answer")}</p>
                            {responseAudio && <div className="mt-2"><CustomAudioPlayer src={responseAudio.url} label={`Question ${index + 1} speaking response`} /></div>}
                          </div>
                          {(scoreItem?.correctAnswer || question.correctAnswer) && <div>
                            <p className="text-[10px] uppercase tracking-wide text-stone-500">Answer key</p>
                            <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-emerald-200">{scoreItem?.correctAnswer || question.correctAnswer}</p>
                          </div>}
                        </div>
                        {scoreItem?.feedback && <p className="mt-3 border-t border-border pt-3 text-sm leading-6 text-amber-100/90">{scoreItem.feedback}</p>}
                      </article>;
                    })}
                  </div>
                </div>)}
              </div>
            </section>;
          })}
        </div>
      </div>
    </main>
  );
}