import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCanonicalTasksFromLessonV2,
  groupCanonicalTasksByStage,
  resolveCanonicalResponse,
} from "../lib/evaluation-contract-mapper.ts";
import { formatMatchingAnswer, formatMatchingSelections } from "../lib/quiz-matching.ts";

function question(id, taskId = id) {
  return { id, taskId, type: "multiple_choice", prompt: `Prompt for ${id}` };
}

function lookup(tasks, taskId, answers) {
  const task = tasks.find((candidate) => candidate.taskId === taskId);
  assert.ok(task);
  return resolveCanonicalResponse(answers, task.taskId, {
    stageId: task.stageId,
    taskType: task.taskType,
    submissionKeys: task.submissionKeys,
    tasks,
  });
}

test("resolves student quiz selections by question ID when the v2 task uses its quiz block ID", () => {
  const tasks = buildCanonicalTasksFromLessonV2({
    contractVersion: 2,
    content: {
      lesson: {
        blocks: [{
          id: "p1m12-les-quiz-1",
          type: "quiz",
          questions: [question("p1m12-les-q1", "canonical-lesson-task")],
        }],
      },
    },
  });

  assert.equal(
    lookup(tasks, "canonical-lesson-task", {
      quizSelections: { "p1m12-les-q1": "C" },
    })?.text,
    "C",
  );
  assert.equal(
    lookup(tasks, "canonical-lesson-task", {
      taskResponses: { "p1m12-les-quiz-1": "B" },
    })?.text,
    "B",
  );
});

test("keeps taskless canonical stages in stable stage order", () => {
  const tasks = buildCanonicalTasksFromLessonV2({
    contractVersion: 2,
    content: {
      lesson: { questions: [question("lesson-q1")] },
      reading: { questions: [question("reading-q1")] },
      writing: { blocks: [{ id: "writing-task", type: "writing", prompt: "Write." }] },
    },
  });

  const stages = groupCanonicalTasksByStage(tasks);
  assert.deepEqual(
    stages.map(({ id }) => id),
    ["warm_up", "lesson", "listening", "reading", "writing", "speaking"],
  );
  assert.deepEqual(stages.find(({ id }) => id === "listening")?.tasks, []);
  assert.equal(stages.find(({ id }) => id === "reading")?.tasks[0]?.taskId, "reading-q1");
});

test("resolves stage-scoped answers while rejecting ambiguous flat IDs across stages", () => {
  const tasks = buildCanonicalTasksFromLessonV2({
    contractVersion: 2,
    content: {
      warm_up: { blocks: [{ id: "shared-q1", type: "question", prompt: "Warm-up prompt" }] },
      lesson: { blocks: [{ id: "shared-q1", type: "question", prompt: "Lesson prompt" }] },
    },
  });

  assert.equal(
    lookup(tasks, "shared-q1", { quizSelections: { "shared-q1": "ambiguous" } }),
    undefined,
  );
  assert.equal(
    lookup(tasks, "shared-q1", {
      taskResponses: {
        warm_up: { "shared-q1": "Warm-up answer" },
        lesson: { "shared-q1": "Lesson answer" },
      },
    })?.text,
    "Warm-up answer",
  );
  assert.equal(
    lookup(tasks, "shared-q1", {
      blockResponses: { "warmup:shared-q1": "Scoped warm-up answer" },
    })?.text,
    "Scoped warm-up answer",
  );
  assert.equal(
    resolveCanonicalResponse(
      {
        taskResponses: {
          warm_up: { "shared-q1": "Warm-up answer" },
          lesson: { "shared-q1": "Lesson answer" },
        },
      },
      "shared-q1",
      {
        stageId: "lesson",
        tasks: tasks.filter((task) => task.stageId === "lesson"),
      },
    )?.text,
    "Lesson answer",
  );
});

