export type CreditReminderTier = "heads-up" | "low" | "critical";

export const NEGATIVE_CREDIT_BALANCE_NOTICE = "Your credit balance is currently negative. You still have full access to all your lessons, modules, and learning content, but assignment submissions, performance evaluations, and instructor feedback are temporarily paused. Please reach out to your instructor to top up your credits.";

export function getCreditReminderTier(
  creditBalance: number | null | undefined,
  creditLimit: number | null | undefined,
): CreditReminderTier | null {
  if (
    typeof creditBalance !== "number"
    || !Number.isFinite(creditBalance)
    || typeof creditLimit !== "number"
    || !Number.isFinite(creditLimit)
    || creditLimit <= 0
  ) {
    return null;
  }

  const remainingPercent = Math.max(0, Math.min(creditBalance, creditLimit)) / creditLimit * 100;
  if (remainingPercent < 10) return "critical";
  if (remainingPercent < 25) return "low";
  if (remainingPercent < 50) return "heads-up";
  return null;
}
