import type {
  CanonicalEvaluationMode,
  CanonicalTaskResponse,
  CanonicalTaskType,
  EvaluatableTaskContract,
} from "@/types/evaluation-contract";

const STAGE_ORDER = ["warm_up", "lesson", "listening", "reading", "writing", "speaking"] as const;
const STAGE_TITLES: Record<string, string> = {
  warm_up: "Warm-up",
  lesson: "Lesson",
  listening: "Listening",
  reading: "Reading",
  writing: "Writing",
  speaking: "Speaking",
};
const TASK_TYPES: CanonicalTaskType[] = [
  "mcq",
  "true_false_ng",
  "matching",
  "cloze",
  "short_answer",
  "writing",
  "speaking_voice",
];

type DataRecord = Record<string, unknown>;

export interface CanonicalTaskMapperOptions {
  shortAnswerEvaluationMode?: CanonicalEvaluationMode;
}

function isRecord(value: unknown): value is DataRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function canonicalStageId(value: unknown): string | undefined {
  const stageId = text(value)?.toLowerCase();
  switch (stageId) {
    case "warm_up":
    case "warmup":
    case "stage_1":
    case "step_0":
      return "warm_up";
    case "lesson":
    case "stage_2":
    case "step_1":
      return "lesson";
    case "listening":
    case "stage_3":
    case "step_2":
      return "listening";
    case "reading":
    case "stage_4":
    case "step_3":
      return "reading";
    case "writing":
    case "stage_5":
    case "step_4":
      return "writing";
    case "speaking":
    case "stage_6":
    case "step_5":
      return "speaking";
    default:
      return stageId;
  }
}

function normalizeTaskType(value: unknown): CanonicalTaskType | undefined {
  if (typeof value !== "string") return undefined;
  const type = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
  switch (type) {
    case "mcq":
    case "multiple_choice":
      return "mcq";
    case "true_false_ng":
    case "true_false_not_given":
      return "true_false_ng";
    case "matching":
      return "matching";
    case "cloze":
    case "fill_in_the_blank":
    case "fill_in_the_blanks":
      return "cloze";
    case "short_answer":
    case "open_ended":
      return "short_answer";
    case "writing":
      return "writing";
    case "speaking_voice":
      return "speaking_voice";
    default:
      return undefined;
  }
}

function hasCanonicalTaskShape(value: unknown, requireVersion: boolean): value is DataRecord {
  return isRecord(value)
    && (!requireVersion || value.contractVersion === 2)
    && Boolean(text(value.taskId))
    && Boolean(canonicalStageId(value.stageId))
    && Boolean(normalizeTaskType(value.taskType));
}

function containsV2Task(value: unknown, seen = new WeakSet<object>()): boolean {
  if (Array.isArray(value)) {
    if (seen.has(value)) return false;
    seen.add(value);
    return value.some((item) => containsV2Task(item, seen));
  }
  if (!isRecord(value) || seen.has(value)) return false;
  if (hasCanonicalTaskShape(value, true)) return true;
  seen.add(value);
  return Object.entries(value).some(([key, child]) => (
    key !== "taskResponses" && key !== "task_responses" && containsV2Task(child, seen)
  ));
}

function hasModuleVersion(source: unknown): boolean {
  return isRecord(source)
    && (source.contractVersion === 2
      || (isRecord(source.content) && source.content.contractVersion === 2));
}

export function isContractV2Module(source: unknown): boolean {
  return hasModuleVersion(source) || containsV2Task(source);
}

function instructionParts(value: unknown): string[] {
  if (typeof value === "string") return value.trim() ? [value.trim()] : [];
  if (Array.isArray(value)) return value.flatMap(instructionParts);
  if (!isRecord(value) || value.enabled === false || value.is_active === false) return [];
  return [
    ...instructionParts(value.text),
    ...instructionParts(value.instructions),
    ...instructionParts(value.guidance),
  ];
}

