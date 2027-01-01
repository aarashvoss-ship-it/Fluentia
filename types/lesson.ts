import type { StudentId } from "@/types/database";
import type { MembershipTier } from "@/types/membership";
import type { CEFRLevel, MainCategory, SubCategory } from "@/types/resource-hub";
import type { PublishedTestReportSummary } from "@/types/tests";
import type { CanonicalTaskType } from "@/types/evaluation-contract";

export type StudyStepId =
  | "warm_up"
  | "lesson"
  | "listening"
  | "reading"
  | "writing"
  | "speaking"
  | "results";

export interface StudyStep {
  id: StudyStepId;
  label: string;
  stepNumber: string;
}

export const STUDY_STEPS: StudyStep[] = [
  { id: "warm_up",   label: "Warm-up",   stepNumber: "01" },
  { id: "lesson",    label: "Lesson",    stepNumber: "02" },
  { id: "listening", label: "Listening", stepNumber: "03" },
  { id: "reading",   label: "Reading",   stepNumber: "04" },
  { id: "writing",   label: "Writing",   stepNumber: "05" },
  { id: "speaking",  label: "Speaking",  stepNumber: "06" },
  { id: "results",   label: "Results & Review",   stepNumber: "07" },
];

export interface BlockItem {
  text: string;
  enabled: boolean;
}

export type ContentBlockType = "text" | "audio" | "video" | "image" | "resource" | "question" | "quiz" | "fill-in-the-blanks" | "writing";

export type ExerciseQuestionType =
  | "multiple_choice"
  | "true_false_not_given"
  | "fill_in_the_blanks"
  | "short_answer"
  | "matching";

export interface MatchingPair {
  left: string;
  right: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  text?: string;
  textWithBlanks?: string;
  text_with_blanks?: string;
  sentenceWithBlanks?: string;
  sentence_with_blanks?: string;
  questionText?: string;
  question_text?: string;
  question?: string;
  sectionHeader?: string;
  question_type?: string;
  type?: ExerciseQuestionType;
  options?: string[];
  pairs?: MatchingPair[];
  optionIndexingStyle?: OptionIndexingStyle;
  correctAnswer?: string;
  correct_answer?: string;
  explanation?: string;
  sample_answer?: string;
  acceptable_answers?: string[][] | string[];
  acceptableAnswers?: string[][];
  answers?: string[][] | string[] | string;
  answer?: string;
  wordBank?: string[];
  word_bank?: string[];
  caseSensitive?: boolean;
  case_sensitive?: boolean;
}

export interface FillInTheBlanksContentBlock extends ContentBlockBase {
  type: "fill-in-the-blanks";
  textWithBlanks: string;
  sectionHeader?: string;
  acceptableAnswers: string[][];
  wordBank?: string[];
  caseSensitive?: boolean;
}

export interface WritingContentBlock extends ContentBlockBase {
  type: "writing";
  prompt: string;
  minWordCount: number;
  maxWordCount: number;
  guidance?: string;
}

export type StudentResponseType = "text" | "voice" | "audio" | "file";
export type OptionIndexingStyle = "alphabetical" | "numeric" | "none";
export type StudentResponseAllowedType = "text" | "audio" | "file";

export interface StudentResponseConfig {
  enabled: boolean;
  allowedTypes: StudentResponseAllowedType[];
  maxAudioDurationSeconds?: number;
}

export interface ContentBlockBase {
  id: string;
  type: ContentBlockType;
  title: string;
  icon?: string;
  explanation?: string;
  enabled: boolean;
  is_active?: boolean;
  layoutMode?: "global" | "inline-row";
  sidebarBlockId?: string;
  alignNextTo?: string;
  rowEmptyMode?: "full" | "empty";
  whenEmpty?: "full" | "empty";
  parentMainBlockId?: string;
  hasStudentResponseInput?: boolean;
  studentResponseType?: StudentResponseType;
  allowStudentVoiceResponse?: boolean;
  studentResponseConfig?: StudentResponseConfig;
}

export interface WordCountConfig {
  enabled: boolean;
  minWords?: number;
  maxWords?: number;
  enforceHardLimit?: boolean;
  disableSpellcheck?: boolean;
}

