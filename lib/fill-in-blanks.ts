import type { ExerciseQuestionType } from "@/types/lesson";

export const FILL_IN_BLANKS_PATTERN = /\[([^\]]+)\]/g;
const QUIZ_QUESTION_TYPES: ExerciseQuestionType[] = [
  "multiple_choice",
  "true_false_not_given",
  "fill_in_the_blanks",
  "short_answer",
  "matching",
];

export interface FillInBlank {
  answer: string;
  start: number;
  end: number;
}

export function getFillBlankWidthCh({
  currentValue,
  expectedAnswers,
  placeholder,
  wordBank,
  blankCount,
}: {
  currentValue: string;
  expectedAnswers: string[];
  placeholder: string;
  wordBank: string[];
  blankCount: number;
}): number {
  const normalize = (value: string) => value.trim().toLocaleLowerCase();
  const expected = expectedAnswers.filter(Boolean);
  const expectedSet = new Set(expected.map(normalize));
  const matchingWordBank = wordBank.filter((word) => expectedSet.has(normalize(word)));
  const relevantWordBank = matchingWordBank.length > 0
    ? matchingWordBank
    : blankCount === 1
      ? wordBank
      : [];
  const candidateLengths = [
    currentValue,
    placeholder,
    ...expected,
    ...relevantWordBank,
  ].map((value) => Array.from(value).length + 2);

  return Math.max(7, ...candidateLengths);
}

export function getQuizQuestionPrompt(question: object): string {
  const record = question as Record<string, unknown>;
  const candidates = [record.text, record.prompt, record.question];
  if (normalizeQuizQuestionType(record.type, record.question_type) !== "fill_in_the_blanks") {
    const prompt = candidates.find((value) => typeof value === "string" && value.trim().length > 0);
    return typeof prompt === "string" ? prompt : "";
  }

  const explicitBlankText = [
    record.textWithBlanks,
    record.text_with_blanks,
    record.sentenceWithBlanks,
    record.sentence_with_blanks,
    record.questionText,
    record.question_text,
  ].find((value) => typeof value === "string" && value.trim().length > 0);
  if (typeof explicitBlankText === "string") return explicitBlankText;

  const bracketedText = candidates.find((value) => typeof value === "string" && /\[[^\]]+\]/.test(value));
  if (typeof bracketedText === "string") return bracketedText;

  const fallbackPrompt = candidates.find((value) => typeof value === "string" && value.trim().length > 0);
  return typeof fallbackPrompt === "string" ? fallbackPrompt : "";
}

export function normalizeQuizQuestionType(...values: unknown[]): ExerciseQuestionType | undefined {
  const normalizedValues = values
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.trim().toLowerCase().replace(/-/g, "_"));
  if (normalizedValues.some((value) => value === "fill_in_the_blanks" || value === "fill_in_the_blank")) {
    return "fill_in_the_blanks";
  }
  return QUIZ_QUESTION_TYPES.find((type) => normalizedValues.includes(type));
}

export function getQuizQuestionSectionHeader(question: object): string {
  const record = question as Record<string, unknown>;
  const prompt = getQuizQuestionPrompt(record);
  const candidates = [
    record.instructions,
    record.instruction,
    record.remarks,
    record.sectionTitle,
    record.section_title,
    record.sectionHeader,
    record.section_header,
    record.prompt,
    record.question,
    record.text,
  ];
  const sectionHeader = candidates.find((value) =>
    typeof value === "string" && value.trim().length > 0 && !/\[[^\]]+\]/.test(value) && value !== prompt,
  );
  return typeof sectionHeader === "string" ? sectionHeader : "";
}

export function getQuizQuestionAcceptableAnswers(question: object): string[][] {
  const record = question as Record<string, unknown>;
  const isStringArray = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every((item) => typeof item === "string");
  for (const answers of [
    record.acceptableAnswers,
    record.acceptable_answers,
    record.answers,
    record.answer,
    record.correct_answer,
    record.correctAnswer,
  ]) {
    if (typeof answers === "string" && answers.trim()) return [[answers]];
    if (!Array.isArray(answers) || answers.length === 0) continue;
    if (answers.every(isStringArray)) return answers;
    if (answers.every((answer) => typeof answer === "string")) {
      return answers.map((answer) => [answer]);
    }
  }
  return [];
}

