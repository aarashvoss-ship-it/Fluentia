ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_credit_balance_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_credit_balance_check
  CHECK (credit_balance <= credit_limit);

ALTER TABLE public.student_credit_ledger
  DROP CONSTRAINT IF EXISTS student_credit_ledger_balance_after_check;
