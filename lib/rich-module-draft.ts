import richModuleDraftJson from "@/drafts/rich-module-draft.json";
import type { CreateLessonInput, LessonTags } from "@/lib/lessons";
import type { ContentBlock } from "@/types/lesson";
import { normalizeSubtitlesToVtt } from "@/lib/subtitles";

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
  "matching",
] as const;
type SidebarStep = (typeof STEP_KEYS)[number];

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

function optionalString(record: Record<string, unknown>, field: string, context: string): string | undefined {
  if (record[field] === undefined) return undefined;
  if (typeof record[field] !== "string") throw new Error(`${context}.${field} must be a string.`);
  return record[field] as string;
}

function optionalStringArray(record: Record<string, unknown>, field: string, context: string): string[] {
  if (record[field] === undefined) return [];
  return requireStringArray(record, field, context);
}

function optionalNumber(record: Record<string, unknown>, field: string, context: string): number | undefined {
  if (record[field] === undefined) return undefined;
  if (typeof record[field] !== "number" || !Number.isFinite(record[field])) {
    throw new Error(`${context}.${field} must be a number.`);
  }
  return record[field] as number;
}

function validateMediaOptions(record: Record<string, unknown>, context: string): void {
  for (const field of ["playbackRate", "playback_rate"]) {
    const rate = optionalNumber(record, field, context);
    if (rate !== undefined && rate <= 0) throw new Error(`${context}.${field} must be greater than zero.`);
  }
  for (const field of ["subtitlesEnabled", "subtitles_enabled"]) {
    if (record[field] !== undefined && typeof record[field] !== "boolean") {
      throw new Error(`${context}.${field} must be a boolean.`);
    }
  }
  for (const field of ["subtitlesVtt", "subtitles_vtt", "subtitlesSrt", "subtitles_srt", "subtitles"]) {
    optionalString(record, field, context);
  }
  const enumFields = [
    { fields: ["captionDisplayMode", "caption_display_mode"], values: ["compact", "standard"] },
    { fields: ["captionMaxWidth", "caption_max_width"], values: ["narrow", "medium", "wide"] },
    { fields: ["captionFontWeight", "caption_font_weight"], values: ["normal", "bold"] },
    { fields: ["captionBackground", "caption_background"], values: ["dark-translucent", "dark-solid", "subtle-shadow"] },
  ];
  for (const { fields, values } of enumFields) {
    for (const field of fields) {
      if (record[field] !== undefined && (typeof record[field] !== "string" || !values.includes(record[field] as string))) {
        throw new Error(`${context}.${field} must be one of ${values.join(", ")}.`);
      }
    }
  }
}

