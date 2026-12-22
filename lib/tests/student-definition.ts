import type { TestAudioPrompt, TestDefinition } from "@/types/tests";
import { normalizeFillInBlankTokens } from "@/lib/fill-in-blanks";

function mergeAudioPrompt(
  snapshot: TestAudioPrompt | undefined,
  latest: TestAudioPrompt | undefined,
): TestAudioPrompt | undefined {
  const latestAudioUrl = latest?.audioUrl?.trim();
  if (!latestAudioUrl) return snapshot;
  if (!latest) return snapshot;
  if (!snapshot) return { ...latest, audioUrl: latestAudioUrl };
  if (snapshot.audioUrl?.trim()) return snapshot;
  return { ...snapshot, audioUrl: latestAudioUrl };
}

export function mergeMissingTestAudioUrls(
  snapshot: TestDefinition,
  latest: TestDefinition,
): TestDefinition {
  return {
    ...snapshot,
    sections: snapshot.sections.map((section) => {
      const latestSection = latest.sections.find((candidate) => candidate.id === section.id);
      if (!latestSection) return section;
      return {
        ...section,
        groups: section.groups.map((group) => {
          const latestGroup = latestSection.groups.find((candidate) => candidate.id === group.id);
          if (!latestGroup) return group;
          const audioPrompt = mergeAudioPrompt(group.audioPrompt, latestGroup.audioPrompt);
          return {
            ...group,
            ...(audioPrompt ? { audioPrompt } : {}),
            questions: group.questions.map((question) => {
              const latestQuestion = latestGroup.questions.find((candidate) => candidate.id === question.id);
              if (!latestQuestion) return question;
              const questionAudioPrompt = mergeAudioPrompt(
                question.audioPrompt,
                latestQuestion.audioPrompt,
              );
              return {
                ...question,
                ...(questionAudioPrompt ? { audioPrompt: questionAudioPrompt } : {}),
                ...(!question.audioUrl?.trim() && latestQuestion.audioUrl?.trim()
                  ? { audioUrl: latestQuestion.audioUrl.trim() }
                  : {}),
              };
            }),
          };
        }),
      };
    }),
  };
}

function stripTestDefinitionValue(
  value: unknown,
  revealTranscript: boolean,
  audioPromptTranscriptPolicy: "allow" | "lock" | undefined,
): unknown {
  if (Array.isArray(value)) {
    return value.map((item) =>
      stripTestDefinitionValue(item, revealTranscript, audioPromptTranscriptPolicy),
    );
  }
  if (!value || typeof value !== "object") return value;
  const record = value as Record<string, unknown>;
  const isQuestion = typeof record.id === "string"
    && typeof record.type === "string"
    && typeof record.prompt === "string";
  const normalizedQuestionType = typeof record.type === "string"
    ? record.type.toLowerCase().replace(/[-\s]/g, "_")
    : "";
  const isFillInBlankQuestion = normalizedQuestionType === "fill_in_the_blank"
    || normalizedQuestionType === "fill_in_the_blanks";
  return Object.fromEntries(
    Object.entries(record).flatMap(([key, child]) => {
      const normalizedKey = key.toLowerCase().replace(/[_-]/g, "");
      const questionAudioPrompt = isQuestion
        && normalizedKey === "audioprompt"
        && child !== null
        && typeof child === "object"
        && !Array.isArray(child)
        ? child as Record<string, unknown>
        : undefined;
      if (
        normalizedKey === "transcript"
        && (audioPromptTranscriptPolicy === "lock"
          || (!revealTranscript && audioPromptTranscriptPolicy !== "allow"))
      ) return [];
      if ([
        "answer",
        "answerkey",
        "answerkeys",
        "acceptedanswers",
        "correctanswer",
        "correctanswers",
        "modelanswer",
        "modelanswers",
        "rubricanswer",
        "rubricanswers",
        "scoringkey",
        "scoringkeys",
      ].includes(normalizedKey)) return [];
      const studentChild = isQuestion
        && isFillInBlankQuestion
        && normalizedKey === "prompt"
        && typeof child === "string"
        ? normalizeFillInBlankTokens(child, [], false)
        : child;
      return [[
        key,
        stripTestDefinitionValue(
          studentChild,
          revealTranscript,
          questionAudioPrompt
            ? questionAudioPrompt.allowStudentTranscript === false
              ? "lock"
              : "allow"
            : undefined,
        ),
      ]];
    }),
  );
}

export function stripTestDefinitionForStudent(value: unknown, revealTranscript = false): unknown {
  return stripTestDefinitionValue(value, revealTranscript, undefined);
}