export interface TextContentBlock extends ContentBlockBase {
  type: "text";
  body: string;
  modelAudioUrl?: string;
  modelAudioEnabled?: boolean;
  wordCountConfig?: WordCountConfig;
}

export type CaptionDisplayMode = "compact" | "standard";
export type CaptionMaxWidth = "narrow" | "medium" | "wide";
export type CaptionFontWeight = "normal" | "bold";
export type CaptionBackground = "dark-translucent" | "dark-solid" | "subtle-shadow";

export interface CaptionStyleOptions {
  captionDisplayMode?: CaptionDisplayMode;
  captionMaxWidth?: CaptionMaxWidth;
  captionFontWeight?: CaptionFontWeight;
  captionBackground?: CaptionBackground;
}

export interface AudioContentBlock extends ContentBlockBase {
  type: "audio";
  audioUrl: string;
  playbackRate?: number;
  subtitlesEnabled?: boolean;
  subtitlesVtt?: string;
  captionDisplayMode?: CaptionDisplayMode;
  captionMaxWidth?: CaptionMaxWidth;
  captionFontWeight?: CaptionFontWeight;
  captionBackground?: CaptionBackground;
  transcript?: string;
  transcriptUnlockedByDefault?: boolean;
}

export interface VideoContentBlock extends ContentBlockBase {
  type: "video";
  videoUrl: string;
  playbackRate?: number;
  subtitlesEnabled?: boolean;
  subtitlesVtt?: string;
  captionDisplayMode?: CaptionDisplayMode;
  captionMaxWidth?: CaptionMaxWidth;
  captionFontWeight?: CaptionFontWeight;
  captionBackground?: CaptionBackground;
  transcript?: string;
  transcriptUnlockedByDefault?: boolean;
  show_reflection_prompt?: boolean;
  reflection_prompt_text?: string;
}

export interface ImageContentBlock extends ContentBlockBase {
  type: "image";
  imageUrl: string;
  caption: string;
}

export interface ResourceContentBlock extends ContentBlockBase {
  type: "resource";
  resourceUrl: string;
  description?: string;
}

export interface LessonResource {
  id: string;
  title: string;
  url: string;
  type: "PDF" | "Article" | "Video" | "Audio" | "Image";
  resourceType?: "note" | "reading" | "flashcard" | "flashcards" | "quiz" | "audio" | "data_table" | "file" | "image" | "video" | "links";
  description?: string;
  body?: string | null;
  question?: string | null;
  answer?: string | null;
  explanation?: string | null;
  subtitle?: string | null;
  sub_title?: string | null;
  example?: string | null;
  cards?: Array<{ id?: string; front: string; back: string; explanation?: string }> | null;
  original_filename?: string | null;
  media_type?: string | null;
  storage_path?: string | null;
  mainCategory?: MainCategory;
  subCategory?: SubCategory;
  cefrLevel?: CEFRLevel;
  isDownloadable?: boolean;
  tags?: string[];
  importedFromResourceHub?: boolean;
  resourceHubAssetId?: string;
}

export interface QuizContentBlock extends ContentBlockBase {
  type: "quiz";
  block_id?: string;
  block_type?: "quiz";
  questions: QuizQuestion[];
}

export interface QuestionContentBlock extends ContentBlockBase {
  type: "question";
  prompt: string;
  options: string[];
  correct_answer: string;
  question_type?: "multiple_choice" | "open_ended";
  optionIndexingStyle?: OptionIndexingStyle;
  sample_answer?: string;
}

export type ContentBlock =
  | TextContentBlock
  | AudioContentBlock
  | VideoContentBlock
  | ImageContentBlock
  | ResourceContentBlock
  | QuestionContentBlock
  | QuizContentBlock
  | FillInTheBlanksContentBlock
  | WritingContentBlock;

export type DynamicStepContent = { blocks?: ContentBlock[] };

export interface StepWarmUpContent {
  blocks?: ContentBlock[];
  prompt?: BlockItem;
  quote?: BlockItem;
  intro_narrative?: BlockItem;
  media_block?: {
    image_url: string;
    caption?: string;
    enabled: boolean;
  };
  quick_prompts?: BlockItem[];
  lexicon_notes?: BlockItem;
}

export interface StepLessonContent {
  blocks?: ContentBlock[];
  mainArticle?: BlockItem;
  core_concept?: BlockItem;
  examples?: BlockItem[];
  flexible_exercises?: BlockItem[];
}

