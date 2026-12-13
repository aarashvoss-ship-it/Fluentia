import { getPostgresPool, initializeDatabase } from "@/lib/db";
import { getServerSessionUser } from "@/lib/server/session";

export async function getInstructorTestsContext() {
  const user = await getServerSessionUser();
  if (!user) {
    return { ok: false as const, status: 401, message: "Sign in to manage tests." };
  }
  if (user.role !== "instructor" && user.role !== "admin") {
    return { ok: false as const, status: 403, message: "Only instructors can manage tests." };
  }
  try {
    await initializeDatabase();
    return { ok: true as const, pool: getPostgresPool(), userId: user.id, isAdmin: user.role === "admin" };
  } catch {
    return { ok: false as const, status: 503, message: "Test data is temporarily unavailable." };
  }
}
