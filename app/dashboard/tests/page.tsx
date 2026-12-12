import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Clock3 } from "lucide-react";
import { getServerSessionUser } from "@/lib/server/session";
import { logDatabaseError } from "@/lib/db";
import { isTestStudentEmail } from "@/lib/tests/access";
import { getAssignedTestsForStudent } from "@/lib/tests/assignments";
import type { TestDefinition } from "@/types/tests";

export default async function TestsPage() {
  const user = await getServerSessionUser();
  if (!user || user.role !== "student" || !isTestStudentEmail(user.email)) {
    redirect("/dashboard");
  }
  let assignedTests: TestDefinition[] = [];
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
            <div className="grid gap-3 sm:grid-cols-2">
              {assignedTests.map((test) => (
                <Link
                  key={test.id}
                  href={`/dashboard/tests/assigned/${test.id}`}
                  className="group rounded-xl border border-border bg-surface p-5 transition hover:border-amber-500/40 hover:bg-amber-500/[0.03]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-amber-400">
                        {test.examFamily} · {test.track}
                      </p>
                      <h3 className="mt-2 font-semibold text-stone-100">{test.title}</h3>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[11px] text-stone-400">
                      <Clock3 className="h-3 w-3" aria-hidden="true" />
                      {test.timeLimits.totalMinutes} min
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-5 text-stone-400">{test.description}</p>
                  <span className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-amber-300">
                    Start assigned test
                    <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-1" aria-hidden="true" />
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-border bg-surface/40 px-5 py-10 text-center">
              <p className="text-sm font-medium text-stone-200">No tests assigned yet</p>
              <p className="mt-1 text-xs text-stone-500">Tests assigned by your instructor will appear here.</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
