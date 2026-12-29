export type CanonicalTaskType =
  | "mcq"
  | "true_false_ng"
  | "matching"
  | "cloze"
  | "short_answer"
  | "writing"
  | "speaking_voice";

export type CanonicalEvaluationMode = "quick" | "rubric";

export interface EvaluatableTaskContract {
  contractVersion: 2;
  taskId: string;
  stageId: string;
  stageTitle: string;
  orderIndex: number;
  taskType: CanonicalTaskType;
  evaluationMode: CanonicalEvaluationMode;
  title: string;
  promptText: string;
  submissionKeys?: string[];
  matchingPairs?: Array<{
    left: string;
    right: string;
  }>;
  instructions?: string;
  modelAnswer?: string | null;
  referenceTranscript?: string | null;
  wordCountRange?: {
    min?: number;
    max?: number;
  };
}

export interface CanonicalTaskResponse {
  taskId: string;
  text?: string;
  selectedOption?: string;
  pairs?: Array<{
    left: string;
    right: string;
  }>;
  blanks?: string[];
  audioUrls?: string[];
  transcript?: string;
}