function validateQuizQuestion(value: unknown, context: string): void {
  if (!isRecord(value)) throw new Error(`${context} must be an object.`);
  if (value.id !== undefined && typeof value.id !== "string") throw new Error(`${context}.id must be a string.`);
  const prompt = value.prompt ?? value.text ?? value.question;
  if (prompt !== undefined && typeof prompt !== "string") throw new Error(`${context}.prompt must be a string.`);
  const type = typeof value.type === "string" ? value.type : "multiple_choice";
  if (!QUIZ_TYPES.includes(type as (typeof QUIZ_TYPES)[number])) {
    throw new Error(`${context}.type is not a supported quiz question type.`);
  }
  if (type === "multiple_choice") {
    optionalStringArray(value, "options", context);
    optionalString(value, "correct_answer", context);
    optionalString(value, "correctAnswer", context);
  }
  if (type === "true_false_not_given") {
    optionalString(value, "correct_answer", context);
    optionalString(value, "correctAnswer", context);
  }
  if (type === "matching") {
    const pairs = value.pairs ?? value.options ?? value.items;
    if (!Array.isArray(pairs) || pairs.length === 0) {
      throw new Error(`${context}.pairs must be a non-empty array of { left, right } pairs.`);
    }
    pairs.forEach((pair, index) => {
      if (!isRecord(pair) || typeof pair.left !== "string" || typeof pair.right !== "string") {
        throw new Error(`${context}.pairs[${index}] must contain string left and right values.`);
      }
    });
  }
  if (type === "fill_in_the_blanks") {
    const blankText = value.text ?? value.prompt ?? value.question;
    if (blankText !== undefined && typeof blankText !== "string") throw new Error(`${context}.text must be a string.`);
    const acceptableAnswers = value.acceptableAnswers;
    if (acceptableAnswers !== undefined && (!Array.isArray(acceptableAnswers) || acceptableAnswers.some((answers) =>
      !Array.isArray(answers) || answers.some((answer) => typeof answer !== "string")
    ))) {
      throw new Error(`${context}.acceptableAnswers must be an array of answer arrays.`);
    }
  }
  if (value.sectionHeader !== undefined && typeof value.sectionHeader !== "string") {
    throw new Error(`${context}.sectionHeader must be a string.`);
  }
  if (value.explanation !== undefined && typeof value.explanation !== "string") {
    throw new Error(`${context}.explanation must be a string.`);
  }
  if (value.sample_answer !== undefined && typeof value.sample_answer !== "string") {
    throw new Error(`${context}.sample_answer must be a string.`);
  }
  if (value.wordBank !== undefined && (!Array.isArray(value.wordBank) || value.wordBank.some((word) => typeof word !== "string"))) {
    throw new Error(`${context}.wordBank must be an array of strings.`);
  }
  if (value.caseSensitive !== undefined && typeof value.caseSensitive !== "boolean") {
    throw new Error(`${context}.caseSensitive must be a boolean.`);
  }
}

function validateContentBlock(value: unknown, context: string): asserts value is ContentBlock {
  if (!isRecord(value)) throw new Error(`${context} must be an object.`);
  if (value.id !== undefined && typeof value.id !== "string") throw new Error(`${context}.id must be a string.`);
  requireString(value, "type", context);
  if (!BLOCK_TYPES.includes(value.type as (typeof BLOCK_TYPES)[number])) {
    throw new Error(`${context}.type is not a canonical content block type.`);
  }
  optionalString(value, "title", context);
  optionalString(value, "icon", context);
  optionalString(value, "explanation", context);
  if (value.enabled !== undefined && typeof value.enabled !== "boolean") throw new Error(`${context}.enabled must be a boolean.`);
  if (value.is_active !== undefined && typeof value.is_active !== "boolean") throw new Error(`${context}.is_active must be a boolean.`);
  if (value.layoutMode !== undefined && value.layoutMode !== "global" && value.layoutMode !== "inline-row") {
    throw new Error(`${context}.layoutMode must be "global" or "inline-row".`);
  }
  if (value.rowEmptyMode !== undefined && value.rowEmptyMode !== "full" && value.rowEmptyMode !== "empty") {
    throw new Error(`${context}.rowEmptyMode must be "full" or "empty".`);
  }
  if (value.whenEmpty !== undefined && value.whenEmpty !== "full" && value.whenEmpty !== "empty") {
    throw new Error(`${context}.whenEmpty must be "full" or "empty".`);
  }

  switch (value.type) {
    case "text":
      optionalString(value, "body", context);
      optionalString(value, "modelAudioUrl", context);
      optionalString(value, "model_audio_url", context);
      if (value.modelAudioEnabled !== undefined && typeof value.modelAudioEnabled !== "boolean") {
        throw new Error(`${context}.modelAudioEnabled must be a boolean.`);
      }
      break;
    case "audio":
      optionalString(value, "audioUrl", context);
      validateMediaOptions(value, context);
      break;
    case "video":
      optionalString(value, "videoUrl", context);
      validateMediaOptions(value, context);
      break;
    case "image":
      optionalString(value, "imageUrl", context);
      optionalString(value, "caption", context);
      break;
    case "resource":
      optionalString(value, "resourceUrl", context);
      break;
    case "question":
      optionalString(value, "prompt", context);
      optionalStringArray(value, "options", context);
      optionalString(value, "correct_answer", context);
      optionalString(value, "sample_answer", context);
      if (value.question_type !== undefined && value.question_type !== "multiple_choice" && value.question_type !== "open_ended") {
        throw new Error(`${context}.question_type must be "multiple_choice" or "open_ended".`);
      }
      break;
    case "quiz": {
      if (value.questions !== undefined && (!Array.isArray(value.questions) || value.questions.some((question) => !isRecord(question)))) {
        throw new Error(`${context}.questions must be an array of objects.`);
      }
      if (Array.isArray(value.questions)) {
        value.questions.forEach((question, index) => validateQuizQuestion(question, `${context}.questions[${index}]`));
      }
      break;
    }
    case "fill-in-the-blanks":
      optionalString(value, "textWithBlanks", context);
      optionalString(value, "sectionHeader", context);
      if (value.acceptableAnswers !== undefined && (!Array.isArray(value.acceptableAnswers) || value.acceptableAnswers.some((answers) =>
        !Array.isArray(answers) || answers.some((answer) => typeof answer !== "string")
      ))) {
        throw new Error(`${context}.acceptableAnswers must be an array of answer arrays.`);
      }
      optionalStringArray(value, "wordBank", context);
      if (value.caseSensitive !== undefined && typeof value.caseSensitive !== "boolean") {
        throw new Error(`${context}.caseSensitive must be a boolean.`);
      }
      break;
    case "writing":
      optionalString(value, "prompt", context);
      optionalString(value, "guidance", context);
      optionalNumber(value, "minWordCount", context);
      optionalNumber(value, "maxWordCount", context);
      break;
  }
}

