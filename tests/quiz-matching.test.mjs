import assert from "node:assert/strict";
import test from "node:test";
import { formatMatchingAnswer } from "../lib/quiz-matching.ts";

const pairs = [
  { left: "be really into ...", right: "Enjoy a lot" },
  { left: "what I enjoy most is ...", right: "Favorite part" },
];

test("formats matching selection arrays as labeled pair rows", () => {
  assert.equal(
    formatMatchingAnswer(JSON.stringify(["Enjoy a lot", "Favorite part"]), pairs),
    "be really into ... -> Enjoy a lot\nwhat I enjoy most is ... -> Favorite part",
  );
});

test("formats object-shaped matching answers by prompt label", () => {
  assert.equal(
    formatMatchingAnswer(JSON.stringify({ "be really into ...": "Enjoy a lot" }), pairs),
    "be really into ... -> Enjoy a lot\nwhat I enjoy most is ... -> Not matched",
  );
});
