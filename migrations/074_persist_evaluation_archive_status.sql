ALTER TABLE public.instructor_feedback
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_by uuid REFERENCES public.users(id) ON DELETE SET NULL;

UPDATE public.instructor_feedback
SET status = CASE WHEN is_published THEN 'published' ELSE 'pending' END
WHERE status IS NULL;

ALTER TABLE public.instructor_feedback
  ALTER COLUMN status SET DEFAULT 'pending',
  ALTER COLUMN status SET NOT NULL,
  DROP CONSTRAINT IF EXISTS instructor_feedback_status_check,
  ADD CONSTRAINT instructor_feedback_status_check
    CHECK (status IN ('pending', 'published', 'archived'));

ALTER TABLE public.instructor_test_evaluations
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  DROP CONSTRAINT IF EXISTS instructor_test_evaluations_status_check,
  ADD CONSTRAINT instructor_test_evaluations_status_check
    CHECK (status IN ('draft', 'published', 'archived'));

NOTIFY pgrst, 'reload schema';