export interface StepListeningContent {
  blocks?: ContentBlock[];
  audio_url?: string;
  audio_meta?: {
    duration_seconds?: number;
    speaker?: string;
  };
  transcript?: BlockItem;
  questions?: Array<{
    id: string;
    question: string;
    options?: string[];
    correct_answer?: string;
    explanation?: string;
    enabled: boolean;
  }>;
}

export interface StepReadingContent {
  blocks?: ContentBlock[];
  mainArticle?: BlockItem;
  article_markdown?: BlockItem;
  lexicon_notes?: BlockItem;
  vocabulary_drawer?: Array<{
    word: string;
    definition: string;
    enabled: boolean;
  }>;
  analytical_questions?: Array<{
    id: string;
    question: string;
    correct_answer?: string;
    explanation?: string;
    enabled: boolean;
  }>;
}

export interface StepWritingContent {
  blocks?: ContentBlock[];
  prompt?: BlockItem;
  framework_tips?: BlockItem[];
  min_words?: number;
  target_words?: number;
  draft_editor?: {
    enabled: boolean;
    placeholder?: string;
  };
}

export interface StepSpeakingContent {
  blocks?: ContentBlock[];
  scenario?: BlockItem;
  discussion_points?: BlockItem[];
  delivery_tips?: BlockItem[];
  audio_capture?: {
    enabled: boolean;
    max_duration_seconds?: number;
  };
}

export interface StepResultsContent {
  blocks?: ContentBlock[];
  answer_keys?: {
    listening?: Record<string, string>;
    reading?: Record<string, string>;
  };
  unlocked_transcripts?: boolean;
  self_reflection?: BlockItem;
  instructor_review_card?: {
    enabled: boolean;
    prompt?: string;
  };
}

export interface LessonContent {
  id: string;
  slug: string;
  title: string;
  studentId?: StudentId;
  subtitle?: string;
  moduleNumber: number;
  coverImage?: string;
  ambientMusicUrl?: string;
  ambientTracks?: Array<{ title: string; url: string }>;
  instructor?: InstructorProfile;
  studentName?: string;
  status?: "draft" | "published";
  content?: InstructorLessonMock["content"];
}

export interface PublishedLessonState {
  content: StrictStepContent;
  bannerUrl: string;
  studentProfile: StudentProfile;
  evaluation: LessonEvaluation;
  status: "draft" | "published";
  submissionId?: string;
  submission?: StudentSubmission;
  testSummaries?: PublishedTestReportSummary[];
}

export interface InstructorProfile {
  id?: string;
  fullName: string;
  initials: string;
  avatarUrl?: string;
}

export interface StudentProfile {
  id?: string;
  fullName: string;
  avatarUrl?: string;
  bannerUrl?: string;
  customBannerUrl?: string;
  bannerPosition?: { x: number; y: number };
  bannerDimness?: number;
  avatarBgColor?: string;
  avatarInitials?: string;
  membershipTier?: MembershipTier;
  creditBalance?: number;
  creditLimit?: number;
  showWalletWidget?: boolean;
  email?: string;
  enrolledDate?: string;
  targetLevel?: string;
  level: string;
  targetGoal: string;
  core_goal?: string;
  learningGoal?: string;
  assignedInstructor?: string;
  assignedInstructorInitials?: string;
  assigned_instructor?: string;
  instructor_notes?: string;
  dashboard_note?: string;
  weaknesses: string[];
  teacherNotes: string;
  attendanceRate: number;
  completedModulesCount: number;
}

export interface InstructorLessonMock {
  id: string;
  title: string;
  module_tag?: string;
  studentName: string;
  banner_image_url?: string;
  bannerUrl?: string;
  moduleNumber?: number;
  instructor?: InstructorProfile;
  studentProfile: StudentProfile;
  content: {
    warm_up?: StepWarmUpContent;
    lesson?: StepLessonContent;
    listening?: StepListeningContent;
    reading?: StepReadingContent;
    writing?: StepWritingContent;
    speaking?: StepSpeakingContent;
    results?: StepResultsContent;
  };
}

export type StrictStepContent = InstructorLessonMock["content"] & {
  ambientMusicUrl?: string;
  ambientTracks?: Array<{ title: string; url: string }>;
};

