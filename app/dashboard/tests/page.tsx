import Link from "next/link";
import { ArrowRight, BookOpenCheck } from "lucide-react";

export default function TestsPage() {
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
            Choose an exam to practise in a focused test space, separate from your lessons.
          </p>
        </header>

        <section className="mt-10 grid gap-4 sm:grid-cols-2" aria-label="Available exams">
          <Link
            href="/dashboard/tests/ielts"
            className="group rounded-xl border border-border bg-surface p-6 transition hover:border-amber-500/40 hover:bg-amber-500/[0.03]"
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
              <ArrowRight className="h-4 w-4 text-stone-500 transition group-hover:translate-x-1 group-hover:text-amber-300" aria-hidden="true" />
            </div>
          </Link>
          <div className="rounded-xl border border-border/70 bg-surface/40 p-6">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-stone-500">
              More exams
            </p>
            <p className="mt-3 text-sm leading-6 text-stone-400">
              This space is ready to grow with additional exam families.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
