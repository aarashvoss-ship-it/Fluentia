import { redirect } from "next/navigation";
import { getServerSessionUser } from "@/lib/server/session";

export default async function TestsLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getServerSessionUser();

  if (!user || user.role !== "student") {
    redirect("/dashboard");
  }

  return children;
}
