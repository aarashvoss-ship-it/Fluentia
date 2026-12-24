export type ExamFamily = "ielts" | (string & {});

export type TestTrack =
  | "full"
  | "lite"
  | "listening"
  | "reading"
  | "writing"
  | "speaking";

export type TestSkill = "listening" | "reading" | "writing" | "speaking";
export type TestQuestionType =
  | "multiple_choice"
  | "short_answer"
  | "long_answer"
  | "true_false_not_given"
  | "yes_no_not_given"
  | "fill_in_the_blank"
  | "matching";
export type TestSubmissionState = "not_started" | "in_progress" | "submitted";
export type TestTrackingMode = "active_tab" | "wall_clock";
export type TestExpiryBehavior = "overtime" | "freeze" | "auto_submit";

export interface TestTimeLimits {
  totalMinutes: number;
}

export interface TestAudioPrompt {
  title: string;
  instructions: string;
  audioUrl?: string;
  sampleDescription?: string;
  transcript?: string;
  allowStudentTranscript?: boolean;
}

export interface TestQuestion {
  id: string;
  type: TestQuestionType;
  prompt: string;
  responseMode?: string;
  deliveryMode?: string;
  audioUrl?: string;
  transcript?: string;
  options?: string[];
  correctAnswer?: string;
  placeholder?: string;
  audioPrompt?: TestAudioPrompt;
}

export interface TestQuestionGroup {
  id: string;
  icon?: string;
  title: string;
  instructions: string;
  responseMode?: string;
  deliveryMode?: string;
  audioUrl?: string;
  transcript?: string;
  matchingOptions?: string[];
  passage?: {
    title: string;
    body: string;
  };
  audioPrompt?: TestAudioPrompt;
  questions: TestQuestion[];
}

export interface TestSection {
  id: string;
  icon?: string;
  skill: TestSkill;
  title: string;
  timeLimitMinutes: number;
  groups: TestQuestionGroup[];
}

export interface TestDefinition {
  id: string;
  examFamily: ExamFamily;
  track: TestTrack;
  title: string;
  description: string;
  timeLimits: TestTimeLimits;
  freezeOnTimeExpiry?: boolean;
  trackingMode?: TestTrackingMode;
  expiryBehavior?: TestExpiryBehavior;
  overtimeCapRatio?: number;
  clampOvertimeAtCap?: boolean;
  softExpiryMessage?: string;
  sections: TestSection[];
}

export interface TestRunnerProgress {
  currentSectionIndex: number;
  currentQuestionIndex: number;
  sectionRemainingSeconds: Record<string, number>;
  lastActiveAt?: string;
  accumulatedActiveSeconds?: number;
}

export interface TestAnswerAudio {
  url: string;
  mimeType: string;
  sizeBytes: number;
}

export interface TestSpeakingAnswer {
  text: string;
  audio: TestAnswerAudio;
}

export type TestAnswer = string | TestSpeakingAnswer;
export type TestAnswers = Record<string, TestAnswer>;

export interface ResumableTestAttempt {
  id: string;
  answers: TestAnswers;
  runnerState: TestRunnerProgress;
  status: "in_progress" | "submitted";
  startedAt: string;
  lastActiveAt?: string;
  accumulatedActiveSeconds?: number;
  submittedAt?: string;
  updatedAt: string;
}

export type AssignedTestAttemptStatus = "not_started" | "in_progress" | "submitted" | "evaluated";

export interface AssignedTestSummary extends TestDefinition {
  latestAttemptId: string | null;
  attemptStatus: AssignedTestAttemptStatus;
}

export interface TestQuestionScore {
  questionId: string;
  sectionId: string;
  sectionTitle: string;
  skill: TestSection["skill"];
  groupId: string;
  groupTitle: string;
  questionType: TestQuestionType;
  prompt: string;
  studentAnswer: string;
  correctAnswer: string | null;
  autoGraded: boolean;
  manualRequired: boolean;
  isCorrect: boolean | null;
  autoScore: number | null;
  manualScore: number | null;
  scoreOverride: number | null;
  score: number | null;
  maxScore: number;
  feedback: string;
}

export interface TestSectionScore {
  score: number;
  maxScore: number;
  percentage: number;
}

export interface PublishedTestReportSummary {
  attemptId?: string;
  title: string;
  totalScore: number;
  maxScore: number;
  percentage?: number;
  status: "draft" | "published";
  linkedToLesson?: boolean;
  publishedAt?: string | null;
  sectionScores?: Record<string, TestSectionScore>;
  overallFeedback?: string;
}

