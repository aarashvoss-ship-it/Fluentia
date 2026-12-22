import type {
  ExamFamily,
  TestAudioPrompt,
  TestDefinition,
  TestQuestion,
  TestQuestionGroup,
  TestSection,
  TestSkill,
  TestExpiryBehavior,
  TestTrackingMode,
  TestTrack,
} from "@/types/tests";
import { getDefaultSectionMinutes } from "@/types/tests";

const TEST_TRACKS = new Set<TestTrack>([
  "full",
  "lite",
  "listening",
  "reading",
  "writing",
  "speaking",
]);
const TEST_SKILLS = new Set<TestSkill>([
  "listening",
  "reading",
  "writing",
  "speaking",
]);
const QUESTION_TYPES = new Set<TestQuestion["type"]>([
  "multiple_choice",
  "short_answer",
  "long_answer",
  "true_false_not_given",
  "yes_no_not_given",
  "fill_in_the_blank",
  "matching",
]);
const TRACKING_MODES = new Set<TestTrackingMode>(["active_tab", "wall_clock"]);
const EXPIRY_BEHAVIORS = new Set<TestExpiryBehavior>(["overtime", "freeze", "auto_submit"]);

const TRUE_FALSE_ANSWERS = new Set(["True", "False", "Not Given"]);
const YES_NO_ANSWERS = new Set(["Yes", "No", "Not Given"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requiredText(
  value: unknown,
  path: string,
  errors: string[],
): string {
  if (typeof value !== "string" || !value.trim()) {
    errors.push(`${path} is required.`);
    return "";
  }
  return value.trim();
}

function positiveNumber(
  value: unknown,
  path: string,
  errors: string[],
  optional = false,
): number | undefined {
  if (optional && (value === undefined || value === null || value === "")) {
    return undefined;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0 || value > 1440) {
    errors.push(`${path} must be a whole number between 1 and 1440.`);
    return undefined;
  }
  return value;
}

function optionalIconName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const name = value.trim();
  return /^[A-Z][A-Za-z0-9]{0,63}$/.test(name) ? name : undefined;
}

function parseAudioPrompt(
  value: unknown,
  path: string,
  errors: string[],
): TestAudioPrompt | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) {
    errors.push(`${path} must be an object.`);
    return undefined;
  }
  const title = requiredText(value.title, `${path}.title`, errors);
  const instructions = requiredText(value.instructions, `${path}.instructions`, errors);
  if (value.allowStudentTranscript !== undefined && typeof value.allowStudentTranscript !== "boolean") {
    errors.push(`${path}.allowStudentTranscript must be a boolean.`);
  }
  const optionalFields: Partial<TestAudioPrompt> = {};
  for (const field of ["audioUrl", "sampleDescription", "transcript"] as const) {
    if (value[field] !== undefined && typeof value[field] !== "string") {
      errors.push(`${path}.${field} must be text.`);
    } else if (field === "audioUrl" && typeof value[field] === "string") {
      optionalFields[field] = value[field];
    } else if (typeof value[field] === "string" && value[field].trim()) {
      optionalFields[field] = value[field].trim();
    }
  }
  return { ...value, title, instructions, ...optionalFields };
}

function parseQuestion(
  value: unknown,
  path: string,
  errors: string[],
  identifiers: Set<string>,
  matchingOptions?: string[],
): TestQuestion | undefined {
  if (!isRecord(value)) {
    errors.push(`${path} must be an object.`);
    return undefined;
  }
  const id = requiredText(value.id, `${path}.id`, errors);
  if (id && identifiers.has(id)) errors.push(`${path}.id must be unique.`);
  if (id) identifiers.add(id);
  const prompt = requiredText(value.prompt, `${path}.prompt`, errors);
  if (!QUESTION_TYPES.has(value.type as TestQuestion["type"])) {
    errors.push(`${path}.type must be one of the supported IELTS question types.`);
  }
  const type = QUESTION_TYPES.has(value.type as TestQuestion["type"])
    ? value.type as TestQuestion["type"]
    : "short_answer";
  let options: string[] | undefined;
  if (value.options !== undefined) {
    if (!Array.isArray(value.options) || value.options.some((option) => typeof option !== "string")) {
      errors.push(`${path}.options must be an array of text options.`);
    } else {
      options = value.options.map((option) => option.trim()).filter(Boolean);
    }
  }
  if (type === "multiple_choice" && (!options || options.length < 2)) {
    errors.push(`${path}.options needs at least two choices for a multiple-choice question.`);
  }
  if (type === "matching" && (!matchingOptions || matchingOptions.length < 2)) {
    errors.push(`${path} requires at least two shared group matchingOptions.`);
  }
  let correctAnswer: string | undefined;
  if (value.correctAnswer !== undefined) {
    if (typeof value.correctAnswer !== "string") {
      errors.push(`${path}.correctAnswer must be text.`);
    } else if (value.correctAnswer.trim()) {
      correctAnswer = value.correctAnswer.trim();
      if (type === "multiple_choice" && options && !options.includes(correctAnswer)) {
        errors.push(`${path}.correctAnswer must match one of its options.`);
      }
      if (type === "matching" && matchingOptions && !matchingOptions.includes(correctAnswer)) {
        errors.push(`${path}.correctAnswer must match one of the group's matchingOptions.`);
      }
      if (type === "true_false_not_given" && !TRUE_FALSE_ANSWERS.has(correctAnswer)) {
        errors.push(`${path}.correctAnswer must be True, False, or Not Given.`);
      }
      if (type === "yes_no_not_given" && !YES_NO_ANSWERS.has(correctAnswer)) {
        errors.push(`${path}.correctAnswer must be Yes, No, or Not Given.`);
      }
    }
  }
  if (value.placeholder !== undefined && typeof value.placeholder !== "string") {
    errors.push(`${path}.placeholder must be text.`);
  }
  const audioPrompt = parseAudioPrompt(value.audioPrompt, `${path}.audioPrompt`, errors);
  const { audioPrompt: _audioPrompt, ...questionFields } = value;
  return {
    ...questionFields,
    id,
    type,
    prompt,
    ...(options ? { options } : {}),
    ...(correctAnswer ? { correctAnswer } : {}),
    ...(typeof value.placeholder === "string" && value.placeholder.trim()
      ? { placeholder: value.placeholder.trim() }
      : {}),
    ...(audioPrompt ? { audioPrompt } : {}),
  };
}

