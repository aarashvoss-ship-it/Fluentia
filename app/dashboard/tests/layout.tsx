import { redirect } from "next/navigation";
import { getServerSessionUser } from "@/lib/server/session";
import { isTestStudentEmail } from "@/lib/tests/access";

export default async function TestsLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getServerSessionUser();

  if (!user || user.role !== "student" || !isTestStudentEmail(user.email)) {
    redirect("/dashboard");
  }

  return children;
}
