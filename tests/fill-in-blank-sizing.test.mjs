import assert from "node:assert/strict";
import test from "node:test";
import { getFillBlankWidthCh } from "../lib/fill-in-blanks.ts";

test("keeps short answers compact and provides a minimum blank width", () => {
  assert.equal(getFillBlankWidthCh({
    currentValue: "",
    expectedAnswers: ["go"],
    placeholder: "Answer",
    wordBank: [],
    blankCount: 1,
  }), 8);
});

test("sizes for the longest expected answer or current student value", () => {
  const phrase = "weekly schedule usually revolves around";
  assert.equal(getFillBlankWidthCh({
    currentValue: "",
    expectedAnswers: [phrase],
    placeholder: "Answer",
    wordBank: [],
    blankCount: 1,
  }), Array.from(phrase).length + 2);
  assert.equal(getFillBlankWidthCh({
    currentValue: "a much longer typed phrase",
    expectedAnswers: ["go"],
    placeholder: "Answer",
    wordBank: [],
    blankCount: 1,
  }), Array.from("a much longer typed phrase").length + 2);
});

test("uses relevant word-bank items without sizing every blank to unrelated choices", () => {
  assert.equal(getFillBlankWidthCh({
    currentValue: "",
    expectedAnswers: ["go"],
    placeholder: "Answer",
    wordBank: ["go", "a very long unrelated distractor"],
    blankCount: 2,
  }), 8);
  assert.equal(getFillBlankWidthCh({
    currentValue: "",
    expectedAnswers: ["go"],
    placeholder: "Answer",
    wordBank: ["a much longer matching choice"],
    blankCount: 1,
  }), Array.from("a much longer matching choice").length + 2);
});
