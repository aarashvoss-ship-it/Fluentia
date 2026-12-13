import { notFound, redirect } from "next/navigation";
import { TestRunner } from "@/components/tests/test-runner";
import { getServerSessionUser } from "@/lib/server/session";
import { getAssignedTestForStudent } from "@/lib/tests/assignments";
import { isTestStudentEmail } from "@/lib/tests/access";

export default async function AssignedTestPage({
  params,
}: {
  params: Promise<{ testId: string }>;
}) {
  const user = await getServerSessionUser();
  if (!user || user.role !== "student" || !isTestStudentEmail(user.email)) {
    redirect("/dashboard");
  }
  const { testId } = await params;
  const test = await getAssignedTestForStudent(testId, user.id);
  if (!test) notFound();

  return <TestRunner test={test} persistAttempts />;
}