export function getQuizQuestionWordBank(question: object): string[] {
  const record = question as Record<string, unknown>;
  for (const wordBank of [record.wordBank, record.word_bank, record.options]) {
    if (Array.isArray(wordBank) && wordBank.length > 0 && wordBank.every((word) => typeof word === "string")) {
      return wordBank.filter((word): word is string => typeof word === "string");
    }
  }
  return [];
}

export function normalizeQuizQuestion(
  value: unknown,
  fallbackId: string,
): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const question = value as Record<string, unknown>;
  const type = normalizeQuizQuestionType(question.type, question.question_type) || "multiple_choice";
  const normalized: Record<string, unknown> = {
    ...question,
    id: typeof question.id === "string" && question.id.trim() ? question.id : fallbackId,
    type,
  };
  if (typeof normalized.correct_answer !== "string") normalized.correct_answer = "";
  if (type === "multiple_choice" || type === "true_false_not_given") {
    if (!Array.isArray(normalized.options)) {
      normalized.options = type === "true_false_not_given" ? ["True", "False", "Not Given"] : [];
    }
  }
  if (type === "matching") {
    const pairs = question.pairs ?? question.options ?? question.items;
    if (Array.isArray(pairs)) normalized.pairs = pairs;
  }
  if (type !== "fill_in_the_blanks") return normalized;

  const prompt = getQuizQuestionPrompt(question);
  normalized.text = prompt;
  normalized.prompt = prompt;
  const sectionHeader = getQuizQuestionSectionHeader(question);
  if (sectionHeader) normalized.sectionHeader = sectionHeader;
  else delete normalized.sectionHeader;

  const acceptableAnswers = getQuizQuestionAcceptableAnswers(question);
  if (acceptableAnswers.length > 0) normalized.acceptableAnswers = acceptableAnswers;
  normalized.wordBank = getQuizQuestionWordBank(question);
  delete normalized.options;
  delete normalized.textWithBlanks;
  delete normalized.text_with_blanks;
  delete normalized.sentenceWithBlanks;
  delete normalized.sentence_with_blanks;
  delete normalized.questionText;
  delete normalized.question_text;
  delete normalized.acceptable_answers;
  delete normalized.answers;
  delete normalized.answer;
  delete normalized.correct_answer;
  delete normalized.correctAnswer;

  if (typeof question.caseSensitive !== "boolean" && typeof question.case_sensitive === "boolean") {
    normalized.caseSensitive = question.case_sensitive;
  }
  return normalized;
}

export function parseFillInBlanks(text: string): FillInBlank[] {
  const plainText = /<\/?[a-z][\s\S]*>/i.test(text)
    ? typeof DOMParser !== "undefined"
      ? new DOMParser().parseFromString(text, "text/html").body.textContent || ""
      : text
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(?:p|h[1-6]|li|blockquote|div|pre|tr)>/gi, "\n")
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
    : text;
  const blanks: FillInBlank[] = [];
  for (const match of plainText.matchAll(FILL_IN_BLANKS_PATTERN)) {
    const rawAnswer = match[1].trim();
    const answer = rawAnswer.replace(/^blank\s*:\s*/i, "").trim();
    if (!answer) continue;
    const start = match.index ?? 0;
    blanks.push({ answer, start, end: start + match[0].length });
  }
  return blanks;
}

export function normalizeFillInBlankAnswer(value: string, caseSensitive: boolean): string {
  const normalized = value.trim();
  return caseSensitive ? normalized : normalized.toLocaleLowerCase();
}

export function isFillInBlankAnswerCorrect(
  value: string,
  acceptableAnswers: string[],
  caseSensitive = false,
): boolean {
  const normalizedValue = normalizeFillInBlankAnswer(value, caseSensitive);
  return acceptableAnswers.some(
    (answer) => normalizeFillInBlankAnswer(answer, caseSensitive) === normalizedValue,
  );
}
