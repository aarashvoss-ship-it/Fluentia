CREATE TABLE IF NOT EXISTS public.instructor_test_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id uuid NOT NULL REFERENCES public.instructor_tests(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted')),
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  definition_snapshot jsonb NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'in_progress' AND submitted_at IS NULL) OR (status = 'submitted' AND submitted_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS instructor_test_attempts_test_student_started_idx
  ON public.instructor_test_attempts (test_id, student_id, started_at DESC);

CREATE INDEX IF NOT EXISTS instructor_test_attempts_student_submitted_idx
  ON public.instructor_test_attempts (student_id, submitted_at DESC);