export function normalizeInstructions(...values: unknown[]): string | undefined {
  const parts = values.flatMap(instructionParts);
  return parts.length ? [...new Set(parts)].join("\n") : undefined;
}

function answerText(value: unknown): string | undefined {
  if (typeof value === "string") return value.trim() || undefined;
  if (Array.isArray(value)) {
    const answers = value.map(answerText).filter((answer): answer is string => Boolean(answer));
    return answers.length ? answers.join("\n") : undefined;
  }
  if (!isRecord(value)) return undefined;
  const left = text(value.left);
  const right = text(value.right);
  if (left && right) return `${left}: ${right}`;
  return answerText(value.text) || answerText(value.answer);
}

export function normalizeModelAnswer(...values: unknown[]): string | null | undefined {
  let explicitNull = false;
  for (const value of values) {
    if (value === null) {
      explicitNull = true;
      continue;
    }
    const answer = answerText(value);
    if (answer) return answer;
  }
  return explicitNull ? null : undefined;
}

export function normalizeReferenceTranscript(...values: unknown[]): string | null | undefined {
  for (const value of values) {
    if (value === null) return null;
    if (typeof value === "string" && value.trim()) return value.trim();
    if (isRecord(value) && typeof value.text === "string" && value.text.trim()) {
      return value.text.trim();
    }
  }
  return undefined;
}

export function normalizeAudioUrls(value: unknown): string[] {
  const candidates = Array.isArray(value) ? value : [value];
  const urls = candidates.flatMap((candidate) => {
    if (typeof candidate === "string") return [candidate.trim()];
    if (!isRecord(candidate)) return [];
    const url = candidate.url ?? candidate.audioUrl ?? candidate.audio_url;
    return typeof url === "string" ? [url.trim()] : [];
  });
  return [...new Set(urls.filter(Boolean))];
}

function evaluationModeFor(
  taskType: CanonicalTaskType,
  options: CanonicalTaskMapperOptions,
): CanonicalEvaluationMode {
  switch (taskType) {
    case "mcq":
    case "true_false_ng":
    case "matching":
    case "cloze":
      return "quick";
    case "short_answer":
      return options.shortAnswerEvaluationMode || "rubric";
    case "writing":
    case "speaking_voice":
      return "rubric";
  }
}

function promptText(source: DataRecord): string {
  const candidates = [
    source.promptText,
    source.questionPrompt,
    source.question_prompt,
    source.prompt,
    source.question,
    source.textWithBlanks,
    source.text_with_blanks,
    source.text,
    source.body,
  ];
  return candidates.map(text).find(Boolean) || "";
}

function makeTask(
  source: DataRecord,
  taskId: string,
  stageId: string,
  stageTitle: string,
  taskType: CanonicalTaskType,
  orderIndex: number,
  options: CanonicalTaskMapperOptions,
  prompt = promptText(source),
  title = text(source.title),
  extraInstructions?: unknown,
): EvaluatableTaskContract {
  const task: EvaluatableTaskContract = {
    contractVersion: 2,
    taskId,
    stageId,
    stageTitle,
    orderIndex,
    taskType,
    evaluationMode: evaluationModeFor(taskType, options),
    title: title || prompt || `${stageTitle} task ${orderIndex + 1}`,
    promptText: prompt,
  };
  const instructions = normalizeInstructions(source.instructions, source.guidance, extraInstructions);
  const modelAnswer = normalizeModelAnswer(
    source.modelAnswer,
    source.model_answer,
    source.correctAnswer,
    source.correct_answer,
    source.sample_answer,
    source.answer,
    source.answers,
  );
  const referenceTranscript = normalizeReferenceTranscript(
    source.referenceTranscript,
    source.reference_transcript,
    source.transcript,
  );
  const range = isRecord(source.wordCountRange) ? source.wordCountRange : undefined;
  const min = typeof range?.min === "number"
    ? range.min
    : typeof source.minWordCount === "number"
      ? source.minWordCount
      : typeof source.min_words === "number" ? source.min_words : undefined;
  const max = typeof range?.max === "number"
    ? range.max
    : typeof source.maxWordCount === "number" ? source.maxWordCount : undefined;

  if (instructions) task.instructions = instructions;
  if (modelAnswer !== undefined) task.modelAnswer = modelAnswer;
  if (referenceTranscript !== undefined) task.referenceTranscript = referenceTranscript;
  if (min !== undefined || max !== undefined) {
    task.wordCountRange = { ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) };
  }
  return task;
}

