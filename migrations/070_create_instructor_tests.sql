CREATE TABLE IF NOT EXISTS public.instructor_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  exam_family text NOT NULL,
  track text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
  definition jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS instructor_tests_created_by_updated_at_idx
  ON public.instructor_tests (created_by, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.instructor_test_assignments (
  test_id uuid NOT NULL REFERENCES public.instructor_tests(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  assigned_by uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (test_id, student_id)
);

CREATE INDEX IF NOT EXISTS instructor_test_assignments_student_id_idx
  ON public.instructor_test_assignments (student_id, test_id);
