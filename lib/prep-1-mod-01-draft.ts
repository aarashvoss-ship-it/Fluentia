import lessonDetailsJson from "@/drafts/lesson_details.json";
import prepModuleJson from "@/drafts/prep-1-mod-01.json";
import type { CreateLessonInput } from "@/lib/lessons";
import type { ContentBlock, ExerciseQuestionType, QuizQuestion } from "@/types/lesson";

interface LessonDetailsDraft {
  lesson_title: string;
  subtitle: string;
  student_name: string;
  student_email: string;
  module_number: number;
  cefr_level: string;
  visibility: string;
  domain: string;
  skill_focus: string;
  practice_type: string;
  custom_tags: string[];
  lesson_specific_guidance: string;
}

interface DraftQuestion {
  id: string;
  type: string;
  question: string;
  options: string[];
  correct_answer: string;
}

interface DraftPrompt {
  id: string;
  question: string;
  target_time_seconds?: number;
}

interface DraftStage {
  stage_number: number;
  type: string;
  title: string;
  instruction: string;
  prompts?: DraftPrompt[];
  items?: Array<{ id: string; chunk: string; meaning: string; example: string }>;
  audio_script?: string;
  questions?: DraftQuestion[];
  passage?: string;
  model_template?: string;
  checklist?: string[];
  self_check_tips?: string[];
}

interface PrepModuleDraft {
  mastertrack_id: string;
  mastertrack_title: string;
  module_id: string;
  order: number;
  title: string;
  topic: string;
  target_band: string;
  pass_score: number;
  estimated_duration_minutes: number;
  stages: DraftStage[];
}

const lessonDetails: LessonDetailsDraft = lessonDetailsJson.lesson_details;
const prepModule: PrepModuleDraft = prepModuleJson;

export const PREP_DRAFT_STUDENT_EMAIL = lessonDetails.student_email;

function getStage(stageNumber: number, expectedType: string): DraftStage {
  const stage = prepModule.stages.find((item) => item.stage_number === stageNumber);
  if (!stage || stage.type !== expectedType) {
    throw new Error(`Draft stage ${stageNumber} is missing or has an unexpected type.`);
  }
  return stage;
}

function makeTextBlock(id: string, title: string, body: string): ContentBlock {
  return { id, type: "text", title, body, enabled: true, is_active: true };
}

function makeQuestionBlock(id: string, title: string, prompt: string): ContentBlock {
  return {
    id,
    type: "question",
    title,
    prompt,
    options: [],
    correct_answer: "",
    question_type: "open_ended",
    optionIndexingStyle: "none",
    enabled: true,
    is_active: true,
  };
}

function mapQuizQuestion(question: DraftQuestion): QuizQuestion {
  let type: ExerciseQuestionType;
  if (question.type === "multiple_choice") {
    type = "multiple_choice";
  } else if (question.type === "true_false") {
    type = "true_false_not_given";
  } else {
    throw new Error(`Unsupported draft quiz question type: ${question.type}`);
  }
  return {
    id: question.id,
    type,
    prompt: question.question,
    options: question.options,
    correct_answer: question.correct_answer,
  };
}

function makeQuizBlock(id: string, title: string, questions: DraftQuestion[]): ContentBlock {
  if (!questions.length) {
    throw new Error(`Draft quiz "${title}" does not contain any questions.`);
  }
  return {
    id,
    type: "quiz",
    block_id: id,
    block_type: "quiz",
    title,
    questions: questions.map(mapQuizQuestion),
    enabled: true,
    is_active: true,
  };
}

