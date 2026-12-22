import type {
  TestDefinition,
  TestQuestionScore,
  TestSectionScore,
  TestAnswers,
} from "@/types/tests";
import { getTestAnswerText } from "@/lib/tests/answers";
import { parseFillInBlankResponses, parseFillInBlanks } from "@/lib/fill-in-blanks";

export interface TestScoreTotals {
  autoScore: number;
  manualScore: number;
  totalScore: number;
  maxScore: number;
  sectionScores: Record<string, TestSectionScore>;
  complete: boolean;
}

function normalizedText(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

function isCorrectAnswerMatch(type: TestQuestionScore["questionType"], studentAnswer: string, correctAnswer: string) {
  if (type === "short_answer" || type === "fill_in_the_blank") {
    return normalizedText(studentAnswer) === normalizedText(correctAnswer);
  }
  return studentAnswer.trim() === correctAnswer.trim();
}

export function autoGradeTest(definition: TestDefinition, answers: TestAnswers) {
  const scores: Record<string, TestQuestionScore> = {};
  for (const section of definition.sections) {
    for (const group of section.groups) {
      for (const question of group.questions) {
        const studentAnswer = getTestAnswerText(answers[question.id]);
        const correctAnswer = question.correctAnswer?.trim() || null;
        const fillInBlanks = question.type === "fill_in_the_blank"
          ? parseFillInBlanks(question.prompt, correctAnswer ? [correctAnswer] : [])
          : [];
        const fillInBlankKey = fillInBlanks.map((blank) => blank.answer);
        const hasCompleteFillInBlankKey = fillInBlankKey.length > 0
          && fillInBlankKey.every((answer) => answer.length > 0);
        const resolvedCorrectAnswer = hasCompleteFillInBlankKey
          ? fillInBlankKey.join(" / ")
          : correctAnswer;
        const objective = question.type !== "long_answer";
        const autoGraded = objective && (fillInBlanks.length > 0
          ? hasCompleteFillInBlankKey
          : correctAnswer !== null);
        const isCorrect = !autoGraded
          ? null
          : hasCompleteFillInBlankKey
            ? parseFillInBlankResponses(studentAnswer, fillInBlankKey.length)
              .every((answer, index) =>
                isCorrectAnswerMatch("fill_in_the_blank", answer, fillInBlankKey[index]),
              )
            : isCorrectAnswerMatch(question.type, studentAnswer, correctAnswer || "");
        const autoScore = autoGraded ? (isCorrect ? 100 : 0) : null;
        scores[question.id] = {
          questionId: question.id,
          sectionId: section.id,
          sectionTitle: section.title,
          skill: section.skill,
          groupId: group.id,
          groupTitle: group.title,
          questionType: question.type,
          prompt: question.prompt,
          studentAnswer,
          correctAnswer: resolvedCorrectAnswer,
          autoGraded,
          manualRequired: !autoGraded,
          isCorrect,
          autoScore,
          manualScore: null,
          scoreOverride: null,
          score: autoScore,
          maxScore: 100,
          feedback: "",
        };
      }
    }
  }
  return scores;
}

export function calculateTestScores(questionScores: Record<string, TestQuestionScore>): TestScoreTotals {
  let autoScore = 0;
  let manualScore = 0;
  let totalScore = 0;
  let maxScore = 0;
  let complete = true;
  const sectionTotals: Record<string, { score: number; maxScore: number }> = {};

  for (const item of Object.values(questionScores)) {
    const section = sectionTotals[item.sectionId] || { score: 0, maxScore: 0 };
    const effectiveScore = item.scoreOverride ?? item.manualScore ?? item.autoScore ?? 0;
    if (item.autoScore !== null) autoScore += item.autoScore;
    if (item.manualScore !== null) manualScore += item.manualScore;
    if (item.manualRequired && item.manualScore === null) complete = false;
    item.score = item.manualRequired && item.manualScore === null
      ? null
      : effectiveScore;
    totalScore += effectiveScore;
    maxScore += item.maxScore;
    section.score += effectiveScore;
    section.maxScore += item.maxScore;
    sectionTotals[item.sectionId] = section;
  }

  const sectionScores = Object.fromEntries(Object.entries(sectionTotals).map(([sectionId, section]) => [
    sectionId,
    {
      ...section,
      percentage: section.maxScore > 0 ? Math.round((section.score / section.maxScore) * 10000) / 100 : 0,
    },
  ]));

  return {
    autoScore,
    manualScore,
    totalScore,
    maxScore,
    sectionScores,
    complete,
  };
}