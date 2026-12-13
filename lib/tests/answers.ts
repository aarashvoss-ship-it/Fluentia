import type { TestAnswer, TestAnswerAudio, TestAnswers, TestDefinition } from "@/types/tests";

const MAX_ANSWER_LENGTH = 100_000;
const MAX_ANSWERS_LENGTH = 500_000;
const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
const AUDIO_MIME_TYPES = new Set(["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isAudioAnswer(value: unknown): value is TestAnswerAudio {
  if (!isRecord(value) || typeof value.url !== "string" || value.url.length > 2048) return false;
  if (typeof value.mimeType !== "string" || !AUDIO_MIME_TYPES.has(value.mimeType)) return false;
  if (
    typeof value.sizeBytes !== "number"
    || !Number.isSafeInteger(value.sizeBytes)
    || value.sizeBytes <= 0
    || value.sizeBytes > MAX_AUDIO_BYTES
  ) return false;
  try {
    const url = new URL(value.url);
    return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function getTestAnswerText(answer: TestAnswer | undefined): string {
  return typeof answer === "string" ? answer : answer?.text || "";
}

export function getTestAnswerAudio(answer: TestAnswer | undefined): TestAnswerAudio | null {
  return typeof answer === "string" || !answer ? null : answer.audio;
}

export function hasTestAnswer(answer: TestAnswer | undefined): boolean {
  return Boolean(getTestAnswerText(answer).trim() || getTestAnswerAudio(answer)?.url);
}

export function withTestAnswerText(answer: TestAnswer | undefined, text: string): TestAnswer {
  const audio = getTestAnswerAudio(answer);
  return audio ? { text, audio } : text;
}

export function parseTestAnswers(value: unknown, definition: TestDefinition): TestAnswers | null {
  if (!isRecord(value)) return null;

  const questionSkills = new Map(
    definition.sections.flatMap((section) =>
      section.groups.flatMap((group) => group.questions.map((question) => [question.id, section.skill] as const)),
    ),
  );
  const entries = Object.entries(value);
  if (entries.length > questionSkills.size) return null;

  const answers: TestAnswers = {};
  let totalTextLength = 0;
  for (const [questionId, answer] of entries) {
    const skill = questionSkills.get(questionId);
    if (!skill) return null;

    if (typeof answer === "string") {
      if (answer.length > MAX_ANSWER_LENGTH) return null;
      totalTextLength += answer.length;
      answers[questionId] = answer;
    } else {
      if (
        skill !== "speaking"
        || !isRecord(answer)
        || typeof answer.text !== "string"
        || answer.text.length > MAX_ANSWER_LENGTH
        || !isAudioAnswer(answer.audio)
      ) return null;
      totalTextLength += answer.text.length;
      answers[questionId] = {
        text: answer.text,
        audio: {
          url: answer.audio.url,
          mimeType: answer.audio.mimeType,
          sizeBytes: answer.audio.sizeBytes,
        },
      };
    }

    if (totalTextLength > MAX_ANSWERS_LENGTH) return null;
  }

  return answers;
}