function validateSidebarBlocks(value: unknown): void {
  if (!isRecord(value)) throw new Error("sidebarBlocks must be an object.");
  for (const step of STEP_KEYS) {
    const blocks = value[step];
    if (blocks === undefined) continue;
    if (!Array.isArray(blocks)) throw new Error(`sidebarBlocks.${step} must be an array.`);
    blocks.forEach((block, index) => {
      const context = `sidebarBlocks.${step}[${index}]`;
      if (!isRecord(block)) throw new Error(`${context} must be an object.`);
      if (block.id !== undefined && typeof block.id !== "string") throw new Error(`${context}.id must be a string.`);
      optionalString(block, "title", context);
      optionalString(block, "body", context);
      if (block.icon !== undefined && typeof block.icon !== "string") throw new Error(`${context}.icon must be a string.`);
      if (block.parentMainBlockId !== undefined && typeof block.parentMainBlockId !== "string") {
        throw new Error(`${context}.parentMainBlockId must be a string.`);
      }
      if (block.imageUrl !== undefined && typeof block.imageUrl !== "string") throw new Error(`${context}.imageUrl must be a string.`);
      if (block.altText !== undefined && typeof block.altText !== "string") throw new Error(`${context}.altText must be a string.`);
      if (block.includeImage !== undefined && typeof block.includeImage !== "boolean") {
        throw new Error(`${context}.includeImage must be a boolean.`);
      }
    });
  }
}

function normalizeSidebarBlocks(raw: unknown): Record<SidebarStep, Record<string, unknown>[]> {
  const normalized: Record<SidebarStep, Record<string, unknown>[]> = {
    warm_up: [],
    lesson: [],
    listening: [],
    reading: [],
    writing: [],
    speaking: [],
  };
  if (!isRecord(raw)) return normalized;

  for (const step of STEP_KEYS) {
    const blocks = raw[step];
    if (!Array.isArray(blocks)) continue;
    normalized[step] = blocks.flatMap((block, index) => {
      if (!isRecord(block)) return [];
      return [{
        ...block,
        id: typeof block.id === "string" && block.id.trim() ? block.id : `sidebar-${step}-${index + 1}`,
        title: typeof block.title === "string" ? block.title : "",
        body: typeof block.body === "string" ? block.body : "",
      }];
    });
  }
  return normalized;
}

