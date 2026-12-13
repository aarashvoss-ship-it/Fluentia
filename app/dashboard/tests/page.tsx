import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, BookOpenCheck, Clock3 } from "lucide-react";
import { getServerSessionUser } from "@/lib/server/session";
import { logDatabaseError } from "@/lib/db";
import { isTestStudentEmail } from "@/lib/tests/access";
import { getAssignedTestsForStudent } from "@/lib/tests/assignments";
import type { AssignedTestSummary } from "@/types/tests";

export default async function TestsPage() {
  const user = await getServerSessionUser();
  if (!user || user.role !== "student" || !isTestStudentEmail(user.email)) {
    redirect("/dashboard");
  }
  let assignedTests: AssignedTestSummary[] = [];
  let assignedTestsError = false;
  try {
    assignedTests = await getAssignedTestsForStudent(user.id);
  } catch (error) {
    logDatabaseError("Student assigned tests could not be loaded:", error);
    assignedTestsError = true;
  }

  return (
    <main className="min-h-screen bg-background px-5 py-10 text-stone-100 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/dashboard"
          className="text-sm text-stone-400 transition hover:text-amber-300"
        >
          &larr; Student Dashboard
        </Link>
        <header className="mt-8 max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-400">
            Independent practice
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            Tests
          </h1>
          <p className="mt-3 text-sm leading-6 text-stone-400">
            Complete independent practice tests assigned by your instructor.
          </p>
        </header>

        <section className="mt-9" aria-labelledby="assigned-tests-title">
          <div className="mb-3">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-400">
              Instructor assignments
            </p>
            <h2 id="assigned-tests-title" className="mt-1 text-lg font-semibold">
              Tests assigned to you
            </h2>
          </div>
          {assignedTestsError ? (
            <p role="alert" className="rounded-lg border border-rose-500/20 bg-rose-500/[0.05] px-4 py-3 text-sm text-rose-200">
              Your assigned tests are temporarily unavailable. Please try again later.
            </p>
          ) : assignedTests.length > 0 ? (
            <div className="grid items-stretch gap-3 sm:grid-cols-2">
              {assignedTests.map((test) => {
                const isEvaluated = test.attemptStatus === "evaluated" && Boolean(test.latestAttemptId);
                const isInProgress = test.attemptStatus === "in_progress";
                const isAwaitingReview = test.attemptStatus === "submitted";
                const statusLabel = isEvaluated
                  ? "Evaluated — View results"
                  : isInProgress
                    ? "In progress"
                    : isAwaitingReview
                      ? "Submitted — Awaiting review"
                      : "Not started";
                const statusClass = isEvaluated
                  ? "border-emerald-500/30 bg-emerald-500/[0.06] text-emerald-300"
                  : isAwaitingReview
                    ? "border-amber-500/30 bg-amber-500/[0.06] text-amber-300"
                    : "border-border text-stone-400";
                const card = <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-amber-400">
                        {test.examFamily} · {test.track}
                      </p>
                      <h3 className="mt-2 break-words font-semibold text-stone-100">{test.title}</h3>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[11px] text-stone-400">
                      <Clock3 className="h-3 w-3" aria-hidden="true" />
                      {test.timeLimits.totalMinutes} min
                    </span>
                  </div>
                  <p className={`mt-4 inline-flex self-start rounded-full border px-2.5 py-1 text-[10px] ${statusClass}`}>{statusLabel}</p>
                  <p className="mt-2 text-sm leading-5 text-stone-400">{test.description}</p>
                  <span className="mt-auto inline-flex items-center gap-2 pt-5 text-xs font-medium text-amber-300">
                    {isEvaluated ? "Review submitted test" : isInProgress ? "Resume test" : isAwaitingReview ? "View submitted test" : "Start assigned test"}
                    <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-1" aria-hidden="true" />
                  </span>
                </>;
                const className = "group flex h-full flex-col rounded-xl border border-border bg-surface p-5 transition hover:border-amber-500/40 hover:bg-amber-500/[0.03]";
                return <div key={test.id} className="flex h-full flex-col">
                  <Link href={`/dashboard/tests/assigned/${test.id}`} className={className}>{card}</Link>
                  {isEvaluated && test.latestAttemptId && (
                    <Link
                      href={`/dashboard/tests/results/${test.latestAttemptId}`}
                      className="mt-2 inline-flex self-start px-1 text-xs text-stone-400 underline-offset-2 transition hover:text-amber-300 hover:underline"
                    >
                      View results
                    </Link>
                  )}
                </div>;
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border bg-surface/40 px-5 py-10 text-center">
              <p className="text-sm font-medium text-stone-200">No tests assigned yet</p>
              <p className="mt-1 text-xs text-stone-500">Tests assigned by your instructor will appear here.</p>
            </div>
          )}
        </section>

        <section className="mt-10 grid gap-4 sm:grid-cols-2" aria-label="Available exams">
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="group w-full cursor-not-allowed pointer-events-none rounded-xl border border-border bg-surface p-6 text-left opacity-50"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-amber-500/20 bg-amber-500/[0.08] text-amber-300">
              <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="mt-5 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">IELTS</h2>
                <p className="mt-1 text-sm text-stone-400">
                  Full, mini, and individual skill practice
                </p>
              </div>
              <ArrowRight className="h-4 w-4 text-stone-500" aria-hidden="true" />
            </div>
          </button>
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="w-full cursor-not-allowed pointer-events-none rounded-xl border border-border/70 bg-surface/40 p-6 text-left opacity-50"
          >
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-stone-500">
              TOEFL &amp; International Exams
            </p>
            <p className="mt-3 text-sm leading-6 text-stone-400">
              Structured exam practice across TOEFL and other international English proficiency tests.
            </p>
          </button>
        </section>
      </div>
    </main>
  );
}
