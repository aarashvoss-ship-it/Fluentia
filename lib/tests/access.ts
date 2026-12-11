export const TEST_STUDENT_EMAIL = "aarashvossoughi@gmail.com";

export function isTestStudentEmail(email?: string | null) {
  return email?.trim().toLowerCase() === TEST_STUDENT_EMAIL;
}
