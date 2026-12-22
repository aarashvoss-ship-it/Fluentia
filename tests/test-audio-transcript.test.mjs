import assert from "node:assert/strict";
import test from "node:test";
import { serializeTestDefinition } from "../lib/builder-json-export.ts";
import { mergeMissingTestAudioUrls, stripTestDefinitionForStudent } from "../lib/tests/student-definition.ts";
import { IELTS_TESTS } from "../types/tests.ts";

test("student definitions expose examiner transcripts while withholding listening transcripts and answer keys", () => {
  const definition = structuredClone(IELTS_TESTS[0]);
  const group = definition.sections[0].groups[0];
  group.audioPrompt = {
    title: "Listening prompt",
    instructions: "Listen and answer.",
    transcript: "  The caller books a tour.  ",
  };
  group.questions[0].audioPrompt = {
    title: "Examiner prompt",
    instructions: "Listen, then answer.",
    transcript: "  Describe a memorable journey.  ",
  };
  group.questions[0].correctAnswer = "A guided day trip";

  const inProgress = stripTestDefinitionForStudent(definition);
  assert.equal(inProgress.sections[0].groups[0].audioPrompt?.transcript, undefined);
  assert.equal(
    inProgress.sections[0].groups[0].questions[0].audioPrompt?.transcript,
    "  Describe a memorable journey.  ",
  );
  assert.equal(inProgress.sections[0].groups[0].questions[0].correctAnswer, undefined);

  const submitted = stripTestDefinitionForStudent(definition, true);
  assert.equal(submitted.sections[0].groups[0].audioPrompt?.transcript, "  The caller books a tour.  ");
  assert.equal(submitted.sections[0].groups[0].questions[0].correctAnswer, undefined);

  const lockedDefinition = structuredClone(definition);
  lockedDefinition.sections[0].groups[0].questions[0].audioPrompt.allowStudentTranscript = false;
  for (const studentDefinition of [
    stripTestDefinitionForStudent(lockedDefinition),
    stripTestDefinitionForStudent(lockedDefinition, true),
  ]) {
    assert.equal(
      studentDefinition.sections[0].groups[0].questions[0].audioPrompt.transcript,
      undefined,
    );
    assert.equal(
      studentDefinition.sections[0].groups[0].questions[0].audioPrompt.allowStudentTranscript,
      false,
    );
  }
});

test("test JSON export retains the transcript permission setting", () => {
  const definition = structuredClone(IELTS_TESTS[0]);
  const question = definition.sections[0].groups[0].questions[0];
  question.audioPrompt = {
    title: "Examiner prompt",
    instructions: "Listen, then answer.",
    transcript: "Describe a memorable journey.",
    allowStudentTranscript: false,
  };

  const exported = serializeTestDefinition(definition);
  assert.equal(
    exported.sections[0].groups[0].questions[0].audioPrompt.allowStudentTranscript,
    false,
  );
});

test("resumed student definitions receive newly added audio URLs without replacing their snapshot content", () => {
  const snapshot = structuredClone(IELTS_TESTS[0]);
  const latest = structuredClone(IELTS_TESTS[0]);
  const snapshotGroup = snapshot.sections[0].groups[0];
  const latestGroup = latest.sections[0].groups[0];
  snapshotGroup.title = "Original group title";
  snapshotGroup.audioPrompt = {
    title: "Original audio title",
    instructions: "Original instructions.",
  };
  latestGroup.audioPrompt = {
    title: "Latest audio title",
    instructions: "Latest instructions.",
    audioUrl: " https://example.test/listening.mp3 ",
  };

  const merged = mergeMissingTestAudioUrls(snapshot, latest);
  const mergedPrompt = merged.sections[0].groups[0].audioPrompt;

  assert.equal(merged.sections[0].groups[0].title, "Original group title");
  assert.equal(mergedPrompt?.title, "Original audio title");
  assert.equal(mergedPrompt?.instructions, "Original instructions.");
  assert.equal(mergedPrompt?.audioUrl, "https://example.test/listening.mp3");
});

test("resumed student definitions keep snapshot audio URLs and backfill question audio URLs", () => {
  const snapshot = structuredClone(IELTS_TESTS[0]);
  const latest = structuredClone(IELTS_TESTS[0]);
  const snapshotQuestion = snapshot.sections[0].groups[0].questions[0];
  const latestQuestion = latest.sections[0].groups[0].questions[0];
  snapshotQuestion.audioPrompt = {
    title: "Original examiner audio",
    instructions: "Original examiner instructions.",
    audioUrl: "https://example.test/original.mp3",
  };
  latestQuestion.audioPrompt = {
    title: "Updated examiner audio",
    instructions: "Updated examiner instructions.",
    audioUrl: "https://example.test/updated.mp3",
  };
  latestQuestion.audioUrl = "https://example.test/question.mp3";

  const merged = mergeMissingTestAudioUrls(snapshot, latest);
  const mergedQuestion = merged.sections[0].groups[0].questions[0];

  assert.equal(mergedQuestion.audioPrompt?.audioUrl, "https://example.test/original.mp3");
  assert.equal(mergedQuestion.audioPrompt?.title, "Original examiner audio");
  assert.equal(mergedQuestion.audioUrl, "https://example.test/question.mp3");
});
