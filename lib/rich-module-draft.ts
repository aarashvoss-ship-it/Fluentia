import richModuleDraftJson from "@/drafts/rich-module-draft.json";
import type { CreateLessonInput, LessonTags } from "@/lib/lessons";
import type { ContentBlock, StrictStepContent } from "@/types/lesson";

const STEP_KEYS = ["warm_up", "lesson", "listening", "reading", "writing", "speaking"] as const;
const BLOCK_TYPES = [
  "text",
  "audio",
  "video",
  "image",
  "resource",
  "question",
  "quiz",
  "fill-in-the-blanks",
  "writing",
] as const;

const QUIZ_TYPES = [
  "multiple_choice",
  "true_false_not_given",
  "fill_in_the_blanks",
  "short_answer",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function requireString(record: Record<string, unknown>, field: string, context: string): string {
  if (typeof record[field] !== "string") {
    throw new Error(`${context}.${field} must be a string.`);
  }
  return record[field] as string;
}

function requireStringArray(record: Record<string, unknown>, field: string, context: string): string[] {
  const value = record[field];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`${context}.${field} must be an array of strings.`);
  }
  return value as string[];
}

function validateQuizQuestion(value: unknown, context: string): void {
  if (!isRecord(value)) throw new Error(`${context} must be an object.`);
  requireString(value, "id", context);
  const prompt = value.prompt ?? value.text ?? value.question;
  if (typeof prompt !== "string") throw new Error(`${context}.prompt must be a string.`);
  const type = typeof value.type === "string" ? value.type : "multiple_choice";
  if (!QUIZ_TYPES.includes(type as (typeof QUIZ_TYPES)[number])) {
    throw new Error(`${context}.type is not a supported quiz question type.`);
  }
  if (type === "multiple_choice") {
    requireStringArray(value, "options", context);
    requireString(value, "correct_answer", context);
  }
  if (type === "true_false_not_given") {
    requireString(value, "correct_answer", context);
  }
  if (type === "fill_in_the_blanks") {
    const blankText = value.text ?? value.prompt ?? value.question;
    if (typeof blankText !== "string") throw new Error(`${context}.text must be a string.`);
    const acceptableAnswers = value.acceptableAnswers;
    if (!Array.isArray(acceptableAnswers) || acceptableAnswers.some((answers) =>
      !Array.isArray(answers) || answers.some((answer) => typeof answer !== "string")
    )) {
      throw new Error(`${context}.acceptableAnswers must be an array of answer arrays.`);
    }
  }
}

function validateContentBlock(value: unknown, context: string): asserts value is ContentBlock {
  if (!isRecord(value)) throw new Error(`${context} must be an object.`);
  requireString(value, "id", context);
  requireString(value, "type", context);
  if (!BLOCK_TYPES.includes(value.type as (typeof BLOCK_TYPES)[number])) {
    throw new Error(`${context}.type is not a canonical content block type.`);
  }
  if (typeof value.title !== "string") throw new Error(`${context}.title must be a string.`);
  if (typeof value.enabled !== "boolean") throw new Error(`${context}.enabled must be a boolean.`);

  switch (value.type) {
    case "text":
      requireString(value, "body", context);
      break;
    case "audio":
      requireString(value, "audioUrl", context);
      break;
    case "video":
      requireString(value, "videoUrl", context);
      break;
    case "image":
      requireString(value, "imageUrl", context);
      requireString(value, "caption", context);
      break;
    case "resource":
      requireString(value, "resourceUrl", context);
      break;
    case "question":
      requireString(value, "prompt", context);
      requireStringArray(value, "options", context);
      requireString(value, "correct_answer", context);
      break;
    case "quiz": {
      if (!Array.isArray(value.questions) || value.questions.length === 0) {
        throw new Error(`${context}.questions must be a non-empty array.`);
      }
      value.questions.forEach((question, index) => validateQuizQuestion(question, `${context}.questions[${index}]`));
      break;
    }
    case "fill-in-the-blanks":
      requireString(value, "textWithBlanks", context);
      if (!Array.isArray(value.acceptableAnswers) || value.acceptableAnswers.some((answers) =>
        !Array.isArray(answers) || answers.some((answer) => typeof answer !== "string")
      )) {
        throw new Error(`${context}.acceptableAnswers must be an array of answer arrays.`);
      }
      break;
    case "writing":
      requireString(value, "prompt", context);
      if (typeof value.minWordCount !== "number" || typeof value.maxWordCount !== "number") {
        throw new Error(`${context}.minWordCount and maxWordCount must be numbers.`);
      }
      break;
  }
}

