import type { TestDefinition, TestQuestion, TestQuestionGroup, TestSection } from "@/types/tests";

const PRIVATE_EXPORT_FIELDS = new Set([
  "studentid",
  "studenttoken",
  "studentemail",
  "instructorid",
  "instructortoken",
  "instructoremail",
  "lessonid",
  "sessionid",
  "userid",
  "authuserid",
  "databaseid",
  "accesstoken",
  "refreshtoken",
  "authtoken",
  "sessiontoken",
  "authorization",
  "authmetadata",
  "createdat",
  "updatedat",
  "createdby",
  "updatedby",
  "resourcehubassetid",
]);

function isPrivateExportField(key: string): boolean {
  const normalizedKey = key.replace(/[-_]/g, "").toLowerCase();
  return PRIVATE_EXPORT_FIELDS.has(normalizedKey)
    || normalizedKey.startsWith("auth")
    || /(?:token|secret|password|credential)$/.test(normalizedKey);
}

function removePrivateExportFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(removePrivateExportFields);
  if (!value || typeof value !== "object") return value;

  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !isPrivateExportField(key))
      .map(([key, entry]) => [key, removePrivateExportFields(entry)]),
  );
}

function serializeAudioPrompt(value: TestQuestion["audioPrompt"] | TestQuestionGroup["audioPrompt"]) {
  if (!value) return undefined;
  return {
    title: value.title,
    instructions: value.instructions,
    ...(value.audioUrl !== undefined ? { audioUrl: value.audioUrl } : {}),
    ...(value.sampleDescription !== undefined ? { sampleDescription: value.sampleDescription } : {}),
    ...(value.transcript !== undefined ? { transcript: value.transcript } : {}),
    ...(value.allowStudentTranscript !== undefined
      ? { allowStudentTranscript: value.allowStudentTranscript }
      : {}),
  };
}

function serializeQuestion(question: TestQuestion) {
  return {
    id: question.id,
    type: question.type,
    prompt: question.prompt,
    ...(question.responseMode !== undefined ? { responseMode: question.responseMode } : {}),
    ...(question.deliveryMode !== undefined ? { deliveryMode: question.deliveryMode } : {}),
    ...(question.audioUrl !== undefined ? { audioUrl: question.audioUrl } : {}),
    ...(question.transcript !== undefined ? { transcript: question.transcript } : {}),
    ...(question.options !== undefined ? { options: question.options } : {}),
    ...(question.correctAnswer !== undefined ? { correctAnswer: question.correctAnswer } : {}),
    ...(question.placeholder !== undefined ? { placeholder: question.placeholder } : {}),
    ...(question.audioPrompt ? { audioPrompt: serializeAudioPrompt(question.audioPrompt) } : {}),
  };
}

function serializeGroup(group: TestQuestionGroup) {
  return {
    id: group.id,
    ...(group.icon !== undefined ? { icon: group.icon } : {}),
    title: group.title,
    instructions: group.instructions,
    ...(group.matchingOptions !== undefined ? { matchingOptions: group.matchingOptions } : {}),
    ...(group.passage !== undefined ? { passage: group.passage } : {}),
    ...(group.responseMode !== undefined ? { responseMode: group.responseMode } : {}),
    ...(group.deliveryMode !== undefined ? { deliveryMode: group.deliveryMode } : {}),
    ...(group.audioUrl !== undefined ? { audioUrl: group.audioUrl } : {}),
    ...(group.transcript !== undefined ? { transcript: group.transcript } : {}),
    ...(group.audioPrompt ? { audioPrompt: serializeAudioPrompt(group.audioPrompt) } : {}),
    questions: group.questions.map(serializeQuestion),
  };
}

function serializeSection(section: TestSection) {
  return {
    id: section.id,
    ...(section.icon !== undefined ? { icon: section.icon } : {}),
    skill: section.skill,
    title: section.title,
    timeLimitMinutes: section.timeLimitMinutes,
    groups: section.groups.map(serializeGroup),
  };
}

export function serializeTestDefinition(test: TestDefinition) {
  return removePrivateExportFields({
    examFamily: test.examFamily,
    track: test.track,
    title: test.title,
    description: test.description,
    timeLimits: { totalMinutes: test.timeLimits.totalMinutes },
    ...(test.freezeOnTimeExpiry !== undefined ? { freezeOnTimeExpiry: test.freezeOnTimeExpiry } : {}),
    ...(test.trackingMode !== undefined ? { trackingMode: test.trackingMode } : {}),
    ...(test.expiryBehavior !== undefined ? { expiryBehavior: test.expiryBehavior } : {}),
    ...(test.overtimeCapRatio !== undefined ? { overtimeCapRatio: test.overtimeCapRatio } : {}),
    ...(test.clampOvertimeAtCap !== undefined ? { clampOvertimeAtCap: test.clampOvertimeAtCap } : {}),
    ...(test.softExpiryMessage !== undefined ? { softExpiryMessage: test.softExpiryMessage } : {}),
    sections: test.sections.map(serializeSection),
  });
}

export function serializeLessonDefinition(payload: Record<string, unknown>) {
  return removePrivateExportFields(payload);
}

export function formatBuilderJson(payload: unknown): string {
  return JSON.stringify(payload, null, 2);
}

function slugifyFilename(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "") || "export";
}

export function downloadBuilderJson(title: string, payload: unknown): void {
  const filename = slugifyFilename(title);
  const json = formatBuilderJson(payload);
  const url = URL.createObjectURL(new Blob([json], { type: "application/json;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${filename}.json`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
