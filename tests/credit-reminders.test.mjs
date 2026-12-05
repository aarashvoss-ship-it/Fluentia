import assert from "node:assert/strict";
import test from "node:test";
import { getCreditReminderTier } from "../lib/credit-reminders.ts";

test("uses progressive percentage thresholds with exact boundaries", () => {
  assert.equal(getCreditReminderTier(50, 100), null);
  assert.equal(getCreditReminderTier(49.99, 100), "heads-up");
  assert.equal(getCreditReminderTier(25, 100), "heads-up");
  assert.equal(getCreditReminderTier(24.99, 100), "low");
  assert.equal(getCreditReminderTier(10, 100), "low");
  assert.equal(getCreditReminderTier(9.99, 100), "critical");
});

test("scales thresholds for non-100 credit limits and handles depleted balances", () => {
  assert.equal(getCreditReminderTier(100, 200), null);
  assert.equal(getCreditReminderTier(99, 200), "heads-up");
  assert.equal(getCreditReminderTier(49, 200), "low");
  assert.equal(getCreditReminderTier(19, 200), "critical");
  assert.equal(getCreditReminderTier(0, 100), "critical");
});

test("does not show reminders when credit data is missing or invalid", () => {
  assert.equal(getCreditReminderTier(undefined, 100), null);
  assert.equal(getCreditReminderTier(10, undefined), null);
  assert.equal(getCreditReminderTier(10, 0), null);
  assert.equal(getCreditReminderTier(Number.NaN, 100), null);
});
