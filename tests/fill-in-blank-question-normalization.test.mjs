import assert from "node:assert/strict";
import test from "node:test";
import {
  getQuizQuestionPrompt,
  normalizeQuizQuestion,
  normalizeQuizQuestionType,
} from "../lib/fill-in-blanks.ts";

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
});
