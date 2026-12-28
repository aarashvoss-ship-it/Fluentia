import assert from "node:assert/strict";
import test from "node:test";
import { getReviewStageContent } from "../lib/instructor-review-stages.ts";

test("does not confuse stage numbers that share a prefix", () => {
  const content = {
    stages: {
      stage_30: { blocks: [{ id: "unrelated-stage" }] },
      stage_3: { blocks: [{ id: "listening-task" }] },
      stage_4: { blocks: [{ id: "reading-task" }] },
      stage_5: { blocks: [{ id: "writing-task" }] },
    },
  };

  assert.equal(getReviewStageContent(content, "listening").blocks?.[0].id, "listening-task");
  assert.equal(getReviewStageContent(content, "reading").blocks?.[0].id, "reading-task");
  assert.equal(getReviewStageContent(content, "writing").blocks?.[0].id, "writing-task");
});