export interface TaskRubricCriterionFeedback {
  strength?: string;
  gapFix?: string;
}

export interface TaskRubricFeedback {
  tier?: string;
  criteria?: Record<string, TaskRubricCriterionFeedback>;
  extraNote?: string;
}

export interface TaskResponseAnnotation {
  annotatedResponseHtml?: string;
  annotatedResponseJson?: Record<string, unknown>;
}

export interface LessonEvaluation {
  scores: Record<string, number>;
  totalScore?: number;
  comments: string;
  criterionFeedback?: Record<string, string>;
  stageFeedback?: Record<string, string>;
  stageScores?: Record<string, Record<string, number>>;
  stageRubricScales?: Record<string, "standard-5" | "standard-10" | "ielts" | "percentage">;
  taskScores?: Record<string, Record<string, number>>;
  taskRubricScales?: Record<string, "standard-5" | "standard-10" | "ielts" | "percentage">;
  taskAnswerOverrides?: Record<string, string>;
  taskModelAnswerOverrides?: Record<string, string>;
  taskOverrideAudit?: Record<string, {
    fields: Array<"studentAnswer" | "modelAnswer" | "scores">;
    editedAt: string;
    instructorId?: string;
  }>;
  globalRubricScale?: "standard-5" | "standard-10" | "ielts" | "percentage";
  reportCardScoreOverrides?: Record<string, number>;
  taskRubricFeedback?: Record<string, TaskRubricFeedback>;
  taskResponseAnnotations?: Record<string, TaskResponseAnnotation>;
  taskFeedback?: Record<string, string>;
  inlineCorrections?: Record<string, string>;
  taskVoiceFeedback?: Record<string, string>;
  stageVoiceFeedback?: Record<string, string>;
  strengths?: string;
  areasToImprove?: string;
  studyHubPrescription?: string;
  voiceFeedbackUrl?: string;
  published?: boolean;
  evaluationStatus?: "pending" | "published" | "archived";
  archivedAt?: string | null;
  archivedBy?: string | null;
}

export interface UnifiedReportTask {
  id: string;
  taskId?: string;
  stageId?: string;
  orderIndex?: number;
  taskType?: CanonicalTaskType;
  title?: string;
  prompt?: string;
  promptText?: string;
  promptIsMarkdown?: boolean;
  lessonBlockId?: string;
  questionPrompt?: string;
  wordCountRange?: { min?: number; max?: number };
  instructions?: string;
  evaluationMode?: "rubric" | "quick";
  submissionKeys?: string[];
  studentAnswer: string;
  studentTranscript?: string;
  referenceTranscript?: string;
  taskNumber?: number;
  modelAnswer?: string | null;
  isCorrect?: boolean;
  autoCheck?: boolean;
  audioUrls?: string[];
  fileUrls?: string[];
  explanation?: string;
}

export interface UnifiedReportStage {
  id: string;
  title: string;
  prompt?: string;
  referenceText?: string;
  referenceAudioUrl?: string;
  tasks: UnifiedReportTask[];
}

export type StudentSubmissionStatus = "in_progress" | "submitted" | "pending_evaluation" | "reviewed" | "evaluated";

export interface StudentSubmission {
  status: StudentSubmissionStatus;
  allowResubmission?: boolean;
  listeningAnswers: Record<string, string>;
  readingAnswers: Record<string, string>;
  writingText: string;
  writing_responses?: Record<string, string>;
  speakingAudioUrl?: string;
  student_transcript?: string;
  studentTranscript?: string;
  transcription?: string;
  transcript?: string;
  audioTranscripts?: Record<string, string>;
  studentTranscripts?: Record<string, string>;
  transcripts?: Record<string, string>;
  blockResponses?: Record<string, string>;
  quizSelections?: Record<string, string>;
  audioUploads?: Record<string, string>;
  submittedAt?: string;
  evaluationViewedAt?: string;
}

export interface SavedVocabularyWord {
  word: string;
  partOfSpeech?: string;
  definition: string;
  example?: string;
  pronunciationUrl?: string;
  source: "merriam-webster" | "free-dictionary";
  savedAt: string;
}

export interface StudentNote {
  id: string;
  text: string;
  lessonSlug?: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  tab: "instructor" | "support";
  text: string;
  sender: "student" | "team";
  createdAt: string;
}