export interface InstructorTestRecord extends TestDefinition {
  assignedStudentIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface StudentTestAttempt {
  id: string;
  testId: string;
  answers: TestAnswers;
  currentSectionIndex: number;
  currentQuestionIndex: number;
  remainingSeconds: number;
  sectionRemainingSeconds: Record<string, number>;
  submissionState: TestSubmissionState;
  startedAt?: string;
  lastActiveAt?: string;
  accumulatedActiveSeconds?: number;
  submittedAt?: string;
}

export function getDefaultSectionMinutes(track: TestTrack, skill: TestSkill): number {
  const defaults: Record<TestTrack, Record<TestSkill, number>> = {
    full: { listening: 30, reading: 60, writing: 60, speaking: 15 },
    lite: { listening: 10, reading: 15, writing: 20, speaking: 5 },
    listening: { listening: 30, reading: 60, writing: 60, speaking: 15 },
    reading: { listening: 30, reading: 60, writing: 60, speaking: 15 },
    writing: { listening: 30, reading: 60, writing: 60, speaking: 15 },
    speaking: { listening: 30, reading: 60, writing: 60, speaking: 15 },
  };
  if (track === skill) return defaults[track][skill];
  return defaults.full[skill];
}

export function getTestTotalMinutes(sections: TestSection[]): number {
  return sections.reduce((total, section) => total + section.timeLimitMinutes, 0);
}

const listeningSection: TestSection = {
  id: "listening",
  skill: "listening",
  title: "Listening",
  timeLimitMinutes: 30,
  groups: [
    {
      id: "listening-booking",
      title: "A Weekend Booking",
      instructions: "Listen to the sample prompt and choose the best answer.",
      audioPrompt: {
        title: "Travel desk conversation",
        instructions: "In a complete test, listen to the recording before answering.",
        sampleDescription: "A caller asks about booking a guided weekend trip.",
      },
      questions: [
        {
          id: "listening-q1",
          type: "multiple_choice",
          prompt: "What does the caller want to book?",
          options: ["A guided day trip", "A hotel room", "A train ticket"],
        },
        {
          id: "listening-q2",
          type: "short_answer",
          prompt: "What time does the tour leave?",
          placeholder: "Enter a time",
        },
      ],
    },
  ],
};

const readingSection: TestSection = {
  id: "reading",
  skill: "reading",
  title: "Reading",
  timeLimitMinutes: 60,
  groups: [
    {
      id: "reading-gardens",
      title: "Community Gardens",
      instructions: "Read the passage, then answer the questions.",
      passage: {
        title: "A shared place to grow",
        body:
          "Community gardens are shared spaces where local residents grow flowers, fruit, and vegetables. In many cities, these gardens have turned unused land into welcoming places to meet. Gardeners often share tools and knowledge, while schools use the plots to help students understand where food comes from. Although a garden needs regular care, even a small plot can bring neighbours together.",
      },
      questions: [
        {
          id: "reading-q1",
          type: "multiple_choice",
          prompt: "What is one way schools use community gardens?",
          options: [
            "To teach students about food",
            "To sell gardening tools",
            "To replace city parks",
          ],
        },
        {
          id: "reading-q2",
          type: "short_answer",
          prompt: "What do gardeners often share?",
          placeholder: "Write a short answer",
        },
      ],
    },
  ],
};

const writingSection: TestSection = {
  id: "writing",
  skill: "writing",
  title: "Writing",
  timeLimitMinutes: 60,
  groups: [
    {
      id: "writing-community",
      title: "A Community Space",
      instructions: "Write a clear response and support your ideas with reasons.",
      questions: [
        {
          id: "writing-q1",
          type: "long_answer",
          prompt:
            "Some people think every neighbourhood should have a shared community space. Do you agree or disagree?",
          placeholder: "Write your response here...",
        },
      ],
    },
  ],
};

const speakingSection: TestSection = {
  id: "speaking",
  skill: "speaking",
  title: "Speaking",
  timeLimitMinutes: 15,
  groups: [
    {
      id: "speaking-memory",
      title: "A Memorable Day",
      instructions: "Plan a spoken response. For this sample runner, enter notes or a transcript.",
      questions: [
        {
          id: "speaking-q1",
          type: "long_answer",
          prompt:
            "Describe a day you remember well. Say where you were, what happened, and why it was memorable.",
          placeholder: "Enter speaking notes or a transcript...",
        },
      ],
    },
  ],
};

const liteSections: TestSection[] = [
  {
    ...listeningSection,
    id: "lite-listening",
    title: "Listening",
    timeLimitMinutes: 10,
  },
  {
    ...readingSection,
    id: "lite-reading",
    title: "Reading",
    timeLimitMinutes: 15,
  },
  {
    ...writingSection,
    id: "lite-writing",
    title: "Writing",
    timeLimitMinutes: 20,
  },
  {
    ...speakingSection,
    id: "lite-speaking",
    title: "Speaking",
    timeLimitMinutes: 5,
  },
];

export const IELTS_TESTS: TestDefinition[] = [
  {
    id: "ielts-full-sample",
    examFamily: "ielts",
    track: "full",
    title: "IELTS Full Test",
    description: "A complete sample covering all four IELTS skills.",
    timeLimits: { totalMinutes: 165 },
    sections: [listeningSection, readingSection, writingSection, speakingSection],
  },
  {
    id: "ielts-lite-sample",
    examFamily: "ielts",
    track: "lite",
    title: "IELTS Lite / Mini Test",
    description: "A shorter sample across listening, reading, writing, and speaking.",
    timeLimits: { totalMinutes: 50 },
    sections: liteSections,
  },
  {
    id: "ielts-listening-sample",
    examFamily: "ielts",
    track: "listening",
    title: "IELTS Listening Practice",
    description: "Focus on understanding a short everyday conversation.",
    timeLimits: { totalMinutes: 30 },
    sections: [listeningSection],
  },
  {
    id: "ielts-reading-sample",
    examFamily: "ielts",
    track: "reading",
    title: "IELTS Reading Practice",
    description: "Read a short passage and identify key details.",
    timeLimits: { totalMinutes: 60 },
    sections: [readingSection],
  },
  {
    id: "ielts-writing-sample",
    examFamily: "ielts",
    track: "writing",
    title: "IELTS Writing Practice",
    description: "Develop a clear position and support it with reasons.",
    timeLimits: { totalMinutes: 60 },
    sections: [writingSection],
  },
  {
    id: "ielts-speaking-sample",
    examFamily: "ielts",
    track: "speaking",
    title: "IELTS Speaking Practice",
    description: "Plan a structured response to a speaking cue card.",
    timeLimits: { totalMinutes: 15 },
    sections: [speakingSection],
  },
];
