import assert from "node:assert/strict";
import test from "node:test";
import { validateTestDefinition } from "../lib/tests/validation.ts";
import { isTestStudentEmail } from "../lib/tests/access.ts";

test("test-student allowlist trims whitespace and ignores case", () => {
  assert.equal(isTestStudentEmail("  AARASHVOSSOUGHI@GMAIL.COM "), true);
  assert.equal(isTestStudentEmail("someone@example.com"), false);
  assert.equal(isTestStudentEmail(null), false);
});

const validDefinition = {
  examFamily: "ielts",
  track: "full",
  title: "Sample practice",
  description: "A short sample test.",
  timeLimits: { totalMinutes: 20 },
  sections: [
    {
      id: "reading",
      skill: "reading",
      title: "Reading",
      groups: [
        {
          id: "group-one",
          title: "A short passage",
          instructions: "Read and answer.",
          passage: { title: "A park", body: "A short reading passage." },
          questions: [
            {
              id: "question-one",
              type: "multiple_choice",
              prompt: "Where is the park?",
              options: ["In the city", "At the coast"],
            },
          ],
        },
      ],
    },
  ],
};

test("validates and normalizes a complete test definition", () => {
  const result = validateTestDefinition(validDefinition);

  assert.equal(result.valid, true);
  if (!result.valid) return;
  assert.equal(result.definition.id, "draft-test");
  assert.equal(result.definition.sections[0].groups[0].questions.length, 1);
});

test("returns a useful path for malformed question groups", () => {
  const result = validateTestDefinition({
    ...validDefinition,
    sections: [
      {
        ...validDefinition.sections[0],
        groups: [
          {
            ...validDefinition.sections[0].groups[0],
            questions: [],
          },
        ],
      },
    ],
  });

  assert.equal(result.valid, false);
  if (result.valid) return;
  assert.ok(result.errors.some((message) => message.includes("questions must contain at least one question")));
});

test("rejects invalid tracks, time limits, and multiple-choice option counts", () => {
  const result = validateTestDefinition({
    ...validDefinition,
    track: "essay",
    timeLimits: { totalMinutes: 0 },
    sections: [
      {
        ...validDefinition.sections[0],
        groups: [
          {
            ...validDefinition.sections[0].groups[0],
            questions: [
              {
                ...validDefinition.sections[0].groups[0].questions[0],
                options: ["Only one"],
              },
            ],
          },
        ],
      },
    ],
  });

  assert.equal(result.valid, false);
  if (result.valid) return;
  assert.ok(result.errors.some((message) => message.startsWith("track must be")));
  assert.ok(result.errors.some((message) => message.includes("timeLimits.totalMinutes")));
  assert.ok(result.errors.some((message) => message.includes("at least two choices")));
});

test("requires numeric time limits rather than coercing text values", () => {
  const result = validateTestDefinition({
    ...validDefinition,
    timeLimits: { totalMinutes: "20" },
  });

  assert.equal(result.valid, false);
  if (result.valid) return;
  assert.ok(result.errors.some((message) => message.includes("timeLimits.totalMinutes")));
});