function parseGroup(
  value: unknown,
  path: string,
  errors: string[],
  identifiers: Set<string>,
): TestQuestionGroup | undefined {
  if (!isRecord(value)) {
    errors.push(`${path} must be an object.`);
    return undefined;
  }
  const id = requiredText(value.id, `${path}.id`, errors);
  if (id && identifiers.has(id)) errors.push(`${path}.id must be unique.`);
  if (id) identifiers.add(id);
  const icon = optionalIconName(value.icon);
  const title = requiredText(value.title, `${path}.title`, errors);
  const instructions = requiredText(value.instructions, `${path}.instructions`, errors);
  let matchingOptions: string[] | undefined;
  if (value.matchingOptions !== undefined) {
    if (!Array.isArray(value.matchingOptions) || value.matchingOptions.some((option) => typeof option !== "string")) {
      errors.push(`${path}.matchingOptions must be an array of text options.`);
    } else {
      matchingOptions = value.matchingOptions.map((option) => option.trim()).filter(Boolean);
    }
  }
  let passage: TestQuestionGroup["passage"];
  if (value.passage !== undefined && value.passage !== null) {
    if (!isRecord(value.passage)) {
      errors.push(`${path}.passage must be an object.`);
    } else {
      passage = {
        title: requiredText(value.passage.title, `${path}.passage.title`, errors),
        body: requiredText(value.passage.body, `${path}.passage.body`, errors),
      };
    }
  }
  const audioPrompt = parseAudioPrompt(value.audioPrompt, `${path}.audioPrompt`, errors);
  const { audioPrompt: _audioPrompt, ...groupFields } = value;
  if (!Array.isArray(value.questions) || value.questions.length === 0) {
    errors.push(`${path}.questions must contain at least one question.`);
  }
  const questions = Array.isArray(value.questions)
    ? value.questions
      .map((question, index) =>
        parseQuestion(question, `${path}.questions[${index}]`, errors, identifiers, matchingOptions),
      )
      .filter((question): question is TestQuestion => question !== undefined)
    : [];
  return {
    ...groupFields,
    id,
    ...(icon ? { icon } : {}),
    title,
    instructions,
    ...(matchingOptions ? { matchingOptions } : {}),
    ...(passage ? { passage } : {}),
    ...(audioPrompt ? { audioPrompt } : {}),
    questions,
  };
}

function parseSection(
  value: unknown,
  path: string,
  errors: string[],
  identifiers: Set<string>,
  track: TestTrack,
): TestSection | undefined {
  if (!isRecord(value)) {
    errors.push(`${path} must be an object.`);
    return undefined;
  }
  const id = requiredText(value.id, `${path}.id`, errors);
  if (id && identifiers.has(id)) errors.push(`${path}.id must be unique.`);
  if (id) identifiers.add(id);
  const icon = optionalIconName(value.icon);
  const title = requiredText(value.title, `${path}.title`, errors);
  if (!TEST_SKILLS.has(value.skill as TestSkill)) {
    errors.push(`${path}.skill must be listening, reading, writing, or speaking.`);
  }
  const skill = TEST_SKILLS.has(value.skill as TestSkill)
    ? value.skill as TestSkill
    : "reading";
  const parsedTimeLimitMinutes = positiveNumber(
    value.timeLimitMinutes,
    `${path}.timeLimitMinutes`,
    errors,
  );
  const timeLimitMinutes = parsedTimeLimitMinutes ?? getDefaultSectionMinutes(track, skill);
  if (!Array.isArray(value.groups) || value.groups.length === 0) {
    errors.push(`${path}.groups must contain at least one question group.`);
  }
  const groups = Array.isArray(value.groups)
    ? value.groups
      .map((group, index) =>
        parseGroup(group, `${path}.groups[${index}]`, errors, identifiers),
      )
      .filter((group): group is TestQuestionGroup => group !== undefined)
    : [];
  return {
    ...value,
    id,
    ...(icon ? { icon } : {}),
    skill,
    title,
    timeLimitMinutes,
    groups,
  };
}