function isVoiceResponseBlock(source: DataRecord): boolean {
  const config = isRecord(source.studentResponseConfig) ? source.studentResponseConfig : undefined;
  const allowedTypes = Array.isArray(config?.allowedTypes) ? config.allowedTypes : [];
  return source.allowStudentVoiceResponse === true
    || ((source.hasStudentResponseInput === true || config?.enabled === true)
      && (source.studentResponseType === "voice"
        || source.studentResponseType === "audio"
        || allowedTypes.includes("audio")));
}

function questionTask(
  question: DataRecord,
  stageId: string,
  stageTitle: string,
  orderIndex: number,
  options: CanonicalTaskMapperOptions,
  defaultType?: CanonicalTaskType,
  fallbackTitle?: string,
): EvaluatableTaskContract | undefined {
  const taskId = text(question.taskId ?? question.id);
  const taskType = normalizeTaskType(question.taskType ?? question.type ?? question.question_type) || defaultType;
  if (!taskId || !taskType || question.enabled === false || question.is_active === false) return undefined;
  return makeTask(
    question,
    taskId,
    stageId,
    stageTitle,
    taskType,
    orderIndex,
    options,
    promptText(question),
    text(question.title) || fallbackTitle,
  );
}

function mapBlock(
  block: DataRecord,
  stageId: string,
  stageTitle: string,
  orderIndex: number,
  options: CanonicalTaskMapperOptions,
): EvaluatableTaskContract[] {
  if (block.enabled === false || block.is_active === false) return [];
  const type = text(block.type);
  if (type === "quiz" && Array.isArray(block.questions)) {
    return block.questions.flatMap((question, index) => {
      if (!isRecord(question)) return [];
      const task = questionTask(question, stageId, stageTitle, orderIndex + index, options, undefined, text(block.title));
      return task ? [task] : [];
    });
  }

  const taskId = text(block.taskId ?? block.id);
  if (!taskId) return [];
  if (type === "writing") {
    return [makeTask(block, taskId, stageId, stageTitle, "writing", orderIndex, options)];
  }
  if (type === "fill-in-the-blanks") {
    return [makeTask(block, taskId, stageId, stageTitle, "cloze", orderIndex, options)];
  }
  if (type === "question") {
    const task = questionTask(block, stageId, stageTitle, orderIndex, options, "mcq");
    return task ? [task] : [];
  }
  if (stageId === "speaking" && (type === "audio" || type === "text") && isVoiceResponseBlock(block)) {
    return [makeTask(block, taskId, stageId, stageTitle, "speaking_voice", orderIndex, options)];
  }
  return [];
}

