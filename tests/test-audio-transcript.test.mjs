import assert from "node:assert/strict";
import test from "node:test";
import { stripTestDefinitionForStudent } from "../lib/tests/student-definition.ts";
import { IELTS_TESTS } from "../types/tests.ts";

test("student definitions release transcripts only after submission and never release answer keys", () => {
  const definition = structuredClone(IELTS_TESTS[0]);
  const group = definition.sections[0].groups[0];
  group.audioPrompt = {
    title: "Listening prompt",
    instructions: "Listen and answer.",
    transcript: "  The caller books a tour.  ",
  };
  group.questions[0].correctAnswer = "A guided day trip";

  const inProgress = stripTestDefinitionForStudent(definition);
  assert.equal(inProgress.sections[0].groups[0].audioPrompt?.transcript, undefined);
  assert.equal(inProgress.sections[0].groups[0].questions[0].correctAnswer, undefined);

  const submitted = stripTestDefinitionForStudent(definition, true);
  assert.equal(submitted.sections[0].groups[0].audioPrompt?.transcript, "  The caller books a tour.  ");
  assert.equal(submitted.sections[0].groups[0].questions[0].correctAnswer, undefined);
});
