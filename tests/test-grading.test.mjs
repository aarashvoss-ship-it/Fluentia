import assert from "node:assert/strict";
import test from "node:test";
import { autoGradeTest, calculateTestScores } from "../lib/tests/grading.ts";

const definition = {
  id: "test-1",
  examFamily: "ielts",
  track: "full",
  title: "Sample test",
  description: "",
  timeLimits: { totalMinutes: 10 },
  sections: [{
    id: "reading",
    skill: "reading",
    title: "Reading",
    timeLimitMinutes: 10,
    groups: [{
      id: "group-1",
      title: "Questions",
      instructions: "Answer the questions.",
      matchingOptions: ["A", "B"],
      questions: [
        { id: "choice", type: "multiple_choice", prompt: "Choose.", options: ["A", "B"], correctAnswer: "B" },
        { id: "boolean", type: "true_false_not_given", prompt: "True?", correctAnswer: "True" },
        { id: "matching", type: "matching", prompt: "Match.", correctAnswer: "A" },
        { id: "blank", type: "fill_in_the_blank", prompt: "Fill.", correctAnswer: "New York" },
        { id: "short", type: "short_answer", prompt: "Short.", correctAnswer: "two words" },
        { id: "essay", type: "long_answer", prompt: "Explain.", correctAnswer: "ignored for auto-grading" },
        { id: "unkeyed", type: "short_answer", prompt: "No key." },
      ],
    }],
  }],
};

test("auto-grades keyed objective items with exact or normalized matching", () => {
  const scores = autoGradeTest(definition, {
    choice: "B",
    boolean: "True",
    matching: "A",
    blank: "  NEW   YORK ",
    short: "TWO words",
    essay: "A complete response.",
    unkeyed: "A response.",
  });

  for (const questionId of ["choice", "boolean", "matching", "blank", "short"]) {
    assert.equal(scores[questionId].isCorrect, true);
    assert.equal(scores[questionId].autoScore, 100);
  }
  assert.equal(scores.essay.manualRequired, true);
  assert.equal(scores.essay.autoScore, null);
  assert.equal(scores.unkeyed.manualRequired, true);
});

test("auto-grades inline single and multiple fill-in-blank responses", () => {
  const definitionWithBlanks = structuredClone(definition);
  definitionWithBlanks.sections[0].groups[0].questions.push(
    {
      id: "inline-blank",
      type: "fill_in_the_blank",
      prompt: "Keep a [steady] pace and remain [calm].",
    },
    {
      id: "placeholder-blank",
      type: "fill_in_the_blank",
      prompt: "Keep a ______ pace.",
      correctAnswer: "steady",
    },
  );
  const scores = autoGradeTest(definitionWithBlanks, {
    "inline-blank": '["STEADY","calm"]',
    "placeholder-blank": "STEADY",
  });

  assert.equal(scores["inline-blank"].isCorrect, true);
  assert.equal(scores["inline-blank"].autoGraded, true);
  assert.equal(scores["inline-blank"].correctAnswer, "steady / calm");
  assert.equal(scores["placeholder-blank"].isCorrect, true);
});

test("manual items block completion until scored and contribute to section totals", () => {
  const scores = autoGradeTest(definition, { choice: "A" });
  let totals = calculateTestScores(scores);
  assert.equal(totals.complete, false);
  assert.equal(totals.autoScore, 0);

  scores.essay.manualScore = 75;
  scores.unkeyed.manualScore = 80;
  totals = calculateTestScores(scores);
  assert.equal(totals.complete, true);
  assert.equal(totals.manualScore, 155);
  assert.equal(totals.totalScore, 155);
  assert.equal(totals.maxScore, 700);
  assert.equal(totals.sectionScores.reading.percentage, 22.14);
});