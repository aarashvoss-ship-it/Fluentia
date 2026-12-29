import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCanonicalTasksFromLessonV2,
  resolveCanonicalResponse,
} from "../lib/evaluation-contract-mapper.ts";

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