function normalizeQuizQuestion(question: unknown, questionIndex: number, blockId: string): Record<string, unknown> {
  if (!isRecord(question)) return {};
  const type = typeof question.type === "string" ? question.type : "multiple_choice";
  const prompt = typeof question.prompt === "string"
    ? question.prompt
    : typeof question.text === "string"
      ? question.text
      : typeof question.question === "string"
        ? question.question
        : "";
  const normalized: Record<string, unknown> = {
    ...question,
    id: typeof question.id === "string" && question.id.trim() ? question.id : `${blockId}-q${questionIndex + 1}`,
    type,
    prompt,
  };
  if (type === "multiple_choice" || type === "true_false_not_given") {
    if (!Array.isArray(normalized.options)) {
      normalized.options = type === "true_false_not_given" ? ["True", "False", "Not Given"] : [];
    }
  }
  if (type === "matching") {
    const pairs = question.pairs ?? question.options ?? question.items;
    if (!Array.isArray(pairs)) {
      throw new Error(`Quiz question ${questionIndex + 1} must contain matching pairs.`);
    }
    normalized.pairs = pairs.map((pair) => {
      if (!isRecord(pair) || typeof pair.left !== "string" || typeof pair.right !== "string") {
        throw new Error(`Quiz question ${questionIndex + 1} contains an invalid matching pair.`);
      }
      return { ...pair, left: pair.left, right: pair.right };
    });
  }
  if (typeof normalized.correct_answer !== "string") normalized.correct_answer = "";
  if (typeof normalized.acceptableAnswers !== "undefined" && !Array.isArray(normalized.acceptableAnswers)) {
    normalized.acceptableAnswers = [];
  }
  return normalized;
}

function normalizeContentBlock(block: unknown, step: string, index: number): Record<string, unknown> {
  if (!isRecord(block)) return {};
  const id = typeof block.id === "string" && block.id.trim() ? block.id : `${step}-block-${index + 1}`;
  const normalized: Record<string, unknown> = {
    ...block,
    id,
    title: typeof block.title === "string" ? block.title : "",
    enabled: typeof block.enabled === "boolean" ? block.enabled : true,
    is_active: typeof block.is_active === "boolean" ? block.is_active : true,
  };

  switch (block.type) {
    case "text":
      normalized.body = typeof block.body === "string" ? block.body : "";
      if (typeof block.modelAudioUrl === "string") {
        normalized.modelAudioUrl = block.modelAudioUrl;
      } else if (typeof block.model_audio_url === "string") {
        normalized.modelAudioUrl = block.model_audio_url;
      }
      break;
    case "audio":
      normalized.audioUrl = typeof block.audioUrl === "string" ? block.audioUrl : "";
      normalizeMediaOptions(normalized, block);
      break;
    case "video":
      normalized.videoUrl = typeof block.videoUrl === "string" ? block.videoUrl : "";
      normalizeMediaOptions(normalized, block);
      break;
    case "image":
      normalized.imageUrl = typeof block.imageUrl === "string" ? block.imageUrl : "";
      normalized.caption = typeof block.caption === "string" ? block.caption : "";
      break;
    case "resource":
      normalized.resourceUrl = typeof block.resourceUrl === "string" ? block.resourceUrl : "";
      break;
    case "question":
      normalized.prompt = typeof block.prompt === "string" ? block.prompt : "";
      normalized.options = Array.isArray(block.options) ? block.options : [];
      normalized.correct_answer = typeof block.correct_answer === "string" ? block.correct_answer : "";
      normalized.question_type = block.question_type === "open_ended" ? "open_ended" : "multiple_choice";
      break;
    case "quiz":
      normalized.questions = Array.isArray(block.questions)
        ? block.questions.map((question, questionIndex) =>
          normalizeQuizQuestion(question, questionIndex, id),
        )
        : [];
      break;
    case "fill-in-the-blanks":
      normalized.textWithBlanks = typeof block.textWithBlanks === "string" ? block.textWithBlanks : "";
      normalized.acceptableAnswers = Array.isArray(block.acceptableAnswers) ? block.acceptableAnswers : [];
      normalized.wordBank = Array.isArray(block.wordBank) ? block.wordBank : [];
      normalized.caseSensitive = typeof block.caseSensitive === "boolean" ? block.caseSensitive : false;
      break;
    case "writing":
      normalized.prompt = typeof block.prompt === "string" ? block.prompt : "";
      normalized.minWordCount = typeof block.minWordCount === "number" ? block.minWordCount : 0;
      normalized.maxWordCount = typeof block.maxWordCount === "number" ? block.maxWordCount : 0;
      break;
  }
  return normalized;
}

