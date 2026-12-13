ALTER TABLE public.instructor_test_attempts
  ADD COLUMN IF NOT EXISTS runner_state jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.instructor_test_evaluations (
  attempt_id uuid PRIMARY KEY REFERENCES public.instructor_test_attempts(id) ON DELETE CASCADE,
  test_id uuid NOT NULL REFERENCES public.instructor_tests(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  question_scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  section_scores jsonb NOT NULL DEFAULT '{}'::jsonb,
  auto_score numeric NOT NULL DEFAULT 0,
  manual_score numeric NOT NULL DEFAULT 0,
  total_score numeric NOT NULL DEFAULT 0,
  max_score numeric NOT NULL DEFAULT 0,
  overall_feedback text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  evaluated_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS instructor_test_evaluations_test_student_idx
  ON public.instructor_test_evaluations (test_id, student_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS instructor_test_evaluations_status_idx
  ON public.instructor_test_evaluations (status, updated_at DESC);