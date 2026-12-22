import assert from "node:assert/strict";
import test from "node:test";
import {
  hasFillInBlankTokens,
  getQuizQuestionPrompt,
  isFillInBlankAnswerCorrect,
  normalizeFillInBlankTokens,
  normalizeQuizQuestion,
  normalizeQuizQuestionType,
  parseFillInBlanks,
  parseFillInBlankResponses,
  serializeFillInBlankResponses,
} from "../lib/fill-in-blanks.ts";
import { stripTestDefinitionForStudent } from "../lib/tests/student-definition.ts";

test("normalizes imported fill-in questions with separate instructions and cloze text", () => {
  const question = normalizeQuizQuestion({
    id: "q1",
    type: "fill_in_the_blanks",
    question: "Complete the notes using words from the passage:",
    textWithBlanks: "The trip took place in [October].",
    acceptableAnswers: [["October"]],
    wordBank: ["October"],
    options: ["unused multiple-choice option"],
  }, "fallback");

  assert.equal(question?.type, "fill_in_the_blanks");
  assert.equal(question?.sectionHeader, "Complete the notes using words from the passage:");
  assert.equal(question?.prompt, "The trip took place in [October].");
  assert.deepEqual(question?.acceptableAnswers, [["October"]]);
  assert.deepEqual(question?.wordBank, ["October"]);
  assert.equal("options" in (question || {}), false);
});

test("normalizes singular question_type and maps alternate sentence and answer fields", () => {
  const question = normalizeQuizQuestion({
    question_type: "fill_in_the_blank",
    prompt: "Complete the sentence:",
    sentenceWithBlanks: "I met [Sara] yesterday.",
    answers: ["Sara"],
    word_bank: ["Sara", "Reza"],
  }, "fallback");

  assert.equal(question?.type, "fill_in_the_blanks");
  assert.equal(question?.sectionHeader, "Complete the sentence:");
  assert.equal(question?.prompt, "I met [Sara] yesterday.");
  assert.deepEqual(question?.acceptableAnswers, [["Sara"]]);
  assert.deepEqual(question?.wordBank, ["Sara", "Reza"]);
});

test("recognizes either explicit quiz-type field and prefers bracketed question text", () => {
  assert.equal(normalizeQuizQuestionType("multiple_choice", "fill_in_the_blanks"), "fill_in_the_blanks");
  assert.equal(normalizeQuizQuestionType("fill_in_the_blank"), "fill_in_the_blanks");
  assert.equal(getQuizQuestionPrompt({
    question: "Instructions: complete the sentence",
    prompt: "My sister lives in [Paris].",
  }), "My sister lives in [Paris].");
  assert.equal(getQuizQuestionPrompt({
    question: "Instructions: complete the sentence",
    prompt: "My sister lives in ________.",
  }), "My sister lives in ________.");
});

test("parses canonical and alternate blank tokens without matching ordinary dashes", () => {
  assert.deepEqual(
    parseFillInBlanks("A [steady] pace, ________ effort, ———— focus, and –– practice.")
      .map((blank) => blank.answer),
    ["steady", "", "", ""],
  );
  assert.deepEqual(parseFillInBlanks("well-known and a single — dash."), []);
  assert.equal(hasFillInBlankTokens("A _____ answer."), true);
  assert.equal(hasFillInBlankTokens("well-known"), false);
});

test("normalizes blank-only markers to canonical slots and uses available answer metadata", () => {
  assert.equal(normalizeFillInBlankTokens("The answer is ________."), "The answer is [blank].");
  assert.equal(
    normalizeFillInBlankTokens("The answer is ____.", ["steady"]),
    "The answer is [steady].",
  );
  assert.equal(
    normalizeFillInBlankTokens("I felt [steady] — —.", [], false),
    "I felt [blank] [blank].",
  );
  assert.deepEqual(parseFillInBlanks("I felt ____.", ["steady"]).map((blank) => blank.answer), ["steady"]);
  assert.deepEqual(parseFillInBlanks("An [blank] marker.", ["answer"]).map((blank) => blank.answer), ["answer"]);
  assert.equal(isFillInBlankAnswerCorrect(" STEADY ", ["steady"]), true);
});

test("serializes and restores answers for multi-blank test questions", () => {
  const serialized = serializeFillInBlankResponses(["steady", "calm"]);
  assert.equal(serialized, '["steady","calm"]');
  assert.deepEqual(parseFillInBlankResponses(serialized, 2), ["steady", "calm"]);
});

test("student test definitions do not expose answers embedded in fill-in-blank prompts", () => {
  const definition = {
    sections: [{
      groups: [{
        questions: [{
          id: "q1",
          type: "fill_in_the_blank",
          prompt: "Keep a [steady] pace and ______.",
          correctAnswer: "ignored",
        }],
      }],
    }],
  };
  const studentDefinition = stripTestDefinitionForStudent(definition);
  const question = studentDefinition.sections[0].groups[0].questions[0];
  assert.equal(question.prompt, "Keep a [blank] pace and [blank].");
  assert.equal(question.correctAnswer, undefined);
});
