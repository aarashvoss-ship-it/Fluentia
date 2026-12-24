CREATE TABLE IF NOT EXISTS public.lesson_test_links (
  lesson_id uuid NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  test_id uuid NOT NULL REFERENCES public.instructor_tests(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lesson_id, test_id)
);

CREATE INDEX IF NOT EXISTS lesson_test_links_test_lesson_idx
  ON public.lesson_test_links(test_id, lesson_id);

ALTER TABLE public.lesson_test_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Instructors manage lesson test links" ON public.lesson_test_links;
CREATE POLICY "Instructors manage lesson test links"
  ON public.lesson_test_links
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.lessons AS lesson
      JOIN public.instructor_tests AS test ON test.id = lesson_test_links.test_id
      WHERE lesson.id = lesson_test_links.lesson_id
        AND lesson.instructor_id = auth.uid()
        AND test.created_by = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.lessons AS lesson
      JOIN public.instructor_tests AS test ON test.id = lesson_test_links.test_id
      WHERE lesson.id = lesson_test_links.lesson_id
        AND lesson.instructor_id = auth.uid()
        AND test.created_by = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Students read lesson test links" ON public.lesson_test_links;
CREATE POLICY "Students read lesson test links"
  ON public.lesson_test_links
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.lessons AS lesson
      WHERE lesson.id = lesson_test_links.lesson_id
        AND (lesson.status = 'published' OR lesson.is_published IS TRUE)
        AND (
          lesson.student_id = auth.uid()
          OR lesson.assigned_all_students IS TRUE
          OR EXISTS (
            SELECT 1
            FROM public.lesson_assignments AS assignment
            WHERE assignment.lesson_id = lesson.id
              AND assignment.student_id = auth.uid()
              AND assignment.status = 'assigned'
          )
        )
    )
  );
