"use client";

import { useState } from "react";
import type { ExerciseQuestionType, QuizQuestion } from "@/types/lesson";
import { FillInBlanksMarkdown } from "@/components/study-room/fill-in-blanks-markdown";
import { MarkdownContent } from "@/components/study-room/markdown-content";
import {
  getQuizQuestionAcceptableAnswers,
  getQuizQuestionPrompt,
  getQuizQuestionSectionHeader,
  getQuizQuestionWordBank,
  normalizeQuizQuestionType,
} from "@/lib/fill-in-blanks";
import { formatMatchingSelections, parseMatchingSelections, serializeMatchingSelections } from "@/lib/quiz-matching";

const TRUE_FALSE_NOT_GIVEN_OPTIONS = ["True", "False", "Not Given"];

function normalizeAnswer(value: string) {
  return value.trim().toLowerCase().replace(/^(?:[a-z]|\d+)\s*[).]\s*/, "").trim();
}

export function getExerciseQuestionType(question: QuizQuestion): ExerciseQuestionType {
  return normalizeQuizQuestionType(question.type, question.question_type) || "multiple_choice";
}

export function ExerciseQuestions({
  questions,
  mode = "interactive",
  choiceAnswers = {},
  textAnswers = {},
  onChoiceAnswer,
  onTextAnswer,
  onBlankAnswer,
  readOnly = false,
}: {
  questions: QuizQuestion[];
  mode?: "interactive" | "review";
  choiceAnswers?: Record<string, string>;
  textAnswers?: Record<string, string>;
  onChoiceAnswer?: (questionId: string, answer: string) => void;
  onTextAnswer?: (questionId: string, answer: string) => void;
  onBlankAnswer?: (questionId: string, blankIndex: number, answer: string) => void;
  readOnly?: boolean;
}) {
  const isReview = mode === "review";
  const [revealedSamples, setRevealedSamples] = useState<Record<string, boolean>>({});

  return (
    <div className="h-auto min-h-max space-y-6 overflow-visible pb-4">
      {questions.map((question, index) => {
        const type = getExerciseQuestionType(question);
        const questionPrompt = getQuizQuestionPrompt(question);
        const sectionHeader = type === "fill_in_the_blanks"
          ? getQuizQuestionSectionHeader(question)
          : question.sectionHeader || "";
        const options = type === "true_false_not_given"
          ? TRUE_FALSE_NOT_GIVEN_OPTIONS
          : question.options || [];
        const correctAnswer = question.correct_answer
          || question.correctAnswer
          || (type === "short_answer" ? question.sample_answer : "");
        const matchingSelections = parseMatchingSelections(choiceAnswers[question.id]);
        const matchingOptions = (question.pairs || []).map((pair) => pair.right).sort((left, right) => left.localeCompare(right));

        return (
          <section key={question.id} className="h-auto min-h-max space-y-3 overflow-visible border-b border-border pb-6 last:border-0 last:pb-1">
            {sectionHeader && (
              <div className="text-sm leading-relaxed text-stone-300 [&_p]:m-0">
                <MarkdownContent value={sectionHeader.trim()} />
              </div>
            )}
            {type === "fill_in_the_blanks" ? (
              <div>
                <FillInBlanksMarkdown
                  blockId={question.id}
                  text={questionPrompt}
                  acceptableAnswers={getQuizQuestionAcceptableAnswers(question)}
                  wordBank={getQuizQuestionWordBank(question)}
                  caseSensitive={question.caseSensitive}
                  values={textAnswers}
                  onChange={(blankIndex, answer) => onBlankAnswer?.(question.id, blankIndex, answer)}
                  readOnly={readOnly || isReview}
                  isEvaluationView={isReview}
                  showFeedback={isReview}
                  showResults={isReview}
                  className="w-full min-w-0 text-base leading-relaxed text-stone-100 [&_p]:m-0"
                />
              </div>
            ) : (
              <div id={`exercise-question-${question.id}`} role="heading" aria-level={4} className="text-base leading-relaxed text-stone-100">
                <MarkdownContent value={questionPrompt} className="min-w-0 text-base leading-relaxed text-stone-100 [&_p]:m-0" />
              </div>
            )}

            {type === "matching" ? (
              <div className="space-y-2">
                {(question.pairs || []).map((pair, pairIndex) => (
                  <label key={`${question.id}-pair-${pairIndex}`} className="grid gap-2 rounded-md border border-border bg-background p-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
                    <span className="text-stone-200">{pair.left}</span>
                    <select
                      value={matchingSelections[pairIndex] || ""}
                      onChange={(event) => {
                        const nextSelections = [...matchingSelections];
                        nextSelections[pairIndex] = event.target.value;
                        onChoiceAnswer?.(question.id, serializeMatchingSelections(nextSelections));
                      }}
                      disabled={readOnly || isReview}
                      aria-label={`Question ${index + 1}, match for ${pair.left}`}
                      className="w-full rounded border border-border bg-surface p-2 text-sm text-stone-200 [color-scheme:dark] disabled:cursor-default disabled:text-stone-400"
                    >
                      <option value="">Choose a match</option>
                      {matchingOptions.map((option, optionIndex) => (
                        <option key={`${question.id}-match-option-${optionIndex}`} value={option}>{option}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            ) : type === "short_answer" ? (
              <textarea
                value={textAnswers[question.id] || ""}
                onChange={(event) => onTextAnswer?.(question.id, event.target.value)}
                readOnly={readOnly || isReview}
                rows={5}
                placeholder={readOnly || isReview ? "Short answer response" : "Write your answer here..."}
                aria-label={`Question ${index + 1} response`}
                className="min-h-[120px] w-full resize-y rounded-lg border border-border bg-background p-3 text-sm text-stone-200 outline-none focus:border-amber-500/40 read-only:cursor-default read-only:text-stone-400"
              />
            ) : type === "multiple_choice" || type === "true_false_not_given" ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {options.filter(Boolean).map((option, optionIndex) => {
                  const isSelected = choiceAnswers[question.id] === option;
                  const isCorrectOption = isReview && correctAnswer
                    ? correctAnswer.split(/[\/|]/).some((answer) => normalizeAnswer(answer) === normalizeAnswer(option)
                      || (question.optionIndexingStyle === "alphabetical" && normalizeAnswer(answer) === String.fromCharCode(97 + optionIndex))
                      || (question.optionIndexingStyle === "numeric" && normalizeAnswer(answer) === String(optionIndex + 1)))
                    : false;
                  const optionClass = isReview
                    ? isCorrectOption
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                      : isSelected
                        ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
                        : "border-border bg-background text-stone-300"
                    : isSelected
                      ? "border-amber-500/40 bg-amber-500/20 text-amber-400"
                      : "border-border bg-background text-stone-300 hover:border-amber-500/40 hover:text-amber-400 disabled:hover:border-border disabled:hover:text-stone-300";
                  return (
                    <button
                      key={`${question.id}-${optionIndex}`}
                      type="button"
                      disabled={readOnly || isReview}
                      onClick={() => onChoiceAnswer?.(question.id, option)}
                      aria-pressed={(isReview || !readOnly) && isSelected}
                      className={`rounded-md border px-3 py-2 text-left text-sm transition disabled:cursor-default ${optionClass}`}
                    >
                      {question.optionIndexingStyle === "alphabetical"
                        ? `${String.fromCharCode(65 + optionIndex)}. ${option}`
                        : question.optionIndexingStyle === "numeric" ? `${optionIndex + 1}. ${option}` : option}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {!readOnly && type === "short_answer" && question.sample_answer?.trim() && (
              <>
                <button
                  type="button"
                  onClick={() => setRevealedSamples((current) => ({ ...current, [question.id]: !current[question.id] }))}
                  className="text-xs text-amber-400 hover:text-amber-300"
                >
                  {revealedSamples[question.id] ? "Hide sample answer" : "Show sample answer"}
                </button>
                {revealedSamples[question.id] && <MarkdownContent value={question.sample_answer} className="rounded border border-amber-500/40 bg-amber-500/20 p-3 text-sm text-stone-300" />}
              </>
            )}
            {isReview && type === "matching" && question.pairs?.length ? (
              <p className="text-xs text-stone-500">
                Answer key: <span className="text-amber-400">{formatMatchingSelections(question.pairs.map((pair) => pair.right), question.pairs)}</span>
              </p>
            ) : isReview && correctAnswer ? <p className="text-xs text-stone-500">Answer key: <span className="text-amber-400">{correctAnswer}</span></p> : null}
          </section>
        );
      })}
    </div>
  );
}
