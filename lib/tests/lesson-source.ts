const LESSON_STAGES = [
  "warm_up",
  "lesson",
  "listening",
  "reading",
  "writing",
  "speaking",
] as const;

const TEXT_FIELDS = [
  "title",
  "body",
  "prompt",
  "question",
  "text",
  "instructions",
  "transcript",
  "textWithBlanks",
  "text_with_blanks",
  "sectionHeader",
  "caption",
  "description",
  "guidance",
  "example",
  "left",
  "right",
  "front",
] as const;

const CHILD_FIELDS = ["blocks", "questions", "items", "options", "choices", "pairs"] as const;
const MAX_SOURCE_CHARS = 12000;
const MAX_SEGMENTS = 80;
const MAX_SEGMENT_CHARS = 4000;

export interface LessonSourceSegment {
  id: string;
  stage: string;
  title: string;
  text: string;
}

export interface LessonSource {
  id: string;
  title: string;
  segments: LessonSourceSegment[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cleanText(value: string) {
  return value.replace(/\u0000/g, "").trim();
}

function collectLearnerText(value: unknown, output: string[], depth = 0): void {
  if (depth > 8 || !isRecord(value)) return;

  for (const field of TEXT_FIELDS) {
    const text = value[field];
    if (typeof text === "string" && text.trim()) output.push(cleanText(text));
  }

  for (const field of CHILD_FIELDS) {
    const children = value[field];
    if (Array.isArray(children)) {
      for (const child of children) {
        if (typeof child === "string") {
          if (field === "options" || field === "choices") output.push(cleanText(child));
        } else {
          collectLearnerText(child, output, depth + 1);
        }
      }
    } else if (isRecord(children)) {
      collectLearnerText(children, output, depth + 1);
    }
  }
}

function makeSegment(
  value: unknown,
  stage: string,
  fallbackId: string,
): LessonSourceSegment | null {
  if (!isRecord(value)) return null;
  const chunks: string[] = [];
  collectLearnerText(value, chunks);
  const text = [...new Set(chunks.filter(Boolean))].join("\n").slice(0, MAX_SEGMENT_CHARS);
  if (!text.trim()) return null;

  const title = typeof value.title === "string" && value.title.trim()
    ? cleanText(value.title).slice(0, 180)
    : stage.replace(/_/g, " ");
  const id = typeof value.id === "string" && value.id.trim()
    ? cleanText(value.id).slice(0, 120)
    : fallbackId;
  return { id: `${stage}:${id}`, stage, title, text };
}

function getStageEntries(content: Record<string, unknown>) {
  return LESSON_STAGES.flatMap((stage) => {
    const stageContent = content[stage];
    if (stageContent === undefined || stageContent === null) return [];
    if (!isRecord(stageContent)) {
      throw new Error(`The lesson ${stage} content must be an object.`);
    }
    if (stageContent.blocks !== undefined && !Array.isArray(stageContent.blocks)) {
      throw new Error(`The lesson ${stage}.blocks field must be an array.`);
    }
    const blocks = Array.isArray(stageContent.blocks) ? stageContent.blocks : [stageContent];
    if (blocks.some((block) => !isRecord(block))) {
      throw new Error(`The lesson ${stage}.blocks entries must be objects.`);
    }
    return blocks.map((block, index) => ({
      stage,
      block,
      fallbackId: `${stage}-block-${index + 1}`,
    }));
  });
}

export function extractLessonSource(
  value: unknown,
  sourceId: string,
  fallbackTitle: string,
): LessonSource {
  if (!isRecord(value)) throw new Error("The lesson JSON must be an object.");
  const details = isRecord(value.lesson_details) ? value.lesson_details : {};
  const content = isRecord(value.content) ? value.content : value;
  const titleValue = details.lesson_title ?? value.title ?? value.lesson_title;
  const title = typeof titleValue === "string" && titleValue.trim()
    ? cleanText(titleValue).slice(0, 180)
    : fallbackTitle.slice(0, 180);

  const segments: LessonSourceSegment[] = [];
  const guidance = details.lesson_specific_guidance;
  if (typeof guidance === "string" && guidance.trim()) {
    segments.push({
      id: "lesson-context:guidance",
      stage: "lesson context",
      title,
      text: cleanText(guidance).slice(0, MAX_SEGMENT_CHARS),
    });
  }

  for (const { stage, block, fallbackId } of getStageEntries(content)) {
    const segment = makeSegment(block, stage, fallbackId);
    if (segment) segments.push(segment);
  }

  const segmentIdCounts = new Map<string, number>();
  const uniqueSegments = segments.map((segment) => {
    const count = (segmentIdCounts.get(segment.id) || 0) + 1;
    segmentIdCounts.set(segment.id, count);
    return count === 1 ? segment : { ...segment, id: `${segment.id}:${count}` };
  });
  let totalChars = 0;
  const boundedSegments = uniqueSegments.slice(0, MAX_SEGMENTS).flatMap((segment) => {
    const remaining = MAX_SOURCE_CHARS - totalChars;
    if (remaining <= 0) return [];
    const text = segment.text.slice(0, remaining);
    totalChars += text.length;
    return text.trim() ? [{ ...segment, text }] : [];
  });

  if (boundedSegments.length === 0) {
    throw new Error(`No learner-facing lesson text was found in "${title}".`);
  }
  return { id: sourceId, title, segments: boundedSegments };
}

export function limitLessonSources(
  sources: LessonSource[],
  maximumChars: number,
): LessonSource[] {
  let remaining = maximumChars;
  return sources.flatMap((source) => {
    const segments = source.segments.flatMap((segment) => {
      if (remaining <= 0) return [];
      const text = segment.text.slice(0, remaining);
      remaining -= text.length;
      return text.trim() ? [{ ...segment, text }] : [];
    });
    return segments.length ? [{ ...source, segments }] : [];
  });
}
