import assert from "node:assert/strict";
import test from "node:test";
import { validateTestDefinition } from "../lib/tests/validation.ts";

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
      timeLimitMinutes: 20,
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
  assert.equal(result.definition.freezeOnTimeExpiry, false);
  assert.equal(result.definition.trackingMode, "active_tab");
  assert.equal(result.definition.expiryBehavior, "overtime");
  assert.equal(result.definition.overtimeCapRatio, 1 / 3);
  assert.equal(result.definition.clampOvertimeAtCap, true);
  assert.equal(result.definition.sections[0].groups[0].questions.length, 1);
});

test("validates the optional freeze-on-expiry setting", () => {
  const enabled = validateTestDefinition({
    ...validDefinition,
    freezeOnTimeExpiry: true,
  });
  assert.equal(enabled.valid, true);
  if (enabled.valid) {
    assert.equal(enabled.definition.freezeOnTimeExpiry, true);
    assert.equal(enabled.definition.expiryBehavior, "freeze");
  }

  const invalid = validateTestDefinition({
    ...validDefinition,
    freezeOnTimeExpiry: "true",
  });
  assert.equal(invalid.valid, false);
  if (!invalid.valid) {
    assert.ok(invalid.errors.some((message) => message.includes("freezeOnTimeExpiry must be a boolean")));
  }
});

test("validates timer behavior and keeps the legacy freeze flag mapped", () => {
  const configured = validateTestDefinition({
    ...validDefinition,
    trackingMode: "wall_clock",
    expiryBehavior: "auto_submit",
    overtimeCapRatio: 0.25,
    clampOvertimeAtCap: false,
    softExpiryMessage: "Please finish your response.",
  });
  assert.equal(configured.valid, true);
  if (configured.valid) {
    assert.equal(configured.definition.freezeOnTimeExpiry, false);
    assert.equal(configured.definition.trackingMode, "wall_clock");
    assert.equal(configured.definition.expiryBehavior, "auto_submit");
    assert.equal(configured.definition.overtimeCapRatio, 0.25);
    assert.equal(configured.definition.clampOvertimeAtCap, false);
    assert.equal(configured.definition.softExpiryMessage, "Please finish your response.");
  }

  const invalid = validateTestDefinition({
    ...validDefinition,
    trackingMode: "whenever",
    expiryBehavior: "lockout",
    overtimeCapRatio: 2,
  });
  assert.equal(invalid.valid, false);
});

test("preserves extra metadata and empty or manual audio URLs", () => {
  const definition = {
    ...validDefinition,
    passingScore: 70,
    sections: [
      {
        ...validDefinition.sections[0],
        deliveryMode: "timed",
        groups: [
          {
            ...validDefinition.sections[0].groups[0],
            groupMetadata: "preserved",
            audioPrompt: {
              title: "Listening prompt",
              instructions: "Listen carefully.",
              audioUrl: "",
            },
            questions: [
              {
                ...validDefinition.sections[0].groups[0].questions[0],
                responseMode: "spoken",
                audioPrompt: {
                  title: "Examiner prompt",
                  instructions: "Listen to the examiner.",
                  audioUrl: "https://example.test/question.mp3",
                  transcript: "Please describe the photograph.",
                  allowStudentTranscript: false,
                },
              },
            ],
          },
        ],
      },
    ],
  };
  const result = validateTestDefinition(definition);

  assert.equal(result.valid, true);
  if (!result.valid) return;
  assert.equal(result.definition.passingScore, 70);
  assert.equal(result.definition.sections[0].deliveryMode, "timed");
  assert.equal(result.definition.sections[0].groups[0].groupMetadata, "preserved");
  assert.equal(result.definition.sections[0].groups[0].audioPrompt?.audioUrl, "");
  assert.equal(result.definition.sections[0].groups[0].questions[0].responseMode, "spoken");
  assert.deepEqual(
    result.definition.sections[0].groups[0].questions[0].audioPrompt,
    {
      title: "Examiner prompt",
      instructions: "Listen to the examiner.",
      audioUrl: "https://example.test/question.mp3",
      transcript: "Please describe the photograph.",
      allowStudentTranscript: false,
    },
  );

  const invalidTranscriptSetting = structuredClone(definition);
  invalidTranscriptSetting.sections[0].groups[0].questions[0].audioPrompt.allowStudentTranscript = "false";
  const invalidResult = validateTestDefinition(invalidTranscriptSetting);
  assert.equal(invalidResult.valid, false);
  if (!invalidResult.valid) {
    assert.ok(invalidResult.errors.some((message) =>
      message.includes("audioPrompt.allowStudentTranscript must be a boolean"),
    ));
  }
});

test("requires a positive integer time limit for every section", () => {
  const missing = validateTestDefinition({
    ...validDefinition,
    sections: [
      {
        ...validDefinition.sections[0],
        timeLimitMinutes: undefined,
      },
    ],
  });
  assert.equal(missing.valid, false);
  if (!missing.valid) {
    assert.ok(missing.errors.some((message) => message.includes("sections[0].timeLimitMinutes")));
  }

  const invalid = validateTestDefinition({
    ...validDefinition,
    sections: [
      {
        ...validDefinition.sections[0],
        timeLimitMinutes: 0,
      },
    ],
  });

  assert.equal(invalid.valid, false);
  if (!invalid.valid) {
    assert.ok(invalid.errors.some((message) => message.includes("sections[0].timeLimitMinutes")));
  }
});

test("preserves optional section and group icons and rich text in test definitions", () => {
  const definition = {
    ...validDefinition,
    sections: [
      {
        ...validDefinition.sections[0],
        icon: "BookOpen",
        groups: [
          {
            ...validDefinition.sections[0].groups[0],
            icon: "Headphones",
            passage: { title: "A park", body: "<p><strong>A short passage.</strong></p>" },
            questions: [
              {
                ...validDefinition.sections[0].groups[0].questions[0],
                prompt: "<p>Where is the <em>park</em>?</p>",
              },
            ],
          },
        ],
      },
    ],
  };
  const result = validateTestDefinition(definition);

  assert.equal(result.valid, true);
  if (!result.valid) return;
  assert.equal(result.definition.sections[0].icon, "BookOpen");
  assert.equal(result.definition.sections[0].groups[0].icon, "Headphones");
  assert.equal(result.definition.sections[0].groups[0].passage?.body, "<p><strong>A short passage.</strong></p>");
  assert.equal(result.definition.sections[0].groups[0].questions[0].prompt, "<p>Where is the <em>park</em>?</p>");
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