test("resolves legacy block responses and canonical taskResponses", () => {
  const tasks = buildCanonicalTasksFromLessonV2({
    contractVersion: 2,
    content: {
      warm_up: { blocks: [{ id: "p1m12-wu-q1", type: "question", prompt: "Warm-up prompt" }] },
    },
  });

  assert.equal(
    lookup(tasks, "p1m12-wu-q1", {
      blockResponses: { "p1m12-wu-q1": "Written response" },
    })?.text,
    "Written response",
  );
  assert.equal(
    lookup(tasks, "p1m12-wu-q1", {
      taskResponses: { "p1m12-wu-q1": { text: "Canonical response" } },
    })?.text,
    "Canonical response",
  );
});

test("does not assign one shared quiz-block response to multiple question tasks", () => {
  const tasks = buildCanonicalTasksFromLessonV2({
    contractVersion: 2,
    content: {
      lesson: {
        blocks: [{
          id: "lesson-quiz",
          type: "quiz",
          questions: [question("q1"), question("q2")],
        }],
      },
    },
  });
  const answers = { quizSelections: { "lesson-quiz": "A" } };

  assert.equal(lookup(tasks, "q1", answers), undefined);
  assert.equal(lookup(tasks, "q2", answers), undefined);
});

test("resolves keyed and dedicated writing responses without broadcasting one essay to multiple tasks", () => {
  const tasks = buildCanonicalTasksFromLessonV2({
    contractVersion: 2,
    content: {
      writing: {
        blocks: [
          { id: "p1m12-wrt-task-1", type: "writing", prompt: "Write an essay." },
          { id: "p1m12-wrt-task-2", type: "writing", prompt: "Write another essay." },
        ],
      },
    },
  });
  const firstTask = tasks[0];
  assert.ok(firstTask);

  assert.equal(
    lookup(tasks, "p1m12-wrt-task-1", {
      writing_responses: { "p1m12-wrt-task-1": "Keyed writing response" },
    })?.text,
    "Keyed writing response",
  );
  assert.equal(
    resolveCanonicalResponse(
      { essayText: "A dedicated essay response" },
      firstTask.taskId,
      {
        stageId: firstTask.stageId,
        taskType: firstTask.taskType,
        submissionKeys: firstTask.submissionKeys,
        tasks,
      },
    ),
    undefined,
  );
  assert.equal(
    lookup([firstTask], firstTask.taskId, { writingText: "Dedicated writing response" })?.text,
    "Dedicated writing response",
  );
  assert.equal(
    lookup([firstTask], firstTask.taskId, { essayText: "Dedicated essay response" })?.text,
    "Dedicated essay response",
  );
});

test("classifies open-ended question blocks as non-auto-checked short answers", () => {
  const tasks = buildCanonicalTasksFromLessonV2({
    contractVersion: 2,
    content: {
      warm_up: {
        blocks: [{
          id: "p1m12-wu-q1",
          type: "question",
          prompt: "Explain your answer.",
          sample_answer: "A detailed explanatory response.",
        }],
      },
    },
  });

  assert.equal(tasks[0]?.taskType, "short_answer");
  assert.equal(tasks[0]?.evaluationMode, "rubric");
  assert.equal(tasks[0]?.modelAnswer, "A detailed explanatory response.");
});

