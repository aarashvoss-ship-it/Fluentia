import { notFound } from "next/navigation";
import { TestRunner } from "@/components/tests/test-runner";
import { IELTS_TESTS } from "@/types/tests";

export default async function IeltsTestRunnerPage({
  params,
}: {
  params: Promise<{ track: string }>;
}) {
  const { track } = await params;
  const test = IELTS_TESTS.find((item) => item.track === track);

  if (!test) notFound();

  return <TestRunner test={test} />;
}
