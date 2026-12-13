import { redirect } from "next/navigation";
import { TestResults } from "@/components/tests/test-results";
import { getServerSessionUser } from "@/lib/server/session";
import { isTestStudentEmail } from "@/lib/tests/access";

export default async function TestResultsPage({
  params,
}: {
  params: Promise<{ attemptId: string }>;
}) {
  const user = await getServerSessionUser();
  if (!user || user.role !== "student" || !isTestStudentEmail(user.email)) redirect("/dashboard");
  const { attemptId } = await params;
  return <TestResults attemptId={attemptId} />;
}