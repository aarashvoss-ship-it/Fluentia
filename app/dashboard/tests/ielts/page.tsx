import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  Clock3,
  FileText,
  Headphones,
  Mic2,
  PenLine,
} from "lucide-react";
import { IELTS_TESTS } from "@/types/tests";

const TRACK_DETAILS = [
  {
    track: "full",
    title: "Full Test",
    subtitle: "All four skills in one complete practice.",
    Icon: FileText,
  },
  {
    track: "lite",
    title: "Lite / Mini Test",
    subtitle: "A shorter set across all four skills.",
    Icon: Clock3,
  },
  {
    track: "listening",
    title: "Listening",
    subtitle: "Practise understanding spoken English.",
    Icon: Headphones,
  },
  {
    track: "reading",
    title: "Reading",
    subtitle: "Build confidence with a focused passage.",
    Icon: BookOpen,
  },
  {
    track: "writing",
    title: "Writing",
    subtitle: "Organize and express your ideas clearly.",
    Icon: PenLine,
  },
  {
    track: "speaking",
    title: "Speaking",
    subtitle: "Plan a clear response to a speaking prompt.",
    Icon: Mic2,
  },
] as const;

export default function IeltsTestsPage() {
  return (
    <main className="min-h-screen bg-background px-5 py-10 text-stone-100 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/dashboard/tests"
          className="inline-flex items-center gap-2 text-sm text-stone-400 transition hover:text-amber-300"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All Tests
        </Link>
        <header className="mt-8">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-400">
            Exam practice
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            IELTS
          </h1>
        </header>

        <section
          className="mt-9 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          aria-label="IELTS test options"
        >
          {TRACK_DETAILS.map(({ track, title, subtitle, Icon }) => {
            const test = IELTS_TESTS.find((item) => item.track === track);
            if (!test) return null;

            return (
              <button
                key={track}
                type="button"
                disabled
                aria-disabled="true"
                className="group flex min-h-44 w-full cursor-not-allowed pointer-events-none flex-col rounded-xl border border-border bg-surface p-5 text-left opacity-50"
              >
                <div className="flex items-start justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-background text-amber-300">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="rounded-full border border-border px-2.5 py-1 text-[11px] tabular-nums text-stone-400">
                    {test.timeLimits.totalMinutes} min
                  </span>
                </div>
                <h2 className="mt-4 font-semibold text-stone-100">{title}</h2>
                <p className="mt-1 text-sm leading-5 text-stone-400">{subtitle}</p>
              </button>
            );
          })}
        </section>
      </div>
    </main>
  );
}