function normalizeMediaOptions(normalized: Record<string, unknown>, source: Record<string, unknown>): void {
  const rate = source.playbackRate ?? source.playback_rate;
  normalized.playbackRate = typeof rate === "number" && Number.isFinite(rate) && rate > 0 ? rate : 1;
  const subtitles = source.subtitlesVtt
    ?? source.subtitles_vtt
    ?? source.subtitlesSrt
    ?? source.subtitles_srt
    ?? source.subtitles;
  normalized.subtitlesVtt = typeof subtitles === "string" ? normalizeSubtitlesToVtt(subtitles) : "";
  normalized.subtitlesEnabled = source.subtitlesEnabled === true || source.subtitles_enabled === true;
  normalized.captionDisplayMode = source.captionDisplayMode ?? source.caption_display_mode ?? "compact";
  normalized.captionMaxWidth = source.captionMaxWidth ?? source.caption_max_width ?? "medium";
  normalized.captionFontWeight = source.captionFontWeight ?? source.caption_font_weight ?? "bold";
  normalized.captionBackground = source.captionBackground ?? source.caption_background ?? "dark-translucent";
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
  sidebarBlocks?: Record<string, unknown>;
  sidebar_blocks?: Record<string, unknown>;
}

export function getRichModuleDraft(): RichModuleDraft {
  const raw = richModuleDraftJson as unknown;
  if (!isRecord(raw)) throw new Error("The rich module draft must be a JSON object.");
  if (!isRecord(raw.lesson_details)) throw new Error("The rich module draft must contain lesson_details.");
  if (!isRecord(raw.content)) throw new Error("The rich module draft must contain content.");

  const details = raw.lesson_details;
  requireString(details, "lesson_title", "lesson_details");
  requireString(details, "student_email", "lesson_details");
  if (typeof details.module_number !== "number") throw new Error("lesson_details.module_number must be a number.");
  if (details.visibility !== "Draft") throw new Error("Rich module visibility must be \"Draft\".");

  const content = { ...raw.content };
  for (const step of STEP_KEYS) {
    const stepContent = content[step];
    if (!isRecord(stepContent) || !Array.isArray(stepContent.blocks)) {
      throw new Error(`content.${step}.blocks must be an array.`);
    }
    stepContent.blocks.forEach((block, index) => validateContentBlock(block, `content.${step}.blocks[${index}]`));
    content[step] = {
      ...stepContent,
      blocks: stepContent.blocks.map((block, index) => normalizeContentBlock(block, step, index)),
    };
  }

  const sidebarCandidate =
    content.sidebarBlocks
    ?? content.sidebar_blocks
    ?? content.sidebarBlocksByStep
    ?? content.sidebar_blocks_by_step
    ?? raw.sidebarBlocks
    ?? raw.sidebar_blocks
    ?? raw.sidebarBlocksByStep
    ?? raw.sidebar_blocks_by_step
    ?? {};
  validateSidebarBlocks(sidebarCandidate);
  content.sidebarBlocks = normalizeSidebarBlocks(sidebarCandidate);

  return { ...raw, content } as unknown as RichModuleDraft;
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