function canonicalStageEntries(lesson: DataRecord): Array<{ id: string; title: string; source: DataRecord }> {
  const content = isRecord(lesson.content) ? lesson.content : lesson;
  const stageArray = [lesson.stages, lesson.steps, content.stages, content.steps]
    .find((value) => Array.isArray(value) && value.length > 0);
  if (Array.isArray(stageArray)) {
    return stageArray
      .map((item, index) => ({ item, index }))
      .sort((left, right) => {
        const leftOrder = isRecord(left.item) && typeof left.item.orderIndex === "number" ? left.item.orderIndex : left.index;
        const rightOrder = isRecord(right.item) && typeof right.item.orderIndex === "number" ? right.item.orderIndex : right.index;
        return leftOrder - rightOrder || left.index - right.index;
      })
      .flatMap(({ item }) => {
        if (!isRecord(item) || item.enabled === false || item.is_active === false) return [];
        const id = canonicalStageId(item.stageId ?? item.stage_id ?? item.stepId ?? item.step_id ?? item.id);
        if (!id) return [];
        return [{
          id,
          title: text(item.stageTitle ?? item.title) || STAGE_TITLES[id] || id,
          source: isRecord(item.content) ? item.content : item,
        }];
      });
  }

  const containers = [
    content,
    isRecord(lesson.stages) ? lesson.stages : undefined,
    isRecord(lesson.steps) ? lesson.steps : undefined,
    isRecord(content.stages) ? content.stages : undefined,
    isRecord(content.steps) ? content.steps : undefined,
  ];
  return STAGE_ORDER.flatMap((stageId) => {
    const stage = containers.map((container) => container?.[stageId]).find(isRecord);
    if (!stage || stage.enabled === false || stage.is_active === false) return [];
    return [{
      id: stageId,
      title: text(stage.stageTitle ?? stage.title) || STAGE_TITLES[stageId],
      source: stage,
    }];
  });
}

function collectTaskRecords(
  source: unknown,
  requireVersion: boolean,
  results: DataRecord[] = [],
  seen = new WeakSet<object>(),
): DataRecord[] {
  if (Array.isArray(source)) {
    if (seen.has(source)) return results;
    seen.add(source);
    source.forEach((item) => collectTaskRecords(item, requireVersion, results, seen));
    return results;
  }
  if (!isRecord(source) || seen.has(source)) return results;
  if (hasCanonicalTaskShape(source, requireVersion)) {
    results.push(source);
    return results;
  }
  seen.add(source);
  Object.entries(source).forEach(([key, child]) => {
    if (key !== "taskResponses" && key !== "task_responses") {
      collectTaskRecords(child, requireVersion, results, seen);
    }
  });
  return results;
}

function mapCanonicalTask(
  source: DataRecord,
  orderIndex: number,
  options: CanonicalTaskMapperOptions,
): EvaluatableTaskContract | undefined {
  const taskId = text(source.taskId);
  const stageId = canonicalStageId(source.stageId);
  const taskType = normalizeTaskType(source.taskType);
  if (!taskId || !stageId || !taskType) return undefined;
  return makeTask(
    source,
    taskId,
    stageId,
    text(source.stageTitle) || STAGE_TITLES[stageId] || stageId,
    taskType,
    orderIndex,
    options,
    promptText(source),
    text(source.title),
  );
}

function mapExplicitTasks(source: unknown, requireVersion: boolean, options: CanonicalTaskMapperOptions): EvaluatableTaskContract[] {
  const tasks = collectTaskRecords(source, requireVersion)
    .map((task, index) => mapCanonicalTask(
      task,
      typeof task.orderIndex === "number" ? task.orderIndex : index,
      options,
    ))
    .filter((task): task is EvaluatableTaskContract => Boolean(task));
  const ranks = new Map<string, number>(STAGE_ORDER.map((stageId, index) => [stageId, index]));
  return tasks
    .map((task, index) => ({ task, index }))
    .sort((left, right) => {
      const stageDifference = (ranks.get(left.task.stageId) ?? Number.MAX_SAFE_INTEGER)
        - (ranks.get(right.task.stageId) ?? Number.MAX_SAFE_INTEGER);
      return stageDifference || left.task.orderIndex - right.task.orderIndex || left.index - right.index;
    })
    .map(({ task }, orderIndex) => ({ ...task, orderIndex }));
}