export function buildPrep1Mod01LessonInput(studentId: string, studentToken: string): CreateLessonInput {
  const warmUp = getStage(1, "warm_up");
  const lesson = getStage(2, "lesson_chunks");
  const listening = getStage(3, "listening");
  const reading = getStage(4, "reading");
  const writing = getStage(5, "writing");
  const speaking = getStage(6, "speaking");

  if (!warmUp.prompts || !lesson.items || !listening.audio_script || !listening.questions
    || !reading.passage || !reading.questions || !writing.model_template || !writing.checklist
    || !speaking.prompts || !speaking.self_check_tips) {
    throw new Error("The Prep 1 Module 1 draft is missing required stage content.");
  }
  if (lessonDetails.visibility.toLowerCase() !== "draft") {
    throw new Error("The Prep 1 Module 1 import is configured for Draft visibility only.");
  }

  const content = {
    subtitle: lessonDetails.subtitle,
    moduleNumber: lessonDetails.module_number,
    instructorGuidance: lessonDetails.lesson_specific_guidance,
    mastertrack_id: prepModule.mastertrack_id,
    mastertrack_title: prepModule.mastertrack_title,
    module_id: prepModule.module_id,
    order: prepModule.order,
    target_band: prepModule.target_band,
    pass_score: prepModule.pass_score,
    estimated_duration_minutes: prepModule.estimated_duration_minutes,
    warm_up: {
      blocks: [
        makeTextBlock("prep-1-mod-01-warm-up-intro", warmUp.title, warmUp.instruction),
        ...warmUp.prompts.map((prompt, index) =>
          makeQuestionBlock(prompt.id, `Warm-up Prompt ${index + 1}`, prompt.question)),
      ],
    },
    lesson: {
      blocks: [
        makeTextBlock("prep-1-mod-01-lesson-intro", lesson.title, lesson.instruction),
        ...lesson.items.map((item) =>
          makeTextBlock(item.id, item.chunk, `Meaning: ${item.meaning}\n\nExample: ${item.example}`)),
      ],
    },
    listening: {
      blocks: [
        makeTextBlock("prep-1-mod-01-listening-script", listening.title, `${listening.instruction}\n\n${listening.audio_script}`),
        makeQuizBlock("prep-1-mod-01-listening-quiz", "Listening Comprehension", listening.questions),
      ],
    },
    reading: {
      blocks: [
        makeTextBlock("prep-1-mod-01-reading-passage", reading.title, `${reading.instruction}\n\n${reading.passage}`),
        makeQuizBlock("prep-1-mod-01-reading-quiz", "Reading Comprehension", reading.questions),
      ],
    },
    writing: {
      blocks: [{
        id: "prep-1-mod-01-writing-task",
        type: "writing",
        title: writing.title,
        prompt: writing.instruction,
        minWordCount: 80,
        maxWordCount: 110,
        guidance: `Model template:\n${writing.model_template}\n\nChecklist:\n${writing.checklist.map((item) => `- ${item}`).join("\n")}`,
        enabled: true,
        is_active: true,
      }],
    },
    speaking: {
      blocks: [
        makeTextBlock(
          "prep-1-mod-01-speaking-guidance",
          speaking.title,
          `${speaking.instruction}\n\nSelf-check tips:\n${speaking.self_check_tips.map((tip) => `- ${tip}`).join("\n")}`,
        ),
        ...speaking.prompts.map((prompt, index) =>
          makeQuestionBlock(
            prompt.id,
            `Speaking Prompt ${index + 1}${prompt.target_time_seconds ? ` (${prompt.target_time_seconds} sec)` : ""}`,
            prompt.question,
          )),
      ],
    },
  };

  return {
    title: lessonDetails.lesson_title,
    subtitle: lessonDetails.subtitle,
    module_number: lessonDetails.module_number,
    subject: prepModule.topic,
    grade: lessonDetails.cefr_level,
    status: "draft",
    student_id: studentId,
    student_token: studentToken,
    tags: {
      domain: lessonDetails.domain,
      skill_focus: lessonDetails.skill_focus,
      practice_type: lessonDetails.practice_type,
      custom: lessonDetails.custom_tags,
    },
    instructor_note: lessonDetails.lesson_specific_guidance,
    content,
    changes_summary: "Imported Prep 1 Module 1 draft",
  };
}
