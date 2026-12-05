export type CreditReminderTier = "heads-up" | "low" | "critical";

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