function mapMarkedLesson(lesson: DataRecord, options: CanonicalTaskMapperOptions): EvaluatableTaskContract[] {
  const tasks: EvaluatableTaskContract[] = [];
  for (const stage of canonicalStageEntries(lesson)) {
    const startIndex = tasks.length;
    if (Array.isArray(stage.source.tasks)) {
        const stageTasks = stage.source.tasks
          .filter((task): task is DataRecord => isRecord(task)
            && Boolean(text(task.taskId))
            && Boolean(normalizeTaskType(task.taskType)))
          .map((task, index) => mapCanonicalTask({
            ...task,
            stageId: canonicalStageId(task.stageId) || stage.id,
            stageTitle: text(task.stageTitle) || stage.title,
          }, typeof task.orderIndex === "number" ? task.orderIndex : startIndex + index, options))
          .map((task, index) => task ? { task, index } : undefined)
          .filter((item): item is { task: EvaluatableTaskContract; index: number } => Boolean(item))
          .sort((left, right) => left.task.orderIndex - right.task.orderIndex || left.index - right.index)
          .map(({ task }, index) => ({ ...task, orderIndex: startIndex + index }));
      if (stageTasks.length) {
        tasks.push(...stageTasks);
        continue;
      }
    }
    if (Array.isArray(stage.source.blocks)) {
      for (const block of stage.source.blocks) {
        if (isRecord(block)) tasks.push(...mapBlock(block, stage.id, stage.title, tasks.length, options));
      }
    }
    const questions = Array.isArray(stage.source.questions)
      ? stage.source.questions
      : stage.id === "reading" && Array.isArray(stage.source.analytical_questions)
        ? stage.source.analytical_questions
        : [];
    for (const question of questions) {
      if (!isRecord(question)) continue;
      const defaultType = Array.isArray(question.options) ? "mcq" : "short_answer";
      const task = questionTask(question, stage.id, stage.title, tasks.length, options, defaultType);
      if (task) tasks.push(task);
    }
  }
  return tasks.map((task, orderIndex) => ({ ...task, orderIndex }));
}

export function buildCanonicalTasksFromLessonV2(
  lesson: unknown,
  options: CanonicalTaskMapperOptions = {},
): EvaluatableTaskContract[] {
  if (!isRecord(lesson) || !isContractV2Module(lesson)) {
    return Array.isArray(lesson) && isContractV2Module(lesson)
      ? mapExplicitTasks(lesson, true, options)
      : [];
  }
  if (!hasModuleVersion(lesson)) return mapExplicitTasks(lesson, true, options);
  const mappedLessonTasks = mapMarkedLesson(lesson, options);
  return mappedLessonTasks.length ? mappedLessonTasks : mapExplicitTasks(lesson, false, options);
}

function normalizePairs(value: unknown): CanonicalTaskResponse["pairs"] {
  if (!Array.isArray(value)) return undefined;
  const pairs = value.flatMap((item) => {
    if (!isRecord(item)) return [];
    const left = text(item.left);
    const right = text(item.right);
    return left && right ? [{ left, right }] : [];
  });
  return pairs.length ? pairs : undefined;
}

export function resolveCanonicalResponse(
  submissionsAnswers: unknown,
  taskId: string,
): CanonicalTaskResponse | undefined {
  if (!isRecord(submissionsAnswers) || !isRecord(submissionsAnswers.taskResponses)) return undefined;
  const taskResponses = submissionsAnswers.taskResponses;
  if (!Object.prototype.hasOwnProperty.call(taskResponses, taskId)) return undefined;
  const value = taskResponses[taskId];
  if (typeof value === "string") return { taskId, text: value };
  if (!isRecord(value)) return undefined;

  const response: CanonicalTaskResponse = { taskId };
  if (typeof value.text === "string") response.text = value.text;
  if (typeof value.selectedOption === "string") response.selectedOption = value.selectedOption;
  const pairs = normalizePairs(value.pairs);
  if (pairs) response.pairs = pairs;
  if (Array.isArray(value.blanks)) response.blanks = value.blanks.filter((blank): blank is string => typeof blank === "string");
  const audioUrls = normalizeAudioUrls(value.audioUrls);
  if (audioUrls.length) response.audioUrls = audioUrls;
  if (typeof value.transcript === "string") response.transcript = value.transcript;
  return response;
}