test("normalizes matching response arrays and derives a readable model answer from pairs", () => {
  const tasks = buildCanonicalTasksFromLessonV2({
    contractVersion: 2,
    content: {
      reading: {
        blocks: [{
          id: "matching-quiz",
          type: "quiz",
          questions: [{
            id: "p1m12-read-q5",
            prompt: "Match each phrase.",
            pairs: [
              { left: "although", right: "contrast" },
              { left: "because", right: "reason" },
            ],
          }],
        }],
      },
    },
  });
  const task = tasks[0];
  assert.ok(task);
  const response = resolveCanonicalResponse(
    { quizSelections: { "p1m12-read-q5": JSON.stringify(["contrast", "reason"]) } },
    task.taskId,
    {
      stageId: task.stageId,
      taskType: task.taskType,
      submissionKeys: task.submissionKeys,
      tasks,
    },
  );

  assert.deepEqual(task.matchingPairs, [
    { left: "although", right: "contrast" },
    { left: "because", right: "reason" },
  ]);
  assert.equal(
    formatMatchingAnswer(response?.text, task.matchingPairs),
    formatMatchingSelections(["contrast", "reason"], task.matchingPairs),
  );
  assert.equal(
    formatMatchingSelections(task.matchingPairs.map((pair) => pair.right), task.matchingPairs),
    "although -> contrast\nbecause -> reason",
  );
  assert.deepEqual(
    resolveCanonicalResponse(
      { taskResponses: { "p1m12-read-q5": [{ left: "although", right: "contrast" }] } },
      task.taskId,
      {
        stageId: task.stageId,
        taskType: task.taskType,
        submissionKeys: task.submissionKeys,
        tasks,
      },
    )?.pairs,
    [{ left: "although", right: "contrast" }],
  );
});

test("resolves speaking recordings stored by stage, task alias, and response-record arrays", () => {
  const tasks = buildCanonicalTasksFromLessonV2({
    contractVersion: 2,
    content: {
      speaking: {
        blocks: [{
          id: "p1m12-spk-voice-1",
          type: "audio",
          allowStudentVoiceResponse: true,
        }],
      },
    },
  });
  const task = tasks[0];
  assert.ok(task);

  const lookupAudio = (answers) => resolveCanonicalResponse(answers, task.taskId, {
    stageId: task.stageId,
    taskType: task.taskType,
    submissionKeys: task.submissionKeys,
    tasks,
  });

  assert.equal(task.taskType, "speaking_voice");
  assert.deepEqual(
    lookupAudio({ audioUploads: { speaking: "https://example.test/student-speaking.mp3" } })?.audioUrls,
    ["https://example.test/student-speaking.mp3"],
  );
  assert.deepEqual(
    lookupAudio({
      taskResponses: {
        speaking: {
          "p1m12-spk-voice-1": { audioUrl: "https://example.test/stage-speaking.mp3" },
        },
      },
    })?.audioUrls,
    ["https://example.test/stage-speaking.mp3"],
  );
  assert.deepEqual(
    lookupAudio({
      voiceResponses: {
        "p1m12-spk-voice-1": { recording_url: "https://example.test/voice-response.mp3" },
      },
    })?.audioUrls,
    ["https://example.test/voice-response.mp3"],
  );
  assert.deepEqual(
    lookupAudio({
      audioResponses: {
        "p1m12-spk-voice-1": { url: "https://example.test/audio-response.mp3" },
      },
    })?.audioUrls,
    ["https://example.test/audio-response.mp3"],
  );
  assert.deepEqual(
    lookupAudio({
      recordings: [{
        taskId: "p1m12-spk-voice-1",
        stageId: "speaking",
        recording_url: "blob:https://example.test/voice-recording",
      }],
    })?.audioUrls,
    ["blob:https://example.test/voice-recording"],
  );

  const multipleVoiceTasks = buildCanonicalTasksFromLessonV2({
    contractVersion: 2,
    content: {
      speaking: {
        blocks: [
          { id: "voice-task-1", type: "audio", allowStudentVoiceResponse: true },
          { id: "voice-task-2", type: "audio", allowStudentVoiceResponse: true },
        ],
      },
    },
  });
  for (const voiceTask of multipleVoiceTasks) {
    assert.equal(
      resolveCanonicalResponse(
        { audioUploads: { speaking: "https://example.test/unassigned.mp3" } },
        voiceTask.taskId,
        {
          stageId: voiceTask.stageId,
          taskType: voiceTask.taskType,
          submissionKeys: voiceTask.submissionKeys,
          tasks: multipleVoiceTasks,
        },
      ),
      undefined,
    );
  }
});
