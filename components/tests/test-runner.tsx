"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Clock3, Flag } from "lucide-react";
import { CustomAudioPlayer } from "@/components/study-room/custom-audio-player";
import { FillInBlanksMarkdown } from "@/components/study-room/fill-in-blanks-markdown";
import { MarkdownContent } from "@/components/study-room/markdown-content";
import { DynamicLucideIcon } from "@/components/shared/lucide-icon-picker";
import { TestSpeakingRecorder } from "@/components/tests/test-speaking-recorder";
import { getTestAnswerAudio, getTestAnswerText, hasTestAnswer, withTestAnswerText } from "@/lib/tests/answers";
import {
  formatFillInBlankResponses,
  parseFillInBlankResponses,
  parseFillInBlanks,
  serializeFillInBlankResponses,
} from "@/lib/fill-in-blanks";
import type {
  StudentTestAttempt,
  ResumableTestAttempt,
  TestAnswers,
  TestDefinition,
  TestQuestion,
  TestQuestionGroup,
  TestRunnerProgress,
  TestSection,
} from "@/types/tests";
import { getTestTotalMinutes } from "@/types/tests";

interface RunnerItem {
  section: TestSection;
  group: TestQuestionGroup;
  question: TestQuestion;
  number: number;
}

function formatTime(seconds: number) {
  const absoluteSeconds = Math.abs(seconds);
  const minutes = Math.floor(absoluteSeconds / 60);
  const remainingSeconds = absoluteSeconds % 60;
  const sign = seconds < 0 ? "-" : "";
  return `${sign}${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function getExpiryBehavior(test: TestDefinition) {
  return test.expiryBehavior ?? (test.freezeOnTimeExpiry === true ? "freeze" : "overtime");
}

function getOvertimeCapSeconds(test: TestDefinition, section: TestSection) {
  return Math.max(1, Math.ceil(section.timeLimitMinutes * 60 * (test.overtimeCapRatio ?? 1 / 3)));
}

function getDisplayedRemainingSeconds(test: TestDefinition, section: TestSection, remaining: number) {
  if (
    getExpiryBehavior(test) === "overtime"
    && test.clampOvertimeAtCap === false
    && remaining <= -getOvertimeCapSeconds(test, section)
  ) return 0;
  return remaining;
}

function getSafeResumeTimestamp(value: string | undefined, startedAt: string, now: number) {
  if (!value) return null;
  const timestamp = Date.parse(value);
  const start = Date.parse(startedAt);
  if (!Number.isFinite(timestamp) || !Number.isFinite(start)
    || timestamp < start - 60_000 || timestamp > now + 30_000) return null;
  return timestamp;
}

function getFirstAudioUrl(...values: unknown[]) {
  return values.find(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  )?.trim();
}

function hasBuilderAudioInstructions(value: string) {
  return /\btest builder\b|\baudioPrompt\s*(?:\.\s*audioUrl)?\b|(?:upload|add(?:ed|ing)?)\b.{0,100}\b(?:audio|voice|recording|clip)\b|\b(?:audio|voice|recording|clip)\b.{0,100}\b(?:upload|add(?:ed|ing)?)\b/i.test(value);
}

async function saveAttempt(
  testId: string,
  attemptId: string,
  status: "in_progress" | "submitted",
  answers: TestAnswers,
  runnerState: TestRunnerProgress,
): Promise<{ testDefinition?: TestDefinition }> {
  const response = await fetch("/api/student/tests/attempts", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ testId, attemptId, status, answers, runnerState }),
  });
  const result = await response.json().catch(() => ({})) as {
    error?: string;
    attempt?: unknown;
    testDefinition?: TestDefinition;
  };
  if (!response.ok || !result.attempt) {
    throw new Error(result.error || "Unable to save this test attempt.");
  }
  return { testDefinition: result.testDefinition };
}

function saveProgressInOrder(
  queue: { current: Promise<void> },
  testId: string,
  attemptId: string,
  answers: TestAnswers,
  runnerState: TestRunnerProgress,
) {
  const saving = queue.current.catch(() => undefined)
    .then(() => saveAttempt(testId, attemptId, "in_progress", answers, runnerState));
  queue.current = saving.then(() => undefined, () => undefined);
  return saving;
}

function makeInitialAttempt(test: TestDefinition, resume?: ResumableTestAttempt | null): StudentTestAttempt {
  const sections = test.sections;
  const items = sections.flatMap((section) => section.groups.flatMap((group) =>
    group.questions.map((question) => ({ sectionId: section.id, questionId: question.id })),
  ));
  if (!resume) {
    const firstSection = sections[0];
    return {
      id: crypto.randomUUID(),
      testId: test.id,
      answers: {},
      currentSectionIndex: 0,
      currentQuestionIndex: 0,
      remainingSeconds: firstSection.timeLimitMinutes * 60,
      sectionRemainingSeconds: Object.fromEntries(
        sections.map((section) => [section.id, section.timeLimitMinutes * 60]),
      ),
      submissionState: "in_progress",
      startedAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      accumulatedActiveSeconds: 0,
    };
  }

  if (resume.status === "submitted") {
    return {
      id: resume.id,
      testId: test.id,
      answers: resume.answers,
      currentSectionIndex: resume.runnerState.currentSectionIndex,
      currentQuestionIndex: resume.runnerState.currentQuestionIndex,
      remainingSeconds: 0,
      sectionRemainingSeconds: resume.runnerState.sectionRemainingSeconds,
      submissionState: "submitted",
      startedAt: resume.startedAt,
      lastActiveAt: resume.runnerState.lastActiveAt,
      accumulatedActiveSeconds: resume.runnerState.accumulatedActiveSeconds ?? 0,
      submittedAt: resume.submittedAt,
    };
  }

  const sectionRemainingSeconds = { ...resume.runnerState.sectionRemainingSeconds };
  let currentSectionIndex = resume.runnerState.currentSectionIndex;
  let currentQuestionIndex = resume.runnerState.currentQuestionIndex;
  const now = Date.now();
  const validLastActiveAt = getSafeResumeTimestamp(resume.runnerState.lastActiveAt, resume.startedAt, now);
  const validUpdatedAt = getSafeResumeTimestamp(resume.updatedAt, resume.startedAt, now);
  const timestamp = validLastActiveAt ?? validUpdatedAt;
  let elapsedSeconds = test.trackingMode === "wall_clock" && timestamp !== null
    ? Math.max(0, Math.floor((now - timestamp) / 1000))
    : 0;
  const elapsedTotalSeconds = elapsedSeconds;
  const accumulatedActiveSeconds = Number.isSafeInteger(resume.runnerState.accumulatedActiveSeconds)
    && (resume.runnerState.accumulatedActiveSeconds ?? -1) >= 0
    ? resume.runnerState.accumulatedActiveSeconds as number
    : 0;
  let submissionState: StudentTestAttempt["submissionState"] = "in_progress";
  const expiryBehavior = getExpiryBehavior(test);

  if (expiryBehavior === "overtime") {
    const activeSection = sections[currentSectionIndex];
    if (!activeSection) return makeInitialAttempt(test);
    const remaining = sectionRemainingSeconds[activeSection.id] ?? activeSection.timeLimitMinutes * 60;
    sectionRemainingSeconds[activeSection.id] = Math.max(
      -getOvertimeCapSeconds(test, activeSection),
      remaining - elapsedSeconds,
    );
    return {
      id: resume.id,
      testId: test.id,
      answers: resume.answers,
      currentSectionIndex,
      currentQuestionIndex,
      remainingSeconds: sectionRemainingSeconds[activeSection.id],
      sectionRemainingSeconds,
      submissionState,
      startedAt: resume.startedAt,
      lastActiveAt: new Date(now).toISOString(),
      accumulatedActiveSeconds: accumulatedActiveSeconds + elapsedTotalSeconds,
    };
  }

  if (expiryBehavior === "auto_submit") {
    const activeSection = sections[currentSectionIndex];
    if (!activeSection) return makeInitialAttempt(test);
    const remaining = sectionRemainingSeconds[activeSection.id] ?? activeSection.timeLimitMinutes * 60;
    const nextRemaining = remaining - elapsedSeconds;
    if (nextRemaining <= 0) {
      sectionRemainingSeconds[activeSection.id] = 0;
      submissionState = "submitted";
    } else {
      sectionRemainingSeconds[activeSection.id] = nextRemaining;
    }
    return {
      id: resume.id,
      testId: test.id,
      answers: resume.answers,
      currentSectionIndex,
      currentQuestionIndex,
      remainingSeconds: sectionRemainingSeconds[activeSection.id],
      sectionRemainingSeconds,
      submissionState,
      startedAt: resume.startedAt,
      lastActiveAt: new Date(now).toISOString(),
      accumulatedActiveSeconds: accumulatedActiveSeconds + elapsedTotalSeconds,
      ...(submissionState === "submitted" ? { submittedAt: new Date(now).toISOString() } : {}),
    };
  }

  while (currentSectionIndex < sections.length) {
    const section = sections[currentSectionIndex];
    const remaining = sectionRemainingSeconds[section.id] ?? section.timeLimitMinutes * 60;
    if (elapsedSeconds < remaining) {
      sectionRemainingSeconds[section.id] = remaining - elapsedSeconds;
      break;
    }
    elapsedSeconds -= remaining;
    sectionRemainingSeconds[section.id] = 0;
    if (currentSectionIndex === sections.length - 1) {
      submissionState = "submitted";
      break;
    }
    currentSectionIndex += 1;
    const nextSection = sections[currentSectionIndex];
    const firstQuestionIndex = items.findIndex((item) => item.sectionId === nextSection.id);
    if (firstQuestionIndex >= 0) currentQuestionIndex = firstQuestionIndex;
  }

  return {
    id: resume.id,
    testId: test.id,
    answers: resume.answers,
    currentSectionIndex,
    currentQuestionIndex,
    remainingSeconds: sectionRemainingSeconds[sections[currentSectionIndex].id] ?? 0,
    sectionRemainingSeconds,
    submissionState,
    startedAt: resume.startedAt,
    lastActiveAt: new Date(now).toISOString(),
    accumulatedActiveSeconds: accumulatedActiveSeconds + elapsedTotalSeconds,
    ...(submissionState === "submitted" ? { submittedAt: new Date().toISOString() } : {}),
  };
}

function runnerProgress(attempt: StudentTestAttempt): TestRunnerProgress {
  return {
    currentSectionIndex: attempt.currentSectionIndex,
    currentQuestionIndex: attempt.currentQuestionIndex,
    sectionRemainingSeconds: attempt.sectionRemainingSeconds,
    lastActiveAt: attempt.lastActiveAt,
    accumulatedActiveSeconds: attempt.accumulatedActiveSeconds,
  };
}

export function TestRunner({
  test,
  persistAttempts = false,
  initialAttempt,
}: {
  test: TestDefinition;
  persistAttempts?: boolean;
  initialAttempt?: ResumableTestAttempt | null;
}) {
  const items = useMemo(
    () =>
      test.sections.flatMap((section) =>
        section.groups.flatMap((group) =>
          group.questions.map((question) => ({ section, group, question })),
        ),
      ).map((item, index) => ({ ...item, number: index + 1 })),
    [test],
  );
  const [attempt, setAttempt] = useState<StudentTestAttempt>(() => makeInitialAttempt(test, initialAttempt));
  const [releasedDefinition, setReleasedDefinition] = useState<TestDefinition | null>(
    () => initialAttempt?.status === "submitted" ? test : null,
  );
  const [isReviewing, setIsReviewing] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"saving" | "saved" | "error">("saving");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [progressRetry, setProgressRetry] = useState(0);
  const [submissionSaving, setSubmissionSaving] = useState(false);
  const [submissionSaved, setSubmissionSaved] = useState(initialAttempt?.status === "submitted");
  const [submissionRetry, setSubmissionRetry] = useState(0);
  const [showSpokenQuestionText, setShowSpokenQuestionText] = useState(false);
  const [speakingRecording, setSpeakingRecording] = useState(false);
  const [speakingUploadQuestionId, setSpeakingUploadQuestionId] = useState<string | null>(null);
  const [speakingUploadErrors, setSpeakingUploadErrors] = useState<Record<string, string>>({});
  const progressSaveQueue = useRef(Promise.resolve());
  const submissionCompleted = useRef(initialAttempt?.status === "submitted");
  const savedExpiredSections = useRef(new Set<string>());
  const lastTimerTickAt = useRef(Date.now());

  useEffect(() => {
    if (!persistAttempts || attempt.submissionState !== "in_progress") return;
    const timeoutId = window.setTimeout(() => {
      setSaveStatus("saving");
      void saveProgressInOrder(progressSaveQueue, test.id, attempt.id, attempt.answers, runnerProgress(attempt))
        .then(() => {
          if (!submissionCompleted.current) {
            setSaveStatus("saved");
            setSaveError(null);
          }
        })
        .catch((error: unknown) => {
          if (!submissionCompleted.current) {
            setSaveStatus("error");
            setSaveError(error instanceof Error ? error.message : "Unable to save your progress.");
          }
        });
    }, 500);
    return () => window.clearTimeout(timeoutId);
  }, [attempt.answers, attempt.currentQuestionIndex, attempt.currentSectionIndex, attempt.id, attempt.lastActiveAt, attempt.sectionRemainingSeconds, attempt.submissionState, persistAttempts, progressRetry, test.id]);

  useEffect(() => {
    if (!persistAttempts || attempt.submissionState !== "in_progress") return;
    const expiredSections = test.sections.filter((section) =>
      attempt.sectionRemainingSeconds[section.id] === 0 && !savedExpiredSections.current.has(section.id),
    );
    for (const section of expiredSections) {
      savedExpiredSections.current.add(section.id);
      void saveProgressInOrder(progressSaveQueue, test.id, attempt.id, attempt.answers, runnerProgress(attempt))
        .then(() => {
          if (!submissionCompleted.current) {
            setSaveStatus("saved");
            setSaveError(null);
          }
        })
        .catch((error: unknown) => {
          if (!submissionCompleted.current) {
            setSaveStatus("error");
            setSaveError(error instanceof Error ? error.message : "Unable to save your progress.");
          }
        });
    }
  }, [attempt.answers, attempt.id, attempt.sectionRemainingSeconds, attempt.submissionState, persistAttempts, test.id, test.sections]);

  useEffect(() => {
    if (
      !persistAttempts
      || attempt.submissionState !== "submitted"
      || initialAttempt?.status === "submitted"
      || speakingRecording
      || speakingUploadQuestionId
    ) return;
    let active = true;
    setIsReviewing(false);
    setSubmissionSaving(true);
    setSubmissionSaved(false);
    setSaveError(null);
    void saveAttempt(test.id, attempt.id, "submitted", attempt.answers, runnerProgress(attempt))
      .then((result) => {
        if (active) {
          if (result.testDefinition) setReleasedDefinition(result.testDefinition);
          submissionCompleted.current = true;
          setSubmissionSaved(true);
          setSaveError(null);
        }
      })
      .catch((error: unknown) => {
        if (active) setSaveError(error instanceof Error ? error.message : "Unable to submit your test.");
      })
      .finally(() => {
        if (active) setSubmissionSaving(false);
      });
    return () => { active = false; };
  }, [attempt.answers, attempt.id, attempt.submissionState, initialAttempt?.status, persistAttempts, speakingRecording, speakingUploadQuestionId, submissionRetry, test.id]);

  useEffect(() => {
    if (attempt.submissionState !== "in_progress") return;
    lastTimerTickAt.current = Date.now();
    const trackingMode = test.trackingMode ?? "active_tab";
    const expiryBehavior = getExpiryBehavior(test);

    const tick = () => {
      const now = Date.now();
      const previousTickAt = lastTimerTickAt.current;
      const elapsedSeconds = Math.floor((now - previousTickAt) / 1000);
      if (trackingMode === "active_tab" && (document.hidden || !document.hasFocus())) {
        lastTimerTickAt.current = now;
        return;
      }
      if (elapsedSeconds < 1) return;
      lastTimerTickAt.current = previousTickAt + elapsedSeconds * 1000;
      const lastActiveAt = new Date(now).toISOString();

      setAttempt((current) => {
        if (current.submissionState !== "in_progress") {
          return current;
        }
        let currentSectionIndex = current.currentSectionIndex;
        let currentQuestionIndex = current.currentQuestionIndex;
        let secondsToApply = elapsedSeconds;
        let sectionRemainingSeconds = { ...current.sectionRemainingSeconds };
        const accumulatedActiveSeconds = (current.accumulatedActiveSeconds ?? 0) + elapsedSeconds;

        if (expiryBehavior === "overtime") {
          const activeSection = test.sections[currentSectionIndex];
          if (!activeSection) return current;
          const remaining = sectionRemainingSeconds[activeSection.id] ?? activeSection.timeLimitMinutes * 60;
          const nextRemaining = Math.max(
            -getOvertimeCapSeconds(test, activeSection),
            remaining - elapsedSeconds,
          );
          sectionRemainingSeconds[activeSection.id] = nextRemaining;
          return {
            ...current,
            remainingSeconds: nextRemaining,
            sectionRemainingSeconds,
            lastActiveAt,
            accumulatedActiveSeconds,
          };
        }

        if (expiryBehavior === "auto_submit") {
          const activeSection = test.sections[currentSectionIndex];
          if (!activeSection) return current;
          const remaining = sectionRemainingSeconds[activeSection.id] ?? activeSection.timeLimitMinutes * 60;
          const nextRemaining = Math.max(0, remaining - elapsedSeconds);
          sectionRemainingSeconds[activeSection.id] = nextRemaining;
          if (nextRemaining === 0 && !speakingRecording && speakingUploadQuestionId === null) {
            return {
              ...current,
              remainingSeconds: 0,
              sectionRemainingSeconds,
              lastActiveAt,
              accumulatedActiveSeconds,
              submissionState: "submitted",
              submittedAt: lastActiveAt,
            };
          }
          return {
            ...current,
            remainingSeconds: nextRemaining,
            sectionRemainingSeconds,
            lastActiveAt,
            accumulatedActiveSeconds,
          };
        }

        while (currentSectionIndex < test.sections.length) {
          const activeSection = test.sections[currentSectionIndex];
          const remaining = sectionRemainingSeconds[activeSection.id] ?? activeSection.timeLimitMinutes * 60;
          if (secondsToApply < remaining) {
            const nextRemaining = remaining - secondsToApply;
            sectionRemainingSeconds[activeSection.id] = nextRemaining;
            return {
              ...current,
              currentSectionIndex,
              currentQuestionIndex,
              sectionRemainingSeconds,
              remainingSeconds: nextRemaining,
              lastActiveAt,
              accumulatedActiveSeconds,
            };
          }
          sectionRemainingSeconds[activeSection.id] = 0;
          secondsToApply -= remaining;
          if (speakingRecording || speakingUploadQuestionId !== null) {
            return {
              ...current,
              currentSectionIndex,
              currentQuestionIndex,
              sectionRemainingSeconds,
              remainingSeconds: 0,
              lastActiveAt,
              accumulatedActiveSeconds,
            };
          }
          const nextSection = test.sections[currentSectionIndex + 1];
          if (nextSection) {
            currentSectionIndex += 1;
            const nextQuestionIndex = items.findIndex((item) => item.section.id === nextSection.id);
            if (nextQuestionIndex >= 0) currentQuestionIndex = nextQuestionIndex;
            if (secondsToApply === 0) {
              return {
                ...current,
                currentSectionIndex,
                currentQuestionIndex,
                sectionRemainingSeconds,
                remainingSeconds: sectionRemainingSeconds[nextSection.id] ?? nextSection.timeLimitMinutes * 60,
                lastActiveAt,
                accumulatedActiveSeconds,
              };
            }
            continue;
          }
          return {
            ...current,
            remainingSeconds: 0,
            sectionRemainingSeconds,
            lastActiveAt,
            accumulatedActiveSeconds,
            submissionState: "submitted",
            submittedAt: lastActiveAt,
          };
        }
        return current;
      });
    };

    const onVisibilityChange = () => {
      const now = Date.now();
      if (trackingMode === "active_tab") {
        lastTimerTickAt.current = now;
        const lastActiveAt = new Date(now).toISOString();
        setAttempt((current) => current.submissionState === "in_progress"
          ? { ...current, lastActiveAt }
          : current);
      } else if (!document.hidden) {
        tick();
      }
    };

    const timerId = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onVisibilityChange);
    window.addEventListener("focus", onVisibilityChange);
    return () => {
      window.clearInterval(timerId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onVisibilityChange);
      window.removeEventListener("focus", onVisibilityChange);
    };
  }, [attempt.submissionState, items, speakingRecording, speakingUploadQuestionId, test, test.sections]);

  const currentItem = items[attempt.currentQuestionIndex];
  const timerDisplaySeconds = currentItem
    ? getDisplayedRemainingSeconds(test, currentItem.section, attempt.remainingSeconds)
    : attempt.remainingSeconds;
  const showSoftExpiryNotice = getExpiryBehavior(test) === "overtime" && attempt.remainingSeconds <= 0;
  const answeredCount = items.filter(({ question }) =>
    hasTestAnswer(attempt.answers[question.id]),
  ).length;
  const currentSectionItems = currentItem
    ? items.filter((item) => item.section.id === currentItem.section.id)
    : [];
  const currentSectionFirstQuestion = currentSectionItems[0]?.number;
  const currentSectionLastQuestion = currentSectionItems[currentSectionItems.length - 1]?.number;
  const audioSource = currentItem?.group.audioPrompt?.audioUrl?.trim();
  const questionAudioSource = currentItem
    ? getFirstAudioUrl(
      currentItem.question.audioPrompt?.audioUrl,
      "audioUrl" in currentItem.question ? currentItem.question.audioUrl : undefined,
      currentItem.question.audioPrompt && "url" in currentItem.question.audioPrompt
        ? currentItem.question.audioPrompt.url
        : undefined,
    )
    : undefined;
  const isSpokenQuestion = Boolean(
    currentItem
    && (currentItem.section.skill === "speaking" || currentItem.question.responseMode === "spoken"),
  );
  const showSpokenQuestionTextToggle = Boolean(isSpokenQuestion && currentItem?.question.audioPrompt);
  const renderQuestionAudioPrompt = Boolean(isSpokenQuestion || currentItem?.question.audioPrompt);
  const showGroupAudioPrompt = Boolean(
    currentItem?.group.audioPrompt
    && !(isSpokenQuestion && currentItem.question.audioPrompt),
  );
  const groupInstructions = currentItem
    && isSpokenQuestion
    && hasBuilderAudioInstructions(currentItem.group.instructions)
    ? ""
    : currentItem?.group.instructions;
  const groupAudioDescription = currentItem?.group.audioPrompt?.sampleDescription
    || currentItem?.group.audioPrompt?.instructions;
  const studentGroupAudioDescription = groupAudioDescription
    && isSpokenQuestion
    && hasBuilderAudioInstructions(groupAudioDescription)
    ? ""
    : groupAudioDescription;
  const currentAnswer = currentItem ? attempt.answers[currentItem.question.id] : undefined;
  const currentAnswerText = getTestAnswerText(currentAnswer);
  const currentFillInBlanks = currentItem?.question.type === "fill_in_the_blank"
    ? parseFillInBlanks(
      currentItem.question.prompt,
      currentItem.question.correctAnswer ? [currentItem.question.correctAnswer] : [],
    )
    : [];
  const currentFillBlankValues = parseFillInBlankResponses(
    currentAnswerText,
    currentFillInBlanks.length,
  );
  const currentAnswerAudio = getTestAnswerAudio(currentAnswer);
  const currentTranscript = currentItem
    ? releasedDefinition?.sections
      .find((section) => section.id === currentItem.section.id)?.groups
      .find((group) => group.id === currentItem.group.id)?.audioPrompt?.transcript
    : undefined;
  const isSpeakingAudioPending = speakingRecording || speakingUploadQuestionId !== null;
  const sectionNumber = currentItem
    ? test.sections.findIndex((section) => section.id === currentItem.section.id) + 1
    : 1;

  useEffect(() => {
    setShowSpokenQuestionText(false);
  }, [currentItem?.question.id]);

  function updateAnswer(questionId: string, value: string) {
    if (attempt.submissionState !== "in_progress") return;
    setAttempt((current) => current.submissionState !== "in_progress"
      ? current
      : ({
        ...current,
        answers: { ...current.answers, [questionId]: withTestAnswerText(current.answers[questionId], value) },
      }));
  }

  async function uploadSpeakingRecording(questionId: string, blob: Blob, mimeType: string) {
    if (attempt.submissionState !== "in_progress") return;
    setSpeakingUploadQuestionId(questionId);
    setSpeakingUploadErrors((current) => ({ ...current, [questionId]: "" }));
    try {
      const response = await fetch(`/api/student/tests/audio?testId=${encodeURIComponent(test.id)}`, {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": mimeType || blob.type || "audio/webm",
          "X-File-Size": String(blob.size),
        },
        body: blob,
      });
      const result = await response.json() as {
        error?: string;
        url?: string;
        mimeType?: string;
        sizeBytes?: number;
      };
      if (
        !response.ok
        || typeof result.url !== "string"
        || !result.url
        || typeof result.mimeType !== "string"
        || typeof result.sizeBytes !== "number"
        || !Number.isSafeInteger(result.sizeBytes)
        || result.sizeBytes <= 0
      ) {
        throw new Error(result.error || "Unable to upload your speaking response.");
      }
      const { url, mimeType: uploadedMimeType, sizeBytes } = result;

      setAttempt((current) => {
        if (current.submissionState !== "in_progress") return current;
        const answer = current.answers[questionId];
        return {
          ...current,
          answers: {
            ...current.answers,
            [questionId]: {
              text: getTestAnswerText(answer),
              audio: {
                url,
                mimeType: uploadedMimeType,
                sizeBytes,
              },
            },
          },
        };
      });
    } catch (uploadError) {
      setSpeakingUploadErrors((current) => ({
        ...current,
        [questionId]: uploadError instanceof Error
          ? uploadError.message
          : "Unable to upload your speaking response.",
      }));
    } finally {
      setSpeakingUploadQuestionId((current) => current === questionId ? null : current);
    }
  }

  function setSpeakingRecorderError(questionId: string, message: string) {
    setSpeakingUploadErrors((current) => ({ ...current, [questionId]: message }));
  }

  function goToQuestion(index: number) {
    const boundedIndex = Math.max(0, Math.min(index, items.length - 1));
    const nextItem = items[boundedIndex];
    if (!nextItem) return;
    setAttempt((current) => ({
      ...current,
      currentQuestionIndex: boundedIndex,
      currentSectionIndex: test.sections.findIndex(
        (section) => section.id === nextItem.section.id,
      ),
      remainingSeconds:
        current.sectionRemainingSeconds[nextItem.section.id]
        ?? nextItem.section.timeLimitMinutes * 60,
    }));
    setIsReviewing(attempt.submissionState === "submitted");
  }

  function submitAttempt() {
    setAttempt((current) => ({
      ...current,
      submissionState: "submitted",
      submittedAt: new Date().toISOString(),
    }));
    setIsReviewing(false);
  }

  const isSubmittedReview = attempt.submissionState === "submitted" && isReviewing;

  if (attempt.submissionState === "submitted" && !isReviewing) {
    return (
      <main className="min-h-screen bg-background px-5 py-10 text-stone-100 sm:px-8">
        <div className="mx-auto max-w-3xl">
          <section className="rounded-2xl border border-emerald-500/20 bg-surface p-7 text-center sm:p-10">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-emerald-500/25 bg-emerald-500/10 text-emerald-300">
              <Check className="h-6 w-6" aria-hidden="true" />
            </span>
            <p className="mt-5 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-300">
              {!persistAttempts
                ? "Practice complete"
                : submissionSaved
                  ? "Test submitted"
                  : submissionSaving || isSpeakingAudioPending
                    ? "Submitting test"
                    : "Submission not saved"}
            </p>
            <h1 className="mt-2 text-2xl font-semibold">{test.title}</h1>
            <p className="mt-3 text-sm text-stone-400">
              {!persistAttempts
                ? `Your sample attempt has been submitted. ${answeredCount} of ${items.length} questions answered.`
                : submissionSaved
                  ? `Your answers have been saved. ${answeredCount} of ${items.length} questions answered.`
                  : submissionSaving || isSpeakingAudioPending
                    ? "Saving your answers securely."
                    : "Your answers could not be saved yet."}
            </p>
            {persistAttempts && saveError && <p role="alert" className="mt-3 text-sm text-rose-300">{saveError}</p>}
            {persistAttempts && Object.entries(speakingUploadErrors).filter(([, message]) => message).map(([questionId, message]) => (
              <p key={questionId} role="alert" className="mt-3 text-sm text-rose-300">Speaking recording: {message}</p>
            ))}
            {persistAttempts && !submissionSaved && <button
              type="button"
              onClick={() => setSubmissionRetry((retry) => retry + 1)}
              disabled={submissionSaving || isSpeakingAudioPending}
              className="mt-5 rounded-lg border border-border px-4 py-2.5 text-sm text-stone-300 transition hover:border-amber-500/40 hover:text-amber-200 disabled:cursor-wait disabled:opacity-50"
            >
              {submissionSaving || isSpeakingAudioPending ? "Saving..." : "Retry submission"}
            </button>}
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              {persistAttempts && submissionSaved && (
                <button
                  type="button"
                  onClick={() => setIsReviewing(true)}
                  className="rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-medium text-stone-950 transition hover:bg-amber-400"
                >
                  Review submitted test
                </button>
              )}
              <Link
                href="/dashboard"
                className="rounded-lg border border-border px-4 py-2.5 text-sm text-stone-300 transition hover:border-amber-500/40 hover:text-amber-200"
              >
                Student Dashboard
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  if (isReviewing && !isSubmittedReview) {
    return (
      <main className="min-h-screen bg-background px-5 py-8 text-stone-100 sm:px-8">
        <div className="mx-auto max-w-4xl">
          <button
            type="button"
            onClick={() => setIsReviewing(false)}
            className="inline-flex items-center gap-2 text-sm text-stone-400 transition hover:text-amber-300"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {isSubmittedReview ? "Back to submission summary" : "Return to test"}
          </button>
          <header className="mt-7">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-400">
              {isSubmittedReview ? "Submitted test review" : "Submission summary"}
            </p>
            <h1 className="mt-2 text-2xl font-semibold">
              {isSubmittedReview ? test.title : "Review your answers"}
            </h1>
            <p className="mt-2 text-sm text-stone-400">
              {isSubmittedReview
                ? `${answeredCount} of ${items.length} questions answered. Submitted answers are read-only.`
                : `${answeredCount} of ${items.length} questions answered. You can return to any question before submitting.`}
            </p>
          </header>
          <ol className="mt-6 space-y-2">
            {items.map(({ section, question, number }) => {
              const answer = attempt.answers[question.id];
              const answerText = getTestAnswerText(answer);
              const blankCount = question.type === "fill_in_the_blank"
                ? parseFillInBlanks(question.prompt).length
                : 0;
              const answerSummary = blankCount > 1
                ? formatFillInBlankResponses(answerText, blankCount)
                : answerText;
              return (
                <li key={question.id}>
                  <button
                    type="button"
                    onClick={() => goToQuestion(number - 1)}
                    disabled={speakingRecording || speakingUploadQuestionId !== null}
                    className="flex w-full items-center justify-between gap-4 rounded-lg border border-border bg-surface px-4 py-3 text-left transition hover:border-amber-500/30"
                  >
                    <span className="min-w-0">
                      <span className="block text-xs text-stone-500">
                        Question {number} · {section.title}
                      </span>
                      <span className="mt-1 block truncate text-sm text-stone-200">
                        {answerSummary
                          || (getTestAnswerAudio(answer) ? "Audio response recorded" : "Not answered")}
                      </span>
                    </span>
                    <span className={`shrink-0 text-xs ${hasTestAnswer(answer) ? "text-emerald-300" : "text-stone-500"}`}>
                      {hasTestAnswer(answer) ? "Answered" : "Review"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          {!isSubmittedReview && <button
            type="button"
            onClick={submitAttempt}
            disabled={speakingRecording || speakingUploadQuestionId !== null}
            className="mt-6 rounded-lg bg-amber-500 px-5 py-3 text-sm font-semibold text-stone-950 transition hover:bg-amber-400"
          >
            Submit test
          </button>}
        </div>
      </main>
    );
  }

  if (!currentItem) return null;

  return (
    <main className="min-h-screen bg-background px-4 py-5 text-stone-100 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
          <div>
            <Link
              href="/dashboard/tests/ielts"
              className="inline-flex items-center gap-2 text-xs text-stone-500 transition hover:text-amber-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              IELTS practice
            </Link>
            <h1 className="mt-2 text-xl font-semibold">{test.title}</h1>
            <p className="mt-1 text-xs text-stone-500">
              Total test time: {getTestTotalMinutes(test.sections)} minutes
            </p>
          </div>
          <div
            className={`inline-flex items-center gap-2 rounded-full border bg-surface px-3 py-2 text-xs tabular-nums ${attempt.remainingSeconds <= 0 ? "border-rose-500/30 text-rose-300" : "border-border text-stone-300"}`}
            role="timer"
            aria-label={`${attempt.remainingSeconds <= 0 ? "Section overtime" : "Section time remaining"} ${formatTime(timerDisplaySeconds)}`}
          >
            <Clock3 className={`h-3.5 w-3.5 ${attempt.remainingSeconds <= 0 ? "text-rose-300" : "text-stone-500"}`} aria-hidden="true" />
            {formatTime(timerDisplaySeconds)}
          </div>
        </header>

        {showSoftExpiryNotice && <p role="status" aria-live="polite" className="mt-3 rounded-md border border-amber-500/25 bg-amber-500/[0.05] px-3 py-2 text-xs leading-5 text-amber-200">
          {test.softExpiryMessage || "Time has expired. You can continue working during overtime."}
        </p>}

        {persistAttempts && <div className="mt-3 min-h-5" aria-live="polite">
          {saveError ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-rose-300">
              <span role="alert">{saveError}</span>
              <button type="button" onClick={() => setProgressRetry((retry) => retry + 1)} className="underline underline-offset-2 hover:text-rose-200">Retry save</button>
            </div>
          ) : (
            <p className="text-[11px] text-stone-500">{saveStatus === "saving" ? "Saving progress..." : "Progress saved"}</p>
          )}
        </div>}

        <div className="mt-6 grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
          <aside className="rounded-xl border border-border bg-surface p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-500">
              Sections
            </p>
            <ol className="mt-3 space-y-1">
              {test.sections.map((section, index) => {
                const isCurrent = section.id === currentItem.section.id;
                const firstQuestion = items.findIndex((item) => item.section.id === section.id);
                const questionCount = items.filter((item) => item.section.id === section.id).length;
                return (
                  <li key={section.id}>
                    <button
                      type="button"
                      onClick={() => goToQuestion(firstQuestion)}
                      disabled={speakingRecording || speakingUploadQuestionId !== null}
                      aria-current={isCurrent ? "step" : undefined}
                      className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs transition ${isCurrent ? "bg-amber-500/10 text-amber-200" : "text-stone-400 hover:bg-background hover:text-stone-200"}`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {section.icon && <DynamicLucideIcon name={section.icon} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                        {String(index + 1).padStart(2, "0")} · {section.title}
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-0.5 text-[10px] text-stone-500">
                        <span>{questionCount} {questionCount === 1 ? "question" : "questions"}</span>
                        <span className={(attempt.sectionRemainingSeconds[section.id] ?? section.timeLimitMinutes * 60) <= 0 ? "text-rose-300" : ""}>
                          {formatTime(getDisplayedRemainingSeconds(
                            test,
                            section,
                            attempt.sectionRemainingSeconds[section.id] ?? section.timeLimitMinutes * 60,
                          ))}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="mt-5 border-t border-border pt-4">
              <p className="text-xs text-stone-400">Question {attempt.currentQuestionIndex + 1} of {items.length}</p>
              <div className="mt-3 space-y-3">
                {test.sections.map((section) => {
                  const sectionItems = items.filter((item) => item.section.id === section.id);
                  if (sectionItems.length === 0) return null;
                  const firstQuestion = sectionItems[0].number;
                  const lastQuestion = sectionItems[sectionItems.length - 1].number;
                  const skillLabel = section.skill.charAt(0).toUpperCase() + section.skill.slice(1);
                  return (
                    <div key={section.id} className="rounded-md border border-border/70 bg-background/40 p-2.5">
                      <p className="mb-2 text-[10px] font-medium text-stone-400">
                        {skillLabel} ({firstQuestion}{firstQuestion === lastQuestion ? "" : `–${lastQuestion}`})
                      </p>
                      <div className="grid grid-cols-5 gap-1.5">
                        {sectionItems.map((item) => {
                          const index = item.number - 1;
                          return (
                            <button
                              key={item.question.id}
                              type="button"
                              onClick={() => goToQuestion(index)}
                              disabled={speakingRecording || speakingUploadQuestionId !== null}
                              aria-label={`Go to question ${item.number}${hasTestAnswer(attempt.answers[item.question.id]) ? ", answered" : ", unanswered"}`}
                              aria-current={index === attempt.currentQuestionIndex ? "step" : undefined}
                              className={`h-8 rounded-md border text-[11px] transition disabled:cursor-not-allowed disabled:opacity-50 ${index === attempt.currentQuestionIndex ? "border-amber-400/50 bg-amber-500/10 text-amber-200" : hasTestAnswer(attempt.answers[item.question.id]) ? "border-emerald-500/25 text-emerald-300" : "border-border text-stone-500 hover:text-stone-200"}`}
                            >
                              {item.number}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-4 text-[11px] text-stone-500">{answeredCount} answered</p>
            </div>
          </aside>

          <section className="min-w-0 rounded-xl border border-border bg-surface p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-amber-300">
                  Section {sectionNumber}: {currentItem.section.title}
                </p>
                <p className="mt-1 text-[11px] text-stone-500">
                  {currentSectionItems.length} {currentSectionItems.length === 1 ? "question" : "questions"} in this section
                  {currentSectionFirstQuestion !== undefined && currentSectionLastQuestion !== undefined
                    ? ` · Q${currentSectionFirstQuestion}${currentSectionFirstQuestion === currentSectionLastQuestion ? "" : `–Q${currentSectionLastQuestion}`}`
                    : ""}
                </p>
                <h2 className="mt-1 flex items-center gap-2 text-lg font-semibold">
                  {currentItem.group.icon && <DynamicLucideIcon name={currentItem.group.icon} className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />}
                  {currentItem.group.title}
                </h2>
              </div>
              {currentItem.section.timeLimitMinutes && (
                <span className="text-xs text-stone-500">
                  Section limit: {currentItem.section.timeLimitMinutes} min
                </span>
              )}
            </div>
            {groupInstructions?.trim() && (
              <MarkdownContent value={groupInstructions} className="mt-3 text-sm leading-6 text-stone-400" />
            )}

            {showGroupAudioPrompt && currentItem.group.audioPrompt && (
              <div className="mt-5 rounded-lg border border-border bg-background/70 p-4">
                <p className="text-xs font-medium text-stone-200">{currentItem.group.audioPrompt.title}</p>
                {studentGroupAudioDescription?.trim() && (
                  <MarkdownContent
                    value={studentGroupAudioDescription}
                    className="mt-1 text-xs leading-5 text-stone-500"
                  />
                )}
                {audioSource ? (
                  <div className="mt-3">
                    <CustomAudioPlayer
                      src={audioSource}
                      label={currentItem.group.audioPrompt.title || "Audio prompt"}
                    />
                  </div>
                ) : (
                  <p className="mt-2 text-[11px] text-amber-300/80">
                    {isSpokenQuestion
                      ? "No examiner audio is available for this section."
                      : "Sample prompt only — an audio recording can be added to this test data."}
                  </p>
                )}
                {isSubmittedReview && currentTranscript?.trim() && (
                  <section className="mt-4 border-t border-border pt-4">
                    <h3 className="text-xs font-semibold text-amber-300">Audio transcript</h3>
                    <MarkdownContent value={currentTranscript} className="mt-2 text-sm leading-6 text-stone-300" />
                  </section>
                )}
              </div>
            )}

            {currentItem.group.passage && (
              <article className="mt-5 rounded-lg border border-border bg-background/70 p-4 sm:p-5">
                <h3 className="text-sm font-semibold text-stone-200">{currentItem.group.passage.title}</h3>
                <MarkdownContent value={currentItem.group.passage.body} className="mt-3 text-sm leading-7 text-stone-300" />
              </article>
            )}

            <div className="mt-6 border-t border-border pt-5">
              <p className="text-xs font-medium text-stone-500">
                Question {attempt.currentQuestionIndex + 1}
              </p>
              {renderQuestionAudioPrompt && (
                <div className="mt-3 rounded-lg border border-border bg-background/70 p-4">
                  <p className="text-xs font-medium text-stone-200">
                    {currentItem.question.audioPrompt?.title || "Examiner audio prompt"}
                  </p>
                  {questionAudioSource ? (
                    <div className="mt-3">
                      <CustomAudioPlayer
                        src={questionAudioSource}
                        label={currentItem.question.audioPrompt?.title || "Examiner audio prompt"}
                      />
                    </div>
                  ) : (
                    <p className="mt-2 text-[11px] text-amber-300/80">
                      Sample prompt only — no examiner audio is available for this question.
                    </p>
                  )}
                  {currentItem.question.audioPrompt?.allowStudentTranscript !== false
                    && currentItem.question.audioPrompt?.transcript?.trim() && (
                    <details className="mt-3 border-t border-border pt-3">
                      <summary className="cursor-pointer text-xs text-amber-300 transition hover:text-amber-200">
                        Show transcript
                      </summary>
                      <MarkdownContent
                        value={currentItem.question.audioPrompt.transcript}
                        className="mt-2 text-sm leading-6 text-stone-300"
                      />
                    </details>
                  )}
                </div>
              )}
              {showSpokenQuestionTextToggle && (
                <button
                  type="button"
                  aria-expanded={showSpokenQuestionText}
                  onClick={() => setShowSpokenQuestionText((visible) => !visible)}
                  className="mt-3 text-xs text-amber-300 underline underline-offset-2 transition hover:text-amber-200"
                >
                  {showSpokenQuestionText ? "Hide question text" : "Show question text"}
                </button>
              )}
              {(!showSpokenQuestionTextToggle || showSpokenQuestionText) && (
                currentFillInBlanks.length > 0 ? (
                  <FillInBlanksMarkdown
                    blockId={currentItem.question.id}
                    text={currentItem.question.prompt}
                    acceptableAnswers={currentFillInBlanks.map((blank) =>
                      blank.answer ? [blank.answer] : [],
                    )}
                    values={Object.fromEntries(currentFillBlankValues.map((value, index) => [
                      `${currentItem.question.id}-blank-${index}`,
                      value,
                    ]))}
                    onChange={(blankIndex, value) => {
                      const nextValues = [...currentFillBlankValues];
                      nextValues[blankIndex] = value;
                      updateAnswer(
                        currentItem.question.id,
                        serializeFillInBlankResponses(nextValues),
                      );
                    }}
                    readOnly={isSubmittedReview}
                    className="mt-2 text-base font-medium leading-7 text-stone-100"
                  />
                ) : (
                  <MarkdownContent
                    value={currentItem.question.prompt}
                    className="mt-2 text-base font-medium leading-7 text-stone-100"
                  />
                )
              )}
              {isSpokenQuestion ? (
                <label className="mt-4 block text-xs text-stone-400">
                  Optional text notes
                  <textarea
                    value={currentAnswerText}
                    onChange={(event) => updateAnswer(currentItem.question.id, event.target.value)}
                    readOnly={isSubmittedReview}
                    placeholder="Add optional notes for your spoken response..."
                    rows={6}
                    className="mt-2 w-full resize-y rounded-lg border border-border bg-background px-4 py-3 text-sm leading-6 text-stone-100 outline-none transition placeholder:text-stone-600 focus:border-amber-500/40"
                  />
                </label>
              ) : currentItem.question.type === "multiple_choice" ? (
                <fieldset className="mt-4 space-y-2">
                  <legend className="sr-only">{currentItem.question.prompt}</legend>
                  {currentItem.question.options?.map((option) => (
                    <label
                      key={option}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-sm transition ${currentAnswerText === option ? "border-amber-500/40 bg-amber-500/[0.06] text-stone-100" : "border-border text-stone-300 hover:border-stone-600"}`}
                    >
                      <input
                        type="radio"
                        name={currentItem.question.id}
                        value={option}
                        checked={currentAnswerText === option}
                        onChange={(event) => updateAnswer(currentItem.question.id, event.target.value)}
                        disabled={isSubmittedReview}
                        className="accent-amber-400"
                      />
                      <MarkdownContent value={option} className="text-sm text-stone-300 [&_p]:my-0" />
                    </label>
                  ))}
                </fieldset>
              ) : currentItem.question.type === "matching" ? (
                <label className="mt-4 block max-w-xl text-xs text-stone-400">
                  Choose a match
                  <select
                    value={currentAnswerText}
                    onChange={(event) => updateAnswer(currentItem.question.id, event.target.value)}
                    disabled={isSubmittedReview}
                    className="mt-2 w-full rounded-lg border border-border bg-background px-4 py-3 text-sm text-stone-100 outline-none focus:border-amber-500/40"
                  >
                    <option value="">Select an option</option>
                    {currentItem.group.matchingOptions?.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </label>
              ) : currentItem.question.type === "true_false_not_given" || currentItem.question.type === "yes_no_not_given" ? (
                <fieldset className="mt-4 space-y-2">
                  <legend className="sr-only">{currentItem.question.prompt}</legend>
                  {(currentItem.question.type === "true_false_not_given"
                    ? ["True", "False", "Not Given"]
                    : ["Yes", "No", "Not Given"]
                  ).map((option) => (
                    <label
                      key={option}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-sm transition ${currentAnswerText === option ? "border-amber-500/40 bg-amber-500/[0.06] text-stone-100" : "border-border text-stone-300 hover:border-stone-600"}`}
                    >
                      <input
                        type="radio"
                        name={currentItem.question.id}
                        value={option}
                        checked={currentAnswerText === option}
                        onChange={(event) => updateAnswer(currentItem.question.id, event.target.value)}
                        disabled={isSubmittedReview}
                        className="accent-amber-400"
                      />
                      <MarkdownContent value={option} className="text-sm text-stone-300 [&_p]:my-0" />
                    </label>
                  ))}
                </fieldset>
              ) : currentItem.question.type === "fill_in_the_blank" && currentFillInBlanks.length > 0 ? null
              : currentItem.question.type === "fill_in_the_blank" ? (
                <label className="mt-4 block text-xs text-stone-400">
                  Your answer
                  <input
                    type="text"
                    value={currentAnswerText}
                    onChange={(event) => updateAnswer(currentItem.question.id, event.target.value)}
                    readOnly={isSubmittedReview}
                    placeholder={currentItem.question.placeholder || "Enter your answer"}
                    className="mt-2 w-full rounded-lg border border-border bg-background px-4 py-3 text-sm text-stone-100 outline-none placeholder:text-stone-600 focus:border-amber-500/40"
                  />
                </label>
              ) : (
                <textarea
                  value={currentAnswerText}
                  onChange={(event) => updateAnswer(currentItem.question.id, event.target.value)}
                  readOnly={isSubmittedReview}
                  placeholder={currentItem.question.placeholder || "Enter your answer..."}
                  rows={currentItem.question.type === "long_answer" ? 8 : 3}
                  className="mt-4 w-full resize-y rounded-lg border border-border bg-background px-4 py-3 text-sm leading-6 text-stone-100 outline-none transition placeholder:text-stone-600 focus:border-amber-500/40"
                />
              )}
              {isSpokenQuestion && (
                <div className="mt-4 space-y-3 rounded-lg border border-border bg-background/50 p-4">
                  <div>
                    <p className="text-xs font-medium text-stone-200">Spoken response</p>
                    <p className="mt-1 text-[11px] text-stone-500">Record your answer, add notes above, or do both.</p>
                  </div>
                  <TestSpeakingRecorder
                    onBlob={(blob, mimeType) => void uploadSpeakingRecording(currentItem.question.id, blob, mimeType)}
                    onError={(message) => setSpeakingRecorderError(currentItem.question.id, message)}
                    onRecordingChange={setSpeakingRecording}
                    disabled={isSubmittedReview || speakingUploadQuestionId !== null}
                    hasRecording={Boolean(currentAnswerAudio)}
                    isUploading={speakingUploadQuestionId === currentItem.question.id}
                  />
                  {speakingUploadQuestionId === currentItem.question.id && (
                    <p role="status" className="text-[11px] text-amber-300">Uploading your recording...</p>
                  )}
                  {speakingUploadErrors[currentItem.question.id] && (
                    <p role="alert" className="text-[11px] text-rose-300">{speakingUploadErrors[currentItem.question.id]}</p>
                  )}
                  {currentAnswerAudio && (
                    <div>
                      <p className="mb-2 text-[11px] text-stone-400">Recorded response</p>
                      <CustomAudioPlayer src={currentAnswerAudio.url} label="Your speaking response" />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
              <button
                type="button"
                onClick={() => goToQuestion(attempt.currentQuestionIndex - 1)}
                disabled={attempt.currentQuestionIndex === 0 || speakingRecording || speakingUploadQuestionId !== null}
                className="rounded-lg border border-border px-4 py-2.5 text-sm text-stone-300 transition hover:border-stone-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>
              <div className="flex flex-wrap gap-2">
                {!isSubmittedReview && <button
                  type="button"
                  onClick={() => setIsReviewing(true)}
                  disabled={speakingRecording || speakingUploadQuestionId !== null}
                  className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm text-stone-300 transition hover:border-amber-500/30 hover:text-amber-200"
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  Review & submit
                </button>}
                <button
                  type="button"
                  onClick={() => goToQuestion(attempt.currentQuestionIndex + 1)}
                  disabled={attempt.currentQuestionIndex === items.length - 1 || speakingRecording || speakingUploadQuestionId !== null}
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-stone-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