function validateSidebarBlocks(value: unknown): void {
  if (!isRecord(value)) throw new Error("content.sidebarBlocks must be an object.");
  for (const step of STEP_KEYS) {
    const blocks = value[step];
    if (!Array.isArray(blocks)) throw new Error(`content.sidebarBlocks.${step} must be an array.`);
    blocks.forEach((block, index) => {
      const context = `content.sidebarBlocks.${step}[${index}]`;
      if (!isRecord(block)) throw new Error(`${context} must be an object.`);
      requireString(block, "id", context);
      requireString(block, "title", context);
      requireString(block, "body", context);
      if (block.icon !== undefined && typeof block.icon !== "string") throw new Error(`${context}.icon must be a string.`);
      if (block.parentMainBlockId !== undefined && typeof block.parentMainBlockId !== "string") {
        throw new Error(`${context}.parentMainBlockId must be a string.`);
      }
      if (block.imageUrl !== undefined && typeof block.imageUrl !== "string") throw new Error(`${context}.imageUrl must be a string.`);
      if (block.altText !== undefined && typeof block.altText !== "string") throw new Error(`${context}.altText must be a string.`);
    });
  }
}

export interface RichModuleDraft {
  lesson_details: {
    lesson_title: string;
    subtitle?: string;
    student_email: string;
    module_number: number;
    cefr_level?: string;
    visibility: "Draft";
    domain?: string;
    skill_focus?: string;
    practice_type?: string;
    custom_tags?: string[];
    lesson_specific_guidance?: string;
  };
  content: Record<string, unknown>;
}

export function getRichModuleDraft(): RichModuleDraft {
  const raw = richModuleDraftJson as unknown;
  if (!isRecord(raw)) throw new Error("The rich module draft must be a JSON object.");
  if (!isRecord(raw.lesson_details)) throw new Error("The rich module draft must contain lesson_details.");
  if (!isRecord(raw.content)) throw new Error("The rich module draft must contain content.");

  const details = raw.lesson_details;
  const lessonTitle = requireString(details, "lesson_title", "lesson_details");
  const studentEmail = requireString(details, "student_email", "lesson_details");
  if (typeof details.module_number !== "number") throw new Error("lesson_details.module_number must be a number.");
  if (details.visibility !== "Draft") throw new Error("Rich module visibility must be \"Draft\".");

  const content = raw.content;
  for (const step of STEP_KEYS) {
    const stepContent = content[step];
    if (!isRecord(stepContent) || !Array.isArray(stepContent.blocks)) {
      throw new Error(`content.${step}.blocks must be an array.`);
    }
    stepContent.blocks.forEach((block, index) => validateContentBlock(block, `content.${step}.blocks[${index}]`));
  }
  validateSidebarBlocks(content.sidebarBlocks);

  return raw as unknown as RichModuleDraft;
}

export function buildRichModuleLessonInput(
  studentId: string,
  studentToken: string,
  draft: RichModuleDraft = getRichModuleDraft(),
): CreateLessonInput {
  const details = draft.lesson_details;
  const tags: LessonTags = {
    domain: details.domain || "",
    skill_focus: details.skill_focus || "",
    practice_type: details.practice_type || "",
    custom: details.custom_tags || [],
  };
  const content = {
    ...draft.content,
    subtitle: details.subtitle || "",
    moduleNumber: details.module_number,
    level: details.cefr_level || "",
    tags,
    domain: tags.domain,
    skill_focus: tags.skill_focus,
    practice_type: tags.practice_type,
    student_id: studentId,
    student_token: studentToken,
    instructorGuidance: details.lesson_specific_guidance || "",
  } as unknown as Record<string, unknown>;

  return {
    title: details.lesson_title,
    subtitle: details.subtitle,
    module_number: details.module_number,
    student_id: studentId,
    student_token: studentToken,
    subject: details.domain,
    grade: details.cefr_level,
    tags,
    status: "draft",
    instructor_note: details.lesson_specific_guidance,
    content,
    changes_summary: "Imported rich module draft",
  };
}
