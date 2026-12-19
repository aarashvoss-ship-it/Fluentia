export const MAX_BUILDER_JSON_FILE_BYTES = 5 * 1024 * 1024;

export async function readBuilderJsonFile(file: File): Promise<{ text: string; error?: string }> {
  if (file.size > MAX_BUILDER_JSON_FILE_BYTES) {
    throw new Error("JSON files must be 5 MB or smaller.");
  }

  const [text, buffer] = await Promise.all([file.text(), file.arrayBuffer()]);
  if (!text.trim()) return { text, error: "The selected JSON file is empty." };

  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return { text, error: "The selected file is not valid UTF-8 text." };
  }

  return { text };
}

export function formatJsonFileSize(size: number): string {
  if (size < 1024) return `${size} B`;
  const kilobytes = size / 1024;
  if (kilobytes < 1024) return `${kilobytes.toFixed(1)} KB`;
  return `${(kilobytes / 1024).toFixed(1)} MB`;
}