export type TestDefinitionValidation =
  | { valid: true; definition: TestDefinition }
  | { valid: false; errors: string[] };

export function validateTestDefinition(value: unknown): TestDefinitionValidation {
  if (!isRecord(value)) {
    return { valid: false, errors: ["The test definition must be a JSON object."] };
  }

  const errors: string[] = [];
  const examFamily = requiredText(value.examFamily, "examFamily", errors) as ExamFamily;
  if (!TEST_TRACKS.has(value.track as TestTrack)) {
    errors.push("track must be full, lite, listening, reading, writing, or speaking.");
  }
  const track = TEST_TRACKS.has(value.track as TestTrack)
    ? value.track as TestTrack
    : "full";
  const title = requiredText(value.title, "title", errors);
  const description = requiredText(value.description, "description", errors);
  const freezeOnTimeExpiry = value.freezeOnTimeExpiry === undefined
    ? false
    : value.freezeOnTimeExpiry;
  if (typeof freezeOnTimeExpiry !== "boolean") {
    errors.push("freezeOnTimeExpiry must be a boolean.");
  }
  const trackingMode = value.trackingMode === undefined
    ? "active_tab"
    : value.trackingMode;
  if (!TRACKING_MODES.has(trackingMode as TestTrackingMode)) {
    errors.push("trackingMode must be active_tab or wall_clock.");
  }
  const expiryBehavior = value.expiryBehavior === undefined
    ? freezeOnTimeExpiry === true ? "freeze" : "overtime"
    : value.expiryBehavior;
  if (!EXPIRY_BEHAVIORS.has(expiryBehavior as TestExpiryBehavior)) {
    errors.push("expiryBehavior must be overtime, freeze, or auto_submit.");
  }
  const overtimeCapRatio = value.overtimeCapRatio === undefined
    ? 1 / 3
    : value.overtimeCapRatio;
  if (typeof overtimeCapRatio !== "number" || !Number.isFinite(overtimeCapRatio)
    || overtimeCapRatio <= 0 || overtimeCapRatio > 1) {
    errors.push("overtimeCapRatio must be a number greater than 0 and at most 1.");
  }
  const clampOvertimeAtCap = value.clampOvertimeAtCap === undefined
    ? true
    : value.clampOvertimeAtCap;
  if (typeof clampOvertimeAtCap !== "boolean") {
    errors.push("clampOvertimeAtCap must be a boolean.");
  }
  const softExpiryMessage = value.softExpiryMessage === undefined
    ? "Time has expired. You can continue working during overtime."
    : value.softExpiryMessage;
  if (typeof softExpiryMessage !== "string" || softExpiryMessage.length > 500) {
    errors.push("softExpiryMessage must be text no longer than 500 characters.");
  }
  if (!isRecord(value.timeLimits)) {
    errors.push("timeLimits must be an object.");
  }
  const timeLimits = isRecord(value.timeLimits) ? value.timeLimits : {};
  const totalMinutes = positiveNumber(
    timeLimits.totalMinutes,
    "timeLimits.totalMinutes",
    errors,
    true,
  );
  if (!Array.isArray(value.sections) || value.sections.length === 0) {
    errors.push("sections must contain at least one section.");
  }
  const identifiers = new Set<string>();
  const sections = Array.isArray(value.sections)
    ? value.sections
      .map((section, index) =>
        parseSection(section, `sections[${index}]`, errors, identifiers, track),
      )
      .filter((section): section is TestSection => section !== undefined)
    : [];
  const calculatedTotalMinutes = sections.reduce(
    (total, section) => total + section.timeLimitMinutes,
    0,
  );
  const id =
    typeof value.id === "string" && value.id.trim()
      ? value.id.trim()
      : "draft-test";

  if (errors.length > 0) return { valid: false, errors };

  return {
    valid: true,
    definition: {
      ...value,
      id,
      examFamily,
      track,
      title,
      description,
      timeLimits: {
        ...timeLimits,
        totalMinutes: calculatedTotalMinutes || totalMinutes || 1,
      },
      freezeOnTimeExpiry: expiryBehavior === "freeze",
      trackingMode: trackingMode as TestTrackingMode,
      expiryBehavior: expiryBehavior as TestExpiryBehavior,
      overtimeCapRatio: overtimeCapRatio as number,
      clampOvertimeAtCap: clampOvertimeAtCap as boolean,
      softExpiryMessage: softExpiryMessage as string,
      sections,
    },
  };
}
